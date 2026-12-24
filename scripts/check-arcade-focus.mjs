// Browser check (not in npm test: it needs Chromium and the demo app running):
// Arcade's Type race keeps the keyboard up while typing, even as the page
// redraws around it (it lost focus mid-word on every redraw), and Escape
// still closes the game.
// Run: npx vite --port 5640 --strictPort   then   node scripts/check-arcade-focus.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'] });
await ctx.addInitScript(() => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  localStorage.setItem('welcome-seen-v1', 'true'); localStorage.setItem('seen-version', JSON.stringify('4.0.0'));
  localStorage.setItem('seen-log-3.0', 'true'); localStorage.setItem('versions-renumbered', '1'); localStorage.setItem('v246-merged', '1');
  localStorage.setItem('look-picker', JSON.stringify({ first: true, season: '2026' }));
});
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5640/?demo&open=view:arcade');
await p.locator('.app').waitFor({ timeout: 60000 });
await p.waitForTimeout(2500);
await p.locator('[data-tour=game-typerace]').first().click();
await p.waitForTimeout(800);
await p.locator('.arc-sheet-foot button.primary, .arc-sheet .btn.primary').last().click();
await p.waitForTimeout(1500);
await p.locator('.race-input').waitFor({ timeout: 30000 });
await p.waitForFunction(() => !document.querySelector('.race-input')?.disabled, null, { timeout: 30000 });
await p.waitForTimeout(400);
await p.locator('.race-input').tap();
const lost = [];
const target = await p.locator('.race-text, .race-quote').first().innerText().catch(() => 'the quick brown fox jumps over the lazy dog');
for (const ch of target.slice(0, 40)) {
  await p.keyboard.type(ch);
  // Something else on the page changes (here: the theme), so the Arcade redraws.
  await p.evaluate(() => { window.dispatchEvent(new Event(Math.random() < 0.5 ? 'offline' : 'online')); window.dispatchEvent(new StorageEvent('storage', { key: 'x' })); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(120);
  const a = await p.evaluate(() => document.activeElement?.className || document.activeElement?.tagName);
  if (!/race-input/.test(a)) { lost.push(a); }
}
console.log(lost.length ? `FAIL focus left the typing box ${lost.length} times (to ${lost[0]})` : 'PASS the typing box keeps focus while the page redraws');
await p.locator('.arc-game').focus(); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
const closed = (await p.locator('.arc-game').count()) === 0;
console.log(closed ? 'PASS Escape closes the game' : 'FAIL Escape did not close the game');
if (lost.length || !closed) process.exitCode = 1;
await b.close();
