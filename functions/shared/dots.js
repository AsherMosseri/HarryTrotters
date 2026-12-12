// Dots and boxes for #arcade: a 5×5 grid of dots (16 boxes). Take turns
// drawing one line between two dots next to each other. Close a box (its
// fourth side) and it's yours, and you draw again. When every line is
// drawn, whoever has more boxes wins (8 each is a draw).
//
// Lines: 0–19 across (row r of dots 0–4, gap c 0–3: r·4 + c), 20–39 down
// (row of boxes r 0–3, dot column c 0–4: 20 + r·5 + c).
// State: lines (40 marks: '.', or '0'/'1' for who drew it), boxes (16: '.'
// or '0'/'1' for who closed it), turn, last (the line just drawn, or -1),
// made (the boxes it closed), ply. Moves are line numbers.

import { secureRandom } from './rng.js';
import { bestMove, pickOf } from './boardSearch.js';

export const NAME = 'Dots and boxes';
export const SIDES = ['Blue', 'Orange'];
export const COLOR_WORDS = { blue: 0, orange: 1, first: 0, second: 1 };
export const DRAWS = false;
export const N = 4; // boxes across
export const LINES = 40;

export const boxLines = (k) => {
  const r = Math.floor(k / N);
  const c = k % N;
  return [r * N + c, (r + 1) * N + c, 20 + r * 5 + c, 20 + r * 5 + c + 1];
};
const BOX_LINES = Array.from({ length: N * N }, (_, k) => boxLines(k));
// The boxes each line is a side of.
const LINE_BOXES = Array.from({ length: LINES }, (_, l) => BOX_LINES.map((ls, k) => (ls.includes(l) ? k : -1)).filter((k) => k >= 0));

export function init() {
  return { lines: '.'.repeat(LINES), boxes: '.'.repeat(N * N), turn: 0, last: -1, made: [], ply: 0 };
}
export const moves = (st) => {
  const out = [];
  for (let l = 0; l < LINES; l++) if (st.lines[l] === '.') out.push(String(l));
  return out;
};
const sides = (lines, k) => BOX_LINES[k].reduce((n, l) => n + (lines[l] !== '.' ? 1 : 0), 0);

export function count(boxes) {
  let a = 0;
  let b = 0;
  for (const ch of boxes) {
    if (ch === '0') a++;
    else if (ch === '1') b++;
  }
  return [a, b];
}

export function apply(st, mv) {
  const m = String(mv);
  if (!/^\d+$/.test(m) || +m >= LINES) return { error: 'Pick a line.' };
  const l = +m;
  if (st.lines[l] !== '.') return { error: 'That line is already drawn.' };
  const side = st.turn;
  const lines = st.lines.slice(0, l) + side + st.lines.slice(l + 1);
  const bx = [...st.boxes];
  const made = [];
  for (const k of LINE_BOXES[l])
    if (sides(lines, k) === 4) {
      bx[k] = String(side);
      made.push(k);
    }
  const boxes = bx.join('');
  const state = { lines, boxes, turn: made.length ? side : 1 - side, last: l, made, ply: st.ply + 1 };
  if (!lines.includes('.')) {
    const [a, b] = count(boxes);
    return { state, over: { winner: a === b ? null : a > b ? 0 : 1, how: 'count' } };
  }
  return { state, over: null };
}

// ---------- Trotbot ----------
// Lines that close a box; lines that give one away (a box's third side).
const closes = (lines, l) => LINE_BOXES[l].some((k) => sides(lines, k) === 3);
const gives = (lines, l) => LINE_BOXES[l].some((k) => sides(lines, k) === 2);
// How many boxes the other side would take, one after another, if `l` were drawn now.
function handsOver(st, l) {
  let r = apply(st, String(l));
  if (r.error || r.over) return 0;
  let s = r.state;
  let n = 0;
  for (let guard = 0; guard < 40 && s.turn !== st.turn; guard++) {
    const take = moves(s).find((x) => closes(s.lines, +x));
    if (take == null) break;
    r = apply(s, take);
    n += r.state.made?.length || 0;
    if (r.over) break;
    s = r.state;
  }
  return n;
}
const score = (st, root) => {
  const [a, b] = count(st.boxes);
  return (root === 0 ? a - b : b - a) * 100;
};
const order = (st, list) => {
  const take = [];
  const safe = [];
  const rest = [];
  for (const m of list) (closes(st.lines, +m) ? take : !gives(st.lines, +m) ? safe : rest).push(m);
  return [...take, ...safe, ...rest];
};
export const BOT_LEVELS = ['easy', 'medium', 'hard'];
export function bot(st, level = 'medium', rng = secureRandom) {
  const list = moves(st);
  if (!list.length) return null;
  const take = list.filter((m) => closes(st.lines, +m));
  const safe = list.filter((m) => !closes(st.lines, +m) && !gives(st.lines, +m));
  if (level === 'easy') {
    if (take.length && rng() < 0.7) return pickOf(rng, take);
    if (safe.length && rng() < 0.6) return pickOf(rng, safe);
    return pickOf(rng, list);
  }
  // Hard, near the end: look all the way ahead (closing boxes first).
  if (level === 'hard' && !safe.length && list.length <= 14)
    return bestMove({ moves, apply }, st, { depth: list.length, max: 60000, order, score }, rng);
  if (take.length) return pickOf(rng, take);
  if (safe.length) return pickOf(rng, safe);
  // Nothing safe: give away as little as possible.
  let best = list[0];
  let least = Infinity;
  for (const m of list) {
    const n = handsOver(st, +m) + rng() * 0.5;
    if (n < least) {
      least = n;
      best = m;
    }
  }
  return best;
}
