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

// ---------- 4. No clock in the top bar; Cancel shift on the Shifts card ----------
const ws = read('src/components/Workspace.jsx');
const shifts = read('src/components/Shifts.jsx');
check(!/ShiftButton|shiftButton|shiftPanel/.test(ws), 'the top bar has no shift clock (and no pop-up state left behind)');
check(!/export function ShiftButton/.test(shifts), 'the header clock component is gone');
check(/export const CANCEL_END = 2 \* MIN;/.test(shifts), 'End reads Cancel shift for the first 2 minutes');
const cancelFn = /const cancelMyShift = async \(\) => \{([\s\S]*?)\n  \};/.exec(ws)?.[1] || '';
check(/api\.deleteShift\(s\.id\)/.test(cancelFn) && !/updateShift|setLabLog|endQuickVisit/.test(cancelFn), 'Cancel shift is the same delete the pop-up made: no log, no hours, no Quick visit');
check(/onCancelMine=\{cancelMyShift\}/.test(ws) && /onNotGoingMine=\{notGoingMyShift\}/.test(ws), 'the Shifts card gets Cancel shift and Not going after all');
check(/<StayLater shift=\{mine\}/.test(shifts), 'an auto shift keeps Stay later (on the card now)');
check(/live=\{myShift \? \{ shifts: true \}/.test(ws), 'a running shift shows on the Shifts tab (a green dot)');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
