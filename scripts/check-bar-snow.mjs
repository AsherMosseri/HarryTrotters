// The snow growing on the phone's tab bar (components/winter/BarSnow.jsx), in
// demo mode, in a real browser at iPhone size. check-look.mjs (bar) checks where it
// lies on every page; this one, how it grows and when it shows.
//
//   npx vite --port 5640 --strictPort &
//   node scripts/check-bar-snow.mjs [--port 5640]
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
const i = process.argv.indexOf('--port');
const PORT = i > 0 ? process.argv[i + 1] : 5640;
let passes = 0;
let failures = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();

async function open({ look = 'winter', level = 'full', view = 'today', reduce = false, date = '', ls = {} } = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(
    ([look, level, ls]) => {
      const d = new Date();
      const season = String(d.getMonth() >= 10 ? d.getFullYear() : d.getFullYear() - 1);
      for (const [k, v] of Object.entries({ 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': 'true', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': JSON.stringify({ first: true, season }), 'season-look': JSON.stringify({ look, level, season }), ...ls })) localStorage.setItem(k, v);
    },
    [look, level, ls],
  );
  const page = await ctx.newPage();
  if (date) await page.clock.setFixedTime(new Date(date));
  await page.goto(`http://localhost:${PORT}/?demo&open=view:${view}`);
  await page.locator('.bottom-nav').waitFor({ timeout: 60000 });
  await sleep(600);
  return { ctx, page };
}
// How far along each layer is (0 to 1 of its full height), and whether it's still going.
const read = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.bar-snow canvas')].map((c) => {
      const t = getComputedStyle(c).transform;
      return { size: t === 'none' ? 1 : new DOMMatrix(t).d, on: c.getAnimations().some((a) => a.playState === 'running') };
    }),
  );
const sum = (s) => s.reduce((n, l) => n + l.size, 0) / 4;
const jump = (page, ms) => page.evaluate((ms) => document.querySelectorAll('.bar-snow canvas').forEach((c) => c.getAnimations().forEach((a) => (a.currentTime = ms))), ms);

{
  const { ctx, page } = await open();
  const a = await read(page);
  check(a.length === 4 && a[3].size < 0.65 && a[0].size < 0.15, `opens with a thin strip (${a.map((l) => l.size.toFixed(2)).join(', ')})`);
  await sleep(4000);
  const b = await read(page);
  check(sum(b) > sum(a) + 0.05, `and grows (${sum(a).toFixed(2)} to ${sum(b).toFixed(2)} in 4 s)`);
  await jump(page, 15000);
  const half = sum(await read(page));
  // Another page: the same height, still growing.
  await page.locator('.bottom-nav button').nth(1).click();
  await sleep(1200);
  const c = await read(page);
  check(sum(c) >= half && sum(c) < half + 0.12 && c[0].on, `another page: it keeps its height and goes on (${half.toFixed(2)}, ${sum(c).toFixed(2)})`);
  // The bar goes away in an open chat and comes back.
  await page.locator('.bottom-nav button').nth(2).click();
  await sleep(700);
  await page.locator('.c4-row').first().click();
  await page.locator('.bottom-nav').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  const gone = !(await page.locator('.bottom-nav').count());
  await sleep(500);
  await page.locator('.c4-back').first().click();
  await page.locator('.bottom-nav').waitFor({ timeout: 5000 }).catch(() => {});
  await sleep(500);
  const d = await read(page);
  check(gone && d.length === 4 && sum(d) >= half, `out of an open chat (no bar there): still as tall (${d.length ? sum(d).toFixed(2) : 'no snow'})`);
  await page.locator('.bottom-nav button').first().click();
  await sleep(700);
  // Scrolling: it holds still, then goes on.
  const e = await page.evaluate(async () => {
    const sc = document.querySelector('.app-scroll');
    const cv = document.querySelector('.bar-snow canvas');
    const size = () => new DOMMatrix(getComputedStyle(cv).transform).d;
    const out = [];
    for (let i = 0; i < 40; i++) {
      sc.scrollTop = 20 + i * 8;
      await new Promise((r) => requestAnimationFrame(r));
      if (i === 5 || i === 39) out.push(size());
    }
    await new Promise((r) => setTimeout(r, 1500));
    return [...out, size()];
  });
  check(Math.abs(e[1] - e[0]) < 0.0005 && e[2] > e[1], `holds still while scrolling, then goes on (${e.map((v) => v.toFixed(4)).join(', ')})`);
  await jump(page, 29900);
  await sleep(700);
  const f = await read(page);
  check(sum(f) === 1 && !f.some((l) => l.on), 'after 30 s: all of it, and nothing left running');
  await ctx.close();
}
{
  // The work it takes while growing, on a computer slowed 4x: with it, and with it taken out.
  const { ctx, page } = await open();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // (Without the page's own snow and scenery: check-deco.mjs measures those.)
  await page.evaluate(() => document.querySelectorAll('.ws-screen-snow, .wd').forEach((e) => e.remove()));
  const cost = async () => {
    const get = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    await sleep(1500);
    const a = await get();
    const frames = await page.evaluate(
      () =>
        new Promise((done) => {
          let n = 0;
          let worst = 0;
          let last = performance.now();
          const end = last + 5000;
          const go = (t) => {
            n++;
            worst = Math.max(worst, t - last);
            last = t;
            if (t < end) requestAnimationFrame(go);
            else done({ n, worst });
          };
          requestAnimationFrame(go);
        }),
    );
    const b = await get();
    return { fps: frames.n / 5, worst: frames.worst, layouts: b.LayoutCount - a.LayoutCount, busy: ((b.TaskDuration - a.TaskDuration) / 5) * 100 };
  };
  const on = await cost();
  await page.evaluate(() => document.querySelector('.bar-snow').remove());
  const off = await cost();
  const say = (c) => `${c.fps.toFixed(0)} frames a second, ${c.layouts} layouts, ${c.busy.toFixed(1)}% busy`;
  check(on.layouts <= off.layouts + 3 && on.fps >= off.fps - 4, `growing, 4x slower: ${say(on)} (without it: ${say(off)})`);
  await ctx.close();
}
for (const [what, opts, want] of [
  ['Reduce Motion: all there from the start', { reduce: true }, 'full'],
  ['Animations off: all there from the start', { ls: { motion: '"off"' } }, 'full'],
  ['Medium: none', { level: 'medium' }, 'none'],
  ['the look off: none', { look: 'off' }, 'none'],
  ['in April: none', { date: '2027-04-10T12:00:00' }, 'none'],
  ...['christmas', 'hanukkah', 'kwanzaa', 'newyear'].map((look) => [`${look}: snow too`, { look }, 'grows']),
]) {
  const { ctx, page } = await open(opts);
  const s = await read(page);
  const got = !s.length ? 'none' : sum(s) === 1 ? 'full' : 'grows';
  check(got === want, `${what} (${got})`);
  await ctx.close();
}
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
