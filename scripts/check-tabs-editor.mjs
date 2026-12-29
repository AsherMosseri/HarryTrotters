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
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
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
  await ctx.close();
}
await browser.close();
done();
