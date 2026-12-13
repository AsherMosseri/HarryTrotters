// The shared test checks (scripts/assert.mjs): same() is strict where
// JSON.stringify isn't, and a label in the wrong place throws.
import { checks, same } from './assert.mjs';

const { eq, ok, done } = checks();

// Things JSON.stringify calls equal that same() doesn't.
ok(!same(NaN, null), 'NaN is not null');
ok(!same(Infinity, null), 'Infinity is not null');
ok(!same(-Infinity, Infinity), '-Infinity is not Infinity');
ok(!same({ a: 1, b: undefined }, { a: 1 }), 'a key set to undefined is not a missing key');
ok(!same([undefined], [null]), 'undefined in an array is not null');
ok(!same(new Date(0), '1970-01-01T00:00:00.000Z'), 'a date is not its string');
ok(!same(1n, 1), 'a bigint is not a number');
ok(!same([1, 2], { 0: 1, 1: 2 }), 'an array is not an object with number keys');
ok(!same(new Set([1]), new Set([2])), 'sets compare their items');
ok(!same(new Map([['a', 1]]), new Map([['a', 2]])), 'maps compare their values');

// Things that are the same.
ok(same(NaN, NaN), 'NaN equals NaN');
ok(same(0, -0), '0 equals -0');
ok(same({ a: [1, { b: 'x' }], c: null }, { c: null, a: [1, { b: 'x' }] }), 'deep objects, keys in any order');
ok(same(new Date(5), new Date(5)), 'dates by time');
ok(same(new Map([['a', [1]]]), new Map([['a', [1]]])), 'maps deep');
ok(same(10n ** 100n, 10n ** 100n), 'big bigints');
const loopA = { n: 1 };
loopA.self = loopA;
const loopB = { n: 1 };
loopB.self = loopB;
ok(same(loopA, loopB), 'objects that point at themselves');

// A label where the value goes throws instead of passing.
const quiet = checks({ verbose: false, log: () => {} });
let threw = '';
try {
  quiet.ok('a label first', true);
} catch (e) {
  threw = e.name;
}
eq(threw, 'TypeError', 'ok(label, cond) throws');
threw = '';
try {
  quiet.eq('a label first', 1, 1);
} catch (e) {
  threw = e.name;
}
eq(threw, 'TypeError', 'eq(label, got, want) throws');
threw = '';
try {
  quiet.ok(1, 'a truthy number is not true');
} catch (e) {
  threw = e.name;
}
eq(threw, 'TypeError', 'ok() needs a real true or false');

// Counting.
quiet.eq(1, 2, 'a deliberate failure');
quiet.ok(true, 'a pass');
eq([quiet.passed, quiet.failed], [1, 1], 'passes and failures are counted');

done();
