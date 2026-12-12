// Nine Men's Morris for #arcade: 24 points on three squares joined at their
// middles. Nine pieces each. First take turns placing them on empty points;
// once all are placed, move one of yours along a line to an empty point
// next to it. Down to three pieces, yours can fly to any empty point. Three
// of yours in a line (a mill) lets you take one of the other side's pieces
// (not one in a mill, unless all of theirs are). You lose when you're down
// to two pieces, or can't move. A draw after 50 moves each with nothing
// taken (once both sides have placed everything), or when both agree.
//
// Points, row by row:  0 · · 1 · · 2 / 3 · 4 · 5 / 6 7 8 / 9 10 11 · 12 13 14
// / 15 16 17 / 18 · 19 · 20 / 21 · · 22 · · 23.
// State: b (24 marks: '.', x for the first side, o the second), hand (pieces
// still to place [first, second]), turn, remove (the side to move has made a
// mill and takes a piece now), last ([from, to]; from is -1 for a piece
// placed), took (the point a piece was just taken from, or -1), quiet, ply.
// Moves: "5" places on point 5, "3-4" moves (or flies), "x9" takes the piece on 9.

import { secureRandom } from './rng.js';
import { bestMove, pickOf } from './boardSearch.js';

export const NAME = 'Nine Men’s Morris';
export const SIDES = ['Red', 'Blue'];
export const COLOR_WORDS = { red: 0, blue: 1, first: 0, second: 1 };
export const DRAWS = true;
export const QUIET_LIMIT = 100;
export const MAX_PLY = 600;
const MARK = ['x', 'o'];
export const ADJ = [
  [1, 9], [0, 2, 4], [1, 14], [4, 10], [1, 3, 5, 7], [4, 13], [7, 11], [4, 6, 8], [7, 12],
  [0, 10, 21], [3, 9, 11, 18], [6, 10, 15], [8, 13, 17], [5, 12, 14, 20], [2, 13, 23],
  [11, 16], [15, 17, 19], [12, 16], [10, 19], [16, 18, 20, 22], [13, 19], [9, 22], [19, 21, 23], [14, 22],
];
export const MILLS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];
// Where each point is drawn, on a 7×7 grid: [column, row].
export const XY = [
  [0, 0], [3, 0], [6, 0], [1, 1], [3, 1], [5, 1], [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3], [2, 4], [3, 4], [4, 4],
  [1, 5], [3, 5], [5, 5], [0, 6], [3, 6], [6, 6],
];

export function init() {
  return { b: '.'.repeat(24), hand: [9, 9], turn: 0, remove: false, last: [], took: -1, quiet: 0, ply: 0 };
}
export const countOf = (b, side) => [...b].filter((c) => c === MARK[side]).length;
export const inMill = (b, i) => b[i] !== '.' && MILLS.some((l) => l.includes(i) && l.every((j) => b[j] === b[i]));
const removable = (b, side) => {
  // The other side's pieces this side may take.
  const them = MARK[1 - side];
  const all = [];
  for (let i = 0; i < 24; i++) if (b[i] === them) all.push(i);
  const free = all.filter((i) => !inMill(b, i));
  return free.length ? free : all;
};
function movesFor(st, side) {
  const b = st.b;
  if (st.remove) return removable(b, side).map((i) => `x${i}`);
  const out = [];
  if (st.hand[side] > 0) {
    for (let i = 0; i < 24; i++) if (b[i] === '.') out.push(String(i));
    return out;
  }
  const fly = countOf(b, side) === 3;
  for (let i = 0; i < 24; i++) {
    if (b[i] !== MARK[side]) continue;
    const to = fly ? [...Array(24).keys()].filter((j) => b[j] === '.') : ADJ[i].filter((j) => b[j] === '.');
    for (const j of to) out.push(`${i}-${j}`);
  }
  return out;
}
export const moves = (st) => movesFor(st, st.turn);
const put = (b, i, ch) => b.slice(0, i) + ch + b.slice(i + 1);

export function apply(st, mv) {
  const m = String(mv);
  if (!moves(st).includes(m)) return { error: st.remove ? 'Pick one of their pieces to take.' : 'That move isn’t allowed.' };
  const side = st.turn;
  const hand = [...st.hand];
  let b = st.b;
  if (st.remove) {
    const i = +m.slice(1);
    b = put(b, i, '.');
    return pass({ ...st, b, hand, remove: false, took: i, quiet: 0, ply: st.ply + 1 }, side);
  }
  let to;
  let from = -1;
  if (m.includes('-')) {
    [from, to] = m.split('-').map(Number);
    b = put(put(b, from, '.'), to, MARK[side]);
  } else {
    to = +m;
    b = put(b, to, MARK[side]);
    hand[side]--;
  }
  const moving = !st.hand[0] && !st.hand[1];
  const base = { ...st, b, hand, last: [from, to], took: -1, quiet: moving ? st.quiet + 1 : 0, ply: st.ply + 1 };
  // A mill: take a piece now (same turn), if there's one to take.
  if (inMill(b, to) && removable(b, side).length) return { state: { ...base, remove: true }, over: null };
  return pass({ ...base, remove: false }, side);
}
function pass(s, side) {
  const state = { ...s, turn: 1 - side };
  return { state, over: outcome(state) };
}
export function outcome(st) {
  const side = st.turn;
  if (!st.hand[side] && countOf(st.b, side) < 3) return { winner: 1 - side, how: 'fewer' };
  if (!movesFor(st, side).length) return { winner: 1 - side, how: 'blocked' };
  if (st.quiet >= QUIET_LIMIT) return { winner: null, how: 'quiet' };
  if (st.ply >= MAX_PLY) return { winner: null, how: 'long' };
  return null;
}

// ---------- Trotbot ----------
function score(st, root) {
  const mine = countOf(st.b, root) + st.hand[root];
  const theirs = countOf(st.b, 1 - root) + st.hand[1 - root];
  let mills = 0;
  for (const l of MILLS) {
    const marks = l.map((j) => st.b[j]);
    if (marks.every((c) => c === MARK[root])) mills++;
    else if (marks.every((c) => c === MARK[1 - root])) mills--;
    // Two in a line with the third open: a mill on the way.
    const two = (s) => marks.filter((c) => c === MARK[s]).length === 2 && marks.includes('.');
    if (two(root)) mills += 0.4;
    if (two(1 - root)) mills -= 0.5;
  }
  const mob = movesFor({ ...st, remove: false }, root).length - movesFor({ ...st, remove: false }, 1 - root).length;
  const removing = st.remove ? (st.turn === root ? 80 : -80) : 0;
  return (mine - theirs) * 100 + mills * 25 + mob * 3 + removing;
}
export const BOT_LEVELS = ['easy', 'medium', 'hard'];
const LEVEL = {
  easy: { depth: 1, noise: 40, slip: 0.25, max: 2000 },
  medium: { depth: 2, noise: 10, slip: 0.03, max: 10000 },
  hard: { depth: 4, noise: 0, slip: 0, max: 50000 },
};
export function bot(st, level = 'medium', rng = secureRandom) {
  const list = moves(st);
  if (!list.length) return null;
  if (level === 'easy' && rng() < 0.1) return pickOf(rng, list);
  return bestMove({ moves, apply }, st, { ...(LEVEL[level] || LEVEL.medium), score }, rng);
}
export const botTakesDraw = (st, side) => score(st, side) <= -80;
