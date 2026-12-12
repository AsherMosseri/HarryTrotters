// Nine Men's Morris (3.15): the rules in functions/shared/morris.js and the #arcade card.
// - The board (24 points, 16 mills, every line both ways), placing, moving
//   to a point next door, flying at three, a mill takes a piece (not one in
//   a mill unless all are), losing at two pieces or with no moves, the
//   50-move draw.
// - Illegal moves refused; Trotbot always legal, every game ends, hard beats easy.
// - The card (scripts/board-kit.mjs).
// Run: node scripts/test-morris.mjs   (VERBOSE=1 prints every check)
import * as M from '../functions/shared/morris.js';
import { cardChecks, kit, selfPlay, strength } from './board-kit.mjs';

const T = kit('morris');
const { ok, eq } = T;
const st = (b, hand = [0, 0], turn = 0, extra = {}) => ({ b, hand, turn, remove: false, last: [], took: -1, quiet: 0, ply: 0, ...extra });
const B = (marks) => {
  const a = Array(24).fill('.');
  for (const [i, c] of Object.entries(marks)) a[+i] = c;
  return a.join('');
};
{
  eq(M.ADJ.length, 24, '24 points');
  ok(M.ADJ.every((l, i) => l.every((j) => M.ADJ[j].includes(i))), 'every line goes both ways');
  eq(M.MILLS.length, 16, '16 mills');
  ok(M.MILLS.every((m) => M.ADJ[m[0]].includes(m[1]) && M.ADJ[m[1]].includes(m[2])), 'each mill is three points in a row');
  const s = M.init();
  eq([s.hand, M.moves(s).length], [[9, 9], 24], 'nine each to place, anywhere');
  const r = M.apply(s, '4');
  eq([r.state.b[4], r.state.hand, r.state.turn], ['x', [8, 9], 1], 'placed');
  ok(!!M.apply(r.state, '4').error, 'not on a taken point');
  ok(!!M.apply(s, '1-2').error, 'no moving while there are pieces to place');
}
{
  // A mill while placing: take a piece, same turn.
  const s = st(B({ 0: 'x', 1: 'x', 9: 'o', 10: 'o', 11: 'o', 20: 'o' }), [5, 5], 0);
  const r = M.apply(s, '2');
  eq([r.state.remove, r.state.turn], [true, 0], 'a mill: take a piece, still your turn');
  eq(M.moves(r.state).sort(), ['x20'], 'not one in a mill (9–10–11 is a mill)');
  ok(!!M.apply(r.state, '5').error, 'you must take first');
  const t = M.apply(r.state, 'x20');
  eq([t.state.b[20], t.state.turn, t.state.took], ['.', 1, 20], 'taken; the other side’s turn');
  // All in mills: any can be taken.
  const all = st(B({ 0: 'x', 1: 'x', 9: 'o', 10: 'o', 11: 'o' }), [5, 5], 0);
  eq(M.moves(M.apply(all, '2').state).sort(), ['x10', 'x11', 'x9'], 'all in mills: any of them');
}
{
  // Moving along the lines; flying at three.
  const s = st(B({ 4: 'x', 0: 'x', 2: 'x', 21: 'x', 9: 'o', 10: 'o', 11: 'o', 23: 'o' }), [0, 0], 0);
  ok(M.moves(s).includes('4-5') && !M.moves(s).includes('4-12'), 'one step along a line');
  const fly = st(B({ 4: 'x', 0: 'x', 2: 'x', 9: 'o', 10: 'o', 11: 'o', 23: 'o' }), [0, 0], 0);
  ok(M.moves(fly).includes('4-17'), 'at three pieces, fly anywhere');
  // Down to two: lose.
  const two = st(B({ 0: 'x', 1: 'x', 9: 'o', 10: 'o', 11: 'o' }), [0, 0], 0);
  eq(M.outcome(two), { winner: 1, how: 'fewer' }, 'two pieces left: you lose');
  // Blocked: lose.
  const bl = st(B({ 0: 'x', 1: 'o', 9: 'o', 2: 'x', 14: 'o', 3: 'x', 4: 'o', 10: 'o', 5: 'x' }), [0, 0], 0);
  // x has 4 pieces at 0,2,3,5: 0→1(o),9(o); 2→1(o),14(o); 3→4(o),10(o); 5→4(o),13 empty!
  ok(M.moves(bl).includes('5-13'), 'one way out');
  const bl2 = st(B({ 0: 'x', 1: 'o', 9: 'o', 2: 'x', 14: 'o', 3: 'x', 4: 'o', 10: 'o', 5: 'x', 13: 'o' }), [0, 0], 0);
  eq(M.outcome(bl2), { winner: 1, how: 'blocked' }, 'no moves: you lose');
  // The draw.
  const q = st(B({ 4: 'x', 0: 'x', 2: 'x', 21: 'x', 9: 'o', 10: 'o', 11: 'o', 23: 'o', 18: 'o' }), [0, 0], 0, { quiet: M.QUIET_LIMIT - 1 });
  eq(M.apply(q, '4-5').over, { winner: null, how: 'quiet' }, '50 moves each with nothing taken: a draw');
}
selfPlay('morris', T);
strength('morris', T, { games: 4 });
cardChecks('morris', T);
T.done();
