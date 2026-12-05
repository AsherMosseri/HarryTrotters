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
// last one (up or down).
export const HOP_MODES = {
  easy: { g: 205, flap: -71, fall: 100, speed: 26, speedMax: 36, gap: 44, gapMin: 36, spacing: 50, move: 0, moving: 0, moveHz: 0, reach: 30 },
  normal: { g: 230, flap: -74, fall: 110, speed: 31, speedMax: 44, gap: 36, gapMin: 27, spacing: 44, move: 0, moving: 0, moveHz: 0, reach: 30 },
  hard: { g: 245, flap: -77, fall: 116, speed: 35, speedMax: 48, gap: 32, gapMin: 25, spacing: 42, move: 0, moving: 0, moveHz: 0, reach: 26 },
  harder: { g: 255, flap: -79, fall: 120, speed: 38, speedMax: 50, gap: 30, gapMin: 24.5, spacing: 41, move: 4, moving: 0.35, moveHz: 0.3, reach: 22 },
  wayharder: { g: 265, flap: -81, fall: 125, speed: 41, speedMax: 53, gap: 28, gapMin: 23, spacing: 40, move: 5, moving: 0.6, moveHz: 0.33, reach: 19 },
  impossible: { g: 275, flap: -83, fall: 130, speed: 45, speedMax: 56, gap: 26, gapMin: 22, spacing: 40, move: 6, moving: 1, moveHz: 0.36, reach: 16 },
};
// Infinite: one difficulty step every INF_STEP gaps (Easy at 0, Impossible
// at 5 × INF_STEP), then a little faster and tighter still, up to INF_TOP.
export const INF_STEP = 12;
export const INF_TOP = 7;
const KEYS = Object.keys(HOP_MODES.normal);

// The rules for a mode at a score: everything in HOP_MODES, plus speed and
// gap for right now.
export function hopRules(mode, score = 0) {
  const m = modeOr(mode);
  if (m === INFINITE) {
    const t = Math.min(INF_TOP, score / INF_STEP);
    const last = DIFFS.length - 1;
    if (t >= last) {
      // Past Impossible: on to its top speed and its smallest gap.
      const r = HOP_MODES.impossible;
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
  const mid = Math.max(lo, Math.min(hi, g.lastMid + (g.rand() * 2 - 1) * reach));
  g.lastMid = mid;
  const kind = KINDS[Math.floor(g.rand() * KINDS.length)];
  const phase = g.rand() * Math.PI * 2;
  g.towers.push({ x: g.w + 4, mid, half, amp, hz: R.moveHz, phase, top: mid - half + amp * Math.sin(phase), bottom: mid + half + amp * Math.sin(phase), kind, passed: false, spin: g.rand() * Math.PI * 2 });
}

const hitsBox = (cx, cy, r, x0, y0, x1, y1) => {
  const nx = Math.max(x0, Math.min(cx, x1));
  const ny = Math.max(y0, Math.min(cy, y1));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
};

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
  g.vy = Math.min(R.fall, g.vy + R.g * DT);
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
      vy = Math.min(R.fall, vy + R.g * DT);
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
