import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { CHANGELOG } from './src/changelog.js';
import { publicLog } from './src/versionGate.js';

// Each build has two ids, baked into the app and published in version.json
// (with the version log), so open pages can tell what's been deployed:
// - CODE_ID changes with every build. Open pages load it quietly the next
//   time the app is in the background (UpdateGate), with no update screen.
// - BUILD_ID is the release: on GitHub, the last commit that changed the
//   version log or src/updateNow.js. Open pages show the update screen only
//   when it changes, so a change in neither ships without one. A bump of
//   updateNow.js alone is a plain update: just an Update button.
const CODE_ID = (process.env.GITHUB_SHA || '').slice(0, 12) || Date.now().toString(36);
function lastCommit(...paths) {
  try {
    return execSync(`git log -1 --format=%H -- ${paths.join(' ')}`, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
      .slice(0, 12);
  } catch {
    return '';
  }
}
const RELEASE_COMMIT = process.env.GITHUB_SHA ? lastCommit('src/changelog.js', 'src/updateNow.js') : '';
const BUILD_ID = RELEASE_COMMIT || CODE_ID;
const PLAIN = !!RELEASE_COMMIT && RELEASE_COMMIT !== lastCommit('src/changelog.js');

const versionFile = {
  name: 'version-file',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      // A plain update leaves out the version and its log, so even older
      // pages show no version number or what's new. Entries with a gate
      // (gate: 'v4', the 4.0 entry before it launches) aren't in release or
      // changelog, only in `gated`, which the app shows to people who have
      // 4.0 (src/versionGate.js).
      source: JSON.stringify(PLAIN ? { version: BUILD_ID, code: CODE_ID, plain: true } : { version: BUILD_ID, code: CODE_ID, ...publicLog(CHANGELOG) }),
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

// The offline copy of the app (public/sw.js): the worker saves every file of
// the build when it installs, so it gets the list and the build id here. Runs
// after nextLook so the finished folder is what's listed. version.json,
// offline.json and the worker itself are never saved (they're always fetched
// fresh: updates, the kill switch).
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
    const list = files.filter((f) => !skip.includes(f) && !f.startsWith('next/') && !f.startsWith('.')).sort();
    const sw = readFileSync(`${outDir}/sw.js`, 'utf8');
    const out = sw.replace("/*__BUILD__*/ ''", JSON.stringify(CODE_ID)).replace('/*__MANIFEST__*/ []', JSON.stringify(list));
    // No markers = someone replaced the worker on purpose (the emergency
    // one in docs/3.0-launch.md): leave it as it is.
    if (out === sw) console.warn('public/sw.js has no build markers; left as is (no offline copy).');
    else writeFileSync(`${outDir}/sw.js`, out);
  },
};

// Relative base so the build works at any GitHub Pages path.
export default defineConfig({
  plugins: [react(), versionFile, nextLook, offlineCopy],
  base: './',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __CODE_ID__: JSON.stringify(CODE_ID) },
  build: { chunkSizeWarningLimit: 900 },
});
