// The rating star's math (src/components/scout/starMath.js): where a finger is
// on it, which whole number that means, what's a line and what's the page's
// to scroll, and that the shape is a proper star for any five numbers. The
// feel of it is checked in a real browser (scripts/check-scout.mjs).
import { checks } from './assert.mjs';
import { DIRS, N, TOP, along, carried, eased, follow, hit, keyed, layout, lineToward, outAt, outline, pointAt, settled, spoken, spokenAll, spring, starPoints, toValues, valueAt, wholeOf, withRating } from '../src/components/scout/starMath.js';
import { cleanEntry, RATING_IDS } from '../functions/shared/scout.js';

const { eq, ok, done } = checks();
const none = [0, 0, 0, 0, 0];

for (const width of [272, 288, 328, 358, 400]) {
  const box = layout(width);
  // The tips and their round handles stay inside the box at every size.
  for (let i = 0; i < N; i++) {
    const [x, y] = pointAt(i, TOP, box);
    ok(x >= 17 && x <= width - 17 && y >= 17 && y <= box.height - 17, `${width} px: point ${i} is inside`);
  }
  ok(box.height < width * 1.22, `${width} px: not taller than it has to be`);
  for (let i = 0; i < N; i++) {
    for (let v = 1; v <= TOP; v++) {
      const [x, y] = pointAt(i, v, box);
      eq(wholeOf(valueAt(along(i, x, y, box), box)), v, `${width} px: line ${i} at ${v} is ${v}`);
      // Nobody hits it exactly: a third of a step off is still that number.
      const off = ((box.reach - box.hub) / 5) * 0.33;
      eq(wholeOf(valueAt(along(i, x + DIRS[i][0] * off, y + DIRS[i][1] * off, box), box)), v, 'a bit far');
      const on = hit(x, y, none, box);
      ok(on?.i === i, `line ${i} at ${v} is taken`);
      const side = hit(x - DIRS[i][1] * 14, y + DIRS[i][0] * 14, none, box);
      ok(side?.i === i, 'and a little beside it');
    }
    // Halfway between two lines the finger is the page's.
    const a = -Math.PI / 2 + (i + 0.5) * ((Math.PI * 2) / N);
    for (const r of [0.55, 0.75, 1]) eq(hit(box.cx + Math.cos(a) * box.reach * r, box.cy + Math.sin(a) * box.reach * r, none, box), null, `between lines ${i} and ${i + 1}, ${r} out: the page scrolls`);
  }
  eq(hit(box.cx, box.cy, none, box), { hub: true }, 'the very middle waits to see which way it goes');
  eq(hit(2, 2, none, box), null, 'the corner is the page’s');
  ok(outAt(1, box) - outAt(0, box) >= 15, `${width} px: a 1 is clearly further out than not rated`);
}
const box = layout(358);
eq(hit(...pointAt(0, 4, box), [4, 0, 0, 0, 0], box), { i: 0, grip: true }, 'on a handle: picked up, not jumped to');
eq(hit(...pointAt(0, 1, box), [4, 0, 0, 0, 0], box), { i: 0, grip: false }, 'on the line: that number');
eq([0, 1, 2, 3, 4].map((i) => lineToward(DIRS[i][0] * 9, DIRS[i][1] * 9)), [0, 1, 2, 3, 4], 'from the middle, the way it moves picks the line');

eq(wholeOf(0.49), 0, 'nearly at the middle: not rated');
eq(wholeOf(0.5), 1, 'past halfway: a 1');
eq([valueAt(-50, box), valueAt(9999, box)], [0, 5], 'never under 0 or over 5');
for (let v = 0; v <= 5; v += 0.05) {
  ok(Math.abs(eased(v) - v) <= 0.15 && wholeOf(eased(v)) === wholeOf(v), 'the little pull never changes the number');
  ok(eased(v + 0.05) >= eased(v) - 1e-9, 'and never goes backward');
}
ok(Math.abs(eased(3.15) - 3) < 0.1, 'it lingers on a whole number');

// The shape: a proper star for any numbers: every corner in order around the
// middle, nothing inside out.
const all = [0, 0.4, 1, 2, 3.5, 5];
for (const a of all) for (const b of all) for (const c of all) for (const d of all) for (const e of all) {
  const { tips, dips } = starPoints([a, b, c, d, e], box);
  const pts = tips.flatMap((t, i) => [t, dips[i]]).map(([x, y]) => [x - box.cx, y - box.cy]);
  const turns = pts.every(([x, y], i) => {
    const [x2, y2] = pts[(i + 1) % pts.length];
    return x * y2 - y * x2 > 0;
  });
  if (!turns) ok(false, `the shape of ${[a, b, c, d, e]} turns inside out`);
  for (let i = 0; i < N; i++) {
    const v = [a, b, c, d, e];
    const r = Math.hypot(...pts[i * 2 + 1]);
    const next = Math.max(v[i], v[(i + 1) % N], 1);
    if (r >= outAt(next, box)) ok(false, 'a dip stuck out past its points');
  }
}
ok(/^M[\d. L-]+Z$/.test(outline(starPoints([1, 2, 3, 4, 5], box))), 'a clean path');
{
  // Nothing jumps while a point moves: a small move is a small change.
  let was = null;
  let worst = 0;
  for (let v = 0; v <= 5; v += 0.02) {
    const { tips, dips } = starPoints([v, 0, 3, 0, 5], box);
    const now = [...tips, ...dips].flat();
    if (was) worst = Math.max(worst, ...now.map((n, i) => Math.abs(n - was[i])));
    was = now;
  }
  ok(worst < 2.2, `the shape moves smoothly (${worst.toFixed(2)} px at most for a 50th of a step)`);
}

// Letting go: a small bounce, over quickly, always on the number.
for (const fps of [30, 60, 120]) {
  let [at, speed, t, top] = [2.6, 0, 0, 0];
  while (!settled(at, speed, 3) && t < 3) {
    [at, speed] = spring(at, speed, 3, 1 / fps);
    top = Math.max(top, at);
    t += 1 / fps;
  }
  ok(t < 0.7, `${fps} a second: settled in ${t.toFixed(2)} s`);
  ok(top > 3.005 && top < 3.1, `with a small bounce (to ${top.toFixed(3)})`);
}
{
  let [at, speed] = [0, 0];
  for (let i = 0; i < 20; i++) [at, speed] = spring(at, speed, 5, 2);
  ok(Math.abs(at) < 20, 'a page that was asleep can’t fling it');
}
const run = (fps) => {
  let at = 1;
  for (let i = 0; i < fps / 10; i++) at = follow(at, 5, 1 / fps);
  return at;
};
ok(run(60) > 4.9 && Math.abs(run(60) - run(120)) < 0.02, 'it catches up with the finger in a tenth of a second, at any speed of screen');

// Keys.
eq(['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Home', 'End', 'Delete', 'Backspace', '4', 'x', 'Tab'].map((k) => keyed(k, 3)), [4, 4, 2, 2, 1, 5, 0, 0, 4, null, null], 'keys');
eq([keyed('ArrowUp', 5), keyed('ArrowDown', 0), keyed('ArrowUp', 0)], [5, 0, 1], 'the ends, and up from not rated is 1');

// Saving: only what was rated, whole numbers, the same keys as always.
eq(withRating({}, 'auto', 4), { auto: 4 }, 'rated');
eq(withRating({ auto: 4, teleop: 2 }, 'auto', 0), { teleop: 2 }, 'back to the middle: left out, not 0');
eq(toValues({ teleop: 2, drive: 5 }), [0, 2, 0, 0, 5], 'in the star’s order');
eq(RATING_IDS, ['auto', 'teleop', 'endgame', 'reliability', 'drive'], 'the saved keys are the same five');
eq(cleanEntry({ team: 5, match: 'Q1', ratings: withRating(withRating({}, 'drive', 5), 'auto', 1) }).ratings, { auto: 1, drive: 5 }, 'what the star gives is what’s saved');
eq(spoken('auto', 4), 'Auto, 4 of 5', 'said out loud');
eq(spoken('drive', 0), 'Driving and defense, not rated', 'not rated');
eq(spokenAll({ auto: 4.25, teleop: 3 }), 'Auto 4.3 of 5, TeleOp 3 of 5, Endgame not rated, Reliability not rated, Driving and defense not rated', 'a team’s averages');

// A handle picked up anywhere on it: nothing jumps, the tip is 5, the middle is not rated.
for (const width of [272, 358]) {
  const box = layout(width);
  const v = (out, hold) => wholeOf(valueAt(carried(out, hold, box), box));
  for (let was = 0; was <= TOP; was++) {
    for (const off of [-24, -12, 0, 12, 24]) {
      const at = outAt(was, box) + off;
      const hold = { at, gap: -off };
      if (at < box.reach) eq(v(at, hold), was, `${width} px: picked up at ${was}, ${off} px off: still ${was}`);
      eq(v(box.reach, hold), TOP, `${width} px: from ${was}, ${off} px off, the tip is 5`);
      eq(v(Math.min(box.hub * 0.9, at - 1), hold), 0, `${width} px: from ${was}, ${off} px off, the middle is not rated`);
      let last = -1;
      let steady = true;
      for (let out = 0; out <= box.reach + 10; out += 2) {
        const now = carried(out, hold, box);
        if (now < last - 0.01) steady = false;
        last = now;
      }
      ok(steady, `${width} px: from ${was}, ${off} px off, farther out is never less`);
    }
  }
}

done();
