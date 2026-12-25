// Your own shift, with and without 4.0, in demo mode in a real browser (fix
// batch B review), and the status strip's first visit.
//
//   npx vite --port 5640 --strictPort &          (or build + npx vite preview)
//   node scripts/check-shift-clock.mjs [--port 5640] [--vp phone,desk] [--shots DIR]
//
// Checks:
//   member   a teammate without 4.0 (?demo=member) has the ⏱ in the top bar
//            and its pop-up, as before 4.0's shift card: the running shift's
//            pill opens the pop-up (End shift now, notes, subteam), End shift
//            now opens the lab log, the ⏱ starts a new shift, and its pop-up
//            has Cancel shift, which takes it back. Today's open-shift button
//            opens the pop-up too. No 4.0 card on Shifts.
//   owner    4.0 (?demo, the owner): no clock in the top bar; the Shifts card
//            starts a shift, shows Cancel shift for 2 minutes (then End), and
//            focus follows the card's button (Start → Cancel shift → End, and
//            back to Start after Cancel shift).
//   band     a first visit (nothing saved for the status strip), without the
//            demo's yellow strip: the header is the page's own top color, the
//            Appearance note (data-band-old) stays off, and the strip and the
//            theme-color tag come along with the theme (not a browser tab's
//            Home Screen app, so they can).
//
// Exit code 1 if anything fails.
import { createRequire } from 'module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);

function playwright() {
  for (const paths of [null, ['/opt/node-tools/node_modules'], ['/usr/local/lib/node_modules']]) {
    try {
      return require(paths ? require.resolve('playwright', { paths }) : 'playwright');
    } catch {
      /* next */
    }
  }
  throw new Error('playwright is not installed');
}
const { chromium, devices } = playwright();

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const PORT = arg('port', '5640');
const VPS = arg('vp', 'phone,desk').split(',');
const SHOTS = arg('shots', '');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
const check = (ok, what) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
};

const seen = (page) => {
  for (const [k, v] of [
    ['welcome-seen-v1', 'true'],
    ['seen-version', '"4.0.0"'],
    ['seen-log-3.0', 'true'],
    ['versions-renumbered', '1'],
    ['v246-merged', '1'],
    ['look-picker', JSON.stringify({ first: true, season: '2026' })],
  ])
    localStorage.setItem(k, v);
  return page;
};
async function context(browser, vp, init = seen) {
  const ctx = await browser.newContext(vp === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 900 } });
  // Once per tab: a reload keeps what the app saved.
  await ctx.addInitScript(
    ([fn]) => {
      if (sessionStorage.getItem('check-seen')) return;
      sessionStorage.setItem('check-seen', '1');
      new Function(`return (${fn})`)()(null);
    },
    [init.toString()],
  );
  return ctx;
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const count = (page, sel) => page.locator(sel).filter({ visible: true }).count();
// Clicks time out after 5 seconds (a missing button fails its part quickly).
const TIMEOUT = 5000;
const textCount = (page, sel, re) => page.locator(sel, { hasText: re }).filter({ visible: true }).count();

async function member(browser, vp) {
  const ctx = await context(browser, vp);
  const page = await ctx.newPage();
  page.setDefaultTimeout(TIMEOUT);
  await page.goto(`http://localhost:${PORT}/?demo=member&open=view:shifts`);
  await page.locator('.app').waitFor();
  await sleep(2500);
  check((await count(page, '.shift-pill')) === 1, `${vp} member: the running shift's clock is in the top bar`);
  check((await count(page, '.s4-card')) === 0, `${vp} member: no 4.0 shift card on Shifts`);
  await page.locator('.shift-pill').filter({ visible: true }).first().click();
  await sleep(500);
  const pop = page.locator('.shift-pop');
  check(await pop.isVisible(), `${vp} member: the clock opens its pop-up`);
  check((await pop.locator('textarea').count()) === 1 && (await pop.locator('select[aria-label=Subteam]').count()) === 1, `${vp} member: the pop-up has the note and subteam`);
  check((await pop.locator('.shift-earlier .chip').count()) === 3, `${vp} member: the pop-up fixes the start (−15 min, −30 min, −1 h)`);
  await shot(page, `member-${vp}-pop`);
  await pop.locator('button', { hasText: /^End (shift )?now$/ }).click();
  await sleep(800);
  const done = page.locator('button', { hasText: /^Done$/ }).filter({ visible: true });
  check((await done.count()) > 0, `${vp} member: End shift now asks for the lab log`);
  if (await done.count()) await done.first().click();
  await sleep(1200);
  // "Logged. Nice work.": Close.
  const close = page.locator('.ll-backdrop button', { hasText: /^Close$/ }).filter({ visible: true });
  if (await close.count()) await close.first().click();
  await sleep(600);
  check((await count(page, '.shift-btn')) === 1 && (await count(page, '.shift-pill')) === 0, `${vp} member: after the lab log, the top bar's ⏱ starts a shift`);
  await page.locator('.shift-btn').filter({ visible: true }).first().click();
  await sleep(1000);
  check((await count(page, '.shift-pill')) === 1, `${vp} member: the ⏱ started a shift (its clock shows)`);
  await page.locator('.shift-pill').filter({ visible: true }).first().click();
  await sleep(500);
  const cancel = page.locator('.shift-pop button', { hasText: /^Cancel shift$/ });
  check((await cancel.count()) === 1, `${vp} member: the new shift's pop-up has Cancel shift`);
  await shot(page, `member-${vp}-started`);
  if (await cancel.count()) await cancel.click();
  await sleep(1000);
  check((await count(page, '.shift-pill')) === 0 && (await count(page, '.shift-btn')) === 1, `${vp} member: Cancel shift took it back`);
  // Today's open-shift button (the pit button while on a shift) opens the pop-up.
  await page.locator('.shift-btn').filter({ visible: true }).first().click();
  await sleep(1000);
  await page.goto(`http://localhost:${PORT}/?demo=member&open=view:today`);
  await page.locator('.app').waitFor();
  await sleep(2000);
  const pit = page.locator('.pit-btn.on').filter({ visible: true });
  if (await pit.count()) {
    await pit.first().click();
    await sleep(500);
    check(await page.locator('.shift-pop').isVisible(), `${vp} member: Today's shift button opens the top bar's pop-up`);
  } else console.log(`     (${vp} member: no shift button on Today to try)`);
  await ctx.close();
}

async function owner(browser, vp) {
  const ctx = await context(browser, vp);
  const page = await ctx.newPage();
  await page.clock.install();
  await page.goto(`http://localhost:${PORT}/?demo&open=view:shifts`);
  await page.locator('.app').waitFor();
  await page.clock.runFor(3000);
  check((await count(page, '.shift-pill, .shift-btn')) === 0, `${vp} 4.0: no clock in the top bar`);
  const card = page.locator('.s4-card');
  check(await card.isVisible(), `${vp} 4.0: your shift's card on Shifts`);
  const start = card.locator('button', { hasText: /Start shift/ });
  await start.focus();
  await start.press('Enter');
  await page.clock.runFor(1500);
  const cancel = card.locator('button', { hasText: /^Cancel shift$/ });
  check((await cancel.count()) === 1, `${vp} 4.0: a new shift's card has Cancel shift`);
  const focused = () => page.evaluate(() => (document.activeElement && document.activeElement !== document.body ? document.activeElement.innerText.trim() : 'body'));
  check((await focused()) === 'Cancel shift', `${vp} 4.0: focus moves from Start shift to Cancel shift (${await focused()})`);
  // At 2 minutes Cancel shift turns into End, and focus follows.
  await page.clock.runFor(2 * 60000 + 6000);
  check((await card.locator('button', { hasText: /^End$/ }).count()) === 1 && (await cancel.count()) === 0, `${vp} 4.0: after 2 minutes the card has End`);
  check((await focused()) === 'End', `${vp} 4.0: focus moves from Cancel shift to End (${await focused()})`);
  await ctx.close();

  // Cancel shift: the toast, and focus back on Start shift.
  const ctx2 = await context(browser, vp);
  const p2 = await ctx2.newPage();
  await p2.goto(`http://localhost:${PORT}/?demo&open=view:shifts`);
  await p2.locator('.app').waitFor();
  await sleep(2500);
  const card2 = p2.locator('.s4-card');
  await card2.locator('button', { hasText: /Start shift/ }).click();
  await sleep(1200);
  const c2 = card2.locator('button', { hasText: /^Cancel shift$/ });
  await c2.focus();
  await c2.press('Enter');
  await sleep(1200);
  check((await textCount(p2, '.toast', /Shift canceled/)) === 1, `${vp} 4.0: Cancel shift says Shift canceled`);
  const f2 = await p2.evaluate(() => (document.activeElement && document.activeElement !== document.body ? document.activeElement.innerText.trim() : 'body'));
  check(/Start shift/.test(f2), `${vp} 4.0: focus moves from Cancel shift to Start shift (${f2})`);
  await ctx2.close();
}

// A first visit without the demo's yellow strip: data-demo is never set
// (the demo's data still loads, it reads the address), and nothing is saved
// for the strip.
async function band(browser, vp, scheme) {
  const init = (page) => {
    const set = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (this === document.documentElement && name === 'data-demo') return;
      return set.call(this, name, value);
    };
    return page;
  };
  // Once: nothing saved for the strip yet (a reload keeps what the app saves).
  const both = (page) => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('status-band')) localStorage.removeItem(k);
    for (const [k, v] of [
      ['welcome-seen-v1', 'true'],
      ['seen-version', '"4.0.0"'],
      ['seen-log-3.0', 'true'],
      ['versions-renumbered', '1'],
      ['v246-merged', '1'],
      ['look-picker', JSON.stringify({ first: true, season: '2026' })],
    ])
      localStorage.setItem(k, v);
    return page;
  };
  const ctx = await browser.newContext({ ...(vp === 'phone' ? devices['iPhone 13'] : { viewport: { width: 1440, height: 900 } }), colorScheme: scheme });
  await ctx.addInitScript(
    ([a, b]) => {
      new Function(`return (${a})`)()(null);
      if (sessionStorage.getItem('check-seen')) return;
      sessionStorage.setItem('check-seen', '1');
      new Function(`return (${b})`)()(null);
    },
    [init.toString(), both.toString()],
  );
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${PORT}/?demo&open=view:today`);
  await page.locator('.app').waitFor();
  await sleep(3000);
  const m = await page.evaluate(() => {
    const root = document.documentElement;
    const probe = document.createElement('div');
    probe.style.background = 'var(--page-top)';
    document.body.append(probe);
    const top = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const head = document.querySelector('.phone-top, .v4-head, .page-head, .sb-top');
    return {
      demo: root.hasAttribute('data-demo'),
      palette: root.getAttribute('data-palette'),
      top,
      head: head ? getComputedStyle(document.querySelector('.phone-top') || root).getPropertyValue('--top').trim() : '',
      headBg: document.querySelector('.phone-top') ? getComputedStyle(document.querySelector('.phone-top')).backgroundColor : '',
      band: root.style.getPropertyValue('--band'),
      old: root.hasAttribute('data-band-old'),
      strip: getComputedStyle(document.querySelector('.status-bar-band')).backgroundColor,
      meta: document.querySelector('meta[name=theme-color]').getAttribute('content'),
    };
  });
  const rgb = (s) => (/(\d+(\.\d+)?)[ ,]+(\d+(\.\d+)?)[ ,]+(\d+(\.\d+)?)/.exec(s || '') || []).filter((_, i) => i === 1 || i === 3 || i === 5).map((v) => Math.round(Number(v)));
  const color = (s) => (/^color\(srgb/.test(s) ? rgb(s).map((v, i) => Math.round(Number(/srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(s)[i + 1]) * 255)) : rgb(s));
  const same = (a, b) => a.length === 3 && b.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= 2);
  const top = color(m.top);
  check(!m.demo && !!m.palette, `${vp} ${scheme} first visit: no demo strip, a theme on (${m.palette})`);
  check(!m.band, `${vp} ${scheme} first visit: nothing pinned for the header (--band ${m.band || 'unset'})`);
  if (vp === 'phone') check(same(color(m.headBg), top), `${vp} ${scheme} first visit: the header is the page's top (${m.headBg} on ${m.top})`);
  check(!m.old, `${vp} ${scheme} first visit: no "shows from the next launch" note`);
  check(same(color(m.strip), top), `${vp} ${scheme} first visit: the strip came along with the theme (${m.strip})`);
  check(same(color(m.meta), top), `${vp} ${scheme} first visit: the theme-color tag is the page's top (${m.meta})`);
  await shot(page, `band-first-${vp}-${scheme}`);
  // The next launch: the saved color, from the first paint.
  await page.reload();
  await page.locator('.app').waitFor();
  const early = await page.evaluate(() => ({ strip: document.querySelector('.status-bar-band').style.backgroundColor, band: document.documentElement.style.getPropertyValue('--band') }));
  check(same(color(early.strip), top) && same(color(early.band), top), `${vp} ${scheme} next launch: strip and header pinned to the theme's top from the start (${early.strip})`);
  await shot(page, `band-next-${vp}-${scheme}`);
  await ctx.close();
}

const browser = await chromium.launch();
// A step that can't go on (a button that isn't there) fails its part and the rest still run.
const part = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    check(false, `${name}: stopped (${String(e.message).split('\n')[0]})`);
  }
};
for (const vp of VPS) {
  await part(`${vp} member`, () => member(browser, vp));
  await part(`${vp} 4.0`, () => owner(browser, vp));
  for (const scheme of ['light', 'dark']) await part(`${vp} ${scheme} first visit`, () => band(browser, vp, scheme));
}
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
