// Browser check (not in npm test: it needs Chromium and the demo app running):
// Scout a match on an iPhone 13. Scrolled into Auto, tapping TeleOp lands
// the pinned phase row (Auto / TeleOp / Endgame) at the top with TeleOp's
// buttons right under it (it once jumped to the page top, counters below the fold).
// Run: npx vite --port 5640 --strictPort   then   node scripts/check-scout-phases.mjs [--shots DIR]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
};
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'] });
await ctx.addInitScript(() => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  for (const [k, v] of Object.entries({ 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': 'true', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' })) localStorage.setItem(k, v);
});
const p = await ctx.newPage();
p.on('pageerror', (e) => check(false, `no page errors (${e.message})`));
await p.goto('http://localhost:5640/?demo&open=view:scout');
await p.locator('.app').waitFor({ timeout: 60000 });
await sleep(2500);
await p.locator('.sc-tabs [role=tab]', { hasText: 'Scout a match' }).click();
await sleep(800);
const start = p.locator('button', { hasText: /^Start scouting/ }).first();
if (await start.count()) {
  await start.click();
  await sleep(800);
}
const info = () =>
  p.evaluate(() => {
    const sc = document.querySelector('.app-scroll');
    const row = document.querySelector('.s2-phases');
    if (!row) return null;
    const box = sc.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    const panel = row.nextElementSibling?.getBoundingClientRect();
    return { top: Math.round(sc.scrollTop), rowAt: Math.round(r.top - box.top), rowBottom: Math.round(r.bottom - box.top), view: sc.clientHeight, under: panel ? Math.round(panel.top - box.top) : null, phase: document.querySelector('.s2-phases [aria-selected=true]')?.innerText };
  });
check(!!(await info()), 'the match form with its phase row is open');
await p.evaluate(() => (document.querySelector('.app-scroll').scrollTop = 600));
await sleep(300);
await p.locator('.s2-phases [role=tab]').nth(1).click();
await sleep(700);
const a = await info();
console.log('after tapping TeleOp:', JSON.stringify(a));
check(/TeleOp/i.test(a?.phase || ''), 'TeleOp is the open phase');
check(a && a.rowAt >= -1 && a.rowAt <= 4, `the phase row is at the top of the page (${a?.rowAt}px)`);
check(a && a.top > 0, `the page didn't jump to its top (${a?.top}px down)`);
const btns = await p.evaluate(() => {
  const sc = document.querySelector('.app-scroll').getBoundingClientRect();
  const row = document.querySelector('.s2-phases').getBoundingClientRect();
  return [...document.querySelectorAll('.app-scroll button')].filter((x) => {
    const r = x.getBoundingClientRect();
    return x.offsetParent && r.top >= row.bottom && r.bottom <= sc.bottom && !x.closest('.s2-phases');
  }).length;
});
check(btns >= 3, `TeleOp's buttons show right under the row (${btns} on screen)`);
if (SHOTS) await p.screenshot({ path: `${SHOTS}/scout-teleop.png` });
await b.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
