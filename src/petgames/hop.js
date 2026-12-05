// Pet Hop (3.2): tap to hop up, and slip through the gaps in the field
// towers. Plain math, no DOM, so the game screen and
// scripts/test-pet-games.mjs run the same thing.
//
// The world is 100 units tall (y down, the ground strip starts at GROUND)
// and as wide as the screen's shape makes it. The pet stays at one x and the
// towers slide past; the score is the number of gaps passed.
//
// Difficulties (3.5, shared/petModes.js): each one has its own speed, gap,
// gravity, tower spacing and moving towers (HOP_MODES). Within a game it
// still speeds up and narrows a little with the score. Infinite starts at
// Easy and slides through every difficulty, past Impossible, as the score
// goes up.
// 3.9: Nightmare, way past Impossible: the smallest gaps, the fastest speed,
// towers that move faster and each one out of step with the last (opp), and
// gusts of wind that push the pet up and down (gust). Infinite ramps on
// through Nightmare.
import { DIFFS, INFINITE, modeOr } from '../../functions/shared/petModes.js';

export const DT = 1 / 120;
export const H = 100;
export const GROUND = 88;
export const HOP = {
  g: 230, // units/s² down
  flap: -74, // the speed one tap gives (up)
  fall: 110, // fastest fall
  r: 4.4, // the pet's hit circle (a bit smaller than it looks: fair)
  towerW: 11,
  spacing: 44, // between towers
  speed: 31, // at the start…
  speedMax: 44, // …up to this
  gap: 36, // the gap at the start…
  gapMin: 27, // …down to this
  margin: 13, // a gap's middle stays this far from the top and the ground
};
// Each difficulty (Normal is HOP above). move: how far a moving tower's gap
// slides up and down (units), moving: the share of towers that move,
// moveHz: how fast (turns a second), reach: how far a gap can be from the
// last one (up or down). opp: how much each moving tower is out of step
// with the one before (1: the opposite way); gust: the strongest push of the
// wind (units/s², up or down; 0: no wind).
export const HOP_MODES = {
  easy: { g: 205, flap: -71, fall: 100, speed: 26, speedMax: 36, gap: 44, gapMin: 36, spacing: 50, move: 0, moving: 0, moveHz: 0, reach: 30, opp: 0, gust: 0 },
  normal: { g: 230, flap: -74, fall: 110, speed: 31, speedMax: 44, gap: 36, gapMin: 27, spacing: 44, move: 0, moving: 0, moveHz: 0, reach: 30, opp: 0, gust: 0 },
  hard: { g: 245, flap: -77, fall: 116, speed: 35, speedMax: 48, gap: 32, gapMin: 25, spacing: 42, move: 0, moving: 0, moveHz: 0, reach: 26, opp: 0, gust: 0 },
  harder: { g: 255, flap: -79, fall: 120, speed: 38, speedMax: 50, gap: 30, gapMin: 24.5, spacing: 41, move: 4, moving: 0.35, moveHz: 0.3, reach: 22, opp: 0, gust: 0 },
  wayharder: { g: 265, flap: -81, fall: 125, speed: 41, speedMax: 53, gap: 28, gapMin: 23, spacing: 40, move: 5, moving: 0.6, moveHz: 0.33, reach: 19, opp: 0, gust: 0 },
  impossible: { g: 275, flap: -83, fall: 130, speed: 45, speedMax: 56, gap: 26, gapMin: 22, spacing: 40, move: 6, moving: 1, moveHz: 0.36, reach: 16, opp: 0, gust: 0 },
  nightmare: { g: 310, flap: -80, fall: 145, speed: 60, speedMax: 68, gap: 23, gapMin: 21, spacing: 37, move: 7, moving: 1, moveHz: 0.45, reach: 14, opp: 1, gust: 40 },
};
// Infinite: one difficulty step every INF_STEP gaps (Easy at 0, Impossible
// at 5 × INF_STEP, Nightmare at 6 ×), then a little faster and tighter
// still, up to INF_TOP.
export const INF_STEP = 12;
export const INF_TOP = 8;
const KEYS = Object.keys(HOP_MODES.normal);

// The rules for a mode at a score: everything in HOP_MODES, plus speed and
// gap for right now.
export function hopRules(mode, score = 0) {
  const m = modeOr(mode);
  if (m === INFINITE) {
    const t = Math.min(INF_TOP, score / INF_STEP);
    const last = DIFFS.length - 1;
    if (t >= last) {
      // Past the hardest (Nightmare): on to its top speed and its smallest gap.
      const r = HOP_MODES[DIFFS[last]];
      const f = (t - last) / (INF_TOP - last);
      return { ...r, speedNow: r.speed + (r.speedMax - r.speed) * f, gapNow: r.gap - (r.gap - r.gapMin) * f };
    }
    const i = Math.floor(t);
    const f = t - i;
    const a = HOP_MODES[DIFFS[i]];
    const b = HOP_MODES[DIFFS[i + 1]];
    const out = {};
    for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * f;
    return { ...out, speedNow: out.speed, gapNow: out.gap };
  }
  const r = HOP_MODES[m];
  return { ...r, speedNow: Math.min(r.speedMax, r.speed + score * 0.45), gapNow: Math.max(r.gapMin, r.gap - score * 0.3) };
}

// Kinds of tower, picked in turn with some luck: drawn differently, the same to hit.
export const KINDS = ['beam', 'gear', 'cone'];

// A small seeded random (mulberry32), so a test run is the same every time.
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// width: the world's width in units (100 × the screen's width / height).
export function newHop({ width = 60, seed = Date.now(), mode = 'normal' } = {}) {
  const w = Math.max(48, Math.min(170, width));
  return {
    w,
    x: Math.max(16, Math.min(w * 0.3, 40)),
    y: 44,
    vy: 0,
    t: 0,
    dist: 0,
    score: 0,
    status: 'ready', // ready → go → over
    mode: modeOr(mode),
    seed: seed >>> 0,
    towers: [],
    nextAt: w + 8, // where the next tower appears (in dist units)
    rand: rng(seed),
    lastMid: 44,
    passMid: 44,
    lastDir: 0,
    flaps: 0,
    bob: 0,
  };
}

// How fast and how wide, by score (and mode: Normal when left out).
export const speedAt = (score, mode) => hopRules(mode, score).speedNow;
export const gapAt = (score, mode) => hopRules(mode, score).gapNow;

function addTower(g) {
  const R = hopRules(g.mode, g.score);
  const half = R.gapNow / 2;
  // A moving tower's gap slides by up to `move`; it still stays clear of the
  // top and the ground.
  const moves = R.move > 0 && g.rand() < R.moving;
  const amp = moves ? R.move : 0;
  const lo = HOP.margin + half + amp;
  const hi = GROUND - HOP.margin - half - amp;
  // Not too far from the last gap, so it's always reachable (closer at
  // the higher difficulties: they're faster), and closer still on a narrow
  // screen, where the next tower shows up later.
  const reach = R.reach * Math.min(1, (g.w - g.x) / 40);
  const rm = g.rand();
  const kind = KINDS[Math.floor(g.rand() * KINDS.length)];
  const rp = g.rand();
  let mid = Math.max(lo, Math.min(hi, g.lastMid + (rm * 2 - 1) * reach));
  let phase = rp * Math.PI * 2;
  g.lastMid = mid;
  if (amp && R.opp >= 0.5) {
    // Nightmare: each gap is out of step with the last one (as the pet gets
    // to it, it's turning at one end of its slide, the last one at the
    // other end), and it's placed by where it will be then, so it's still
    // in reach of the last one: hard, but fair.
    const w = R.moveHz * Math.PI * 2;
    const at = g.t + (g.w + 4 - g.x) / R.speedNow;
    const dir = -(g.lastDir || -1);
    const th = (dir > 0 ? 0.5 : -0.5) * Math.PI + (rp - 0.5) * 0.6;
    const off = amp * Math.sin(th);
    // (The first one is right where the first hop takes the pet.)
    const pass = Math.max(lo + off, Math.min(hi + off, g.towers.length ? g.passMid + (rm * 2 - 1) * reach : 40));
    mid = pass - off;
    phase = th - at * w;
    g.lastMid = mid;
    g.passMid = pass;
    g.lastDir = dir;
  } else g.passMid = mid;
  const off0 = amp * Math.sin(phase + g.t * R.moveHz * Math.PI * 2);
  g.towers.push({ x: g.w + 4, mid, half, amp, hz: R.moveHz, phase, top: mid - half + off0, bottom: mid + half + off0, kind, passed: false, spin: g.rand() * Math.PI * 2 });
}

const hitsBox = (cx, cy, r, x0, y0, x1, y1) => {
  const nx = Math.max(x0, Math.min(cx, x1));
  const ny = Math.max(y0, Math.min(cy, y1));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
};

// The wind's push at time t (units/s², + is down): 0 without gusts. Two
// slow waves from the seed, so it rises and falls in gusts and the same
// seed blows the same.
export function windAt(g, t, R = hopRules(g.mode, g.score)) {
  if (!R.gust) return 0;
  const p = ((g.seed % 997) / 997) * Math.PI * 2;
  return R.gust * (0.62 * Math.sin(t * 1.7 + p) + 0.38 * Math.sin(t * 3.1 + p * 2.3));
}

// One fixed step; flap: a tap since the last step. Returns the game.
export function step(g, flap = false) {
  if (g.status === 'over') {
    // Fall to the ground after a bump.
    if (g.y < GROUND - HOP.r) {
      g.vy = Math.min(HOP.fall * 1.4, g.vy + HOP.g * DT);
      g.y = Math.min(GROUND - HOP.r, g.y + g.vy * DT);
    }
    return g;
  }
  if (g.status === 'ready') {
    g.bob += DT;
    g.y = 44 + Math.sin(g.bob * 4) * 2;
    if (!flap) return g;
    g.status = 'go';
  }
  const R = hopRules(g.mode, g.score);
  if (flap) {
    g.vy = R.flap;
    g.flaps++;
  }
  g.t += DT;
  g.vy = Math.min(R.fall, g.vy + (R.g + windAt(g, g.t, R)) * DT);
  g.y += g.vy * DT;
  // The top is a soft ceiling, not a crash.
  if (g.y < HOP.r) {
    g.y = HOP.r;
    g.vy = Math.max(0, g.vy);
  }
  const v = R.speedNow * DT;
  g.dist += v;
  for (const t of g.towers) {
    t.x -= v;
    if (t.amp) {
      const off = t.amp * Math.sin(t.phase + g.t * t.hz * Math.PI * 2);
      t.top = t.mid - t.half + off;
      t.bottom = t.mid + t.half + off;
    }
  }
  g.towers = g.towers.filter((t) => t.x > -HOP.towerW - 4);
  const last = g.towers[g.towers.length - 1];
  if (!last || last.x <= g.w + 4 - R.spacing) addTower(g);
  for (const t of g.towers) {
    const x0 = t.x - HOP.towerW / 2;
    const x1 = t.x + HOP.towerW / 2;
    if (hitsBox(g.x, g.y, HOP.r, x0, -50, x1, t.top) || hitsBox(g.x, g.y, HOP.r, x0, t.bottom, x1, GROUND + 50)) {
      g.status = 'over';
      g.vy = Math.max(g.vy, 0);
      return g;
    }
    if (!t.passed && x1 < g.x - HOP.r) {
      t.passed = true;
      g.score++;
    }
  }
  if (g.y >= GROUND - HOP.r) {
    g.y = GROUND - HOP.r;
    g.status = 'over';
  }
  return g;
}

// The pet's tilt (radians): nose up going up, down when falling.
export const tiltOf = (g) => (g.status === 'ready' ? 0 : Math.max(-0.45, Math.min(1.1, g.vy * 0.009)));

// A simple autopilot for tests: hop when below the next gap's middle and falling.
export function botFlap(g) {
  const next = g.towers.find((t) => t.x + HOP.towerW / 2 > g.x - HOP.r) || null;
  const target = next ? (next.top + next.bottom) / 2 + 3 : 44;
  return g.status === 'ready' || (g.y > target && g.vy > -10);
}

// A careful autopilot (tests only): it looks ahead and hops only when not
// hopping now would hit something it can't get out of. It's what "can be
// beaten" means for the hard modes. Ask it every EVERY steps.
export const EVERY = 3;
export function smartFlap(g) {
  if (g.status === 'ready') return true;
  const R = hopRules(g.mode, g.score);
  const span = HOP.towerW / 2 + HOP.r + 0.4;
  const near = g.towers.filter((tw) => tw.x - g.x < span + R.speedNow * 0.8 && tw.x - g.x > -span - 1);
  const hits = (y, k) => {
    if (y > GROUND - HOP.r - 0.3) return true;
    const dx = R.speedNow * DT * k;
    const t = g.t + k * DT;
    for (const tw of near) {
      if (Math.abs(tw.x - dx - g.x) > span) continue;
      const off = tw.amp ? tw.amp * Math.sin(tw.phase + t * tw.hz * Math.PI * 2) : 0;
      if (y < tw.mid - tw.half + off + HOP.r + 0.25 || y > tw.mid + tw.half + off - HOP.r - 0.25) return true;
    }
    return false;
  };
  const HORIZON = 120;
  const seen = new Set();
  // How far (in steps) it can get from here with the best choice of hops
  // after this one; HORIZON means it gets through.
  const reach = (y, vy, k, hop) => {
    const key = `${k}|${hop ? 1 : 0}|${Math.round(y * 10)}|${Math.round(vy)}`;
    if (seen.has(key)) return 0;
    seen.add(key);
    if (hop) vy = R.flap;
    for (let j = 0; j < EVERY; j++) {
      vy = Math.min(R.fall, vy + (R.g + windAt(g, g.t + (k + 1) * DT, R)) * DT);
      y += vy * DT;
      if (y < HOP.r) {
        y = HOP.r;
        vy = Math.max(0, vy);
      }
      k++;
      if (hits(y, k)) return k;
    }
    if (k >= HORIZON) return HORIZON;
    const a = reach(y, vy, k, false);
    return a >= HORIZON ? a : Math.max(a, reach(y, vy, k, true));
  };
  const stay = reach(g.y, g.vy, 0, false);
  if (stay >= HORIZON) return false;
  return reach(g.y, g.vy, 0, true) > stay;
}
