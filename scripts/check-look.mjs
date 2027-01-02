// The app's shared look, in demo mode, in a real browser (fix batch B): every
// page and its tabs at phone, iPad and computer size.
//
//   npx vite --port 5640 --strictPort &          (or build + npx vite preview)
//   node scripts/check-look.mjs [options]
//
//   --port 5640          where the app is served (demo mode, ?demo)
//   --vp phone,ipad,desk iPhone 13 (390x844 as a Home Screen app, with its
//                        home indicator area), iPad on its side
//                        (1180x820), computer (1440x900); also small (iPhone SE)
//   --scheme dark        light (default), dark, or light,dark
//   --look off           the Winter look (default), a holiday's (christmas, hanukkah,
//                        kwanzaa, newyear), or off
//   --level full         the Winter look's level: medium (default), subtle or full
//   --only buttons,tabs  just some of the checks (buttons, tabs, bar, gutter, frost, coins)
//   --shots DIR          a screenshot per page
//   --verbose            every button checked, not just the ones that fail
//
// Checks:
//   buttons  a button's words and icon are centered in it (left and right room
//            within 3px), and it either fits its words or is as wide as its row
//   tabs     a row of tabs (.segmented, the shared tab style) is full width with
//            equal parts, and the open one has even room around it
//   bar      the phone tab bar: the page's last thing scrolls up clear of it
//            (and of the snow on it), and under the icons there's no more than
//            the home indicator's room
//   gutter   a scrolling table or list never has numbers under its scroll bar
//   frost    the winter frost is never on words, a control or a card, wherever
//            the page is scrolled, and never ends in a straight line
//   coins    a coin in a line of words sits at the middle of its capitals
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
  throw new Error('Playwright is needed (npm i -g playwright, or /opt/node-tools)');
}

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const PORT = Number(opt('port', 5640));
const BASE = `http://localhost:${PORT}`;
const VPS = opt('vp', 'phone,ipad,desk').split(',');
const SCHEMES = opt('scheme', 'light').split(',');
const LOOK = opt('look', 'winter');
const LEVEL = opt('level', 'medium');
const ONLY = opt('only', 'buttons,tabs,bar,gutter,frost,coins').split(',');
const SHOTS = opt('shots', '');
const VERBOSE = argv.includes('--verbose');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const { chromium, devices } = playwright();
const SIZES = {
  phone: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
  small: { ...devices['iPhone SE'] },
  ipad: { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: false, deviceScaleFactor: 1 },
  desk: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
// A Home Screen app on an iPhone 13: the status bar and home indicator areas
// (Chromium has no safe areas of its own, so the app's CSS gets them written in).
// The top is 0: with status-bar-style "default" the page starts below the status bar.
const SAFE = { phone: { top: 0, bottom: 34 }, small: { top: 0, bottom: 0 } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
let passes = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  if (!ok || VERBOSE) console.log(ok ? 'PASS' : 'FAIL', msg);
};

// ---------- what's measured on each page ----------
// Buttons: the words and icon (the union of what's drawn inside) against the
// button's own box, inside its border and padding.
const measureButtons = (page) =>
  page.evaluate(() => {
    const bad = [];
    let n = 0;
    const SEL = '.btn, .chip, .segmented button, .seg button, [role=tab]';
    const seen = new Set();
    for (const b of document.querySelectorAll(SEL)) {
      if (seen.has(b) || !b.offsetParent) continue;
      seen.add(b);
      const r = b.getBoundingClientRect();
      if (r.width < 24 || r.height < 16 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      // Hidden behind a pop-up, or a tab bar's own scroll: skip what can't be seen.
      const s = getComputedStyle(b);
      if (s.visibility === 'hidden' || +s.opacity === 0) continue;
      // Rows laid out on purpose with their parts apart (a picker showing its
      // value at the end) say so with space-between.
      if (/space-between|space-around/.test(s.justifyContent)) continue;
      // What's drawn: text (a range over it) and elements that aren't just wrappers.
      const parts = [];
      const walk = (el) => {
        for (const c of el.childNodes) {
          if (c.nodeType === 3) {
            if (!c.textContent.trim()) continue;
            // Just the words, not the spaces around them (JSX's "<Icon /> Add"
            // keeps a space that isn't drawn as anything).
            const t = c.textContent;
            const range = document.createRange();
            range.setStart(c, t.length - t.trimStart().length);
            range.setEnd(c, t.trimEnd().length);
            for (const q of range.getClientRects()) if (q.width > 0.5) parts.push(q);
          } else if (c.nodeType === 1) {
            const cs = getComputedStyle(c);
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'absolute' || cs.position === 'fixed') continue;
            const q = c.getBoundingClientRect();
            if (q.width < 0.5 || q.height < 0.5) continue;
            // An icon, or anything drawn as a shape (a coin, a count's pill),
            // counts as its whole box (its drawing has room around it on purpose).
            const shape = /^(svg|img|canvas)$/i.test(c.tagName) || cs.backgroundImage !== 'none' || !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderTopWidth) > 0;
            if (!shape && (c.children.length || [...c.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()))) walk(c);
            else parts.push(q);
          }
        }
      };
      walk(b);
      if (!parts.length) continue;
      n++;
      const left = Math.min(...parts.map((q) => q.left));
      const right = Math.max(...parts.map((q) => q.right));
      const inL = r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
      const inR = r.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
      // Words cut off (an ellipsis) fill the box: centered by definition.
      if (right - left >= inR - inL - 1) continue;
      const gapL = left - inL;
      const gapR = inR - right;
      const text = (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const name = `"${text}" (${b.tagName.toLowerCase()}.${String(b.className).trim().split(/\s+/).slice(0, 3).join('.')})`;
      if (Math.abs(gapL - gapR) > 3) {
        bad.push(`${name} not centered: ${Math.round(gapL)}px left, ${Math.round(gapR)}px right`);
        continue;
      }
      // Fits its words, or fills its row (or is one of equal parts of it).
      const extra = gapL + gapR;
      if (extra <= 28) continue;
      const parent = b.parentElement;
      const pr = parent.getBoundingClientRect();
      const ps = getComputedStyle(parent);
      const pw = pr.width - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight) - parseFloat(ps.borderLeftWidth) - parseFloat(ps.borderRightWidth);
      // Full width (a tile's buy button keeps a few px from the tile's edges).
      if (r.width >= pw - 10) continue;
      const sibs = [...parent.children].filter((x) => x !== b && x.offsetParent && x.tagName === b.tagName);
      if (sibs.length && sibs.every((x) => Math.abs(x.getBoundingClientRect().width - r.width) < 2)) continue;
      // In a grid or a row that shares out its room on purpose (flex: 1).
      if (ps.display.includes('grid') || parseFloat(s.flexGrow) > 0) continue;
      if (s.minWidth !== 'auto' && s.minWidth !== '0px' && parseFloat(s.minWidth) >= r.width - 1) {
        bad.push(`${name} wider than its words (min-width ${s.minWidth}, ${Math.round(extra)}px spare)`);
        continue;
      }
      bad.push(`${name} wider than its words (${Math.round(extra)}px spare, ${Math.round(r.width)} of ${Math.round(pw)}px)`);
    }
    return { n, bad };
  });

// Tabs: each row of the shared tab style (.segmented with role=tablist, or a
// .seg-tabs) spans its container, its buttons are equal, and the open one
// has the same room on each side.
const measureTabs = (page) =>
  page.evaluate(() => {
    const bad = [];
    let n = 0;
    for (const row of document.querySelectorAll('.seg-tabs, .segmented[role=tablist], .seg[role=tablist]')) {
      if (!row.offsetParent) continue;
      const rr = row.getBoundingClientRect();
      if (rr.width < 40 || rr.bottom < 0 || rr.top > innerHeight) continue;
      n++;
      const bs = [...row.children].filter((b) => b.offsetParent && b.matches('button, [role=tab]'));
      const name = `${String(row.className).split(/\s+/).slice(0, 3).join('.')} (${bs.map((b) => b.innerText.trim().split('\n')[0]).join(' / ')})`;
      const ws = bs.map((b) => b.getBoundingClientRect().width);
      // More tabs than fit: they keep their words whole and the row scrolls.
      if (row.scrollWidth > row.clientWidth + 2) continue;
      // Every word keeps some room inside its tab (Milestones touched the
      // open tab's edge on an iPhone 13).
      for (const b of bs) {
        const r = document.createRange();
        r.selectNodeContents(b);
        const t = r.getBoundingClientRect();
        const q = b.getBoundingClientRect();
        if (t.width && Math.min(t.left - q.left, q.right - t.right) < 3.5) bad.push(`${name}: "${b.innerText.trim().split('\n')[0]}" is ${Math.round(Math.min(t.left - q.left, q.right - t.right))}px from its tab's edge`);
      }
      // A toolbar's tab row (iPad and computer): each tab sized to its word.
      const toolbar = innerWidth > 760 && row.matches('.robot-toolbar > *, .llp-toolbar > *');
      // Equal, except a part that's only as wide as its word needs (with its
      // padding): a long word (Tasks' Milestones on a phone) keeps its room
      // and the others share the rest equally.
      const needOf = (b) => {
        const r = document.createRange();
        r.selectNodeContents(b);
        const st = getComputedStyle(b);
        return r.getBoundingClientRect().width + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
      };
      const rest = bs.filter((b) => b.getBoundingClientRect().width > needOf(b) + 2).map((b) => b.getBoundingClientRect().width);
      const atWord = bs.length - rest.length;
      if (!toolbar && (rest.length ? Math.max(...rest) - Math.min(...rest) > 2 || (atWord && Math.min(...ws) < Math.max(...rest) - 2) : false))
        bad.push(`${name}: parts not equal (${ws.map(Math.round).join(', ')}px)`);
      const parent = row.parentElement;
      const pr = parent.getBoundingClientRect();
      const ps = getComputedStyle(parent);
      const pw = pr.width - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight);
      // Full width, unless it shares its line with something (a search box beside it).
      const alone = [...parent.children].filter((x) => x.offsetParent && x !== row).every((x) => {
        const q = x.getBoundingClientRect();
        return q.bottom <= rr.top + 1 || q.top >= rr.bottom - 1;
      });
      // Up to 560px, 720px for four, the row for five or more (past that two
      // tabs read as banners); .seg-fit is sized to its words.
      const cap = bs.length >= 5 ? Infinity : bs.length === 4 ? 720 : 560;
      // A toolbar's tab row (iPad and computer) stays sized to its words on a
      // tab where the search beside it hides (the Lab log's Team).
      const fit = row.matches('.seg-fit') || toolbar;
      // Robot's toolbar (version, Upload, the tabs, Delete version) keeps one
      // line on iPad and computer, as it had before the shared tab style.
      if (toolbar && row.parentElement.matches('.robot-toolbar')) {
        const tops = [...row.parentElement.children].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect());
        const lines = new Set(tops.map((q) => Math.round((q.top + q.bottom) / 2 / 12))).size;
        if (lines > 1) bad.push(`${name}: Robot's toolbar takes ${lines} lines`);
      }
      if (alone && !fit && rr.width < Math.min(pw, cap) - 2) bad.push(`${name}: ${Math.round(rr.width)} of ${Math.round(pw)}px wide`);
      // Sharing its line with a worded button (a toolbar: Robot's View / Pins
      // / Sandbox / Compare beside Delete version): sized to its words, so the
      // button keeps its one line. (An icon button or a search box beside it
      // is fine: Tasks' row and its search.)
      const beside = [...parent.children].filter((x) => {
        if (!x.offsetParent || x === row) return false;
        const q = x.getBoundingClientRect();
        return !(q.bottom <= rr.top + 1 || q.top >= rr.bottom - 1) && [...(x.matches('button') ? [x] : x.querySelectorAll('button'))].some((b) => b.offsetParent && b.innerText.trim());
      });
      if (beside.length) {
        // Equal parts: each as wide as the longest word (a toolbar's: each its own).
        const need = bs.map((b) => {
          const r = document.createRange();
          r.selectNodeContents(b);
          const st = getComputedStyle(b);
          return r.getBoundingClientRect().width + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
        });
        const rs = getComputedStyle(row);
        const natural = (toolbar ? need.reduce((a, b) => a + b, 0) : Math.max(...need) * bs.length) + (parseFloat(rs.columnGap) || 0) * (bs.length - 1) + parseFloat(rs.paddingLeft) + parseFloat(rs.paddingRight);
        if (rr.width > natural + 24) bad.push(`${name}: stretched to ${Math.round(rr.width)}px (its words need ${Math.round(natural)}px) beside ${beside.map((b) => `"${b.innerText.trim().split('\n')[0]}"`).join(', ')}`);
        for (const b of beside.flatMap((x) => (x.matches('button') ? [x] : [...x.querySelectorAll('button')])))
          if (b.offsetParent && b.innerText.trim() && b.getBoundingClientRect().height > parseFloat(getComputedStyle(b).lineHeight || '20') * 1.7 + 16) bad.push(`${name}: "${b.innerText.trim()}" beside it wraps`);
      }
      const on = bs.find((b) => b.getAttribute('aria-selected') === 'true' || b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true');
      if (on) {
        const q = on.getBoundingClientRect();
        const top = q.top - rr.top;
        const bottom = rr.bottom - q.bottom;
        if (Math.abs(top - bottom) > 1.5) bad.push(`${name}: the open tab has ${Math.round(top)}px above, ${Math.round(bottom)}px below`);
        // A dot or count inside a tab sits apart from its word.
        for (const d of on.parentElement.querySelectorAll('.dot, .tab-dot, .seg-dot, .ms-dot, .tk-ms-dot')) {
          const dq = d.getBoundingClientRect();
          const word = d.parentElement;
          for (const t of word.childNodes) {
            if (t.nodeType !== 3 || !t.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(t);
            const tq = range.getBoundingClientRect();
            if (dq.left < tq.right - 1 && dq.right > tq.left + 1 && dq.top < tq.bottom && dq.bottom > tq.top) bad.push(`${name}: a dot sits on the word "${t.textContent.trim()}"`);
          }
        }
      }
    }
    // The pages' own old tab rows that should be the shared style now.
    for (const row of document.querySelectorAll('[role=tablist]')) {
      if (!row.offsetParent || row.closest('.bottom-nav, .sidebar, .more4, .sheet-head')) continue;
      if (row.matches('.seg-tabs, .segmented, .seg, .chips, .chip-row, .tabs-scroll') || row.querySelector('.chip')) continue;
      const rr = row.getBoundingClientRect();
      if (rr.width < 40 || rr.bottom < 0 || rr.top > innerHeight) continue;
      // (Recorded, not failed: some rows are a different kind of control.)
      bad.push(`note: tab row ${row.tagName.toLowerCase()}.${String(row.className).split(/\s+/).slice(0, 2).join('.')} isn't the shared tab style`);
    }
    return { n, bad };
  });

// The phone's tab bar: the page's last thing can scroll up clear of it, and
// the room under the icons.
const measureBar = (page) =>
  page.evaluate(() => {
    const bar = document.querySelector('.bottom-nav');
    const sc = document.querySelector('.app-scroll');
    if (!bar || !sc || !bar.offsetParent) return null;
    const br = bar.getBoundingClientRect();
    // The snow piled on the bar (components/winter/BarSnow.jsx), all of it there: how far it
    // reaches above the bar, and what of the bar's own it lies on (nothing, please).
    const snowOn = [];
    let snowTop = br.top;
    const kids = [...bar.querySelectorAll('.bn-icon svg, .bn-label, .bn-badge, .bn-live')].map((el) => [el, el.getBoundingClientRect()]);
    for (const cv of bar.querySelectorAll('.bar-snow canvas')) {
      cv.getAnimations().forEach((a) => a.finish());
      const r = cv.getBoundingClientRect();
      const k = cv.width / r.width;
      const a = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      const ink = (x, y) => a[(Math.floor((y - r.top) * k) * cv.width + Math.floor((x - r.left) * k)) * 4 + 3] > 90;
      for (let y = r.top; y < r.bottom - 1; y++)
        for (let x = 0; x < r.width - 1; x++) {
          if (!ink(x, y)) continue;
          snowTop = Math.min(snowTop, y);
          for (const [el, q] of kids) if (x > q.left && x < q.right && y > q.top && y < q.bottom) snowOn.push(el.className?.baseVal ?? el.className);
        }
      if (document.elementFromPoint(195, r.bottom - 25)?.closest('.bar-snow')) snowOn.push('a tap');
    }
    const snowUp = Math.round(br.top - snowTop);
    const clear = snowTop;
    // What a page pins to its bottom (Learn's Skip bar, a match's score) keeps clear of the snow wherever you've scrolled.
    const pinned = [];
    for (const at of [0, 60]) {
      sc.scrollTop = at;
      for (const el of sc.querySelectorAll('button, input, textarea, a, p, span, b')) {
        const q = el.getBoundingClientRect();
        if (q.bottom <= clear + 1 || q.bottom > br.top + 1 || q.height < 4 || !el.offsetParent) continue;
        if (!el.matches('button, input, textarea, a') && ![...el.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim())) continue;
        let p = el;
        while (p && p !== sc && !(/sticky|fixed/.test(getComputedStyle(p).position) && getComputedStyle(p).bottom !== 'auto')) p = p.parentElement;
        if (p && p !== sc && p.getBoundingClientRect().bottom > br.top - 24) pinned.push(`${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/)[0]} ends at ${Math.round(q.bottom)}`);
      }
    }
    // Lists of their own inside the page, at their ends too.
    for (const el of sc.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
    sc.scrollTop = sc.scrollHeight;
    // The last thing drawn in the page (deepest bottom edge).
    let last = null;
    const sr = sc.getBoundingClientRect();
    for (const el of sc.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      if (s.position === 'fixed' || s.visibility === 'hidden' || !el.offsetParent) continue;
      // Things you read or tap (text, pictures, controls), not the boxes around them.
      const own = [...el.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim()) || el.matches('img, svg, canvas, button, input, select, textarea, video');
      if (!own) continue;
      const q = el.getBoundingClientRect();
      if (q.height < 4 || q.width < 4) continue;
      // Inside a box of its own that scrolls (a chat's messages): that box's business.
      if (q.bottom > sr.bottom + 1) continue;
      if (!last || q.bottom > last.bottom) last = { bottom: q.bottom, name: `${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/)[0]}` };
    }
    const icons = [...bar.querySelectorAll('.bn-label')].map((l) => l.getBoundingClientRect().bottom);
    const under = icons.length ? br.bottom - Math.max(...icons) : 0;
    const barBg = getComputedStyle(bar).backgroundColor;
    // The page's own color just above the bar, at its left margin: the first
    // ancestor there with a solid background (the page's own, or the Arcade's).
    // rgb(), rgba() or color(srgb 0-1 ...) (what color-mix() computes to) as [r, g, b, a].
    const rgb = (c) => {
      const m = /color\(srgb ([^)]+)\)/.exec(c);
      if (m) {
        const [r, g, b, a = 1] = m[1].split(/[ /]+/).filter(Boolean).map(Number);
        return [r * 255, g * 255, b * 255, a];
      }
      return (/rgba?\(([^)]+)\)/.exec(c)?.[1] || '').split(/[ ,/]+/).filter(Boolean).map(Number);
    };
    let el = document.elementFromPoint(3, clear - 3);
    let pageBg = null;
    for (; el && el !== document.documentElement; el = el.parentElement) {
      const c = rgb(getComputedStyle(el).backgroundColor);
      if (c.length >= 3 && (c[3] ?? 1) > 0.6 && !el.matches('.app-scroll')) { pageBg = c; break; }
    }
    const root = getComputedStyle(document.documentElement);
    const probe = document.createElement('i');
    probe.style.color = root.getPropertyValue('--page-end').trim() || 'white';
    document.body.append(probe);
    const pageEnd = rgb(getComputedStyle(probe).color);
    probe.remove();
    const bg = pageBg || pageEnd;
    // The bar's own color: --nav-bg (with the snow, its background is a gradient).
    const bp = document.createElement('i');
    bp.style.color = 'var(--nav-bg, transparent)';
    bar.append(bp);
    const navBg = getComputedStyle(bp).color;
    bp.remove();
    const b = rgb(navBg !== 'rgba(0, 0, 0, 0)' ? navBg : barBg);
    const diff = b.length < 3 || bg.length < 3 ? 999 : Math.round(Math.abs(b[0] - bg[0]) + Math.abs(b[1] - bg[1]) + Math.abs(b[2] - bg[2]));
    const covered = !!document.querySelector('.panel-backdrop, .app.chat-mode');
    return { clear: Math.round(clear), last, under: Math.round(under), barTop: Math.round(br.top), barBg, snowUp, snowOn: [...new Set(snowOn)], pinned: [...new Set(pinned)], diff, pageBg: bg, covered };
  });

// Scrolling boxes with numbers at their right edge: the scroll bar's room.
// A coin in a line of words (not in a flex or grid row, which centers it
// anyway): its middle at the middle of the words' capitals and numbers.
const measureCoins = (page) =>
  page.evaluate(() => {
    const bad = [];
    let n = 0;
    for (const c of document.querySelectorAll('.jcoin')) {
      if (!c.offsetParent) continue;
      const q = c.getBoundingClientRect();
      if (q.bottom < 0 || q.top > innerHeight || q.width < 6) continue;
      const parent = c.parentElement;
      if (/flex|grid/.test(getComputedStyle(parent).display)) continue;
      const words = [...parent.childNodes].find((t) => t.nodeType === 3 && t.textContent.trim());
      if (!words) continue;
      n++;
      const z = document.createElement('span');
      z.style.cssText = 'display:inline-block;width:0;height:0';
      parent.insertBefore(z, c);
      const base = z.getBoundingClientRect().bottom;
      z.remove();
      const capMid = base - (0.727 * parseFloat(getComputedStyle(parent).fontSize)) / 2;
      const off = (q.top + q.bottom) / 2 - capMid;
      if (Math.abs(off) > 2) bad.push(`"${parent.innerText.trim().slice(0, 30)}": the coin sits ${Math.round(Math.abs(off))}px ${off > 0 ? 'low' : 'high'}`);
    }
    return { n, bad };
  });

const measureGutter = (page) =>
  page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      if (!/(auto|scroll)/.test(s.overflowY) || el.scrollHeight <= el.clientHeight + 2 || !el.offsetParent || el.matches('.app-scroll')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 120 || r.height < 60) continue;
      // Classic scroll bars take room (offsetWidth > clientWidth); overlay ones
      // (phones, Mac: up to ~15px while it's being dragged) draw over the
      // right edge unless the box leaves room.
      const room = s.scrollbarGutter.includes('stable') || el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth) > 2;
      const pad = parseFloat(s.paddingRight);
      if (room || pad >= 10) continue;
      const edge = r.right - parseFloat(s.borderRightWidth);
      for (const t of el.querySelectorAll('td, th, .mono, [class*=num], [class*=amt], [class*=coins], .count-up')) {
        const q = t.getBoundingClientRect();
        if (!q.width || q.bottom < r.top || q.top > r.bottom) continue;
        if (!/\d/.test(t.innerText || '')) continue;
        if (q.right > edge - 16) {
          bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/).slice(0, 2).join('.')}: "${t.innerText.trim().slice(0, 12)}" ends ${Math.round(edge - q.right)}px from the scroll bar's edge`);
          break;
        }
      }
    }
    return bad;
  });

// Frost: four canvases over the screen (components/winter/Frost.jsx). Nothing
// it drew may be on words, a picture, a control or a card, and it ends in
// points: not at the strip under the status bar, nor at its canvas's edge.
const measureFrost = (page) =>
  page.evaluate(() => {
    const cvs = [...document.querySelectorAll('.ws-frost canvas')].filter((c) => c.offsetParent !== null || c.getClientRects().length);
    if (!cvs.length) return null;
    const bad = new Set();
    let ink = 0;
    const strip = parseFloat(getComputedStyle(cvs[0].parentElement).paddingTop) || 0;
    const parts = cvs.map((c) => {
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      const a = c.width ? c.getContext('2d').getImageData(0, 0, c.width, c.height).data : [];
      const at = (x, y) => (x < 0 || y < 0 || x >= c.width || y >= c.height ? 0 : a[(y * c.width + x) * 4 + 3]);
      for (let i = 3; i < a.length; i += 40) if (a[i] > 30) ink++;
      // The longest unbroken line of ice along a row or column of it.
      const run = (n, get) => {
        let best = 0;
        for (let i = 0, now = 0; i < n; i++) best = Math.max(best, (now = get(i) > 30 ? now + 1 : 0));
        return best / k;
      };
      const right = c.matches('.tr, .br');
      const bottom = c.matches('.bl, .br');
      const inner = run(c.height, (y) => at(right ? 1 : c.width - 2, y));
      const end = run(c.width, (x) => at(x, bottom ? 1 : c.height - 2));
      const top = bottom ? 0 : run(c.width, (x) => at(x, Math.round((strip + 1) * k)));
      if (Math.max(inner, end, top) > 8) bad.add(`the ${c.className} frost is cut off in a straight line (${Math.round(Math.max(inner, end, top))}px)`);
      return { r, k, at };
    });
    const hit = (q) => {
      for (const { r, k, at } of parts) {
        const x0 = Math.max(q.left, r.left, 0);
        const x1 = Math.min(q.right, r.right, innerWidth);
        const y0 = Math.max(q.top, r.top, 0);
        const y1 = Math.min(q.bottom, r.bottom, innerHeight);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (at(Math.round((x - r.left) * k), Math.round((y - r.top) * k)) > 30) return [x, y];
      }
      return null;
    };
    const name = (el) => `"${(el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30)}" (${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(/\s+/)[0]})`;
    for (const el of document.querySelectorAll('#root > .app *')) {
      if (el.closest('.ws-frost, .ws-snow, .app-backdrop, .demo-banner') || (el.closest('svg') && el.tagName !== 'svg')) continue;
      const qs = [];
      for (const t of el.childNodes)
        if (t.nodeType === 3 && t.data.trim()) {
          const range = document.createRange();
          range.selectNodeContents(t);
          qs.push(...range.getClientRects());
        }
      const box = el.getBoundingClientRect();
      if (el.matches('img, svg, input, select, textarea, video') || (box.left > 1 && box.right < innerWidth - 1 && box.top > 1 && parseFloat(getComputedStyle(el).borderTopWidth) > 0)) qs.push(box);
      for (const q of qs) {
        if (!q.width || !q.height) continue;
        const at = hit(q);
        if (!at) continue;
        // What's really there: not something scrolled away under the tab bar.
        const there = document.elementFromPoint(at[0], at[1]);
        if (there && (there === el || el.contains(there))) bad.add(`frost on ${name(el)} at ${at.map(Math.round).join(', ')}`);
      }
    }
    return { ink, bad: [...bad] };
  });

// ---------- getting around ----------
async function dismiss(page) {
  for (let i = 0; i < 12; i++) {
    const btn = page.locator('.ll-backdrop button, .dialog button, .sheet button, .tour button', { hasText: /^(Done|Close|Got it|Let’s go|OK|Not now|Skip|Maybe later|Later|Done, back to the app)$/ }).last();
    if (!(await btn.count())) return;
    await btn.click({ timeout: 2000 }).catch(() => {});
    await sleep(500);
  }
}
const moreBtn = (page) => page.locator('.bottom-nav button').filter({ has: page.locator('.bn-label', { hasText: /^More$/ }) });
async function tabs(page, phone) {
  if (!phone) return page.locator('.sidebar nav button, .side-nav button, aside nav button').evaluateAll((bs) => bs.map((b) => b.innerText.trim().split('\n')[0]).filter(Boolean));
  const main = await page.locator('.bottom-nav button .bn-label').allInnerTexts();
  await moreBtn(page).click();
  await sleep(500);
  const more = await page.locator('.more4-row .more4-label, .more-row .grow').allInnerTexts();
  await page.keyboard.press('Escape');
  await sleep(400);
  return [...main.filter((l) => l !== 'More'), ...more];
}
async function open(page, phone, label) {
  const exact = new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
  if (phone) {
    const b = page.locator('.bottom-nav button').filter({ has: page.locator('.bn-label', { hasText: exact }) });
    if (await b.count()) return b.first().click();
    // On a phone Milestones is a tab on Tasks, not a page in More.
    if (label === 'Milestones') {
      await open(page, phone, 'Tasks');
      await sleep(450);
      return page.locator('[role=tab], .seg-tabs button').filter({ hasText: /^\s*Milestones/ }).first().click();
    }
    await moreBtn(page).click();
    await sleep(450);
    return page.locator('.more4-row, .more-row').filter({ has: page.locator('.more4-label, .grow', { hasText: exact }) }).first().click();
  }
  const all = page.locator('.sidebar nav button, .side-nav button, aside nav button');
  const names = await all.evaluateAll((bs) => bs.map((b) => b.innerText.trim().split('\n')[0]));
  return all.nth(names.indexOf(label)).click();
}

async function checkHere(page, vp, where) {
  const phone = vp === 'phone' || vp === 'small';
  if (ONLY.includes('buttons')) {
    // The whole page, a screen at a time.
    const seen = new Set();
    const steps = await page.evaluate(() => {
      const pop = [...document.querySelectorAll('.panel-backdrop .dialog, .panel-backdrop .sheet, .panel-backdrop .sheet-body')].filter((el) => el.scrollHeight > el.clientHeight + 4);
      const sc = pop.length ? pop[pop.length - 1] : document.querySelector('.app-scroll');
      return sc ? Math.min(8, Math.ceil(sc.scrollHeight / sc.clientHeight)) : 1;
    });
    let n = 0;
    for (let i = 0; i < steps; i++) {
      await page.evaluate((i) => {
        // The page, and a pop-up over it (its buttons are often at its end).
        const pop = [...document.querySelectorAll('.panel-backdrop .dialog, .panel-backdrop .sheet, .panel-backdrop .sheet-body')].filter((el) => el.scrollHeight > el.clientHeight + 4);
        const sc = pop.length ? pop[pop.length - 1] : document.querySelector('.app-scroll');
        if (sc) sc.scrollTop = i * sc.clientHeight * 0.9;
      }, i);
      await sleep(120);
      const m = await measureButtons(page);
      n += m.n;
      for (const b of m.bad) seen.add(b);
    }
    await page.evaluate(() => {
      const sc = document.querySelector('.app-scroll');
      if (sc) sc.scrollTop = 0;
    });
    check(!seen.size, `${vp} ${where}: buttons centered and sized to their words (${n} looked at)${seen.size ? `\n    ${[...seen].join('\n    ')}` : ''}`);
  }
  if (ONLY.includes('tabs')) {
    const m = await measureTabs(page);
    const real = m.bad.filter((b) => !b.startsWith('note:'));
    check(!real.length, `${vp} ${where}: tab rows full width with equal parts (${m.n} rows)${real.length ? `\n    ${real.join('\n    ')}` : ''}`);
    for (const note of m.bad.filter((b) => b.startsWith('note:'))) if (VERBOSE) console.log('   ', note);
  }
  if (ONLY.includes('coins')) {
    const m = await measureCoins(page);
    if (m.n) check(!m.bad.length, `${vp} ${where}: coins sit on the line with the words (${m.n})${m.bad.length ? `\n    ${[...new Set(m.bad)].slice(0, 6).join('\n    ')}` : ''}`);
  }
  if (ONLY.includes('gutter')) {
    const bad = await measureGutter(page);
    check(!bad.length, `${vp} ${where}: no numbers under a scroll bar${bad.length ? `\n    ${bad.join('\n    ')}` : ''}`);
  }
  if (ONLY.includes('frost') && LOOK !== 'off' && LEVEL !== 'subtle' && !(await page.locator('.app.arcade-mode').count())) {
    // The page at its top, in the middle and at its end: it scrolls by between the frost.
    const bad = new Set();
    let ink = null;
    for (const at of [0, 0.4, 1]) {
      const moved = await page.evaluate((at) => {
        const sc = document.querySelector('.app-scroll');
        if (!sc || (at && sc.scrollHeight <= sc.clientHeight + 4)) return !at;
        sc.scrollTop = at * (sc.scrollHeight - sc.clientHeight);
        return true;
      }, at);
      if (!moved) continue;
      await sleep(250);
      const m = await measureFrost(page);
      if (m) ink = m.ink;
      m?.bad.forEach((b) => bad.add(b));
    }
    await page.evaluate(() => (document.querySelector('.app-scroll') || {}).scrollTop && (document.querySelector('.app-scroll').scrollTop = 0));
    check(ink !== null && !bad.size, `${vp} ${where}: frost, never on words, buttons or cards, never cut (${ink} dots of ice)${bad.size ? `\n    ${[...bad].slice(0, 6).join('\n    ')}` : ''}`);
  }
  if (ONLY.includes('bar') && phone) {
    const m = await measureBar(page);
    if (m) {
      check(!m.last || m.last.bottom <= m.clear + 1, `${vp} ${where}: the page's last thing scrolls up clear of the tab bar${m.snowUp ? ' and its snow' : ''} (${m.last ? `${m.last.name} ends at ${Math.round(m.last.bottom)}, bar from ${m.clear}` : 'nothing'})`);
      if (m.snowUp) check(!m.pinned.length, `${vp} ${where}: what's pinned to the page's bottom is clear of the snow${m.pinned.length ? ` (${m.pinned.slice(0, 4).join(', ')}; snow from ${Math.round(m.clear)})` : ''}`);
      if (LEVEL === 'full' && LOOK !== 'off') check(m.snowUp >= 10 && !m.snowOn.length, `${vp} ${where}: snow on the bar, on nothing of its own (${m.snowUp}px over it${m.snowOn.length ? `; it covers ${m.snowOn.join(', ')}` : ''})`);
      const room = Math.max(SAFE[vp]?.bottom || 0, 4);
      // (Not under a pop-up, nor in a chat, whose message box sits on the bar.)
      if (!m.covered) check(m.diff <= 40, `${vp} ${where}: the tab bar is the page's own color (${m.barBg} on rgb(${m.pageBg.slice(0, 3).join(', ')}), off by ${m.diff})`);
      check(m.under <= room + 6, `${vp} ${where}: under the tab bar's icons, about the home indicator's room (${m.under}px, ${room}px needed)`);
    }
  }
}

// Places that aren't a page or its tabs: pop-ups and states named in the report of what looked off.
// tab: where to start; steps: what to tap (each the first match).
const btn = (text) => `button:text-is("${text}")`;
const PLACES = [
  { name: 'Shifts, on shift (End)', tab: 'Shifts', steps: ['.s4-start'], after: ['.s4-cancel'] },
  { name: 'Weekly recap', tab: 'Today', steps: ['button:has-text("Weekly recap"), [role=button]:has-text("Weekly recap")'] },
  { name: 'Learn a quiz', tab: 'Learn', phone: true, steps: ['.lq-card'] },
  { name: 'Match log Add a battery', tab: 'Match log', steps: [btn('Add a battery')] },
  { name: 'Scout Pit scouting', tab: 'Scout', steps: ['[role=tab]:has-text("Pit"), button:has-text("Pit scouting")'] },
  { name: 'Wishlist Add a wish', tab: 'Wishlist', steps: [btn('Add a wish')] },
  { name: 'You', tab: 'Today', phone: true, steps: ['.me-btn'] },
  { name: 'Appearance', tab: 'Today', phone: true, steps: ['.me-btn', 'button:has-text("Appearance")'] },
  { name: 'Jackson coins Stats', tab: 'Today', steps: ['.coin-pill', '[role=tab]:has-text("Stats")'] },
  { name: 'Send coins', tab: 'Today', steps: ['.coin-pill', '.coins4-acts button:has-text("Send coins")'] },
  { name: 'Everyone’s coins', tab: 'Today', phone: true, steps: ['.me-btn', 'button:has-text("Everyone’s coins")'] },
  // Owner only (the demo's user is the owner).
  { name: 'Controls Commands Casino', tab: 'Today', phone: true, steps: ['.me-btn', 'button:text-is("Controls")', '.controls-page [data-page=more]', '.controls-page [data-page=commands]', '[role=tab]:has-text("Casino"), button:text-is("Casino")'] },
];

const browser = await chromium.launch();
for (const [vp, SCHEME] of VPS.flatMap((v) => SCHEMES.map((c) => [v, c]))) {
  const phone = vp === 'phone' || vp === 'small';
  const ctx = await browser.newContext({ ...SIZES[vp], colorScheme: SCHEME });
  await ctx.addInitScript(
    ({ look, level }) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('welcome-seen-v1', 'true');
      localStorage.setItem('seen-version', JSON.stringify('4.0.0'));
      localStorage.setItem('seen-log-3.0', 'true');
      localStorage.setItem('versions-renumbered', '1');
      localStorage.setItem('v246-merged', '1');
      const d = new Date();
      const season = String(d.getMonth() >= 10 ? d.getFullYear() : d.getFullYear() - 1);
      localStorage.setItem('look-picker', JSON.stringify({ first: true, season }));
      localStorage.setItem('season-look', JSON.stringify({ look, level, season }));
    },
    { look: LOOK, level: LEVEL },
  );
  const page = await ctx.newPage();
  if (SAFE[vp])
    await page.route(/\/(src\/.*\.css|assets\/.*\.css)/, async (route) => {
      const r = await route.fetch();
      const body = (await r.text()).replaceAll('env(safe-area-inset-top)', `${SAFE[vp].top}px`).replaceAll('env(safe-area-inset-bottom)', `${SAFE[vp].bottom}px`);
      await route.fulfill({ response: r, body });
    });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/?demo`);
  await page.locator('.app').waitFor({ timeout: 60000 });
  await sleep(3000);
  await dismiss(page);
  // The demo banner isn't part of the app.
  await page.addStyleTag({ content: '.demo-banner{display:none!important}' });
  const list = [...new Set(await tabs(page, phone))];
  console.log(`${vp} ${SCHEME}: ${list.length} tabs`);
  for (const [i, label] of list.entries()) {
    if (i) await open(page, phone, label);
    await sleep(900);
    await dismiss(page);
    await checkHere(page, vp, label);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp}-${SCHEME}-${LOOK}-${label.replace(/\W+/g, '_')}.png` });
    // Each tab of the page's own tab row.
    const row = page.locator('.app-scroll [role="tablist"]').first();
    if (!(await row.isVisible().catch(() => false))) continue;
    const names = await row.locator('[role=tab], button').evaluateAll((bs) => bs.filter((b) => b.offsetParent && !b.disabled).map((b) => b.innerText.trim().split('\n')[0]));
    for (const [j, name] of names.entries()) {
      if (!j || !name) continue;
      await row.locator('[role=tab], button').filter({ hasText: name }).first().click({ timeout: 3000 }).catch(() => {});
      await sleep(700);
      await dismiss(page);
      await checkHere(page, vp, `${label} › ${name}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp}-${SCHEME}-${LOOK}-${label.replace(/\W+/g, '_')}-${name.replace(/\W+/g, '_')}.png` });
    }
  }
  for (const pl of PLACES) {
    if (pl.phone && !phone) continue;
    await open(page, phone, pl.tab).catch(() => {});
    await sleep(800);
    await dismiss(page);
    let ok = true;
    for (const sel of pl.steps) {
      const loc = page.locator(sel).first();
      await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
      await loc.click({ timeout: 4000 }).catch(() => (ok = false));
      await sleep(700);
    }
    if (!ok) console.log(`NOTE ${vp} ${pl.name}: couldn't open it here`);
    else {
      await checkHere(page, vp, pl.name);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp}-${SCHEME}-${LOOK}-place-${pl.name.replace(/\W+/g, '_')}.png` });
    }
    for (const sel of pl.after || []) await page.locator(sel).first().click({ timeout: 2000 }).catch(() => {});
    await page.keyboard.press('Escape');
    await sleep(300);
    for (let i = 0; i < 3 && (await page.locator('.panel-backdrop').count()); i++) {
      await page.locator('.panel-backdrop [aria-label="Close"], .panel-backdrop button:text-is("Cancel")').first().click({ timeout: 2000 }).catch(() => {});
      await sleep(300);
    }
  }
  check(!errors.length, `${vp}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
