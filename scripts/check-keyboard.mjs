// Typing in forms and sheets on a phone with the on-screen keyboard up, in a
// real browser in demo mode. Chromium has no iPhone keyboard, so this one is
// made up: window.visualViewport is replaced before the app loads, and when a
// box is focused it shrinks by the keyboard's height (336px: an iPhone 13's
// keyboard with its suggestion bar), optionally panned the way iOS pans to
// show a box the keyboard would cover. keyboard.js and the CSS then do what
// they do on a real iPhone. For each screen it checks that:
//   - the box you're typing in is on screen, above the keyboard,
//   - nothing covers it (a button row, a header),
//   - nothing shows through under a button row, and there's no empty band
//     between the form and the keyboard or above the form,
//   - a box with results under it (a search) leaves room to see them.
//
//   npx vite --port 5640 --strictPort &
//   node scripts/check-keyboard.mjs [--port 5640] [--only coins,wish] [--pan] [--shots DIR]
//
//   --kb N   the keyboard's height (default 336; 380 adds the bar iOS puts
//            over it in Safari, Done and the arrows)
//   --pan    iOS pans the view up to show the box (the box sits low on the screen)
//   --follow with --pan: what's fixed on screen (the app, pop-ups) is already
//            drawn where the panned view starts, the way the reports from the
//            iPhone look (the app pushed down by the pan, a gap on top, the
//            bottom under the keyboard). visualViewport.offsetTop still says
//            how far the view panned. Without it, fixed things stay put and
//            only the view moves (what the spec says).
//   --shrink the page itself gets shorter with the keyboard (innerHeight, 100dvh, everything
//            fixed), as iOS 26 does to a Home Screen app: nothing reads as covered
//
// Then the page itself (--only page for these alone): iOS can leave a
// Home Screen app as short as it was above the keyboard, with a blank band
// below ("the app opens squished"). Each way that can look is made up here
// (the page's height, visualViewport, the keyboard's leftovers, after a
// resume, a rotation, a cold start, with a box focused or not), and the app
// has to fill the screen again by itself within about 2 seconds, and leave
// alone the windows that really are short (iPad, a browser tab, Android).
//
// What it can't show: how iOS really pans and sizes things. That needs a real iPhone.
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
  throw new Error('Playwright is needed (npm i -g playwright, or /opt/node-tools)');
}

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const PORT = Number(opt('port', 5640));
const BASE = `http://localhost:${PORT}`;
const ONLY = opt('only', '').split(',').filter(Boolean);
const PAN = argv.includes('--pan') || argv.includes('--follow');
const FOLLOW = argv.includes('--follow');
const SHRINK = argv.includes('--shrink');
const SHOTS = opt('shots', '');
const SCHEME = opt('scheme', 'light');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const KB = Number(opt('kb', 336));

const { chromium, devices } = playwright();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
let passes = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};

// Each screen: the page, what to tap to open the form, the box to type in,
// and (for a search) the list that has to stay in view.
const btn = (text) => `button:text-is("${text}")`;
const CASES = [
  { id: 'coins', view: 'today', open: ['.coin-pill', '.coins4-acts button:text-is("Send coins")'], box: '.coins-send input[maxlength="140"]' },
  { id: 'coins-amount', view: 'today', open: ['.coin-pill', '.coins4-acts button:text-is("Send coins")'], box: '.coins-send input[type=number]' },
  { id: 'tournament', view: 'market', open: ['[data-tour=shelf-games]', btn('New tournament')], box: '.mk-tour-form input.input:not([type=number])', page: true },
  { id: 'wish', view: 'wishlist', open: [btn('Add a wish')], box: '.wish-dialog input.input', last: true },
  { id: 'roulette', view: 'arcade', open: ['[data-tour=game-roulette]', btn('A number')], box: '.arc-sheet input', sheet: true },
  { id: 'chess', view: 'arcade', open: ['[data-tour=game-chess]'], box: '.arc-sheet input[type=search]', list: '.arc-people-list', sheet: true },
  { id: 'share', view: 'arcade', open: ['[data-tour=game-typerace]', '.arc-sheet-foot button.primary', '.arc-share-top'], box: '.arc-sheet input[type=search]', list: '.arc-places', sheet: true },
  { id: 'help', view: 'today', open: ['.phone-top .me-btn', '.me-list button:text-is("Help")'], box: '.help-search input', list: '.help-scroll' },
  // From far down the list, a search still starts at its best answer.
  { id: 'help-scrolled', view: 'today', open: ['.phone-top .me-btn', '.me-list button:text-is("Help")'], scroll: '.help-scroll', box: '.help-search input', type: 'coins', first: '.help-topic', list: '.help-scroll' },
  { id: 'categories', view: 'wishlist', open: ['button[aria-label="More for the wishlist"]', '[role=menuitem]:has-text("Categories"), button:text-is("Categories")', '.dialog.wc4 button[aria-expanded]'], box: '.dialog.wc4 input[id$="-name"]' },
  { id: 'part', view: 'parts', open: ['button:has-text("Add part")'], box: '.dialog.d4 input' },
  { id: 'battery', view: 'runs', open: [btn('Add a battery')], box: '.bat-form input.input' },
  { id: 'guess', view: 'runs', open: [], box: '.guess-form input', page: true },
  { id: 'parts', view: 'parts', open: [], box: '.pt4-search, .content input[type=search]', page: true },
  { id: 'resources', view: 'resources', open: ['.content button:has-text("Add")'], box: '#rs4-url' },
  { id: 'chat', view: 'chat', open: ['.c4-row'], box: '.composer textarea', page: true },
  { id: 'sheet', view: 'checklists', open: ['.cl4-name', '.cl4-edit', '.cl-more'], box: '#cl-d-note', sheet: true },
  { id: 'question', view: 'judging', open: ['[data-tour=judging-questions]', btn('Add a question'), '.jd-add-notes'], box: '#jq-notes' },
  { id: 'outreach', view: 'outreach', open: [btn('Log an event')], box: '.or-dialog input[type=number]', last: true },
  { id: 'scout-find', view: 'scout', open: [], box: '.sq-home .sq-find input', type: '1', list: '.sq-found', page: true },
  { id: 'scout-note', view: 'scout', open: ['.sq-bot', '.sq-over', '.sq-more'], box: '.sq-flow .sq-note' },
  { id: 'scout-pit-find', view: 'scout', open: ['[data-tour=scout-tab-pit]'], box: '.sq-pit .sq-find input', type: '1', list: '.sq-found', page: true },
  { id: 'scout-pit-note', view: 'scout', open: ['[data-tour=scout-tab-pit]', '.sq-pit .sq-list .sq-row'], box: '.sq-pitone .sq-note' },
];

// The color of one point of the screen, "r,g,b".
const shade = async (page, x, y) => {
  const png = (await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).toString('base64');
  return page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(1, 1).getContext('2d');
    c.drawImage(bmp, 0, 0);
    return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',');
  }, png);
};
// 100dvh and the like, so the made-up iPhone can say how tall they are.
const simUnits = (ctx) =>
  ctx.route(/\.css(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/\b100([dls])vh\b/g, (_, k) => `var(--sim-${k}vh, 100${k}vh)`);
    await route.fulfill({ response: res, body });
  });

const browser = await chromium.launch();
for (const c of CASES.filter((x) => !ONLY.length || ONLY.includes(x.id))) {
  // A Home Screen app on an iPhone 13: the whole screen, no Safari bars.
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, colorScheme: SCHEME });
  if (SHRINK) await simUnits(ctx);
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('welcome-seen-v1', 'true');
      localStorage.setItem('seen-version', JSON.stringify('4.0.0'));
      localStorage.setItem('seen-log-3.0', 'true');
      localStorage.setItem('versions-renumbered', '1');
      localStorage.setItem('v246-merged', '1');
      const d = new Date();
      const season = String(d.getMonth() >= 10 ? d.getFullYear() : d.getFullYear() - 1);
      localStorage.setItem('look-picker', JSON.stringify({ first: true, season }));
    }
    // The pretend keyboard: the visual viewport keyboard.js reads.
    const sim = { h: innerHeight, top: 0, ls: {} };
    const fire = (t) => (sim.ls[t] || []).forEach((f) => f({ type: t }));
    const vv = {
      get height() {
        return sim.h;
      },
      get width() {
        return innerWidth;
      },
      get offsetTop() {
        return sim.top;
      },
      offsetLeft: 0,
      scale: 1,
      addEventListener: (t, f) => (sim.ls[t] ||= []).push(f),
      removeEventListener: () => {},
    };
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    window.__kb = {
      open(kb, top, follow, shrink) {
        sim.h = innerHeight - kb;
        if (shrink) {
          // <html> with a transform is what fixed things are laid out in.
          const h = sim.h;
          Object.defineProperty(window, 'innerHeight', { get: () => h, configurable: true });
          Object.defineProperty(document.documentElement, 'clientHeight', { get: () => h, configurable: true });
          document.documentElement.style.cssText += `;transform:translateZ(0);height:${h}px;--sim-dvh:${h}px`;
        }
        sim.top = top;
        // body is position: fixed (styles.css), so moving it moves everything fixed with it.
        if (follow) document.body.style.transform = `translateY(${top}px)`;
        fire('resize');
        fire('scroll');
      },
      close() {
        sim.h = innerHeight;
        sim.top = 0;
        fire('resize');
      },
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/?demo&open=view:${c.view}`);
  await page.locator('.app').waitFor({ timeout: 60000 });
  await sleep(2500);
  let opened = true;
  for (const sel of c.open) {
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
    await loc.click({ timeout: 5000 }).catch(() => (opened = false));
    await sleep(700);
  }
  const box = c.last ? page.locator(c.box).last() : page.locator(c.box).first();
  if (!opened || !(await box.count())) {
    check(false, `${c.id}: the form opened and has its box (${c.box})`);
    await ctx.close();
    continue;
  }
  if (c.scroll) await page.locator(c.scroll).evaluate((l) => (l.scrollTop = 9999));
  await box.scrollIntoViewIfNeeded();
  // The keyboard comes up as the box takes focus; iOS pans up (--pan) by
  // what it takes to show the box above the keyboard.
  const H = 844;
  const r0 = await box.boundingBox();
  const pan = PAN ? Math.max(0, Math.min(KB, Math.round(r0.y + r0.height + 12 - (H - KB)))) : 0;
  await box.dispatchEvent('pointerdown'); // you tap a box to type in it
  await box.focus();
  await page.evaluate(([kb, top, follow, shrink]) => window.__kb.open(kb, top, follow, shrink), [KB, pan, FOLLOW, SHRINK]);
  await sleep(1800);
  if (c.type) await box.pressSequentially(c.type, { delay: 40 });
  const m = await page.evaluate(
    ([sel, last, listSel, kb, top, sheet, H, firstSel]) => {
      const all = document.querySelectorAll(sel);
      const el = last ? all[all.length - 1] : all[0];
      const vis = { top, bottom: H - kb + 0 };
      vis.bottom = top + (H - kb);
      const r = el.getBoundingClientRect();
      const cx = Math.min(r.left + r.width / 2, r.left + 40);
      const cy = r.top + r.height / 2;
      const at = document.elementFromPoint(cx, cy);
      const covered = !(at === el || el.contains(at));
      const coverName = covered && at ? `${at.tagName.toLowerCase()}.${String(at.className).split(' ').slice(0, 2).join('.')}` : '';
      // Just above the keyboard and just under the top of what's visible: what's there?
      const probe = (y) => {
        const hit = document.elementFromPoint(window.innerWidth / 2, y);
        if (!hit) return 'nothing';
        if (hit === document.body || hit === document.documentElement || hit.id === 'root') return 'page background';
        if (hit.matches('.panel-backdrop')) return 'dimmed backdrop';
        return '';
      };
      let listRoom = null;
      if (listSel) {
        const l = document.querySelector(listSel);
        if (l) {
          const lr = l.getBoundingClientRect();
          listRoom = Math.max(0, Math.min(lr.bottom, vis.bottom) - Math.max(lr.top, vis.top));
        }
      }
      // A button row pinned to the bottom of the box that scrolls: it must sit
      // flush on the keyboard (or the visible bottom), or the form scrolls by
      // underneath it.
      let under = 0;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (!/(auto|scroll)/.test(getComputedStyle(a).overflowY)) continue;
        const ar = a.getBoundingClientRect();
        const edge = Math.min(ar.bottom, vis.bottom);
        for (const b of a.querySelectorAll('*')) {
          const bs = getComputedStyle(b);
          if (bs.position !== 'sticky' || bs.bottom === 'auto' || !b.offsetHeight) continue;
          const br = b.getBoundingClientRect();
          if (br.bottom <= edge + 1) under = Math.max(under, Math.round(edge - br.bottom));
        }
        break;
      }
      // The winter look's frost (the screen's corners) and a holiday's corner
      // mark: hidden while typing.
      const sc = document.querySelector('.app-scroll');
      const frost = (sc && /url\(/.test(getComputedStyle(sc).backgroundImage)) || !!document.querySelector('.ws-frost')?.getClientRects().length;
      // What pinned rows and the tab bar do: gone while typing.
      const tabs = !!document.querySelector('.bottom-nav')?.offsetHeight;
      // What's behind the keyboard (its rounded corners and slide show it): the
      // pop-up's own color, or a dark dim. Never a light block under a dark sheet.
      const back = [...document.querySelectorAll('.panel-backdrop')].pop();
      const light = (css) => {
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        c.fillStyle = css;
        c.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
        return a < 8 ? null : (0.3 * r + 0.6 * g + 0.1 * b) / 255;
      };
      const behind = back && getComputedStyle(back).boxShadow.replace(/ 0px 0px 0px [\d.e+]+px.*$/, '');
      const dlg = back?.firstElementChild && getComputedStyle(back.firstElementChild).backgroundColor;
      const f = firstSel && document.querySelector(firstSel)?.getBoundingClientRect();
      const fl = firstSel && document.querySelector(listSel)?.getBoundingClientRect();
      return {
        first: f ? Math.round(f.top - fl.top) : null,
        glare: behind && dlg && light(dlg) !== null && light(dlg) < 0.4 && light(behind) > 0.6 ? `${behind} behind a ${dlg} pop-up` : '',
        frost,
        under,
        tabs,
        focused: document.activeElement === el,
        kbOpen: document.documentElement.classList.contains('kb-open'),
        inView: r.top >= vis.top - 1 && r.bottom <= vis.bottom + 1,
        r: [Math.round(r.top), Math.round(r.bottom)],
        vis: [vis.top, vis.bottom],
        covered,
        coverName,
        below: sheet ? '' : probe(vis.bottom - 3),
        above: sheet ? '' : probe(vis.top + 16), // under the 11px status-bar strip
        listRoom,
      };
    },
    [c.box, !!c.last, c.list || '', KB, pan, !!c.sheet, H, c.first || ''],
  );
  // Behind the keyboard's see-through top: the color of what's just above it, or the page's own;
  // never white on a tinted page, nor the gray dim.
  const behind = SHRINK ? await shade(page, 195, H - KB + 24) : '';
  const want = SHRINK ? [await shade(page, 3, H - KB - 3), await page.evaluate(() => {
    const d = document.createElement('i');
    d.style.cssText = 'position:fixed;color:var(--page-end, var(--surface))';
    document.body.append(d);
    const c = getComputedStyle(d).color;
    d.remove();
    const g = new OffscreenCanvas(1, 1).getContext('2d');
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',');
  })] : [];
  const near = (a, b) => a.split(',').every((v, i) => Math.abs(v - b.split(',')[i]) <= 4);
  const tag = `${SHRINK ? 'page shrinks: ' : ''}${c.id}${FOLLOW ? ' (panned, fixed follows)' : PAN ? ' (panned)' : ''}`;
  check(m.kbOpen && m.focused, `${tag}: the keyboard counts as up and the box has focus`);
  check(!m.tabs, `${tag}: the tabs are out of the way`);
  if (SHRINK) check(want.some((w) => near(behind, w)), `${tag}: no white or gray block behind the keyboard (${behind}; just above ${want[0]}, page ${want[1]})`);
  check(m.inView, `${tag}: the box is on screen above the keyboard (box ${m.r.join('-')}, visible ${m.vis.join('-')})`);
  check(!m.covered, `${tag}: nothing covers the box${m.covered ? ` (${m.coverName})` : ''}`);
  check(!m.below, `${tag}: no empty band above the keyboard${m.below ? ` (${m.below})` : ''}`);
  check(!m.frost, `${tag}: no winter frost on the page while typing`);
  check(m.under <= 1, `${tag}: nothing shows under a pinned button row (${m.under}px strip below it)`);
  check(!m.above, `${tag}: no gap at the top${m.above ? ` (${m.above})` : ''}`);
  check(!m.glare, `${tag}: no light block behind the keyboard${m.glare ? ` (${m.glare})` : ''}`);
  if (c.first) check(m.first !== null && m.first >= 0 && m.first < 60, `${tag}: the best answer is at the top (${m.first}px from it)`);
  if (c.list) check(m.listRoom >= 120, `${tag}: room to see the results under the box (${m.listRoom}px)`);
  if (SHOTS) {
    // Paint where the keyboard is, and what iOS panned off the top.
    await page.evaluate(([kb, top, H]) => {
      const add = (css) => {
        const d = document.createElement('div');
        d.className = 'kb-sim-paint';
        d.style.cssText = `position:fixed;left:0;right:0;z-index:2147483647;pointer-events:none;${css}`;
        document.documentElement.append(d); // not in body: --follow moves body
      };
      add(`top:${top + H - kb}px;height:${kb}px;background:repeating-linear-gradient(45deg,#555 0 10px,#666 10px 20px);opacity:.92`);
      if (top) add(`top:0;height:${top}px;background:rgb(255 0 0 / 25%)`);
    }, [KB, pan, H]);
    await page.screenshot({ path: `${SHOTS}/kb-${c.id}${FOLLOW ? '-follow' : PAN ? '-pan' : ''}${SHRINK ? '-shrink' : ''}-${SCHEME}.png` });
  }
  check(!errors.length, `${tag}: no page errors${errors.length ? `: ${errors[0]}` : ''}`);
  await ctx.close();
}

/* ---------- a page left short ---------- */
const FULL = 844;
const LEFT = FULL - KB; // what was left above the keyboard
// The made-up iOS: sim.set({ layer, inner, vv, dvh, lvh }) are the heights the
// page is told; layer is the one fixed things (the app) are laid out in, made
// real by giving <html> that height and a transform. sim.heals: it measures
// again once the page reaches past the short height and scrolls, like iOS does.
async function shortPage(o) {
  const dev = o.device || 'iPhone 13';
  const vp = o.viewport || { width: 390, height: FULL };
  const ctx = await browser.newContext({ ...devices[dev], viewport: vp, screen: o.screen || vp, colorScheme: SCHEME });
  await simUnits(ctx);
  await ctx.addInitScript(
    ([start, heals, standalone, knownH]) => {
      localStorage.setItem('welcome-seen-v1', 'true');
      localStorage.setItem('seen-version', JSON.stringify('4.0.0'));
      for (const k of ['seen-log-3.0', 'versions-renumbered', 'v246-merged']) localStorage.setItem(k, '1');
      const d = new Date();
      localStorage.setItem('look-picker', JSON.stringify({ first: true, season: String(d.getMonth() >= 10 ? d.getFullYear() : d.getFullYear() - 1) }));
      if (knownH) localStorage.setItem('page-full-heights', JSON.stringify({ 390: knownH }));
      if (standalone) Object.defineProperty(navigator, 'standalone', { value: true });
      const now = {};
      const ls = {};
      const realInner = () => Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight')?.get?.call(window) ?? 0;
      const inner0 = Object.getOwnPropertyDescriptor(window, 'innerHeight').get;
      const real = () => inner0.call(window) || realInner();
      Object.defineProperty(window, 'innerHeight', { get: () => now.inner ?? now.layer ?? real(), configurable: true });
      const vv = { get height() { return now.vv ?? now.inner ?? now.layer ?? real(); }, get width() { return innerWidth; }, offsetTop: 0, offsetLeft: 0, scale: 1, addEventListener: (t, f) => (ls[t] ||= []).push(f), removeEventListener() {} };
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
      let hidden = false;
      Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
      const css = () => {
        const r = document.documentElement;
        if (!r) return;
        if (now.layer) Object.defineProperty(r, 'clientHeight', { get: () => now.layer, configurable: true });
        else delete r.clientHeight;
        r.style.transform = now.layer ? 'translateZ(0)' : '';
        r.style.height = now.layer ? `${now.layer}px` : '';
        for (const k of ['dvh', 'lvh', 'svh']) {
          const v = now[k] ?? (k === 'dvh' ? now.layer : null);
          if (v) r.style.setProperty(`--sim-${k}`, `${v}px`);
          else r.style.removeProperty(`--sim-${k}`);
        }
      };
      const sim = (window.__sim = {
        heals,
        nudges: 0,
        set(v, quiet) {
          for (const k of Object.keys(now)) delete now[k];
          Object.assign(now, v);
          css();
          if (!quiet) (ls.resize || []).forEach((f) => f({ type: 'resize' }));
        },
        hide() { hidden = true; document.dispatchEvent(new Event('visibilitychange')); },
        show() { hidden = false; document.dispatchEvent(new Event('visibilitychange')); },
      });
      // Really scrolling is up to the browser's own page, which is full here: count the asking.
      const scrollTo0 = window.scrollTo;
      window.scrollTo = (...a) => {
        scrollTo0.apply(window, a);
        if (a[1] !== 1 || !(document.querySelector('.page-floor')?.offsetHeight > innerHeight)) return;
        sim.nudges++;
        if (sim.heals) setTimeout(() => sim.set({}), 30);
        if (sim.healsOn === 'tap' && sim.session) setTimeout(() => sim.set({}), 30);
      };
      // A keyboard session from a tap: a box without a keyboard of its own gets the focus.
      document.addEventListener('focusin', (e) => { if (e.target.getAttribute?.('inputmode') === 'none') sim.session = true; }, true);
      if (start) {
        Object.assign(now, start);
        new MutationObserver((_, me) => { css(); if (document.body) me.disconnect(); }).observe(document, { childList: true, subtree: true });
      }
    },
    [o.start || null, !!o.heals, o.standalone !== false, o.known || 0],
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/?demo&open=view:${o.view || 'today'}`);
  await page.locator('.app').waitFor({ timeout: 60000 });
  await sleep(o.start ? 400 : 1500);
  const look = () =>
    page.evaluate(() => {
      const bar = document.querySelector('.bottom-nav')?.getBoundingClientRect();
      const app = document.querySelector('#root > .app')?.getBoundingClientRect();
      const c = document.documentElement.classList;
      return { bar: bar ? Math.round(bar.bottom) : 0, app: app ? Math.round(app.bottom) : 0, kb: c.contains('kb-open'), stuck: c.contains('page-stuck'), typing: /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || ''), nudges: window.__sim.nudges, scroll: scrollY };
    });
  const sim = (v, quiet) => page.evaluate(([a, q]) => window.__sim.set(a, q), [v, !!quiet]);
  const away = async (v) => {
    await page.evaluate(() => window.__sim.hide());
    await sleep(100);
    await sim(v, true); // iOS tells the page nothing
    await page.evaluate(() => window.__sim.show());
  };
  const shot = async (n) => SHOTS && page.screenshot({ path: `${SHOTS}/page-${o.id}${n ? `-${n}` : ''}-${SCHEME}.png` });
  await o.run({ page, look, sim, away, shot });
  check(!errors.length, `${o.id}: no page errors${errors.length ? `: ${errors[0]}` : ''}`);
  await ctx.close();
}
const filled = (m, h = FULL) => Math.abs(m.bar - h) <= 1 && Math.abs(m.app - h) <= 1 && !m.kb;
const at = (m) => `(bar ends at ${m.bar}, app at ${m.app}${m.kb ? ', keyboard mode' : ''}${m.stuck ? ', stretched' : ''})`;
const SHORT_ALL = { layer: LEFT };
const composer = '.composer textarea';
const openChat = async (page) => {
  const c = page.locator('.chat-list button, .c4-row, [data-tour=chat-channel]').first();
  if (!(await page.locator(composer).count())) await c.click({ timeout: 5000 });
  await page.locator(composer).waitFor({ timeout: 8000 });
};
const PAGES = [
  {
    id: 'resume', // the report: all of it short, nothing focused, iOS never lets go
    run: async ({ look, away, shot }) => {
      await away(SHORT_ALL);
      await sleep(150);
      const b = await look();
      check(b.bar === LEFT && !b.kb, `resume: this is the reported picture, the bar in the middle and nothing below ${at(b)}`);
      await shot('before');
      await sleep(2300);
      const m = await look();
      check(filled(m), `resume: fills the screen again by itself ${at(m)}`);
      check(m.nudges > 0 && m.scroll === 0, `resume: iOS was asked to measure again first (${m.nudges} times), and the page is not left scrolled`);
      await shot('after');
    },
  },
  {
    id: 'resume-heals',
    heals: true,
    run: async ({ look, away }) => {
      await away(SHORT_ALL);
      await sleep(1100);
      const m = await look();
      check(filled(m) && !m.stuck, `resume, iOS measures again when asked: full in a second, nothing stretched ${at(m)}`);
    },
  },
  {
    id: 'resume-tap', // nothing helps by itself, but iOS measures again after a tap
    run: async ({ page, look, away }) => {
      await page.evaluate(() => (window.__sim.healsOn = 'tap'));
      const meta = () => page.evaluate(() => document.querySelector('meta[name=viewport]').content);
      check(/resizes-visual/.test(await meta()), 'an iPhone is asked not to resize the page for the keyboard');
      await away(SHORT_ALL);
      await sleep(2600);
      check((await look()).stuck, 'resume-tap: stretched while nothing helps');
      check(/viewport-fit=cover/.test(await meta()), 'and the page settings are back as they were');
      await page.locator('.phone-top').tap();
      await sleep(900);
      const m = await look();
      check(filled(m) && !m.stuck, `resume-tap: one tap anywhere and it's really full ${at(m)}`);
      check(await page.evaluate(() => !document.querySelector('.page-quiet')), 'resume-tap: nothing left behind');
      const n = await page.evaluate(() => JSON.parse(localStorage.getItem('page-short-notes') || '[]'));
      check(n.length === 1 && n[0].tapped && n[0].from === LEFT, `resume-tap: and it noted what helped (${JSON.stringify(n[0] || null)})`);
    },
  },
  {
    id: 'resume-cut', // nothing helps, and what's past the short height isn't drawn
    run: async ({ page, look, away, shot }) => {
      await away(SHORT_ALL);
      await sleep(2600);
      await page.locator('.phone-top').tap();
      await sleep(1500);
      const m = await look();
      check(!m.stuck && m.bar === LEFT, `resume-cut: the tabs come back in reach instead of staying past the edge ${at(m)}`);
      await shot('cut');
      await page.locator('.bottom-nav button').last().tap();
      await sleep(700);
      const s = await page.evaluate(() => Math.round(document.querySelector('.sheet')?.getBoundingClientRect().bottom || 0));
      check(s === LEFT, `resume-cut: More ends inside the part that shows (${s})`);
      await sleep(2500);
      check(!(await look()).stuck, 'resume-cut: and it stays that way');
    },
  },
  {
    id: 'resume-typed', // the first tap opens a box: the keyboard comes, and nothing is concluded from it
    view: 'parts',
    run: async ({ page, look, sim, away }) => {
      await away(SHORT_ALL);
      await sleep(2600);
      await page.locator('.content input[type=search]').first().tap();
      await sleep(1300);
      check((await look()).kb, 'resume-typed: typing mode at once');
      await page.evaluate(() => document.activeElement.blur());
      await sleep(2600);
      const m = await look();
      check(m.stuck && m.app === FULL, `resume-typed: done typing, stretched as before ${at(m)}`);
    },
  },
  {
    id: 'resume-jumpy', // asking in the second way changes the size for a moment itself: no going round
    run: async ({ page, look, away }) => {
      await page.evaluate((left) => {
        const el = document.querySelector('meta[name=viewport]');
        window.__asks = 0;
        new MutationObserver(() => {
          const off = /viewport-fit=auto/.test(el.content);
          if (off) window.__asks++;
          window.__sim.set({ layer: left + (off ? 34 : 0), lvh: 844, svh: 844 });
        }).observe(el, { attributes: true });
      }, LEFT);
      await away(SHORT_ALL);
      await sleep(5000);
      const n = await page.evaluate(() => window.__asks);
      const m = await look();
      check(n === 1 && m.stuck, `resume-jumpy: asked once (${n}), then stretched ${at(m)}`);
    },
  },
  {
    id: 'resume-popup',
    run: async ({ page, look, away, shot }) => {
      await away(SHORT_ALL);
      await sleep(2300);
      await page.locator('.phone-top .me-btn').click();
      await sleep(600);
      const r = await page.evaluate(() => Math.round(document.querySelector('.panel-backdrop')?.getBoundingClientRect().bottom || 0));
      check(r === FULL, `stretched: a pop-up covers the whole screen too (ends at ${r})`);
      await shot('menu');
      await page.keyboard.press('Escape');
      await sleep(400);
      await sleep(1000);
      const after = await look();
      check(after.bar === LEFT && !after.kb, `and when that tap didn't bring the room back: the tabs are in reach ${at(after)}`);
    },
  },
  {
    id: 'typing-resume', // put away with the message box focused and the keyboard up
    view: 'chat',
    run: async ({ page, look, sim, away, shot }) => {
      await openChat(page);
      await page.locator(composer).tap();
      await sim({ vv: LEFT });
      await sleep(600);
      check((await look()).kb, 'typing in chat: the keyboard counts as up');
      await away(SHORT_ALL);
      await sleep(2600);
      const m = await look();
      check(m.app === FULL && !m.kb && !m.typing, `back with the box still focused and no keyboard: chat fills the screen ${at(m)}`);
      await shot('after');
      // Tap the box again: the page is still short, now for a real keyboard.
      await page.locator(composer).tap();
      await sleep(700);
      const t = await look();
      check(!t.stuck && t.app <= LEFT + 1, `typing again: the message box sits above the keyboard, not stretched under it ${at(t)}`);
      await page.evaluate(() => document.activeElement.blur());
      await sleep(1300);
      check((await look()).app === FULL, 'and done typing: full again, without the wait');
    },
  },
  {
    id: 'keyboard-gone', // the page shrank for the keyboard, and stayed when it left
    view: 'parts',
    run: async ({ page, look, sim, shot }) => {
      const box = page.locator('.content input[type=search]').first();
      await box.tap();
      await sim(SHORT_ALL);
      await sleep(700);
      const t = await look();
      check(t.kb && !t.bar && t.app === LEFT, `the page shrinks with the keyboard: still typing mode, no tabs over the keyboard ${at(t)}`);
      await shot('typing');
      await page.evaluate(() => document.activeElement.blur());
      await sleep(2100);
      const m = await look();
      check(filled(m), `the keyboard goes and the height doesn't come back: full again ${at(m)}`);
      await shot('after');
      await box.tap();
      await sleep(400);
      const t2 = await look();
      check(t2.kb && t2.app === LEFT, `typing again ${at(t2)}`);
      await page.evaluate(() => document.activeElement.blur());
      await sleep(700);
      check(filled(await look()), 'and done: full at once this time');
    },
  },
  {
    id: 'typing-resume-vv', // only visualViewport stays short
    view: 'chat',
    run: async ({ page, look, sim, away }) => {
      await openChat(page);
      await page.locator(composer).tap();
      await sim({ vv: LEFT });
      await sleep(600);
      await away({ vv: LEFT });
      await sleep(700);
      const m = await look();
      check(m.app === FULL && !m.kb, `back, only the visible area reads short: no room kept for a keyboard ${at(m)}`);
    },
  },
  // Switch apps while typing, and iOS brings the keyboard back by itself: no tap, no key.
  ...[
    ['kb-restored', {}, { layer: LEFT }, FULL],
    ['kb-restored-vv', {}, { vv: LEFT }, FULL],
    ['kb-restored-pad', { device: 'iPad Pro 11', viewport: { width: 820, height: 1180 } }, { layer: 780 }, 1180],
    ['kb-restored-pad-vv', { device: 'iPad Pro 11', viewport: { width: 820, height: 1180 } }, { vv: 780 }, 1180],
  ].map(([id, how, up, full]) => ({
    id,
    ...how,
    view: 'chat',
    run: async ({ page, look, sim, shot }) => {
      const top = up.layer || up.vv;
      const text = () => page.locator(composer).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
      await openChat(page);
      await page.locator(composer).tap();
      await sim(up);
      await sleep(600);
      const was = await text();
      await page.evaluate(() => window.__sim.hide());
      await sim({}); // the keyboard goes away with the app, and iOS says so
      await sleep(500);
      await page.evaluate(() => window.__sim.show());
      await sleep(100);
      await sim(up);
      for (const ms of [500, 2600]) {
        await sleep(ms);
        const m = await look();
        const now = await text();
        check(now <= top && Math.abs(now - was) <= 2 && !m.stuck, `the keyboard comes back with the app: the message box stays above it (box ends at ${now}, before ${was}, keyboard from ${top}) ${at(m)}`);
      }
      await shot('after');
      await page.evaluate(() => document.activeElement.blur());
      await sim({});
      await sleep(900);
      const m = await look();
      check(m.app === full && !m.kb, `and once it's gone: full ${at(m)}`);
    },
  })),
  {
    id: 'pad-bar-shrinks', // the iPad shortcut bar, when the page itself ends at it
    device: 'iPad Pro 11',
    viewport: { width: 820, height: 1180 },
    view: 'chat',
    run: async ({ page, sim }) => {
      const gap = (end) => page.locator(composer).evaluate((el, h) => Math.round(h - el.getBoundingClientRect().bottom), end);
      await openChat(page);
      await page.locator(composer).tap();
      await sleep(300);
      const was = await gap(1180);
      await sim({ layer: 1110 });
      await sleep(900);
      const now = await gap(1110);
      check(Math.abs(now - was) <= 2, `iPad, the page shortened for the shortcut bar: no second gap for it under the message box (${now}, before ${was})`);
      await sim({ vv: 1110 });
      await sleep(900);
      const over = await gap(1110);
      check(over >= 0 && over <= was + 2, `iPad, the bar over the page: the message box sits on it (${over})`);
    },
  },
  {
    id: 'pad-bar-strip', // a keyboard attached: only its shortcut bar, 55 to 70 points, and the page ends at it
    device: 'iPad Pro 11',
    viewport: { width: 1180, height: 820 },
    view: 'checklists',
    run: async ({ page, look, sim, shot }) => {
      // The colors drawn at these points.
      const colors = async (pts) => {
        const png = (await page.screenshot({ scale: 'css' })).toString('base64');
        return page.evaluate(async ([b64, at]) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d');
          c.drawImage(img, 0, 0);
          return at.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3));
        }, [png, pts]);
      };
      const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 14);
      await page.locator('button:has-text("New checklist")').first().click();
      const box = page.locator('.content input:visible, .panel-backdrop input:visible').first();
      await box.tap();
      for (const bar of [55, 70]) for (const scheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: scheme });
        await sim({ layer: 820 - bar });
        await sleep(700);
        const end = 820 - bar;
        // (The sidebar's own color between your name and its buttons: Winter's frost grows along its bottom edge.)
        const [pageEnd, strip, side, sideStrip] = await colors([[700, end - 6], [700, end + bar / 2], [171, end - 26], [171, end + bar / 2]]);
        check(near(pageEnd, strip), `iPad with a keyboard attached (${bar} points, ${scheme}): behind the shortcut bar is the page's own color (${strip}, page ${pageEnd})`);
        check(near(side, sideStrip), `and the sidebar's under the sidebar (${sideStrip}, sidebar ${side})`);
        // Chromium spreads <body>'s color past the page by itself; iPadOS doesn't: <html> needs its own.
        check(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor !== 'rgba(0, 0, 0, 0)'), 'and the page has a color of its own there');
        const b = await box.boundingBox();
        check(b.y + b.height <= end && !(await look()).kb, `the box is on screen and the app isn't squeezed for a whole keyboard`);
        await shot(`${bar}-${scheme}`);
      }
      await page.evaluate(() => document.activeElement.blur());
      await sim({});
      await sleep(2200);
      check(await page.evaluate(() => !document.documentElement.classList.contains('kb-strip')), 'and nothing stays behind once it goes');
    },
  },
  {
    id: 'always-a-bit-short', // the page is always a status bar shorter than 100lvh
    start: { layer: 797, lvh: 844, svh: 797 },
    view: 'chat',
    run: async ({ page, look, sim }) => {
      const room = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--kb-bar'));
      const seen = [];
      await openChat(page);
      await page.locator(composer).tap();
      await sleep(150);
      seen.push(await room());
      await sim({ layer: 461, lvh: 844, svh: 797 });
      await sleep(700);
      check((await look()).kb, 'a page a status bar short: the keyboard counts as up');
      await page.evaluate(() => document.activeElement.blur());
      await sim({ layer: 797, lvh: 844, svh: 797 });
      for (const ms of [100, 500, 900]) {
        await sleep(ms);
        seen.push(await room());
      }
      check(!seen.some(Boolean), `and no room is kept for a bar that isn't there (${seen.join(', ') || 'none'})`);
    },
  },
  {
    id: 'vv-only',
    run: async ({ look, away }) => {
      await away({ vv: LEFT });
      await sleep(300);
      const a = await look();
      await sleep(2500);
      const m = await look();
      check(filled(a) && filled(m), `a keyboard-tall reading with nothing focused never opens keyboard mode ${at(m)}`);
    },
  },
  {
    id: 'inner-only',
    run: async ({ look, away }) => {
      await away({ inner: LEFT });
      await sleep(2500);
      const m = await look();
      check(filled(m), `innerHeight and visualViewport short, the page itself full: nothing moves ${at(m)}`);
    },
  },
  {
    id: 'dvh-only',
    view: 'chat',
    run: async ({ look, away }) => {
      await away({ dvh: LEFT });
      await sleep(2500);
      const m = await look();
      check(m.app === FULL, `only 100dvh stays short (chat is that tall): full ${at(m)}`);
    },
  },
  {
    id: 'button-beside',
    view: 'chat',
    run: async ({ page, look, sim }) => {
      await openChat(page);
      await page.locator(composer).tap();
      await sim({ vv: LEFT });
      await sleep(500);
      await page.evaluate(() => document.activeElement.blur());
      await sleep(1500);
      check((await look()).kb, 'a button tapped beside the message box: the app keeps fitting above the keyboard');
      await sim({ vv: LEFT }, true);
      await sleep(2300);
      check(!(await look()).kb, 'but a reading that never goes back lets go in the end');
    },
  },
  {
    id: 'cold', // opened short, from the splash on
    start: SHORT_ALL,
    run: async ({ look, shot }) => {
      await sleep(2300);
      const m = await look();
      check(filled(m), `cold start, short from the first paint: full ${at(m)}`);
      await shot('after');
    },
  },
  {
    id: 'cold-lvh-known',
    start: { layer: LEFT, lvh: LEFT, svh: LEFT },
    known: 797,
    run: async ({ look }) => {
      await sleep(2300);
      const m = await look();
      check(filled(m, 797), `cold start, even 100lvh short: the height it had last time ${at(m)}`);
    },
  },
  {
    id: 'cold-lvh',
    start: { layer: LEFT, lvh: LEFT, svh: LEFT },
    run: async ({ look }) => {
      await sleep(2300);
      const m = await look();
      check(filled(m, FULL - 62), `the same, never seen full: the screen less a status bar ${at(m)}`);
    },
  },
  {
    id: 'rotate',
    run: async ({ page, look, sim, away, shot }) => {
      await away(SHORT_ALL);
      await sleep(2300);
      await page.setViewportSize({ width: FULL, height: 390 });
      await sim({ layer: 190 }, true);
      await page.evaluate(() => dispatchEvent(new Event('orientationchange')));
      await sleep(2600);
      const m = await look();
      check(m.app === 390, `turned on its side while short: as tall as the side, no more ${at(m)}`);
      await sim({});
      await sleep(700);
      const f = await look();
      check(f.app === 390 && !f.stuck, `and nothing stays stretched once iOS has it right ${at(f)}`);
      await page.setViewportSize({ width: 390, height: FULL });
      await page.evaluate(() => dispatchEvent(new Event('orientationchange')));
      await sleep(900);
      const p = await look();
      check(filled(p) && !p.stuck, `turned back: full, nothing stretched ${at(p)}`);
      await shot('after');
    },
  },
  {
    id: 'ipad-window', // Split View, Stage Manager, a floating window
    device: 'iPad Pro 11',
    viewport: { width: 820, height: 560 },
    screen: { width: 820, height: 1180 },
    run: async ({ look, away }) => {
      await sleep(2300);
      const a = await look();
      await away({});
      await sleep(2300);
      const m = await look();
      check(!a.stuck && !m.stuck && a.app === 560 && m.app === 560 && !m.nudges, `iPad, a window that really is short: left alone ${at(m)}`);
    },
  },
  {
    id: 'ipad-stale', // the window shrank and 100lvh didn't keep up
    device: 'iPad Pro 11',
    viewport: { width: 820, height: 1180 },
    run: async ({ look, away }) => {
      await away({ layer: 700 });
      await sleep(2600);
      const m = await look();
      check(!m.stuck && m.app === 700, `iPad, short for a reason we can't tell: asks iOS (${m.nudges}), never stretched ${at(m)}`);
    },
  },
  {
    id: 'tab', // Safari with its bars showing
    standalone: false,
    start: { layer: 664, lvh: 754, svh: 664 },
    run: async ({ look }) => {
      await sleep(2300);
      const m = await look();
      check(m.app === 664 && !m.stuck && !m.nudges, `a browser tab with its bars showing: left alone ${at(m)}`);
    },
  },
  {
    id: 'tab-short',
    standalone: false,
    run: async ({ look, away }) => {
      await away({ layer: 400, lvh: 754, svh: 664 });
      await sleep(2600);
      const m = await look();
      check(m.app === 664, `a tab left short: as tall as Safari shows with its bars ${at(m)}`);
    },
  },
  {
    id: 'android',
    device: 'Pixel 7',
    standalone: false,
    run: async ({ page, look, sim }) => {
      await sim({ layer: LEFT }); // interactive-widget: the page really shrinks for the keyboard
      await sleep(2600);
      const m = await look();
      check(!m.stuck && !m.kb && !m.nudges && m.app === LEFT, `Android sizes the page itself: left alone ${at(m)}`);
      check(!(await page.locator('.page-gauge').count()), 'Android: nothing is even measured');
    },
  },
];
if (!SHRINK && !PAN) for (const o of PAGES.filter((x) => !ONLY.length || ONLY.includes('page') || ONLY.includes(x.id))) await shortPage(o);
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
