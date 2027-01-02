// The rating star's math, with nothing of the page in it (RatingStar.jsx draws
// it; tests: scripts/test-rating-star.mjs). Five lines go out from the middle,
// one for each rating, the first straight up and the rest clockwise. Along a
// line there's a small gap at the middle (not rated), then 1 to 5 evenly out to
// the tip.
import { RATING_IDS } from '../../../functions/shared/scout.js';

export const TOP = 5; // the best rating
export const N = RATING_IDS.length;
const TAU = Math.PI * 2;
const ANGLES = Array.from({ length: N }, (_, i) => -Math.PI / 2 + (i * TAU) / N);
export const DIRS = ANGLES.map((a) => [Math.cos(a), Math.sin(a)]);
const MIDS = ANGLES.map((a) => [Math.cos(a + TAU / N / 2), Math.sin(a + TAU / N / 2)]);

// Full names on the star: "Drive / defense" (RATINGS) is the old page's short one.
export const STAR_NAMES = { auto: 'Auto', teleop: 'TeleOp', endgame: 'Endgame', reliability: 'Reliability', drive: 'Driving and defense' };
// What a number means, said while it's being picked.
export const STAR_WORDS = ['Not rated', 'Weak', 'Fair', 'OK', 'Strong', 'Best here'];

// Where the star sits for a width: the middle, how far out 5 is, and the gap.
// pad: room around the tips for the round handles; above and below: room for
// the names over the top point and under the bottom two.
export function layout(width, { pad = 20, above = 26, below = 28 } = {}) {
  const reach = (width / 2 - pad) / DIRS[1][0];
  const cx = width / 2;
  const cy = above + pad + reach;
  const height = Math.round(cy + reach * DIRS[2][1] + pad + below);
  return { width, height, cx, cy, reach, hub: reach * 0.2 };
}
// How far out a value is. v can be between whole numbers (a finger, an average).
export const outAt = (v, box) => box.hub + (Math.max(0, Math.min(TOP, v)) / TOP) * (box.reach - box.hub);
// The value at a distance along a line, 0 (in the middle) to 5, not rounded.
export const valueAt = (out, box) => Math.max(0, Math.min(TOP, ((out - box.hub) / (box.reach - box.hub)) * TOP));
// Which whole number that is. Under half a step is the middle: not rated.
export const wholeOf = (v) => Math.max(0, Math.min(TOP, Math.round(v)));
export const pointAt = (i, v, box) => [box.cx + DIRS[i][0] * outAt(v, box), box.cy + DIRS[i][1] * outAt(v, box)];
// How far along line i a spot is (its distance out, measured on the line).
export const along = (i, x, y, box) => (x - box.cx) * DIRS[i][0] + (y - box.cy) * DIRS[i][1];
const beside = (i, x, y, box) => Math.abs((x - box.cx) * DIRS[i][1] - (y - box.cy) * DIRS[i][0]);

// A handle picked up beside its middle doesn't jump to the finger: it keeps
// the distance it was picked up at. That distance runs out on the way to either
// end, so the tip is always 5 and the middle is always not rated, wherever it
// was picked up. at: how far out the finger was then, gap: how much farther
// out the handle was.
export function carried(out, { at, gap }, box) {
  if (at >= box.reach) return out;
  const left = out >= at ? (box.reach - out) / (box.reach - at) : at > box.hub ? (out - box.hub) / (at - box.hub) : 0;
  return out + gap * Math.max(0, Math.min(1, left));
}

// While dragging, whole numbers pull a little: the point lingers on each one
// and hurries between, so every step can be felt, without ever jumping.
export function eased(v) {
  const near = Math.round(v);
  const d = v - near; // -0.5 to 0.5
  return near + Math.sign(d) * 0.5 * (2 * Math.abs(d)) ** 1.7;
}

// What a finger at (x, y) is on: { i, grip } a line (grip: its round handle),
// { hub: true } the very middle, where all five meet and the way it moves
// says which one it wants, or null: between the lines, where the page scrolls.
export const GRIP = 27; // round a handle
export const LANE = 20; // each side of a line
export function hit(x, y, values, box, { grip = GRIP, lane = LANE } = {}) {
  let best = null;
  for (let i = 0; i < N; i++) {
    const [px, py] = pointAt(i, values[i] || 0, box);
    const d = Math.hypot(x - px, y - py);
    if (d <= grip && (!best || d < best.d)) best = { i, d, grip: true };
  }
  const middle = Math.hypot(x - box.cx, y - box.cy);
  if (middle < box.hub * 0.55) return { hub: true };
  if (best) return { i: best.i, grip: true };
  for (let i = 0; i < N; i++) {
    const out = along(i, x, y, box);
    if (out <= 0 || out > box.reach + grip) continue;
    const d = beside(i, x, y, box);
    if (d <= lane && (!best || d < best.d)) best = { i, d };
  }
  return best ? { i: best.i, grip: false } : null;
}
// Which line a move from the middle goes toward.
export function lineToward(dx, dy) {
  let best = 0;
  for (let i = 1; i < N; i++) if (dx * DIRS[i][0] + dy * DIRS[i][1] > dx * DIRS[best][0] + dy * DIRS[best][1]) best = i;
  return best;
}

// The filled star for five values (0: nothing there). Between two points the
// shape dips toward the middle, never past the shorter of the two, so it's a
// star for any five numbers and never turns inside out. A point that isn't
// rated is a notch down to the middle, and the ones beside it keep their whole
// shape. Everything changes smoothly with the values.
const DIP = 0.47;
export function starPoints(values, box) {
  const one = outAt(1, box);
  const low = box.hub * 0.3;
  const tipOf = (v) => (v >= 1 ? outAt(v, box) : low + Math.max(0, v) * (one - low));
  const sideOf = (v) => outAt(Math.max(1, v), box);
  const tips = [];
  const dips = [];
  for (let i = 0; i < N; i++) {
    const a = sideOf(values[i]);
    const b = sideOf(values[(i + 1) % N]);
    // Between two that aren't rated there's nothing at all.
    const there = Math.min(1, Math.max(values[i], values[(i + 1) % N]));
    const dip = low * 0.6 * (1 - there) + there * DIP * (0.62 * ((2 * a * b) / (a + b)) + 0.38 * Math.min(a, b));
    const out = tipOf(values[i]);
    tips.push([box.cx + DIRS[i][0] * out, box.cy + DIRS[i][1] * out]);
    dips.push([box.cx + MIDS[i][0] * dip, box.cy + MIDS[i][1] * dip]);
  }
  return { tips, dips };
}
const r1 = (n) => Math.round(n * 10) / 10;
const P = ([x, y]) => `${r1(x)} ${r1(y)}`;
export function outline({ tips, dips }) {
  return `M${tips.map((t, i) => `${P(t)}L${P(dips[i])}`).join('L')}Z`;
}
// The two halves of every arm, for the light and the dark side of the star:
// the light comes from the top left.
export function facets({ tips, dips }, box) {
  const c = P([box.cx, box.cy]);
  let light = '';
  let dark = '';
  for (let i = 0; i < N; i++) {
    light += `M${c}L${P(dips[(i + N - 1) % N])}L${P(tips[i])}Z`;
    dark += `M${c}L${P(tips[i])}L${P(dips[i])}Z`;
  }
  return { light, dark };
}
// The five outlines of the empty star, 1 to 5.
export const ghost = (level, box) => outline(starPoints(Array(N).fill(level), box));

// One step of a spring toward `to`: returns [at, speed]. Semi-implicit, in
// small pieces, so a slow frame can't throw it. stiff and damp: the small
// bounce on letting go; `settled` when it's close enough to stop.
export function spring(at, speed, to, dt, { stiff = 420, damp = 24 } = {}) {
  let left = Math.min(0.064, Math.max(0, dt));
  while (left > 0) {
    const h = Math.min(0.008, left);
    speed += (stiff * (to - at) - damp * speed) * h;
    at += speed * h;
    left -= h;
  }
  return [at, speed];
}
export const settled = (at, speed, to) => Math.abs(at - to) < 0.004 && Math.abs(speed) < 0.05;
// Following a finger: most of the way there every frame, the same at 60 and
// 120 frames a second, so a tap far down a line slides instead of jumping.
export const follow = (at, to, dt) => at + (to - at) * (1 - Math.exp(-Math.min(0.064, dt) * 48));

// Ratings as the star holds them (0: not rated) and as they're saved (left out).
export const toValues = (ratings = {}) => RATING_IDS.map((id) => Number(ratings?.[id]) || 0);
export function withRating(ratings = {}, id, v) {
  const next = { ...ratings };
  if (v >= 1 && v <= TOP) next[id] = Math.round(v);
  else delete next[id];
  return next;
}
// What a key does to a point: the new value (0: not rated), or null.
export function keyed(key, v) {
  if (key === 'ArrowUp' || key === 'ArrowRight' || key === 'PageUp') return Math.min(TOP, v + 1);
  if (key === 'ArrowDown' || key === 'ArrowLeft' || key === 'PageDown') return Math.max(0, v - 1);
  if (key === 'Home') return 1;
  if (key === 'End') return TOP;
  if (key === 'Delete' || key === 'Backspace' || key === '0') return 0;
  return /^[1-5]$/.test(key) ? Number(key) : null;
}
const shown = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
export const spoken = (id, v) => `${STAR_NAMES[id]}, ${v > 0 ? `${shown(v)} of ${TOP}` : 'not rated'}`;
export const spokenAll = (ratings) => RATING_IDS.map((id) => spoken(id, Number(ratings?.[id]) || 0).replace(',', '')).join(', ');
