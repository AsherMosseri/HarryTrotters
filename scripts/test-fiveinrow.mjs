// Five in a row (3.15): the rules in functions/shared/fiveinrow.js and the #arcade card.
// - Five across, down and diagonal win; six or more win too; four doesn't;
//   a full board is a draw.
// - Illegal moves refused; Trotbot always legal, wins when it can, blocks
//   five, every game ends, hard beats easy.
// - The card (scripts/board-kit.mjs).
// Run: node scripts/test-fiveinrow.mjs   (VERBOSE=1 prints every check)
import * as F from '../functions/shared/fiveinrow.js';
import { cardChecks, kit, selfPlay, strength } from './board-kit.mjs';

const T = kit('fiveinrow');
const { ok, eq } = T;
const N = F.SIZE;
const place = (b, list, ch) => {
  const a = [...b];
  for (const i of list) a[i] = ch;
  return a.join('');
};
const st = (b, turn = 0) => ({ b, turn, last: -1, line: [], ply: 0 });
const empty = '.'.repeat(N * N);
{
  const s = F.init();
  eq(F.moves(s).length, 225, '225 points');
  const r = F.apply(s, '112');
  eq([r.state.b[112], r.state.turn], ['x', 1], 'Black first, then White');
  ok(!!F.apply(r.state, '112').error, 'a taken point is refused');
  ok(!!F.apply(s, '225').error, 'off the board is refused');
}
for (const [name, step] of [
  ['across', 1],
  ['down', N],
  ['diagonal', N + 1],
  ['the other diagonal', N - 1],
]) {
  const start = 4 * N + 4;
  const four = [0, 1, 2, 3].map((k) => start + k * step);
  const s = st(place(empty, four, 'x'));
  const r = F.apply(s, String(start + 4 * step));
  eq([r.over, r.state.line.length], [{ winner: 0, how: 'line' }, 5], `five ${name} wins`);
}
{
  const s = st(place(empty, [0, 1, 2], 'x'));
  eq(F.apply(s, '3').over, null, 'four isn’t enough');
  const six = st(place(empty, [0, 1, 2, 4, 5], 'x'));
  eq(F.apply(six, '3').over, { winner: 0, how: 'line' }, 'six in a row wins too');
  const wrap = st(place(empty, [N - 3, N - 2, N - 1, N], 'x'));
  eq(F.apply(wrap, String(N + 1)).over, null, 'a line doesn’t wrap round the edge');
  // Full board, no five: a draw. Stripes two wide that shift one point per
  // row (x where floor((row + 2*col + 1) / 2) is odd): checked below to have
  // no five in any direction, with one more Black stone than White.
  const full = [...empty].map((_, i) => (Math.floor((Math.floor(i / N) + 2 * (i % N) + 1) / 2) % 2 ? 'x' : 'o')).join('');
  eq([...full].filter((c) => c === 'x').length, 113, 'the draw board: 113 Black, 112 White');
  eq([...full].filter((_, i) => F.lineAt(full, i)).length, 0, 'the draw board has no five anywhere');
  eq(full[224], 'x', 'the draw board: the last point is Black’s');
  const b = `${full.slice(0, 224)}.`;
  const r = F.apply(st(b, 0), '224');
  eq(r.over, { winner: null, how: 'full' }, 'filling the last point with no five is a draw');
}
{
  // Trotbot wins when it can, and blocks four.
  const w = st(place(place(empty, [0, 1, 2, 3], 'o'), [30, 31, 32], 'x'), 1);
  eq(F.bot(w, 'medium', Math.random), '4', 'takes the win');
  const bl = st(place(place(empty, [100, 101, 102, 103], 'x'), [0], 'o'), 1);
  ok(['99', '104'].includes(F.bot(bl, 'hard', Math.random)), 'blocks four in a row');
}
selfPlay('fiveinrow', T);
strength('fiveinrow', T, { games: 6 });
cardChecks('fiveinrow', T);
T.done();
