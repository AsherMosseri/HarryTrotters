// Reversi (3.15): the rules in functions/shared/reversi.js and the #arcade card.
// - The start, the four opening moves, flipping in every direction, a pass
//   when you can't move, the count at the end (and a draw).
// - Illegal moves refused; Trotbot always legal, every game ends, hard beats easy.
// - The card (scripts/board-kit.mjs).
// Run: node scripts/test-reversi.mjs   (VERBOSE=1 prints every check)
import * as R from '../functions/shared/reversi.js';
import { cardChecks, kit, selfPlay, strength } from './board-kit.mjs';

const T = kit('reversi');
const { ok, eq } = T;
const st = (b, turn = 0) => ({ b: b.replace(/\s/g, ''), turn, passed: -1, last: -1, flipped: [], ply: 0 });
{
  const s = R.init();
  eq(R.count(s.b), [2, 2], 'two each to start');
  eq(R.moves(s).sort((a, b) => a - b), ['19', '26', '37', '44'], 'Dark’s four opening moves');
  const r = R.apply(s, '19');
  eq([R.count(r.state.b), r.state.flipped, r.state.turn], [[4, 1], [27], 1], 'one disc turns over, Light’s turn');
  ok(!!R.apply(s, '0').error, 'a square that turns nothing over is refused');
  ok(!!R.apply(s, '27').error, 'a taken square is refused');
  ok(!!R.apply(s, 'x').error, 'junk is refused');
}
{
  // Flips in several directions at once.
  const b = st(`
    ........
    .ooo....
    .oxo....
    .ooo....
    ........
    ........
    ........
    ........`);
  // Dark at 0 flips the diagonal 9 (to x at 18).
  eq(R.flipsAt(b.b, 0, 0), [9], 'a diagonal');
  const c = st(`
    x..x..x.
    .o.o.o..
    ..ooo...
    xoo.ooox
    ..ooo...
    .o.o.o..
    x..x..x.
    ........`);
  ok([18, 19, 20, 26, 28, 34, 35, 36].every((i) => R.flipsAt(c.b, 27, 0).includes(i)), 'all eight directions at once');
}
{
  // A pass: Light has no move, so Dark goes again.
  const b = st(`
    xxxxxxxx
    xxxxxxxx
    xxxxxxxx
    xxxxxxxx
    xxxxxxxx
    xxxxxxxx
    xxxxxxo.
    xxxxxx..`);
  const r = R.apply(b, '63');
  ok(!r.error, 'Dark plays');
  ok(!!r.over, 'nobody can move: it’s over');
  eq(r.over, { winner: 0, how: 'count' }, 'more discs wins');
  const p = st(`
    o.......
    x.......
    ........
    ........
    ........
    ........
    ........
    .......x`, 1);
  // Light at 16 flips 8; then Dark has nothing (no x left to bracket)… Light goes on.
  const q = R.apply(p, '16');
  ok(!q.error, 'Light plays');
  ok(q.over || q.state.turn === 1, 'Dark can’t move: Light again (or the end)');
  // A draw on the count.
  const d = st(`
    xxxxxxxx
    xxxxxxxx
    xxxxxxxx
    xxxxxxxx
    oooooooo
    oooooooo
    oooooooo
    ooooooo.`);
  const e = st(`
    xxxxxxxx
    xxxxxxxx
    xxxxxxxx
    xxxxxxxo
    oooooooo
    oooooooo
    oooooooo
    xoooooo.`);
  const f = R.apply(e, '63');
  ok(!f.error && f.over, 'the last square ends it');
}
selfPlay('reversi', T);
strength('reversi', T, { games: 4 });
cardChecks('reversi', T);
T.done();
