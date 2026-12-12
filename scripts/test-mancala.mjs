// Mancala (3.15): Kalah rules in functions/shared/mancala.js and the #arcade card.
// - Sowing (skipping the other store), the extra turn, the capture, the end
//   (seeds left go to their own side) and the count, a draw.
// - Illegal moves refused; Trotbot always legal, every game ends, hard beats easy.
// - The card (scripts/board-kit.mjs).
// Run: node scripts/test-mancala.mjs   (VERBOSE=1 prints every check)
import * as M from '../functions/shared/mancala.js';
import { cardChecks, kit, selfPlay, strength } from './board-kit.mjs';

const T = kit('mancala');
const { ok, eq } = T;
const st = (pits, turn = 0) => ({ pits, turn, last: -1, from: -1, took: -1, again: false, ply: 0 });
{
  const s = M.init();
  eq(s.pits, [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0], 'four seeds in every pit');
  eq(M.moves(s), ['0', '1', '2', '3', '4', '5'], 'six pits to pick');
  const r = M.apply(s, '2'); // 4 seeds from pit 2 → 3,4,5,store
  eq([r.state.pits.slice(0, 7), r.state.turn, r.state.again], [[4, 4, 0, 5, 5, 5, 1], 0, true], 'last seed in your store: go again');
  const r2 = M.apply(s, '0');
  eq([r2.state.pits.slice(0, 7), r2.state.turn], [[0, 5, 5, 5, 5, 4, 0], 1], 'otherwise the other side');
  ok(!!M.apply(s, '6').error, 'only your six pits');
  ok(!!M.apply(st([0, 1, 1, 1, 1, 1, 0, 4, 4, 4, 4, 4, 4, 0]), '0').error, 'an empty pit is refused');
  // North's moves are its own pits 0–5 (board pits 7–12).
  const n = M.apply(st(M.init().pits, 1), '2');
  eq([n.state.pits[13], n.state.turn], [1, 1], 'North sows into its own store too');
}
{
  // Skipping the other store: 10 seeds from South's pit 5.
  const s = st([0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 1, 0]);
  const r = M.apply(s, '5');
  eq(r.state.pits[13], 0, 'never into the other side’s store');
  eq(r.state.pits.reduce((t, n) => t + n, 0), 11, 'no seeds lost');
  // Capture: last seed lands in an empty pit of yours, seeds across.
  const c = st([1, 0, 0, 0, 0, 2, 0, 3, 3, 3, 3, 5, 3, 0]);
  const cr = M.apply(c, '0'); // lands in pit 1 (empty), across is 11 (5 seeds)
  eq([cr.state.pits[6], cr.state.pits[1], cr.state.pits[11], cr.state.took], [6, 0, 0, 11], 'the capture: both into the store');
  // No capture when across is empty.
  const nc = st([1, 0, 0, 0, 0, 2, 0, 3, 3, 3, 3, 0, 3, 0]);
  eq(M.apply(nc, '0').state.took, -1, 'nothing across: no capture');
}
{
  // The end: one side empty; the rest go to their own side.
  const s = st([0, 0, 0, 0, 0, 1, 20, 1, 2, 0, 0, 0, 0, 24]);
  const r = M.apply(s, '5');
  ok(!!r.over, 'South’s side is empty: it’s over');
  eq([r.state.pits[6], r.state.pits[13]], [21, 27], 'North keeps the seeds on its side');
  eq(r.over, { winner: 1, how: 'count' }, 'the bigger store wins');
  const d = st([0, 0, 0, 0, 0, 1, 23, 0, 0, 0, 0, 0, 1, 23]);
  eq(M.apply(d, '5').over, { winner: null, how: 'count' }, 'the same count is a draw');
}
selfPlay('mancala', T, { games: 9 });
strength('mancala', T, { games: 6 });
cardChecks('mancala', T);
T.done();
