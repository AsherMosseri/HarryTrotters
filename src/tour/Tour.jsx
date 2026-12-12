import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Overlay } from '../components/common.jsx';
import { cardPlace, dotsFor, nextStep, overlaps, planStep, targetsOf } from './steps.js';
import './tour.css';

// The tour itself: dims the screen, cuts a spotlight around each step's real
// element (data-tour="…"), and puts a small card next to it. It opens each
// step's screen through nav(view) (Workspace.jsx), waits for the element to
// show up and the screen to settle, scrolls it clear of every bar, and skips
// the step quietly if it never shows up.
//
// Motion: one animation moves everything together (the spotlight, the card
// and the scroll) on the same curve, from requestAnimationFrame. The card
// moves by transform and the spotlight is one SVG path, so nothing on the
// page is laid out again while it moves. Reduced motion: it jumps, still to
// the right place.
//
// onRestore(): put back the screen they were on (called as the tour starts to
// close, under the dim, so nothing jumps). onEnd(reason): 'done' after the
// last step and the finish card, 'skip' for Skip tour or Escape.

const WAIT_MS = 4000; // how long a step's element gets to show up
const FALLBACK_MS = 700; // a step's later targets wait this long for the first
const PAD = 6; // room around the element inside the spotlight
const AIR = 8; // room between the spotlight and any bar or the card
const MOVE_MS = 300; // the spotlight, card and scroll moving to a step
const CLOSE_MS = 140; // the spotlight fading shut when the screen changes
const FADE_MS = 140; // the card's words fading out
const OUT_MS = 200; // the dim fading away at the end
const FINISH_MS = 2600; // the finish card, before it closes by itself
const RADIUS = 12;

const reduced = () =>
  typeof window !== 'undefined' &&
  document.documentElement.dataset.motion !== 'on' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const frame = () => new Promise((ok) => requestAnimationFrame(() => ok()));
const within = (p, ms) => Promise.race([p, wait(ms)]);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const visible = (el) => {
  if (!el?.isConnected) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const findIn = (name) => [...document.querySelectorAll(`[data-tour="${CSS.escape(name)}"]`)].find(visible) || null;
// The step's element: its first target, or after a little while a later one.
function findTarget(step, waited) {
  const names = targetsOf(step);
  for (let i = 0; i < names.length; i++) {
    if (i > 0 && waited < FALLBACK_MS) break;
    const el = findIn(names[i]);
    if (el) return el;
  }
  return null;
}
// What can be seen: visualViewport (leaves out the iOS toolbars and the
// keyboard), in the same coordinates as getBoundingClientRect, plus the
// notch and home bar insets (read off a hidden probe).
function screenBox(probe) {
  const vv = window.visualViewport;
  const ps = probe ? getComputedStyle(probe) : null;
  return {
    top: vv ? vv.offsetTop : 0,
    left: vv ? vv.offsetLeft : 0,
    w: vv ? vv.width : window.innerWidth,
    h: vv ? vv.height : window.innerHeight,
    insetTop: ps ? parseFloat(ps.paddingTop) || 0 : 0,
    insetBottom: ps ? parseFloat(ps.paddingBottom) || 0 : 0,
  };
}
const boxOf = (r) => ({ top: r.top, left: r.left, width: r.width, height: r.height });
// Is the element the top thing on screen at its middle (not under a pop-up)?
function onTop(el, r = el.getBoundingClientRect()) {
  const hit = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((e) => !e.closest('.tour'));
  return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
}
// The box an element is clipped by (its nearest box that hides overflow).
function clipBox(el) {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    if (getComputedStyle(p).overflowY !== 'visible') return p;
  }
  return null;
}
const clientTop = (p) => (p ? p.getBoundingClientRect().top + p.clientTop : 0);
const clientBottom = (p, scr) => (p ? clientTop(p) + p.clientHeight : scr.top + scr.h);

// Everything that limits where the element can be seen: the boxes it scrolls
// or is clipped in, and the bars over them (sticky headers in a pop-up or a
// page, fixed bars like the status bar strip). Done once per step; recalc()
// redoes the math from the same elements, cheaply, in any frame that needs it.
function measure(el, probe) {
  const clips = [];
  const sy = [];
  const sx = [];
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    const cy = s.overflowY !== 'visible';
    const cx = s.overflowX !== 'visible';
    if (cy || cx) clips.push([p, cx, cy]);
    if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) sy.push(p);
    if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) sx.push(p);
    if (s.position === 'fixed') break;
  }
  const t = el.getBoundingClientRect();
  const scr0 = screenBox(probe);
  const bars = [];
  for (const e of document.body.getElementsByTagName('*')) {
    if (e === el || e.contains(el) || el.contains(e)) continue;
    const s = getComputedStyle(e);
    if (s.position !== 'fixed' && s.position !== 'sticky') continue;
    if (s.visibility === 'hidden' || Number(s.opacity) === 0 || e.closest('.tour')) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right <= t.left || r.left >= t.right) continue;
    if (s.position === 'fixed') {
      if (r.height > scr0.h * 0.5) continue; // a pop-up's backdrop, not a bar
      if (s.pointerEvents !== 'none' && !onTop(e, r)) continue; // under the element's own pop-up
      bars.push({ el: e, edge: r.top + r.height / 2 < scr0.top + scr0.h / 2 ? 'top' : 'bottom' });
    } else {
      // Sticky: where it will stick once the element is scrolled to.
      const box = clipBox(e);
      if (box && !box.contains(el)) continue; // it sticks in a box the element isn't in
      const mine = !!e.parentElement?.contains(el);
      const top = parseFloat(s.top);
      const bottom = parseFloat(s.bottom);
      if (!Number.isNaN(top) && (mine || r.top <= clientTop(box) + top + 1)) bars.push({ el: e, edge: 'top', stick: top, box });
      else if (!Number.isNaN(bottom) && (mine || r.bottom >= clientBottom(box, scr0) - bottom - 1)) bars.push({ el: e, edge: 'bottom', stick: bottom, box });
    }
  }
  const recalc = () => {
    const scr = screenBox(probe);
    const a = { top: scr.top, left: scr.left, bottom: scr.top + scr.h, right: scr.left + scr.w };
    for (const [p, cx, cy] of clips) {
      const r = p.getBoundingClientRect();
      if (cy) {
        a.top = Math.max(a.top, r.top + p.clientTop);
        a.bottom = Math.min(a.bottom, r.top + p.clientTop + p.clientHeight);
      }
      if (cx) {
        a.left = Math.max(a.left, r.left + p.clientLeft);
        a.right = Math.min(a.right, r.left + p.clientLeft + p.clientWidth);
      }
    }
    for (const b of bars) {
      if (!b.el.isConnected) continue;
      if (b.stick === undefined) {
        const r = b.el.getBoundingClientRect();
        if (b.edge === 'top') a.top = Math.max(a.top, r.bottom);
        else a.bottom = Math.min(a.bottom, r.top);
      } else {
        const h = b.el.offsetHeight;
        if (b.edge === 'top') a.top = Math.max(a.top, clientTop(b.box) + b.stick + h);
        else a.bottom = Math.min(a.bottom, clientBottom(b.box, scr) - b.stick - h);
      }
    }
    return a;
  };
  return { scrollY: sy, scrollX: sx, recalc };
}
const padded = (r) => ({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
// The spotlight: the padded element, kept inside what can be seen.
function holeOf(r, area) {
  const p = padded(r);
  const top = Math.max(area.top, p.top);
  const left = Math.max(area.left, p.left);
  const bottom = Math.min(area.bottom, p.top + p.height);
  const right = Math.min(area.right, p.left + p.width);
  if (bottom - top < 1 || right - left < 1) return null;
  return { top, left, width: right - left, height: bottom - top };
}
const sameHole = (a, b) => (!a && !b) || (!!a && !!b && ['top', 'left', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 0.5));
const closedAt = (r) => (r ? { top: r.top + r.height / 2, left: r.left + r.width / 2, width: 0, height: 0 } : null);
const mix = (a, b, k) => a + (b - a) * k;
function mixHole(a, b, k) {
  if (!a && !b) return null;
  const from = a || closedAt(b);
  const to = b || closedAt(a);
  return { top: mix(from.top, to.top, k), left: mix(from.left, to.left, k), width: mix(from.width, to.width, k), height: mix(from.height, to.height, k) };
}
function roundRect({ top, left, width, height }, inset = 0) {
  const x = left + inset;
  const y = top + inset;
  const w = width - inset * 2;
  const h = height - inset * 2;
  if (w <= 0 || h <= 0) return '';
  const r = Math.max(0, Math.min(RADIUS - inset, w / 2, h / 2));
  const n = (v) => Math.round(v * 100) / 100;
  const a = `A${n(r)} ${n(r)} 0 0 1`;
  return `M${n(x + r)} ${n(y)}H${n(x + w - r)}${a} ${n(x + w)} ${n(y + r)}V${n(y + h - r)}${a} ${n(x + w - r)} ${n(y + h)}H${n(x + r)}${a} ${n(x)} ${n(y + h - r)}V${n(y + r)}${a} ${n(x + r)} ${n(y)}Z`;
}
// The screen settles before a step shows: fonts in, the element's pictures
// loaded, pop-ups done opening, nothing around it fading in, and the element
// in the same spot three frames in a row.
async function settle(el, alive) {
  await within(document.fonts?.ready || Promise.resolve(), 800);
  const imgs = [...(el.tagName === 'IMG' ? [el] : []), ...el.querySelectorAll('img')].filter((i) => !i.complete);
  if (imgs.length) await within(Promise.all(imgs.map((i) => new Promise((ok) => (i.addEventListener('load', ok), i.addEventListener('error', ok))))), 1500);
  const finite = (a) => a.playState === 'running' && Number.isFinite(a.effect?.getTiming?.().iterations ?? 1);
  const busy = () => {
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      if (p.getAnimations?.().some(finite)) return true;
      if (Number(getComputedStyle(p).opacity) < 0.99) return true;
    }
    return false;
  };
  const until = performance.now() + 1500;
  let last = null;
  let still = 0;
  while (alive() && performance.now() < until) {
    await frame();
    const r = el.getBoundingClientRect();
    still = last && ['top', 'left', 'width', 'height'].every((k) => Math.abs(r[k] - last[k]) < 0.5) ? still + 1 : 0;
    last = r;
    if (still >= 2 && !busy()) return;
  }
}

export default function Tour({ steps, nav, onEnd, onRestore, phone = false, label = 'What’s new', finishTitle = 'All done!' }) {
  const count = steps.length;
  const [at, setAt] = useState(0); // the step being found
  const [shown, setShown] = useState(-1); // the step whose words are on the card
  const [phase, setPhase] = useState('finding'); // finding · placing · moving · shown · finish · closing
  const [finished, setFinished] = useState(false);
  const [skipped, setSkipped] = useState(() => new Set());
  const [tries, setTries] = useState(false);
  const dir = useRef(1);
  const target = useRef(null);
  const card = useRef(null);
  const tourEl = useRef(null);
  const dimPath = useRef(null);
  const ringPath = useRef(null);
  const fillPath = useRef(null);
  const pulse = useRef(null);
  const probe = useRef(null);
  const blockEls = useRef([]);
  const run = useRef(0);
  const ending = useRef(false);
  const placed = useRef(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const skippedRef = useRef(skipped);
  skippedRef.current = skipped;
  // What's painted now, and what the engine knows about the step on screen.
  // fill: how far the spotlight has faded shut (1: all dim). boxH: the card's
  // height while it changes (null: its own height).
  const eng = useRef({ hole: null, card: null, fill: 1, boxH: null, cardH: 0, place: null, m: null, raf: 0, finishDone: null });
  const [intro, setIntro] = useState(true); // the card stays out of sight until the first stop is ready
  const [slow, setSlow] = useState(false); // …unless that takes a while
  const fresh = intro && !slow; // the first stop's card fades in, in place
  const freshRef = useRef(fresh);
  freshRef.current = fresh;
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 1200);
    return () => clearTimeout(t);
  }, []);

  // ---------- painting (straight to the elements, no React render per frame) ----------
  const paint = useCallback((hole, cardXY, { open = false, tapThrough = false, fill = 0, boxH = null } = {}) => {
    const e = eng.current;
    e.hole = hole;
    e.card = cardXY;
    e.fill = hole ? fill : 1;
    e.boxH = boxH;
    // The spotlight fades shut by filling the hole with the same dim (no
    // shrinking sliver), and fades open the same way.
    const cut = hole && hole.width > 0.5 && hole.height > 0.5 && e.fill < 0.999 ? roundRect(hole) : '';
    dimPath.current?.setAttribute('d', `M-50 -50H20000V20000H-50Z${cut}`);
    if (fillPath.current) {
      fillPath.current.setAttribute('d', cut && e.fill > 0.001 ? cut : '');
      fillPath.current.style.opacity = String(e.fill);
    }
    if (ringPath.current) {
      ringPath.current.setAttribute('d', cut ? roundRect(hole, 1) : '');
      ringPath.current.style.opacity = cut ? String((1 - e.fill) * Math.min(1, Math.min(hole.width, hole.height) / 20)) : '0';
    }
    const px = (v) => `${Math.round(v * 10) / 10}px`;
    if (card.current && cardXY) {
      card.current.style.transform = `translate3d(${Math.round(cardXY.x * 2) / 2}px, ${Math.round(cardXY.y * 2) / 2}px, 0)`;
      card.current.style.height = boxH == null ? '' : px(boxH);
    }
    if (tourEl.current) {
      if (open && hole) tourEl.current.dataset.hole = [hole.top, hole.left, hole.width, hole.height].map((v) => Math.round(v * 10) / 10).join(',');
      else delete tourEl.current.dataset.hole;
    }
    if (pulse.current) {
      const on = open && hole && tapThrough;
      Object.assign(pulse.current.style, on ? { display: '', top: px(hole.top), left: px(hole.left), width: px(hole.width), height: px(hole.height) } : { display: 'none' });
    }
    // Taps on the dimmed screen do nothing (so nothing changes under the
    // tour); only a step with "Try it" lets taps through to its element.
    const [t, b, l, r, c] = blockEls.current;
    if (!t) return;
    const set = (el, s) => Object.assign(el.style, s);
    if (!open || !hole) {
      set(t, { top: '0px', left: '0px', right: '0px', bottom: '0px', width: '', height: '', display: '' });
      [b, l, r, c].forEach((x) => set(x, { display: 'none' }));
      return;
    }
    set(t, { top: '0px', left: '0px', right: '0px', bottom: '', width: '', height: px(hole.top), display: '' });
    set(b, { top: px(hole.top + hole.height), left: '0px', right: '0px', bottom: '0px', width: '', height: '', display: '' });
    set(l, { top: px(hole.top), left: '0px', right: '', bottom: '', width: px(hole.left), height: px(hole.height), display: '' });
    set(r, { top: px(hole.top), left: px(hole.left + hole.width), right: '0px', bottom: '', width: '', height: px(hole.height), display: '' });
    set(c, { top: px(hole.top), left: px(hole.left), right: '', bottom: '', width: px(hole.width), height: px(hole.height), display: tapThrough ? 'none' : '' });
  }, []);

  // One animation for everything: spotlight, card and scroll boxes.
  const tween = useCallback(
    // to: { hole, card: {x, y}, fill (0 open … 1 shut), h (the card's height to grow or shrink to) }
    (to, { ms = MOVE_MS, scrolls = [] } = {}) =>
      new Promise((done) => {
        const e = eng.current;
        cancelAnimationFrame(e.raf);
        const toHole = to.hole;
        const toCard = to.card || e.card;
        const toFill = to.fill ?? 0;
        const fromHole = e.hole || toHole;
        const fromCard = e.card || toCard;
        const fromFill = e.hole ? e.fill : 1;
        const fromH = e.boxH;
        const growH = fromH != null && to.h != null && Math.abs(fromH - to.h) >= 1;
        const from = scrolls.map((s) => s.el[s.prop]);
        const finish = () => {
          scrolls.forEach((s) => (s.el[s.prop] = s.to));
          paint(toHole, toCard, { fill: toFill });
          done();
        };
        if (reduced() || ms <= 0) return finish();
        const t0 = performance.now();
        const step = (now) => {
          const p = Math.min(1, (now - t0) / ms);
          if (p >= 1) return finish();
          const k = easeInOut(p);
          scrolls.forEach((s, i) => (s.el[s.prop] = mix(from[i], s.to, k)));
          paint(mixHole(fromHole, toHole, k), { x: mix(fromCard.x, toCard.x, k), y: mix(fromCard.y, toCard.y, k) }, { fill: mix(fromFill, toFill, k), boxH: growH ? mix(fromH, to.h, k) : null });
          e.raf = requestAnimationFrame(step);
        };
        e.raf = requestAnimationFrame(step);
      }),
    [paint],
  );

  // The card's size once React has put the new words in (the layout effect
  // below answers; a timer in case nothing re-renders).
  const cardSize = () =>
    new Promise((ok) => {
      placed.current = ok;
      setTimeout(() => {
        if (placed.current !== ok) return;
        placed.current = null;
        ok({ w: card.current?.offsetWidth || 340, h: card.current?.offsetHeight || 180 });
      }, 300);
    });
  // New words go in at once (no empty card); the box keeps its old height
  // for now (before it's painted) and the move grows or shrinks it.
  useLayoutEffect(() => {
    if ((phase === 'placing' || phase === 'finish') && placed.current && card.current) {
      const ok = placed.current;
      placed.current = null;
      const c = card.current;
      c.style.height = '';
      const size = { w: c.offsetWidth, h: c.offsetHeight };
      const e = eng.current;
      if (e.lockH && !fresh) {
        c.style.height = `${e.lockH}px`;
        e.boxH = e.lockH;
      } else e.boxH = null;
      ok(size);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, shown]);
  // Whether the card is held by its bottom edge (docked at the bottom, or
  // above its element): its words line up with that edge while it resizes.
  const bottomHeld = (p) => (p ? p.dock === 'bottom' || p.side === 'above' || p.side === 'over' : phone);
  const [anchor, setAnchor] = useState('');

  // ---------- closing ----------
  const close = useCallback(
    async (reason) => {
      if (ending.current) return;
      ending.current = true;
      run.current++;
      cancelAnimationFrame(eng.current.raf);
      if (target.current) delete target.current.dataset.tourOn;
      setTries(false);
      if (reason === 'done') {
        // A small finish moment, with their own screen put back under the dim.
        eng.current.lockH = card.current?.offsetHeight || eng.current.cardH;
        setAnchor('');
        const sizeP = cardSize();
        setFinished(true);
        setPhase('finish');
        const size = await sizeP;
        onRestore?.();
        const scr = screenBox(probe.current);
        const e = eng.current;
        await tween({ hole: e.hole, fill: 1, card: { x: scr.left + (scr.w - size.w) / 2, y: scr.top + (scr.h - size.h) / 2 }, h: size.h });
        await new Promise((ok) => {
          const t = setTimeout(ok, FINISH_MS);
          eng.current.finishDone = () => {
            clearTimeout(t);
            ok();
          };
        });
      } else {
        paint(eng.current.hole, eng.current.card);
        onRestore?.();
      }
      setPhase('closing');
      await wait(reduced() ? 0 : OUT_MS);
      onEnd?.(reason);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onEnd, onRestore, tween, paint],
  );

  // ---------- the first paint: everything dimmed, the card waiting ----------
  useLayoutEffect(() => {
    const scr = screenBox(probe.current);
    const w = card.current?.offsetWidth || 340;
    const h = card.current?.offsetHeight || 120;
    const spot = phone ? cardPlace(null, { w, h }, scr, { phone }) : { left: scr.left + (scr.w - w) / 2, top: scr.top + (scr.h - h) / 2 };
    eng.current.cardH = h;
    paint(null, { x: spot.left, y: spot.top });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- find, settle, place and show step `at` ----------
  useEffect(() => {
    const my = ++run.current;
    const alive = () => run.current === my && !ending.current;
    const step = steps[at];
    if (!step) return;
    (async () => {
      const e = eng.current;
      const prev = target.current;
      const prevRect = prev?.isConnected ? prev.getBoundingClientRect() : null;
      // Off to another screen: the spotlight fades shut first, so the new
      // screen never shows through the old spot.
      const before = steps[shownRef.current];
      if (e.hole && e.fill < 0.999 && before && before.view !== step.view) {
        await tween({ hole: e.hole, card: e.card, fill: 1 }, { ms: CLOSE_MS });
        if (!alive()) return;
      }
      try {
        await nav?.(step.view);
      } catch {
        /* the screen didn't open: the element won't be there either */
      }
      await frame();
      await frame();
      if (!alive()) return;
      // The screen changed under the old spotlight: close it while the new
      // one gets ready (on the same screen it stays, and glides over).
      if (e.hole && e.fill < 0.999) {
        const r = prev?.isConnected ? prev.getBoundingClientRect() : null;
        const gone = !r || !prevRect || !visible(prev) || !onTop(prev, r) || Math.abs(r.top - prevRect.top) > 2 || Math.abs(r.left - prevRect.left) > 2;
        if (gone) await tween({ hole: e.hole, card: e.card, fill: 1 }, { ms: CLOSE_MS });
        if (!alive()) return;
      }
      const t0 = Date.now();
      let el = null;
      while (alive() && !(el = findTarget(step, Date.now() - t0)) && Date.now() - t0 < WAIT_MS) await wait(50);
      if (!alive()) return;
      if (!el) {
        const skip = new Set(skippedRef.current).add(at);
        setSkipped(skip);
        let next = nextStep(count, at, dir.current, skip);
        if (next < 0 && dir.current < 0) {
          dir.current = 1;
          next = nextStep(count, at, 1, skip);
        }
        if (next < 0) return close('done');
        setAt(next);
        return;
      }
      await settle(el, alive);
      if (!alive()) return;
      if (!visible(el)) el = findTarget(step, Infinity) || el;
      if (prev && prev !== el) delete prev.dataset.tourOn;
      target.current = el;
      // New words on the card, then its size.
      e.lockH = card.current?.offsetHeight || e.cardH;
      setAnchor(bottomHeld(e.place) ? 'bottom' : 'top');
      const sizeP = cardSize();
      setShown(at);
      setPhase('placing');
      const size = await sizeP;
      if (!alive()) return;
      const scr = screenBox(probe.current);
      const m = measure(el, probe.current);
      const area = m.recalc();
      const room = (list, pos, max, client) => list.map((p) => ({ back: p[pos], fwd: Math.max(0, p[max] - p[client] - p[pos]) }));
      const plan = planStep({
        rect: padded(el.getBoundingClientRect()),
        card: size,
        screen: scr,
        area,
        rooms: { y: room(m.scrollY, 'scrollTop', 'scrollHeight', 'clientHeight'), x: room(m.scrollX, 'scrollLeft', 'scrollWidth', 'clientWidth') },
        phone,
        air: AIR,
      });
      const scrolls = [
        ...m.scrollY.map((p, i) => ({ el: p, prop: 'scrollTop', to: p.scrollTop + plan.scrollY[i] })),
        ...m.scrollX.map((p, i) => ({ el: p, prop: 'scrollLeft', to: p.scrollLeft + plan.scrollX[i] })),
      ].filter((s) => Math.abs(s.to - s.el[s.prop]) >= 1);
      const toHole = holeOf({ top: plan.rect.top + PAD, left: plan.rect.left + PAD, width: plan.rect.width - PAD * 2, height: plan.rect.height - PAD * 2 }, area);
      // A shut spotlight fades open on the element, following it as it scrolls.
      if (!e.hole || e.fill >= 0.999) {
        e.hole = holeOf(el.getBoundingClientRect(), area) || toHole;
        e.fill = 1;
      }
      // The first stop: the card fades in where it belongs, words and all.
      if (freshRef.current) {
        e.card = { x: plan.place.left, y: plan.place.top };
        e.boxH = null;
      }
      e.place = plan.place;
      e.cardH = size.h;
      setIntro(false);
      setPhase('moving');
      await tween({ hole: toHole, card: { x: plan.place.left, y: plan.place.top }, fill: 0, h: size.h }, { scrolls });
      if (!alive()) return;
      // Snap to where it really is.
      e.m = m;
      const hole = holeOf(el.getBoundingClientRect(), m.recalc());
      el.dataset.tourOn = '';
      paint(hole, e.card, { open: true, tapThrough: !!step.try });
      setTries(!!step.try);
      setPhase('shown');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  // ---------- follow the element while a step is shown ----------
  // Only while something moves (a scroll, a resize, the element changing
  // size, or a quick look twice a second for late data); then it rests.
  useEffect(() => {
    if (phase !== 'shown') return;
    const e = eng.current;
    let raf = 0;
    let still = 0;
    const loop = () => {
      raf = 0;
      let el = target.current;
      if (!visible(el)) {
        const again = findTarget(steps[shown], Infinity);
        if (again) {
          if (el) delete el.dataset.tourOn;
          el = target.current = again;
          el.dataset.tourOn = '';
          e.m = measure(el, probe.current);
        }
      }
      if (el && e.m) {
        const hole = holeOf(el.getBoundingClientRect(), e.m.recalc());
        if (!sameHole(hole, e.hole)) {
          still = 0;
          let c = e.card;
          // Moved under the card: the card moves out of the way.
          const box = card.current?.getBoundingClientRect();
          if (hole && box && overlaps(hole, boxOf(box))) {
            const p = cardPlace(hole, { w: box.width, h: box.height }, screenBox(probe.current), { phone });
            e.place = p;
            c = { x: p.left, y: p.top };
          }
          paint(hole, c, { open: true, tapThrough: tries });
        } else still++;
      }
      if (still < 8) raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      still = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const resized = () => {
      if (target.current) e.m = measure(target.current, probe.current);
      kick();
    };
    document.addEventListener('scroll', kick, true);
    window.addEventListener('resize', resized);
    window.visualViewport?.addEventListener('resize', resized);
    window.visualViewport?.addEventListener('scroll', kick);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(kick) : null;
    if (ro && target.current) ro.observe(target.current);
    const iv = setInterval(kick, 500);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(iv);
      ro?.disconnect();
      document.removeEventListener('scroll', kick, true);
      window.removeEventListener('resize', resized);
      window.visualViewport?.removeEventListener('resize', resized);
      window.visualViewport?.removeEventListener('scroll', kick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, shown, tries]);

  const go = useCallback(
    (d) => {
      if (phaseRef.current !== 'shown' || ending.current) return;
      const next = nextStep(count, shown, d, skippedRef.current);
      if (next < 0) {
        if (d > 0) close('done');
        return;
      }
      dir.current = d;
      setTries(false);
      paint(eng.current.hole, eng.current.card); // taps wait while it moves
      setPhase('finding');
      // The words fade out before anything moves.
      setTimeout(() => !ending.current && setAt(next), reduced() ? 0 : FADE_MS);
    },
    [shown, count, close, paint],
  );

  // "Try it": the tap goes through to the real control, then the tour moves on.
  useEffect(() => {
    const el = target.current;
    if (!tries || phase !== 'shown' || !el) return;
    let t = 0;
    const onTap = () => {
      clearTimeout(t);
      t = setTimeout(() => go(1), 450);
    };
    el.addEventListener('click', onTap);
    return () => {
      el.removeEventListener('click', onTap);
      clearTimeout(t);
    };
  }, [tries, phase, go]);

  // Keys: Escape ends it, arrows move, Tab stays in the card.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (eng.current.finishDone) eng.current.finishDone();
        else close('skip');
      } else if (e.key === 'ArrowRight' && card.current?.contains(document.activeElement)) {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft' && card.current?.contains(document.activeElement)) {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'Tab' && card.current) {
        const items = [...card.current.querySelectorAll('button:not([disabled])')];
        if (!items.length) return;
        const i = items.indexOf(document.activeElement);
        e.preventDefault();
        items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [go, close]);

  // Focus goes back where it was when the tour ends; the mark comes off.
  useEffect(() => {
    const before = document.activeElement;
    const e = eng.current;
    return () => {
      run.current++;
      cancelAnimationFrame(e.raf);
      if (target.current) delete target.current.dataset.tourOn;
      if (before?.isConnected) before.focus?.({ preventScroll: true });
    };
  }, []);
  // Each new step: the card takes focus (screen readers read it).
  useEffect(() => {
    if (phase === 'shown' || phase === 'finish') card.current?.focus({ preventScroll: true });
  }, [phase]);

  const step = shown >= 0 ? steps[shown] : null;
  const ready = phase === 'shown';
  // Moving on: the old words stay, dimmed, while the next screen gets ready;
  // the new words go in at once, still dimmed, and brighten as the card
  // moves. The card is never empty.
  const faded = phase === 'finding';
  const swapping = phase === 'placing';
  const dots = dotsFor(count, shown, skipped);
  const last = shown >= 0 && nextStep(count, shown, 1, skipped) < 0;
  const first = shown >= 0 && nextStep(count, shown, -1, skipped) < 0;
  const cardClass = ['tour-card', phone ? 'docked' : 'float', ready ? '' : 'moving', faded ? 'faded' : '', swapping ? 'swapping' : '', step || finished ? '' : 'waiting', finished ? 'tour-finish' : '', fresh ? 'intro' : '', anchor === 'bottom' ? 'anchor-bottom' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <Overlay>
      <div ref={tourEl} className={`tour${phase === 'closing' ? ' closing' : ''}`} data-phone={phone ? '' : undefined} data-step={ready && step ? step.id : undefined} data-pad={PAD}>
        <div className="tour-probe" ref={probe} aria-hidden="true" />
        <svg className="tour-dim" aria-hidden="true" focusable="false">
          <path ref={dimPath} fillRule="evenodd" d="M-50 -50H20000V20000H-50Z" />
          <path ref={fillPath} className="tour-fill" d="" />
          <path ref={ringPath} className="tour-ring" d="" />
        </svg>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} ref={(el) => (blockEls.current[i] = el)} className="tour-block" onClick={(e) => e.stopPropagation()} />
        ))}
        <div ref={pulse} className="tour-pulse" aria-hidden="true" style={{ display: 'none' }} />
        <div ref={card} className={cardClass} role="dialog" aria-modal="true" aria-label={label} aria-describedby={step && !finished ? 'tour-text' : undefined} tabIndex={-1}>
          {finished ? (
            <div className="tour-body tour-finish-body">
              <div className="tour-finish-pop" aria-hidden="true">
                🎉
              </div>
              <h2 className="tour-finish-title">{finishTitle}</h2>
              <p className="tour-finish-text">You’re all set. The tour is in Help any time.</p>
              <button type="button" className="btn primary tour-finish-done" onClick={() => eng.current.finishDone?.()}>
                Done
              </button>
            </div>
          ) : step ? (
            <div className="tour-body">
              <div className="tour-top">
                <span className="tour-dots" aria-hidden="true">
                  {Array.from({ length: dots.total }, (_, i) => (
                    <i key={i} className={i === dots.at ? 'on' : i < dots.at ? 'past' : ''} />
                  ))}
                </span>
                <span className="tour-count">
                  {dots.at + 1} of {dots.total}
                </span>
              </div>
              <h2 className="tour-title">{step.title}</h2>
              <p className="tour-text" id="tour-text">
                {step.text}
              </p>
              {step.try && (
                <p className="tour-try">
                  <span aria-hidden="true">👆</span> {step.try}
                </p>
              )}
              <div className="tour-actions">
                <button type="button" className="link-btn tour-skip" onClick={() => close('skip')}>
                  Skip tour
                </button>
                <span className="spacer" />
                {!first && (
                  <button type="button" className="btn tour-back" aria-disabled={!ready} onClick={() => go(-1)}>
                    Back
                  </button>
                )}
                {step.try && (
                  <button type="button" className="btn tour-tryit" aria-disabled={!ready} onClick={() => ready && target.current?.click()}>
                    Try it
                  </button>
                )}
                <button type="button" className="btn primary tour-next" aria-disabled={!ready} onClick={() => go(1)}>
                  {last ? 'Done' : 'Next'}
                </button>
              </div>
            </div>
          ) : (
            <div className="tour-body tour-actions">
              <span className="tour-getting">Getting the first stop ready…</span>
              <span className="spacer" />
              <button type="button" className="link-btn tour-skip" onClick={() => close('skip')}>
                Skip tour
              </button>
            </div>
          )}
        </div>
        <div className="tour-live" aria-live="polite">
          {finished ? `${finishTitle} You’re all set.` : step && ready ? `Step ${dots.at + 1} of ${dots.total}. ${step.title}. ${step.text}${step.try ? ` ${step.try}` : ''}` : ''}
        </div>
      </div>
    </Overlay>
  );
}
