// Pinned chats as big circles at the top of the 4.0 chat list
// (src/components/chat/ChatHome.jsx), in demo mode, in a real browser.
//
//   npx vite --port 5640 --strictPort &          (or build + npx vite preview)
//   node scripts/check-pins.mjs [--port 5640] [--vp phone,ipad,desk]
//
// Checks: pinning from the hold menu moves a chat out of the list into a
// circle, with Undo; three to a row; nothing sticks out sideways or runs into
// the next circle's name; the dot, the @, the muted bell; Mute, Hide and Unpin from the
// circle; search still finds a pinned chat; a pin on a chat that's gone shows
// nothing; pinning moves things, and doesn't with Reduce Motion.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
function playwright() {
  for (const paths of [null, ['/opt/node-tools/node_modules'], ['/usr/local/lib/node_modules']]) {
    try {
      return require(paths ? require.resolve('playwright', { paths }) : 'playwright');
    } catch {
      /* next */
    }
  }
  throw new Error('Playwright is needed (npm i -g playwright, or /opt/node-tools)');
}
const argv = process.argv.slice(2);
const opt = (name, def) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : def);
const BASE = `http://localhost:${opt('port', '5640')}`;
const { chromium, devices } = playwright();
const SIZES = {
  phone: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
  ipad: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  desk: { viewport: { width: 1440, height: 900 } },
};
let pass = 0;
let fail = 0;
const check = (ok, msg) => {
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
const browser = await chromium.launch();

async function open(vp, { reduce = false } = {}) {
  const ctx = await browser.newContext({ ...SIZES[vp], reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(() => {
    const set = { 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': '1', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' };
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
    // How many animations pinning started.
    window.__moves = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...a) {
      if (this.closest('[data-c4key]')) window.__moves++;
      return animate.apply(this, a);
    };
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.goto(`${BASE}/?demo&open=view:chat`);
  await page.locator('.c4-row').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}
// Your choices, straight into the demo's saved data.
const setPrefs = async (page, prefs) => {
  await page.evaluate((prefs) => {
    const key = Object.keys(localStorage).find((k) => /^ftc32313-demo-v\d+$/.test(k));
    const d = JSON.parse(localStorage[key]);
    let p = d.profiles.find((x) => x.name === 'Asher Mosseri');
    if (!p) d.profiles.push((p = { id: 'asher-mosseri', name: 'Asher Mosseri' }));
    p.chatList = prefs;
    localStorage[key] = JSON.stringify(d);
  }, prefs);
  await page.reload();
  await page.locator('.c4-row').first().waitFor();
  await page.waitForTimeout(800);
};
const circles = (page) => page.locator('.c4-pinned .c4-pin-name').allTextContents();
const rows = (page) => page.locator('.c4-rows > .c4-row .c4-name').allTextContents();
const menu = async (page, name, item) => {
  await page.locator('[data-c4key]', { hasText: name }).first().locator('button.sr-only').evaluate((b) => b.click());
  await page.locator('.c4-menu .more-row', { hasText: new RegExp(`^${item}$`) }).click();
  await page.waitForTimeout(450);
};
const DM = 'Leonard Brandt';

for (const vp of opt('vp', 'phone,ipad,desk').split(',')) {
  const { ctx, page } = await open(vp);
  check((await circles(page)).length === 0 && (await rows(page)).includes(DM), `${vp}: nothing pinned: a plain list`);
  // Press and hold (a phone or iPad), or right-click.
  const row = page.locator('.c4-row', { hasText: DM }).first();
  if (vp === 'desk') await row.click({ button: 'right' });
  else {
    const b = await row.boundingBox();
    const cdp = await ctx.newCDPSession(page);
    const at = [{ x: b.x + 100, y: b.y + 20 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at });
    await page.waitForTimeout(600);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await page.waitForTimeout(300);
  const items = await page.locator('.c4-menu .more-row').allTextContents();
  check(items.join() === 'Pin,Mute,Hide', `${vp}: holding a row: ${items.join(', ')}`);
  await page.evaluate(() => (window.__moves = 0));
  await page.locator('.c4-menu .more-row', { hasText: 'Pin' }).click();
  await page.waitForTimeout(450);
  check((await circles(page)).join() === DM && !(await rows(page)).includes(DM), `${vp}: pinned: a circle at the top, and gone from the list`);
  check(await page.evaluate(() => window.__moves > 0), `${vp}: and it moved there`);
  await page.locator('.toast button', { hasText: 'Undo' }).click();
  await page.waitForTimeout(450);
  check((await circles(page)).length === 0 && (await rows(page)).includes(DM), `${vp}: Undo puts it back`);

  // The same hold on a circle.
  await menu(page, DM, 'Pin');
  const pin = page.locator('.c4-pinned').first();
  if (vp === 'desk') await pin.click({ button: 'right' });
  else {
    const b = await pin.boundingBox();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + 50 }] });
    await page.waitForTimeout(600);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await page.waitForTimeout(300);
  const own = await page.locator('.c4-menu .more-row').allTextContents();
  check(own.join() === 'Unpin,Mute,Hide', `${vp}: holding a circle: ${own.join(', ')}`);
  await page.locator('.c4-menu .more-row', { hasText: 'Mute' }).click();
  await page.waitForTimeout(400);
  check((await page.locator('.c4-pinned.muted .c4-pin-muted').count()) === 1, `${vp}: muted: a bell on the circle`);
  await menu(page, DM, 'Unmute');
  await menu(page, DM, 'Hide');
  check((await circles(page)).length === 0 && !(await rows(page)).includes(DM) && (await page.locator('.c4-fold', { hasText: 'Hidden (1)' }).count()) === 1, `${vp}: hiding a pinned chat puts it under Hidden`);

  // Every kind at once, one of them gone.
  await setPrefs(page, { 'dm:asher-mosseri--leonard-brandt': 'pin', general: 'pin', cad: 'pin', programming: 'pin', 'team-management': 'pin', parts: 'pin', electrical: 'pin', mechanical: 'pin', assembly: 'pin', 'gone-channel': 'pin', announcements: 'pin' });
  const names = await circles(page);
  check(names.length === 9 && !names.includes('#announcements') && (await rows(page))[0] === '#announcements', `${vp}: nine circles; a chat that's gone shows nothing; announcements still lead the list`);
  const m = await page.evaluate(() => {
    const home = document.querySelector('.c4-home');
    const box = home.getBoundingClientRect();
    const pins = [...document.querySelectorAll('.c4-pinned')].map((el) => {
      const pic = el.querySelector('.c4-pin-pic').getBoundingClientRect();
      const name = el.querySelector('.c4-pin-name');
      const n = name.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(name);
      const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      return { text: name.textContent, top: Math.round(pic.top), w: pic.width, h: pic.height, left: pic.left, right: pic.right, n: [n.left, n.right, n.top, n.bottom], picBottom: pic.bottom, lines };
    });
    return { wide: home.scrollWidth - home.clientWidth, left: box.left, right: box.right, pins };
  });
  const perRow = [...new Set(m.pins.map((p) => p.top))].map((t) => m.pins.filter((p) => p.top === t).length);
  check(perRow.join() === '3,3,3', `${vp}: three to a row (${perRow.join()})`);
  check(m.wide <= 0 && m.pins.every((p) => p.left >= m.left + 4 && p.right <= m.right - 4), `${vp}: nothing sticks out sideways`);
  check(m.pins.every((p) => Math.abs(p.w - p.h) < 1 && p.w >= 68), `${vp}: round and big (${m.pins[0].w}px)`);
  check(m.pins.every((p) => p.n[2] >= p.picBottom && !m.pins.some((q) => q !== p && q.top === p.top && q.n[0] < p.n[1] && p.n[0] < q.n[1])), `${vp}: names under their circles, none into the next`);
  check(m.pins.filter((p) => !/[- ]/.test(p.text)).every((p) => p.lines === 1), `${vp}: a one-word name isn't cut in two (${m.pins.filter((p) => p.lines > 1).map((p) => p.text).join(' ')})`);
  check((await page.locator('.c4-pinned .c4-at').count()) + (await page.locator('.c4-pinned .c4-dot').count()) >= 2, `${vp}: unread and mentions show on the circles`);
  // Search still finds it.
  await page.locator('.c4-search').click();
  await page.locator('.chat-side input, .c4-page input').first().fill('CAD link');
  await page.waitForTimeout(900);
  check(/Leonard/.test((await page.locator('.chat-side').first().textContent()) || ''), `${vp}: search still finds a pinned chat's messages`);
  check(!page.errors.length, `${vp}: no page errors ${page.errors.join(' ')}`);
  await ctx.close();
}
{
  const { ctx, page } = await open('phone', { reduce: true });
  await page.evaluate(() => (window.__moves = 0));
  await menu(page, DM, 'Pin');
  check((await circles(page)).join() === DM && (await page.evaluate(() => window.__moves)) === 0, 'Reduce Motion: pinned, with nothing moving');
  // Tapping a circle opens the chat.
  await page.locator('.c4-pin-main').first().click();
  await page.locator('.c4-head').waitFor({ timeout: 5000 });
  check(/Leonard/.test(await page.locator('.c4-head').textContent()), 'a tap opens the chat');
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
