// Dots and boxes (3.15): the rules in functions/shared/dots.js and the #arcade card.
// - 40 lines, 16 boxes; closing a box keeps your turn; two boxes at once;
//   the count at the end, and the 8–8 draw.
// - Illegal moves refused; Trotbot always legal, takes free boxes, every
//   game ends, hard beats easy.
// - The card (scripts/board-kit.mjs).
// Run: node scripts/test-dots.mjs   (VERBOSE=1 prints every check)
import * as D from '../functions/shared/dots.js';
import { cardChecks, kit, selfPlay, strength } from './board-kit.mjs';

const T = kit('dots');
const { ok, eq } = T;
const draw = (s, list) => list.reduce((st, l) => D.apply(st, String(l)).state, s);
{
  const s = D.init();
  eq(D.moves(s).length, 40, '40 lines to draw');
  eq(D.boxLines(0), [0, 4, 20, 21], 'box 0’s sides');
  eq(D.boxLines(15), [15, 19, 38, 39], 'box 15’s sides');
  const r = D.apply(s, '0');
  eq([r.state.turn, r.state.lines[0]], [1, '0'], 'a line, then the other side');
  ok(!!D.apply(r.state, '0').error, 'a drawn line is refused');
  ok(!!D.apply(s, '40').error, 'no line 40');
  ok(!!D.apply(s, '-1').error, 'junk is refused');
  // Three sides of box 0, then the fourth: it's yours and you go again.
  let t = { ...D.init() };
  t = D.apply(t, '0').state; // side 0
  t = D.apply(t, '4').state; // side 1
  t = D.apply(t, '20').state; // side 0
  const c = D.apply(t, '21'); // side 1 closes it
  eq([c.state.boxes[0], c.state.turn, c.state.made], ['1', 1, [0]], 'closing a box: yours, and your turn again');
  // Two boxes with one line.
  let u = draw(D.init(), [0, 4, 20, 1, 5, 22]);
  u = { ...u, turn: 0 };
  const two = D.apply(u, '21');
  eq([two.state.made, two.state.turn], [[0, 1], 0], 'two boxes with one line');
}
{
  // The end: all lines drawn.
  let s = D.init();
  let over = null;
  for (let l = 0; l < 40; l++) {
    const r = D.apply(s, String(l));
    s = r.state;
    over = r.over;
  }
  ok(!!over, 'the last line ends it');
  const [a, b] = D.count(s.boxes);
  eq(a + b, 16, 'every box has an owner');
  eq(over.winner, a === b ? null : a > b ? 0 : 1, 'more boxes wins');
}
{
  // Trotbot takes a free box (medium and hard).
  const t = { ...draw(D.init(), [0, 4, 20]), turn: 1 };
  eq(D.bot(t, 'medium', Math.random), '21', 'medium takes the free box');
  eq(D.bot(t, 'hard', Math.random), '21', 'hard takes the free box');
}
selfPlay('dots', T, { games: 9 });
strength('dots', T, { games: 6, strong: 'medium' });
cardChecks('dots', T);
T.done();
