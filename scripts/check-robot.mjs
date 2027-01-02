// The Robot page (4.0) in a real browser, with real touches: finding it from a
// cold start, turning and zooming, taking a piece out, hiding, pulling apart,
// the list, moving parts around (handles, buttons, undo, saved ideas, leaving),
// suggestions with a drawing and their states, what's new, versions and
// uploading, and everything that can go wrong; then how every screen fits at
// every size, and a made-up robot of 3,000 parts and 1.5 million triangles.
//
// node scripts/check-robot.mjs [port] [--only=move,news] [--shots=folder] [--jobs=3]
// Needs the dev server on that port (5680).
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bigRobot } from './robot-model.mjs';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('/opt/node-tools/node_modules/playwright');
}
const args = process.argv.slice(2);
const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const port = args.find((a) => /^\d+$/.test(a)) || 5680;
const only = (arg('only') || '').split(',').filter(Boolean);
const shots = arg('shots');
const jobs = Number(arg('jobs')) || 3;
if (shots) mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = new Date();
const year = String(now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear());
const SEEN = { 'new-year-seen:asher-mosseri': year, 'new-year-seen': year, 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': 'true', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': JSON.stringify({ first: true, season: String(now.getFullYear() - (now.getMonth() < 6 ? 1 : 0)) }) };
const DB = 'ftc32313-demo-v14';
const phone = (width = 390, height = 844, more = {}) => ({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...more });
const pad = (width = 820, height = 1180, more = {}) => ({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, ...more });
const desk = (width = 1440, height = 900, more = {}) => ({ viewport: { width, height }, deviceScaleFactor: 1, ...more });

let passed = 0;
const fails = [];
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const scenes = [];
const scene = (name, size, fn, o = {}) => {
  if (only.length && !only.some((x) => name.includes(x))) return;
  scenes.push({ name, size, fn, ...o });
};

async function run({ name, size, fn, store = {}, url = '?demo&open=view:robot', before, wait = '.rb-dock' }) {
  const t0 = Date.now();
  const ok = (x, what) => (x ? passed++ : (fails.push(`${name}: ${what}`), console.log(`FAIL ${name}: ${what}`)));
  const ctx = await browser.newContext(size);
  await ctx.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, { ...SEEN, ...store });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  await p.route(/fonts\.g/, (r) => r.abort());
  const errors = [];
  p.on('pageerror', (e) => errors.push(`${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const robot = (code, a) => p.evaluate(([c, x]) => new Function('r', 'x', `return ${c}`)(document.querySelector('.rb-canvas').__robot, x), [code, a]);
  const t = {
    ok, p, ctx, cdp, touch, errors, robot,
    loc: (sel, text) => (text ? p.locator(sel, { hasText: text }) : p.locator(sel)).first(),
    btn: (text) => p.getByRole('button', { name: text, exact: true }).first(),
    tap: async (x) => {
      await (typeof x === 'string' ? t.btn(x) : x).click();
      await sleep(120);
    },
    // Until it has stopped moving, and draws nothing.
    still: async (ms = 9000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) {
        const a = await robot('r.stats()');
        await sleep(130);
        const b = await robot('r.stats()');
        if (!b.drawing && a.frames === b.frames) return b;
      }
      return robot('r.stats()');
    },
    // Where a piece is on the page.
    spot: async (key, point) => {
      const b = await p.locator('.rb-canvas').boundingBox();
      const a = await robot('r.at(x[0], x[1])', [key, point]);
      return [b.x + a.x, b.y + a.y, a.on];
    },
    // A spot on the page where that piece is what you'd hit.
    hitOn: async (key) => {
      const b = await p.locator('.rb-canvas').boundingBox();
      const at = await robot(`(() => { const a = r.at(x); const marks = [...document.querySelectorAll('.rb-mark')].filter((m) => m.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((m) => m.getBoundingClientRect()); for (let d = 0; d < 160; d += 5) for (let k = 0; k < 16; k++) { const X = a.x + Math.cos(k * 0.3927) * d, Y = a.y + Math.sin(k * 0.3927) * d; const h = r.pick(X, Y); const on = document.elementFromPoint(X + ${b.x}, Y + ${b.y}); if (h && (h.key === x || h.key.startsWith(x + '/')) && on && on.classList.contains('rb-canvas') && !marks.some((m) => Math.hypot(m.x + m.width / 2 - X - ${b.x}, m.y + m.height / 2 - Y - ${b.y}) < 26)) return [X, Y]; } return null; })()`, key);
      return at && [at[0] + b.x, at[1] + b.y];
    },
    tapAt: async ([x, y]) => {
      if (size.hasTouch) {
        await touch('touchStart', [[x, y]]);
        await sleep(40);
        await touch('touchEnd', []);
      } else await p.mouse.click(x, y);
      await sleep(150);
    },
    tapPiece: async (key) => {
      await t.still();
      const at = await t.hitOn(key);
      if (!at) throw new Error(`nowhere to tap ${key}`);
      await t.tapAt(at);
    },
    drag: async (from, to, steps = 8, hold = 16) => {
      await touch('touchStart', from);
      for (let i = 1; i <= steps; i++) {
        await touch('touchMove', from.map((f, k) => [f[0] + ((to[k][0] - f[0]) * i) / steps, f[1] + ((to[k][1] - f[1]) * i) / steps]));
        await sleep(hold);
      }
      await touch('touchEnd', []);
      await sleep(60);
    },
    // The phone's own back, once the page has its step for it.
    back: async () => {
      await p.waitForFunction(() => Number(history.state?.scout) > 0);
      await sleep(150);
      await p.goBack();
      await sleep(150);
    },
    db: () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB),
    change: async (fn, a) => {
      await p.evaluate(([k, f, x]) => {
        const d = JSON.parse(localStorage.getItem(k));
        new Function('d', 'a', f)(d, x);
        localStorage.setItem(k, JSON.stringify(d));
      }, [DB, fn, a]);
    },
    stub: (code) => p.evaluate((c) => import('/src/data/demoStore.js').then((m) => new Function('s', c)(m.demoStore)), code),
    open: async (u = url, sel = wait) => {
      await p.goto(`http://localhost:${port}/${u}`, { timeout: 90000 });
      if (sel) await p.locator(sel).first().waitFor({ timeout: 60000 });
      await sleep(300);
    },
    shot: async (n) => {
      if (!shots) return;
      await t.still(4000).catch(() => {});
      await sleep(150);
      await p.screenshot({ path: `${shots}/${n}.png` });
    },
    // Anything cut off, too small for a finger, or over the edge.
    fits: (what) =>
      p.evaluate((w) => {
        const out = [];
        const vis = (e) => e.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false && e.getBoundingClientRect().width > 0;
        if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push(`${w}: scrolls sideways`);
        const root = document.querySelector('.rb-flow') || document.querySelector('.rb');
        const stage = document.querySelector('.rb-stage').getBoundingClientRect();
        for (const e of root.querySelectorAll('button, input:not([type=file]), select, textarea')) {
          if (!vis(e) || e.closest('.rb-marks')) continue;
          const b = e.getBoundingClientRect();
          const name = `${e.textContent.trim().slice(0, 24) || e.getAttribute('aria-label') || e.className}`;
          const card = e.closest('.rb-panel');
          const scroller = e.closest('.rb-body, .sq-scroll') || (card && /auto|scroll/.test(getComputedStyle(card).overflowY) && card);
          if (b.left < -1 || b.right > innerWidth + 1) out.push(`${w}: ${name} is over the edge`);
          if (!scroller && (b.top < -1 || b.bottom > innerHeight + 1)) out.push(`${w}: ${name} is off the page`);
          if ((b.height < 43.5 && !e.classList.contains('rb-inline')) || b.width < 43.5) out.push(`${w}: ${name} is ${Math.round(b.width)}x${Math.round(b.height)}`);
          if (e.matches('input:not([type=range]), select, textarea') && parseFloat(getComputedStyle(e).fontSize) < 16) out.push(`${w}: ${name} zooms in on an iPhone`);
          if (e.tagName === 'BUTTON' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2)) out.push(`${w}: ${name} is cut off`);
        }
        const bars = [...root.querySelectorAll('.rb-tabs > *, .rb-views, .rb-dock, .rb-panel, .rb-showall')].filter(vis);
        for (const a of bars) for (const b of bars) {
          if (a === b || a.contains(b) || b.contains(a) || a.compareDocumentPosition(b) & 2) continue;
          const [x, y] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
          if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1) out.push(`${w}: ${a.className} is over ${b.className}`);
        }
        const panel = document.querySelector('.rb-panel');
        if (panel && panel.getBoundingClientRect().width > stage.width + 1) out.push(`${w}: the card is wider than the page`);
        return [...new Set(out)];
      }, what),
  };
  try {
    if (before) await before(t);
    await t.open();
    await fn(t);
    ok(!errors.length, `no errors on the page (${errors[0]})`);
  } catch (e) {
    ok(false, String(e.message).split('\n').slice(0, 4).join(' '));
    if (shots) await p.screenshot({ path: `${shots}/FAILED-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
  }
  await ctx.close();
  console.log(`${name}: ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
const near = (a, b, e = 0.02) => Math.abs(a - b) <= e;
const pinsOf = async (t) => (await t.db()).robot.pins;
const file = (o, name = 'made-up-robot.glb') => ({ name, mimeType: 'model/gltf-binary', buffer: bigRobot({ parts: 60, triangles: 3000, groups: 6, ...o }) });

/* ---------- finding it ---------- */
scene('1 find', phone(), async (t) => {
  const { p, ok } = t;
  await p.locator('.bottom-nav button', { hasText: 'More' }).click();
  await p.locator('.sheet, .more-sheet, [role=dialog]').first().waitFor();
  await p.getByText('Robot', { exact: true }).first().click();
  await p.locator('.rb-dock').waitFor({ timeout: 30000 });
  const b = await t.btn('Move parts around').boundingBox();
  ok(b && b.y + b.height < 844 && b.height >= 48 && b.width > 250, 'Move parts around is a big button on the page, with no scrolling');
  await t.tap('Move parts around');
  ok(await p.locator('.rb-panel.move').isVisible(), 'one tap opens it');
  ok(await p.getByText('The real robot never changes', { exact: false }).isVisible(), 'says the real robot never changes');
}, { url: '?demo', wait: '.bottom-nav' });

/* ---------- turning it ---------- */
scene('2 turn', phone(), async (t) => {
  const { p, ok } = t;
  const a = (await t.still()).goal;
  await p.evaluate(() => window.addEventListener('scroll', () => (window.__scrolled = true), true));
  await t.drag([[200, 480]], [[300, 480]]);
  const b = (await t.still()).goal;
  ok(!near(a.yaw, b.yaw, 0.3) && near(a.pitch, b.pitch), 'one finger turns it');
  ok(!(await p.locator('.rb-panel').count()), 'and opens nothing');
  await t.drag([[200, 480]], [[200, 560]]);
  ok((await t.still()).goal.pitch > b.pitch + 0.2, 'up and down too');
  await t.drag([[3, 480]], [[180, 480]]);
  ok(p.url().includes('localhost') && !(await p.evaluate(() => window.__scrolled)), 'from the edge of the phone it turns; the page never moves');
  const c = (await t.still()).goal;
  await t.drag([[160, 450], [230, 450]], [[80, 450], [310, 450]]);
  const d = (await t.still()).goal;
  ok(d.zoom > c.zoom * 2 && near(d.yaw, c.yaw), `two fingers zoom (${c.zoom} to ${d.zoom.toFixed(1)})`);
  await t.drag([[160, 400], [230, 400]], [[200, 460], [270, 460]]);
  const e = (await t.still()).goal;
  ok(Math.hypot(...e.pan.map((v, i) => v - d.pan[i])) > 0.02 && near(e.zoom, d.zoom, 0.1), 'and move it');
  ok(!(await p.locator('.rb-panel').count()), 'two fingers never pick a piece');
  for (const [name, yaw, pitch] of [['Front', Math.PI, 0.06], ['Side', Math.PI / 2, 0.06], ['Top', Math.PI, 1.53], ['Reset', Math.PI + 0.66, 0.34]]) {
    await t.tap(name);
    const g = (await t.still()).goal;
    const turns = (g.yaw - yaw) / (2 * Math.PI);
    ok(near(turns, Math.round(turns)) && near(g.pitch, pitch) && g.zoom === 1 && g.pan.every((v) => v === 0), name);
  }
  const s = await t.still();
  await sleep(1500);
  ok((await t.robot('r.stats()')).frames === s.frames, 'sitting still, it draws nothing');
  await p.locator('.rb-canvas').focus();
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('+');
  const k = (await t.still()).goal;
  ok(!near(k.yaw, s.goal.yaw, 0.1) && k.zoom > 1, 'the arrow keys and + work too');
});
scene('2 mouse', desk(), async (t) => {
  const { p, ok } = t;
  const a = (await t.still()).goal;
  await p.mouse.move(700, 450);
  await p.mouse.wheel(0, -300);
  const b = (await t.still()).goal;
  ok(b.zoom > a.zoom * 1.1, 'the wheel zooms');
  await p.mouse.down({ button: 'right' });
  await p.mouse.move(760, 480, { steps: 4 });
  await p.mouse.up({ button: 'right' });
  const c = (await t.still()).goal;
  ok(near(c.yaw, b.yaw) && Math.hypot(...c.pan.map((v, i) => v - b.pan[i])) > 0.005, 'the right button moves it');
  await p.mouse.down();
  await p.mouse.move(860, 480, { steps: 4 });
  await p.mouse.up();
  ok(!near((await t.still()).goal.yaw, c.yaw, 0.2), 'dragging turns it');
});

/* ---------- a piece ---------- */
for (const [name, size] of [['phone', phone()], ['desk', desk()]])
  scene(`3 piece ${name}`, size, async (t) => {
    const { p, ok } = t;
    const K = 'Drivetrain/Wheel FR';
    await t.tapPiece(K);
    await p.locator('.rb-panel h2', { hasText: 'Wheel FR' }).waitFor();
    ok(await t.btn('Part of Drivetrain').isVisible(), 'says what it’s part of');
    await t.still();
    ok((await t.robot(`[r.op('${K}'), r.op('Lift/Lift Motor')]`)).join() === '1,0', 'it comes out by itself');
    await t.shot(`piece-${name}`);
    await t.tap('Where it goes');
    await t.still();
    ok(near((await t.robot("r.op('Lift/Lift Motor')")), 0.13) && (await t.btn('Where it goes').getAttribute('aria-pressed')) === 'true', 'Where it goes shows the robot faintly');
    await t.shot(`where-${name}`);
    await t.tap('Part of Drivetrain');
    await p.locator('.rb-panel h2', { hasText: 'Drivetrain' }).waitFor();
    ok(await p.getByText('10 pieces inside').isVisible(), 'the whole group');
    await t.tap('See through');
    await t.still();
    ok(!(await p.locator('.rb-panel').count()) && near(await t.robot(`r.op('${K}')`), 0.22), 'See through, back on the robot');
    await t.tap('Show all pieces');
    await t.still();
    ok((await t.robot(`r.op('${K}')`)) === 1, 'Show all pieces');
    await t.tapPiece('Intake/Intake Roller');
    await t.tap('Hide it');
    await t.still();
    ok((await t.robot("r.op('Intake/Intake Roller')")) === 0 && (await t.robot("r.op('Intake/Intake Motor')")) === 1, 'Hide it');
    await t.tapPiece('Intake/Intake Side Plate R');
    await t.tap('Only this one');
    await t.still();
    ok((await t.robot(`[r.op('Intake/Intake Side Plate R'), r.op('Intake/Intake Motor'), r.op('${K}')]`)).join() === '1,0,0', 'Only this one');
    await t.tap('Show all pieces');
    await t.tapPiece(K);
    await t.back();
    await sleep(300);
    ok(!(await p.locator('.rb-panel').count()) && (await p.locator('.rb').count()), 'the phone’s back closes the card, and the page stays');
    await t.still();
    await t.tapPiece(K);
    if (name === 'desk') {
      await p.keyboard.press('Escape');
      ok(!(await p.locator('.rb-panel').count()), 'and Escape');
    } else {
      await t.still();
      const pan = await p.locator('.rb-panel').boundingBox();
      await t.tapAt([24, pan.y - 30]);
      ok(!(await p.locator('.rb-panel').count()), 'and a tap beside it');
    }
  });
scene('3 pull', phone(), async (t) => {
  const { p, ok } = t;
  const s = p.locator('.rb-pull input');
  await s.fill('100');
  await t.still();
  const apart = async () => {
    const [w, r] = [await t.spot('Drivetrain/Wheel FR'), await t.spot('Drivetrain/Right Rail')];
    return Math.hypot(w[0] - r[0], w[1] - r[1]);
  };
  const a = await apart();
  const all = await Promise.all(['Drivetrain/Wheel FR', 'Intake/Intake Motor', 'Lift/Lift Stage 2', 'Claw/Claw Base', 'Drivetrain/Wheel BR'].map((k) => t.spot(k)));
  ok(all.every(([x, y]) => x > 10 && x < 380 && y > 170 && y < 600), 'pulled apart, all of it is still on the page');
  await t.shot('pull-phone');
  await s.fill('0');
  await t.still();
  ok(a > (await apart()) * 1.1, 'Pull apart spreads it');
  await s.fill('100');
  await t.tapPiece('Claw/Claw Base');
  ok(await p.locator('.rb-panel h2', { hasText: 'Claw Base' }).isVisible(), 'a piece can be picked pulled apart');
});

/* ---------- the list ---------- */
scene('4 list', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Pieces');
  ok((await p.locator('.rb-rows li').count()) === 5, 'groups, folded');
  await t.tap(p.locator('.rb-fold[aria-label^=Claw]'));
  ok((await p.locator('.rb-rows li').count()) === 8, 'a group opens');
  await t.shot('pieces-phone');
  await t.tap('Hide Claw Base');
  await t.still();
  ok((await t.robot("r.op('Claw/Claw Base')")) === 0 && (await p.locator('li.gone').count()) === 1, 'the eye hides it');
  await t.tap('Show all');
  await t.still();
  ok((await t.robot("r.op('Claw/Claw Base')")) === 1, 'Show all');
  await p.locator('.rb-find input').fill('motor');
  ok((await p.locator('.rb-rows li').count()) === 4 && (await p.locator('.rb-row small', { hasText: 'Lift' }).count()) === 1, 'search finds them, and says what they’re in');
  await p.locator('.rb-find input').fill('zzz');
  ok(await p.getByText('No piece is called that.').isVisible(), 'nothing found says so');
  await p.locator('.rb-find input').fill('lift motor');
  await t.tap(p.locator('.rb-row'));
  ok(await p.locator('.rb-panel h2', { hasText: 'Lift Motor' }).isVisible(), 'a row opens the piece');
  await t.back();
  await sleep(250);
  ok((await p.locator('.rb-find input').inputValue()) === 'lift motor', 'back goes to the list, as it was');
  await t.back();
  await sleep(250);
  ok(!(await p.locator('.rb-panel').count()), 'back again closes it');
});
scene('4 keyboard', desk(), async (t) => {
  const { p, ok } = t;
  const go = async (name) => {
    for (let i = 0; i < 80; i++) {
      if (await p.evaluate((n) => (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent).trim().startsWith(n), name)) return true;
      await p.keyboard.press('Tab');
    }
    return false;
  };
  await p.locator('.rb-tab').first().focus();
  ok((await go('Pieces')) && (await p.keyboard.press('Enter'), true), 'to Pieces by keyboard');
  await p.locator('.rb-find').waitFor();
  ok(await p.evaluate(() => document.querySelector('.rb-panel').contains(document.activeElement)), 'the card has the keyboard');
  await go('Electronics, ');
  await p.keyboard.press('Enter');
  await go('Battery');
  await p.keyboard.press('Enter');
  ok(await p.locator('.rb-panel h2', { hasText: 'Battery' }).isVisible(), 'a piece opens');
  await go('Move it');
  await p.keyboard.press('Enter');
  await go('Up');
  await p.keyboard.press('Enter');
  ok(await t.btn('Undo').isEnabled(), 'and moves');
  await t.tap('Undo');
  await p.keyboard.press('Escape');
  await sleep(300);
  ok(!(await p.locator('.rb-panel').count()), 'Escape leaves');
});

/* ---------- moving parts around ---------- */
for (const [name, size] of [['phone', phone()], ['desk', desk()]])
  scene(`5 move ${name}`, size, async (t) => {
    const { p, ok } = t;
    const K = 'Electronics/Battery';
    await t.still();
    const home = await t.robot('r.place(x)', K);
    await t.tap('Move parts around');
    ok(await t.btn('Save this idea').isDisabled(), 'nothing to save yet');
    await t.tapPiece(K);
    await p.locator('.rb-what b', { hasText: 'Battery' }).waitFor();
    await t.still();
    await t.shot(`move-${name}`);
    await t.tap('Up');
    await t.tap('Right');
    let at = await t.robot('r.place(x)', K);
    ok(near(at[1] - home[1], 0.0127, 1e-4) && near(at[0] - home[0], 0.0127, 1e-4), 'the buttons move it half an inch');
    await t.tap('Undo');
    await sleep(100);
    at = await t.robot('r.place(x)', K);
    ok(near(at[1] - home[1], 0.0127, 1e-4) && near(at[0], home[0], 1e-4), 'Undo takes back the last one');
    await t.tap(p.getByRole('radio', { name: 'Turn' }));
    await t.tap('Turn left');
    await t.tap('Put it back');
    await sleep(100);
    at = await t.robot('r.place(x)', K);
    ok(at.every((v, i) => near(v, home[i], 1e-5)), 'Put it back');
    await t.tap(p.getByRole('radio', { name: 'Move', exact: true }));
    await t.still();
    // The handle, by hand.
    const box = await p.locator('.rb-canvas').boundingBox();
    const h = await t.robot('r.handleAt()');
    const from = [box.x + h.x, box.y + h.y];
    const g0 = (await t.robot('r.stats()')).goal;
    if (size.hasTouch) await t.drag([from], [[from[0], from[1] - 50]], 10, 25);
    else {
      await p.mouse.move(...from);
      await p.mouse.down();
      await p.mouse.move(from[0], from[1] - 50, { steps: 10 });
      await p.mouse.up();
    }
    await t.still();
    at = await t.robot('r.place(x)', K);
    const g1 = (await t.robot('r.stats()')).goal;
    ok(at[1] - home[1] > 0.01 && near(at[0], home[0], 1e-4) && near(g0.yaw, g1.yaw, 1e-6), `dragging an arrow moves it, and doesn’t turn the robot (${((at[1] - home[1]) / 0.0254).toFixed(1)} in)`);
    await t.shot(`moved-${name}`);
    ok((await p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })) === true, 'closing the page asks too');
    // Leaving asks.
    if (name === 'phone') await p.locator('.bottom-nav button', { hasText: 'Today' }).click();
    else await p.locator('.sidebar button', { hasText: 'Today' }).first().click();
    ok(await p.getByText('Save what you moved?').isVisible(), 'another page asks first');
    await t.shot(`move-ask-${name}`);
    await t.tap('Keep moving');
    ok(await p.locator('.rb-panel.move').isVisible(), 'and you can stay');
    await t.back();
    await p.getByText('Save what you moved?').waitFor();
    await t.tap('Save it');
    await p.locator('.ask input').fill('Battery up high');
    await t.tap('Save');
    await sleep(400);
    ok(!(await p.locator('.rb-panel').count()), 'saved, and done');
    const l = (await t.db()).robot.layouts.at(-1);
    ok(l.name === 'Battery up high' && l.versionId === 'sample-2' && Object.keys(l).sort().join() === 'at,by,byUid,hidden,id,name,transforms,versionId' && l.transforms[K].p.length === 3 && l.transforms[K].q.length === 4, 'saved the way the old page saves it');
    await t.still();
    ok(near((await t.robot('r.place(x)', K))[1], home[1], 1e-5), 'the robot is whole again');
    // Opening it again.
    await t.tap('Move parts around');
    await t.tap(p.locator('.rb-btn', { hasText: 'Saved ideas' }));
    await t.shot(`ideas-${name}`);
    await t.tap(p.locator('.rb-idea .rb-ver', { hasText: 'Battery up high' }));
    await t.still();
    ok(near((await t.robot('r.place(x)', K))[1], at[1], 1e-5) && (await p.getByText('Idea: Battery up high').isVisible()), 'a saved idea opens');
    await t.tap('Put all back');
    await t.tap('Undo');
    await sleep(100);
    ok(near((await t.robot('r.place(x)', K))[1], at[1], 1e-5), 'Put all back can be undone');
    await t.tap(p.locator('.rb-btn', { hasText: 'Saved ideas' }));
    await t.tap('Delete Battery up high');
    ok((await p.locator('.rb-idea').count()) === 1, 'deleted');
    await t.tap(p.locator('.toast button', { hasText: 'Undo' }));
    await sleep(200);
    ok((await p.locator('.rb-idea').count()) === 2, 'and back');
    await t.back();
    await sleep(250);
    ok(await p.locator('.rb-panel.move').isVisible(), 'back from the ideas is to moving');
    await t.back();
    await sleep(300);
    ok(!(await p.locator('.rb-panel').count()), 'nothing unsaved, so it just closes');
    // Not saving leaves for the page you tapped.
    await t.tap('Move parts around');
    await t.tapPiece(K);
    await t.tap('Down');
    if (name === 'phone') await p.locator('.bottom-nav button', { hasText: 'Today' }).click();
    else await p.locator('.sidebar button', { hasText: 'Today' }).first().click();
    await t.tap('Don’t save');
    await sleep(500);
    ok(!(await p.locator('.rb').count()) && (await t.db()).robot.layouts.length === 2, 'Don’t save goes there, and saves nothing');
  });
scene('5 old ideas', phone(), async (t) => {
  const { p, ok } = t;
  await t.change(
    `d.robot.layouts.push({ id: 'old1', versionId: 'sample-1', name: 'From the old page', transforms: { 'Lift/Lift Motor': { p: [0.1, 0, 0], q: [0, 0, 0.7071068, 0.7071068] }, 'Long gone': { p: [0, 0, 0], q: [0, 0, 0, 1] } }, hidden: ['Intake'], by: 'Maya Torres', byUid: 'someone', at: Date.now() - 9e7 })`,
  );
  await t.open();
  await t.tap('Move parts around');
  await t.tap(p.locator('.rb-btn', { hasText: 'Saved ideas' }));
  ok(await p.getByText('Made on v1', { exact: false }).isVisible(), 'says which version it’s for');
  await t.tap(p.locator('.rb-idea .rb-ver', { hasText: 'From the old page' }));
  await p.getByText('Idea: From the old page').waitFor();
  await t.still();
  ok((await t.robot("r.hasPart('Claw')")) === false && (await t.robot("r.op('Intake/Intake Roller')")) === 0, 'its version opens, with what it hid');
  await t.tap('Done moving parts');
  await t.still();
  ok((await t.robot("r.op('Intake/Intake Roller')")) === 1, 'leaving shows everything again');
  ok(await p.getByText('Older version').isVisible(), 'the page says it’s an older version');
});

/* ---------- suggestions ---------- */
for (const [name, size] of [['phone', phone()], ['desk', desk()]])
  scene(`6 suggest ${name}`, size, async (t) => {
    const { p, ok } = t;
    ok((await p.locator('.rb-mark').count()) === 2, 'markers on the robot');
    await t.tapPiece('Drivetrain/Wheel FR');
    await t.still();
    await t.tap('Suggest a change');
    await p.locator('.rb-ink').waitFor();
    ok(await t.btn('Send it').isDisabled(), 'nothing to send yet');
    ok(await p.evaluate(() => { const c = document.querySelector('.rb-draw canvas'); const d = c.getContext('2d').getImageData(0, 0, 900, 690).data; let n = 0; for (let i = 3; i < d.length; i += 400) n += d[i] > 200; return n > 100; }), 'the picture has the piece on it');
    const b = await p.locator('.rb-ink').boundingBox();
    const line = [[b.x + b.width * 0.3, b.y + b.height * 0.4]];
    const to = [[b.x + b.width * 0.7, b.y + b.height * 0.6]];
    const draw = async (f, g) => {
      if (size.hasTouch) return t.drag(f, g);
      await p.mouse.move(...f[0]);
      await p.mouse.down();
      await p.mouse.move(...g[0], { steps: 6 });
      await p.mouse.up();
    };
    await draw(line, to);
    await draw(to, [[b.x + b.width * 0.7, b.y + b.height * 0.2]]);
    ok(await t.btn('Send it').isEnabled(), 'a drawing alone is enough');
    await t.tap(p.locator('.rb-draw-btns button', { hasText: 'Undo' }));
    await p.locator('.rb-say textarea').fill('Make this wheel wider');
    await t.tap('Link a task or a part');
    await p.locator('.rb-links select').first().selectOption({ index: 1 });
    await t.shot(`suggest-${name}`);
    if (size.hasTouch) await t.back();
    else await p.keyboard.press('Escape');
    await p.getByText('Throw this suggestion away?').waitFor();
    await t.tap('Keep writing');
    ok((await p.locator('.rb-say textarea').inputValue()) === 'Make this wheel wider', 'leaving asks, and keeps it');
    await t.tap('Send it');
    await p.locator('.rb-sug', { hasText: 'Make this wheel wider' }).waitFor();
    await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).robot.pins.some((x) => x.photo), DB);
    const pin = (await pinsOf(t)).find((x) => x.text === 'Make this wheel wider');
    ok(pin.key === 'Drivetrain/Wheel FR' && pin.state === 'todo' && pin.resolved === false && pin.taskId && pin.point.length === 3 && pin.view.length === 2 && pin.photo.url && pin.by === 'Asher Mosseri', 'saved with its drawing, place, angle and task');
    await t.shot(`suggestions-${name}`);
    await t.tap(p.locator('.rb-sug', { hasText: 'Make this wheel wider' }));
    await t.still();
    await t.shot(`suggestion-${name}`);
    const g = (await t.robot('r.stats()')).goal;
    ok(near(Math.cos(g.yaw), Math.cos(pin.view[0])) && near(g.pitch, pin.view[1]), 'opening it turns the robot the way it was drawn');
    for (const [label, state, done] of [['Doing', 'doing', false], ['Not doing', 'not', true], ['Done', 'done', true], ['To do', 'todo', false]]) {
      await t.tap(p.getByRole('radio', { name: label, exact: true }));
      const x = (await pinsOf(t)).find((y) => y.id === pin.id);
      ok(x.state === state && x.resolved === done, `${label} is saved`);
    }
    await t.tap(p.locator('.rb-photo'));
    ok(await p.locator('.photo-viewer img').isVisible(), 'the drawing opens big');
    await p.keyboard.press('Escape');
    await sleep(200);
    ok(await p.locator('.rb-panel').isVisible(), 'and closes alone');
    await t.tap('Delete');
    await sleep(300);
    ok(!(await pinsOf(t)).some((x) => x.id === pin.id), 'deleted');
    await t.tap(p.locator('.toast button', { hasText: 'Undo' }));
    await sleep(200);
    ok((await pinsOf(t)).some((x) => x.id === pin.id && x.photo), 'Undo puts it back, drawing and all');
    await t.tap(p.locator('.rb-more', { hasText: 'other versions' })).catch(() => {});
    // From the robot, and a task.
    await t.tap('Close');
    await t.still();
    const mark = await p.locator('.rb-mark[aria-label*=Battery]').boundingBox();
    await t.tapAt([mark.x + 22, mark.y + 22]);
    await p.getByText('Can the battery slide out', { exact: false }).waitFor();
    await t.tap('Make a task');
    await sleep(400);
    const bat = (await pinsOf(t)).find((x) => x.key === 'Electronics/Battery');
    const db = await t.db();
    ok(bat.taskId && db.tasks.some((x) => x.id === bat.taskId && /Battery/.test(x.description)), 'Make a task makes it and links it');
    await t.tap(p.locator('.rb-chip').first());
    ok(await p.locator('.panel, .task-panel, [role=dialog]', { hasText: 'Can the battery' }).first().isVisible(), 'the task opens from it');
  });
scene('6 old pins', phone(), async (t) => {
  const { p, ok } = t;
  await t.change(`for (const x of d.robot.pins) { delete x.state; }
    d.robot.pins.push({ id: 'oldDone', versionId: 'sample-2', key: 'Lift/Lift Motor', point: [0, 0, 0], text: 'Old and fixed', resolved: true, taskId: '', partId: '', by: 'Maya Torres', byUid: 'x', at: 1 },
      { id: 'oldGone', versionId: 'sample-2', key: 'Not here/Anymore', point: [0, 0, 0], text: 'On a piece that’s gone', resolved: false, taskId: '', partId: '', by: 'Maya Torres', byUid: 'x', at: 2 },
      { id: 'oldV1', versionId: 'sample-1', key: 'Drivetrain/Wheel BL', point: [0, 0, 0], text: 'Still open on v1', resolved: false, taskId: '', partId: '', by: 'Maya Torres', byUid: 'x', at: 3 })`);
  await t.open();
  ok((await p.locator('.rb-mark').count()) === 2, 'a pin on a piece that’s gone has no marker');
  await t.tap(p.locator('.rb-tab', { hasText: 'Suggestions' }));
  ok((await p.locator('.rb-sug').count()) === 3 && (await p.locator('.rb-state.todo').count()) === 3, 'old pins are To do');
  await t.tap(p.locator('.rb-more', { hasText: 'Done and not doing' }));
  ok(await p.locator('.rb-sug', { hasText: 'Old and fixed' }).locator('.rb-state.done').isVisible(), 'or Done');
  await t.tap(p.locator('.rb-sug', { hasText: 'On a piece' }));
  ok(await p.locator('.rb-panel h2', { hasText: 'Anymore' }).isVisible(), 'one whose piece is gone still opens');
  await t.tap('Back');
  await t.tap(p.locator('.rb-more', { hasText: 'other versions' }));
  await t.tap(p.locator('.rb-sug', { hasText: 'Still open on v1' }));
  await t.tap(p.locator('.rb-btn', { hasText: 'See it on v1' }));
  await t.still();
  ok(await t.btn('Open the piece').isVisible(), 'an older version’s opens on its version');
});
scene('6 drawing fails', phone(), async (t) => {
  const { p, ok } = t;
  await t.stub("s.__up = s.uploadScoutPhoto; s.uploadScoutPhoto = async () => { throw new Error('no') }");
  await t.tapPiece('Drivetrain/Wheel FR');
  await t.tap('Suggest a change');
  const b = await p.locator('.rb-ink').boundingBox();
  await t.drag([[b.x + 80, b.y + 80]], [[b.x + 200, b.y + 120]]);
  await p.locator('.rb-say textarea').fill('Wider');
  await t.tap('Send it');
  await p.locator('.toast', { hasText: 'The drawing didn’t send' }).waitFor();
  ok((await pinsOf(t)).some((x) => x.text === 'Wider'), 'the words are saved');
  await p.locator('.toast').waitFor({ state: 'detached', timeout: 15000 });
  await t.tap(p.locator('.rb-sug', { hasText: 'Wider' }));
  await t.stub('s.uploadScoutPhoto = s.__up');
  await t.tap(p.locator('.rb-inline', { hasText: 'Try again' }));
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).robot.pins.some((x) => x.photo), DB);
  await sleep(200);
  ok(!(await p.getByText('didn’t send.').count()), 'and the drawing, on the second try');
});

/* ---------- what's new, and versions ---------- */
scene('7 news phone', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap(p.locator('.rb-tab', { hasText: 'What’s new' }));
  await p.locator('.rb-rows.changes').waitFor();
  const rows = await p.locator('.rb-rows.changes .rb-row').allInnerTexts();
  ok(rows.length === 2 && /Claw\s+New/.test(rows[0]) && /Intake\s+Moved 2 in up/.test(rows[1]), `in words: ${rows.join(' / ').replace(/\n/g, ' ')}`);
  ok(!(await p.getByRole('radio', { name: 'Side by side' }).count()), 'no side by side on a phone');
  await t.shot('news-phone');
  await t.tap(p.locator('.rb-row', { hasText: 'Claw' }));
  await t.still();
  const a = await t.spot('Claw/Claw Base');
  const panel = await p.locator('.rb-panel').boundingBox();
  ok(a[2] && a[1] < panel.y && a[1] > 60, 'tapping one goes to it');
  await t.tap(p.getByRole('radio', { name: 'Old', exact: true }));
  await t.still();
  await t.shot('news-old-phone');
  ok((await p.locator('.rb-row').count()) === 2, 'the old one');
  await p.locator('.rb-two select').first().selectOption('sample-1');
  await t.tap('Close');
  await t.still();
  ok((await t.robot("r.op('Lift/Lift Motor')")) === 1, 'closing shows the robot as it was');
});
scene('7 news desk', desk(), async (t) => {
  const { p, ok } = t;
  await t.tap(p.locator('.rb-tab', { hasText: 'What’s new' }));
  await p.locator('.rb-rows.changes').waitFor();
  await t.tap(p.getByRole('radio', { name: 'Side by side' }));
  await t.still();
  await t.shot('side-by-side-desk');
  ok((await p.locator('.rb-which').allInnerTexts()).join('|') === 'v1 – original robot|v2 – raised intake + claw', 'both, with their names');
  const b = await p.locator('.rb-canvas').boundingBox();
  const c = await t.spot('Intake/Intake Roller');
  await p.mouse.click(c[0], c[1]);
  await sleep(200);
  ok(await p.locator('.rb-row.on', { hasText: 'Intake' }).count(), 'tapping a colored piece picks its line');
  ok(c[0] > b.x + 300, 'the new one is on the right');
  const y = (await t.still()).goal.yaw;
  await p.mouse.move(b.x + 120, 500);
  await p.mouse.down();
  await p.mouse.move(b.x + 220, 500, { steps: 4 });
  await p.mouse.up();
  ok(!near((await t.still()).goal.yaw, y, 0.2), 'turning one turns both');
  // The other way around.
  await p.locator('.rb-two select').nth(1).selectOption({ index: 1 }).catch(() => {});
  await t.tap(p.getByRole('radio', { name: 'Versions' }));
  await t.tap(p.locator('.rb-ver', { hasText: 'v1' }));
  await p.getByText('Older version').waitFor();
  await t.tap(p.getByRole('radio', { name: 'What’s new' }));
  await p.locator('.rb-row', { hasText: 'Gone' }).waitFor();
  await t.tap(p.locator('.rb-row', { hasText: 'Claw' }));
  await t.still();
  await t.shot('gone-desk');
  ok((await p.getByRole('radio', { name: 'Side by side' }).getAttribute('aria-checked')) === 'true' || (await p.getByRole('radio', { name: 'Old', exact: true }).getAttribute('aria-checked')) === 'true', 'something gone shows on the old one');
});
scene('7 versions', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap(p.locator('.rb-tab', { hasText: 'What’s new' }));
  await t.tap(p.getByRole('radio', { name: 'Versions' }));
  await t.shot('versions-phone');
  await t.tap('Add a version');
  const input = p.locator('.rb-file input');
  await input.setInputFiles({ name: 'notes.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('not a robot') });
  const wrong = p.getByText('couldn’t be opened as a 3D model', { exact: false });
  await wrong.waitFor().catch(() => {});
  ok(await wrong.isVisible(), 'a wrong file says so');
  ok(await t.btn('Add it').isDisabled(), 'and can’t be added');
  await input.setInputFiles(file({}, 'robot-december.glb'));
  await p.getByText('66 parts', { exact: false }).waitFor();
  ok((await p.locator('.rb-upload .rb-say input').inputValue()) === 'notes', 'keeps the name');
  await p.locator('.rb-upload .rb-say input').fill('Made-up robot');
  await p.locator('.rb-upload textarea').fill('Bigger drums');
  await t.shot('upload-phone');
  await t.tap('Add it');
  await p.locator('.rb-upload').waitFor({ state: 'detached' });
  await p.locator('.rb-vers li.on', { hasText: 'Made-up robot' }).waitFor();
  await t.still();
  const v = (await t.db()).robot.versions.at(-1);
  ok(v.name === 'Made-up robot' && v.notes === 'Bigger drums' && v.parts === 66 && v.triangles > 2000 && v.size > 1000, 'saved with its name, notes and sizes');
  ok(await t.robot("r.hasPart('Group 1 <1>')"), 'and it’s the one on the page');
  const held = (await t.robot('r.stats()')).geometries;
  await t.tap('Delete Made-up robot');
  await p.getByText('Delete Made-up robot?').waitFor();
  await t.tap('Delete');
  await p.locator('.rb-vers li.on', { hasText: 'v2' }).waitFor();
  await p.waitForFunction(() => document.querySelector('.rb-canvas').__robot.hasPart('Claw'));
  await t.still();
  ok((await t.robot('r.stats()')).geometries <= held, 'deleting goes back to the newest, and lets the old one go');
});

/* ---------- when things go wrong ---------- */
scene('8 empty', phone(), async (t) => {
  const { p, ok } = t;
  ok(await p.getByText('No robot yet').isVisible(), 'says there’s no robot yet');
  ok(!(await p.locator('.rb-tab').count()), 'and nothing else');
  await t.p.screenshot(shots ? { path: `${shots}/empty-phone.png` } : {});
  await t.tap('Add the robot');
  await p.locator('.rb-file input').setInputFiles(file({}));
  await t.tap('Add it');
  await p.locator('.rb-dock').waitFor({ timeout: 20000 });
  ok(await p.locator('.rb-tab', { hasText: 'Versions' }).isVisible(), 'the first one goes right on the page');
}, { wait: '.rb-msg', before: async (t) => {
  await t.open('?demo&open=view:robot', '.rb-dock');
  await t.change('d.robot = { versions: [], pins: [], layouts: [] }');
} });
const withFile = (url = 'https://files.example.com/robot.glb', size = 0) => async (t) => {
  await t.open('?demo&open=view:robot', '.rb-dock');
  await t.p.locator('.rb-tab', { hasText: 'Suggestions' }).click();
  await t.change('d.robot.versions.push({ id: "web1", name: "From the web", url: a.url, size: a.size, parts: 66, by: "Maya Torres", byUid: "x", at: Date.now() })', { url, size });
};
scene('8 loading', phone(), async (t) => {
  const { p, ok } = t;
  const body = bigRobot({ parts: 400, triangles: 200000 });
  let serve;
  const gate = new Promise((r) => (serve = r));
  let asked = 0;
  await p.route('https://files.example.com/**', async (r) => {
    asked++;
    if (asked === 1) return r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' });
    if (asked === 2) return r.abort();
    await gate;
    return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'model/gltf-binary' }, body });
  });
  await t.open(undefined, '.rb-msg[role=alert]');
  ok(await p.getByText('The file is missing').isVisible(), 'a missing file says so');
  ok(await t.btn('Pick another version').isVisible(), 'with another version to pick');
  await t.tap('Try again');
  await p.getByText('couldn’t download').waitFor();
  ok(await p.getByText('How to turn it on').isVisible(), 'a blocked download has the steps for team management');
  await t.tap(p.locator('.rb-steps-box summary'));
  ok(await p.getByText('gcloud storage buckets update', { exact: false }).isVisible(), 'all of them');
  await p.screenshot(shots ? { path: `${shots}/blocked-phone.png` } : {});
  await t.tap('Try again');
  await p.locator('.rb-msg[role=status]').waitFor();
  await p.screenshot(shots ? { path: `${shots}/loading-phone.png` } : {});
  serve();
  await p.locator('.rb-dock').waitFor({ timeout: 20000 });
  ok(await t.robot("r.hasPart('Group 1 <1>')"), 'then it opens');
  await sleep(600);
  // Again, with no connection to that place at all.
  await p.unroute('https://files.example.com/**');
  await p.route('https://files.example.com/**', (r) => r.abort());
  await t.open();
  ok(await t.robot("r.hasPart('Group 1 <1>')"), 'the next time it’s already on this device');
}, { before: withFile(undefined, bigRobot({ parts: 400, triangles: 200000 }).length), wait: '.rb-msg, .rb-dock' });
scene('8 no 3D', phone(), async (t) => {
  ok8(t, await t.p.getByText('can’t show 3D right now', { exact: false }).isVisible(), 'a phone that can’t do 3D says so');
  ok8(t, await t.p.locator('.bottom-nav').isVisible(), 'and the app is still there');
}, { wait: '.rb-msg', before: (t) => t.ctx.addInitScript(() => {
  const g = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (k, ...a) {
    return /webgl/.test(k) ? null : g.call(this, k, ...a);
  };
}) });
const ok8 = (t, x, what) => t.ok(x, what);
scene('8 lost', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  await t.tapPiece('Electronics/Battery');
  await t.tap('Up');
  await t.still();
  const look = () => p.evaluate(() => new Promise((yes) => { const c = document.querySelector('.rb-canvas'); c.__robot.view('home'); requestAnimationFrame(() => requestAnimationFrame(() => { const k = document.createElement('canvas'); k.width = k.height = 60; const g = k.getContext('2d'); g.drawImage(c.__robot.picture(), 0, 0, 60, 60); const d = g.getImageData(0, 0, 60, 60).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 200; yes(n); })); }));
  const before = await look();
  const place = await t.robot("r.place('Electronics/Battery')");
  await p.evaluate(() => {
    const c = document.querySelector('.rb-canvas');
    window.__x = c.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__x.loseContext();
  });
  await sleep(500);
  await p.evaluate(() => window.__x.restoreContext());
  await sleep(700);
  await t.still();
  const after = await look();
  ok(before > 100 && Math.abs(after - before) < before * 0.1, `taken away and given back, it draws again (${before}, ${after})`);
  await p.evaluate(() => window.__x.loseContext());
  await p.getByText('The picture stopped').waitFor({ timeout: 9000 });
  await p.screenshot(shots ? { path: `${shots}/stopped-phone.png` } : {});
  await t.tap('Show it again');
  await sleep(600);
  await t.still();
  ok((await look()) > 100, 'taken for good, one tap starts it again');
  ok((await t.robot("r.place('Electronics/Battery')")).every((v, i) => near(v, place[i], 1e-6)), 'with what you moved still moved');
});
scene('8 calm', phone(390, 844, { reducedMotion: 'reduce' }), async (t) => {
  await t.still();
  const a = (await t.robot('r.stats()')).frames;
  await t.tap('Top');
  await t.still();
  const n = (await t.robot('r.stats()')).frames - a;
  t.ok(n <= 4, `with reduced motion it jumps there (${n} pictures)`);
});

/* ---------- how every screen fits ---------- */
const SIZES = [
  ['390', phone()], ['360', phone(360, 740)], ['320', phone(320, 568)], ['landscape', phone(844, 390)], ['landscape small', phone(667, 375)],
  ['ipad', pad()], ['ipad landscape', pad(1180, 820)], ['ipad mini', pad(744, 1133)], ['desk', desk()], ['desk small', desk(1024, 700)], ['desk wide', desk(2200, 1200)],
  ['390 dark', phone(390, 844, { colorScheme: 'dark' })], ['ipad dark', pad(820, 1180, { colorScheme: 'dark' })], ['desk dark', desk(1440, 900, { colorScheme: 'dark' })],
];
for (const [name, size] of SIZES)
  scene(`9 fits ${name}`, size, async (t) => {
    const { p, ok } = t;
    const look = async (what) => {
      await sleep(250);
      for (const f of await t.fits(what)) ok(false, f);
      passed++;
      await t.shot(`${name.replace(/ /g, '-')}-${what.replace(/ /g, '-')}`);
    };
    // The robot itself isn't under a card.
    const clear = async (what) => {
      await t.still();
      const off = await p.evaluate(() => {
        const r = document.querySelector('.rb-canvas').__robot;
        const b = document.querySelector('.rb-canvas').getBoundingClientRect();
        const bad = [];
        for (const k of ['Drivetrain/Wheel FR', 'Drivetrain/Wheel BL', 'Intake/Intake Motor', 'Lift/Lift Stage 2', 'Lift/Lift Stage 2 R']) {
          const a = r.at(k);
          const el = document.elementFromPoint(b.left + a.x, b.top + a.y);
          if (!el || !(el.classList.contains('rb-canvas') || el.closest('.rb-marks, .hidden-coin'))) bad.push(`${k} (${el?.className || 'off the page'})`);
        }
        return bad;
      });
      ok(!off.length, `${what}: ${off.join(', ')} can’t be seen`);
    };
    await clear('home');
    await look('home');
    await t.tap(p.locator('.rb-tab', { hasText: 'Suggestions' }));
    await look('suggestions');
    await t.tap(p.locator('.rb-sug').first());
    await look('suggestion');
    await t.tap('Link a task or part').catch(() => t.tap('Change links'));
    await look('suggestion links');
    await t.tap('Close');
    await t.tap('Pieces');
    await look('pieces');
    await t.tap(p.locator('.rb-row', { hasText: 'Intake' }));
    await t.still();
    await look('piece');
    await t.tap('Suggest a change');
    await look('suggest');
    await t.tap(p.getByRole('button', { name: /^(Back|Cancel)$/ }).first());
    await t.tap('Move it');
    await clear('move');
    await look('move');
    await t.tap(p.getByRole('radio', { name: 'Turn' }));
    await look('turn');
    await t.tap(p.locator('.rb-btn', { hasText: 'Saved ideas' }));
    await look('ideas');
    await t.tap('Back');
    await t.tap('Done moving parts');
    await t.tap(p.locator('.rb-tab', { hasText: 'What’s new' }));
    await p.locator('.rb-rows.changes').waitFor();
    await clear('news');
    await look('news');
    await t.tap(p.getByRole('radio', { name: 'Versions' }));
    await look('versions');
  });
scene('9 safe areas', phone(), async (t) => {
  const { p, ok } = t;
  await t.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34, left: 0, right: 0 } });
  await sleep(300);
  for (const f of await t.fits('home')) ok(false, f);
  await t.shot('safe-areas-phone');
  const b = await t.btn('Move parts around').boundingBox();
  const nav = await p.locator('.bottom-nav').boundingBox();
  ok(b.y + b.height <= nav.y, 'the button is above the tab bar');
  await p.setViewportSize({ width: 844, height: 390 });
  await t.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 21, left: 59, right: 59 } });
  await sleep(500);
  for (const f of await t.fits('on its side')) ok(false, f);
  const box = await p.locator('.rb-tabs').boundingBox();
  ok(box.x + box.width <= 844 - 59 && (await t.btn('Move parts around').boundingBox()).x < 844 - 59 - 200, 'on its side, clear of the camera');
  await t.shot('safe-areas-landscape');
});

/* ---------- a big one ---------- */
// ROBOT_TRIANGLES=200000 makes it quicker while working on something.
const TRIANGLES = Number(process.env.ROBOT_TRIANGLES) || 1.5e6;
scene('10 big', desk(1180, 820), async (t) => {
  const { p, ok } = t;
  const gc = () => p.evaluate(async () => { for (let i = 0; i < 4; i++) (globalThis.gc?.(), await new Promise((r) => setTimeout(r, 150))); return performance.memory.usedJSHeapSize; });
  const mem = async () => {
    await gc();
    const m = await p.evaluate(() => performance.memory.usedJSHeapSize);
    const { usedSize, embedderHeapUsedSize = 0, backingStorageSize = 0 } = await t.cdp.send('Runtime.getHeapUsage');
    return Math.round((usedSize + embedderHeapUsedSize + backingStorageSize || m) / 1e6);
  };
  await t.still();
  const start = await mem();
  await t.tap(p.locator('.rb-tab', { hasText: 'What’s new' }));
  await t.tap(p.getByRole('radio', { name: 'Versions' }));
  const dir = mkdtempSync(join(tmpdir(), 'robot-'));
  const add = async (o, name) => {
    const f = file({ parts: 3000, triangles: TRIANGLES, groups: 24, ...o }, `${name}.glb`);
    const t0 = Date.now();
    await t.tap('Add a version');
    // Over 50 MB a file has to be on the disk for the browser to take it.
    writeFileSync(join(dir, f.name), f.buffer);
    await p.locator('.rb-file input').setInputFiles(join(dir, f.name));
    await p.locator('.rb-file small', { hasText: 'parts' }).waitFor({ timeout: 60000 });
    const checked = Date.now() - t0;
    await t.tap('Add it');
    const t1 = Date.now();
    await p.locator('.rb-vers li.on', { hasText: name }).waitFor({ timeout: 60000 });
    await p.waitForFunction(() => document.querySelector('.rb-canvas').__robot.hasPart('Group 1 <1>'), null, { timeout: 60000, polling: 50 });
    return { mb: f.buffer.length / 1e6, checked, opened: Date.now() - t1 };
  };
  const one = await add({}, 'big-one');
  const s = await t.still(60000);
  const big = await mem();
  const v = (await t.db()).robot.versions.at(-1);
  console.log(`  big: ${v.parts} pieces, ${v.triangles.toLocaleString('en-US')} triangles, ${one.mb.toFixed(0)} MB file, read and checked in ${(one.checked / 1000).toFixed(1)}s, then up in ${(one.opened / 1000).toFixed(1)}s, ${s.calls} draws, memory ${start} MB to ${big} MB`);
  ok(v.triangles > TRIANGLES * 0.9 && s.calls <= 12, `drawn in a few goes (${s.calls})`);
  ok(one.checked + one.opened < 15000, 'opens in reasonable time even here');
  // Again from the file, like anybody else who opens the page.
  await p.locator('.rb-vers .rb-ver', { hasText: 'v1' }).click({ timeout: 30000 });
  await p.waitForFunction(() => document.querySelector('.rb-canvas').__robot.hasPart('Electronics/Battery'), null, { timeout: 30000, polling: 50 });
  await t.still(60000);
  const small = await mem();
  const t4 = Date.now();
  await p.locator('.rb-vers .rb-ver', { hasText: 'big-one' }).click({ timeout: 30000 });
  await p.waitForFunction(() => document.querySelector('.rb-canvas').__robot.hasPart('Group 1 <1>'), null, { timeout: 60000, polling: 50 });
  console.log(`  big: opened again from its file in ${((Date.now() - t4) / 1000).toFixed(1)}s; memory with the small one up in between ${small} MB`);
  ok(small < start + 60, `going to a small one lets the big one go (${small} MB)`);
  await t.still(60000);
  await t.tap('Close');
  await t.still(60000);
  const pick = await p.evaluate(() => { const r = document.querySelector('.rb-canvas').__robot; const b = document.querySelector('.rb-canvas').getBoundingClientRect(); const t0 = performance.now(); let n = 0; for (let i = 0; i < 40; i++) n += !!r.pick(b.width * (0.3 + 0.01 * i), b.height * (0.3 + 0.008 * i)); return [(performance.now() - t0) / 40, n]; });
  console.log(`  big: picking ${pick[0].toFixed(1)} ms each (${pick[1]} of 40 on a piece)`);
  ok(pick[0] < 60 && pick[1] > 5, 'picking is quick');
  const turn = await p.evaluate(async () => { const r = document.querySelector('.rb-canvas').__robot; const a = r.stats().frames; const t0 = performance.now(); while (performance.now() - t0 < 3000) { r.turn(0.02, 0); await new Promise((q) => requestAnimationFrame(q)); } return (performance.now() - t0) / (r.stats().frames - a); });
  console.log(`  big: turning, ${turn.toFixed(0)} ms a picture here (no graphics card: a real phone draws on its own chip)`);
  const idle = (await t.still(60000)).frames;
  await sleep(1500);
  ok((await t.robot('r.stats()')).frames === idle, 'still, it draws nothing');
  await t.shot('big-desk');
  await p.locator('.rb-pull input').fill('100');
  await t.still(60000);
  await t.shot('big-pulled-desk');
  await p.locator('.rb-pull input').fill('0');
  await t.still(60000);
  await t.tap('Pieces');
  await t.still(60000);
  const t2 = Date.now();
  await p.locator('.rb-find input').fill('gear');
  await p.locator('.rb-row small').first().waitFor();
  const rows = await p.locator('.rb-rows li').count();
  ok(rows <= 400 && Date.now() - t2 < 2500, `the list stays light (${rows} rows at once, ${Date.now() - t2} ms to search)`);
  await t.tap('Close');
  await t.still(60000);
  await t.tap(p.locator('.rb-tab', { hasText: 'What’s new' }));
  await t.still(60000);
  await t.tap(p.getByRole('radio', { name: 'Versions' }));
  await t.still(60000);
  await add({ shift: 0.0254, drop: 1 }, 'big-two');
  await t.still(60000);
  const two = await mem();
  ok(two < big * 1.35 + 40, `another version takes the first one’s place (${big} to ${two} MB)`);
  const t3 = Date.now();
  await t.tap(p.getByRole('radio', { name: 'What’s new' }));
  await p.locator('.rb-rows.changes').waitFor({ timeout: 60000 });
  console.log(`  big: comparing two of them ${((Date.now() - t3) / 1000).toFixed(1)}s, ${await p.locator('.rb-rows.changes .rb-row').count()} lines`);
  await t.still(60000);
  await t.shot('big-news-desk');
  const pair = await mem();
  await t.tap('Close');
  await t.still(60000);
  await sleep(300);
  const after = await mem();
  ok(after < pair - 20 || pair < big * 1.4, `closing lets the other one go (${pair} to ${after} MB)`);
  await p.locator('.sidebar button', { hasText: 'Today' }).first().click();
  await sleep(1200);
  const left = await mem();
  console.log(`  big: memory with the second version ${two} MB, with two open ${pair} MB, after closing ${after} MB, after leaving the page ${left} MB`);
  rmSync(dir, { recursive: true });
  ok(left < start + 60, `leaving the page lets everything go (${start} MB at first, ${left} MB now)`);
  for (let i = 0; i < 6; i++) {
    await p.locator('.sidebar button', { hasText: 'Robot' }).first().click();
    await p.locator('.rb-canvas').waitFor();
    await sleep(150);
    await p.locator('.sidebar button', { hasText: 'Today' }).first().click();
    await sleep(100);
  }
  ok((await mem()) < left + 80, 'in and out six times, and nothing piles up');
});

const t0 = Date.now();
const line = [...scenes];
await Promise.all(
  Array.from({ length: Math.min(jobs, line.length) }, async () => {
    for (let s = line.shift(); s; s = line.shift()) await run(s);
  }),
);
await browser.close();
console.log(`\n${passed} passed, ${fails.length} failed in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
for (const f of fails) console.log(`  FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
