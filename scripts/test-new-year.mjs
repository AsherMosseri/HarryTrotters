// New Year's (src/newyear): when it plays, and the fireworks' math.
// Run: node scripts/test-new-year.mjs
import { newYearDue, newYearOn, untilTurn } from '../src/newyear/rules.js';
import { KINDS, dotsOf, makeBurst, paperAt, shoe, sparkAt } from '../src/newyear/sparks.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const at = (s) => Date.parse(s);
const HOUR = 3600000;

// ---- the day, by the team's clock (New York) ----
eq(newYearOn(at('2027-01-01T04:59:59Z')), 0, 'a second before midnight in New York: not yet');
eq(newYearOn(at('2027-01-01T05:00:00Z')), 2027, 'midnight: 2027');
eq(newYearOn(at('2027-01-02T04:59:59Z')), 2027, 'all of January 1');
eq(newYearOn(at('2027-01-02T05:00:00Z')), 0, 'January 2: over');
eq(newYearOn(at('2028-01-01T17:00:00Z')), 2028, 'the year after, its own number');
eq(newYearOn(at('2020-01-01T17:00:00Z')), 0, 'a device that lost its clock: no');
eq(untilTurn(at('2027-01-01T04:00:00Z')), HOUR, 'an hour to midnight');
eq(untilTurn(at('2027-01-01T05:00:00Z')), 24 * HOUR, 'at midnight: a day until it’s over');
eq(untilTurn(at('2027-01-02T05:00:00Z')), 364 * 24 * HOUR, 'then until next year');
ok(untilTurn(at('2027-07-04T12:00:00Z')) > 0, 'summer time: still ahead');

// ---- who gets it ----
const me = { year: 2027, seen: 0, known: true, preview: false };
eq(newYearDue(me), true, 'open on January 1: plays');
eq(newYearDue({ ...me, year: 0 }), false, 'any other day: no');
eq(newYearDue({ ...me, seen: 2027 }), false, 'closed once on this device: not again');
eq(newYearDue({ ...me, year: 2028, seen: 2027 }), true, 'next year: again');
eq(newYearDue({ ...me, known: false }), false, 'what they’ve seen isn’t in yet: wait');
eq(newYearDue({ ...me, preview: true }), false, 'the owner looking as someone else: no');

// ---- the fireworks ----
let seed = 5;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (const kind of KINDS) {
  const b = makeBurst({ x: 100, y: 100, size: 80, kind, at: 0, rnd });
  const all = (age) => b.sparks.map((s) => sparkAt(b, s, age));
  ok(all(0).every(([x, y]) => x === 100 && y === 100), `${kind}: starts at one point`);
  ok(all(0.4).every(([x, y]) => Math.hypot(x - 100, y - 100) < 80 * 1.5), `${kind}: stays its size`);
  ok(all(0.4).every(([, , g]) => g >= 0 && g <= 1), `${kind}: brightness in range`);
  ok(all(b.life).every(([, , g]) => g === 0), `${kind}: all out at the end`);
}
const heels = [shoe(0), shoe(1)];
ok(heels[0][1] > 0.8 && heels[1][1] > 0.8 && Math.abs(heels[0][0] + heels[1][0]) < 1e-9, 'the horseshoe’s two heels are at the bottom, side by side');
ok(heels[1][0] - heels[0][0] > 0.6 || heels[0][0] - heels[1][0] > 0.6, '…with a gap between them');
ok(shoe(0.5)[1] < -0.9, '…and it’s closed at the top');

// ---- paper and the year ----
eq(paperAt(3, 0, 400, 800), null, 'no paper on screen at the start');
for (let i = 0; i < 40; i++) for (const t of [15, 60, 3600]) ok(paperAt(i, t, 400, 800).y < 800 * 1.09, `piece ${i} at ${t} s: comes round again`);
const box = new Uint8Array(100 * 60).fill(255);
ok(dotsOf(box, 100, 60, 200).dots.length <= 200, 'never more dots than asked for');
eq(dotsOf(new Uint8Array(100), 10, 10, 50).dots, [], 'nothing drawn: no dots');
done('New Year');
