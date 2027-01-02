// Where winter's frost grows (4.0, components/winter/Frost.jsx), with nothing
// of the page in it (tests: scripts/test-frost.mjs). Frost starts in a corner
// of the screen and along the two edges there: thick plumes in the corner,
// smaller ones further out, single needles at the ends.
//
// Everything is in the corner's own numbers: x runs in from the corner along
// the top or bottom edge, y along the side. The page's words, buttons and
// cards near the corner are boxes in the same numbers ({ x0, y0, x1, y1 }). A
// plume that would touch one leans toward its edge, or stays smaller, or isn't
// there: so the frost is never on top of anything, and it ends in points, never
// in a straight cut.

import { CELL, SHAPE } from './frostShape.js';

export const ROOM = 4; // px kept free around every box
const MIN = 9; // a plume shorter than this isn't worth drawing
export const PLUMES = 5; // frost.webp's rows: 5 plumes, then 3 needles
export const NEEDLES = 3;
// How big a plume is drawn: along its line and across it. Small ones keep some
// body; the picture's hairlines would thin to nothing.
export const scaleOf = (len) => ({ k: len / (CELL.w - 14), kh: Math.max(len / (CELL.w - 14), 0.12) });

const maker = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const RIGHT = Math.PI / 2;

// The frost of one corner with nothing in its way. rx, ry: how far it reaches
// along each edge. The same seed is always the same frost. top: the strip
// under the status bar (px), which stays one plain color; frost there would end
// in a straight line, so it grows out of the side, just below the strip.
export function growth({ rx, ry, seed = 1, top = 0 }) {
  const rnd = maker(seed * 7919);
  const out = [];
  const reach = (a) => 1 / Math.hypot(Math.cos(a) / rx, Math.sin(a) / ry);
  const add = (x, y, a, len, needle) => out.push({ x, y, a, down: !!top, len: Math.max(MIN, len), row: needle ? PLUMES + Math.floor(rnd() * NEEDLES) : Math.floor(rnd() * PLUMES), alpha: needle ? 0.75 + rnd() * 0.25 : 0.7 + rnd() * 0.3 });
  // The heart: a fan out of the corner, long and short in turn.
  const fan = 15;
  for (let i = 0; i < fan; i++) {
    const a = RIGHT * Math.min(1, Math.max(top ? 0.2 : 0, (i + 0.5) / fan + (rnd() - 0.5) * 0.06));
    add(rnd() * 4 - (top ? 5 : 0), top ? top + 4 + rnd() * 22 : rnd() * 4, a, reach(a) * (i % 2 ? 0.45 + rnd() * 0.25 : 0.72 + rnd() * 0.28), false);
  }
  // Along both edges: close together near the corner, sparse and small further out.
  for (const side of top ? [1] : [0, 1]) {
    const r = side ? ry : rx;
    const n = Math.round(10 + r / 9);
    for (let i = 0; i < n; i++) {
      const d = r * ((i + rnd()) / n) ** 1.5 * 1.05;
      const left = 1 - d / (r * 1.15);
      // From the edge: away from the corner, more upright near it.
      const lean = 0.3 + rnd() * 0.75;
      const a = side ? RIGHT - lean : lean;
      const needle = rnd() > left * 1.25;
      const len = (needle ? 10 + rnd() * 22 : 10 + r * 0.42 * left ** 1.1 * (0.5 + rnd() * 0.6)) * Math.min(1, 0.75 + left);
      add(side ? -1 : d, side ? top + d : -1, a, len, needle);
    }
  }
  return out;
}

// Does a plume from (x, y) at angle a, len long, stay clear of every box? Its
// barbs count too (frostShape.js), and ROOM around the box. (A box can ask for
// less: the strip at the top is nothing to read.)
export function clear({ x, y, a, len, row }, boxes) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const { k, kh } = scaleOf(len);
  const bins = SHAPE[row];
  const along = (CELL.w * k) / bins.length;
  const inside = (px, py) => boxes.some((b) => {
    const r = b.room ?? ROOM;
    return px > b.x0 - r && px < b.x1 + r && py > b.y0 - r && py < b.y1 + r;
  });
  for (let i = 0; i < bins.length; i++) {
    const up = bins[i][0] * kh;
    const down = bins[i][1] * kh;
    if (!up && !down) continue;
    for (let d = i * along; d <= (i + 1) * along + 0.01; d += Math.max(2, along / 2))
      for (let o = -up; o <= down + 0.01; o += Math.max(1, Math.min(4, (up + down) / 2 || 1)))
        if (inside(x + c * d - s * o, y + s * d + c * o)) return false;
  }
  return true;
}

// How far a plume can grow (shorter is also thinner).
function room(p, boxes) {
  if (!boxes.length || clear(p, boxes)) return p.len;
  let lo = 0;
  let hi = p.len;
  while (hi - lo > 1.5) {
    const mid = (lo + hi) / 2;
    if (mid >= MIN && !clear({ ...p, len: mid }, boxes)) hi = mid;
    else lo = mid;
  }
  return lo >= MIN && clear({ ...p, len: lo }, boxes) ? lo : 0;
}

// The empty distance around a point (for the haze at a plume's foot).
export function gap(x, y, boxes) {
  let d = Infinity;
  for (const b of boxes) d = Math.min(d, Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1)));
  return d;
}

// The frost with the page in its way.
export function fit(plumes, boxes = []) {
  const out = [];
  for (const p of plumes) {
    let best = null;
    // As it is; else leaning further toward the edge it's nearer to
    // (down the side, below the strip under the status bar).
    const toward = p.a < RIGHT / 2 && !p.down ? 0.05 : RIGHT - 0.05;
    for (const k of [0, 0.35, 0.65, 0.9, 1]) {
      const a = p.a + (toward - p.a) * k;
      const len = room({ ...p, a }, boxes);
      if (!best || len > best.len * 1.15) best = { ...p, a, len };
      if (best.len >= p.len * 0.85) break;
    }
    if (best.len >= MIN) out.push(best);
  }
  return out;
}
