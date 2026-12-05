// Pet Catch (3.6): the rules the game (src/petgames/catch.js) and the
// server's score checks (shared/petgames.js) share.
//
// Your pet runs along the pit floor with a parts bin and catches what falls:
// bolts, gears, wheels and batteries (points by kind, a rare golden gear is
// a bonus), and dodges what it shouldn't: a dropped wrench (dizzy for a
// moment), an oil drip (a slippery puddle) and sparks (a heart each). Three
// hearts. A catch streak (combo) multiplies the points, up to ×4.
//
// A difficulty is CATCH_WAVES waves; Infinite is endless waves that ramp.
// Each difficulty (CATCH_MODES): pet: run speed (the world is 100 wide);
// fall: how fast things fall; rate: things a second in the first wave, and
// rateUp more each wave; hazard: the share that are hazards; spark: the share
// of hazards that are sparks; gold: the share of parts that are golden;
// bin: half the bin's width; miss: what a missed part costs ('none', 'combo'
// or 'heart'); fake (3.9, Nightmare): the share of hazards that are fake
// golden gears (they look like gold; catching one is a zap, a heart).
import { DIFFS, INFINITE, modeOr } from './petModes.js';

export const CATCH_MODES = {
  easy: { pet: 88, fall: 34, rate: 0.85, rateUp: 0.1, hazard: 0.1, spark: 0.25, gold: 0.05, bin: 9.5, miss: 'none', fake: 0 },
  normal: { pet: 94, fall: 42, rate: 1.05, rateUp: 0.11, hazard: 0.16, spark: 0.3, gold: 0.045, bin: 8.5, miss: 'combo', fake: 0 },
  hard: { pet: 100, fall: 50, rate: 1.25, rateUp: 0.12, hazard: 0.21, spark: 0.35, gold: 0.04, bin: 8, miss: 'combo', fake: 0 },
  harder: { pet: 106, fall: 58, rate: 1.45, rateUp: 0.13, hazard: 0.25, spark: 0.38, gold: 0.035, bin: 7.5, miss: 'heart', fake: 0 },
  wayharder: { pet: 112, fall: 66, rate: 1.65, rateUp: 0.14, hazard: 0.29, spark: 0.42, gold: 0.03, bin: 7, miss: 'heart', fake: 0 },
  impossible: { pet: 118, fall: 76, rate: 1.9, rateUp: 0.15, hazard: 0.33, spark: 0.46, gold: 0.03, bin: 6.5, miss: 'heart', fake: 0 },
  nightmare: { pet: 130, fall: 100, rate: 2.4, rateUp: 0.16, hazard: 0.38, spark: 0.5, gold: 0.03, bin: 5.2, miss: 'heart', fake: 0.3 },
};
export const CATCH_WAVES = 6;
export const WAVE_LEN = 10; // seconds of falling things a wave
export const WAVE_BREAK = 2.5; // seconds between waves
export const HEARTS = 3;
// Points for each kind of part; a streak multiplies them (×1 to ×4).
export const PART_POINTS = { bolt: 5, gear: 10, wheel: 15, battery: 20, golden: 50 };
export const PARTS = ['bolt', 'gear', 'wheel', 'battery'];
export const HAZARDS = ['wrench', 'oil', 'spark', 'fake'];
export const COMBO_STEP = 8; // catches for each step up in the multiplier
export const MULT_MAX = 4;
export const multOf = (combo) => Math.min(MULT_MAX, 1 + Math.floor(combo / COMBO_STEP));

// Infinite: wave k is at tier k × CATCH_INF_PER_WAVE (0 Easy … 5 Impossible,
// 6 Nightmare), then on past Nightmare up to CATCH_INF_TOP.
export const CATCH_INF_PER_WAVE = 0.6;
export const CATCH_INF_TOP = 9;
const NUMS = ['pet', 'fall', 'rate', 'rateUp', 'hazard', 'spark', 'gold', 'bin', 'fake'];

// The rules for a mode in wave k (0 is the first): the table's numbers,
// plus rateNow (things a second in this wave).
export function catchRules(mode, wave = 0) {
  const m = modeOr(mode);
  if (m === INFINITE) {
    const t = Math.min(CATCH_INF_TOP, wave * CATCH_INF_PER_WAVE);
    const last = DIFFS.length - 1;
    if (t >= last) {
      const r = CATCH_MODES[DIFFS[last]];
      const f = t - last;
      return { ...r, fall: r.fall + 4 * f, rateNow: r.rate * (1 + 0.12 * f), hazard: Math.min(0.45, r.hazard + 0.02 * f), miss: 'heart', tier: t };
    }
    const i = Math.floor(t);
    const f = t - i;
    const a = CATCH_MODES[DIFFS[i]];
    const b = CATCH_MODES[DIFFS[i + 1]];
    const out = {};
    for (const k of NUMS) out[k] = a[k] + (b[k] - a[k]) * f;
    return { ...out, miss: t < 1 ? 'none' : t < 3 ? 'combo' : 'heart', rateNow: out.rate, tier: t };
  }
  const r = CATCH_MODES[m];
  return { ...r, rateNow: r.rate * (1 + r.rateUp * wave), tier: DIFFS.indexOf(m) };
}

// The most things a second a mode ever drops (its last wave, or Infinite's top).
export function catchPeakRate(mode) {
  const m = modeOr(mode);
  if (m === INFINITE) return catchRules(INFINITE, Math.ceil(CATCH_INF_TOP / CATCH_INF_PER_WAVE) + 1).rateNow;
  return catchRules(m, CATCH_WAVES - 1).rateNow;
}
// The most points a run of `ms` can score at a mode: every thing a golden
// gear at ×4, with room. A difficulty's run is also at most its waves long.
const RUN_SEC = CATCH_WAVES * (WAVE_LEN + WAVE_BREAK) + 5;
export const CATCH_MAX = 999999;
export function catchMax(mode, ms) {
  const sec = mode === INFINITE ? ms / 1000 : Math.min(ms / 1000, RUN_SEC);
  return Math.min(CATCH_MAX, Math.floor((sec * catchPeakRate(mode) + 4) * PART_POINTS.golden * MULT_MAX));
}
