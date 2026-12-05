// Pet Stack (3.6): drop robot parts and crates on a tower, one tap each.
// Plain math, no DOM, so the game screen and scripts/test-pet-newgames.mjs
// run the same thing. The rules for each difficulty are in
// functions/shared/petStack.js.
//
// The world is 100 units wide; y goes up from the bench top (0), one part
// is BH tall. Each part slides back and forth over the tower; when it drops,
// what hangs over the edge is cut off and tumbles down (a chunk), and the
// part is only as wide as what stayed on. A perfect drop (within tol) keeps
// the whole width, and a run of them grows it back a little. A drop that
// misses the tower ends the run.
import { STACK_LOCK, STACK_SETTLE, STACK_WOBBLE_HZ, stackRules } from '../../functions/shared/petStack.js';
import { modeOr } from '../../functions/shared/petModes.js';
import { rng } from './hop.js';

export const DT = 1 / 120;
export const W = 100;
export const BH = 6; // a part's height
export const RANGE = 46; // a part's middle slides this far each side of the middle
export const GRAVITY = 160; // for the falling chunks
// Kinds of part, picked with some luck: drawn differently, the same to stack.
export const KINDS = ['crate', 'channel', 'battery', 'gearbox', 'plate', 'motor'];

export function newStack({ seed = Date.now(), mode = 'normal' } = {}) {
  const m = modeOr(mode);
  const R = stackRules(m, 0);
  const g = {
    mode: m,
    seed: seed >>> 0,
    rand: rng(seed),
    t: 0,
    status: 'ready', // ready (the first part slides, nobody has dropped yet) → go → over
    tower: [{ x: W / 2, w: R.width, kind: 'base', perfect: false, at: 0 }],
    piece: null,
    wait: 0,
    chunks: [],
    score: 0,
    combo: 0,
    perfects: 0,
    best: 0, // the longest run of perfect drops
    last: null, // the last drop: { perfect, cut, grew, at }
    drops: 0,
  };
  spawn(g);
  return g;
}

const top = (g) => g.tower[g.tower.length - 1];

function spawn(g) {
  const R = stackRules(g.mode, g.score);
  const t = top(g);
  // From the left on odd heights, the right on even ones.
  const dir = g.tower.length % 2 ? 1 : -1;
  const jit = R.jitter ? 1 + R.jitter * (g.rand() * 2 - 1) : 1;
  g.piece = {
    x: W / 2 - dir * RANGE,
    w: t.w,
    dir,
    v: R.speedNow * jit,
    kind: KINDS[Math.floor(g.rand() * KINDS.length)],
    age: 0,
    // Nightmare: its speed swings up and down as it slides (from its own start).
    wob: R.wobble || 0,
    ph: R.wobble ? g.rand() * Math.PI * 2 : 0,
  };
}

// How fast a part slides at its age (its speed swings when it wobbles).
export const speedOf = (p, age = p.age) => (p.wob ? p.v * (1 + p.wob * Math.sin(p.ph + age * STACK_WOBBLE_HZ * Math.PI * 2)) : p.v);

// The part's middle after moving `dist` along its back-and-forth path.
function slide(p, dist) {
  let x = p.x + p.dir * dist;
  let dir = p.dir;
  const lo = W / 2 - RANGE;
  const hi = W / 2 + RANGE;
  for (let i = 0; i < 4 && (x < lo || x > hi); i++) {
    if (x > hi) {
      x = hi - (x - hi);
      dir = -1;
    } else {
      x = lo + (lo - x);
      dir = 1;
    }
  }
  return { x, dir };
}

// Can the part drop now? (It can't in its first moment.)
export const canDrop = (g) => g.status !== 'over' && !!g.piece && g.piece.age >= STACK_LOCK;

// One fixed step; drop: a tap since the last step. Returns the game.
export function step(g, drop = false) {
  // The chunks fall whatever happens.
  for (const c of g.chunks) {
    c.vy -= GRAVITY * DT;
    c.x += c.vx * DT;
    c.y += c.vy * DT;
    c.a += c.va * DT;
  }
  if (g.chunks.length) {
    const floor = top(g).at * BH - 160;
    g.chunks = g.chunks.filter((c) => c.y > floor).slice(-16);
  }
  if (g.status === 'over') return g;
  if (g.status === 'go') g.t += DT;
  if (g.wait > 0) {
    g.wait -= DT;
    if (g.wait <= 0) {
      g.wait = 0;
      spawn(g);
    }
    return g;
  }
  const p = g.piece;
  if (!p) return g;
  p.age += DT;
  const s = slide(p, speedOf(p) * DT);
  p.x = s.x;
  p.dir = s.dir;
  if (drop && p.age >= STACK_LOCK) place(g);
  return g;
}

function place(g) {
  const p = g.piece;
  const t = top(g);
  const R = stackRules(g.mode, g.score);
  const level = g.tower.length; // this part's level (the base is 0)
  const d = p.x - t.x;
  g.piece = null;
  g.drops++;
  if (g.status === 'ready') g.status = 'go';
  if (Math.abs(d) <= R.tol) {
    // Perfect: right on top, whole width; a run of them grows it back.
    g.combo++;
    g.perfects++;
    g.best = Math.max(g.best, g.combo);
    let w = p.w;
    let grew = false;
    if (g.combo >= R.growAfter && g.combo % R.growAfter === 0 && w < R.width) {
      w = Math.min(R.width, w + R.grow);
      grew = true;
    }
    g.tower.push({ x: t.x, w, kind: p.kind, perfect: true, at: level });
    g.score++;
    g.last = { perfect: true, cut: 0, grew, at: g.t, level, combo: g.combo };
    g.wait = STACK_SETTLE;
    return;
  }
  g.combo = 0;
  const overlap = p.w - Math.abs(d);
  if (overlap <= 0.4) {
    // Missed the tower: the whole part falls, and that's the run.
    g.chunks.push({ x: p.x, y: level * BH + BH / 2, w: p.w, h: BH, vx: p.dir * p.v * 0.25 + Math.sign(d) * 6, vy: 0, a: 0, va: Math.sign(d) * 1.6, kind: p.kind });
    g.status = 'over';
    g.last = { perfect: false, cut: p.w, grew: false, at: g.t, level, miss: true };
    return;
  }
  // Cut: what stayed on stays; the rest tumbles off that side.
  const left = Math.max(p.x - p.w / 2, t.x - t.w / 2);
  const right = Math.min(p.x + p.w / 2, t.x + t.w / 2);
  const side = Math.sign(d);
  const cw = p.w - overlap;
  const cx = side > 0 ? right + cw / 2 : left - cw / 2;
  g.chunks.push({ x: cx, y: level * BH + BH / 2, w: cw, h: BH, vx: side * (8 + cw * 0.3) + p.dir * p.v * 0.15, vy: 4, a: 0, va: side * (2.4 + 6 / Math.max(2, cw)), kind: p.kind });
  g.tower.push({ x: (left + right) / 2, w: right - left, kind: p.kind, perfect: false, at: level });
  g.score++;
  g.last = { perfect: false, cut: cw, grew: false, at: g.t, level };
  g.wait = STACK_SETTLE;
}

// How wide the top is now, and how high (world units).
export const topOf = (g) => top(g);
export const heightOf = (g) => g.tower.length * BH;

// A player for tests: drops `err` seconds off the perfect moment (err < 0:
// early), with a new err for each part from errOf(). It looks only at the
// part's place and speed, the way a person watches it.
export function botDrop(g, errOf) {
  const p = g.piece;
  if (!p || g.status === 'over') return false;
  const t = top(g);
  if (p.botErr == null) {
    p.botErr = errOf();
    p.botSeen = false;
  }
  let ttc = (t.x - p.x) / (p.dir * p.v); // seconds to the perfect spot
  if (p.wob) {
    // A wobbling part (it can't be read off its speed): just past the spot,
    // the time since; else follow it ahead to when it gets there.
    if (p.botX != null && (p.botX - t.x) * (p.x - t.x) <= 0) p.botPast = p.age;
    p.botX = p.x;
    const q = { ...p };
    ttc = -1;
    for (let k = 1; k < 240; k++) {
      const s = slide(q, speedOf(q, q.age + DT) * DT);
      q.age += DT;
      if ((s.x - t.x) * (q.x - t.x) <= 0) {
        ttc = k * DT;
        break;
      }
      q.x = s.x;
      q.dir = s.dir;
    }
    if (ttc < 0) ttc = (t.x - p.x) / (p.dir * p.v);
    if (p.botPast != null && p.age - p.botPast < 0.25) ttc = Math.min(ttc, p.botPast - p.age);
  }
  if (ttc > -p.botErr) p.botSeen = true;
  if (!p.botSeen || p.age < STACK_LOCK) return false;
  return ttc <= -p.botErr;
}
