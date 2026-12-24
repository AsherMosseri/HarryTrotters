// Browser check (not in npm test: it needs Chromium and the demo app running):
// game screens don't select text or show the long-press menu (Tetris's
// "Marathon" got highlighted; holding Rally's Gas brought up the magnifier),
// hold buttons' touches start no long-press, and boxes to type in still work.
// Chromium has no iPhone magnifier: this checks the styles and the touch
// rule that stop it; the magnifier itself needs a real iPhone.
// Run: npx vite --port 5640 --strictPort   then   node scripts/check-game-select.mjs [--shots DIR]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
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
const arcade = async () => {
  await p.goto('http://localhost:5640/?demo&open=view:arcade');
  await p.locator('.app').waitFor({ timeout: 60000 });
  await p.waitForTimeout(2000);
};
const style = (sel) =>
  p.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((x) => x.offsetParent) || document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { select: cs.webkitUserSelect || cs.userSelect, callout: cs.webkitTouchCallout || '' };
  }, sel);
// Selecting all text on the screen: nothing in the game gets selected.
const selectedIn = (sel) =>
  p.evaluate((sel) => {
    const box = document.querySelector(sel);
    const s = getSelection();
    s.removeAllRanges();
    const r = document.createRange();
    r.selectNodeContents(box);
    s.addRange(r);
    const text = s.toString().trim();
    s.removeAllRanges();
    return text;
  }, sel);

// Tetris: its screen, with Marathon on it.
await arcade();
await p.locator('[data-tour=game-tetris]').click();
await p.waitForTimeout(1200);
for (let i = 0; i < 3 && !(await p.locator('.fun-dialog').count()); i++) {
  await p.locator('.arc-sheet .btn.primary, .arc-sheet-foot button.primary').last().click().catch(() => {});
  await p.waitForTimeout(800);
}
const marathon = p.locator('.fun-dialog :text("Marathon")').first();
check((await marathon.count()) === 1, 'Tetris screen open, Marathon on it');
const m = await style('.fun-dialog .fun-sec, .fun-dialog');
check(m?.select === 'none', `Tetris screen: no text selection (${m?.select})`);
if (await marathon.count()) {
  await marathon.dblclick();
  const sel = await p.evaluate(() => getSelection().toString());
  check(!sel.includes('Marathon'), `double-tapping Marathon selects nothing ("${sel.trim().slice(0, 20)}")`);
}
if (SHOTS) await p.screenshot({ path: `${SHOTS}/game-tetris-picker.png` });
// Tetris's buttons while playing.
// (Double-tapping Marathon started a game: its countdown is on.)
await p.locator('.tet-btn').first().waitFor({ timeout: 8000 }).catch(() => {});
const btns = await p.locator('.tet-btn[data-hold]').count();
check(btns >= 5, `Tetris: the arrows, turn and drop are hold buttons (${btns})`);
if (btns) {
  const stopped = await p.evaluate(() => {
    const el = document.querySelector('.tet-btn[data-hold]');
    const t = new Touch({ identifier: 1, target: el, clientX: 1, clientY: 1 });
    const ev = new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  check(stopped, "Tetris: a hold button's touch starts no long-press");
  const pause = await p.evaluate(() => {
    const el = [...document.querySelectorAll('.tet-btn')].find((x) => !x.hasAttribute('data-hold'));
    if (!el) return 'none';
    const t = new Touch({ identifier: 2, target: el, clientX: 1, clientY: 1 });
    const ev = new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented ? 'stopped' : 'ok';
  });
  check(pause === 'ok', `Tetris: Pause (a tap) still gets its tap (${pause})`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/game-tetris-play.png` });
}
check((await selectedIn('.fun-dialog')) === '' || (await style('.fun-dialog')).select === 'none', 'Tetris: nothing on the screen can be selected');

// Minesweeper.
await arcade();
await p.locator('[data-tour=game-minesweep]').click();
await p.waitForTimeout(1200);
for (let i = 0; i < 3 && !(await p.locator('.fun-dialog').count()); i++) {
  await p.locator('.arc-sheet .btn.primary, .arc-sheet-foot button.primary').last().click().catch(() => {});
  await p.waitForTimeout(800);
}
const ms = await style('.fun-dialog');
check(ms?.select === 'none' && (ms?.callout === 'none' || ms?.callout === ''), `Minesweeper screen: no text selection, no long-press menu (${ms?.select}, ${ms?.callout || 'callout n/a'})`);

// Rally: Gas and Brake.
await arcade();
const rally = p.locator('.arc-petgame:has-text("Rally")').first();
if (await rally.count()) {
  await rally.click();
  await p.waitForTimeout(1200);
  const go = p.locator('.pg-dialog button:has-text("Level 1"), .pg-dialog button:has-text("Play"), .pg-dialog .pg-level').first();
  if (await go.count()) await go.click().catch(() => {});
  await p.waitForTimeout(1500);
  const gas = p.locator('.pr-pedal.gas');
  check((await gas.count()) === 1, 'Rally: Gas on screen');
  if (await gas.count()) {
    check((await gas.getAttribute('data-hold')) === '', 'Rally: Gas is a hold button');
    const d = await style('.pg-dialog.playing');
    check(d?.select === 'none', `Rally: the whole screen selects no text (${d?.select})`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/game-rally.png` });
  }
} else check(false, 'Rally on the Arcade page');

// Type race: its box still types and selects.
await arcade();
await p.locator('[data-tour=game-typerace]').click();
await p.waitForTimeout(800);
await p.locator('.arc-sheet-foot button.primary, .arc-sheet .btn.primary').last().click();
await p.locator('.race-input').waitFor({ timeout: 30000 });
const ri = await style('.race-input');
check(ri?.select !== 'none', `Type race: its box still selects text (${ri?.select})`);
const ag = await style('.arc-game');
check(ag?.select === 'none', `Arcade game screen: no text selection elsewhere (${ag?.select})`);

await b.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
