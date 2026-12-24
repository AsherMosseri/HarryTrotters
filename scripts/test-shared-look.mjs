// Static checks for the app's shared look (fix batch B), no browser needed:
//   node scripts/test-shared-look.mjs
// The browser half (buttons centered, tabs equal, nothing under the tab bar
// or the scroll bar) is scripts/check-look.mjs.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let passes = 0;
let fails = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else fails++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
// Every .css and .jsx/.js file under src (not the update log).
const walk = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((d) => {
    const f = `${dir}/${d.name}`;
    return d.isDirectory() ? walk(f) : /\.(css|jsx?|mjs)$/.test(d.name) ? [f] : [];
  });
const files = walk('src').filter((f) => !/src\/(changelog|updateNow)\.js$/.test(f));
const css = files.filter((f) => f.endsWith('.css')).map((f) => [f, read(f)]);
const code = files.filter((f) => !f.endsWith('.css')).map((f) => [f, read(f)]);

// ---------- 1. The header and status bar: the page's own top color ----------
const allCss = css.map(([, s]) => s).join('\n');
check(!/--band-live:\s*color-mix\([^;]*--sb1/.test(allCss), 'the top band is not a wash of the sidebar navy (it read as a muddy gray)');
const html = read('index.html');
const band = read('src/statusBand.js');
const key = /localStorage\.getItem\('(status-band\d*):/.exec(html)?.[1];
check(!!key && band.includes(`\`${key}:\${`), `index.html and statusBand.js read and save the same strip color (${key})`);
check(key !== 'status-band', 'the strip colors saved before (the gray) are not read again');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
