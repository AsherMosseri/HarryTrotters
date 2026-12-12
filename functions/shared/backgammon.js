// Backgammon for #arcade (standard rules, no doubling cube; a gammon counts
// as a normal win). Fifteen checkers each. White moves from point 24 down to
// point 1 and bears off past it; Black moves the other way. The server rolls
// the dice (secure randomness): to start, each side rolls one die (a tie
// rolls again) and the higher one starts, playing those two dice. Doubles
// play four times. A checker can't land where the other side has two or
// more; landing on one of theirs alone (a blot) sends it to the bar, and a
// checker on the bar has to come back in before anything else moves. Once
// all fifteen are in your home board you can bear off: exactly, or with a
// higher die from your farthest point. You have to use as many dice as you
// can, and the higher die when only one of them can be used. First to bear
// off all fifteen wins.
//
// The board is from White's side: points 1–24 are pts[0]–pts[23]; a positive
// count is White's checkers (side 0), negative Black's (side 1). White's
// home is points 1–6, Black's 19–24. bar [White's, Black's], off [White's,
// Black's]. dice: the dice still to play this turn; roll: the two that were
// rolled; turn; steps: the moves played this turn ("from:die"); passed: a
// side that rolled and couldn't move (-1 for none); first: the opening
// roll [White's die, Black's die]; prev, prevSide: the moves of the turn
// before and whose they were; ply.
// A move is one checker: "from:die" where from is a point number 1–24 or
// "bar" (the server works out where it lands). The turn passes by itself
// when the dice are used up or nothing more can move.

import { secureRandom } from './rng.js';
import { pickOf } from './boardSearch.js';

export const NAME = 'Backgammon';
export const SIDES = ['White', 'Black'];
export const COLOR_WORDS = { white: 0, black: 1 };
export const DRAWS = false;
const DIR = [-1, 1]; // White counts down, Black up
const own = (n, side) => (side === 0 ? n > 0 : n < 0);
const theirs = (n, side) => (side === 0 ? n < 0 : n > 0);
const die = (rng) => 1 + Math.floor(rng() * 6);
const diceOf = (a, b) => (a === b ? [a, a, a, a] : [a, b]);

export function init(rng = secureRandom) {
  const pts = Array(24).fill(0);
  // White: 2 on 24, 5 on 13, 3 on 8, 5 on 6. Black mirrored.
  pts[23] = 2;
  pts[12] = 5;
  pts[7] = 3;
  pts[5] = 5;
  pts[0] = -2;
  pts[11] = -5;
  pts[16] = -3;
  pts[18] = -5;
  let a = die(rng);
  let b = die(rng);
  for (let k = 0; k < 50 && a === b; k++) {
    a = die(rng);
    b = die(rng);
  }
  if (a === b) b = a === 6 ? 5 : a + 1;
  const turn = a > b ? 0 : 1;
  return { pts, bar: [0, 0], off: [0, 0], turn, dice: [a, b], roll: [a, b], first: [a, b], steps: [], passed: -1, prev: [], prevSide: -1, ply: 0 };
}

// ---------- single checker moves ----------
const allHome = (st, side) => {
  if (st.bar[side]) return false;
  for (let i = 0; i < 24; i++) {
    if (!own(st.pts[i], side)) continue;
    if (side === 0 ? i > 5 : i < 18) return false;
  }
  return true;
};
// Where a checker from `from` (an index 0–23, or 'bar') lands with `d`:
// an index, 'off', or null if it can't.
function target(st, side, from, d) {
  if (from === 'bar') {
    const to = side === 0 ? 24 - d : d - 1;
    return theirs(st.pts[to], side) && Math.abs(st.pts[to]) >= 2 ? null : to;
  }
  const to = from + DIR[side] * d;
  if (to < 0 || to > 23) {
    if (!allHome(st, side)) return null;
    const exact = side === 0 ? to === -1 : to === 24;
    if (exact) return 'off';
    // A higher die only from the farthest checker.
    for (let i = 0; i < 24; i++) {
      if (!own(st.pts[i], side)) continue;
      if (side === 0 ? i > from : i < from) return null;
    }
    return 'off';
  }
  return theirs(st.pts[to], side) && Math.abs(st.pts[to]) >= 2 ? null : to;
}
// Every single move with these dice (no look at what comes after).
function singles(st, side) {
  const out = [];
  const seen = new Set();
  for (const d of st.dice) {
    if (seen.has(d)) continue;
    seen.add(d);
    if (st.bar[side]) {
      if (target(st, side, 'bar', d) != null) out.push({ from: 'bar', d });
      continue;
    }
    for (let i = 0; i < 24; i++) if (own(st.pts[i], side) && target(st, side, i, d) != null) out.push({ from: i, d });
  }
  return out;
}
// One checker moved: the new state (dice not refilled, turn not passed).
function step(st, side, { from, d }) {
  const pts = [...st.pts];
  const bar = [...st.bar];
  const off = [...st.off];
  const to = target(st, side, from, d);
  const one = side === 0 ? 1 : -1;
  if (from === 'bar') bar[side]--;
  else pts[from] -= one;
  let hit = false;
  if (to === 'off') off[side]++;
  else {
    if (theirs(pts[to], side)) {
      // A blot: back to the bar.
      pts[to] = 0;
      bar[1 - side]++;
      hit = true;
    }
    pts[to] += one;
  }
  const dice = [...st.dice];
  dice.splice(dice.indexOf(d), 1);
  return { st: { ...st, pts, bar, off, dice }, to, hit };
}
const keyOf = (s) => `${s.pts.join(',')}|${s.bar}|${s.off}|${s.dice}`;
// The longest number of dice this side can still use, and which first moves
// lead to using that many (and the higher-die rule when only one can be).
function plan(st, side) {
  const memo = new Map();
  const depth = (s) => {
    if (!s.dice.length) return 0;
    const k = keyOf(s);
    if (memo.has(k)) return memo.get(k);
    let best = 0;
    for (const m of singles(s, side)) {
      best = Math.max(best, 1 + depth(step(s, side, m).st));
      if (best === s.dice.length) break;
    }
    memo.set(k, best);
    return best;
  };
  const most = depth(st);
  if (!most) return { most: 0, first: [] };
  let first = singles(st, side).filter((m) => 1 + depth(step(st, side, m).st) === most);
  // Two different dice and only one can be played: the higher one, if it can.
  if (most === 1 && st.dice.length === 2 && st.dice[0] !== st.dice[1]) {
    const hi = Math.max(...st.dice);
    if (first.some((m) => m.d === hi)) first = first.filter((m) => m.d === hi);
  }
  return { most, first };
}
const moveName = (m) => `${m.from === 'bar' ? 'bar' : m.from + 1}:${m.d}`;
export function moves(st) {
  return plan(st, st.turn).first.map(moveName);
}
// For the board: each checker that can move and where it lands ({ from: [{ to, d }] }; 'bar' and 'off' as words).
export function movesBySquare(st) {
  const out = {};
  for (const m of plan(st, st.turn).first) {
    const to = target(st, st.turn, m.from, m.d);
    const k = m.from === 'bar' ? 'bar' : String(m.from + 1);
    (out[k] ||= []).push({ to: to === 'off' ? 'off' : to + 1, d: m.d, move: moveName(m) });
  }
  return out;
}

// Start the next side's turn: a fresh roll; a side that can't move passes
// (and the roll goes over), at most a few times in a row.
function nextTurn(st, side, rng) {
  let s = { ...st, turn: 1 - side, steps: [], passed: -1, prev: st.steps || [], prevSide: side };
  for (let k = 0; k < 6; k++) {
    const a = die(rng);
    const b = die(rng);
    s = { ...s, dice: diceOf(a, b), roll: [a, b] };
    if (plan(s, s.turn).most) return s;
    s = { ...s, passed: s.turn, turn: 1 - s.turn, steps: [] };
  }
  return { ...s, dice: [] };
}

export function apply(st, mv, rng = secureRandom) {
  const m = String(mv);
  const side = st.turn;
  const p = plan(st, side);
  const pick = p.first.find((x) => moveName(x) === m);
  if (!pick) return { error: p.most ? 'That move isn’t allowed.' : 'There’s nothing to move.' };
  const r = step(st, side, pick);
  let s = { ...r.st, steps: [...(st.steps || []), m + (r.hit ? '*' : '')], passed: -1, ply: st.ply + 1, first: st.first || [] };
  if (s.off[side] >= 15) return { state: { ...s, dice: [] }, over: { winner: side, how: 'off' } };
  // More to play this turn?
  if (s.dice.length && plan(s, side).most) return { state: s, over: null };
  s = nextTurn(s, side, rng);
  return { state: s, over: null };
}

// How far each side still has to go (the pip count): [White's, Black's].
// A move as people write it: "13:6*" for White → "13/7*".
export function stepText(step, side) {
  const m = /^(bar|\d+):(\d)(\*?)$/.exec(String(step));
  if (!m) return String(step);
  const d = +m[2];
  const from = m[1] === 'bar' ? (side === 0 ? 25 : 0) : +m[1];
  const to = side === 0 ? from - d : from + d;
  return `${m[1] === 'bar' ? 'bar' : from}/${to < 1 || to > 24 ? 'off' : to}${m[3]}`;
}
export function pips(st) {
  let w = st.bar[0] * 25;
  let b = st.bar[1] * 25;
  for (let i = 0; i < 24; i++) {
    if (st.pts[i] > 0) w += st.pts[i] * (i + 1);
    else if (st.pts[i] < 0) b += -st.pts[i] * (24 - i);
  }
  return [w, b];
}

// ---------- Trotbot ----------
// It looks at every way to play the whole roll and keeps the one that looks
// best: ahead in the race, few blots the other side can hit, points made
// (most of all in its home board), checkers on the bar for the other side.
function shotsAt(st, side, i) {
  // The other side's checkers 1–12 pips behind it (a rough chance of being hit).
  let n = 0;
  const them = 1 - side;
  const barSpot = them === 0 ? 24 : -1;
  for (let k = 1; k <= 12; k++) {
    const j = i - DIR[them] * k;
    const w = k <= 6 ? 3 : 1;
    if (j === barSpot) n += st.bar[them] ? w : 0;
    else if (j >= 0 && j <= 23 && own(st.pts[j], them)) n += w;
  }
  return n;
}
function judge(st, side, L) {
  const [w, b] = pips(st);
  const race = side === 0 ? b - w : w - b;
  let v = race * L.race + (st.off[side] - st.off[1 - side]) * 6 + st.bar[1 - side] * L.bar - st.bar[side] * L.bar;
  for (let i = 0; i < 24; i++) {
    const n = st.pts[i];
    if (!own(n, side)) continue;
    const home = side === 0 ? i <= 5 : i >= 18;
    const c = Math.abs(n);
    if (c >= 2) v += home ? L.homePoint : L.point;
    if (c === 1) v -= L.blot * (1 + shotsAt(st, side, i) / 6);
  }
  return v;
}
// Every way to play the roll from here (one checker at a time).
function sequences(st, side, cap = 4000) {
  const out = [];
  const seen = new Set();
  const been = new Set();
  const walk = (s, path) => {
    if (out.length >= cap) return;
    const at = keyOf(s);
    if (been.has(at)) return;
    been.add(at);
    const p = s.dice.length ? plan(s, side) : { most: 0, first: [] };
    if (!p.most) {
      const k = keyOf({ ...s, dice: [] });
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ path, end: s });
      }
      return;
    }
    for (const m of p.first) walk(step(s, side, m).st, [...path, moveName(m)]);
  };
  walk(st, []);
  return out;
}
export const BOT_LEVELS = ['easy', 'medium', 'hard'];
const LEVEL = {
  easy: { race: 1, bar: 4, point: 2, homePoint: 3, blot: 2, noise: 14 },
  medium: { race: 1, bar: 8, point: 4, homePoint: 7, blot: 6, noise: 3 },
  hard: { race: 1, bar: 11, point: 5, homePoint: 10, blot: 9, noise: 0 },
};
// Trotbot's next single move (the first of the whole turn it picked).
export function bot(st, level = 'medium', rng = secureRandom) {
  const side = st.turn;
  const list = moves(st);
  if (!list.length) return null;
  if (level === 'easy' && rng() < 0.25) return pickOf(rng, list);
  const L = LEVEL[level] || LEVEL.medium;
  const all = sequences(st, side);
  let best = null;
  let top = -Infinity;
  for (const s of all) {
    const v = s.end.off[side] >= 15 ? 1e6 : judge(s.end, side, L) + (L.noise ? (rng() * 2 - 1) * L.noise : 0);
    if (v > top) {
      top = v;
      best = s;
    }
  }
  return best?.path[0] || list[0];
}
