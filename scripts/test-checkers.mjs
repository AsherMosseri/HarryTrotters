// Checkers (3.15): the rules in functions/shared/checkers.js and the #arcade card.
// - The start, the first moves, forced captures, multi-jumps (each jump its
//   own move, same piece, same turn), crowning (which ends the turn), kings
//   moving back, the 40-move draw, losing with no pieces or no moves.
// - Illegal moves refused; Trotbot always legal, every game ends, hard beats easy.
// - The card (scripts/board-kit.mjs).
// Run: node scripts/test-checkers.mjs   (VERBOSE=1 prints every check)
import * as K from '../functions/shared/checkers.js';
import { cardChecks, kit, selfPlay, strength } from './board-kit.mjs';

const T = kit('checkers');
const { ok, eq } = T;
// A board from rows of 8 ('.' light/empty; use x o X O on dark squares).
const board = (...rows) => rows.join('').replace(/\s/g, '');
const st = (b, turn = 0, extra = {}) => ({ b, turn, chain: -1, quiet: 0, ply: 0, last: [], took: [], ...extra });
const sorted = (a) => [...a].sort();

{
  const s = K.init();
  eq(K.counts(s.b), [[12, 0], [12, 0]], '12 pieces each');
  ok([...s.b].every((p, i) => p === '.' || K.isDark(i)), 'all on dark squares');
  eq(K.moves(s).length, 7, 'Dark has 7 opening moves');
  eq(s.turn, 0, 'Dark moves first');
  const r = K.apply(s, '40-33');
  ok(!r.error && r.state.turn === 1, 'a move, then Light’s turn');
  ok(!!K.apply(s, '42-34').error, 'not straight ahead');
  ok(!!K.apply(s, '41-32').error, 'not from a light square');
  ok(!!K.apply(s, '17-26').error, 'not the other side’s piece');
  ok(!!K.apply(s, '42-24').error, 'not two squares without a jump');
}
{
  // A capture is forced.
  const b = board('........', '........', '........', '........', '..o.....', '.x......', '........', '......x.');
  const s = st(b);
  eq(K.moves(s), ['41-27'], 'the jump is the only move');
  ok(!!K.apply(s, '62-53').error, 'a plain move is refused while a jump is there');
  const r = K.apply(s, '41-27');
  eq([r.state.b[34], r.state.b[27], r.state.turn], ['.', 'x', 1], 'the jumped piece is gone, Light’s turn');
}
{
  // A double jump: the same piece goes on, the turn stays.
  const b = board('........', '........', '...o....', '........', '.o......', 'x.......', '........', '........');
  const s = st(b);
  eq(K.moves(s), ['40-26'], 'first jump');
  const r1 = K.apply(s, '40-26');
  eq([r1.state.turn, r1.state.chain], [0, 26], 'still Dark’s turn, that piece must jump again');
  eq(K.moves(r1.state), ['26-12'], 'only the second jump');
  const r2 = K.apply(r1.state, '26-12');
  eq([r2.state.turn, r2.state.chain, r2.state.last, r2.state.took.length], [1, -1, [40, 26, 12], 2], 'two taken, the path kept, Light’s turn');
  ok(!!r2.over && r2.over.winner === 0 && r2.over.how === 'taken', 'Light has nothing left: Dark wins');
}
{
  // Crowning ends the turn even if a jump would follow.
  const b = board('........', '..o.o...', '.x......', '........', '........', '........', '........', '.......O');
  const s = st(b);
  const r = K.apply(s, '17-3');
  eq([r.state.b[3], r.state.turn], ['X', 1], 'crowned on the far row, and the turn ends');
  // A king moves back.
  const k = st(board('........', '........', '........', '...X....', '........', '........', '........', 'o.......'));
  eq(sorted(K.moves(k)), sorted(['27-18', '27-20', '27-34', '27-36']), 'a king moves all four ways');
}
{
  // The draw: 40 moves each with only kings moving and nothing taken.
  const b = board('X.......', '........', '........', '........', '........', '........', '........', '.......O');
  const k = st(b.replace(/X/, '.').replace(/^\./, '.') , 0);
  void k;
  const s = st(board('.X......', '........', '........', '........', '........', '........', '........', '......O.'), 0, { quiet: K.QUIET_LIMIT - 1 });
  const r = K.apply(s, '1-8');
  eq(r.over, { winner: null, how: 'quiet' }, 'a draw after 40 king-only moves each');
  const man = st(board('.X......', '........', '........', '........', '........', '........', '.x......', '......O.'), 0, { quiet: 50 });
  eq(K.apply(man, '49-40').state.quiet, 0, 'a plain piece moving starts the count again');
}
{
  // No moves: you lose.
  const s = st(board('........', '........', '........', '........', '........', '........', 'o.......', 'x.......'), 1);
  // Light at 48 moves down to 57? blocked: 57 is light square… Light's piece at 48 moves to 57? (row 7 col 1) yes, dark.
  ok(K.moves(s).length > 0, 'Light can move');
  const blocked = st(board('........', '........', '........', '........', '........', '.......o', '......x.', '.....x.x'), 1);
  eq(K.outcome(blocked), { winner: 0, how: 'blocked' }, 'no moves: you lose');
}
selfPlay('checkers', T);
strength('checkers', T, { games: 4 });
cardChecks('checkers', T);
T.done();
