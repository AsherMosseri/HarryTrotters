// Checkers (American rules) for #arcade: an 8×8 board, pieces on the dark
// squares. Dark moves first. Pieces move diagonally forward one square; a
// piece that reaches the far row is crowned a king, which moves forward and
// back (one square, not flying). Jumping is a must: if you can take, you
// take; a piece that has just jumped keeps jumping while it can (each jump
// is its own tap, and the turn stays yours), unless it was just crowned,
// which ends the turn. You lose with no pieces or no moves. A draw after 40
// moves each with only kings moving and nothing taken.
//
// The state (all Firestore-safe): b, 64 squares, row 0 at the top ('.'
// empty, x/X Dark's piece/king, o/O Light's); turn 0 (Dark) or 1 (Light);
// chain, the square of a piece that must keep jumping (-1 for none); quiet,
// moves in a row with no capture and no plain piece moving; ply; last, the
// squares the last turn's piece went through; took, the squares it emptied.
// Moves are "from-to" square numbers (one step or one jump).

import { secureRandom } from './rng.js';
import { bestMove, pickOf } from './boardSearch.js';

export const NAME = 'Checkers';
export const SIDES = ['Dark', 'Light'];
export const COLOR_WORDS = { dark: 0, black: 0, red: 0, light: 1, white: 1 };
export const DRAWS = true;
export const QUIET_LIMIT = 80; // 40 moves each
export const MAX_PLY = 600;

const own = (p, side) => (side === 0 ? p === 'x' || p === 'X' : p === 'o' || p === 'O');
const isKing = (p) => p === 'X' || p === 'O';
const rc = (i) => [i >> 3, i & 7];
const at = (r, c) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1);
export const isDark = (i) => ((i >> 3) + (i & 7)) % 2 === 1;

export function init() {
  let b = '';
  for (let i = 0; i < 64; i++) b += !isDark(i) ? '.' : i < 24 ? 'o' : i >= 40 ? 'x' : '.';
  return { b, turn: 0, chain: -1, quiet: 0, ply: 0, last: [], took: [] };
}

function dirs(p) {
  if (isKing(p)) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  return p === 'x' ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
}
function jumpsFrom(b, i, side) {
  const p = b[i];
  const [r, c] = rc(i);
  const out = [];
  for (const [dr, dc] of dirs(p)) {
    const mid = at(r + dr, c + dc);
    const to = at(r + 2 * dr, c + 2 * dc);
    if (to >= 0 && b[to] === '.' && b[mid] !== '.' && !own(b[mid], side)) out.push(`${i}-${to}`);
  }
  return out;
}
function stepsFrom(b, i) {
  const [r, c] = rc(i);
  const out = [];
  for (const [dr, dc] of dirs(b[i])) {
    const to = at(r + dr, c + dc);
    if (to >= 0 && b[to] === '.') out.push(`${i}-${to}`);
  }
  return out;
}
// Every legal move for the side to move.
export function moves(st) {
  const side = st.turn;
  if (st.chain >= 0) return jumpsFrom(st.b, st.chain, side);
  const jumps = [];
  for (let i = 0; i < 64; i++) if (own(st.b[i], side)) jumps.push(...jumpsFrom(st.b, i, side));
  if (jumps.length) return jumps;
  const steps = [];
  for (let i = 0; i < 64; i++) if (own(st.b[i], side)) steps.push(...stepsFrom(st.b, i));
  return steps;
}
const put = (b, i, ch) => b.slice(0, i) + ch + b.slice(i + 1);

// One move: { error } or { state, over } (over: null, or { winner, how }).
export function apply(st, mv) {
  const m = String(mv);
  if (!moves(st).includes(m)) return { error: 'That move isn’t allowed.' };
  const [from, to] = m.split('-').map(Number);
  const side = st.turn;
  let p = st.b[from];
  let b = put(put(st.b, from, '.'), to, p);
  const jump = Math.abs((to >> 3) - (from >> 3)) === 2;
  const took = st.chain >= 0 ? [...st.took] : [];
  if (jump) {
    const mid = (from + to) / 2;
    b = put(b, mid, '.');
    took.push(mid);
  }
  const lastRow = side === 0 ? 0 : 7;
  let crowned = false;
  if (!isKing(p) && to >> 3 === lastRow) {
    p = p.toUpperCase();
    b = put(b, to, p);
    crowned = true;
  }
  const path = st.chain >= 0 ? [...st.last, to] : [from, to];
  const quiet = jump || !isKing(st.b[from]) ? 0 : st.quiet + 1;
  const base = { b, quiet, ply: st.ply + 1, last: path, took };
  // A jump that can go on (and wasn't just crowned): same piece, same turn.
  if (jump && !crowned && jumpsFrom(b, to, side).length) return { state: { ...base, turn: side, chain: to }, over: null };
  const state = { ...base, turn: 1 - side, chain: -1 };
  return { state, over: outcome(state) };
}

// Is the game over now (the side to move has nothing, or the draw rules)?
export function outcome(st) {
  if (!moves(st).length) {
    const any = [...st.b].some((p) => own(p, st.turn));
    return { winner: 1 - st.turn, how: any ? 'blocked' : 'taken' };
  }
  if (st.quiet >= QUIET_LIMIT) return { winner: null, how: 'quiet' };
  if (st.ply >= MAX_PLY) return { winner: null, how: 'long' };
  return null;
}

// How many pieces and kings each side has: [[men, kings], [men, kings]].
export function counts(b) {
  const n = [
    [0, 0],
    [0, 0],
  ];
  for (const p of b) {
    if (p === 'x') n[0][0]++;
    else if (p === 'X') n[0][1]++;
    else if (p === 'o') n[1][0]++;
    else if (p === 'O') n[1][1]++;
  }
  return n;
}

// ---------- Trotbot ----------
function score(st, root) {
  let v = 0;
  for (let i = 0; i < 64; i++) {
    const p = st.b[i];
    if (p === '.') continue;
    const side = p === 'x' || p === 'X' ? 0 : 1;
    const r = i >> 3;
    const c = i & 7;
    let s = isKing(p) ? 165 : 100;
    if (!isKing(p)) {
      s += (side === 0 ? 7 - r : r) * 3; // closer to crowning
      if ((side === 0 && r === 7) || (side === 1 && r === 0)) s += 8; // the back row guards
    } else s += 6 - Math.abs(3.5 - r) - Math.abs(3.5 - c);
    if (c === 0 || c === 7) s -= 3;
    v += side === root ? s : -s;
  }
  return v;
}
export const BOT_LEVELS = ['easy', 'medium', 'hard'];
const LEVEL = {
  easy: { depth: 1, noise: 50, slip: 0.25, max: 2000 },
  medium: { depth: 4, noise: 12, slip: 0.03, max: 15000 },
  hard: { depth: 7, noise: 0, slip: 0, max: 60000 },
};
export function bot(st, level = 'medium', rng = secureRandom) {
  const list = moves(st);
  if (!list.length) return null;
  if (level === 'easy' && rng() < 0.1) return pickOf(rng, list);
  return bestMove({ moves, apply }, st, { ...(LEVEL[level] || LEVEL.medium), score }, rng);
}
// Trotbot takes a draw when it's behind.
export const botTakesDraw = (st, side) => score(st, side) <= -60;

// For the board on screen: { from: [to, …] } for the side to move.
export function movesBySquare(st) {
  const out = {};
  for (const m of moves(st)) {
    const [f, t] = m.split('-').map(Number);
    (out[f] ||= []).push(t);
  }
  return out;
}
