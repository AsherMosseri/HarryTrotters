// The 4.0 What's new tour in a real browser, in demo mode: the welcome sheet
// after updating, every step on phone and iPad, light and dark, a screenshot
// of each, no stuck step, no page errors, no sideways scroll, Escape and Skip
// putting back the screen you were on, and replays from the version log (the
// four stops) and Help (all of it). Needs a browser (not part of the test-*.mjs suite).
// Every step, on every device: the element is fully on screen, under no bar
// (header, tab rows, sticky pop-up titles, bottom nav) and not under the
// card; the spotlight matches it within 2 px; it wasn't moving when the step
// showed; and the finish card comes up and closes.
//
//   npx vite build && npx vite preview --port 5820 --strictPort &
//   node scripts/tour-browser.mjs --port 5820 --out /some/folder [--only phone-light]
//     [--browser webkit]   iPhone 14/15 and iPad on WebKit (PLAYWRIGHT_BROWSERS_PATH
//                          pointing at a folder with Playwright's webkit in it)
//     [--video /folder]    also records the whole tour on a phone, once
//     [--stress]           like a real team's phone: hundreds of shifts, shift
//                          changes and chat messages (put into the demo's saved
//                          data here, never into the demo itself), a cold cache,
//                          and on Chromium the CPU slowed (--cpu, 4× by default)
//                          and the network at Fast 3G. Every step must be resting
//                          within 3 s of the tap.
import { createRequire } from 'module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, webkit, devices } = require('playwright');

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const BASE = `http://localhost:${opt('port', 5820)}`;
const OUT = opt('out', '/tmp/tour-shots');
const ONLY = opt('only', '');
const ENGINE = opt('browser', 'chromium');
const VIDEO = opt('video', '');
const STRESS = argv.includes('--stress');
const CPU = Number(opt('cpu', 4));
const MAX_STEP_MS = 3000;
const LATE_AT = 'Today’s goals';
mkdirSync(OUT, { recursive: true });

const IPAD = { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true };
const RUNS = (
  ENGINE === 'webkit'
    ? [
        { name: 'wk-iphone14-light', device: devices['iPhone 14'], scheme: 'light', phone: true, welcome: true },
        { name: 'wk-iphone15-dark', device: devices['iPhone 15'], scheme: 'dark', phone: true },
        { name: 'wk-ipad-light', device: IPAD, scheme: 'light', welcome: true },
        { name: 'wk-ipad-dark', device: IPAD, scheme: 'dark' },
      ]
    : [
        { name: 'phone-light', device: devices['iPhone 13'], scheme: 'light', phone: true, welcome: true },
        { name: 'phone-dark', device: devices['iPhone 13'], scheme: 'dark', phone: true },
        { name: 'ipad-light', device: IPAD, scheme: 'light', welcome: true },
        { name: 'ipad-dark', device: IPAD, scheme: 'dark' },
        { name: 'phone-reduced', device: devices['iPhone 13'], scheme: 'light', phone: true, reducedMotion: 'reduce' },
      ]
)
  .filter((r) => !STRESS || ['phone-dark', 'ipad-light', 'wk-iphone15-dark', 'wk-ipad-light'].includes(r.name))
  .filter((r) => !ONLY || ONLY.split(',').includes(r.name));

// A real team's worth of data in the demo's saved state (run in the page).
function stressData(now) {
  const KEY = 'ftc32313-demo-v14';
  const s = JSON.parse(localStorage.getItem(KEY));
  const names = ['Leonard Brandt', 'Owen Parker', 'Asher Mosseri', 'Daniel Reyes', 'Grace Molina', 'Nicholas Fischer', 'Emma Novak', 'Arjun Mehta', 'Lucas Hart', 'Priya Mehta'];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const id = () => Math.floor(rnd() * 1e12).toString(36);
  const H = 3600000;
  const D = 24 * H;
  const subs = ['Mechanical', 'Programming', 'Electrical', 'CAD', 'Assembly', ''];
  const shifts = [];
  for (let d = 1; d <= 120; d++)
    for (let i = 0, n = 3 + Math.floor(rnd() * 4); i < n; i++) {
      const start = Math.round(now - d * D + (12 + rnd() * 5) * H);
      const end = Math.round(start + (0.5 + rnd() * 3.5) * H);
      const person = pick(names);
      shifts.push({ id: id(), person, start, end, note: rnd() < 0.3 ? 'Worked on the intake and tested it' : '', subteam: pick(subs), taskIds: [], createdBy: person, ...(rnd() < 0.3 ? { auto: true, plannedEnd: end } : {}) });
    }
  s.shifts = [...(s.shifts || []), ...shifts];
  s.shiftEdits = shifts.slice(0, 200).map((sh, i) => ({ id: id(), shiftId: sh.id, person: sh.person, kind: pick(['shorten', 'edit', 'extend']), by: pick(names), at: now - i * 3 * H, before: { start: sh.start, end: sh.end + 2400000 }, after: { start: sh.start, end: sh.end } }));
  const lines = ['Anyone at the lab?', 'gg', 'that was close', 'who wants a rematch', 'I just fed my pet', 'lol', 'The intake works now!', 'Can someone bring the battery charger tomorrow', 'nice', 'I got 1200 on tetris', 'see you at lunch', 'ok'];
  for (const ch of ['arcade', 'general']) {
    const list = Array.from({ length: 600 }, (_, i) => ({ id: id(), text: pick(lines), by: pick(names), byUid: 'demo', at: now - (600 - i) * 7 * 60000, mentions: [], taskIds: [], replyTo: null, reactions: rnd() < 0.15 ? { '🔥': { [pick(names)]: pick(names) } } : {}, photo: null }));
    s.chat = { ...s.chat, [ch]: [...list, ...((s.chat || {})[ch] || [])].sort((a, b) => a.at - b.at) };
  }
  s.purchases = [...(s.purchases || []), ...Array.from({ length: 300 }, (_, i) => ({ id: id(), item: 'pet:snack', kind: 'pet', name: 'Snack', price: 4, person: pick(names), at: now - i * 2 * H, status: 'done' }))];
  s.coins = [...(s.coins || []), ...Array.from({ length: 1500 }, (_, i) => ({ id: id(), type: 'grant', to: pick(names), amount: 1 + Math.floor(rnd() * 20), note: 'Shift', by: 'Asher Mosseri', at: now - i * H }))];
  const today = new Date(now - new Date(now).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (!(s.checkins || []).some((c) => c.date === today))
    s.checkins = [...(s.checkins || []), { id: `stress-${today}`, date: today, question: 'Who’s going to the lab today?', slots: ['lunch', 'after'], answers: Object.fromEntries(names.map((n) => [n, { lunch: rnd() < 0.5, after: rnd() < 0.6, at: now - 3 * H }])), by: 'Asher Mosseri', at: now - 5 * H }];
  localStorage.setItem(KEY, JSON.stringify(s));
}
// Loads the demo (with the stress data and the slow phone, when asked).
async function openDemo(page, context, path) {
  await page.goto(`${BASE}${path}`);
  await page.locator('.app').waitFor({ timeout: 60000 });
  if (!STRESS) return;
  await sleep(1500);
  await page.evaluate(stressData, Date.now());
  if (ENGINE === 'chromium') {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.clearBrowserCache');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024 * 0.9) / 8, uploadThroughput: (750 * 1024 * 0.9) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  }
  await page.reload();
  await page.locator('.app').waitFor({ timeout: 120000 });
  await sleep(3000);
}

let failures = 0;
let passes = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function closePopups(page) {
  for (let i = 0; i < 40; i++) {
    const ll = page.locator('.ll-backdrop');
    if (!(await ll.count())) {
      await sleep(500);
      if (!(await ll.count())) return;
    }
    // 4.0's catch-up list: one tap per missed log ("Same as Thu"), then Done.
    const same = ll.locator('.ql-catch-actions button', { hasText: /^Same as / }).first();
    const btn = (await same.count()) ? same : ll.locator('button', { hasText: /^(Done|Close|Done, back to the app)$/ }).last();
    if (await btn.count()) await btn.click({ timeout: 2000 }).catch(() => {});
    await sleep(600);
  }
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.body.scrollWidth > window.innerWidth + 1);
const currentView = (page) => page.evaluate(() => sessionStorage.getItem('view') || 'today');

async function openHelp(page, phone) {
  await page.locator(phone ? '.me-btn' : '.me-chip').first().click();
  await page.locator('.me-list button', { hasText: /^Help$/ }).first().click();
  await page.locator('.dialog.help').waitFor({ timeout: 5000 });
}
async function goTo(page, phone, label) {
  if (phone) {
    const tab = page.locator('.phone-tabs button, nav button', { hasText: new RegExp(`^${label}$`) }).first();
    if (await tab.count()) return tab.click();
    await page.locator('button', { hasText: /^More$/ }).first().click();
    await page.locator('button', { hasText: new RegExp(`^${label}$`) }).last().click();
  } else await page.locator('.sidebar button, aside button', { hasText: new RegExp(`^${label}$`) }).first().click();
}

// Where everything is at a step: the element, the spotlight, the card, and
// the bars around it, measured in the page.
const stepFacts = (page) =>
  page.evaluate(() => {
    const tour = document.querySelector('.tour');
    const el = document.querySelector('[data-tour-on]');
    const card = document.querySelector('.tour-card')?.getBoundingClientRect();
    if (!tour || !el || !card) return null;
    const box = (r) => ({ top: r.top, left: r.left, bottom: r.bottom, right: r.right, width: r.width, height: r.height });
    const r = box(el.getBoundingClientRect());
    const vv = window.visualViewport || { offsetTop: 0, offsetLeft: 0, width: innerWidth, height: innerHeight };
    const screen = { top: vv.offsetTop, left: vv.offsetLeft, bottom: vv.offsetTop + vv.height, right: vv.offsetLeft + vv.width };
    // The bars: the app's fixed and sticky bits and its header, tab rows,
    // banner and bottom nav (not the ones the element is in).
    const named = [...document.querySelectorAll('.topbar, .demo-banner, .bottom-nav, .phone-tabs, .status-bar-band, .panel-head, .sheet-top')];
    const fixed = [...document.body.getElementsByTagName('*')].filter((e) => {
      if (e.closest('.tour')) return false;
      const s = getComputedStyle(e);
      return (s.position === 'fixed' || s.position === 'sticky') && e.getBoundingClientRect().height < vv.height * 0.5;
    });
    const bars = [...new Set([...named, ...fixed])]
      .filter((b) => !b.contains(el) && !el.contains(b) && getComputedStyle(b).visibility !== 'hidden')
      .map((b) => ({ name: (b.className?.toString() || b.tagName).split(' ')[0], r: box(b.getBoundingClientRect()), z: b }))
      .filter((b) => b.r.width > 0 && b.r.height > 0);
    // A bar only counts where it's drawn over the element's area (a pop-up's own
    // title counts, the page header under the pop-up's backdrop doesn't).
    const over = (b) => {
      const x = Math.max(b.r.left, r.left) + 1;
      const x2 = Math.min(b.r.right, r.right) - 1;
      const y = Math.max(b.r.top, r.top) + 1;
      const y2 = Math.min(b.r.bottom, r.bottom) - 1;
      if (x2 <= x || y2 <= y) return false;
      const hit = document.elementsFromPoint((x + x2) / 2, (y + y2) / 2).find((e) => !e.closest('.tour'));
      return !!hit && (hit === b.z || b.z.contains(hit));
    };
    const covering = bars.filter(over).map((b) => ({ name: b.name, top: b.r.top }));
    // What's on top across the element, at its edges and middle.
    // (a little in from the corners, which are rounded)
    const ix = Math.min(16, r.width / 4);
    const iy = Math.min(6, r.height / 4);
    const xs = [r.left + ix, r.left + r.width / 2, r.right - ix];
    const ys = [r.top + iy, r.top + r.height / 2, r.bottom - iy];
    // Something you can't tap (the snow scene: pointer-events none) is never
    // what a point hits; what it's drawn on is.
    const through = getComputedStyle(el).pointerEvents === 'none';
    let hidden = 0;
    const hiddenBy = [];
    for (const x of xs)
      for (const y of ys) {
        if (y > card.top - 1 && y < card.bottom + 1 && x > card.left - 1 && x < card.right + 1) continue; // counted below
        const hit = document.elementsFromPoint(x, y).find((e) => !e.closest('.tour'));
        if (!hit || !(hit === el || el.contains(hit) || (through && hit === el.parentElement))) {
          hidden++;
          hiddenBy.push(`${Math.round(x)},${Math.round(y)}:${hit ? `${hit.tagName}.${String(hit.className).split(' ')[0]}` : 'nothing'}`);
        }
      }
    const hole = (tour.dataset.hole || '').split(',').map(Number);
    return {
      r,
      card: box(card),
      screen,
      covering,
      hidden,
      hiddenBy,
      pad: Number(tour.dataset.pad || 0),
      anc: tour.dataset.hole
        ? ''
        : (() => {
            const out = [];
            for (let q = el; q && q !== document.body; q = q.parentElement) {
              const st = getComputedStyle(q);
              const qr = q.getBoundingClientRect();
              out.push(`${q.tagName}.${String(q.className).split(' ')[0]} ${st.overflowX}/${st.overflowY} ${st.position} ${Math.round(qr.top)}-${Math.round(qr.bottom)} ch${q.clientHeight}`);
            }
            return out.join(' < ');
          })(),
      hole: hole.length === 4 ? { top: hole[0], left: hole[1], width: hole[2], height: hole[3] } : null,
      // Below the lowest top bar, above the highest bottom bar.
      topBars: Math.max(screen.top, ...bars.filter((b) => b.r.bottom <= r.top + 1 && b.r.top < screen.top + vv.height / 2).map((b) => b.r.bottom)),
      scrollers: (() => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return box(p.getBoundingClientRect());
        }
        return null;
      })(),
    };
  });

// Records, the moment each step shows, whether its element was still moving.
const watchMoves = (context) =>
  context.addInitScript(() => {
    window.__tourMoves = [];
    const look = () => {
      const tour = document.querySelector('.tour');
      const id = tour?.dataset.step;
      if (!id || look.last === id) {
        if (!id) look.last = '';
        return;
      }
      look.last = id;
      const el = document.querySelector('[data-tour-on]');
      if (!el) return window.__tourMoves.push({ id, missing: true });
      const a = el.getBoundingClientRect();
      let n = 0;
      const after = () => {
        if (++n < 3) return requestAnimationFrame(after);
        const b = el.getBoundingClientRect();
        window.__tourMoves.push({ id, moved: Math.max(Math.abs(a.top - b.top), Math.abs(a.left - b.left), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) });
      };
      requestAnimationFrame(after);
    };
    new MutationObserver(look).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-step'], childList: true });
    // Every frame while the tour is up: is the card on screen with no words
    // to read (blank, or its words faded below 30%)? Is the spotlight a
    // thin sliver?
    window.__tourFrames = { seen: 0, blank: [], sliver: [] };
    const frame = () => {
      const c = document.querySelector('.tour-card');
      if (c) {
        const f = window.__tourFrames;
        f.seen++;
        const tour = c.closest('.tour');
        const cardOp = Number(getComputedStyle(c).opacity) * Number(getComputedStyle(tour).opacity);
        if (cardOp > 0.05) {
          const body = c.querySelector('.tour-body');
          const text = body ? body.innerText.trim() : '';
          const bodyOp = body ? Number(getComputedStyle(body).opacity) : 0;
          if (!text || bodyOp < 0.3) f.blank.push(`${tour.dataset.step || c.className.split(' ').slice(1, 4).join('.')} text "${text.slice(0, 16)}" at ${bodyOp.toFixed(2)}`);
        }
        const ring = document.querySelector('.tour-ring');
        if (ring && (ring.getAttribute('d') || '').length > 10 && Number(ring.style.opacity || 1) > 0.1) {
          const b = ring.getBBox();
          if (b.width < 16 || b.height < 16) f.sliver.push(`${Math.round(b.width)}x${Math.round(b.height)}`);
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

// Walks the tour from the card on screen to its end, a screenshot per step,
// checking each one.
async function walk(page, run, tag, { stopAt = 0, tryAt = '' } = {}) {
  const seen = [];
  const waits = [];
  const timings = [];
  let clicked = Date.now();
  for (let i = 0; i < 60; i++) {
    if (!(await page.locator('.tour').count())) break;
    const ready = page.locator('.tour[data-step] .tour-card:not(.moving) .tour-title');
    const finish = page.locator('.tour-card.tour-finish .tour-finish-title');
    try {
      await ready.or(finish).first().waitFor({ timeout: STRESS ? 30000 : 12000 });
    } catch {
      if (!(await page.locator('.tour').count())) break;
      check(false, `${run.name} ${tag}: step ${i + 1} got stuck`);
      await page.screenshot({ path: `${OUT}/${run.name}-${tag}-stuck-${i + 1}.png` });
      return seen;
    }
    waits.push(Date.now() - clicked);
    if (await finish.count()) {
      await sleep(700);
      await page.screenshot({ path: `${OUT}/${run.name}-${tag}-zz-finish.png` });
      const title = await finish.innerText();
      check(/^That’s \d/.test(title), `${run.name} ${tag}: the finish card says "${title}"`);
      const box = await page.locator('.tour-card').boundingBox();
      const vp = page.viewportSize();
      check(box && Math.abs(box.y + box.height / 2 - vp.height / 2) < 4, `${run.name} ${tag}: the finish card is in the middle`);
      await page.locator('.tour-finish-done').click();
      await page.locator('.tour').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
      break;
    }
    await sleep(400);
    const title = await ready.innerText();
    if (seen.at(-1) === title) {
      await sleep(300);
      continue;
    }
    seen.push(title);
    // Its own clock: from the tap to the spotlight resting (Tour.jsx keeps
    // each step's times in window.__tourLog).
    const log = await page.evaluate(() => (window.__tourLog || []).at(-1) || null);
    const took = log?.marks.at(-1)?.[1];
    if (log) {
      timings.push(`${log.id} ${took}`);
      check(took <= MAX_STEP_MS, `${run.name} ${tag}: "${title}" was resting ${took} ms after the tap (at most ${MAX_STEP_MS})${took > MAX_STEP_MS ? `: ${log.marks.map(([w, t, n]) => `${w} ${t}${n ? ` ${n}` : ''}`).join(', ')}` : ''}`);
    }
    const file = `${OUT}/${run.name}-${tag}-${String(seen.length).padStart(2, '0')}-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    await page.screenshot({ path: file });
    check(!(await sideways(page)), `${run.name} ${tag}: no sideways scroll at "${title}"`);
    const f = await stepFacts(page);
    if (!f) check(false, `${run.name} ${tag}: "${title}" has its element marked`);
    else {
      const { r, card, screen } = f;
      check(card.left >= screen.left - 1 && card.top >= screen.top - 1 && card.right <= screen.right + 1 && card.bottom <= screen.bottom + 1, `${run.name} ${tag}: the card is on screen at "${title}"`);
      const cardOver = r.top < card.bottom - 1 && card.top < r.bottom - 1 && r.left < card.right - 1 && card.left < r.right - 1;
      // A target taller than the room between the bars and the card shows
      // its top; everything else is fully in view.
      const room = (card.top > r.top ? card.top : screen.bottom) - f.topBars;
      const tall = r.height + 2 * f.pad > room - 4;
      check(r.left >= screen.left && r.right <= screen.right + 0.5 && r.top >= f.topBars - 0.5, `${run.name} ${tag}: "${title}" starts below every top bar (top ${Math.round(r.top)}, bars end ${Math.round(f.topBars)})`);
      // (a target taller than the room only needs the bars above the card clear)
      const cover = f.covering.filter((b) => !tall || b.top < Math.min(card.top, screen.bottom) - 1);
      check(!cover.length, `${run.name} ${tag}: "${title}" has no bar over it${cover.length ? `: ${cover.map((b) => b.name).join(', ')}` : ''}`);
      if (tall) console.log(`  (${run.name} "${title}" is taller than the room: ${Math.round(r.height)} px in ${Math.round(room)})`);
      else {
        check(!cardOver, `${run.name} ${tag}: the card doesn't cover "${title}"`);
        check(r.bottom <= screen.bottom + 0.5 && f.hidden === 0, `${run.name} ${tag}: "${title}" is fully on screen${f.hidden ? ` (${f.hidden} spots hidden: ${f.hiddenBy.join(' ')}; element ${[r.top, r.left, r.width, r.height].map(Math.round)})` : ''}`);
      }
      // The spotlight: around the element with its padding (cut short only
      // where something it scrolls in ends), within 2 px.
      const h = f.hole;
      const pad = f.pad + 2;
      const fitsAround =
        !!h &&
        h.top <= r.top + 2 && h.top >= r.top - pad &&
        h.left <= r.left + 2 && h.left >= r.left - pad &&
        h.left + h.width >= r.right - 2 && h.left + h.width <= r.right + pad &&
        (tall ? h.height > 40 : h.top + h.height >= r.bottom - 2 && h.top + h.height <= r.bottom + pad);
      check(fitsAround, `${run.name} ${tag}: the spotlight matches "${title}"${h ? ` (${[h.top, h.left, h.width, h.height].map(Math.round)} vs element ${[r.top, r.left, r.width, r.height].map(Math.round)})` : ` (none: ${f.anc})`}`);
    }
    // Late data on Today's goals: a block shows up above it, then goes away.
    // The spotlight follows, and the goals card is put back in full view.
    if (title === LATE_AT) {
      for (const add of [true, false]) {
        await page.evaluate((on) => {
          if (on) {
            const d = document.createElement('div');
            d.id = 'late-block';
            d.style.cssText = 'height:320px;flex:none;background:repeating-linear-gradient(45deg,#8884 0 10px,transparent 10px 20px)';
            document.querySelector('[data-tour-on]').parentElement.prepend(d);
          } else document.getElementById('late-block')?.remove();
        }, add);
        await sleep(2000);
        const g = await stepFacts(page);
        // The card is under it, or (a short target that stayed on screen) it
        // moved out of the way above it.
        const clear = g && (g.r.bottom <= Math.min(g.card.top, g.screen.bottom) + 0.5 || (g.card.bottom <= g.r.top + 0.5 && g.r.bottom <= g.screen.bottom + 0.5));
        const ok = g && g.hidden === 0 && !g.covering.length && g.r.top >= g.topBars - 0.5 && clear && g.hole && Math.abs(g.hole.top - (g.r.top - g.pad)) <= 2 + g.pad;
        check(ok, `${run.name} ${tag}: after late data ${add ? 'pushed it down' : 'went away'}, "${title}" is back in full view with the spotlight on it${g ? ` (element ${Math.round(g.r.top)}-${Math.round(g.r.bottom)}, card at ${Math.round(g.card.top)}, spotlight top ${Math.round(g.hole?.top)})` : ''}`);
        if (add) await page.screenshot({ path: `${OUT}/${run.name}-${tag}-late-data.png` });
      }
    }
    if (stopAt && seen.length === stopAt) return seen;
    if (tryAt && title === tryAt) {
      await page.locator('.tour-tryit').click();
      clicked = Date.now();
      await sleep(900);
      continue;
    }
    const nb = await page.locator('.tour-next').boundingBox();
    if (seen.length === 1) check(nb && nb.height >= 44, `${run.name} ${tag}: the card's buttons are 44 px tall`);
    await page.locator('.tour-next').click();
    clicked = Date.now();
  }
  console.log(`  ${run.name} ${tag}: ms from tap to the next step showing (seen from outside): ${waits.join(' ')}`);
  console.log(`  ${run.name} ${tag}: ms from tap to resting (the tour's own clock): ${timings.join(' · ')}`);
  // The card was never on screen without words, and the spotlight never a sliver.
  const frames = await page.evaluate(() => {
    const f = window.__tourFrames;
    const out = { seen: f.seen, blank: f.blank.splice(0), sliver: f.sliver.splice(0) };
    f.seen = 0;
    return out;
  });
  check(frames.seen > 50 && !frames.blank.length, `${run.name} ${tag}: the card always has words on it (${frames.seen} frames looked at${frames.blank.length ? `; ${frames.blank.length} without: ${[...new Set(frames.blank)].slice(0, 4).join(' | ')}` : ''})`);
  check(!frames.sliver.length, `${run.name} ${tag}: the spotlight is never a thin sliver${frames.sliver.length ? ` (${frames.sliver.length} frames: ${frames.sliver.slice(0, 5).join(' ')})` : ''}`);
  // Nothing was shown while it was still moving.
  const moves = await page.evaluate(() => window.__tourMoves.splice(0));
  const moving = moves.filter((m) => m.missing || m.moved > 1);
  check(moves.length > 0 && !moving.length, `${run.name} ${tag}: no step showed while its element moved (${moves.length} looked at${moving.length ? `; moving: ${moving.map((m) => `${m.id} ${m.moved?.toFixed?.(1)}`).join(', ')}` : ''})`);
  return seen;
}

const browser = await (ENGINE === 'webkit' ? webkit : chromium).launch();
for (const run of RUNS) {
  const context = await browser.newContext({ ...run.device, colorScheme: run.scheme, reducedMotion: run.reducedMotion || 'no-preference' });
  await watchMoves(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // The first run starts as if just updated from 3.12 (the welcome sheet);
  // the rest as up to date.
  const welcome = !!run.welcome;
  await context.addInitScript((seen) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('welcome-seen-v1', 'true');
    localStorage.setItem('seen-version', JSON.stringify(seen));
    localStorage.setItem('seen-log-3.0', 'true');
    localStorage.setItem('versions-renumbered', '1');
    localStorage.setItem('v246-merged', '1');
    localStorage.setItem('theme', JSON.stringify('system'));
    // The rest of the first open is done: only the tour is left.
    localStorage.setItem('first-open-v4:asher-mosseri', JSON.stringify({ hello: 1, look: 1, notify: 1, locate: 1, ...(seen === '4.0.0' ? { tour: 1 } : {}) }));
    localStorage.setItem('look-picker', JSON.stringify({ first: true, season: '2026' }));
  }, welcome ? '3.12.0' : '4.0.0');
  await openDemo(page, context, '/?demo');
  await sleep(2500);
  await closePopups(page);
  // The coin season card (demo's season) comes before the sheet.
  for (let i = 0; i < 3; i++) {
    const s = page.locator('.dialog button', { hasText: /^(Got it|Let’s go|Close|OK)$/ });
    if (!(await page.locator('.tour-welcome').count()) && (await s.count()) && !(await page.locator('.dialog.help').count())) {
      await s.first().click().catch(() => {});
      await sleep(500);
      await closePopups(page);
    }
  }

  if (welcome) {
    const sheet = page.locator('.tour-welcome');
    await sheet.waitFor({ timeout: 8000 }).catch(() => {});
    check(await sheet.count(), `${run.name}: the welcome sheet shows after updating`);
    await sleep(700);
    await page.screenshot({ path: `${OUT}/${run.name}-00-welcome.png` });
    const sheet0 = await sheet.boundingBox();
    const vp0 = page.viewportSize();
    check(sheet0 && sheet0.height < vp0.height * 0.82, `${run.name}: the welcome sheet is sized to what's in it (${Math.round(sheet0?.height)} of ${vp0.height})`);
    check((await page.locator('.tw-tile').count()) >= 4, `${run.name}: the welcome sheet shows the new things as tiles`);
    check(((await page.locator('.tour-start').boundingBox())?.height || 0) >= 48, `${run.name}: Start tour is big`);
    check(!(await page.locator('.whats-new').count()), `${run.name}: no text card under it`);
    await page.locator('.tour-start').click();
    const steps = await walk(page, run, 'tour');
    console.log(`${run.name} steps:`, steps.join(' · '));
    check(steps.length === 4, `${run.name}: the start is four stops (${steps.length})`);
    check(!(await page.locator('.tour').count()), `${run.name}: the tour closes after Done`);
    check((await currentView(page)) === 'today', `${run.name}: back on Today after the tour`);
    await sleep(600);
    check(!(await page.locator('.tour-welcome').count()), `${run.name}: the sheet doesn't come back (seen)`);
    check(!(await page.locator('.games-picker').count()), `${run.name}: the picker is closed after the tour`);
  } else {
    // Help, from another page: Escape partway puts Shifts and Help back.
    await goTo(page, run.phone, 'Shifts');
    await sleep(800);
    await closePopups(page);
    await openHelp(page, run.phone);
    const row = page.locator('.help-tour > summary');
    const every = page.locator('.help-chapters button', { hasText: /^All of it$/ });
    check(await row.count(), `${run.name}: Help has the tour`);
    await row.click();
    check((await page.locator('.help-chapters button').count()) === 6, `${run.name}: in five chapters, or all of it`);
    await sleep(1500);
    await page.screenshot({ path: `${OUT}/${run.name}-help.png` });
    await every.click();
    const steps = await walk(page, run, 'tour', { stopAt: 4 });
    check(steps.length === 4, `${run.name}: four steps in before Escape`);
    await page.keyboard.press('Escape');
    await sleep(800);
    check(!(await page.locator('.tour').count()), `${run.name}: Escape closes the tour`);
    check((await currentView(page)) === 'shifts', `${run.name}: Escape puts back Shifts`);
    check(await page.locator('.dialog.help').count(), `${run.name}: and Help, where it started`);
    check(!(await page.locator('.games-picker').count()), `${run.name}: the picker is closed`);
    await sleep(1500);
    await page.screenshot({ path: `${OUT}/${run.name}-after-escape.png` });
    // From the version log: the tour button first, Skip on step 2 puts the log back.
    await page.locator('.dialog.help .help-foot-row', { hasText: /^Version log/ }).click();
    await page.locator('.version-log').waitFor({ timeout: 5000 });
    const btn = page.locator('.version-log .version-top .btn.primary');
    check(await btn.count(), `${run.name}: the log shows 4.0's tour button`);
    check((await page.locator('.version-log .version-big li').count()) === 5, `${run.name}: and its five biggest changes`);
    await sleep(1500);
    await page.screenshot({ path: `${OUT}/${run.name}-log.png` });
    await btn.first().click();
    await walk(page, run, 'replay', { stopAt: 2 });
    await page.locator('.tour-skip').click();
    await sleep(800);
    check(!(await page.locator('.tour').count()), `${run.name}: Skip closes the tour`);
    check((await currentView(page)) === 'shifts', `${run.name}: Skip puts back Shifts`);
    check(await page.locator('.version-log').count(), `${run.name}: and the log`);
    // The whole tour from Help, to the end.
    await page.keyboard.press('Escape');
    await sleep(500);
    if (!(await page.locator('.dialog.help').count())) await openHelp(page, run.phone);
    await row.click();
    await every.click();
    const all = await walk(page, run, 'full', { tryAt: 'Candy shop' });
    console.log(`${run.name} steps:`, all.join(' · '));
    check(all.length >= 20, `${run.name}: walked ${all.length} steps`);
    check((await currentView(page)) === 'shifts', `${run.name}: back on Shifts after Done`);
  }
  check(!(await sideways(page)), `${run.name}: no sideways scroll at the end`);
  check(errors.length === 0, `${run.name}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await context.close();
}
// A teammate without 4.0 (demo=member): no welcome sheet and no tour in Help.
if (!STRESS) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('welcome-seen-v1', 'true');
    localStorage.setItem('seen-version', JSON.stringify('3.11.0'));
    localStorage.setItem('seen-log-3.0', 'true');
    localStorage.setItem('versions-renumbered', '1');
    localStorage.setItem('v246-merged', '1');
  });
  await page.goto(`${BASE}/?demo=member`);
  await page.locator('.app').waitFor({ timeout: 30000 });
  await sleep(2500);
  await closePopups(page);
  check(!(await page.locator('.tour-welcome').count()), 'member without 4.0: no welcome sheet');
  const card = await page.locator('.whats-new').count();
  check(card > 0, 'member without 4.0: the text card for 3.12 as before');
  await page.screenshot({ path: `${OUT}/member-whatsnew.png` });
  await page.keyboard.press('Escape');
  await sleep(400);
  await closePopups(page);
  await openHelp(page, true);
  check(!(await page.locator('.help-tour').count()), 'member without 4.0: no tour in Help');
  check(errors.length === 0, `member: no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await context.close();
}
// A video of the start tour on a phone, from the welcome sheet to the end.
if (VIDEO) {
  mkdirSync(VIDEO, { recursive: true });
  const device = ENGINE === 'webkit' ? devices['iPhone 15'] : devices['iPhone 13'];
  const context = await browser.newContext({ ...device, recordVideo: { dir: VIDEO, size: device.viewport } });
  await watchMoves(context);
  const page = await context.newPage();
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('welcome-seen-v1', 'true');
    localStorage.setItem('seen-version', JSON.stringify('3.12.0'));
    localStorage.setItem('seen-log-3.0', 'true');
    localStorage.setItem('versions-renumbered', '1');
    localStorage.setItem('v246-merged', '1');
    // The rest of the first open is done: only the tour is left.
    localStorage.setItem('first-open-v4:asher-mosseri', JSON.stringify({ hello: 1, look: 1, notify: 1, locate: 1 }));
    localStorage.setItem('look-picker', JSON.stringify({ first: true, season: '2026' }));
  });
  await openDemo(page, context, '/?demo');
  await sleep(2500);
  await closePopups(page);
  await page.locator('.tour-welcome').waitFor({ timeout: 8000 }).catch(() => {});
  await sleep(1200);
  await page.locator('.tour-start').click();
  const steps = await walk(page, { name: 'video' }, 'tour');
  check(steps.length === 4, `video: walked ${steps.length} steps`);
  await sleep(1000);
  const video = page.video();
  await context.close();
  console.log('video:', await video.path());
}
await browser.close();
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
