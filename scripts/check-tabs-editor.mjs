// Edit tabs on a phone, in a real browser with real touches:
//   node scripts/check-tabs-editor.mjs --port 5641      (a running dev server)
// A swipe over a row scrolls and moves nothing; the dots drag a tab, and the
// list scrolls along when it's held near an edge; Save and Cancel are in view.
import { createRequire } from 'node:module';
import { checks } from './assert.mjs';

const require = createRequire(import.meta.url);
let pw;
for (const paths of [null, ['/opt/node-tools/node_modules'], ['/usr/local/lib/node_modules']]) {
  try {
    pw = require(paths ? require.resolve('playwright', { paths }) : 'playwright');
    break;
  } catch {
    /* next */
  }
}
const port = process.argv[process.argv.indexOf('--port') + 1] || '5641';
const { eq, ok, done } = checks();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw.chromium.launch();
for (const who of ['', '=member']) {
  const name = who ? '3.12' : '4.0';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route(/^https:\/\//, (r) => r.abort());
  await ctx.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'welcome-seen-v1': '1', 'seen-version': '"4.0.0"', 'seen-log-3.0': '1', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' })) localStorage.setItem(k, v);
  });
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${port}/?demo${who}&open=view:today`);
  await page.locator('.app').waitFor({ timeout: 60000 });
  await sleep(1500);
  await page.locator('.phone-me:visible, button[aria-label^="You"]:visible').first().click();
  await page.locator('button:has-text("Edit tabs")').click();
  await page.locator('.tabs-list li').first().waitFor();
  await sleep(500);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
  const order = () => page.locator('.tabs-list li .grow').evaluateAll((l) => l.map((x) => x.firstChild.textContent));
  const scrolled = () => page.locator('.tabs-editor').evaluate((d) => d.scrollTop);
  const at = async (sel, i) => {
    const b = await page.locator(`.tabs-list li ${sel}`).nth(i).boundingBox();
    return [b.x + Math.min(20, b.width / 2), b.y + b.height / 2];
  };
  const start = await order();

  const foot = await page.locator('.tabs-editor button:text-is("Save")').boundingBox();
  ok(foot.y + foot.height <= 844, `${name}: Save is in view before any scrolling`, JSON.stringify(foot));

  const [x, y] = await at('.grow', 9);
  await touch('touchStart', x, y);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', x, y - i * 18);
    await sleep(16);
  }
  await touch('touchEnd');
  await sleep(500);
  eq(await order(), start, `${name}: a swipe over a row moves no tab`);
  ok((await scrolled()) > 60, `${name}: and it scrolls the list`, String(await scrolled()));

  // A tab from below, by its dots, held near the top: the list comes along.
  await page.locator('.tabs-editor').evaluate((d) => (d.scrollTop = 9999));
  await sleep(200);
  const last = start.length - 2;
  const [gx, gy] = await at('.tabs-grip', last);
  await touch('touchStart', gx, gy);
  for (let i = 1; i <= 20; i++) {
    await touch('touchMove', gx, gy + ((75 - gy) * i) / 20);
    await sleep(16);
  }
  await sleep(2500);
  await touch('touchEnd');
  await sleep(400);
  const after = await order();
  ok(after.indexOf(start[last]) <= 2, `${name}: held at the top, a tab from the bottom gets there`, `${start[last]} at ${after.indexOf(start[last])}`);
  eq([...after].sort(), [...start].sort(), `${name}: no tab lost`);
  eq(await page.locator('.tabs-list .switch').count(), 0, `${name}: no switches for the whole team here`);

  // A finger isn't a ruler: it drifts off the dots on the way down.
  const top = () => page.locator('.tabs-editor').evaluate((d) => (d.scrollTop = 0));
  const drag = async (from, to, { drift = 0, steps = 25 } = {}) => {
    await touch('touchStart', from[0], from[1]);
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', from[0] + (drift * i) / steps, from[1] + ((to - from[1]) * i) / steps);
      await sleep(20);
    }
  };
  const floating = () => page.locator('.tabs-list li.dragging').count();
  for (const drift of [30, 70, 200]) {
    await top();
    await sleep(200);
    const was = await order();
    await drag(await at('.tabs-grip', 1), (await at('.tabs-grip', 6))[1] + 6, { drift });
    await touch('touchEnd');
    await sleep(400);
    eq([(await order()).indexOf(was[1]), await floating()], [6, 0], `${name}: a finger drifting ${drift}px sideways still carries the tab and lets it go`);
  }
  // Down to the Save bar, where every drag to the bottom ends.
  await top();
  await sleep(200);
  const was = await order();
  await drag(await at('.tabs-grip', 0), foot.y + foot.height / 2);
  await sleep(2500);
  await touch('touchEnd');
  await sleep(400);
  eq([(await order()).indexOf(was[0]) >= was.length - 2, await floating()], [true, 0], `${name}: held over the Save bar, it goes to the end and lets go there`);
  await touch('touchStart', 200, 300);
  for (let i = 1; i <= 15; i++) {
    await touch('touchMove', 200, 300 + i * 20);
    await sleep(16);
  }
  await touch('touchEnd');
  await sleep(600);
  ok((await scrolled()) < 200, `${name}: and the list scrolls back up after`, String(await scrolled()));
  // The lowest dots in view: holding them, or moving up a row, never sends the tab down.
  const lowest = async () => {
    const bar = await page.locator('.tabs-foot').boundingBox();
    const n = await page.locator('.tabs-grip').evaluateAll((l, y) => l.filter((g) => g.getBoundingClientRect().bottom < y).length, bar.y);
    return n - 1;
  };
  await top();
  await sleep(200);
  let low = await lowest();
  let had = await order();
  await touch('touchStart', ...(await at('.tabs-grip', low)));
  await sleep(1000);
  await touch('touchEnd');
  await sleep(300);
  eq(await order(), had, `${name}: holding the lowest dots still moves nothing`);
  await top();
  await sleep(200);
  low = await lowest();
  had = await order();
  const g = await at('.tabs-grip', low);
  await drag(g, g[1] - 51, { steps: 15 });
  await sleep(500);
  await touch('touchEnd');
  await sleep(300);
  eq((await order()).indexOf(had[low]), low - 1, `${name}: the lowest one dragged up a row goes up a row`);
  // Let go outside the pop-up's list, or interrupted (a call): it's put down.
  await top();
  await sleep(200);
  await drag(await at('.tabs-grip', 3), 20);
  await touch('touchCancel');
  await sleep(300);
  eq([await floating(), await page.locator('.tabs-editor').count()], [0, 1], `${name}: an interrupted drag puts the tab down`);
  await ctx.close();
}
// A mouse, in a narrow window, let go outside the pop-up: the tab is put down
// and the pop-up stays.
{
  const ctx = await browser.newContext({ viewport: { width: 700, height: 900 }, serviceWorkers: 'block' });
  await ctx.route(/^https:\/\//, (r) => r.abort());
  await ctx.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'welcome-seen-v1': '1', 'seen-version': '"4.0.0"', 'seen-log-3.0': '1', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' })) localStorage.setItem(k, v);
  });
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${port}/?demo&open=view:today`);
  await page.locator('.app').waitFor({ timeout: 60000 });
  await sleep(1500);
  await page.locator('.phone-me:visible, button[aria-label^="You"]:visible').first().click();
  await page.locator('button:has-text("Edit tabs")').click();
  await page.locator('.tabs-list li').first().waitFor();
  await sleep(500);
  const names = () => page.locator('.tabs-list li .grow').evaluateAll((l) => l.map((x) => x.firstChild.textContent));
  const was = await names();
  const b = await page.locator('.tabs-grip').nth(1).boundingBox();
  const to = await page.locator('.tabs-grip').nth(4).boundingBox();
  await page.mouse.move(b.x + 10, b.y + 20);
  await page.mouse.down();
  for (let i = 1; i <= 25; i++) {
    await page.mouse.move(b.x + 10 - ((b.x + 6) * i) / 25, b.y + 20 + ((to.y - b.y + 6) * i) / 25);
    await sleep(16);
  }
  await page.mouse.up();
  await sleep(400);
  eq([await page.locator('.tabs-editor').count(), (await names()).indexOf(was[1]), await page.locator('.tabs-list li.dragging').count()], [1, 4, 0], 'a mouse let go outside the pop-up, the tab lands and the pop-up stays');
  await ctx.close();
}
await browser.close();
done();
