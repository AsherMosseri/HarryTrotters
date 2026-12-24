// Browser check (not in npm test: it needs Chromium and the demo app running):
// the Offline label beside the page title. On a phone: it waits a few seconds
// before it shows, a tap says what's waiting, it covers nothing (the Lab
// log's Export button), and back online it just goes (no "Back online"). On
// an iPad and a computer: it shows beside each page's title (or in the
// sidebar on a page without one), and going offline, changing page, then
// back online leaves the app standing (it once went white: the label had
// been put inside a title React redraws).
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
await ctx.close();

// iPad and computer.
const SIZES = { ipad: { viewport: { width: 1180, height: 820 }, hasTouch: true }, laptop: { viewport: { width: 1280, height: 800 } }, desk: { viewport: { width: 1440, height: 900 } } };
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
for (const [vp, size] of Object.entries(SIZES)) {
  const c2 = await b.newContext(size);
  await c2.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries({ 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': 'true', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' })) localStorage.setItem(k, v);
  });
  const q = await c2.newPage();
  const errors = [];
  q.on('pageerror', (e) => errors.push(e.message));
  await q.goto('http://localhost:5640/?demo&open=view:team');
  await q.locator('.app').waitFor({ timeout: 60000 });
  await q.waitForTimeout(2000);
  const go = async (label) => {
    // The sidebar's button for the page (by its words, or by its label when folded to icons).
    const hit = await q.evaluate((label) => {
      const btn = [...document.querySelectorAll('.sidebar nav button')].find((x) => (x.getAttribute('aria-label') || x.innerText).trim().startsWith(label));
      btn?.scrollIntoView({ block: 'center' });
      btn?.click();
      return !!btn;
    }, label);
    if (!hit) check(false, `${vp}: the sidebar has ${label}`);
    await q.waitForTimeout(900);
  };
  // Where the label is: beside the page's title, or in the sidebar.
  const where = () =>
    q.evaluate(() => {
      const tag = [...document.querySelectorAll('.offline-tag')].find((x) => x.offsetParent);
      if (!tag) return 'none';
      if (tag.closest('.sidebar')) return 'sidebar';
      const h = [...document.querySelectorAll('.app-scroll h1')].find((x) => x.offsetParent);
      if (!h) return 'page, no title';
      const a = h.getBoundingClientRect();
      const r = tag.getBoundingClientRect();
      return r.left >= a.left && r.left - a.right < 40 && Math.abs(r.top + r.height / 2 - (a.top + a.height / 2)) < a.height ? 'title' : `page, away from the title (${Math.round(r.left - a.right)}px right, ${Math.round(r.top - a.top)}px down)`;
    });
  await q.locator('.demo-offline').click();
  await q.waitForTimeout(3800);
  check((await where()) === 'title', `${vp} Roster: Offline beside the page title (${await where()})`);
  for (const [page, want] of [['Robot', 'title'], ['Lab log', 'title'], ['Milestones', 'title'], ['Parts', 'title'], ['Market', 'title'], ['Today', 'sidebar'], ['Chat', 'sidebar']]) {
    await go(page);
    const w = await where();
    check(w === want, `${vp} ${page}: Offline ${want === 'title' ? 'beside the page title' : 'in the sidebar (no page title)'} (${w})`);
    if (SHOTS && ['Robot', 'Today'].includes(page)) await q.screenshot({ path: `${SHOTS}/offline-${vp}-${page.replace(/\W+/g, '_')}.png` });
  }
  // The crash: offline, change page, back online.
  await go('Roster');
  await go('Robot');
  await q.locator('.demo-offline').click({ timeout: 5000 }).catch(() => check(false, `${vp}: the app is there to go back online`));
  await q.waitForTimeout(800);
  check((await q.locator('.app').count()) === 1, `${vp}: offline, change page, back online: the app is still there`);
  check((await q.locator('.offline-tag').count()) === 0, `${vp}: back online, the label is gone`);
  check(!errors.length, `${vp}: no page errors${errors.length ? ` (${errors[0]})` : ''}`);
  await c2.close();
}
await b.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
