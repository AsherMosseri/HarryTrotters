// Reversi for #arcade: an 8×8 board, four discs in the middle to start,
// Dark first. Place a disc so it closes a straight line (across, down or
// diagonal) of the other side's discs between it and one of yours; those
// all turn over. If you can't do that anywhere, your turn is passed for you.
// When neither side can move, the side with more discs wins (the same
// number is a draw).
//
// State: b, 64 squares, row 0 at the top ('.' empty, x Dark, o Light);
// turn; passed (the side whose turn was just skipped, or -1); last (the
// square just played, or -1); flipped (the squares it turned over); ply.
// Moves are square numbers.

import { secureRandom } from './rng.js';
import { bestMove, pickOf } from './boardSearch.js';

export const NAME = 'Reversi';
export const SIDES = ['Dark', 'Light'];
export const COLOR_WORDS = { dark: 0, black: 0, light: 1, white: 1 };
export const DRAWS = false;
const MARK = ['x', 'o'];
const DIRS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export function init() {
  const b = [...'.'.repeat(64)];
  b[27] = 'o';
  b[36] = 'o';
  b[28] = 'x';
  b[35] = 'x';
  return { b: b.join(''), turn: 0, passed: -1, last: -1, flipped: [], ply: 0 };
}

// The discs a disc at i would turn over for `side`.
export function flipsAt(b, i, side) {
  if (b[i] !== '.') return [];
  const me = MARK[side];
  const them = MARK[1 - side];
  const r0 = i >> 3;
  const c0 = i & 7;
  const out = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = r0 + dr;
    let c = c0 + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === them) {
      line.push(r * 8 + c);
      r += dr;
      c += dc;
    }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === me) out.push(...line);
  }
  return out;
}
const movesFor = (b, side) => {
  const out = [];
  for (let i = 0; i < 64; i++) if (b[i] === '.' && flipsAt(b, i, side).length) out.push(String(i));
  return out;
};
export const moves = (st) => movesFor(st.b, st.turn);

export function count(b) {
  let x = 0;
  let o = 0;
  for (const ch of b) {
    if (ch === 'x') x++;
    else if (ch === 'o') o++;
  }
  return [x, o];
}

export function apply(st, mv) {
  const m = String(mv);
  if (!/^\d+$/.test(m)) return { error: 'Pick a square.' };
  const i = +m;
  const side = st.turn;
  const flips = i >= 0 && i < 64 ? flipsAt(st.b, i, side) : [];
  if (!flips.length) return { error: 'That square doesn’t turn any discs over.' };
  const b = [...st.b];
  b[i] = MARK[side];
  for (const f of flips) b[f] = MARK[side];
  const nb = b.join('');
  const base = { b: nb, last: i, flipped: flips, ply: st.ply + 1 };
  if (movesFor(nb, 1 - side).length) return { state: { ...base, turn: 1 - side, passed: -1 }, over: null };
  if (movesFor(nb, side).length) return { state: { ...base, turn: side, passed: 1 - side }, over: null };
  const [x, o] = count(nb);
  const state = { ...base, turn: 1 - side, passed: -1 };
  return { state, over: { winner: x === o ? null : x > o ? 0 : 1, how: 'count' } };
}

// ---------- Trotbot ----------
// Corners are gold, the squares next to them are dangerous, edges are good.
const W = [
  120, -20, 20, 5, 5, 20, -20, 120,
  -20, -40, -5, -5, -5, -5, -40, -20,
  20, -5, 15, 3, 3, 15, -5, 20,
  5, -5, 3, 3, 3, 3, -5, 5,
  5, -5, 3, 3, 3, 3, -5, 5,
  20, -5, 15, 3, 3, 15, -5, 20,
  -20, -40, -5, -5, -5, -5, -40, -20,
  120, -20, 20, 5, 5, 20, -20, 120,
];
function score(st, root) {
  const me = MARK[root];
  let v = 0;
  let empty = 0;
  for (let i = 0; i < 64; i++) {
    const ch = st.b[i];
    if (ch === '.') empty++;
    else v += ch === me ? W[i] : -W[i];
  }
  const mob = movesFor(st.b, root).length - movesFor(st.b, 1 - root).length;
  const [x, o] = count(st.b);
  const discs = root === 0 ? x - o : o - x;
  return v + mob * 8 + (empty < 12 ? discs * 10 : 0);
}
const order = (st, list) => [...list].sort((a, b) => W[+b] - W[+a]);
export const BOT_LEVELS = ['easy', 'medium', 'hard'];
const LEVEL = {
  easy: { depth: 1, noise: 40, slip: 0.3, max: 1000 },
  medium: { depth: 2, noise: 8, slip: 0.03, max: 8000 },
  hard: { depth: 4, noise: 0, slip: 0, max: 40000 },
};
export function bot(st, level = 'medium', rng = secureRandom) {
  const list = moves(st);
  if (!list.length) return null;
  if (level === 'easy' && rng() < 0.15) return pickOf(rng, list);
  return bestMove({ moves, apply }, st, { ...(LEVEL[level] || LEVEL.medium), order, score }, rng);
}
