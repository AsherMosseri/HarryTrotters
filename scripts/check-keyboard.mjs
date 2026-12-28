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
  { id: 'coins', view: 'today', open: ['.coin-pill', '.coins-tabs button:text-is("Send")'], box: '.coins-send input[maxlength="140"]' },
  { id: 'coins-amount', view: 'today', open: ['.coin-pill', '.coins-tabs button:text-is("Send")'], box: '.coins-send input[type=number]' },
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
  { id: 'outreach', view: 'outreach', open: [btn('Log an event')], box: '.or-dialog input[type=number]', last: true },
];

const browser = await chromium.launch();
for (const c of CASES.filter((x) => !ONLY.length || ONLY.includes(x.id))) {
  // A Home Screen app on an iPhone 13: the whole screen, no Safari bars.
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, colorScheme: SCHEME });
  await ctx.addInitScript(() => {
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
      open(kb, top, follow) {
        sim.h = innerHeight - kb;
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
  await box.focus();
  await page.evaluate(([kb, top, follow]) => window.__kb.open(kb, top, follow), [KB, pan, FOLLOW]);
  await sleep(1800);
  if (c.type) await box.pressSequentially(c.type, { delay: 40 });
  const m = await page.evaluate(
    ([sel, last, listSel, kb, top, sheet, firstSel]) => {
      const all = document.querySelectorAll(sel);
      const el = last ? all[all.length - 1] : all[0];
      const H = window.innerHeight;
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
      // The winter look's frost (the page's corner art) sits low on a page
      // shortened by the keyboard, over what you're reading: hidden while typing.
      const sc = document.querySelector('.app-scroll');
      const frost = sc && /url\(/.test(getComputedStyle(sc).backgroundImage);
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
    [c.box, !!c.last, c.list || '', KB, pan, !!c.sheet, c.first || ''],
  );
  const tag = `${c.id}${FOLLOW ? ' (panned, fixed follows)' : PAN ? ' (panned)' : ''}`;
  check(m.kbOpen && m.focused, `${tag}: the keyboard counts as up and the box has focus`);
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
    await page.evaluate(([kb, top]) => {
      const add = (css) => {
        const d = document.createElement('div');
        d.className = 'kb-sim-paint';
        d.style.cssText = `position:fixed;left:0;right:0;z-index:2147483647;pointer-events:none;${css}`;
        document.documentElement.append(d); // not in body: --follow moves body
      };
      add(`top:${top + innerHeight - kb}px;height:${kb}px;background:repeating-linear-gradient(45deg,#555 0 10px,#666 10px 20px);opacity:.92`);
      if (top) add(`top:0;height:${top}px;background:rgb(255 0 0 / 25%)`);
    }, [KB, pan]);
    await page.screenshot({ path: `${SHOTS}/kb-${c.id}${FOLLOW ? '-follow' : PAN ? '-pan' : ''}-${SCHEME}.png` });
  }
  check(!errors.length, `${tag}: no page errors${errors.length ? `: ${errors[0]}` : ''}`);
  await ctx.close();
}
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
