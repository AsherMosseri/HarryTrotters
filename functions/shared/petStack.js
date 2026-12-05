// Pet Stack (3.6): the rules the game (src/petgames/stack.js) and the
// server's score checks (shared/petgames.js) share. No imports but the modes.
//
// A part slides back and forth over the tower; a tap drops it. What hangs
// over the edge is cut off, so the tower gets narrower. A perfect drop
// (within `tol` units of the part under it) keeps the full width, and a few
// in a row grow it back a little. The score is the height (parts stacked).
//
// Each difficulty (STACK_MODES): speed (world units a second; the world is
// 100 wide) at the start, speedUp a part, up to speedMax; tol: how close a
// perfect drop is; width: the first part's width (and the most it grows
// back to); grow: how much a run of `growAfter` perfect drops grows it;
// jitter: how much each part's speed can differ from the last (0: none);
// wobble (3.9, Nightmare): how much a part's speed swings up and down as it
// slides (0: steady). Nightmare's grow is 0: perfect drops never grow it back.
import { DIFFS, INFINITE, modeOr } from './petModes.js';

export const STACK_MODES = {
  easy: { speed: 34, speedUp: 0.35, speedMax: 50, tol: 2.6, width: 54, grow: 3, growAfter: 2, jitter: 0, wobble: 0 },
  normal: { speed: 42, speedUp: 0.45, speedMax: 60, tol: 2.1, width: 46, grow: 2.5, growAfter: 3, jitter: 0, wobble: 0 },
  hard: { speed: 50, speedUp: 0.5, speedMax: 70, tol: 1.75, width: 42, grow: 2, growAfter: 3, jitter: 0, wobble: 0 },
  harder: { speed: 58, speedUp: 0.55, speedMax: 78, tol: 1.5, width: 38, grow: 2, growAfter: 3, jitter: 0.1, wobble: 0 },
  wayharder: { speed: 66, speedUp: 0.6, speedMax: 86, tol: 1.3, width: 34, grow: 1.5, growAfter: 4, jitter: 0.14, wobble: 0 },
  impossible: { speed: 78, speedUp: 0.6, speedMax: 96, tol: 1.1, width: 30, grow: 1.5, growAfter: 4, jitter: 0.18, wobble: 0 },
  nightmare: { speed: 98, speedUp: 0.7, speedMax: 116, tol: 0.8, width: 24, grow: 0, growAfter: 4, jitter: 0.28, wobble: 0.35 },
};
// How fast a wobbling part's speed swings (turns a second).
export const STACK_WOBBLE_HZ = 0.9;
// Infinite: one difficulty step every STACK_INF_STEP parts (Easy at 0,
// Impossible at 5 steps, Nightmare at 6), then on past it up to STACK_INF_TOP steps.
export const STACK_INF_STEP = 12;
export const STACK_INF_TOP = 9;
const KEYS = Object.keys(STACK_MODES.normal);

// The rules at a height: the table's numbers, plus speedNow.
export function stackRules(mode, height = 0) {
  const m = modeOr(mode);
  if (m === INFINITE) {
    const t = Math.min(STACK_INF_TOP, height / STACK_INF_STEP);
    const last = DIFFS.length - 1;
    if (t >= last) {
      // Past the hardest (Nightmare): faster, and a smaller window, to a limit.
      const r = STACK_MODES[DIFFS[last]];
      const f = (t - last) / (STACK_INF_TOP - last);
      return { ...r, speedNow: r.speedMax + 14 * f, tol: r.tol - 0.2 * f };
    }
    const i = Math.floor(t);
    const f = t - i;
    const a = STACK_MODES[DIFFS[i]];
    const b = STACK_MODES[DIFFS[i + 1]];
    const out = {};
    for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * f;
    // From Impossible on to Nightmare: from Impossible's top speed to Nightmare's.
    return { ...out, speedNow: i >= last - 1 ? a.speedMax + (b.speedMax - a.speedMax) * f : out.speed };
  }
  const r = STACK_MODES[m];
  return { ...r, speedNow: Math.min(r.speedMax, r.speed + height * r.speedUp) };
}

// Each part needs at least this long: it shows up a moment after the last
// drop and can't be dropped right away (the game keeps to this, and the
// server checks a height against how long the run took).
export const STACK_SETTLE = 0.2; // seconds from a drop to the next part
export const STACK_LOCK = 0.15; // seconds before a new part can drop
export const STACK_SEC = STACK_SETTLE + STACK_LOCK;
export const STACK_MAX = 9999;
// The most parts a run of `ms` can stack (with a little room).
export const stackMax = (ms) => Math.min(STACK_MAX, Math.floor(ms / 1000 / STACK_SEC) + 2);
