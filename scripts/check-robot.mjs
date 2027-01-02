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
import { bigRobot, smallRobot } from './robot-model.mjs';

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

// A pretend keyboard that follows focus, like a real one: up while a text box
// has it, gone when none does. ios: it covers the page; else (Android) the
// page itself gets shorter.
const keyboard = (size, kb, ios = true) => async (t) => {
  await t.ctx.addInitScript((high) => {
    if (window !== top) return;
    const s = (window.__kb = { up: false, downs: 0, ups: 0 });
    const heard = [];
    if (high) {
      const vv = { get height() { return innerHeight - (s.up ? high : 0); }, get width() { return innerWidth; }, offsetTop: 0, offsetLeft: 0, scale: 1, addEventListener: (k, f) => k === 'resize' && heard.push(f), removeEventListener() {} };
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    }
    setInterval(() => {
      const on = !!document.activeElement?.matches('input:not([type=range], [type=file]), textarea');
      if (on === s.up) return;
      s.up = on;
      s[on ? 'ups' : 'downs']++;
      for (const f of heard) f({ type: 'resize' });
      window.__kbMoved?.(on);
    }, 100);
  }, ios ? kb : 0);
  const { width, height } = size.viewport;
  if (!ios) await t.ctx.exposeFunction('__kbMoved', (on) => t.p.setViewportSize({ width, height: height - (on ? kb : 0) }));
};
// Tap it, type 20 letters, and look: they're all there, it still has the
// keyboard, and it's the same box as before.
const TWENTY = 'make this wheel wide';
async function typeIn(t, box, what, { send, scroll } = {}) {
  const { p, ok } = t;
  await p.evaluate(() => document.activeElement?.blur());
  await p.waitForFunction(() => !window.__kb.up);
  await sleep(300);
  await box.scrollIntoViewIfNeeded();
  await box.evaluate((e) => (window.__box = e));
  const b = await box.boundingBox();
  await p.evaluate(() => (window.__kb.downs = 0));
  await t.tapAt([b.x + Math.min(60, b.width / 2), b.y + b.height / 2]);
  await p.waitForFunction(() => window.__kb.up);
  await p.keyboard.type(TWENTY, { delay: 45 });
  await sleep(700);
  const now = await p.evaluate(() => ({ same: document.activeElement === window.__box && window.__box.isConnected, value: window.__box.value, ...window.__kb }));
  ok(now.value === TWENTY, `${what}: all 20 letters arrive (${now.value})`);
  ok(now.same && !now.downs, `${what}: and the keyboard never drops`);
  const seen = async (l) => {
    const r = await l.boundingBox();
    const h = await p.evaluate(() => window.visualViewport.height);
    return !!r && r.y >= 0 && r.y + r.height <= h + 1 && (await l.evaluate((e) => { const q = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); }));
  };
  ok((await box.evaluate((e) => { const q = e.getBoundingClientRect(); return Math.min(q.bottom, window.visualViewport.height) - Math.max(q.top, 0); })) > 30, `${what}: you can see what you type`);
  if (send && scroll) await send.scrollIntoViewIfNeeded();
  if (send) ok(await seen(send), `${what}: the button is over the keyboard`);
}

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
    ok(near(at[1] - home[1], 0.0127, 1e-4) && near(home[0] - at[0], 0.0127, 1e-4), 'the buttons move it half an inch (Right is the robot’s left on the opening view)');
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
  ok(!(await p.getByText('Drawing not sent').count()), 'and the drawing, on the second try');
});

/* ---------- what's new, and versions ---------- */
scene('7 news phone', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap(p.locator('.rb-tab', { hasText: 'What’s new' }));
  await p.locator('.rb-rows.changes').waitFor();
  const rows = await p.locator('.rb-rows.changes .rb-row').allInnerTexts();
  ok(rows.length === 2 && /Claw\s+New/.test(rows[0]) && /Intake\s+Moved up 2 in/.test(rows[1]), `in words: ${rows.join(' / ').replace(/\n/g, ' ')}`);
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
  await t.p.evaluate(() => localStorage.removeItem('robot-version')); // somebody new to it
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
  // It's put away behind the scenes, which takes a busy computer a while.
  const kept = () => p.evaluate(async () => (await (await caches.open('robot-files')).keys()).length);
  for (let i = 0; i < 50 && !(await kept()); i++) await sleep(200);
  ok((await kept()) === 1, 'and is put away on this device');
  // Again, with no connection to that place at all.
  await p.unroute('https://files.example.com/**');
  await p.route('https://files.example.com/**', (r) => r.abort());
  await t.open(undefined, '.rb-dock, .rb-msg[role=alert]');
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
scene('8 busy', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  await sleep(500);
  await t.still();
  const at = await t.hitOn('Electronics/Battery');
  // The page freezes for 1.2 s right after the finger comes down.
  await p.evaluate(() => addEventListener('pointerdown', () => setTimeout(() => {
    for (const end = performance.now() + 1200; performance.now() < end; );
  }, 0), { once: true }));
  await t.tapAt(at);
  await sleep(1500);
  ok(await t.btn('Up').isVisible(), 'a quick tap on a busy phone still picks the part');
});
scene('8 slow back', phone(), async (t) => {
  const { p, ok } = t;
  // Going back takes the browser 0.9 s. (Twice would leave the app.)
  await p.evaluate(() => {
    const go = History.prototype.go;
    History.prototype.go = function (n) { setTimeout(() => go.call(this, n), 900); };
  });
  await t.tap(p.locator('.rb-tab', { hasText: 'Pieces' }));
  await sleep(700);
  await t.tap('Close');
  await sleep(3000);
  ok(await p.locator('.rb-dock').count(), 'closing a card on a slow phone stays in the app');
  await t.tap(p.locator('.rb-tab', { hasText: 'Pieces' }));
  await sleep(700);
  await t.tap(p.locator('.rb-row', { hasText: 'Intake' }));
  await sleep(700);
  await t.tap('Back');
  await sleep(300);
  await t.tap('Close');
  await sleep(3500);
  ok((await p.locator('.rb-dock').count()) && !(await p.locator('.rb-panel').count()), 'and so do two cards, one right after the other');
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
    // All of the robot, in the room there is.
    await t.still();
    const room = await p.evaluate(() => {
      const r = document.querySelector('.rb-canvas').__robot;
      const s = document.querySelector('.rb-stage').getBoundingClientRect();
      const box = (q) => document.querySelector(q)?.getBoundingClientRect();
      const [c, top] = [box('.rb-panel'), box('.rb-top')];
      const beside = c.width < s.width * 0.7 && c.left > s.left + 100;
      const free = { l: 0, r: beside ? c.left - s.left : s.width, t: top.height ? Math.max(0, top.bottom - s.top) : 0, b: beside ? s.height : c.top - s.top };
      const e = r.extent();
      return { free, e, out: Math.max(free.l - e.l, e.r - free.r, free.t - e.t, e.b - free.b), fill: Math.max((e.r - e.l) / (free.r - free.l), (e.b - e.t) / (free.b - free.t)) };
    });
    ok(room.out < 1 && room.fill > 0.72, `a suggestion shows the whole robot, as big as fits (${JSON.stringify(room)})`);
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
    ok(await p.evaluate(() => { const c = document.querySelector('.rb-panel.move'); const b = c.getBoundingClientRect(); return [...c.querySelectorAll('button')].every((e) => e.getBoundingClientRect().bottom <= b.bottom + 1); }), 'moving parts: every button shows, none cut through');
    await t.tap(p.locator('.rb-btn', { hasText: /deas/ }).last());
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

/* ---------- nothing gets lost, and nothing else breaks ---------- */
const openVersions = async (t) => {
  await t.tap(t.p.locator('.rb-tab').first());
  if (await t.p.getByRole('radio', { name: 'Versions' }).count()) await t.tap(t.p.getByRole('radio', { name: 'Versions' }));
};
const addFile = async (t, nodes, first) => {
  await openVersions(t);
  await t.tap('Add a version');
  await t.p.locator('.rb-file input').setInputFiles({ name: 'odd.glb', mimeType: 'model/gltf-binary', buffer: smallRobot(nodes) });
  await t.p.locator('.rb-file small', { hasText: 'part' }).waitFor();
  const says = await t.p.locator('.rb-file small').innerText();
  await t.tap('Add it');
  await t.p.locator('.rb-upload').waitFor({ state: 'detached' });
  await t.p.waitForFunction((k) => document.querySelector('.rb-canvas')?.__robot.hasPart(k), first);
  await t.tap('Close');
  await t.still();
  return says;
};
const asksToClose = (t) => t.p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
const fromList = async (t, name) => {
  await t.tap('Pieces');
  await t.p.locator('.rb-find input').fill(name);
  await t.tap(t.p.locator('.rb-row'));
};
const write = async (t, words = 'Words that matter', key = 'Drivetrain/Wheel FR') => {
  await t.tapPiece(key);
  await t.tap('Suggest a change');
  await t.p.locator('.rb-say textarea').fill(words);
};
const leave = (t) => t.p.locator('.sidebar button', { hasText: 'Today' }).first().click();
const B = (x = 0, y = 0, z = 0, r = 0.05) => [x - r, y - r, z - r, x + r, y + r, z + r];
const toast = (t) => t.p.locator('.toast').first().innerText().catch(() => '');
const twice = async (t, el) => {
  const b = await el.boundingBox();
  const at = [b.x + b.width / 2, b.y + b.height / 2];
  for (let i = 0; i < 2; i++) {
    await t.touch('touchStart', [at]);
    await sleep(25);
    await t.touch('touchEnd', []);
    await sleep(110);
  }
  await sleep(400);
};

// The keyboard, at every size: what you're typing in is never rebuilt.
for (const [w, h, kb] of [[1180, 820, 400], [1366, 1024, 500], [1133, 744, 380], [820, 1180, 330], [390, 844, 330], [844, 390, 205], [667, 375, 200], [320, 568, 250]])
  for (const ios of w === 1180 || w < 700 || w === 844 ? [true, false] : [true]) {
    const size = (Math.min(w, h) < 500 ? phone : pad)(w, h);
    const name = `12 typing ${w}x${h}${ios ? '' : ' android'}`;
    scene(name, size, async (t) => {
      const { p } = t;
      await t.still();
      await t.loc('.rb-tab', 'Pieces').click();
      await typeIn(t, p.locator('.rb-find input'), 'Pieces search');
      await t.shot(`typing-find-${w}${ios ? '' : 'a'}`);
      await p.locator('.rb-find input').fill('claw base');
      await p.locator('.rb-row', { hasText: 'Claw Base' }).first().click();
      await t.tap('Suggest a change');
      await typeIn(t, p.locator('.rb-form textarea'), 'a suggestion', { send: t.btn('Send it') });
      await t.shot(`typing-suggest-${w}${ios ? '' : 'a'}`);
      await t.tap('Send it');
      t.ok((await pinsOf(t)).some((x) => x.text === TWENTY), 'and it sends');
      await t.tap('Close');
      await t.tap('Move parts around');
      await t.tap('Pick from a list');
      await p.locator('.rb-find input').fill('claw base');
      await p.locator('.rb-row', { hasText: 'Claw Base' }).first().click();
      await p.waitForFunction(() => !window.__kb.up);
      await sleep(1300);
      await t.tap('Up');
      await t.tap(p.getByRole('button', { name: /^Save( this idea)?$/ }));
      await typeIn(t, p.locator('.ask-field input'), 'Name this idea', { send: t.loc('.ask-actions .btn.primary'), scroll: h < 400 });
      await t.tap(t.loc('.ask-actions .btn.primary'));
      t.ok((await t.db()).robot.layouts.some((x) => x.name === TWENTY), 'and it saves');
      await t.tap('Done moving parts');
      await p.waitForFunction(() => !window.__kb.up);
      await sleep(1300);
      await t.loc('.rb-tab', 'What’s new').click();
      await t.tap(p.getByRole('radio', { name: 'Versions' }));
      await t.tap('Add a version');
      await p.locator('.rb-file input').setInputFiles(file());
      await p.locator('.rb-file small', { hasText: 'parts' }).waitFor({ timeout: 20000 });
      await p.locator('.rb-upload .rb-say input').fill('');
      await typeIn(t, p.locator('.rb-upload .rb-say input'), 'a version’s name');
      await typeIn(t, p.locator('.rb-upload textarea'), 'its notes');
      await t.tap(p.locator('.rb-upload .rb-btn.main'));
      await p.locator('.rb-upload').waitFor({ state: 'detached' });
      t.ok((await t.db()).robot.versions.some((v) => v.name === TWENTY && v.notes === TWENTY), 'and it’s added');
    }, { before: keyboard(size, kb, ios) });
  }
// Turned while you're writing: the words, the drawing, the cursor and the keyboard stay.
for (const [a, b] of [[[390, 844], [844, 390]], [[1180, 820], [820, 1180]], [[1024, 700], [700, 1024]]])
  scene(`12 turned ${a[0]}`, (a[0] < 500 ? phone : pad)(...a), async (t) => {
    const { p, ok } = t;
    await t.tapPiece('Claw/Claw Base');
    await t.tap('Suggest a change');
    const ink = await p.locator('.rb-ink').boundingBox();
    await t.drag([[ink.x + 40, ink.y + 60]], [[ink.x + 120, ink.y + 90]]);
    const box = p.locator('.rb-form textarea');
    await box.click();
    await p.keyboard.type('one two');
    for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft');
    await box.evaluate((e) => (window.__box = e));
    const turn = async ([width, height], what, at) => {
      await p.setViewportSize({ width, height });
      await sleep(1400);
      const s = await p.evaluate(() => ({ same: document.activeElement === window.__box && window.__box.isConnected, at: window.__box.selectionStart, value: window.__box.value, undo: !!document.querySelector('.rb-draw-btns'), ink: [...(document.querySelector('.rb-ink')?.getContext('2d').getImageData(0, 0, 900, 690).data || [])].some((x) => x) }));
      ok(s.same && s.at === at, `${what}: the same box, with the cursor where it was (${JSON.stringify(s)})`);
      ok(s.undo && s.ink, `${what}: the drawing too`);
    };
    await turn(b, 'on its side', 4);
    await p.keyboard.type('X');
    await turn(a, 'and back', 5);
    ok((await box.inputValue()) === 'one Xtwo', 'and the letters go where they should');
    await t.tap('Send it');
    await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).robot.pins.some((x) => x.text === 'one Xtwo' && x.photo), DB);
    // Adding a version too.
    await t.loc('.rb-tab', 'What’s new').click();
    await t.tap(p.getByRole('radio', { name: 'Versions' }));
    await t.tap('Add a version');
    await p.locator('.rb-file input').setInputFiles(file());
    const name = p.locator('.rb-upload .rb-say input');
    await name.fill('v3 wide');
    await name.press('ArrowLeft');
    await name.evaluate((e) => (window.__box = e));
    await p.setViewportSize({ width: b[0], height: b[1] });
    await sleep(900);
    ok(await p.evaluate(() => document.activeElement === window.__box && window.__box.selectionStart === 6), 'a version’s name keeps the cursor when it’s turned');
    await t.shot(`turned-upload-${b[0]}`);
    ok((await t.fits('a version, turned')).join() === '', 'and it still fits');
  });

// Text at 1.4 times its size, as it is now and as it changes.
const largeText = (p) =>
  p.evaluate(() => {
    const all = '.rb *, .rb-flow *, .rb-upload *';
    const big = () => {
      const grow = [...document.querySelectorAll(all)].filter((e) => !e.__big && !e.closest('svg') && (e.matches('input, select, textarea') || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())));
      for (const [e, px] of grow.map((x) => [x, parseFloat(getComputedStyle(x).fontSize)])) (e.__big = true), (e.style.fontSize = `${px * 1.4}px`);
    };
    big();
    new MutationObserver(big).observe(document.body, { childList: true, subtree: true });
  });
for (const [w, h] of [[667, 375], [320, 568], [844, 390], [390, 844]])
  scene(`12 large text ${w}`, phone(w, h), async (t) => {
    const { p, ok } = t;
    await largeText(p);
    await sleep(300);
    await t.still();
    ok((await t.fits('home')).join() === '', `nothing covers anything (${await t.fits('home')})`);
    await t.shot(`large-home-${w}`);
    await t.loc('.rb-tab', 'Pieces').click();
    await p.locator('.rb-find input').fill('wheel fr');
    await p.locator('.rb-row', { hasText: 'Wheel FR' }).first().click();
    await t.still();
    await t.tap('Suggest a change');
    await sleep(300);
    // The piece is all in the picture, with some air around it.
    const pic = await p.evaluate(() => {
      const d = document.querySelector('.rb-draw canvas').getContext('2d').getImageData(0, 0, 900, 690).data;
      let n = 0, edge = 0;
      for (let y = 0; y < 690; y += 3) for (let x = 0; x < 900; x += 3) if (d[(y * 900 + x) * 4 + 3] > 200) { n++; if (x < 6 || y < 6 || x > 893 || y > 683) edge++; }
      return { full: n / (230 * 300), edge };
    });
    ok(pic.full > 0.1 && pic.full < 0.7 && !pic.edge, `the picture to draw on shows the whole piece (${JSON.stringify(pic)})`);
    await t.shot(`large-suggest-${w}`);
    await p.locator('.rb-flow').getByRole('button', { name: /^(Back|Cancel)$/ }).click();
    await sleep(800);
    await t.tap(p.locator('.rb-panel .rb-x'));
    await t.tap('Move parts around');
    await sleep(700);
    await t.tap('Pick from a list');
    await p.locator('.rb-find input').fill('battery');
    await p.locator('.rb-row', { hasText: 'Battery' }).first().click();
    await sleep(400);
    const lines = await p.locator('.rb-part b').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
    ok(lines === 1, `“Battery” is on one line (${lines})`);
    await t.shot(`large-move-${w}`);
  });

/* ---------- drawings that didn't send ---------- */
const drawOne = async (t, piece = 'wheel fr') => {
  await fromList(t, piece);
  await t.tap('Suggest a change');
  const b = await t.p.locator('.rb-ink').boundingBox();
  await t.drag([[b.x + 40, b.y + 60]], [[b.x + 200, b.y + 150]]);
  await t.p.locator('.rb-form textarea').fill(`draw ${piece}`);
  await t.tap('Send it');
};
const elsewhere = async (t) => {
  await t.p.locator('.bottom-nav button', { hasText: 'Tasks' }).click();
  await t.p.locator('.rb').waitFor({ state: 'detached' });
};
const backToRobot = async (t) => {
  await t.p.locator('.bottom-nav button', { hasText: 'More' }).click();
  await t.p.getByText('Robot', { exact: true }).first().click();
  await t.p.locator('.rb-dock').waitFor({ timeout: 30000 });
};
// Does the browser ask before it closes the app?
const asksFirst = (p) => p.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
scene('12 a drawing that didn’t send', phone(), async (t) => {
  const { p, ok } = t;
  await t.stub('const u = s.uploadScoutPhoto.bind(s); s.uploadScoutPhoto = async (...a) => { await window.__wait; if (window.__no) throw new Error("no signal"); return u(...a); }');
  await p.evaluate(() => { window.__wait = new Promise((r) => (window.__go = r)); });
  await drawOne(t);
  await p.waitForFunction(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })), null, { timeout: 5000 }).catch(() => {});
  ok(await asksFirst(p), 'while it’s on its way, closing the app asks first');
  await elsewhere(t);
  ok(await asksFirst(p), 'on another page too');
  await p.evaluate(() => { window.__no = true; window.__go(); });
  await p.locator('.toast', { hasText: 'The drawing didn’t send' }).waitFor();
  ok(await asksFirst(p), 'and while it hasn’t sent');
  await backToRobot(t);
  await t.loc('.rb-tab', 'Suggestions').click();
  await p.locator('.rb-unsent', { hasText: 'Drawing not sent' }).waitFor();
  ok(await p.locator('.rb-unsent img').isVisible(), 'after coming back, the list shows it, and says it wasn’t sent');
  if (shots) await p.locator('.toast').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {});
  await t.shot('unsent-list');
  await p.locator('.rb-unsent .rb-sug').click();
  ok(await p.locator('.rb-panel .rb-note', { hasText: 'Drawing not sent' }).isVisible() && (await p.locator('.rb-photo img').isVisible()), 'and so does the suggestion');
  await t.shot('unsent-open');
  await t.tap('Back');
  await p.evaluate(() => { window.__no = false; });
  await t.tap(p.locator('.rb-unsent .rb-inline'));
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).robot.pins.some((x) => x.text === 'draw wheel fr' && x.photo), DB);
  await sleep(200);
  ok(!(await p.locator('.rb-unsent').count()) && !(await asksFirst(p)), 'Try again sends it, and nothing is held anymore');
  // Somebody deletes the suggestion while you're on another page.
  await t.tap('Close');
  await p.evaluate(() => { window.__no = true; });
  await drawOne(t, 'battery');
  await p.locator('.rb-unsent').waitFor();
  const id = (await pinsOf(t)).find((x) => x.text === 'draw battery').id;
  await elsewhere(t);
  await t.stub(`s.deleteRobotPin(${JSON.stringify(id)})`);
  ok(await asksFirst(p), 'kept');
  await backToRobot(t);
  await sleep(600);
  ok(!(await asksFirst(p)), 'the suggestion was deleted: its drawing is let go');
});
scene('12 switch user', phone(), async (t) => {
  const { p, ok } = t;
  const asked = [];
  p.on('dialog', (d) => (asked.push(d.type()), d.accept()));
  await t.stub('s.uploadScoutPhoto = async () => { throw new Error("no signal"); }; s.saveRobotLayout = async () => { throw new Error("no"); }');
  await drawOne(t);
  await p.locator('.rb-unsent').waitFor();
  await p.locator('[aria-label*="Your account"], .phone-top .avatar-btn, .phone-top button:has(.avatar)').first().click();
  await t.tap(p.getByRole('button', { name: 'Switch user' }).first());
  const words = await p.locator('.dialog.ask').innerText();
  ok(/Not sent yet from the Robot page: 1 drawing/.test(words) && /lose it/.test(words), `it says what would be lost (${words.replace(/\n+/g, ' | ')})`);
  await t.shot('switch-unsent');
  await t.tap(p.locator('.ask-actions .btn.danger'));
  await p.waitForURL((u) => !/demo&open/.test(String(u)), { timeout: 15000 });
  await sleep(1000);
  ok(!asked.length, 'signed out, the browser doesn’t ask about it again');
});
scene('12 signed out for real', phone(), async (t) => {
  const { p, ok } = t;
  // (The real app signs out without loading again.)
  await t.stub('s.uploadScoutPhoto = async () => { throw new Error("no signal"); }; s.uploadRobotVersion = (f, m, a, on, signal) => new Promise(() => (window.__signal = signal))');
  await drawOne(t);
  await p.locator('.rb-unsent').waitFor();
  await openVersions(t);
  await t.tap('Add a version');
  await p.locator('.rb-file input').setInputFiles(file({}));
  await p.locator('.rb-file small', { hasText: 'part' }).waitFor();
  await t.tap('Add it');
  const told = await p.evaluate(() => import('/src/leaveGuard.js').then((m) => [m.lostOnLeave?.(), m.guarded()]));
  ok(/1 drawing/.test(told[0]) && /still uploading/.test(told[0]) && told[1], `both are counted (${told[0]})`);
  await p.evaluate(() => (localStorage.setItem('demo-removed', '1'), window.dispatchEvent(new Event('demo-member-check'))));
  await p.locator('.rb').waitFor({ state: 'detached' });
  await sleep(500);
  const after = await p.evaluate(() => import('/src/leaveGuard.js').then((m) => [m.lostOnLeave(), m.guarded()]));
  ok(after[0] === '' && !after[1] && !(await asksFirst(p)) && (await p.evaluate(() => window.__signal.aborted)), 'signed out: nothing is left or held, and the upload stops');
});

/* ---------- uploading ---------- */
const startUpload = async (t) => {
  const { p } = t;
  await t.stub('s.uploadRobotVersion = (f, m, a, on, signal) => new Promise((yes, no) => { window.__signal = signal; window.__part = on; window.__done = yes; signal.addEventListener("abort", () => no(new Error("stopped"))); })');
  await openVersions(t);
  await t.tap('Add a version');
  await p.locator('.rb-file input').setInputFiles(file({}));
  await p.locator('.rb-file small', { hasText: 'part' }).waitFor();
  await t.tap('Add it');
  await p.waitForFunction(() => window.__part);
};
const closeUp = (t) => t.p.locator('.sheet button[aria-label=Close], .rb-upload [aria-label=Close]').last();
scene('12 leaving while it uploads', desk(), async (t) => {
  const { p, ok } = t;
  await startUpload(t);
  // (The pop-up covers the menu: gone to by a link, or a notification.)
  await p.evaluate(() => document.querySelector('.sidebar button:not(.on)[class]') && [...document.querySelectorAll('.sidebar button')].find((b) => /Tasks/.test(b.textContent)).click());
  await p.locator('.rb').waitFor({ state: 'detached' });
  ok(await asksFirst(p), 'on another page, closing the app still asks');
  await p.evaluate(() => window.__done());
  await sleep(300);
  ok(!(await asksFirst(p)), 'until it’s done');
});
scene('12 stopping near the end', phone(), async (t) => {
  const { p, ok } = t;
  await startUpload(t);
  await p.evaluate(() => window.__part(0.7));
  await t.tap(closeUp(t));
  await p.getByText('Stop uploading?').waitFor();
  await p.evaluate(() => window.__part(1));
  await sleep(400);
  ok(!(await p.getByText('Stop uploading?').count()) && (await p.locator('.rb-upload').count()), 'all of it is up: the question goes away by itself');
  await t.tap(closeUp(t));
  ok(!(await p.getByText('Stop uploading?').count()) && !(await p.evaluate(() => window.__signal.aborted)), 'closing doesn’t offer to stop it, and doesn’t');
  await p.evaluate(() => window.__done());
  await sleep(300);
  ok(!(await asksFirst(p)), 'and it finishes');
  await sleep(700);
  await t.tap('Close');
  await sleep(700);
  await startUpload(t);
  await t.tap(closeUp(t));
  await p.getByText('Stop uploading?').waitFor();
  await p.evaluate(() => window.__done());
  await sleep(400);
  ok(!(await p.getByText('Stop uploading?').count()) && !(await p.locator('.rb-upload').count()), 'done while it asks: both go away');
});

/* ---------- back, and moving parts ---------- */
scene('12 back from a big drawing', phone(), async (t) => {
  const { p, ok } = t;
  await drawOne(t);
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).robot.pins.some((x) => x.photo), DB);
  await t.tap(p.locator('.rb-sug', { hasText: 'draw wheel fr' }).first());
  await t.tap(p.locator('.rb-photo'));
  const big = () => p.locator('.photo-viewer').count();
  await sleep(300);
  ok(await big(), 'the drawing opens big');
  await t.back();
  await sleep(400);
  ok(!(await big()) && (await p.locator('.rb-words').isVisible()), 'back closes it, and the suggestion stays');
  await t.back();
  await sleep(300);
  ok(await p.locator('.rb-panel h2', { hasText: 'Suggestions' }).isVisible(), 'then the suggestion');
});
const pickPart = async (t, name) => {
  await t.tap('Pick from a list');
  await t.p.locator('.rb-find input').fill(name);
  await t.p.locator('.rb-row').first().click();
  await sleep(300);
};
scene('12 back while naming', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  await pickPart(t, 'claw base');
  await t.tap('Up');
  await t.back();
  await t.tap('Save it');
  await p.getByText('Name this idea').waitFor();
  await sleep(700);
  await t.back();
  await sleep(400);
  ok(await p.getByText('Name this idea').isVisible(), 'the name is still being asked');
  ok((await p.locator('.dialog.ask').count()) === 1, 'and only that');
  await p.locator('.ask-field input').fill('claw up');
  await t.tap(t.loc('.ask-actions .btn.primary'));
  await sleep(900);
  ok((await t.db()).robot.layouts.some((l) => l.name === 'claw up') && !(await p.locator('.dialog.ask').count()), 'it saves, with no second question');
});
scene('12 nothing moved', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  const n = (await t.db()).robot.layouts.length;
  await t.tap(p.getByRole('button', { name: /^Saved ideas/ }));
  await t.tap(p.locator('.rb-idea .rb-ver').first());
  await sleep(700);
  await t.tap('Put all back');
  ok((await t.btn('Save this idea').getAttribute('aria-disabled')) === 'true', 'nothing moved: nothing to save');
  ok(!(await asksFirst(p)), 'and nothing to lose');
  await t.tap('Done moving parts');
  await sleep(300);
  ok(!(await p.locator('.dialog.ask').count()) && !(await p.locator('.rb-panel').count()) && (await t.db()).robot.layouts.length === n, 'closing doesn’t ask');
});
scene('12 back with a handle in hand', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  await pickPart(t, 'claw base');
  await t.still();
  const at = await t.robot('r.handleAt()');
  const b = await p.locator('.rb-canvas').boundingBox();
  const [x, y] = [b.x + at.x, b.y + at.y];
  await t.touch('touchStart', [[x, y]]);
  for (let i = 1; i <= 6; i++) {
    await t.touch('touchMove', [[x, y - i * 8]]);
    await sleep(20);
  }
  await p.goBack();
  await sleep(500);
  ok(await p.getByText('Save what you moved?').isVisible(), 'the drag counts, so it asks');
  await t.touch('touchEnd', []);
  await t.tap('Keep moving');
  await t.still();
  ok(await p.locator('.rb-panel.move').isVisible() && !(await t.btn('Undo').getAttribute('aria-disabled')), 'and the move is still there');
});

/* ---------- the update screen ---------- */
const newUpdate = (p, more = {}) => p.evaluate((m) => window.dispatchEvent(new CustomEvent('update-found', { detail: { version: 'zzz', code: 'zzz', release: '9.9', changelog: [], ...m } })), more);
scene('12 update while something isn’t saved', phone(), async (t) => {
  const { p, ok } = t;
  const gate = () => p.locator('.update-gate').count();
  await p.clock.install();
  await t.tap('Move parts around');
  await pickPart(t, 'claw base');
  await t.tap('Up');
  await newUpdate(p);
  await sleep(1500);
  ok(!(await gate()), 'it waits while parts are moved');
  await p.clock.fastForward(170000);
  await sleep(300);
  ok(!(await gate()), 'almost 3 minutes later too');
  await newUpdate(p);
  await p.clock.fastForward(11000);
  await p.locator('.update-gate').waitFor({ timeout: 5000 }).catch(() => {});
  ok(await gate(), 'after 3 minutes it shows');
});
scene('12 update once it’s saved', phone(), async (t) => {
  const { p, ok } = t;
  const gate = () => p.locator('.update-gate').count();
  await t.tap('Move parts around');
  await pickPart(t, 'claw base');
  await t.tap('Up');
  await newUpdate(p);
  await sleep(700);
  ok(!(await gate()), 'it waits');
  await t.tap('Done moving parts');
  await t.tap(p.getByRole('button', { name: 'Don’t save' }));
  await p.locator('.update-gate').waitFor({ timeout: 3000 }).catch(() => {});
  ok(await gate(), 'and shows once you’ve left it');
});
scene('12 update with nothing to lose', phone(), async (t) => {
  const { p, ok } = t;
  await newUpdate(p);
  await sleep(120);
  ok(await p.locator('.update-gate').count(), 'it shows right away, as always');
});
scene('12 update asked for', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  await pickPart(t, 'claw base');
  await t.tap('Up');
  await newUpdate(p, { asked: true });
  await sleep(300);
  ok(await p.locator('.update-gate').count(), 'Check for updates shows it right away');
});

scene('11 half written', desk(), async (t) => {
  const { p, ok } = t;
  await write(t);
  ok(await asksToClose(t), 'closing or reloading the app asks');
  await leave(t);
  await p.getByText('Throw this suggestion away?').waitFor();
  await t.tap('Keep writing');
  ok((await p.locator('.rb-say textarea').inputValue()) === 'Words that matter', 'another page asks, and staying keeps the words');
  await p.locator('.rb-say textarea').fill('');
  await t.tap('Link a task or a part');
  await p.locator('.rb-links select').first().selectOption({ index: 1 });
  await leave(t);
  await t.tap('Keep writing');
  ok(await p.locator('.rb-form').isVisible(), 'a link alone counts too');
  await leave(t);
  await t.tap('Throw it away');
  await sleep(400);
  ok(!(await p.locator('.rb').count()) && !(await asksToClose(t)), 'Throw it away leaves, and nothing asks after');
  // Switching who's signed in.
  await p.locator('.sidebar button', { hasText: 'Robot' }).first().click();
  await p.locator('.rb-dock').waitFor();
  await write(t, 'Still here');
  await p.evaluate(() => import('/src/leaveGuard.js').then((m) => (window.__held = m.heldBack('', () => (window.__left = true)))));
  await p.getByText('Throw this suggestion away?').waitFor();
  ok(await p.evaluate(() => window.__held && !window.__left), 'switching user asks too');
  await t.tap('Keep writing');
});
scene('11 back twice', phone(), async (t) => {
  const { p, ok } = t;
  await write(t);
  await p.waitForFunction(() => Number(history.state?.scout) > 0);
  await sleep(200);
  await p.evaluate(() => (history.back(), setTimeout(() => history.back(), 90)));
  await p.getByText('Throw this suggestion away?').waitFor();
  await sleep(400);
  await t.tap('Keep writing');
  await sleep(500);
  ok(!(await p.locator('.ask').count()) && (await p.locator('.rb-say textarea').inputValue()) === 'Words that matter', 'Back twice asks once');
  await t.back();
  await t.tap('Throw it away');
  await sleep(600);
  ok(!(await p.locator('.ask').count()) && !(await p.locator('.rb-form').count()) && (await p.locator('.rb').count()), 'and it’s gone');
});
scene('11 one piece', desk(1180, 820), async (t) => {
  const { p, ok } = t;
  const says = await addFile(t, [{ name: 'Everything', box: [0, 0, 0, 0.3, 0.1, 0.2] }], 'Everything');
  ok(/1 part$/.test(says), `a file that is one single part is taken (${says})`);
  await p.locator('.rb-pull input').fill('100');
  await t.still();
  ok(await p.locator('.rb-canvas').count(), 'Pull apart is fine with it');
  await p.locator('.rb-pull input').fill('0');
  await t.tapPiece('Everything');
  ok(await p.locator('.rb-panel h2', { hasText: 'Everything' }).isVisible(), 'it can be tapped');
  const a = await t.robot("r.place('Everything')");
  await t.tap('Move it');
  await t.tap('Up');
  ok(near((await t.robot("r.place('Everything')"))[1] - a[1], 0.0127, 1e-5), 'and moved');
  await t.tap('Undo');
  await t.tap('Done moving parts');
  await t.tap(p.locator('.rb-tab').first());
  await t.tap(p.getByRole('radio', { name: 'What’s new' }));
  await p.locator('.rb-rows.changes').waitFor();
  ok(/Everything\s+New/.test(await p.locator('.rb-rows.changes').innerText()), 'and compared');
  await t.tap('Close');
  await addFile(t, [{ name: 'Painted Plate', boxes: [B(), B(0.1)] }], 'Painted Plate');
  await t.tapPiece('Painted Plate');
  ok(await p.locator('.rb-panel h2', { hasText: /^Painted Plate$/ }).isVisible(), 'a part of two colors goes by its own name');
});
scene('11 slashes', desk(1180, 820), async (t) => {
  const { p, ok } = t;
  await addFile(t, [{ name: 'R', children: [1, 2, 4] }, { name: 'Plate 1/4 in', box: B(0, 0, 0, 0.1) }, { name: 'Plate 1', box: B(), translation: [0.3, 0, 0], children: [3] }, { name: '4 in', box: B(), translation: [0, 0.2, 0] }, { name: 'constructor', box: B(), translation: [-0.3, 0, 0] }], 'Plate 1');
  await t.tap('Move parts around');
  for (const k of ['Plate 1/4 in##2', 'Plate 1/4 in', 'constructor']) {
    await t.tapPiece(k);
    const a = await t.robot('r.place(x)', k);
    await t.tap('Up');
    ok(near((await t.robot('r.place(x)', k))[1] - a[1], 0.0127, 1e-5), `${k} is its own piece`);
  }
});
scene('11 breaks', desk(), async (t) => {
  const { p, ok } = t;
  await write(t, 'Written before it broke');
  const draw = (bad) => p.evaluate((b) => {
    const g = WebGL2RenderingContext.prototype;
    g.__d ||= g.drawElements;
    g.drawElements = b ? () => { throw new Error('made up'); } : g.__d;
    document.querySelector('.rb-canvas')?.__robot.turn(0.1, 0);
  }, bad);
  await draw(true);
  await p.getByText('This file couldn’t be opened').waitFor();
  t.errors.length = 0;
  ok(await p.locator('.sidebar button', { hasText: 'Today' }).first().isVisible(), 'the page says so, and the app goes on');
  ok(await p.getByText('kept under Suggestions').isVisible(), 'and what you were writing is kept');
  await p.screenshot(shots ? { path: `${shots}/broke-desk.png` } : {});
  await draw(false).catch(() => {});
  await t.tap('Pick another version');
  await t.tap(p.locator('.rb-ver', { hasText: 'v1' }));
  await p.locator('.rb-dock').waitFor();
  await t.still();
  ok((await t.robot("r.hasPart('Claw')")) === false, 'another version really opens');
  await t.tap(p.locator('.rb-tab', { hasText: 'Suggestions' }));
  await t.tap(p.locator('.rb-sug', { hasText: 'Written before it broke' }));
  ok((await p.locator('.rb-say textarea').inputValue()) === 'Written before it broke', 'and the suggestion, as it was');
});
for (const which of ['suggestions', 'ideas', 'writing'])
  scene(`11 last version gone, ${which}`, phone(), async (t) => {
    const { p, ok } = t;
    if (which === 'suggestions') await t.tap(p.locator('.rb-tab', { hasText: 'Suggestions' }));
    else if (which === 'ideas') {
      await t.tap('Move parts around');
      await t.tap(p.locator('.rb-btn', { hasText: 'Saved ideas' }));
    } else await write(t);
    await t.stub("(async () => { for (const id of ['sample-1', 'sample-2']) await s.deleteRobotVersion({ id }); await s.putBackRobotPin({ id: 'left', versionId: 'sample-1', key: 'A', text: 'left over', by: 'Maya Torres', at: 1 }); })()");
    await sleep(700);
    if (which !== 'suggestions') await t.tap('OK');
    if (which === 'writing') ok((await p.locator('.rb-say textarea').inputValue()) === 'Words that matter' && (await t.btn('Send it').isDisabled()), 'the words stay, to copy');
    else ok(await p.getByText('No robot yet').isVisible(), 'the page is still there');
  });
scene('11 ways', desk(), async (t) => {
  const { p, ok } = t;
  const K = 'Electronics/Battery';
  await t.tap('Move parts around');
  await t.tap('Pick from a list');
  await p.locator('.rb-find input').fill('battery');
  await t.tap(p.locator('.rb-row'));
  const at = async () => [...(await t.spot(K)), await t.robot('r.place(x)', K)];
  for (const [view, spin] of [['Reset', 0], ['Front', 0], ['Side', 0], ['Top', 0], ['Reset', Math.PI], ['Reset', 1.9]]) {
    await t.tap(view);
    if (spin) await t.robot('r.turn(x, 0)', spin);
    await t.still();
    const name = `${view}${spin ? ` turned ${spin.toFixed(1)}` : ''}`;
    const went = {};
    for (const w of ['Left', 'Right', 'Up', 'Down', 'Forward', 'Back']) {
      const a = await at();
      await t.tap(w);
      await sleep(60);
      const b = await at();
      went[w] = [b[0] - a[0], b[1] - a[1], b[3].map((v, i) => v - a[3][i])];
      await t.tap('Undo');
      await sleep(40);
    }
    ok(went.Left[0] < -0.5 && went.Right[0] > 0.5, `${name}: Left goes left and Right goes right (${went.Left[0].toFixed(1)}, ${went.Right[0].toFixed(1)})`);
    if (view === 'Top') ok(went.Forward[1] < -0.5 && went.Back[1] > 0.5, `${name}: Forward goes up the screen`);
    else ok(went.Up[1] < -0.5 && went.Down[1] > 0.5, `${name}: Up goes up`);
    ok(Object.values(went).every(([, , m]) => m.filter((v) => Math.abs(v) > 1e-6).length === 1 && near(Math.hypot(...m), 0.0127, 1e-6)), `${name}: half an inch, one way`);
  }
  await t.tap('Reset');
  await t.tap(p.getByRole('radio', { name: 'Turn' }));
  await t.tap('Turn left');
  ok(await t.btn('Undo').isEnabled(), 'turning works too');
});
scene('11 finger taken away', phone(), async (t) => {
  const { p, ok } = t;
  const K = 'Electronics/Battery';
  await t.tap('Move parts around');
  await t.tapPiece(K);
  await t.still();
  const home = await t.robot('r.place(x)', K);
  const box = await p.locator('.rb-canvas').boundingBox();
  const h = await t.robot('r.handleAt()');
  const grab = async (dx = 0) => {
    const from = [box.x + h.x + dx, box.y + h.y];
    await t.touch('touchStart', [from]);
    for (let i = 1; i <= 6; i++) {
      await t.touch('touchMove', [[from[0], from[1] - i * 8]]);
      await sleep(20);
    }
  };
  await grab();
  await t.touch('touchCancel', []);
  await t.still();
  const at = await t.robot('r.place(x)', K);
  ok(at[1] - home[1] > 0.01 && (await t.btn('Undo').isEnabled()) && (await t.btn('Save this idea').isEnabled()), 'it stays where it got to, with Undo and Save');
  await t.drag([[60, box.y + 60]], [[150, box.y + 60]]);
  await t.still();
  ok((await t.robot('r.place(x)', K)).every((v, i) => near(v, at[i], 1e-6)), 'the next touch turns the robot, and nothing jumps');
  await t.tap('Done moving parts');
  await t.tap('Don’t save');
  await t.still();
  ok((await t.robot('r.place(x)', K)).every((v, i) => near(v, home[i], 1e-5)), 'and the page shows it where it belongs');
});
for (const [name, size] of [['390', phone()], ['320', phone(320, 568)], ['desk', desk()]])
  scene(`11 handles ${name}`, size, async (t) => {
    const { p, ok } = t;
    const K = 'Electronics/Battery';
    await t.tap('Move parts around');
    await t.tapPiece(K);
    await t.tap('Put it back').catch(() => {});
    await t.still();
    const box = await p.locator('.rb-canvas').boundingBox();
    for (const dx of [-21, 21]) {
      const a = await t.robot('r.place(x)', K);
      const h = await t.robot('r.handleAt()');
      const from = [box.x + h.x + dx, box.y + h.y];
      if (size.hasTouch) await t.drag([from], [[from[0], from[1] - 30]], 8, 20);
      else {
        await p.mouse.move(...from);
        await p.mouse.down();
        await p.mouse.move(from[0], from[1] - 30, { steps: 8 });
        await p.mouse.up();
      }
      await t.still();
      const b = await t.robot('r.place(x)', K);
      ok(b[1] - a[1] > 0.005 && near(a[0], b[0], 1e-5), `${dx} px to the side still gets hold of the arrow`);
      await t.tap('Undo');
    }
  }, { wait: '.rb-dock' });
scene('11 memory', desk(1180, 820), async (t) => {
  const { p, ok } = t;
  const body = bigRobot({ parts: 1200, triangles: 60000 });
  await p.route('https://files.example.com/**', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'model/gltf-binary' }, body }));
  await t.change('d.robot.versions = [{ id: "web2", name: "Web", url: "https://files.example.com/robot.glb", parts: 1200, by: "Maya Torres", at: Date.now() }]');
  await t.open();
  const mem = async () => {
    for (let i = 0; i < 3; i++) (await t.cdp.send('HeapProfiler.collectGarbage'), await sleep(120));
    const u = await t.cdp.send('Runtime.getHeapUsage');
    return (u.usedSize + (u.backingStorageSize || 0)) / 1e6;
  };
  const trip = async () => {
    await leave(t);
    await sleep(250);
    await p.locator('.sidebar button', { hasText: 'Robot' }).first().click();
    await p.locator('.rb-dock').waitFor();
    await t.still();
  };
  const held = await p.evaluateHandle(() => ({ canvas: document.querySelector('.rb-canvas') }));
  for (let i = 0; i < 3; i++) await trip();
  ok(await held.evaluate((h) => !h.canvas.__robot), 'the old picture holds on to nothing');
  await held.dispose();
  await leave(t);
  const a = await mem();
  await p.locator('.sidebar button', { hasText: 'Robot' }).first().click();
  for (let i = 0; i < 9; i++) await trip();
  await leave(t);
  await sleep(300);
  const b = await mem();
  ok(b - a < 8, `ten more visits, and it levels off (${a.toFixed(1)} to ${b.toFixed(1)} MB)`);
});
for (const [name, size] of [['844', phone(844, 390)], ['667', phone(667, 375)], ['932', phone(932, 430)]])
  scene(`11 on its side ${name}`, size, async (t) => {
    const { p, ok } = t;
    await fromList(t, 'wheel fr');
    await t.tap('Suggest a change');
    const [ink, box, foot] = await Promise.all(['.rb-ink', '.rb-say textarea', '.sq-foot .rb-btn'].map((s) => p.locator(s).boundingBox()));
    ok(box.y >= 0 && box.y + 60 <= foot.y && box.x >= ink.x + ink.width, `the words are right there, beside the picture (${JSON.stringify(box)})`);
    ok(ink.y + ink.height <= foot.y + 2, 'and all of the picture shows');
    await t.shot(`suggest-side-${name}`);
  });
for (const [name, size] of [['390', phone()], ['ipad', pad()], ['side', phone(844, 390)]])
  scene(`11 show all ${name}`, size, async (t) => {
    const { p, ok } = t;
    await t.tapPiece('Intake/Intake Roller');
    await t.tap('Hide it');
    const free = async (what) => {
      await sleep(250);
      for (const f of await t.fits(what)) ok(false, f);
      const on = await p.evaluate(() => { const b = document.querySelector('.rb-showall').getBoundingClientRect(); return [0.1, 0.5, 0.9].every((x) => document.elementFromPoint(b.left + b.width * x, b.top + b.height / 2)?.closest('.rb-showall')); });
      ok(on, `${what}: nothing covers Show all pieces`);
    };
    await free('home');
    await t.tap('Move parts around');
    await free('moving');
    await t.tapPiece('Electronics/Battery');
    await free('moving a part');
    await t.shot(`show-all-${name}`);
  });
for (const [name, size] of [['390', phone()], ['320', phone(320, 568)], ['ipad', pad()], ['side', phone(844, 390)]])
  scene(`11 bigger text ${name}`, size, async (t) => {
    const { p, ok } = t;
    await p.evaluate(() => { for (const e of document.querySelectorAll('.rb-tab')) for (const x of [e, ...e.querySelectorAll('small, i')]) x.style.fontSize = `${parseFloat(getComputedStyle(x).fontSize) * 1.4}px`; });
    await sleep(300);
    const out = await p.evaluate(() => [...document.querySelectorAll('.rb-tab')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < 0 || b.right > innerWidth || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent));
    ok(!out.length, `with much bigger text every button is on the screen (${out})`);
    await t.shot(`bigger-text-${name}`);
  });
scene('11 turned down', phone(), async (t) => {
  const { p, ok } = t;
  const no = "throw Object.assign(new Error('no'), { code: 'permission-denied' })";
  // A version that can't be deleted keeps its drawings.
  await t.change("Object.assign(d.robot.pins[0], { versionId: 'sample-2', photo: { path: 'scout/x', url: 'data:,', thumbUrl: 'data:,' } })");
  await t.open();
  await t.stub(`for (const k of ['deleteRobotVersion', 'createRobotPin', 'saveRobotLayout']) { s['_' + k] = s[k]; s[k] = async () => { ${no} }; }`);
  await openVersions(t);
  await t.tap(p.locator('[aria-label^="Delete v2"]'));
  await t.tap('Delete');
  await sleep(400);
  ok(!(await p.evaluate(() => (globalThis.__scoutPhotosDeleted || []).length)) && (await t.db()).robot.versions.length === 2, 'a version that couldn’t be deleted keeps its drawings');
  await t.tap('Close');
  // A suggestion.
  await write(t, 'Please keep me');
  await t.tap('Send it');
  await sleep(300);
  ok(/didn’t send/.test(await toast(t)), 'a suggestion that’s turned down says so');
  ok(await p.locator('.rb-sug', { hasText: 'Please keep me' }).getByText('Not sent').isVisible(), 'and waits in the list');
  ok(await asksToClose(t), 'closing the app asks while it waits');
  await t.shot('not-sent');
  await t.tap(p.locator('.rb-sug', { hasText: 'Please keep me' }));
  ok((await p.locator('.rb-say textarea').inputValue()) === 'Please keep me', 'with its words');
  await t.stub('s.createRobotPin = s._createRobotPin');
  await t.tap('Send it');
  await sleep(300);
  ok((await pinsOf(t)).filter((x) => x.text === 'Please keep me').length === 1 && !(await p.getByText('Not sent').count()) && !(await asksToClose(t)), 'the second time it goes');
  await t.tap('Close');
  // An idea, while you're still at it.
  await t.tap('Move parts around');
  await t.tapPiece('Electronics/Battery');
  await t.tap('Up');
  const at = await t.robot("r.place('Electronics/Battery')");
  await t.tap('Save this idea');
  await p.locator('.ask input').fill('Higher');
  await t.tap('Save');
  await sleep(400);
  ok(/didn’t save/.test(await toast(t)) && (await t.btn('Save this idea').isEnabled()) && !(await p.getByText('Idea: Higher').count()), 'an idea that’s turned down isn’t called saved');
  ok((await t.robot("r.place('Electronics/Battery')")).every((v, i) => near(v, at[i], 1e-9)), 'and what you moved is still moved');
  // And on the way out.
  await t.tap('Done moving parts');
  await t.tap('Save it');
  ok((await p.locator('.ask input').inputValue()) === 'Higher', 'the name is still there');
  await t.tap('Save');
  await sleep(400);
  await t.stub('s.saveRobotLayout = s._saveRobotLayout');
  await p.locator('.toast').waitFor({ state: 'detached', timeout: 20000 });
  await t.tap('Move parts around');
  await t.tap(p.locator('.rb-btn', { hasText: 'Saved ideas' }));
  await t.tap(p.locator('.rb-ver', { hasText: 'Higher' }));
  await t.still();
  ok(near((await t.robot("r.place('Electronics/Battery')"))[1], at[1], 1e-6) && (await t.btn('Save this idea').isEnabled()), 'left, and it waits in Saved ideas');
  await t.tap('Save this idea');
  await t.tap('Save');
  await sleep(300);
  ok((await t.db()).robot.layouts.some((l) => l.name === 'Higher'), 'and saves');
});
scene('11 hidden on the way out', desk(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  await t.tapPiece('Electronics/Battery');
  await t.tap('Up');
  await t.tap(p.locator('.rb-part'));
  await p.locator('.rb-find input').fill('claw base');
  await t.tap('Hide Claw Base');
  await t.tap('Close');
  await leave(t);
  await t.tap('Save it');
  await p.locator('.ask input').fill('No claw');
  await t.tap('Save');
  await sleep(400);
  ok((await t.db()).robot.layouts.at(-1).hidden.join() === 'Claw/Claw Base' && !(await p.locator('.rb').count()), 'saving on the way out saves what’s hidden now');
});
scene('11 double taps', phone(), async (t) => {
  const { p, ok } = t;
  await write(t);
  const n = (await pinsOf(t)).length;
  await twice(t, t.btn('Send it'));
  ok((await pinsOf(t)).length === n + 1 && (await p.locator('.rb-panel h2', { hasText: 'Suggestions' }).isVisible()), 'Send it twice sends once, and stays on the page');
  await t.tap(p.locator('.rb-sug', { hasText: 'Words that matter' }));
  await twice(t, t.btn('Delete'));
  ok((await pinsOf(t)).length === n && (await p.locator('.rb').count()), 'Delete twice deletes one');
  await t.tap('Close');
  await t.tap('Move parts around');
  await t.tapPiece('Electronics/Battery');
  await t.tap('Up');
  await twice(t, t.btn('Save this idea'));
  ok(await p.locator('.ask input').isVisible(), 'Save this idea twice asks for the name');
  await p.locator('.ask input').fill('Twice');
  await twice(t, t.btn('Save'));
  ok((await t.db()).robot.layouts.filter((l) => l.name === 'Twice').length === 1 && (await p.locator('.rb-panel.move').isVisible()), 'Save twice saves once, and stays');
  await t.tap('Done moving parts');
  await openVersions(t);
  await t.tap('Add a version');
  await p.locator('.rb-file input').setInputFiles(file({}));
  await p.locator('.rb-file small', { hasText: 'part' }).waitFor();
  await twice(t, t.btn('Add it'));
  await p.locator('.rb-upload').waitFor({ state: 'detached' });
  ok((await t.db()).robot.versions.length === 3 && (await p.locator('.rb').count()), 'Add it twice adds one, and stays');
  await twice(t, p.locator('[aria-label^="Delete made-up"]'));
  ok(await p.locator('.ask').isVisible(), 'the bin twice asks');
  await twice(t, t.btn('Delete'));
  await sleep(300);
  ok((await t.db()).robot.versions.length === 2 && !(await p.locator('.ask').count()) && (await p.locator('.rb').count()), 'Delete twice deletes one version');
});
scene('11 deleted while its drawing goes up', phone(), async (t) => {
  const { p, ok } = t;
  await t.stub('const u = s.uploadScoutPhoto.bind(s); s.uploadScoutPhoto = async (...a) => { await new Promise((r) => setTimeout(r, 1500)); await window.__held; const x = await u(...a); window.__up = (window.__up || 0) + 1; return x; }');
  const gone = () => p.evaluate(() => (globalThis.__scoutPhotosDeleted || []).length);
  const one = async () => {
    await fromList(t, 'wheel fr');
    await t.tap('Suggest a change');
    const b = await p.locator('.rb-ink').boundingBox();
    await t.drag([[b.x + 40, b.y + 60]], [[b.x + 200, b.y + 150]]);
    await t.tap('Send it');
    await t.tap(p.locator('.rb-sug', { hasText: 'See the drawing' }).first());
  };
  await one();
  ok((await pinsOf(t)).at(-1).text === 'See the drawing', 'a drawing with no words has some for the old page');
  await t.tap('Delete');
  await sleep(2500);
  ok(/Suggestion deleted/.test(await toast(t)), 'Undo is still there when the drawing is up');
  await t.tap(p.locator('.toast button', { hasText: 'Undo' }));
  await sleep(300);
  ok((await pinsOf(t)).some((x) => x.text === 'See the drawing' && x.photo) && !(await gone()), 'and brings it back, drawing and all');
  await t.tap(p.locator('.rb-sug', { hasText: 'See the drawing' }).first());
  await t.tap('Delete');
  await p.locator('.toast').waitFor({ state: 'detached', timeout: 15000 });
  await sleep(200);
  ok((await gone()) === 1, 'not undone, its file goes too');
  await t.tap('Close');
  await one();
  await t.tap('Delete');
  await sleep(600);
  await t.tap(p.locator('.toast button', { hasText: 'Undo' }));
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).robot.pins.some((x) => x.text === 'See the drawing' && x.photo), DB, { timeout: 15000 }).catch(() => {});
  ok((await pinsOf(t)).some((x) => x.text === 'See the drawing' && x.photo) && (await gone()) === 1, 'undone before the drawing was up, it still gets it');
  // Somebody else deletes it.
  await t.tap('Close');
  const before = await gone();
  const ups = await p.evaluate(() => window.__up);
  // (The upload waits until the suggestion is gone, however slow this computer is.)
  await p.evaluate(() => { window.__held = new Promise((r) => (window.__letUp = r)); });
  await one();
  const id = (await pinsOf(t)).at(-1).id;
  await t.stub(`s.deleteRobotPin(${JSON.stringify(id)})`);
  await p.evaluate(() => window.__letUp());
  await p.waitForFunction((n) => window.__up > n, ups, { timeout: 20000 });
  await sleep(1000);
  ok((await gone()) === before + 1 && !/didn’t send/.test(await toast(t)), 'somebody else deleted it: no file left, and nothing to try again');
});
scene('11 a piece that isn’t there', phone(), async (t) => {
  const { p, ok } = t;
  await t.change("d.robot.pins.push({ id: 'noPiece', versionId: 'sample-2', key: 'Arm/Old Hook <1>', point: [0, 0, 0], text: 'Bend this hook', resolved: false, taskId: '', partId: '', by: 'Maya Torres', byUid: 'x', at: Date.now() })");
  await t.open();
  await t.tap(p.locator('.rb-tab', { hasText: 'Suggestions' }));
  await t.tap(p.locator('.rb-sug', { hasText: 'Bend this hook' }));
  ok(await p.getByText('This piece isn’t in this version.').isVisible(), 'it says so');
  ok(!/, on\s*$/.test(await p.locator('.rb-by').innerText()), 'and nothing is left hanging');
});
scene('11 version deleted by somebody', desk(), async (t) => {
  const { p, ok } = t;
  await t.still();
  const home = await t.robot("r.place('Electronics/Battery')");
  await t.tap('Move parts around');
  await t.tapPiece('Electronics/Battery');
  for (let i = 0; i < 4; i++) await t.tap('Up');
  await t.stub("s.deleteRobotVersion({ id: 'sample-2' })");
  await p.getByText('was deleted', { exact: false }).waitFor();
  ok(/what you moved is gone too/.test(await p.locator('.ask').innerText()), 'it says what happened');
  await t.shot('version-gone');
  await t.tap('OK');
  await t.still();
  ok(!(await p.locator('.rb-panel').count()) && near((await t.robot("r.place('Electronics/Battery')"))[1], home[1], 0.05) && near((await t.robot("r.place('Electronics/Battery')"))[1], 0.09652, 0.02), 'and the other version is as it was');
  await write(t, 'For the next one', 'Drivetrain/Wheel FR');
  await t.stub("s.putBackRobotPin({ id: 'z', versionId: 'sample-1', key: 'A', text: 'z', at: 1 })");
  ok((await p.locator('.rb-say textarea').inputValue()) === 'For the next one', 'writing goes on while others change things');
});
scene('11 mirrored', desk(1180, 820), async (t) => {
  const { ok } = t;
  const L = [0, 0, 0, 0.2, 0.06, 0.1];
  const nodes = ['x', 'y', 'z'].map((a, i) => ({ name: `Mirror ${a}`, box: L, translation: [0, i * 0.3, 0], scale: [0, 1, 2].map((k) => (k === i ? -1 : 1)) }));
  await addFile(t, [{ name: 'R', children: [1, 2, 3] }, ...nodes], 'Mirror x');
  await t.tap('Move parts around');
  for (const a of 'xyz') {
    await t.tapPiece(`Mirror ${a}`);
    const from = await t.robot('r.boxOf(x)', `Mirror ${a}`);
    await t.tap('Up');
    const to = await t.robot('r.boxOf(x)', `Mirror ${a}`);
    ok(to.every((v, i) => near(v - from[i], i % 3 === 1 ? 0.0127 : 0, 1e-5)), `a part mirrored in ${a} moves, and isn’t flipped (${to.map((v, i) => (v - from[i]).toFixed(3))})`);
  }
});
scene('11 stop an upload', phone(), async (t) => {
  const { p, ok } = t;
  await t.stub('s.uploadRobotVersion = (f, m, a, on, signal) => new Promise(() => (window.__signal = signal))');
  await openVersions(t);
  await t.tap('Add a version');
  await p.locator('.rb-file input').setInputFiles(file({}));
  await p.locator('.rb-file small', { hasText: 'part' }).waitFor();
  await t.tap('Add it');
  const x = p.locator('.sheet button[aria-label=Close], .rb-upload [aria-label=Close]').first();
  await t.tap(x);
  await p.getByText('Stop uploading?').waitFor();
  await t.shot('stop-upload');
  await t.tap('Keep going');
  ok(await p.locator('.rb-upload').count(), 'Keep going keeps going');
  await sleep(500);
  await t.tap(x);
  await t.tap('Stop it');
  await sleep(300);
  ok(!(await p.locator('.rb-upload').count()) && (await p.evaluate(() => window.__signal.aborted)) && !(await p.locator('.toast').count()), 'Stop it stops it, and the page is free');
});
scene('11 undo by keyboard', desk(), async (t) => {
  const { p, ok } = t;
  await t.tapPiece('Electronics/Battery');
  await t.tap('Move it');
  await t.tap('Up');
  await t.tap('Up');
  await t.btn('Undo').focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Enter');
  await sleep(200);
  const on = () => p.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 30) || document.activeElement?.tagName);
  ok((await t.btn('Undo').isDisabled()) && (await on()) === 'Undo', `Undo until it turns off, and the keyboard is still there (${await on()})`);
  await t.tap('Done moving parts');
  await t.tapPiece('Intake/Intake Roller');
  await t.tap('Hide it');
  await t.btn('Show all pieces').focus();
  await p.keyboard.press('Enter');
  await sleep(250);
  ok(await p.evaluate(() => !!document.activeElement.closest('.rb')), 'a button that goes away hands it on');
});
scene('11 help', desk(), async (t) => {
  const { p, ok } = t;
  await p.locator('.me-chip').first().click();
  await p.locator('.me-list button', { hasText: /^Help$/ }).first().click();
  await p.locator('.help4').waitFor();
  await p.locator('.help4 input').first().fill('robot');
  await sleep(300);
  const all = await p.evaluate(() => document.querySelector('.help4').textContent);
  ok(/Move parts around/.test(all), 'Help has this page');
  ok(!/Pins: tap the robot|Sandbox: move or rotate|Compare: two versions/.test(all), 'with 4.0, Help has none of the old page’s lines');
});
scene('11 signing out', phone(), async (t) => {
  const { p, ok } = t;
  await p.evaluate(async () => (await caches.open('robot-files')).put('https://robot.invalid/x', new Response('a robot')));
  ok(await p.evaluate(() => caches.has('robot-files')), 'a robot is kept on this device');
  await p.evaluate(() => import('/src/data/demoStore.js').then((m) => void m.demoStore.leave()));
  await sleep(1500);
  ok(!(await p.evaluate(() => caches.has('robot-files'))), 'signing out clears it');
});
scene('11 remembers the version', phone(), async (t) => {
  const { p, ok } = t;
  await openVersions(t);
  await t.tap(p.locator('.rb-ver', { hasText: 'v1' }));
  await p.getByText('Older version').waitFor();
  await p.waitForFunction(() => localStorage.getItem('robot-version') === 'sample-1');
  await t.open();
  ok(await p.getByText('Older version').isVisible(), 'the version you had open opens again');
  await addFile(t, [{ name: 'Brand new', box: B() }], 'Brand new');
  ok(await p.evaluate(() => localStorage.getItem('robot-version') !== 'sample-1'), 'adding one goes to it');
});
scene('11 save question', phone(), async (t) => {
  const { p, ok } = t;
  await t.tap('Move parts around');
  await t.tapPiece('Electronics/Battery');
  await t.tap('Up');
  await t.tap('Done moving parts');
  const b = await p.locator('.ask-actions .btn').evaluateAll((l) => l.map((e) => [e.textContent, e.getBoundingClientRect().top, e.className]).sort((x, y) => x[1] - y[1]));
  ok(b.map((x) => x[0]).join() === 'Save it,Keep moving,Don’t save' && /primary/.test(b[0][2]) && !/danger/.test(b[2][2]), `Save it first, Don’t save last and quiet (${b.map((x) => x[0])})`);
  await t.shot('save-question');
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
