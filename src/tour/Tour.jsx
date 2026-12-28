import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Overlay } from '../components/common.jsx';
import { dotsOrBar } from './chapters.js';
import { cardPlace, dotsFor, nextStep, overlaps, planStep, targetsOf } from './steps.js';
import './tour.css';

// The tour itself: dims the screen, cuts a spotlight around each step's real
// element (data-tour="…"), and puts a small card next to it. It opens each
// step's screen through nav(view) (Workspace.jsx), waits for the element to
// show up and the screen to settle, scrolls it to the middle of the room
// between the bars and the card, and skips the step quietly if it never
// shows up. prefetch(view): get the next stops' screens ready early.
//
// Motion: one animation moves everything together (the spotlight, the card
// and the scroll) on the same curve, from requestAnimationFrame. The card
// moves by transform and the spotlight is one SVG path, so nothing on the
// page is laid out again while it moves. On a new screen (or a long way down
// the same one) the spotlight shuts, the page is put in place at once under
// the dim, checked, and the spotlight fades open there: it never shows a
// spot that isn't the element, even on a phone too busy to draw every frame.
// All the measuring is done before anything moves. If late data moves the
// element afterwards, it's put back in view. Reduced motion: it jumps, still
// to the right place.
//
// onRestore(): put back the screen they were on (called as the tour starts to
// close, under the dim, so nothing jumps). onEnd(reason): 'done' after the
// last step and the finish card, 'skip' for Skip tour or Escape.

const WAIT_MS = 2000; // how long a step's element gets to show up once its screen is drawn…
const WAIT_LOADING_MS = 6000; // …or while the screen itself is still loading (a page that loads when opened)
const FALLBACK_MS = 300; // a step's later targets wait this long for the first
const LOADING_MS = 700; // the card says Loading… when a step takes longer than this
const PAD = 6; // room around the element inside the spotlight
const AIR = 12; // room between the spotlight and any bar or the card
const MOVE_MS = 300; // the spotlight, card and scroll moving to a step
const FIX_MS = 220; // putting the element back in view when something moved it
const CLOSE_MS = 140; // the spotlight fading shut when the screen changes
const OUT_MS = 200; // the dim fading away at the end
const FINISH_MS = 2600; // the finish card, before it closes by itself
const RADIUS = 12;
// A scroll longer than this many screens doesn't glide (a blur of the page
// flying by): the spotlight shuts, the page is put there, and it opens again.
const GLIDE_SCREENS = 1.2;

const reduced = () =>
  typeof window !== 'undefined' &&
  document.documentElement.dataset.motion !== 'on' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// The next frame, or a tenth of a second at most (a phone saving power, or
// too busy to draw, never leaves the tour waiting on a frame that won't come).
const frame = () => new Promise((ok) => (requestAnimationFrame(() => ok()), setTimeout(ok, 100)));
const within = (p, ms) => Promise.race([p, wait(ms)]);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// The timing log (opt-in, for a slow phone): ?tourdebug=1 once, or
// localStorage tour-debug = '1'. Each step's time from the tap to the
// spotlight resting, and where it went. Off by default, never shown otherwise.
function debugOn() {
  try {
    if (/[?&]tourdebug=1\b/.test(location.search)) localStorage.setItem('tour-debug', '1');
    if (/[?&]tourdebug=0\b/.test(location.search)) localStorage.removeItem('tour-debug');
    return localStorage.getItem('tour-debug') === '1';
  } catch {
    return false;
  }
}
const visible = (el) => {
  if (!el?.isConnected) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const findIn = (name) => [...document.querySelectorAll(`[data-tour="${CSS.escape(name)}"]`)].find(visible) || null;
// The step's element: its first target, or after a little while a later one.
// Returns [element, which target it is].
function findTarget(step, waited) {
  const names = targetsOf(step);
  for (let i = 0; i < names.length; i++) {
    if (i > 0 && waited < FALLBACK_MS) break;
    const el = findIn(names[i]);
    if (el) return [el, i];
  }
  return [null, -1];
}
// A page that loads when it's opened, still loading (its stand-in has data-loading).
const loadingScreen = () => !!document.querySelector('[data-loading]');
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
  const look = (e, s) => {
    if (s.position !== 'fixed' && s.position !== 'sticky') return;
    if (s.visibility === 'hidden' || Number(s.opacity) === 0) return;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right <= t.left || r.left >= t.right) return;
    if (s.position === 'fixed') {
      if (r.height > scr0.h * 0.5) return; // a pop-up's backdrop, not a bar
      if (s.pointerEvents !== 'none' && !onTop(e, r)) return; // under the element's own pop-up
      bars.push({ el: e, edge: r.top + r.height / 2 < scr0.top + scr0.h / 2 ? 'top' : 'bottom' });
    } else {
      // Sticky: where it will stick once the element is scrolled to.
      const box = clipBox(e);
      if (box && !box.contains(el)) return; // it sticks in a box the element isn't in
      const mine = !!e.parentElement?.contains(el);
      const top = parseFloat(s.top);
      const bottom = parseFloat(s.bottom);
      if (!Number.isNaN(top) && (mine || r.top <= clientTop(box) + top + 1)) bars.push({ el: e, edge: 'top', stick: top, box });
      else if (!Number.isNaN(bottom) && (mine || r.bottom >= clientBottom(box, scr0) - bottom - 1)) bars.push({ el: e, edge: 'bottom', stick: bottom, box });
    }
  };
  // Every fixed or sticky thing on the page, looked at once per step. Whole
  // parts of a big page can't hold one that matters, so they're passed over
  // (a long chat or list costs nothing): what's hidden, the element itself,
  // the tour, drawings (icons), and a box that scrolls by itself around
  // something else (what sticks in there stays in there).
  const walk = (node) => {
    for (let e = node.firstElementChild; e; e = e.nextElementSibling) {
      if (e === el || e.classList.contains('tour')) continue;
      const s = getComputedStyle(e);
      if (s.display === 'none') continue;
      const around = e.contains(el);
      if (!around) look(e, s);
      if (e instanceof SVGElement || e.tagName === 'IMG' || e.tagName === 'CANVAS') continue;
      if (!around && s.position !== 'fixed' && /(auto|scroll)/.test(s.overflowY + s.overflowX) && e.scrollHeight + e.scrollWidth > e.clientHeight + e.clientWidth + 2) continue;
      walk(e);
    }
  };
  walk(document.body);
  // A box it's clipped by that sits inside one of the boxes that will scroll
  // moves along with it: where it is now says nothing about where the element
  // can be seen after the scroll (a row of tabs far down the page), so the
  // plan leaves it out that way (ahead: true). The spotlight, drawn where
  // everything really is, keeps every clip.
  const inside = (p, list) => list.some((q) => q !== p && q.contains(p));
  const moving = clips.map(([p]) => [inside(p, sx), inside(p, sy)]);
  // shift: { x, y } the planned scroll, to say where the moving ones will be
  // (they move with the element).
  const recalc = (ahead = false, shift = null) => {
    const scr = screenBox(probe);
    const a = { top: scr.top, left: scr.left, bottom: scr.top + scr.h, right: scr.left + scr.w };
    clips.forEach(([p, cx, cy], i) => {
      const r = p.getBoundingClientRect();
      const [mx, my] = moving[i];
      if (cy && !(ahead && my && !shift)) {
        const top = r.top + p.clientTop - (my && shift ? shift.y : 0);
        a.top = Math.max(a.top, top);
        a.bottom = Math.min(a.bottom, top + p.clientHeight);
      }
      if (cx && !(ahead && mx && !shift)) {
        const left = r.left + p.clientLeft - (mx && shift ? shift.x : 0);
        a.left = Math.max(a.left, left);
        a.right = Math.min(a.right, left + p.clientWidth);
      }
    });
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
// loaded, nothing around it animating, and the element in the same spot
// three frames in a row. Short caps: a picture that never comes, or a page
// that keeps moving, never holds a step up. Returns what it waited on.
async function settle(el, alive) {
  let why = 'still';
  // Only a font the element itself uses (another screen's fancy display
  // names loading somewhere else doesn't hold the step up).
  if (document.fonts && document.fonts.status !== 'loaded') {
    const coming = new Set();
    document.fonts.forEach((f) => f.status === 'loading' && coming.add(f.family.replace(/["']/g, '')));
    const first = (n) => getComputedStyle(n).fontFamily.split(',')[0].trim().replace(/["']/g, '');
    if (coming.size && [el, ...el.querySelectorAll('*')].slice(0, 200).some((n) => coming.has(first(n)))) {
      why = 'fonts';
      await within(document.fonts.ready, 500);
    }
  }
  // (Pictures that load lazily wait for the scroll, so only the others.)
  const imgs = [...(el.tagName === 'IMG' ? [el] : []), ...el.querySelectorAll('img')].filter((i) => !i.complete && i.loading !== 'lazy');
  if (imgs.length) {
    why = 'pictures';
    await within(Promise.all(imgs.map((i) => new Promise((ok) => (i.addEventListener('load', ok), i.addEventListener('error', ok))))), 700);
  }
  // Something on the way in: a fade or slide of the element or anything it's
  // in (a page opening, a pop-up). Endless ones (a pulse) don't count.
  const finite = (a) => a.playState === 'running' && Number.isFinite(a.effect?.getTiming?.().iterations ?? 1);
  const busy = () => {
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) if (p.getAnimations?.().some(finite)) return true;
    return false;
  };
  const until = performance.now() + 900;
  let last = null;
  let still = 0;
  while (alive() && performance.now() < until) {
    await frame();
    const r = el.getBoundingClientRect();
    still = last && ['top', 'left', 'width', 'height'].every((k) => Math.abs(r[k] - last[k]) < 0.5) ? still + 1 : 0;
    last = r;
    if (still >= 2 && !busy()) return why;
  }
  return 'timeout';
}

// startAt: the step to start on (a tile on the welcome sheet starts there);
// Back still goes to the steps before it.
export default function Tour({ steps, nav, prefetch, onEnd, onRestore, phone = false, label = 'What’s new', finishTitle = 'All done!', finishText = 'You’re all set. The tour is in Help any time.', startAt = 0 }) {
  const count = steps.length;
  const [at, setAt] = useState(() => Math.max(0, Math.min(count - 1, Math.floor(Number(startAt) || 0)))); // the step being found
  const [shown, setShown] = useState(-1); // the step whose words are on the card
  const [phase, setPhase] = useState('finding'); // finding · placing · moving · shown · finish · closing
  const [finished, setFinished] = useState(false);
  const [skipped, setSkipped] = useState(() => new Set());
  const [tries, setTries] = useState(false);
  const [loading, setLoading] = useState(false); // a stop taking a while: the card says so
  const [debug] = useState(debugOn);
  const [debugRows, setDebugRows] = useState([]);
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
      // A spotlight a bar has cut down to a sliver (a short row pushed under
      // the bottom bar, for a moment) gets no ring: it fades from 24 px to 16.
      ringPath.current.style.opacity = cut ? String((1 - e.fill) * Math.min(1, Math.max(0, (Math.min(hole.width, hole.height) - 16) / 8))) : '0';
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
        const id = (e.tweenId = (e.tweenId || 0) + 1);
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
          if (e.tweenId !== id) return; // another move took over, or the tour closed
          e.tweenId++;
          cancelAnimationFrame(e.raf);
          scrolls.forEach((s) => (s.el[s.prop] = s.to));
          paint(toHole, toCard, { fill: toFill });
          done();
        };
        if (reduced() || ms <= 0) return finish();
        // The clock starts at the first frame drawn, so a late first frame
        // (React putting new words in) doesn't make it jump partway.
        let t0 = 0;
        const step = (now) => {
          if (!t0) t0 = now;
          const p = Math.min(1, (now - t0) / ms);
          if (p >= 1) return finish();
          const k = easeInOut(p);
          scrolls.forEach((s, i) => (s.el[s.prop] = mix(from[i], s.to, k)));
          paint(mixHole(fromHole, toHole, k), { x: mix(fromCard.x, toCard.x, k), y: mix(fromCard.y, toCard.y, k) }, { fill: mix(fromFill, toFill, k), boxH: growH ? mix(fromH, to.h, k) : null });
          e.raf = requestAnimationFrame(step);
        };
        e.raf = requestAnimationFrame(step);
        // Ends on time even if frames stop coming.
        setTimeout(finish, ms + 400);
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
      eng.current.tweenId = (eng.current.tweenId || 0) + 1;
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

  // ---------- the plan for the element where it is now ----------
  // How far each box scrolls, where the spotlight and the card go.
  const planFor = (el, m, size) => {
    const scr = screenBox(probe.current);
    const area = m.recalc(true);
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
    const sum = (list) => list.reduce((a, b) => a + b, 0);
    const shifted = m.recalc(true, { x: sum(plan.scrollX), y: sum(plan.scrollY) });
    const hole = holeOf({ top: plan.rect.top + PAD, left: plan.rect.left + PAD, width: plan.rect.width - PAD * 2, height: plan.rect.height - PAD * 2 }, shifted);
    return { plan, scrolls, hole, scr, card: { x: plan.place.left, y: plan.place.top } };
  };
  // The page put where the plan says, at once (under a shut spotlight), and
  // planned again from where the element really is until it's there (a page
  // that can't scroll that far stays as far as it goes).
  const jumpTo = (el, m, size, p) => {
    for (let i = 0; i < 3 && p.scrolls.length; i++) {
      p.scrolls.forEach((s) => (s.el[s.prop] = s.to));
      p = planFor(el, m, size);
    }
    return p;
  };
  const near = (a, b, tol = 2) => (!a && !b) || (!!a && !!b && ['top', 'left', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= tol));
  // Every step's timings stay in window.__tourLog (in memory only, for the
  // browser tests); the panel shows them only with the log switched on.
  const record = (log) => {
    try {
      window.__tourLog = [...(window.__tourLog || []), log].slice(-40);
    } catch {
      /* fine */
    }
    if (debug) setDebugRows((rows) => [...rows.slice(-7), log]);
  };

  // ---------- find, settle, place and show step `at` ----------
  useEffect(() => {
    const my = ++run.current;
    const alive = () => run.current === my && !ending.current;
    const step = steps[at];
    if (!step) return;
    (async () => {
      const e = eng.current;
      e.fixing = false;
      // The timing log: from the tap (or the tour opening) to the spotlight resting.
      const t0 = e.tapAt || performance.now();
      e.tapAt = 0;
      const log = { n: at + 1, id: step.id, t0: Math.round(t0), marks: [] };
      const mark = (what, note = '') => log.marks.push([what, Math.round(performance.now() - t0), note]);
      const prev = target.current;
      const prevRect = prev?.isConnected ? prev.getBoundingClientRect() : null;
      const isOpen = () => !!e.hole && e.fill < 0.999;
      // Taking a while (a slow phone, a page loading): the card says Loading….
      const slowT = setTimeout(() => alive() && setLoading(true), Math.max(0, LOADING_MS - (performance.now() - t0)));
      const shut = () => tween({ hole: e.hole, card: e.card, fill: 1 }, { ms: CLOSE_MS });
      // Off to another screen: the spotlight fades shut first, so the new
      // screen never shows through the old spot.
      const before = steps[shownRef.current];
      if (isOpen() && before && before.view !== step.view) {
        await shut();
        if (!alive()) return;
        mark('shut');
      }
      try {
        await nav?.(step.view);
      } catch {
        /* the screen didn't open: the element won't be there either */
      }
      await frame();
      await frame();
      if (!alive()) return;
      mark('drawn');
      // The screen changed under the old spotlight: close it while the new
      // one gets ready (on the same screen it stays, and glides over).
      if (isOpen()) {
        const r = prev?.isConnected ? prev.getBoundingClientRect() : null;
        const gone = !r || !prevRect || !visible(prev) || !onTop(prev, r) || Math.abs(r.top - prevRect.top) > 2 || Math.abs(r.left - prevRect.left) > 2;
        if (gone) await shut();
        if (!alive()) return;
      }
      // The next stops' screens get ready while this one shows (a page that
      // loads when opened is fetched now, not when they get there).
      for (let j = at + 1, k = 0; j < count && k < 2; j++, k++) prefetch?.(steps[j].view);
      const f0 = performance.now();
      let el = null;
      let which = -1;
      for (;;) {
        [el, which] = findTarget(step, performance.now() - f0);
        if (el || !alive()) break;
        if (performance.now() - f0 >= (loadingScreen() ? WAIT_LOADING_MS : WAIT_MS)) break;
        await wait(40);
      }
      if (!alive()) return;
      if (!el) {
        clearTimeout(slowT);
        mark('missing');
        record(log);
        const skip = new Set(skippedRef.current).add(at);
        setSkipped(skip);
        let next = nextStep(count, at, dir.current, skip);
        if (next < 0 && dir.current < 0) {
          dir.current = 1;
          next = nextStep(count, at, 1, skip);
        }
        if (next < 0) return close('done');
        e.tapAt = t0; // the next one's time counts from the same tap
        setAt(next);
        return;
      }
      mark('found', targetsOf(step)[which]);
      const why = await settle(el, alive);
      if (!alive()) return;
      mark('settled', why);
      if (!visible(el)) el = findTarget(step, Infinity)[0] || el;
      if (prev && prev !== el) delete prev.dataset.tourOn;
      target.current = el;
      // New words on the card, then its size.
      e.lockH = card.current?.offsetHeight || e.cardH;
      setAnchor(bottomHeld(e.place) ? 'bottom' : 'top');
      const sizeP = cardSize();
      clearTimeout(slowT);
      setLoading(false);
      setShown(at);
      setPhase('placing');
      const size = await sizeP;
      if (!alive()) return;
      const m = measure(el, probe.current);
      let p = planFor(el, m, size);
      mark('measured');
      // A long way down the same page: shut, put it there, open (no blur of
      // a page flying by).
      if (isOpen() && p.scrolls.some((s) => Math.abs(s.to - s.el[s.prop]) > GLIDE_SCREENS * p.scr.h)) {
        await shut();
        if (!alive()) return;
      }
      const glide = isOpen();
      if (!glide) {
        // Under the dim: the page goes where it belongs at once, and the
        // spotlight fades open right there.
        p = jumpTo(el, m, size, p);
        e.hole = p.hole;
        e.fill = 1;
      }
      // The first stop: the card fades in where it belongs, words and all.
      if (freshRef.current) {
        e.card = p.card;
        e.boxH = null;
      }
      e.place = p.plan.place;
      e.cardH = size.h;
      setIntro(false);
      setPhase('moving');
      mark('move');
      await tween({ hole: p.hole, card: p.card, fill: 0, h: size.h }, { scrolls: glide ? p.scrolls : [] });
      if (!alive()) return;
      mark(glide ? 'glided' : 'opened');
      // Something moved it on the way (late data, a picture above it): put
      // it where it belongs, quickly.
      for (let i = 0; i < 2; i++) {
        const real = holeOf(el.getBoundingClientRect(), m.recalc());
        if (near(real, p.hole)) break;
        const off = (h) => (h ? [h.top, h.left, h.width, h.height].map(Math.round).join(',') : 'none');
        const note = `${off(real)} not ${off(p.hole)}`;
        p = planFor(el, m, size);
        e.place = p.plan.place;
        await tween({ hole: p.hole, card: p.card, fill: 0 }, { ms: FIX_MS, scrolls: p.scrolls });
        if (!alive()) return;
        mark('fixed', note);
      }
      // Snap to where it really is.
      e.m = m;
      e.fixes = 0;
      const hole = holeOf(el.getBoundingClientRect(), m.recalc());
      el.dataset.tourOn = '';
      paint(hole, e.card, { open: true, tapThrough: !!step.try });
      setTries(!!step.try);
      setPhase('shown');
      mark('shown');
      record(log);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  // ---------- follow the element while a step is shown ----------
  // Only while something moves (a scroll, a resize, the element changing
  // size, or a quick look twice a second for late data); then it rests. If
  // it comes to rest somewhere it can't be seen well (late data pushed it
  // under a bar, off the screen or under the card), it's put back in view.
  useEffect(() => {
    if (phase !== 'shown') return;
    const e = eng.current;
    let raf = 0;
    let still = 0;
    let moved = false;
    let gone = false;
    // Not where it can be seen well: partly under a bar or the card, or off
    // the screen (a target taller than the room only needs its top in view).
    const badSpot = (r, area) => {
      const box = card.current?.getBoundingClientRect();
      const pr = padded(r);
      const roomBottom = box && box.top > pr.top ? Math.min(area.bottom, box.top) : area.bottom;
      if (pr.height > roomBottom - area.top) return pr.top < area.top - 1 || pr.top > roomBottom - 60;
      return pr.top < area.top - 1 || pr.top + pr.height > area.bottom + 1 || pr.left < area.left - 1 || pr.left + pr.width > area.right + 1 || (!!box && overlaps(pr, boxOf(box), 2));
    };
    const refit = async (el) => {
      e.fixing = true;
      e.fixes = (e.fixes || 0) + 1;
      const c = card.current;
      const size = { w: c?.offsetWidth || 340, h: c?.offsetHeight || 180 };
      e.m = measure(el, probe.current);
      const p = planFor(el, e.m, size);
      e.place = p.plan.place;
      await tween({ hole: p.hole, card: p.card, fill: 0 }, { ms: FIX_MS, scrolls: p.scrolls });
      e.fixing = false;
      if (gone || phaseRef.current !== 'shown') return;
      paint(holeOf(el.getBoundingClientRect(), e.m.recalc()), e.card, { open: true, tapThrough: tries });
      kick();
    };
    const loop = () => {
      raf = 0;
      if (e.fixing) return;
      let el = target.current;
      if (!visible(el)) {
        const [again] = findTarget(steps[shown], Infinity);
        if (again) {
          if (el) delete el.dataset.tourOn;
          el = target.current = again;
          el.dataset.tourOn = '';
          e.m = measure(el, probe.current);
          moved = true;
        }
      }
      if (el && e.m) {
        const r = el.getBoundingClientRect();
        const area = e.m.recalc();
        const hole = holeOf(r, area);
        if (!sameHole(hole, e.hole)) {
          still = 0;
          moved = true;
          let c = e.card;
          // Moved under the card: the card moves out of the way.
          const box = card.current?.getBoundingClientRect();
          if (hole && box && overlaps(hole, boxOf(box))) {
            const p = cardPlace(hole, { w: box.width, h: box.height }, screenBox(probe.current), { phone });
            e.place = p;
            c = { x: p.left, y: p.top };
          }
          paint(hole, c, { open: true, tapThrough: tries });
        } else {
          still++;
          // At rest again: if it's not where it can be seen well, put it back
          // (not on a Try it step, where a finger in the spotlight may be
          // scrolling it on purpose; and only a few times).
          if (moved && still >= 2) {
            moved = false;
            if (!tries && (e.fixes || 0) < 4 && badSpot(r, area)) return refit(el);
          }
        }
      }
      if (still < 8) raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      still = 0;
      if (!raf && !e.fixing) raf = requestAnimationFrame(loop);
    };
    const resized = () => {
      if (target.current) e.m = measure(target.current, probe.current);
      moved = true;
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
      gone = true;
      e.fixing = false;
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
      // The words fade (CSS) while the next stop is found; nothing waits on them.
      eng.current.tapAt = performance.now();
      setPhase('finding');
      setAt(next);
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
      e.tweenId = (e.tweenId || 0) + 1;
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
  const dots = dotsFor(count, shown);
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
        {debug && (
          <div className="tour-debug" aria-hidden="true">
            <b>Tour timing, ms from tapping Next</b>
            {debugRows.slice(-8).map((r, i) => {
              const at = (w) => r.marks.find((x) => x[0] === w);
              const found = at('found');
              const settled = at('settled');
              const fixes = r.marks.filter((x) => x[0] === 'fixed').length;
              const end = r.marks.at(-1);
              return (
                <div key={i}>
                  {r.n}. {r.id} <b>{end?.[0] === 'missing' ? `skipped at ${end[1]}` : end?.[1]}</b>
                  {found ? ` · found ${found[1]} (${found[2]})` : ''}
                  {settled ? ` · still ${settled[1]}${settled[2] !== 'still' ? ` (${settled[2]})` : ''}` : ''}
                  {fixes ? ` · fixed ×${fixes}` : ''}
                </div>
              );
            })}
          </div>
        )}
        <div ref={card} className={cardClass} role="dialog" aria-modal="true" aria-label={label} aria-describedby={step && !finished ? 'tour-text' : undefined} aria-busy={loading || undefined} tabIndex={-1}>
          {finished ? (
            <div className="tour-body tour-finish-body">
              <div className="tour-finish-pop" aria-hidden="true">
                🎉
              </div>
              <h2 className="tour-finish-title">{finishTitle}</h2>
              <p className="tour-finish-text">{finishText}</p>
              <button type="button" className="btn primary tour-finish-done" onClick={() => eng.current.finishDone?.()}>
                Done
              </button>
            </div>
          ) : step ? (
            <div className="tour-body">
              <div className="tour-top">
                {dotsOrBar(dots.total) === 'bar' ? (
                  <span className="tour-bar" aria-hidden="true">
                    <i style={{ width: `${((dots.at + 1) / dots.total) * 100}%` }} />
                  </span>
                ) : (
                  <span className="tour-dots" aria-hidden="true">
                    {Array.from({ length: dots.total }, (_, i) => (
                      <i key={i} className={i === dots.at ? 'on' : i < dots.at ? 'past' : ''} />
                    ))}
                  </span>
                )}
                {loading ? (
                  <span className="tour-loading" role="status">
                    Loading…
                  </span>
                ) : (
                  <span className="tour-count">
                    {dots.at + 1} of {dots.total}
                  </span>
                )}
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
