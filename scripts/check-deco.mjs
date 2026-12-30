// The winter decorations (src/components/winter), in demo mode, in a real browser.
//
//   npx vite --port 5640 --strictPort &
//   node scripts/check-deco.mjs [options]
//
//   --port 5640       where the app is served
//   --vp 390,1180     widths: 320, 390, 820, 1180, 1440 (default: all)
//   --scheme dark     light,dark (default: both)
//   --level full      subtle,medium,full (default: all)
//   --page today      today,chat,board,shifts,team,market (default: all; chat
//                     has a conversation open)
//   --only layout     layout,words,contrast,busy,frames (default: all)
//   --jobs 3          pages at once (frames always run alone)
//
// Every level in light and dark, on each page and width, next to the same page
// with the look off:
//   layout    everything is where it is without the look, nothing scrolls
//             sideways, and no decoration is ever what a finger touches
//             (Today's band is a different one: there, sizes only)
//   words     holding still, nothing in front of the page covers any words
//   contrast  words straight on the scenery stand out by 4.5 to 1 (big ones 3
//             to 1), or as much as they do without the look
//   busy      Full: nothing moves or shows in front while someone types or a
//             page scrolls, nothing is drawn over a pop-up, and competition
//             mode has none of it
//   frames    Full, on a processor 4 times slower: what a frame costs
// Exit code 1 if anything fails.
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
const { chromium, devices } = playwright();
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const PORT = opt('port', 5640);
const list = (name, def) => opt(name, def).split(',');
const VPS = list('vp', '320,390,820,1180,1440');
const SCHEMES = list('scheme', 'light,dark');
const LEVELS = list('level', 'subtle,medium,full');
const PAGES = list('page', 'today,chat,board,shifts,team,market');
const ONLY = list('only', 'layout,words,contrast,busy,frames');
const SIZES = {
  320: { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } },
  390: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
  820: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  1180: { viewport: { width: 1180, height: 820 }, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 } },
};
let passes = 0;
let failures = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  if (!ok || argv.includes('--verbose')) console.log(ok ? 'PASS' : 'FAIL', msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();

// `level` null: the look off. The clock says the same for every page, so they compare.
async function open({ vp, scheme, level, reduce = false, fixed = true }) {
  const ctx = await browser.newContext({ ...SIZES[vp], deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(
    ([level]) => {
      const season = '2026';
      const look = level ? { look: 'winter', level, season } : { look: 'off', season };
      for (const [k, v] of Object.entries({ 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': 'true', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': JSON.stringify({ first: true, season }), 'season-look': JSON.stringify(look) })) localStorage.setItem(k, v);
      // What each animation frame's own work costs.
      const raf = window.requestAnimationFrame.bind(window);
      window.__cost = new Map();
      window.requestAnimationFrame = (fn) =>
        raf((t) => {
          const a = performance.now();
          fn(t);
          window.__cost.set(t, (window.__cost.get(t) || 0) + performance.now() - a);
        });
    },
    [level],
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (fixed) await page.clock.setFixedTime(new Date('2027-01-06T19:00:00Z'));
  return { ctx, page, errors, vp };
}
async function go({ page, vp }, view) {
  await page.goto(`http://localhost:${PORT}/?demo&open=view:${view}`);
  await page.locator(vp < 700 ? '.bottom-nav' : '.sidebar, .bottom-nav').first().waitFor({ timeout: 90000 });
  await sleep(700);
  if (view === 'chat') {
    await page.locator('.c4-row').first().click();
    await sleep(500);
  }
  await sleep(1500);
}

// Where everything is.
const DECO = '.wd, .wd *, .ws-frost, .ws-snow, .ws-frost *, .ws-snow *, .bar-snow, .bar-snow *';
const layout = (page) =>
  page.evaluate((DECO) => {
    const out = [];
    for (const el of document.querySelectorAll('.app *')) {
      // (Not a title with its little snowflake, nor counts: the demo's people keep writing; nor the pets out for a walk.)
      if (el.matches(DECO) || el.closest('svg, .t4-band, .ws-scene') || el.matches('.phone-title, .page-title, .city-pet, .city-pet *, .sb-rail-badge, .bn-badge, .badge, [class*="count"]')) continue;
      // What holds Today's band is as tall as the band makes it.
      if (el.querySelector('.t4-band')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      out.push([`${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/).slice(0, 2).join('.')}`, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]);
    }
    const sc = document.querySelector('.app-scroll');
    let touched = '';
    for (let x = 4; x < innerWidth; x += 24) for (let y = 4; y < innerHeight; y += 24) {
      const el = document.elementFromPoint(x, y);
      if (el?.matches(DECO)) touched = `${String(el.className)} at ${x}, ${y}`;
    }
    return { out, high: sc.scrollHeight, side: Math.max(document.documentElement.scrollWidth - innerWidth, sc.scrollWidth - sc.clientWidth), touched };
  }, DECO);

// The words on screen: where, their color, how big, and whether only the scenery is behind them.
const words = (page) =>
  page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.querySelector('.app'), NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (c) => {
      cv.clearRect(0, 0, 1, 1);
      cv.fillStyle = c;
      cv.fillRect(0, 0, 1, 1);
      return [...cv.getImageData(0, 0, 1, 1).data];
    };
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!n.data.trim() || el.closest('svg, .wd, .demo-banner, .sr-only')) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || Number(s.opacity) < 0.2) continue;
      range.selectNodeContents(n);
      // The box it scrolls in: a word half out of it doesn't count.
      let box = el.parentElement;
      while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      const edge = box?.getBoundingClientRect();
      for (const r of range.getClientRects()) {
        if (edge && (r.bottom > edge.bottom || r.top < edge.top)) continue;
        if (r.width < 4 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!hit || !(el === hit || el.contains(hit) || hit.contains(el))) continue; // scrolled under something
        let on = el;
        let bare = true;
        let faded = 1;
        for (; on && !on.matches('.app'); on = on.parentElement) {
          const q = getComputedStyle(on);
          if (rgba(q.backgroundColor)[3] > 8 || q.backgroundImage !== 'none') bare = false;
          faded *= Number(q.opacity);
        }
        const size = parseFloat(s.fontSize);
        const mid = (r.top + r.bottom) / 2;
        // The letters themselves, without the line's extra room.
        out.push({ t: n.data.trim().slice(0, 28), x: Math.round(r.left), y: Math.round(mid - size * 0.42), w: Math.round(r.width), h: Math.round(size * 0.84), color: rgba(s.webkitTextFillColor || s.color), big: size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700), bare: bare && faded > 0.95 && s.backgroundClip !== 'text' });
      }
    }
    return out;
  });

// Works on pictures in a page of its own.
const lab = await (await browser.newContext()).newPage();
await lab.goto('about:blank');
await lab.evaluate(() => {
  window.pixels = async (b64) => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(i.width, i.height).getContext('2d', { willReadFrequently: true });
    c.drawImage(i, 0, 0);
    return c.getImageData(0, 0, i.width, i.height);
  };
});
// Words whose spot differs between two pictures: [words, pixels].
const covered = (a, b, spots) =>
  lab.evaluate(
    async ([a, b, spots]) => {
      const [A, B] = [await window.pixels(a), await window.pixels(b)];
      const bad = [];
      for (const s of spots) {
        let n = 0;
        for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) {
          const p = (y * A.width + x) * 4;
          if (Math.abs(A.data[p] - B.data[p]) + Math.abs(A.data[p + 1] - B.data[p + 1]) + Math.abs(A.data[p + 2] - B.data[p + 2]) > 60) n++;
        }
        if (n > 3) bad.push(`"${s.t}" at ${s.x}, ${s.y} (${n} px)`);
      }
      return bad;
    },
    [a.toString('base64'), b.toString('base64'), spots],
  );
// The least contrast of each word against what's behind it (blocks of 4x4 px).
const contrasts = (pic, spots) =>
  lab.evaluate(
    async ([pic, spots]) => {
      const A = await window.pixels(pic);
      const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      return spots.map((s) => {
        let least = 99;
        for (let y = s.y; y + 4 <= s.y + s.h; y += 4) for (let x = s.x; x + 4 <= s.x + s.w; x += 4) {
          const m = [0, 0, 0];
          for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) m[k] += A.data[((y + j) * A.width + x + i) * 4 + k] / 16;
          const f = s.color[3] / 255;
          const L = lum(...s.color.slice(0, 3).map((v, k) => v * f + m[k] * (1 - f)));
          const M = lum(...m);
          least = Math.min(least, (Math.max(L, M) + 0.05) / (Math.min(L, M) + 0.05));
        }
        return least;
      });
    },
    [pic.toString('base64'), spots],
  );
const css = (page, content) => page.addStyleTag({ content }).then((h) => h);
const off = async (h) => h.evaluate((e) => e.remove());

async function pageCheck(vp, scheme, view) {
  const at0 = `${view} ${vp} ${scheme}`;
  const plain = await open({ vp, scheme, level: null });
  await go(plain, view);
  const base = ONLY.includes('layout') ? await layout(plain.page) : null;
  const plainWords = ONLY.includes('contrast') ? await words(plain.page) : [];
  // (The northern lights as bright as they get.)
  const NOTEXT = '.wd-lights { opacity: 1 !important; } .app *, .app *::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }';
  let plainLeast = [];
  if (ONLY.includes('contrast')) {
    await css(plain.page, NOTEXT);
    await sleep(250);
    plainLeast = await contrasts(await plain.page.screenshot(), plainWords);
  }
  await plain.ctx.close();
  for (const level of LEVELS) {
    const at = `${at0} ${level}`;
    if (ONLY.includes('layout')) {
      const s = await open({ vp, scheme, level });
      await go(s, view);
      const got = await layout(s.page);
      const free = view === 'today';
      // On a phone on Full the tab bar's own snow takes 12px from the page's box (check-bar-snow.mjs).
      const bar = vp < 700 && level === 'full' && view !== 'chat';
      const key = (e) => (free ? [e[0], e[1], e[3], e[4]] : e).join(' ');
      const room = (l) => l.filter((e) => !bar || !/phone-shell|shell-main|app-scroll|tk-qa-bar|content|qa|btn|bottom-nav|bn-/.test(e[0]));
      const a = room(base.out).map(key);
      const b = room(got.out).map(key);
      const i = a.findIndex((k, n) => k !== b[n]);
      check(a.length === b.length && i < 0, `${at}: everything where it is without the look${i >= 0 ? `: ${a[i]} is ${b[i]}` : ` (${a.length} things, ${b.length} with it)`}`);
      check(free || Math.abs(base.high - got.high) <= (bar ? 17 : 1), `${at}: the page is as long (${base.high}, ${got.high})`);
      check(got.side <= Math.max(0, base.side), `${at}: no sideways scroll (${got.side}px)`);
      check(!got.touched, `${at}: no decoration under the finger ${got.touched}`);
      check(!s.errors.length, `${at}: no errors ${s.errors.join(' | ')}`);
      await s.ctx.close();
    }
    if (ONLY.includes('words') || ONLY.includes('contrast')) {
      const s = await open({ vp, scheme, level, reduce: true });
      await go(s, view);
      await sleep(1200);
      for (const y of view === 'chat' ? [0] : [0, 260]) {
        if (y) {
          const went = await s.page.evaluate((y) => {
            const sc = document.querySelector('.app-scroll');
            sc.scrollTo(0, y);
            return sc.scrollTop;
          }, y);
          if (went < 40) continue;
          await sleep(1500);
        }
        const w = await words(s.page);
        if (ONLY.includes('words')) {
          const seen = await s.page.screenshot();
          const h = await css(s.page, '[data-sn]::before, .ws-frost, .ws-snow, .wd-near { visibility: hidden !important; }');
          await sleep(150);
          const bad = await covered(seen, await s.page.screenshot(), w);
          await off(h);
          check(!bad.length, `${at}${y ? ' scrolled' : ''}: nothing covers words (${w.length} looked at) ${bad.slice(0, 4).join(', ')}`);
        }
        if (ONLY.includes('contrast')) {
          const bare = w.filter((e) => e.bare);
          const h = await css(s.page, NOTEXT);
          await sleep(250);
          const least = await contrasts(await s.page.screenshot(), bare);
          await off(h);
          const bad = bare.map((e, i) => {
            const j = plainWords.findIndex((p) => p.t === e.t && (y || p.x === e.x));
            const before = j >= 0 ? plainLeast[j] : 99;
            const need = Math.min(e.big ? 3 : 4.5, before - 0.2);
            return least[i] < need && `"${e.t}" ${least[i].toFixed(2)} (without the look ${before === 99 ? '?' : before.toFixed(2)})`;
          }).filter(Boolean);
          check(!bad.length, `${at}${y ? ' scrolled' : ''}: ${bare.length} words on the scenery stand out ${bad.slice(0, 5).join(', ')}`);
        }
      }
      await s.ctx.close();
    }
  }
}

// Someone types, scrolls, opens a pop-up.
async function busyCheck(vp, scheme) {
  const at = `${vp} ${scheme} full`;
  const s = await open({ vp, scheme, level: 'full', fixed: false });
  const { page } = s;
  await go(s, 'chat');
  const air = () => page.evaluate(() => {
    const c = document.querySelector('.wd-air');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 40) n = (n * 31 + d[i]) | 0;
    const near = document.querySelector('.wd-near');
    return { n, front: getComputedStyle(near).display !== 'none' && [...near.children].some((e) => Number(getComputedStyle(e).opacity) > 0.02) };
  });
  const a = await air();
  await sleep(400);
  const b = await air();
  check(a.n !== b.n && b.front, `${at}: snow falls behind and in front`);
  const box = page.locator('.composer textarea').first();
  await box.click();
  await box.pressSequentially('see you at the lab', { delay: 40 });
  await sleep(350);
  const c = await air();
  await sleep(300);
  const d = await air();
  check(c.n === d.n && !d.front, `${at}: while typing nothing moves or shows in front`);
  await sleep(1500);
  const e = await air();
  await sleep(300);
  check(e.n !== (await air()).n, `${at}: and it snows on afterwards`);
  await box.fill('');
  await go(s, 'board');
  const scrolled = await page.evaluate(async () => {
    const sc = document.querySelector('.app-scroll');
    sc.style.paddingBottom = '900px';
    const c = document.querySelector('.wd-air');
    const read = () => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 40) n = (n * 31 + d[i]) | 0;
      return n;
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 5; i++) {
      sc.scrollTop += 12;
      await wait(30);
    }
    const a = read();
    for (let i = 0; i < 8; i++) {
      sc.scrollTop += 12;
      await wait(30);
    }
    const same = a === read();
    await wait(900);
    const b = read();
    await wait(300);
    return { same, on: b !== read() };
  });
  check(scrolled.same && scrolled.on, `${at}: it holds still while a page scrolls, then goes on`);
  // A pop-up: made to catch the finger, no decoration is on top of it.
  await go(s, 'board');
  await page.locator('.tk-face').first().click();
  await page.locator('.panel-backdrop').first().waitFor({ timeout: 5000 }).catch(() => {});
  await sleep(900);
  await css(page, '.wd, .wd *, .ws-snow, .bar-snow, [data-sn]::before { pointer-events: auto !important; }');
  const over = await page.evaluate(() => {
    const back = document.querySelector('.panel-backdrop');
    if (!back) return 'no pop-up opened';
    for (let x = 6; x < innerWidth; x += 20) for (let y = 6; y < innerHeight; y += 20) {
      const el = document.elementFromPoint(x, y);
      if (el && !back.contains(el) && el.closest('.wd, .ws-snow, .bar-snow, [data-sn]')) return `${el.className} at ${x}, ${y}`;
    }
    return document.querySelector('.panel-backdrop [data-sn]') ? 'snow lies in it' : '';
  });
  check(!over, `${at}: nothing over a pop-up ${over}`);
  // Competition mode: no scenery, no falling snow, no frost; all back afterwards.
  await go(s, 'today');
  const shows = () => page.evaluate(() => ['.wd-back', '.wd-near', '.ws-frost', '.pit-mode [data-sn]'].filter((q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length)).join(' '));
  await page.getByRole('button', { name: 'Competition mode' }).first().click();
  await page.locator('.pit-mode').waitFor({ timeout: 5000 });
  await sleep(500);
  const inPit = await shows();
  const held = await air();
  await sleep(300);
  check(!inPit && held.n === (await air()).n, `${at}: nothing in competition mode ${inPit}`);
  await page.getByRole('button', { name: 'Usual Today' }).first().click();
  await sleep(900);
  const again = await air();
  await sleep(300);
  check((await shows()).startsWith('.wd-back .wd-near') && again.n !== (await air()).n, `${at}: and it snows on after it`);
  check(!s.errors.length, `${at}: no errors ${s.errors.join(' | ')}`);
  await s.ctx.close();
}

// What a frame costs with the processor 4 times slower: the page's own work in
// each frame (with the drawing it asks for), and everything the page does.
async function frameCheck(vp, view, level = 'full') {
  const s = await open({ vp, scheme: 'dark', level, fixed: false });
  await go(s, view);
  await sleep(3000);
  const cdp = await s.ctx.newCDPSession(s.page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Performance.enable');
  const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await sleep(500);
  await s.page.evaluate(() => window.__cost.clear());
  const a = await metric();
  await sleep(6000);
  const b = await metric();
  const costs = (await s.page.evaluate(() => [...window.__cost.values()])).sort((x, y) => x - y);
  const n = Math.max(costs.length, 1);
  const out = { frames: costs.length, mean: costs.reduce((x, y) => x + y, 0) / n, p95: costs[Math.floor(n * 0.95)] || 0, busy: ((b.TaskDuration - a.TaskDuration) * 1000) / 6 };
  await s.ctx.close();
  return out;
}

const todo = [];
if (ONLY.some((o) => /layout|words|contrast/.test(o))) for (const vp of VPS) for (const scheme of SCHEMES) for (const view of PAGES) todo.push(() => pageCheck(vp, scheme, view));
if (ONLY.includes('busy') && LEVELS.includes('full')) for (const vp of VPS) for (const scheme of SCHEMES) todo.push(() => busyCheck(vp, scheme));
await Promise.all(
  Array.from({ length: Number(opt('jobs', 3)) }, async () => {
    while (todo.length) {
      const job = todo.shift();
      await job().catch((e) => check(false, `stopped: ${e.message.split('\n')[0]}`));
    }
  }),
);
if (ONLY.includes('frames')) {
  for (const vp of VPS.filter((v) => v === '390' || v === '1180')) for (const view of PAGES.filter((p) => /today|chat/.test(p))) {
    const f = await frameCheck(vp, view);
    const line = `${view} ${vp}: ${f.mean.toFixed(2)} ms a frame, 95% under ${f.p95.toFixed(2)} ms (${f.frames} frames in 6 s, the page busy ${f.busy.toFixed(0)} ms a second)`;
    console.log(line);
    check(f.mean < 4, `${line}: under 4 ms`);
  }
}
await browser.close();
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
