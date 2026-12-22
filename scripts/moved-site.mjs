// The old address after the move (deploy.yml, MOVED: 'yes'):
//
//   node scripts/moved-site.mjs <built app folder> <out folder>
//
// Builds what GitHub Pages serves at ashermosseri.github.io/HarryTrotters/
// once the team app lives at harrytrotters.vercel.app: the "We moved" page
// (moved/index.html) at the root, at next/ (the redesign copy) and as the
// 404 page (any old link), plus what turns off the old app on devices that
// have it open or saved:
// - offline.json { enabled: false }: the old worker's kill switch, so its
//   offline copy deletes itself and the page comes from the network (this one).
// - version.json: the built app's, with a new code and updateNow id, so open
//   pages see a plain update (just an Update button) and reload into this page.
// - next/offline.json and next/version.json the same for the /next/ copy.
// - icon-192.png for the page and its tab icon.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function movedSite(app, out) {
  const page = readFileSync('moved/index.html', 'utf8');
  const live = JSON.parse(readFileSync(join(app, 'version.json'), 'utf8'));
  const version = JSON.stringify({ ...live, version: `moved-${live.code}`, code: `moved-${live.code}`, now: 'moved' });
  rmSync(out, { recursive: true, force: true });
  for (const dir of [out, join(out, 'next')]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), page);
    writeFileSync(join(dir, 'offline.json'), '{ "enabled": false }\n');
    writeFileSync(join(dir, 'version.json'), version);
    copyFileSync(join(app, 'icon-192.png'), join(dir, 'icon-192.png'));
  }
  writeFileSync(join(out, '404.html'), page);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [app, out] = process.argv.slice(2);
  if (!app || !out) throw new Error('usage: node scripts/moved-site.mjs <built app folder> <out folder>');
  movedSite(app, out);
  console.log(`The "We moved" site is in ${out}.`);
}
