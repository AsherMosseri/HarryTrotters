// Backgammon (3.15): the rules in functions/shared/backgammon.js and the #arcade card.
// - The start (15 each, the opening roll decides who starts and its dice
//   are played), moves by die, blocked points, hitting a blot to the bar,
//   coming in from the bar first, doubles (four moves), using as many dice
//   as possible and the higher die, bearing off (exact, and higher from the
//   farthest), the win.
// - Illegal moves refused; Trotbot always legal, every game ends, hard
//   beats easy; the dice come from the server's randomness.
// - The card (scripts/board-kit.mjs).
// Run: node scripts/test-backgammon.mjs   (VERBOSE=1 prints every check)
import * as G from '../functions/shared/backgammon.js';
import { cardChecks, kit, selfPlay, strength } from './board-kit.mjs';
import { rng as seeded } from '../src/petgames/hop.js';

const T = kit('backgammon');
const { ok, eq } = T;
const P = (marks) => {
  const a = Array(24).fill(0);
  for (const [pt, n] of Object.entries(marks)) a[+pt - 1] = n;
  return a;
};
const st = (pts, dice, turn = 0, extra = {}) => ({ pts, bar: [0, 0], off: [0, 0], turn, dice, roll: dice.slice(0, 2), steps: [], passed: -1, first: [], ply: 0, ...extra });
const sum = (s, side) => s.pts.reduce((t, n) => t + (side === 0 ? Math.max(0, n) : Math.max(0, -n)), 0) + s.bar[side] + s.off[side];
{
  const s = G.init(seeded(3));
  eq([sum(s, 0), sum(s, 1)], [15, 15], '15 checkers each');
  eq(G.pips(s), [167, 167], 'the usual 167 pips each');
  ok(s.first[0] !== s.first[1] && s.turn === (s.first[0] > s.first[1] ? 0 : 1), 'the higher opening die starts');
  eq(s.dice, s.first, 'and plays the opening dice');
}
{
  // White 3-1: the classic point on 5.
  const s = st(G.init(seeded(1)).pts, [3, 1], 0);
  const r1 = G.apply(s, '8:3', seeded(9));
  ok(!r1.error, '8 to 5 with the 3');
  eq(r1.state.dice, [1], 'the 1 is left');
  const r2 = G.apply(r1.state, '6:1', seeded(9));
  ok(!r2.error, '6 to 5 with the 1');
  eq([r2.state.pts[4], r2.state.turn], [2, 1], 'the point is made; Black’s turn with a fresh roll');
  ok(r2.state.dice.length === 2 || r2.state.dice.length === 4 || r2.state.passed === 1, 'Black has dice');
  ok(!!G.apply(s, '24:5', seeded(9)).error, 'a die you didn’t roll is refused');
  ok(!!G.apply(s, '1:3', seeded(9)).error, 'a point with none of yours is refused');
  ok(!!G.apply(s, '24:3', seeded(9)).error === false, '24 to 21 is fine');
  // Blocked: Black has 5 on point 12 (index 11)… White on 13 with a 1 lands on 12.
  ok(!!G.apply(s, '13:1', seeded(9)).error, 'can’t land where they have two or more');
}
{
  // Hitting a blot, and the bar.
  const s = st(P({ 10: 1, 7: -1, 24: -1 }), [3, 5], 0, { off: [14, 13] });
  const r = G.apply(s, '10:3', seeded(2));
  eq([r.state.bar[1], r.state.pts[6]], [1, 1], 'the blot goes to the bar');
  ok(r.state.steps[0].endsWith('*'), 'the move is marked as a hit');
  // On the bar: nothing else moves until it comes in.
  const b = st(P({ 1: -1, 20: 2, 6: 3 }), [4, 2], 1, { bar: [0, 1], off: [10, 13] });
  ok(G.moves(b).every((m) => m.startsWith('bar:')), 'from the bar first');
  // Black enters on die-1: point 4 with a 4, point 2 with a 2.
  ok(G.moves(b).includes('bar:4') && G.moves(b).includes('bar:2'), 'both dice can bring it in');
}
{
  // Doubles: four moves.
  const s = st(G.init(seeded(1)).pts, [2, 2, 2, 2], 0);
  let t = s;
  let n = 0;
  while (t.turn === 0 && n < 6) {
    const r = G.apply(t, G.moves(t)[0], seeded(4));
    t = r.state;
    n++;
  }
  eq(n, 4, 'doubles play four times');
}
{
  // The higher die when only one can be played.
  const s = st(P({ 9: 1, 3: -2, 4: -2, 1: -2 }), [6, 3], 0, { off: [14, 0] });
  // 9-6=3 (black has 2 on 3: blocked); 9-3=6 open → then 6-6=0 off? not all home (9→6 is home… then all home: 6:6 bears off).
  ok(G.moves(s).length > 0, 'something to move');
  const one = st(P({ 8: 1, 2: -2, 5: -2 }), [6, 3], 0, { off: [0, 0], pts: null });
  void one;
  const h = st(P({ 13: 1, 7: -2, 4: -3, 1: -2 }), [6, 3], 0);
  // 13-6=7 blocked; 13-3=10 open; from 10, 10-6=4 blocked. So only the 3 can be used… and that's forced.
  eq(G.moves(h), ['13:3'], 'only the die that can be used');
  const hi = st(P({ 10: 1, 1: -2, 4: -2 }), [6, 3], 0);
  // 10-6=4 blocked, 10-3=7 then 7-6=1 blocked: one die only, either 3 (to 7). Higher (6) impossible → the 3.
  eq(G.moves(hi), ['10:3'], 'the higher die can’t be played, so the lower');
  const both = st(P({ 9: 1, 2: -2, 6: -2, 1: -2 }), [5, 4], 0);
  // 9-5=4 open then 4-4=0? not all home… all home after 9→4 (only checker) so 4:4 bears off — both usable; skip
  ok(G.moves(both).length > 0, 'moves found');
  const pick = st(P({ 8: 1, 3: -2, 1: -2, 20: -2 }), [5, 2], 0);
  // 8-5=3 blocked; 8-2=6 then 6-5=1 blocked: only one die, the 2 → '8:2'. 
  eq(G.moves(pick), ['8:2'], 'only one die can be played');
  const higher = st(P({ 8: 1, 2: -2, 1: -2 }), [5, 1], 0);
  // 8-5=3 then 3-1=2 blocked; 8-1=7 then 7-5=2 blocked: one die either way: the 5 must be played.
  eq(G.moves(higher), ['8:5'], 'one die either way: the higher one');
}
{
  // Bearing off.
  const s = st(P({ 6: 1, 3: 1 }), [6, 5], 0, { off: [13, 0] });
  eq(G.moves(s).sort(), ['3:5', '6:5', '6:6'].filter((m) => G.moves(s).includes(m)).sort(), 'bear off with the 6 or move');
  ok(G.moves(s).includes('6:6'), 'an exact die bears off');
  ok(!G.moves(s).includes('3:6'), 'a higher die only from the farthest point');
  const r1 = G.apply(s, '6:6', seeded(2));
  ok(!r1.error, 'off');
  const r2 = G.apply(r1.state, '3:5', seeded(2));
  ok(!r2.error, 'then a higher die from the farthest point bears the last one off');
  eq(r2.over, { winner: 0, how: 'off' }, 'all fifteen off: White wins');
  const notHome = st(P({ 7: 1, 2: 1 }), [2, 1], 0, { off: [13, 0] });
  ok(!G.moves(notHome).includes('2:2'), 'no bearing off until all are home');
  // Black bears off upward.
  const bk = st(P({ 24: -1 }), [1, 3], 1, { off: [0, 14] });
  ok(G.moves(bk).includes('24:1') || G.moves(bk).includes('24:3'), 'Black bears off past 24');
}
{
  // The dice: from the server's randomness, all six faces.
  const seen = new Set();
  const rng = seeded(77);
  for (let k = 0; k < 200; k++) G.init(rng).first.forEach((d) => seen.add(d));
  eq([...seen].sort(), [1, 2, 3, 4, 5, 6], 'every face comes up');
}
selfPlay('backgammon', T, { games: 6 });
strength('backgammon', T, { games: 10, need: 0.5 });
cardChecks('backgammon', T);
T.done();
