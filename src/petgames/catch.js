// Pet Catch (3.6): run along the pit floor with a parts bin and catch what
// falls. Plain math, no DOM, so the game screen and
// scripts/test-pet-newgames.mjs run the same thing. The rules for each
// difficulty are in functions/shared/petCatch.js.
//
// The world is W × H units, y down. Things fall from above the top; the
// bin's rim is at CATCH_Y and the pit floor at FLOOR. Each wave is planned
// from the seed when it starts (the same seed plays the same), and planned
// to be fair: every part can be reached from the one before it, and nothing
// harmful falls where you'd have to stand.
// 3.9: Nightmare drops fake golden gears too: catching one is a zap.
import { CATCH_WAVES, COMBO_STEP, HAZARDS, HEARTS, PARTS, PART_POINTS, WAVE_BREAK, WAVE_LEN, catchRules, multOf } from '../../functions/shared/petCatch.js';
import { INFINITE, modeOr } from '../../functions/shared/petModes.js';
import { rng } from './hop.js';

export const DT = 1 / 120;
export const W = 100;
export const H = 150;
export const SPAWN_Y = -6;
export const CATCH_Y = 122; // the bin's rim
export const FLOOR = 140;
export const ITEM_R = 2.6;
export const MARGIN = 8;
export const PUDDLE = { half: 5.5, life: 2.5 };
export const STUN = 0.7;
export const SLIP = 1.2;
export const SLIP_ACCEL = 330; // how fast the pet can change speed while slipping (units/s²)
export const SAFE = 1.4; // seconds you can't lose another heart after a spark

export function newCatch({ seed = Date.now(), mode = 'normal' } = {}) {
  const g = {
    mode: modeOr(mode),
    seed: seed >>> 0,
    rand: rng(seed),
    t: 0,
    status: 'ready', // ready → go → over (out of hearts) or won (every wave done)
    wave: 0,
    waveT: 0,
    gap: 0, // seconds left of a break between waves
    queue: [],
    items: [],
    puddles: [],
    x: W / 2,
    vx: 0,
    face: 1,
    hearts: HEARTS,
    score: 0,
    combo: 0,
    bestCombo: 0,
    caught: 0,
    missed: 0,
    stun: 0,
    slip: 0,
    safe: 0,
    events: [], // what just happened, for the screen (sounds, pops): taken by the screen
    nextId: 1,
  };
  planWave(g);
  return g;
}

export const rulesOf = (g) => catchRules(g.mode, g.wave);
export const waves = (g) => (g.mode === INFINITE ? Infinity : CATCH_WAVES);

// Plans wave g.wave from the seed: when each thing falls, where and how fast.
function planWave(g) {
  const R = rulesOf(g);
  // Each wave has its own random numbers, from the seed and the wave, so the
  // plan doesn't depend on anything that happened in the waves before.
  const rand = rng((g.seed ^ Math.imul(g.wave + 1, 0x9e3779b1)) >>> 0);
  const n = Math.max(3, Math.round(WAVE_LEN * R.rateNow));
  const list = [];
  for (let j = 0; j < n; j++) {
    const at = (j + 0.5 + (rand() - 0.5) * 0.7) / R.rateNow;
    const vy = R.fall * (0.86 + rand() * 0.28);
    const hazard = !(g.wave === 0 && at < 1.5) && rand() < R.hazard;
    let kind;
    // (Nightmare: some hazards are fake golden gears.)
    if (hazard) kind = R.fake && rand() < R.fake ? 'fake' : rand() < R.spark ? 'spark' : rand() < 0.5 ? 'wrench' : 'oil';
    else kind = rand() < R.gold ? 'golden' : PARTS[Math.floor(rand() * PARTS.length)];
    list.push({ at, vy, kind, hazard, land: at + (CATCH_Y - SPAWN_Y) / vy, x: 0 });
  }
  // Parts in the order they land: each one in reach of the last.
  const parts = list.filter((it) => !it.hazard).sort((a, b) => a.land - b.land);
  let px = W / 2;
  let pland = 0;
  for (const it of parts) {
    const reach = R.pet * 0.7 * (it.land - pland) + R.bin * 0.6;
    it.x = Math.max(MARGIN, Math.min(W - MARGIN, px + (rand() * 2 - 1) * reach));
    px = it.x;
    pland = it.land;
  }
  // Hazards away from where you'd be catching, and off the way between two
  // parts in a row; one with no fair place to fall doesn't fall at all.
  const keep = [];
  for (const it of list) {
    if (!it.hazard) {
      keep.push(it);
      continue;
    }
    const clear = R.bin + ITEM_R + 4;
    let placed = false;
    for (let k = 0; k < 8 && !placed; k++) {
      const x = MARGIN + rand() * (W - 2 * MARGIN);
      let ok = true;
      for (let i = 0; i < parts.length && ok; i++) {
        const a = parts[i];
        if (Math.abs(a.land - it.land) < 0.8 && Math.abs(a.x - x) < clear) ok = false;
        const b = parts[i + 1];
        if (b && a.land <= it.land + 0.3 && b.land >= it.land - 0.3) {
          if (x > Math.min(a.x, b.x) - clear && x < Math.max(a.x, b.x) + clear) ok = false;
        }
      }
      if (ok) {
        it.x = x;
        placed = true;
      }
    }
    if (placed) keep.push(it);
  }
  g.queue = keep.sort((a, b) => a.at - b.at);
  g.waveT = 0;
}

const event = (g, type, extra = {}) => {
  g.events.push({ type, at: g.t, ...extra });
  if (g.events.length > 40) g.events.splice(0, g.events.length - 40);
};

// One fixed step. input: { dir: -1 | 0 | 1 } (buttons, arrow keys) or
// { target: x } (a finger dragging). Returns the game.
export function step(g, input = {}) {
  if (g.status === 'over' || g.status === 'won') {
    for (const it of g.items) it.y += it.vy * DT;
    g.items = g.items.filter((it) => it.y < H + 10);
    g.vx *= 0.9;
    return g;
  }
  const moving = input.target != null || !!input.dir;
  if (g.status === 'ready') {
    if (!moving && !input.go) return g;
    g.status = 'go';
  }
  const R = rulesOf(g);
  g.t += DT;
  g.stun = Math.max(0, g.stun - DT);
  g.slip = Math.max(0, g.slip - DT);
  g.safe = Math.max(0, g.safe - DT);
  // The pet runs (not when it's dizzy; it slides when it's slipping).
  let want = input.target != null ? Math.max(-R.pet, Math.min(R.pet, (input.target - g.x) * 12)) : (input.dir || 0) * R.pet;
  if (g.stun > 0) want = 0;
  const accel = g.slip > 0 ? SLIP_ACCEL : 2600;
  const dv = want - g.vx;
  g.vx += Math.max(-accel * DT, Math.min(accel * DT, dv));
  g.x += g.vx * DT;
  const lo = R.bin;
  const hi = W - R.bin;
  if (g.x < lo || g.x > hi) {
    g.x = Math.max(lo, Math.min(hi, g.x));
    g.vx = 0;
  }
  if (Math.abs(g.vx) > 4) g.face = Math.sign(g.vx);
  for (const p of g.puddles) if (Math.abs(p.x - g.x) < PUDDLE.half + 2) g.slip = Math.max(g.slip, 0.6);
  g.puddles = g.puddles.filter((p) => p.until > g.t);

  // The wave: a break, then things fall as planned.
  if (g.gap > 0) {
    g.gap -= DT;
    if (g.gap <= 0) {
      g.gap = 0;
      planWave(g);
      event(g, 'wave', { wave: g.wave });
    }
  } else {
    g.waveT += DT;
    while (g.queue.length && g.queue[0].at <= g.waveT) {
      const q = g.queue.shift();
      g.items.push({ id: g.nextId++, kind: q.kind, hazard: q.hazard, x: q.x, y: SPAWN_Y, vy: q.vy, spin: g.rand() * 6.28, done: false });
    }
  }

  const reach = R.bin + ITEM_R * 0.5;
  for (const it of g.items) {
    const was = it.y;
    it.y += it.vy * DT;
    if (it.done) continue;
    if (was < CATCH_Y && it.y >= CATCH_Y && Math.abs(it.x - g.x) <= reach) {
      it.done = true;
      it.gone = true;
      if (!it.hazard) {
        const mult = multOf(g.combo);
        const pts = PART_POINTS[it.kind] * mult;
        g.score += pts;
        g.combo++;
        g.caught++;
        g.bestCombo = Math.max(g.bestCombo, g.combo);
        event(g, 'catch', { kind: it.kind, pts, x: it.x, mult, up: g.combo % COMBO_STEP === 0 && multOf(g.combo) > mult });
      } else if (it.kind === 'spark' || it.kind === 'fake') {
        if (g.safe <= 0) {
          g.hearts--;
          g.safe = SAFE;
          g.combo = 0;
          event(g, 'zap', { x: it.x, fake: it.kind === 'fake' });
        } else event(g, 'fizz', { x: it.x });
      } else if (it.kind === 'wrench') {
        g.stun = STUN;
        g.combo = 0;
        event(g, 'bonk', { x: it.x });
      } else {
        g.slip = Math.max(g.slip, SLIP);
        event(g, 'oil', { x: it.x });
      }
      continue;
    }
    if (it.y >= FLOOR) {
      it.done = true;
      if (it.hazard) {
        if (it.kind === 'oil') g.puddles.push({ x: it.x, until: g.t + PUDDLE.life });
        event(g, 'land', { kind: it.kind, x: it.x });
        it.gone = true;
        continue;
      }
      g.missed++;
      if (R.miss === 'heart' && g.safe <= 0) {
        g.hearts--;
        g.safe = SAFE * 0.6;
        g.combo = 0;
        event(g, 'miss', { x: it.x, heart: true });
      } else {
        if (R.miss !== 'none') g.combo = 0;
        event(g, 'miss', { x: it.x, heart: false, broke: R.miss !== 'none' });
      }
      it.gone = true;
    }
  }
  g.items = g.items.filter((it) => !it.gone);

  if (g.hearts <= 0) {
    g.hearts = 0;
    g.status = 'over';
    event(g, 'over');
    return g;
  }
  // A wave is over when everything planned has fallen and landed.
  if (!g.gap && !g.queue.length && !g.items.length) {
    if (g.wave + 1 >= waves(g)) {
      g.status = 'won';
      event(g, 'won');
    } else {
      g.wave++;
      g.gap = WAVE_BREAK;
      event(g, 'break', { wave: g.wave });
    }
  }
  return g;
}

// The time (s) until a falling thing reaches the bin's rim.
export const landIn = (it) => (CATCH_Y - it.y) / it.vy;

// An autopilot for tests: heads for the next part it can still reach,
// and steps aside from a wrench or spark about to land on it.
export function botInput(g) {
  if (g.status === 'ready') return { go: true };
  const R = rulesOf(g);
  const live = g.items.filter((it) => !it.done && it.y < CATCH_Y);
  const parts = live.filter((it) => !it.hazard).sort((a, b) => landIn(a) - landIn(b));
  let target = g.x;
  for (const it of parts) {
    if (Math.abs(it.x - g.x) - R.bin * 0.6 <= R.pet * 0.95 * landIn(it)) {
      target = it.x;
      break;
    }
  }
  const bad = live.filter((it) => it.hazard && landIn(it) < 0.5);
  for (const h of bad) {
    const clear = R.bin + ITEM_R + 2.5;
    // Where the pet will be when it lands, heading for the target.
    const t = landIn(h);
    const at = g.x + Math.max(-R.pet * t, Math.min(R.pet * t, target - g.x));
    if (Math.abs(h.x - at) < clear) {
      const left = h.x - clear - 1.5;
      const right = h.x + clear + 1.5;
      const pick = left < R.bin ? right : right > W - R.bin ? left : Math.abs(left - g.x) < Math.abs(right - g.x) ? left : right;
      target = pick;
    }
  }
  return { target };
}
