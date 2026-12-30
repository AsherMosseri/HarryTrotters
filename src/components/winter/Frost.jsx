// Frost growing out of the corners of the screen (4.0 winter, Medium and
// Full). It lies on the glass, over the app's frame but never over anything
// you read or tap: it looks at what's near each corner (words, icons, cards),
// and the plumes grow around it (frostFit.js), so on every page it is where
// there's room. The plumes are one small picture (frost.webp, made by
// scripts/make-frost.mjs), drawn when the page or its size changes, never per
// frame. It never takes a tap, and it steps aside while typing (winter.css).
import { useEffect, useLayoutEffect, useRef } from 'react';
import { fit, growth } from '../../frostFit.js';
import { drawFrost } from './frostDraw.js';
import frostUrl from './frost.webp';

const CORNERS = ['tl', 'tr', 'bl', 'br'];
// How far it reaches along the top or bottom edge, and up or down the side.
const reachFor = (w, h) => (w <= 760 ? { rx: Math.min(160, w * 0.4), ry: Math.min(140, h * 0.2) } : { rx: 230, ry: 210 });
const ROOMY = 70; // the canvas goes this much past the reach, so no needle meets its edge
// Nothing to grow around: the frost itself, falling snow, the page's backdrop.
const SKIP = '.ws-frost, .ws-snow, .wd, .app-backdrop, .kb-fixed-probe, .sr-only, .xp-pop';
const OUT = 24;
const DRAWN = '.bar-snow, img, svg, canvas, video, iframe, input, select, textarea';

let picture = null;
const load = () => (picture ||= new Promise((ok, no) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => {
    picture = null;
    no(new Error('frost'));
  };
  img.src = frostUrl;
}));

// The boxes near one corner, in its own numbers (frostFit.js).
function boxesNear(app, corner, w, h, vw, vh) {
  const right = corner[1] === 'r';
  const bottom = corner[0] === 'b';
  const out = [];
  const turn = (r) => ({ x0: right ? vw - r.right : r.left, x1: right ? vw - r.left : r.right, y0: bottom ? vh - r.bottom : r.top, y1: bottom ? vh - r.top : r.bottom });
  const near = (b) => b.x0 < w && b.x1 > 0 && b.y0 < h && b.y1 > 0;
  // What a scrolling box holds goes past the corner sooner or later, so it
  // counts for the box's whole height: from its nearest edge inward.
  const sweep = { on: false, x: Infinity, box: null };
  const add = (b) => {
    if (!sweep.on) {
      if (near(b)) out.push(b);
    } else if (b.x1 > 0) sweep.x = Math.min(sweep.x, Math.max(0, b.x0));
  };
  const walk = (el) => {
    if (el.matches(SKIP)) return;
    // The coins stay put at the top of an iPad's page: just where they are.
    if (sweep.on && el.matches('.coin-slot')) {
      sweep.on = false;
      for (const c of el.children) walk(c);
      sweep.on = true;
      return;
    }
    const b = turn(el.getBoundingClientRect());
    const size = b.x1 - b.x0 > 0 && b.y1 - b.y0 > 0;
    // Nothing in it can be nearer. (OUT: what's in a box can stick out of it a little, like Scout's cards.)
    if (size && (sweep.on ? b.x0 >= Math.min(sweep.x, w) + OUT : !near({ x0: b.x0 - OUT, x1: b.x1 + OUT, y0: b.y0 - OUT, y1: b.y1 + OUT }))) return;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return; // (see-through counts: it's about to fade in)
    if (size && el.matches(DRAWN)) return add(b);
    // A card, a chip, a filled button: something with a color or an edge of its own that
    // doesn't start at the screen's edge. (What does, or fills the rest of the screen, is the
    // app's frame: the header, the bars, the page. A long card on the page runs past the top or bottom.)
    if (size && b.x0 > 1 && (sweep.on || b.y0 > 1)) {
      const filled = !/^(transparent|rgba\(.*, 0\)|color\(.*\/ 0\))$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none';
      if (filled && !(b.x1 > vw - 2 && b.y1 > vh - 2)) return add(b);
    }
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 1) add(turn(r));
    }
    // A row that scrolls sideways (filter chips, the Board) runs its words through the margins.
    if (size && el !== app && /auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 4) return add(b);
    const scrolls = !sweep.on && /auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 4;
    if (scrolls) Object.assign(sweep, { on: true, x: Infinity });
    for (const c of el.children) walk(c);
    if (scrolls) {
      if (sweep.x < w) out.push({ x0: sweep.x, x1: w + 999, y0: b.y0, y1: b.y1 });
      sweep.on = false;
    }
  };
  walk(app);
  return out;
}

// dark: dark mode. page: anything that changes when the page does. skip: a
// corner that belongs to something else (a holiday's own mark).
export default function Frost({ dark, page, skip = '' }) {
  const refs = useRef({});
  const again = useRef(() => {});
  const state = useRef({ dark, skip });
  state.current = { dark, skip };
  useEffect(() => {
    let img = null;
    let timer = 0;
    let gone = false;
    const seen = {};
    const draw = () => {
      timer = 0;
      const app = document.querySelector('#root > .app');
      if (gone || !img || !app || !refs.current.box || document.hidden) return; // (no box: it's just been taken away, for the Arcade)
      const root = document.documentElement;
      if (root.classList.contains('kb-open')) return; // hidden, and drawn again after
      const vw = root.clientWidth;
      const vh = refs.current.box.offsetHeight || window.innerHeight;
      const { rx, ry } = reachFor(vw, vh);
      const strip = parseFloat(getComputedStyle(refs.current.box).paddingTop) || 0; // winter.css: --band-h
      const w = rx + ROOMY;
      const h = ry + ROOMY;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      CORNERS.forEach((corner, i) => {
        const cv = refs.current[corner];
        if (!cv) return;
        const off = state.current.skip === corner;
        const top = corner[0] === 't' ? strip : 0;
        const boxes = off ? [] : boxesNear(app, corner, w, h, vw, vh);
        if (top) boxes.push({ x0: -99, x1: w + 99, y0: -99, y1: top, room: 1 });
        // The sidebar is always dark.
        const night = state.current.dark || (corner[1] === 'l' && !!app.querySelector('.sidebar'));
        const key = JSON.stringify([off, night, vw, vh, dpr, boxes.map((b) => [b.x0, b.y0, b.x1, b.y1].map(Math.round))]);
        if (seen[corner] === key) return;
        seen[corner] = key;
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
          cv.width = Math.round(w * dpr);
          cv.height = Math.round(h * dpr);
          cv.style.width = `${w}px`;
          cv.style.height = `${h}px`;
        }
        const g = cv.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        if (off) return;
        g.setTransform(corner[1] === 'r' ? -dpr : dpr, 0, 0, corner[0] === 'b' ? -dpr : dpr, corner[1] === 'r' ? w * dpr : 0, corner[0] === 'b' ? h * dpr : 0);
        drawFrost(g, img, fit(growth({ rx, ry, seed: i + 1, top }), boxes), { dark: night, boxes });
      });
    };
    const soon = (ms = 160) => {
      if (!timer) timer = setTimeout(draw, ms);
    };
    again.current = draw;
    load().then(
      (i) => {
        img = i;
        draw();
      },
      () => {}, // offline before it was ever loaded: no frost
    );
    document.fonts?.ready.then(() => soon());
    // Anything that comes, goes or changes size near a corner.
    const mo = new MutationObserver(() => soon());
    const app = document.getElementById('root');
    if (app) mo.observe(app, { childList: true, subtree: true });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-palette'] });
    const ro = new ResizeObserver(() => soon());
    if (refs.current.box) ro.observe(refs.current.box);
    for (const el of document.querySelectorAll('.app-scroll, .sidebar')) ro.observe(el);
    // Coming back to the app, and a page or a row that has slid into place.
    const look = () => soon();
    const LATER = ['visibilitychange', 'animationend', 'transitionend'];
    for (const e of LATER) document.addEventListener(e, look);
    return () => {
      gone = true;
      clearTimeout(timer);
      mo.disconnect();
      ro.disconnect();
      for (const e of LATER) document.removeEventListener(e, look);
    };
  }, []);
  // A new page: right away, before it shows.
  useLayoutEffect(() => again.current(), [page, dark, skip]);
  return (
    <div className="ws-frost" aria-hidden="true" ref={(el) => (refs.current.box = el)}>
      {CORNERS.map((c) => (
        <canvas key={c} className={c} ref={(el) => (refs.current[c] = el)} />
      ))}
    </div>
  );
}
