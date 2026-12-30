// Winter's frost (src/frostFit.js): grows out of a corner, never over the
// page's words and buttons, and never up to the strip under the status bar.
import { checks } from './assert.mjs';
import { clear, fit, gap, growth, ROOM, scaleOf } from '../src/frostFit.js';
import { CELL, SHAPE } from '../src/frostShape.js';

const { ok, done } = checks();
const size = { rx: 156, ry: 140 };

// Every point a plume can put ice on (from its shape), a pixel apart.
const dots = ({ x, y, a, len, row }) => {
  const { k, kh } = scaleOf(len);
  const out = [];
  const n = SHAPE[row].length;
  for (let d = 0; d < CELL.w * k; d++) {
    const [up, down] = SHAPE[row][Math.min(n - 1, Math.floor((d / (CELL.w * k)) * n))];
    for (let o = -up * kh; o <= down * kh; o++) out.push([x + Math.cos(a) * d - Math.sin(a) * o, y + Math.sin(a) * d + Math.cos(a) * o]);
  }
  return out;
};
const touches = (plumes, b) => plumes.filter((p) => dots(p).some(([x, y]) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)).length;

for (const seed of [1, 2, 3, 4]) {
  const all = growth({ ...size, seed });
  ok(all.length > 30, `corner ${seed}: plenty of plumes (${all.length})`);
  ok(JSON.stringify(all) === JSON.stringify(growth({ ...size, seed })), `corner ${seed}: the same every time`);
  const near = all.filter((p) => Math.hypot(p.x, p.y) < 40).length;
  const far = all.filter((p) => Math.hypot(p.x, p.y) > 100).length;
  ok(near > far * 2, `corner ${seed}: dense in the corner, thin at the ends (${near} and ${far})`);
  ok(all.every((p) => p.x <= 5 || p.y <= 5), `corner ${seed}: each grows from an edge of the screen`);
  ok(fit(all, []).length === all.length, `corner ${seed}: with nothing in the way, all of it`);

  // A title, a round button, and a page's cards 16px from the side (they scroll by, so all the way down).
  for (const [name, b] of [
    ['a title', { x0: 16, y0: 20, x1: 100, y1: 46 }],
    ['a button', { x0: 10, y0: 16, x1: 46, y1: 52 }],
    ['cards that scroll', { x0: 16, y0: 60, x1: 999, y1: 900 }],
    ['a full row', { x0: 0, y0: 30, x1: 999, y1: 60 }],
  ]) {
    const got = fit(all, [b]);
    ok(touches(got, b) === 0, `corner ${seed}, ${name}: no ice on it`);
    ok(got.every((p) => clear(p, [b])), `corner ${seed}, ${name}: ${ROOM}px clear`);
    ok(got.length >= 8, `corner ${seed}, ${name}: still frost around it (${got.length})`);
  }
  const strip = { x0: -99, x1: 999, y0: -99, y1: 11, room: 1 };
  const under = fit(growth({ ...size, seed, top: 11 }), [strip]);
  ok(touches(under, strip) === 0 && under.length > 15, `corner ${seed}: starts below the strip under the status bar (${under.length})`);
  ok(fit(all, [{ x0: -99, y0: -99, x1: 999, y1: 999 }]).length === 0, `corner ${seed}: no room, no frost`);
}
ok(gap(0, 0, [{ x0: 3, y0: 4, x1: 9, y1: 9 }]) === 5 && gap(5, 5, [{ x0: 3, y0: 4, x1: 9, y1: 9 }]) === 0 && gap(1, 1, []) === Infinity, 'gap: how far the nearest box is');
done();
