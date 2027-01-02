// 4.0's loading screen (loading/) in a real browser, on a production build:
// who gets it, that nothing pokes out or runs out on any screen, that it's a
// still picture with animations off, that the app starting doesn't restart it,
// and that it keeps moving while the page is too busy to do anything.
//
//   node scripts/check-loading.mjs [--dir DIR] [--shots DIR] [--port 5642]
//
// Builds into DIR (or a temporary folder) unless there's a build there already.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { PALETTES } from '../src/nitro.js';
import { SlowNet, playwright, site, sleep } from './first-open-kit.mjs';

const argv = process.argv.slice(2);
const opt = (name, def) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : def);
const root = fileURLToPath(new URL('..', import.meta.url));
const DIR = opt('dir') || mkdtempSync(join(tmpdir(), 'loading-'));
const SHOTS = opt('shots');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
if (!existsSync(join(DIR, 'index.html'))) await build({ root, logLevel: 'error', build: { outDir: DIR, emptyOutDir: true } });

let failed = 0;
const check = (ok, msg) => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
const live = await site(DIR);
const net = new SlowNet();
const port = await net.front(live.port, Number(opt('port', 5642)));
const URL_ = `http://localhost:${port}/`;
const { chromium } = playwright();
const browser = await chromium.launch();
const SIZES = { phone: [390, 844], 'phone sideways': [844, 390], small: [320, 568], ipad: [820, 1180], 'ipad sideways': [1180, 820], computer: [1440, 900], 'wide window': [2200, 500], 'big screen': [2560, 1440] };
const NOTE = { al: '#1f4f8f', ad: '#9cc2ee', p1: '#7fb0e0', p2: '#c9d8ea' };

// A page as index.html leaves it: the app's own code never comes (hold).
async function open({ size = 'phone', scheme = 'dark', note = NOTE, month = 12, motion, reduce = false, hold = true, query = '', scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: SIZES[size][0], height: SIZES[size][1] }, colorScheme: scheme, reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: scale, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.g/, (r) => r.abort());
  if (hold) await page.route(/\/assets\//, () => {});
  await page.addInitScript(
    ({ note, month, motion, scheme, demo }) => {
      const Real = Date;
      const shift = new Real(2026, month - 1, 15, 20).getTime() - Real.now();
      globalThis.Date = class extends Real {
        constructor(...a) {
          a.length ? super(...a) : super(Real.now() + shift);
        }
        static now() {
          return Real.now() + shift;
        }
      };
      if (note) localStorage.setItem(demo ? 'demo-loading-4' : 'loading-4', typeof note === 'string' ? note : JSON.stringify(note));
      if (motion) localStorage.setItem('motion', JSON.stringify(motion));
      localStorage.setItem(`status-band2:app:${scheme}`, scheme === 'dark' ? 'rgb(21, 34, 56)' : 'rgb(226, 234, 244)');
      // How many times each kind of loading screen was put on the page.
      globalThis.__made = { wn: 0, splash: 0 };
      new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => (n.classList?.contains('wn') && __made.wn++, n.id === 'splash' && __made.splash++)))).observe(document, { childList: true, subtree: true });
    },
    { note, month, motion, scheme, demo: /demo/.test(query) },
  );
  await page.goto(URL_ + query, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.splash);
  return { page, ctx, errors };
}
const has = (page) => page.evaluate(() => ({ scene: !!document.querySelector('#splash .wn'), logo: !!document.querySelector('.splash-logo')?.getClientRects().length }));

try {
  // ---------- who gets it ----------
  for (const [what, o, want] of [
    ['4.0 in December', {}, true],
    ['4.0 in February', { month: 2 }, true],
    ['4.0 in July: the plain one', { month: 7 }, false],
    ['4.0 in March: the plain one', { month: 3 }, false],
    ['no 4.0: the plain one', { note: null }, false],
    ['a broken note: the plain one', { note: '{oops' }, false],
  ]) {
    const { page, ctx, errors } = await open(o);
    const h = await has(page);
    check(h.scene === want && h.logo === !want && !errors.length, `${what} (${JSON.stringify(h)}${errors.join()})`);
    await ctx.close();
  }

  // ---------- every screen ----------
  for (const size of Object.keys(SIZES))
    for (const scheme of ['dark', 'light']) {
      const { page, ctx } = await open({ size, scheme });
      await page.evaluate(() => window.splash.step(2));
      await sleep(150);
      const m = await page.evaluate(() => {
        const W = innerWidth;
        const H = innerHeight;
        const wn = document.querySelector('.wn').getBoundingClientRect();
        const bad = [];
        // The hills, pines and ground reach past both edges from the first frame of their loop to the last.
        for (const row of document.querySelectorAll('.wn .row')) {
          const [a] = row.getAnimations();
          a.pause();
          for (const t of [0, 0.5, 0.9999]) {
            a.currentTime = a.effect.getTiming().duration * t;
            const r = [...row.children].filter((x) => x.getClientRects().length).map((x) => x.getBoundingClientRect());
            if (Math.min(...r.map((x) => x.left)) > 0.5 || Math.max(...r.map((x) => x.right)) < W - 0.5) bad.push(`${row.className} at ${t}`);
          }
        }
        for (const f of document.querySelectorAll('.wn .fl')) {
          const [a] = f.getAnimations();
          a.pause();
          for (const t of [0, 0.9999]) {
            a.currentTime = a.effect.getTiming().duration * t;
            const r = f.getBoundingClientRect();
            if (r.left > 0.5 || r.top > 0.5 || r.right < W - 0.5 || r.bottom < H - 0.5) bad.push(`snow at ${t}`);
          }
        }
        // The horse, all through its stride, stays on the screen and off the words.
        const words = ['h1', 'h1 + p', '.splash-bar', '.splash-step'].map((s) => document.querySelector(`#splash ${s}`));
        const box = (e) => {
          const g = document.createRange();
          g.selectNodeContents(e);
          const r = e.className === 'splash-bar' ? e.getBoundingClientRect() : g.getBoundingClientRect();
          return r;
        };
        const parts = [...document.querySelectorAll('.wn .rk svg')];
        const all = document.getAnimations();
        const hits = new Set();
        let out = 0;
        for (let i = 0; i < 10; i++) {
          for (const a of all) if (a.effect.target.closest('.hr')) (a.pause(), (a.currentTime = (i / 10) * 526));
          for (const p of parts.flatMap((s) => [...s.children])) {
            const r = p.getBoundingClientRect();
            if (!r.width) continue;
            out = Math.max(out, -r.left, r.right - W, -r.top, r.bottom - H);
            for (const w of words) {
              const b = box(w);
              if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) hits.add(w.className || w.tagName);
            }
          }
        }
        const lines = words.map(box);
        const over = lines.some((a, i) => lines.some((b, j) => i < j && a.left < b.right && a.right > b.left && a.top < b.bottom - 1 && a.bottom - 1 > b.top)) || lines.some((b) => b.left < 0 || b.right > W || b.bottom > H);
        return { over, bad, out: Math.round(out), hits: [...hits], fills: wn.left <= 0 && wn.top <= 0 && wn.right >= W && wn.bottom >= H, scroll: document.documentElement.scrollWidth > W, top: getComputedStyle(document.querySelector('.status-bar-band')).backgroundColor, band: getComputedStyle(document.documentElement).getPropertyValue('--band') };
      });
      check(!m.bad.length && m.fills && !m.scroll, `${size}, ${scheme}: it fills the screen, and nothing runs out (${m.bad.join(', ') || 'nothing'})`);
      check(m.out <= 0 && !m.hits.length, `${size}, ${scheme}: the whole horse is on the screen, clear of the words (${m.out}, ${m.hits.join(', ') || 'none'})`);
      check(!m.over, `${size}, ${scheme}: the words fit, none on top of another`);
      // Taking long, and failing: the message and its buttons fit too.
      const fits = () => page.evaluate(() => [...document.querySelectorAll('.splash-more, .splash-more *')].filter((e) => e.getClientRects().length).every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 0.5; }));
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `winter-${size.replace(' ', '-')}-${scheme}.png`) });
      await page.evaluate(() => window.splash.fail('The app didn\u2019t load', 'Check your connection, then try again.', 'Try again'));
      check(await fits(), `${size}, ${scheme}: so do a problem and its button`);
      if (SHOTS && scheme === 'dark') await page.screenshot({ path: join(SHOTS, `winter-problem-${size.replace(' ', '-')}.png`) });
      await ctx.close();
    }
  // Every word can be read, on every theme, whatever part of the ground is going
  // by under it (4.5:1; the falling flakes aside).
  for (const scheme of ['dark', 'light'])
    for (const size of ['phone', 'ipad', 'computer']) {
      const { page, ctx } = await open({ size, scheme, note: {} });
      await page.addStyleTag({ content: '.wn .fl { display: none !important }' });
      const words = await page.evaluate(() => {
        window.splash.step(2);
        for (const a of document.getAnimations()) a.pause();
        const m = document.querySelector('.splash-more');
        m.hidden = false;
        m.children[1].textContent = 'This is taking longer than usual. Your connection may be slow.';
        return ['h1', 'h1 + p', '.splash-step', '.splash-more span'].map((q) => {
          const e = document.querySelector(`#splash ${q}`);
          const g = document.createRange();
          g.selectNodeContents(e);
          const r = g.getBoundingClientRect();
          const c = document.createElement('canvas').getContext('2d');
          c.fillStyle = getComputedStyle(e).color;
          c.fillRect(0, 0, 1, 1);
          return { q, x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width), height: Math.ceil(r.height), color: [...c.getImageData(0, 0, 1, 1).data] };
        });
      });
      await page.addStyleTag({ content: '.splash-mark { visibility: hidden !important }' });
      // The least contrast each word has with what's behind it (its worst 1 in 20 pixels).
      const least = async () => {
        const out = [];
        for (const { q, color, ...clip } of words) {
          const png = (await page.screenshot({ clip })).toString('base64');
          const v = await page.evaluate(async ({ png, color }) => {
            const im = new Image();
            im.src = `data:image/png;base64,${png}`;
            await im.decode();
            const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }).getContext('2d');
            c.drawImage(im, 0, 0);
            const d = c.getImageData(0, 0, im.width, im.height).data;
            const f = (n) => (n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
            const lum = (r, g, b) => 0.2126 * f(r / 255) + 0.7152 * f(g / 255) + 0.0722 * f(b / 255);
            const al = color[3] / 255;
            const all = [];
            for (let i = 0; i < d.length; i += 12) {
              const bg = [d[i], d[i + 1], d[i + 2]];
              const [a, b] = [lum(...bg.map((n, j) => color[j] * al + n * (1 - al))), lum(...bg)];
              all.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
            }
            return all.sort((a, b) => a - b)[Math.floor(all.length / 20)];
          }, { png, color });
          out.push([v, q]);
        }
        return out;
      };
      const ground = (t) => page.evaluate((t) => { const [a] = document.querySelector('.wn .gnd').getAnimations(); a.currentTime = a.effect.getTiming().duration * t; }, t);
      let worst = [99];
      let when = 0;
      for (let t = 0; t < 1; t += 0.125) {
        await ground(t);
        for (const [v, q] of await least()) if (v < worst[0]) (worst = [v, q, 'no theme']), (when = t);
      }
      await ground(when);
      for (const p of PALETTES) {
        const [a, b] = p.colors.filter(Boolean);
        await page.evaluate(([a, b]) => { const s = document.getElementById('splash').style; s.setProperty('--l-p', a); s.setProperty('--l-q', b); }, [a, b || a]);
        for (const [v, q] of await least()) if (v < worst[0]) worst = [v, q, p.label];
      }
      check(worst[0] >= 4.5, `${size}, ${scheme}: every word is 4.5:1 or more on no theme and all ${PALETTES.length} (least ${worst[0].toFixed(2)}, ${worst[1]}, ${worst[2]})`);
      await ctx.close();
    }
  // The strip and the very top of the picture are one color.
  for (const scheme of ['dark', 'light']) {
    const { page, ctx } = await open({ scheme });
    const c = await page.evaluate(() => [getComputedStyle(document.querySelector('.status-bar-band')).backgroundColor, /rgba?\([^)]+\)/.exec(getComputedStyle(document.querySelector('.wn .bg') || document.querySelector('.wn')).backgroundImage)[0]]);
    check(c[0] === c[1], `${scheme}: the sky starts in the status bar strip's color (${c.join(' / ')})`);
    await ctx.close();
  }

  // ---------- how much of a phone's memory it takes ----------
  // Each layer is a picture kept at its own size times the screen's 3 pixels to a
  // point. (The page's own empty one, under it, is in there too.)
  {
    const { page, ctx } = await open({ scale: 3 });
    const cdp = await ctx.newCDPSession(page);
    let layers = [];
    cdp.on('LayerTree.layerTreeDidChange', (e) => e.layers && (layers = e.layers));
    await cdp.send('LayerTree.enable');
    await sleep(1500);
    const mb = layers.filter((l) => l.drawsContent).map((l) => (l.width * l.height * 9 * 4) / 1e6).sort((a, b) => b - a);
    const total = mb.reduce((a, b) => a + b, 0);
    const screen = (390 * 844 * 9 * 4) / 1e6;
    check(total > 5 && total < 38, `a phone keeps ${total.toFixed(1)} MB for it, in ${mb.length} layers (under 38)`);
    check(mb[0] <= screen * 1.3, `none bigger than 1.3 screens (${(mb[0] / screen).toFixed(2)})`);
    // The far hills are only drawn down to where the nearer ones always hide them.
    const gap = await page.evaluate(() => {
      const far = document.querySelector('.wn .far').getBoundingClientRect().bottom;
      const path = document.querySelector('.wn .mid path');
      const m = path.getScreenCTM();
      let low = 0;
      for (let i = 0; i <= 300; i++) {
        const p = path.getPointAtLength((path.getTotalLength() * i) / 300);
        if (p.y < 150 && p.x > 1 && p.x < 599) low = Math.max(low, p.y * m.d + m.f);
      }
      return far - low;
    });
    check(gap > 0, `no gap between the far hills and the nearer ones (${gap.toFixed(1)} px to spare)`);
    await ctx.close();
  }

  // ---------- the sun by day, the moon at night ----------
  for (const scheme of ['light', 'dark']) {
    const { page, ctx } = await open({ scheme });
    const sky = await page.evaluate(() => ['.dn', '.nt'].map((c) => document.querySelector(`#splash .wn ${c}`).getBoundingClientRect().width > 0));
    check(sky[0] === (scheme === 'light') && sky[1] === (scheme === 'dark'), `${scheme}: ${scheme === 'light' ? 'the sun, no moon' : 'the moon, no sun'}`);
    await ctx.close();
  }

  // ---------- animations off, Reduce Motion ----------
  for (const [what, o, moving] of [
    ['animations off', { motion: 'off' }, false],
    ['Reduce Motion', { reduce: true }, false],
    ['Reduce Motion, but on in the app', { reduce: true, motion: 'on' }, true],
  ]) {
    const { page, ctx } = await open(o);
    const at = () => page.evaluate(() => [...document.querySelectorAll('#splash .wn *')].map((e) => getComputedStyle(e).transform + getComputedStyle(e).opacity).join('|'));
    const a = await at();
    await sleep(300);
    check(((await at()) !== a) === moving, `${what}: ${moving ? 'it moves' : 'a still picture'}`);
    if (!moving) {
      // It stands there: level, all four hooves on the snow, no puffs of it.
      const still = await page.evaluate(() => {
        const wn = document.querySelector('#splash .wn');
        const hooves = [...wn.querySelectorAll('.leg .k')].map((k) => k.getBoundingClientRect().bottom);
        return { spread: Math.max(...hooves) - Math.min(...hooves), high: wn.querySelector('.leg').getBoundingClientRect().height, n: hooves.length, puffs: [...wn.querySelectorAll('.pf')].filter((p) => getComputedStyle(p).opacity !== '0').length, running: document.getAnimations().length };
      });
      check(still.n === 4 && still.spread < 12 && !still.puffs && !still.running, `${what}: the horse just stands there (${still.n} hooves within ${still.spread.toFixed(1)} px, ${still.puffs} puffs, ${still.running} animations)`);
    }
    if (SHOTS && !moving) await page.screenshot({ path: join(SHOTS, `winter-still.png`) });
    await ctx.close();
  }

  // ---------- the app takes over ----------
  {
    const { page, ctx, errors } = await open({ hold: false, query: '?demo' });
    await page.waitForFunction(() => document.querySelector('.app') && !document.getElementById('splash'), null, { timeout: 30000 });
    const made = await page.evaluate(() => __made);
    check(made.wn === 1 && made.splash === 1, `the app starting draws nothing over again (scene ${made.wn}, loading screen ${made.splash})`);
    await sleep(1500);
    check(await page.evaluate(() => !document.querySelector('.wn, #splash')), 'once the app is up it is gone');
    check(!!(await page.evaluate(() => localStorage.getItem('demo-loading-4'))), 'the note is there for next time');
    check(!errors.length, `no page errors (${errors.join(' | ') || 'none'})`);
    await ctx.close();
    const no = await open({ hold: false, query: '?demo=member' });
    await no.page.waitForFunction(() => document.querySelector('.app') && !document.getElementById('splash'), null, { timeout: 30000 });
    await sleep(1500);
    check((await no.page.evaluate(() => localStorage.getItem('demo-loading-4'))) === null, 'someone without 4.0: the note is taken back');
    await no.ctx.close();
  }

  // The app's own styles arriving under it change nothing in it: not a size, a
  // place, a color or an animation (they could share a name).
  {
    const { page, ctx } = await open({ hold: true });
    const look = () =>
      page.evaluate(() => {
        for (const a of document.getAnimations()) (a.pause(), (a.currentTime = 200));
        return [document.getElementById('splash'), ...document.querySelectorAll('#splash *')].map((e) => {
          const c = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          const keys = e.getAnimations().map((a) => JSON.stringify(a.effect.getKeyframes()) + a.effect.getTiming().duration);
          return [e.tagName + '.' + (e.getAttribute('class') || ''), [r.x, r.y, r.width, r.height].map((n) => n.toFixed(1)).join(), c.fill, c.color, c.opacity, c.backgroundColor, c.font, c.display, c.animationName, keys.join()].join(' ');
        });
      });
    await page.evaluate(() => window.splash.step(2)); // so no step comes in between
    await sleep(700);
    const before = await look();
    const css = readdirSync(join(DIR, 'assets')).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(DIR, 'assets', f), 'utf8'));
    for (const c of css) await page.evaluate((t) => document.head.appendChild(Object.assign(document.createElement('style'), { textContent: t })), c);
    await sleep(700); // past any transition
    const after = await look();
    const changed = before.filter((b, i) => b !== after[i]);
    check(before.length === after.length && !changed.length, `the app's styles (${css.length} files) change nothing in it (${changed.length} of ${before.length} differ${changed[0] ? `: ${changed.slice(0, 6).map((c) => c.split(' ')[0]).join(', ')}` : ''})`);
    for (const b of changed.slice(0, 6)) console.log('     was', b.slice(0, 260), '\n     now', after[before.indexOf(b)].slice(0, 260));
    await ctx.close();
  }

  // ---------- a busy phone: CPU 6 times slower, then the page stuck for 3 seconds ----------
  {
    const { page, ctx } = await open({ scale: 2 });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await sleep(1000);
    // Everything that moves runs off the page's main thread.
    const stuck = await page.evaluate(() => document.getAnimations().flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k))).filter((k) => !['offset', 'computedOffset', 'easing', 'composite', 'transform', 'opacity'].includes(k)));
    check(!stuck.length, `only transform and opacity move (${[...new Set(stuck)].join(', ') || 'nothing else'})`);
    const events = [];
    cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-devtools.timeline.frame', 'devtools.timeline.frame', 'blink.user_timing'] } });
    await page.evaluate(() => {
      performance.mark('stuck');
      const end = performance.now() + 3000;
      while (performance.now() < end);
      performance.mark('free');
    });
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    await done;
    const t = (name) => events.find((e) => e.name === name)?.ts;
    const drawn = events.filter((e) => e.name === 'DrawFrame' && e.ts > t('stuck') && e.ts < t('free')).map((e) => e.ts / 1000).sort((a, b) => a - b);
    const gaps = drawn.slice(1).map((v, i) => v - drawn[i]).sort((a, b) => a - b);
    const secs = (t('free') - t('stuck')) / 1e6;
    console.log(`     stuck for ${secs.toFixed(1)} s: ${drawn.length} frames drawn, ${(drawn.length / secs).toFixed(0)} a second; between frames: usually ${gaps[gaps.length >> 1]?.toFixed(1)} ms, 95% under ${gaps[Math.floor(gaps.length * 0.95)]?.toFixed(1)}, longest ${gaps.at(-1)?.toFixed(1)}`);
    check(drawn.length / secs > 30, 'it keeps running while the page can’t do anything');
    await ctx.close();
  }
} finally {
  await browser.close();
  live.close();
  net.close();
  if (!opt('dir')) rmSync(DIR, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} FAILED` : '\nALL OK');
process.exit(failed ? 1 : 0);
