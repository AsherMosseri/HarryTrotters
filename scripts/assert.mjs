// Shared checks for scripts/test-*.mjs. New tests (and any test you touch)
// should use these instead of a private copy:
//
//   import { checks } from './assert.mjs';
//   const { eq, ok, done } = checks();
//   eq(got, want, 'what it checks');   // strict deep equality, see same()
//   ok(cond, 'what it checks');        // cond must be a real true/false
//   done();                            // prints "N passed, M failed", exits 1 on a failure
//
// The order is always (value, label). A label in the value's place (the old
// eq(name, got, want) / ok(name, cond) styles) throws instead of quietly
// passing, because a non-empty string is truthy.
// VERBOSE=1 prints every check, not just the failures.
import { inspect } from 'node:util';

// Strict deep equality. Unlike JSON.stringify it tells NaN, Infinity and null
// apart, and a key set to undefined from a missing key. 0 and -0 count as the
// same; so do NaN and NaN.
export function same(a, b, seen = []) {
  if (Object.is(a, b) || (a === 0 && b === 0)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  // A loop back to a pair we're already comparing is equal so far.
  if (seen.some(([x, y]) => x === a && y === b)) return true;
  const next = [...seen, [a, b]];
  if (a instanceof Date) return Object.is(a.getTime(), b.getTime());
  if (a instanceof RegExp) return String(a) === String(b);
  if (a instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && same(v, b.get(k), next));
  if (a instanceof Set) return a.size === b.size && [...a].every((v) => b.has(v));
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => same(v, b[i], next));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k], next));
}

const show = (v) => inspect(v, { depth: 6, breakLength: Infinity, maxArrayLength: 20 });

export function checks({ verbose = process.env.VERBOSE === '1', log = console.log } = {}) {
  let passed = 0;
  let failed = 0;
  const result = (good, label, detail) => {
    if (good) passed++;
    else failed++;
    if (!good) log(`FAIL ${label}${detail ? `: ${detail}` : ''}`);
    else if (verbose) log(`PASS ${label}`);
    return good;
  };
  const label = (msg, fn) => {
    if (typeof msg !== 'string' || !msg) throw new TypeError(`${fn}: the last argument must be a label (a non-empty string), got ${show(msg)}`);
    return msg;
  };
  return {
    eq(got, want, msg) {
      return result(same(got, want), label(msg, 'eq(got, want, label)'), `got ${show(got)}, want ${show(want)}`);
    },
    ok(cond, msg, extra) {
      if (typeof cond !== 'boolean') throw new TypeError(`ok(cond, label): cond must be true or false, got ${show(cond)} (label ${show(msg)})`);
      return result(cond, label(msg, 'ok(cond, label)'), extra === undefined ? '' : show(extra));
    },
    get passed() {
      return passed;
    },
    get failed() {
      return failed;
    },
    done() {
      console.log(`${passed} passed, ${failed} failed`);
      process.exit(failed ? 1 : 0);
    },
  };
}
