// Five in a row for #arcade: a 15×15 board, Black first. Take turns placing
// a stone on any empty point; five or more of yours in a straight line
// (across, down or diagonal) wins. A full board is a draw. Moving first is
// a real advantage in this game, so a rematch swaps who goes first.
//
// State: b (225 points, row 0 at the top: '.', x Black, o White), turn,
// last (the point just played, or -1), line (the winning points at the
// end), ply. Moves are point numbers.

import { secureRandom } from './rng.js';
import { pickOf } from './boardSearch.js';

export const NAME = 'Five in a row';
export const SIDES = ['Black', 'White'];
export const COLOR_WORDS = { black: 0, white: 1, first: 0, second: 1 };
export const DRAWS = false;
export const SIZE = 15;
const CELLS = SIZE * SIZE;
const MARK = ['x', 'o'];
const DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function init() {
  return { b: '.'.repeat(CELLS), turn: 0, last: -1, line: [], ply: 0 };
}
export const moves = (st) => {
  const out = [];
  for (let i = 0; i < CELLS; i++) if (st.b[i] === '.') out.push(String(i));
  return out;
};

// The line of five or more through i (or null).
export function lineAt(b, i) {
  const me = b[i];
  if (me === '.') return null;
  const r0 = Math.floor(i / SIZE);
  const c0 = i % SIZE;
  for (const [dr, dc] of DIRS) {
    const cells = [i];
    for (const s of [1, -1]) {
      let r = r0 + dr * s;
      let c = c0 + dc * s;
      while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && b[r * SIZE + c] === me) {
        cells.push(r * SIZE + c);
        r += dr * s;
        c += dc * s;
      }
    }
    if (cells.length >= 5) return cells.sort((a, b2) => a - b2);
  }
  return null;
}

export function apply(st, mv) {
  const m = String(mv);
  if (!/^\d+$/.test(m) || +m >= CELLS) return { error: 'Pick a point.' };
  const i = +m;
  if (st.b[i] !== '.') return { error: 'That point is taken.' };
  const side = st.turn;
  const b = st.b.slice(0, i) + MARK[side] + st.b.slice(i + 1);
  const line = lineAt(b, i);
  const state = { b, turn: 1 - side, last: i, line: line || [], ply: st.ply + 1 };
  if (line) return { state, over: { winner: side, how: 'line' } };
  if (!b.includes('.')) return { state, over: { winner: null, how: 'full' } };
  return { state, over: null };
}

// ---------- Trotbot ----------
// Each empty point near the stones is scored by the lines it would make for
// Trotbot (attack) and the lines it would stop (defense).
const VAL = { 5: 1e7, '4o': 2e5, '4c': 2e4, '3o': 1e4, '3c': 800, '2o': 400, '2c': 60, '1o': 12, '1c': 2 };
function lineValue(b, i, mark) {
  const r0 = Math.floor(i / SIZE);
  const c0 = i % SIZE;
  let total = 0;
  for (const [dr, dc] of DIRS) {
    let n = 1;
    let open = 0;
    for (const s of [1, -1]) {
      let r = r0 + dr * s;
      let c = c0 + dc * s;
      while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && b[r * SIZE + c] === mark) {
        n++;
        r += dr * s;
        c += dc * s;
      }
      if (r >= 0 && r < SIZE && c >= 0 && c < SIZE && b[r * SIZE + c] === '.') open++;
    }
    if (n >= 5) total += VAL[5];
    else if (open) total += VAL[`${n}${open === 2 ? 'o' : 'c'}`] || 0;
  }
  return total;
}
function candidates(b) {
  const out = [];
  let any = false;
  for (let i = 0; i < CELLS; i++) {
    if (b[i] !== '.') {
      any = true;
      continue;
    }
    const r = Math.floor(i / SIZE);
    const c = i % SIZE;
    let near = false;
    for (let dr = -2; dr <= 2 && !near; dr++)
      for (let dc = -2; dc <= 2 && !near; dc++) {
        const y = r + dr;
        const x = c + dc;
        if (y >= 0 && y < SIZE && x >= 0 && x < SIZE && b[y * SIZE + x] !== '.') near = true;
      }
    if (near) out.push(i);
  }
  return any ? out : [Math.floor(CELLS / 2)];
}
export const BOT_LEVELS = ['easy', 'medium', 'hard'];
const LEVEL = {
  easy: { defend: 0.6, noise: 0.6, top: 6 },
  medium: { defend: 0.85, noise: 0.15, top: 3 },
  hard: { defend: 0.95, noise: 0, top: 1 },
};
export function bot(st, level = 'medium', rng = secureRandom) {
  const L = LEVEL[level] || LEVEL.medium;
  const me = MARK[st.turn];
  const them = MARK[1 - st.turn];
  const list = candidates(st.b);
  if (!list.length) return null;
  const scored = list.map((i) => {
    const a = lineValue(st.b, i, me);
    const d = lineValue(st.b, i, them);
    // Winning now beats everything; stopping their five comes next.
    const v = a >= VAL[5] ? 1e9 : d >= VAL[5] ? 5e8 : a + d * L.defend;
    return { i, v: v * (1 + (L.noise ? (rng() * 2 - 1) * L.noise : 0)), sure: a >= VAL[5] || d >= VAL[5] };
  });
  scored.sort((x, y) => y.v - x.v);
  // Easy misses one now and then (so it can be beaten).
  if (scored[0].sure && !(level === 'easy' && rng() < 0.3)) return String(scored[0].i);
  return String(pickOf(rng, scored.slice(0, L.top)).i);
}
