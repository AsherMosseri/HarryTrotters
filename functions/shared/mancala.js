// Mancala (Kalah rules) for #arcade: six pits each and a store, four seeds
// in every pit to start. Pick up all the seeds in one of your pits and sow
// them one by one, counterclockwise, into the pits after it and your own
// store (never the other side's store). Last seed in your store: go again.
// Last seed in an empty pit of yours, with seeds across from it: you take
// both (that seed and everything across) into your store. When one side's
// pits are all empty, each side keeps the seeds left on its own side, and
// the bigger store wins (the same is a draw).
//
// State: pits (14 numbers: 0–5 are the first side's pits, 6 its store,
// 7–12 the second side's pits, 13 its store), turn, last (where the last
// seed landed, or -1), from (the pit just played, or -1), took (the pit
// across that was captured, or -1), again (the last move earned another
// turn), ply. Moves are "0"–"5": which of your own pits, left to right
// from your side.

import { secureRandom } from './rng.js';
import { bestMove, pickOf } from './boardSearch.js';

export const NAME = 'Mancala';
export const SIDES = ['South', 'North'];
export const COLOR_WORDS = { first: 0, south: 0, second: 1, north: 1 };
export const DRAWS = false;
export const SEEDS = 4;
export const store = (side) => side * 7 + 6;
export const pitOf = (side, k) => side * 7 + k;

export function init() {
  const pits = Array(14).fill(SEEDS);
  pits[6] = 0;
  pits[13] = 0;
  return { pits, turn: 0, last: -1, from: -1, took: -1, again: false, ply: 0 };
}
export const moves = (st) => {
  const out = [];
  for (let k = 0; k < 6; k++) if (st.pits[pitOf(st.turn, k)] > 0) out.push(String(k));
  return out;
};
const sideEmpty = (pits, side) => pits.slice(side * 7, side * 7 + 6).every((n) => n === 0);

export function apply(st, mv) {
  const m = String(mv);
  if (!/^[0-5]$/.test(m)) return { error: 'Pick one of your pits.' };
  const side = st.turn;
  const from = pitOf(side, +m);
  const pits = [...st.pits];
  let seeds = pits[from];
  if (!seeds) return { error: 'That pit is empty.' };
  pits[from] = 0;
  let j = from;
  const skip = store(1 - side);
  while (seeds > 0) {
    j = (j + 1) % 14;
    if (j === skip) continue;
    pits[j]++;
    seeds--;
  }
  let took = -1;
  const mine = j >= side * 7 && j < side * 7 + 6;
  if (mine && pits[j] === 1 && pits[12 - j] > 0) {
    took = 12 - j;
    pits[store(side)] += pits[took] + 1;
    pits[j] = 0;
    pits[took] = 0;
  }
  const again = j === store(side);
  const base = { pits, last: j, from, took, again, ply: st.ply + 1 };
  if (sideEmpty(pits, 0) || sideEmpty(pits, 1)) {
    for (const s of [0, 1])
      for (let k = 0; k < 6; k++) {
        pits[store(s)] += pits[pitOf(s, k)];
        pits[pitOf(s, k)] = 0;
      }
    const a = pits[6];
    const b = pits[13];
    return { state: { ...base, turn: 1 - side, again: false }, over: { winner: a === b ? null : a > b ? 0 : 1, how: 'count' } };
  }
  return { state: { ...base, turn: again ? side : 1 - side }, over: null };
}

// ---------- Trotbot ----------
const score = (st, root) => {
  const p = st.pits;
  const mine = p[store(root)] - p[store(1 - root)];
  const side = (s) => p.slice(s * 7, s * 7 + 6).reduce((t, n) => t + n, 0);
  return mine * 10 + (side(root) - side(1 - root));
};
export const BOT_LEVELS = ['easy', 'medium', 'hard'];
const LEVEL = {
  easy: { depth: 1, noise: 15, slip: 0.3, max: 500 },
  medium: { depth: 4, noise: 4, slip: 0.03, max: 10000 },
  hard: { depth: 8, noise: 0, slip: 0, max: 80000 },
};
export function bot(st, level = 'medium', rng = secureRandom) {
  const list = moves(st);
  if (!list.length) return null;
  if (level === 'easy' && rng() < 0.15) return pickOf(rng, list);
  return bestMove({ moves, apply }, st, { ...(LEVEL[level] || LEVEL.medium), score }, rng);
}
