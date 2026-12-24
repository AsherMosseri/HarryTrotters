// Browser check (not in npm test: it needs Chromium and the demo app running):
// the Offline label beside the page title on a phone. It waits a few seconds
// before it shows, a tap says what's waiting, it covers nothing (the Lab
// log's Export button), and back online it just goes (no "Back online").
// Run: npx vite --port 5640 --strictPort   then   node scripts/check-offline-label.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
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
await p.goto('http://localhost:5640/?demo&open=view:lablog');
await p.locator('.app').waitFor({ timeout: 60000 });
await p.waitForTimeout(2000);
const tag = p.locator('.phone-top .offline-tag');
await p.locator('.demo-offline').click();
await p.waitForTimeout(1200);
check((await tag.count()) === 0, 'just went offline: no label yet');
await p.waitForTimeout(2600);
check((await tag.count()) === 1, 'a few seconds later: Offline beside the page title');
check((await p.locator('.conn-pill').count()) === 0, 'no floating pill');
const covered = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((x) => /Export/.test(x.textContent) && x.offsetParent);
  if (!btn) return 'no Export button';
  const r = btn.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return btn.contains(hit) ? '' : hit?.className || 'something';
});
check(!covered, `the Lab log's Export button isn't covered${covered ? ` (${covered})` : ''}`);
await tag.click();
const note = await p.locator('.offline-tag-note').innerText().catch(() => '');
check(/send when you’re back|waiting to send/.test(note), `a tap says what's waiting ("${note.split('\n')[0]}")`);
const inside = await p.evaluate(() => {
  const r = document.querySelector('.offline-tag-note')?.getBoundingClientRect();
  return !!r && r.left >= 0 && r.right <= innerWidth;
});
check(inside, 'the note fits on the screen');
await p.mouse.click(200, 700);
await p.waitForTimeout(200);
check((await p.locator('.offline-tag-note').count()) === 0, 'a tap elsewhere closes it');
await p.locator('.demo-offline').click();
await p.waitForTimeout(150);
check((await tag.count()) === 0, 'back online: the label goes at once');
check(!(await p.locator('body').innerText()).includes('Back online'), 'no "Back online" pop-up');
await b.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
