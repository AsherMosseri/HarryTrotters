// Browser check for New Year's (src/newyear) in the app, on a pretend clock:
// it comes up at midnight by itself, over whatever's open, without losing what
// was being typed; taps set off more; once closed it doesn't come back.
//   node node_modules/vite/bin/vite.js --port 5650 --strictPort   (in another shell)
//   node scripts/check-new-year.mjs --port 5650 [--out DIR]
import { createRequire } from 'node:module';
import { checks } from './assert.mjs';

const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright');
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const BASE = `http://localhost:${arg('port', '5650')}/`;
const OUT = arg('out', '');
const { eq, ok, done } = checks();
const SEED = { 'welcome-seen-v1': '1', 'seen-version': '"4.0.0"', 'seen-log-3.0': '1', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' };

const browser = await chromium.launch();
// The page's clock starts at `start` and runs on from there. version.json's
// own date would correct it, so it isn't there.
async function open(start, { w = 390, h = 844, who = 'member', view = 'home', seen = SEED, reduce = false, site = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: reduce ? 'reduce' : 'no-preference', hasTouch: w < 1300 });
  // site: what the site says the time is (null: it can't be asked).
  await ctx.route('**/version.json*', (r) => (site ? setTimeout(() => r.fulfill({ json: {}, headers: { date: new Date(site).toUTCString() } }).catch(() => {}), 1500) : r.abort()));
  await ctx.addInitScript(
    ([startAt, keep]) => {
      const Real = Date;
      const base = Number(sessionStorage.getItem('ny-base')) || Real.now();
      sessionStorage.setItem('ny-base', base);
      const now = () => startAt + (Real.now() - base);
      window.Date = class extends Real {
        constructor(...a) {
          super(...(a.length ? a : [now()]));
        }
        static now() {
          return now();
        }
      };
      for (const [k, v] of Object.entries(keep)) if (localStorage.getItem(k) == null) localStorage.setItem(k, v);
    },
    [Date.parse(start), seen],
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}?demo${who === 'member' ? '=member' : ''}&open=view:${view}`);
  await page.waitForSelector('.sidebar, .bottom-nav, .bnav, nav', { timeout: 30000 });
  return { page, ctx, errors };
}
const up = (p) => p.locator('.ny').count();
const shot = (p, name) => OUT && p.screenshot({ path: `${OUT}/ny-${name}.png` });

// ---- midnight, with the app open and someone typing ----
{
  const { page, ctx, errors } = await open('2027-01-01T04:59:46Z', { view: 'chat' });
  await page.waitForTimeout(2500);
  eq(await up(page), 0, 'before midnight: nothing');
  const box = page.locator('textarea:visible, input[type=text]:visible').first();
  const typed = (await box.count()) > 0;
  ok(typed, '(a page with something to type in)');
  if (typed) await box.fill('half a thought');
  await page.waitForSelector('.ny', { timeout: 20000 });
  const late = await page.evaluate(() => Date.now() - Date.parse('2027-01-01T05:00:00Z'));
  ok(late >= 0 && late < 2500, `it comes up at midnight (${late} ms after)`);
  await page.keyboard.type('xyz');
  await page.waitForTimeout(6500);
  await shot(page, 'midnight');
  eq(await page.locator('.ny-year').textContent().then((s) => s.trim()), '2027', 'the year');
  ok(await page.locator('.ny-word').evaluateAll((w) => w.every((e) => getComputedStyle(e).opacity === '1')), 'the words are all there');
  ok(await page.evaluate(() => document.querySelector('.ny').contains(document.elementFromPoint(200, 800))), 'it covers the whole app');
  await page.mouse.click(120, 300);
  await page.waitForTimeout(300);
  await shot(page, 'tap');
  eq(await up(page), 1, 'a tap doesn’t close it');
  await page.locator('.ny-close').click();
  await page.waitForTimeout(400);
  eq(await up(page), 0, 'the × does');
  if (typed) {
    eq(await box.inputValue(), 'half a thought', 'what was being typed is still there, and nothing typed at the fireworks is');
    ok(await box.evaluate((e) => document.activeElement === e), '…with the cursor in it');
  }
  await page.waitForTimeout(1500);
  eq(await up(page), 0, 'it doesn’t come back by itself');
  await page.reload();
  await page.waitForTimeout(3500);
  eq(await up(page), 0, 'opened again: not again');
  eq(errors, [], 'no errors');
  await ctx.close();
}
// ---- the first open later that day, on each size, with and without 4.0 ----
for (const [name, o] of Object.entries({ phone: {}, small: { w: 320, h: 568 }, side: { w: 844, h: 390 }, ipad: { w: 1180, h: 820, who: 'owner' }, desk: { w: 1440, h: 900, who: 'owner' } })) {
  const { page, ctx, errors } = await open('2027-01-01T18:00:00Z', o);
  ok(await page.waitForSelector('.ny', { timeout: 15000 }).then(() => true, () => false), `${name}: opened on January 1: it plays`);
  await page.waitForTimeout(6000);
  await shot(page, name);
  const fit = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.ny-word, .ny-year')].map((e) => e.getBoundingClientRect());
    const hint = document.querySelector('.ny-hint').getBoundingClientRect();
    const x = document.querySelector('.ny-close').getBoundingClientRect();
    return { in: r.every((b) => b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight), hint: r.every((b) => b.bottom <= hint.top + 1), x: r.every((b) => b.top >= x.bottom - 1 || b.right <= x.left), size: x.width };
  });
  eq(fit, { in: true, hint: true, x: true, size: 46 }, `${name}: the words fit, clear of the hint and the ×`);
  await page.goBack().catch(() => {});
  await page.waitForTimeout(500);
  eq(await up(page), 0, `${name}: the phone’s back closes it`);
  ok(page.url().startsWith(BASE), `${name}: …and the app is still there`);
  eq(errors, [], `${name}: no errors`);
  await ctx.close();
}
// ---- animations off, and the days around it ----
{
  const { page, ctx } = await open('2027-01-01T18:00:00Z', { reduce: true });
  await page.waitForSelector('.ny', { timeout: 15000 });
  await page.waitForTimeout(1500);
  const pic = () => page.evaluate(() => document.querySelector('.ny-sky').toDataURL().length + document.querySelector('.ny-paper').toDataURL());
  const a = await pic();
  await page.mouse.click(100, 300);
  await page.waitForTimeout(700);
  ok(a === (await pic()), 'animations off: a picture that stands still, also when it’s tapped');
  eq(await page.locator('.ny-hint').count(), 0, '…and it doesn’t ask for taps');
  await shot(page, 'calm');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  eq(await up(page), 0, 'Escape closes it');
  await ctx.close();
}
for (const [day, why] of [['2026-12-31T18:00:00Z', 'December 31'], ['2027-01-02T18:00:00Z', 'January 2']]) {
  const { page, ctx } = await open(day);
  await page.waitForTimeout(3500);
  eq(await up(page), 0, `${why}: nothing`);
  await ctx.close();
}
// ---- a clock that's wrong: the site knows better ----
{
  const { page, ctx } = await open('2027-01-01T18:00:00Z', { site: '2026-12-20T18:00:00Z' });
  let seen = 0;
  for (let i = 0; i < 24; i++) (await page.waitForTimeout(250), (seen += await up(page)));
  eq(seen, 0, 'the clock says January 1, the site December 20: never comes up');
  await ctx.close();
  const b = await open('2026-06-10T18:00:00Z', { site: '2027-01-01T18:00:00Z' });
  ok(await b.page.waitForSelector('.ny', { timeout: 15000 }).then(() => true, () => false), 'the clock says June, the site January 1: it plays');
  await b.ctx.close();
}
// ---- another tab, and a video in full screen ----
{
  const { page, ctx } = await open('2027-01-01T18:00:00Z', { w: 1440, h: 900 });
  await page.waitForSelector('.ny', { timeout: 15000 });
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('new-year-seen')).length).then((n) => eq(n, 0, 'nobody touched it yet: not marked seen'));
  await page.mouse.click(300, 300);
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('new-year-seen')).map((k) => localStorage.getItem(k)));
  eq(keys, ['2027'], 'a tap: marked seen, for this person');
  await ctx.close();
}
{
  const { page, ctx } = await open('2027-01-01T04:59:45Z', { w: 1440, h: 900 });
  await page.evaluate(() => {
    const b = Object.assign(document.createElement('button'), { id: 'fs', textContent: 'x' });
    b.onclick = () => (window.heard = (window.heard || 0) + 1) && !document.fullscreenElement && b.requestFullscreen();
    b.style.cssText = 'position:fixed;top:300px;left:600px;z-index:99999';
    document.body.append(b);
  });
  await page.click('#fs');
  await page.waitForTimeout(19000);
  eq(await up(page), 0, 'something full screen at midnight: it waits');
  await page.evaluate(() => document.exitFullscreen());
  ok(await page.waitForSelector('.ny', { timeout: 5000 }).then(() => true, () => false), '…and comes up after');
  await ctx.close();
}
{
  // Closed in one tab while the other was behind it.
  const { page, ctx } = await open('2027-01-01T04:59:45Z', { w: 1440, h: 900 });
  await page.evaluate(() => {
    const set = localStorage.setItem.bind(localStorage);
    const key = Object.keys(localStorage).find((k) => k.startsWith('page-tips'));
    set(key.replace('page-tips', 'new-year-seen'), '2027');
  });
  await page.waitForTimeout(18000);
  eq(await up(page), 0, 'closed in another tab: not again in this one');
  await ctx.close();
}
await browser.close();
done('New Year in the app');
