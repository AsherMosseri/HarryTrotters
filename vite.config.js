import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { CHANGELOG } from './src/changelog.js';
import { publicLog } from './src/versionGate.js';
import { withSeasons } from './loading/seasons.mjs';

// Each build has ids baked into the app and published in version.json (with
// the version log), so open pages can tell what's been deployed:
// - CODE_ID changes with every build. Open pages load it quietly the next
//   time the app is in the background (UpdateGate), with no update screen.
// - LOG_ID is a hash of the version log everyone can see (publicLog: no gated
//   entry), and NOW_ID a hash of src/updateNow.js. Open pages show the update
//   screen only when LOG_ID changes; NOW_ID alone is a plain update (just an
//   Update button). Editing the gated 4.0 entry changes neither, so it's a
//   quiet code update for everyone.
// - BUILD_ID is both together on GitHub (the release), else CODE_ID.
const CODE_ID = (process.env.GITHUB_SHA || '').slice(0, 12) || Date.now().toString(36);
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 8);
const PUBLIC = publicLog(CHANGELOG);
const LOG_ID = hash(JSON.stringify({ release: PUBLIC.release, changelog: PUBLIC.changelog }));
const NOW_ID = hash(readFileSync('src/updateNow.js', 'utf8'));
const BUILD_ID = process.env.GITHUB_SHA ? `r${LOG_ID}${NOW_ID}` : CODE_ID;

const versionFile = {
  name: 'version-file',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      // Entries with a gate
      // (gate: 'v4', the 4.0 entry before it launches) aren't in release or
      // changelog, only in `gated`, which the app shows to people who have
      // 4.0 (src/versionGate.js).
      // plain: true is for pages from before LOG_ID (they only had the
      // version to compare): they get just an Update button. Newer pages
      // ignore it and compare log and now themselves.
      source: JSON.stringify({ version: BUILD_ID, code: CODE_ID, log: LOG_ID, now: NOW_ID, plain: true, ...PUBLIC }),
    });
  },
};

// The redesign's test copy (src/next.js) gets its own name and orange icons,
// so it sits on the Home Screen as a second app.
const NEXT = process.env.VITE_NEXT === '1';
let outDir = 'dist';
const nextLook = {
  name: 'next-look',
  apply: 'build',
  configResolved: (config) => (outDir = config.build.outDir),
  transformIndexHtml: (html) =>
    NEXT ? html.replace('content="32313 Tasks"', 'content="32313 Next"').replace('Task Board</title>', 'Task Board (Next)</title>') : html,
  closeBundle() {
    if (!NEXT) return;
    for (const f of readdirSync('next-icons')) copyFileSync(`next-icons/${f}`, `${outDir}/${f}`);
    const manifest = JSON.parse(readFileSync(`${outDir}/manifest.webmanifest`, 'utf8'));
    writeFileSync(
      `${outDir}/manifest.webmanifest`,
      JSON.stringify({ ...manifest, name: 'FTC 32313 Next', short_name: '32313 Next', theme_color: '#ea7a3c' }, null, 2),
    );
  },
};

// The seasons' loading screens go into index.html itself (loading/seasons.mjs).
const seasons = { name: 'seasons', transformIndexHtml: { order: 'post', handler: withSeasons } };

// The app's stylesheet loads without holding up the first paint (the loading
// screen has its own styles in index.html); main.jsx waits for it.
const lateCss = {
  name: 'late-css',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => {
      const out = html.replace(/<link rel="stylesheet"([^>]*href="[^"]*assets\/index-[^"]*\.css")>/, `<link rel="stylesheet" data-app-css media="print" onload="this.media='all'"$1>`);
      if (out === html) throw new Error('vite.config.js lateCss: no stylesheet link found in index.html');
      return out;
    },
  },
};

// The sign reader (src/components/scout/signRead.js): reads the letters on a
// team's sign, on the device. Its files (about 6 MB) are big and only Pit
// scouting wants them, so they're plain files in a folder of their own, named
// for their version: never in the app's code, never in the offline copy, and
// fetched from our own site the first time somebody opens Pit scouting.
const pkg = (name) => JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version;
const READER_DIR = `reader/${pkg('tesseract.js')}-${pkg('tesseract.js-core')}-${pkg('@tesseract.js-data/eng')}/`;
const READER_FILES = {
  'tesseract.js': 'tesseract.js/dist/tesseract.esm.min.js',
  'worker.js': 'tesseract.js/dist/worker.min.js',
  'core.js': 'tesseract.js-core/tesseract-core-simd-lstm.js',
  'core.wasm': 'tesseract.js-core/tesseract-core-simd-lstm.wasm',
  // For an iPhone from before iOS 16.4 (only fetched there).
  'core-old.js': 'tesseract.js-core/tesseract-core-lstm.js',
  'core-old.wasm': 'tesseract.js-core/tesseract-core-lstm.wasm',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  'LICENSE.txt': 'tesseract.js-core/LICENSE',
};
const signReader = {
  name: 'sign-reader',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const file = READER_FILES[(req.url || '').split('?')[0].split(READER_DIR)[1]];
      if (!file) return next();
      res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
      res.end(readFileSync(`node_modules/${file}`));
    });
  },
  generateBundle() {
    for (const [name, file] of Object.entries(READER_FILES)) this.emitFile({ type: 'asset', fileName: READER_DIR + name, source: readFileSync(`node_modules/${file}`) });
  },
};

// The offline copy of the app (public/sw.js): the worker saves every file of
// the build when it installs, so it gets the list and the build id here. Runs
// after nextLook so the finished folder is what's listed. version.json,
// offline.json and the worker itself are never saved (they're always fetched
// fresh: updates, the kill switch). Nor is the sign reader (reader/, above): the
// worker keeps it apart, once it's been asked for.
const offlineCopy = {
  name: 'offline-copy',
  apply: 'build',
  closeBundle() {
    const files = [];
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else files.push(relative(outDir, full).split(sep).join('/'));
      }
    };
    walk(outDir);
    const skip = ['index.html', 'sw.js', 'version.json', 'offline.json'];
    const list = files.filter((f) => !skip.includes(f) && !f.startsWith('next/') && !f.startsWith('reader/') && !f.startsWith('.')).sort();
    const sw = readFileSync(`${outDir}/sw.js`, 'utf8');
    // The page's main code file: how the worker knows a page is this build's.
    const entry = /<script type="module"[^>]*src="\.\/(assets\/[^"]+\.js)"/.exec(readFileSync(`${outDir}/index.html`, 'utf8'))?.[1];
    if (!entry || !list.includes(entry)) throw new Error('vite.config.js offlineCopy: no main code file found in index.html');
    const out = sw.replace("/*__ENTRY__*/ ''", JSON.stringify(entry)).replace("/*__BUILD__*/ ''", JSON.stringify(CODE_ID)).replace('/*__MANIFEST__*/ []', JSON.stringify(list));
    // No markers = someone replaced the worker on purpose (the emergency
    // one in docs/3.0-launch.md): leave it as it is.
    if (out === sw) console.warn('public/sw.js has no build markers; left as is (no offline copy).');
    else writeFileSync(`${outDir}/sw.js`, out);
  },
};

// Relative base so the build works at any GitHub Pages path.
export default defineConfig({
  plugins: [react(), versionFile, signReader, nextLook, seasons, lateCss, offlineCopy],
  base: './',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __CODE_ID__: JSON.stringify(CODE_ID), __LOG_ID__: JSON.stringify(LOG_ID), __NOW_ID__: JSON.stringify(NOW_ID), __READER_DIR__: JSON.stringify(READER_DIR) },
  build: { chunkSizeWarningLimit: 900 },
});
