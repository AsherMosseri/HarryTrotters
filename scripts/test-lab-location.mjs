// The lab location check (functions/shared/labspot.js): distances, the
// result with the accuracy the phone reported, radius limits, better-only
// re-checks, what's stored (never coordinates), typed coordinates, badges.
// All coordinates here are made up.
// Run: node scripts/test-lab-location.mjs
import {
  CHECKS_PER_SHIFT,
  RADIUS_DEFAULT,
  RADIUS_MAX,
  RADIUS_MIN,
  UNSURE_ACC,
  better,
  checkRecord,
  cleanRadius,
  distanceM,
  distanceText,
  locBadge,
  locResult,
  parseCoords,
  round5,
  validPoint,
} from '../functions/shared/labspot.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (got, want, tol, msg) => eq(Math.abs(got - want) <= tol, true, `${msg} (${got.toFixed(1)} ≈ ${want})`);

// A made-up spot in the ocean, and points north of it (1° lat ≈ 111,195 m).
const spot = { lat: 30.5, lng: -70.25 };
const north = (m) => ({ lat: spot.lat + m / 111195, lng: spot.lng });

// ---------- distance ----------
near(distanceM(spot, spot), 0, 0.001, 'same point: 0 m');
near(distanceM(spot, north(100)), 100, 0.5, '100 m north');
near(distanceM(spot, north(400)), 400, 1, '400 m north (across a big campus)');
near(distanceM(spot, { lat: spot.lat, lng: spot.lng + 0.001 }), 95.9, 0.5, 'east–west shrinks with latitude');
eq(round5(42), 40, 'rounded to 5 m (42 → 40)');
eq(round5(43), 45, 'rounded to 5 m (43 → 45)');
eq(round5(-3), 0, 'never below 0');

// ---------- result ----------
eq(locResult(40, 15, 75), 'here', 'inside the radius, good accuracy: here');
eq(locResult(90, 15, 75), 'here', 'dist − acc = 75 = radius: here (edge counts)');
eq(locResult(91, 15, 75), 'away', 'dist − acc = 76 > radius: away');
eq(locResult(200, 20, 75), 'away', 'clearly away');
eq(locResult(40, UNSURE_ACC, 75), 'here', 'accuracy exactly 150: still usable');
eq(locResult(40, UNSURE_ACC + 1, 75), 'unsure', 'accuracy worse than 150: unsure');
eq(locResult(10, 1000, 75), 'unsure', 'right on top but ±1 km: unsure');
eq(locResult(5000, 300, 75), 'away', '5 km away even with ±300 m: away for sure');
eq(locResult(300, 300, 75), 'unsure', 'could be inside with ±300 m: unsure');
eq(locResult(40, NaN, 75), 'unsure', 'no accuracy: unsure');
eq(locResult(40, undefined, 75), 'unsure', 'missing accuracy: unsure');
eq(locResult(NaN, 10, 75), 'unsure', 'no distance: unsure');
eq(locResult(100, 0, 75), 'away', 'perfect accuracy, 100 m: away');
eq(locResult(100, 0, 300), 'here', 'bigger radius: here');

// ---------- radius ----------
eq(cleanRadius(75), 75, 'default radius kept');
eq(cleanRadius(10), RADIUS_MIN, 'too small: 30 m');
eq(cleanRadius(5000), RADIUS_MAX, 'too big: 300 m');
eq(cleanRadius('120'), 120, 'typed radius');
eq(cleanRadius(74.6), 75, 'whole meters');
eq(cleanRadius('abc'), RADIUS_DEFAULT, 'nonsense: default');
eq(cleanRadius(undefined), RADIUS_DEFAULT, 'none: default');
eq(locResult(40, 0, 10), 'away', 'a radius under 30 is treated as 30');
eq(locResult(290, 0, 9999), 'here', 'a radius over 300 is treated as 300');
eq(locResult(310, 0, 9999), 'away', '…and capped there');

// ---------- re-checks ----------
eq(better('here', 'unsure'), true, 'here replaces unsure');
eq(better('here', 'away'), true, 'here replaces away');
eq(better('here', 'denied'), true, 'here replaces denied');
eq(better('away', 'unsure'), true, 'a sure away replaces unsure');
eq(better('away', 'denied'), true, 'away replaces denied');
eq(better('unsure', 'denied'), true, 'unsure replaces denied');
eq(better('unsure', 'here'), false, 'never replaces here with worse');
eq(better('away', 'here'), false, 'away never replaces here');
eq(better('denied', 'away'), false, 'denied can’t wipe out away');
eq(better('unsure', 'away'), false, 'unsure can’t wipe out away');
eq(better('here', 'here'), false, 'the same result isn’t rewritten');
eq(better('here', null), true, 'first check is kept');
eq(CHECKS_PER_SHIFT >= 3 && CHECKS_PER_SHIFT <= 10, true, 'a few tries per shift');

// ---------- what's stored ----------
const rec = checkRecord({ spot, point: north(42), acc: 13, radius: 75, now: 1000 });
eq(rec, { result: 'here', dist: 40, acc: 15, at: 1000 }, 'stores the result, distance and accuracy (rounded), nothing else');
eq(Object.keys(rec).some((k) => /lat|lng|coord|point/i.test(k)), false, 'no coordinates in the record');
eq(checkRecord({ spot, denied: true, now: 5 }), { result: 'denied', dist: null, acc: null, at: 5 }, 'location blocked: denied');
eq(checkRecord({ spot, point: {}, now: 5 }).result, 'unsure', 'no reading: unsure');
eq(checkRecord({ spot, point: { lat: 91, lng: 0 }, acc: 5, now: 5 }).result, 'unsure', 'impossible reading: unsure');
eq(checkRecord({ spot: null, point: north(1), acc: 5, now: 5 }).result, 'unsure', 'no spot saved: unsure');
eq(checkRecord({ spot, point: north(150), acc: 30, radius: 75, now: 5 }).result, 'away', '150 m ±30: away');
eq(checkRecord({ spot, point: north(10), acc: 1e9, radius: 75, now: 5 }).acc, 1e6, 'huge accuracy is capped');

// ---------- typed coordinates ----------
eq(parseCoords('12.3, -45.6'), { lat: 12.3, lng: -45.6 }, '"12.3, -45.6"');
eq(parseCoords('12.3,-45.6'), { lat: 12.3, lng: -45.6 }, 'no space');
eq(parseCoords(' 12.31234 , -45.62345 '), { lat: 12.31234, lng: -45.62345 }, 'spaces and decimals');
eq(parseCoords('12.3° N, 45.6° W'), { lat: 12.3, lng: -45.6 }, '"12.3° N, 45.6° W"');
eq(parseCoords('12.3°N 45.6°W'), { lat: 12.3, lng: -45.6 }, 'no comma, no spaces');
eq(parseCoords('33.9° S, 151.2° E'), { lat: -33.9, lng: 151.2 }, 'S and E');
eq(parseCoords('12.3 n, 45.6 w'), { lat: 12.3, lng: -45.6 }, 'lower-case letters');
eq(parseCoords('(12.3, -45.6)'), { lat: 12.3, lng: -45.6 }, 'in brackets');
eq(parseCoords('12.3, −45.6'), { lat: 12.3, lng: -45.6 }, 'a typographic minus');
eq(parseCoords('91, 10'), null, 'latitude out of range');
eq(parseCoords('10, 181'), null, 'longitude out of range');
eq(parseCoords('12.3° E, 45.6° N'), null, 'letters on the wrong number');
eq(parseCoords('-12.3° S, 45.6° W'), null, 'minus and S together is unclear');
eq(parseCoords('Maple Hollow'), null, 'a place name');
eq(parseCoords('12.3'), null, 'one number');
eq(parseCoords(''), null, 'empty');
eq(validPoint({ lat: 0, lng: 0 }), true, '0, 0 is a point');

// ---------- badges ----------
const loc = { on: true, set: true, since: 100 };
eq(locBadge({ start: 200, end: null }, { result: 'here' }, loc), '', 'here: no badge');
eq(locBadge({ start: 200, end: null }, { result: 'away' }, loc), 'Not at the lab', 'away');
eq(locBadge({ start: 200, end: null }, { result: 'unsure' }, loc), 'Location unsure', 'unsure');
eq(locBadge({ start: 200, end: null }, { result: 'denied' }, loc), 'Location off', 'denied');
eq(locBadge({ start: 200, end: null }, null, loc), 'Didn’t check in', 'running, never checked');
eq(locBadge({ start: 200, end: 900, at: 210 }, null, loc), 'Didn’t check in', 'clocked in live, never checked');
eq(locBadge({ start: 200, end: 900, auto: 'lunch' }, null, loc), 'Didn’t check in', 'auto shift, never checked');
eq(locBadge({ start: 200, end: 900, at: 1000 }, null, loc), '', 'a missed shift added afterwards: no badge');
eq(locBadge({ start: 50, end: null }, null, loc), '', 'before checks were on: no badge');
eq(locBadge({ start: 200, end: null }, null, { ...loc, on: false }), '', 'checks off: no badge');

// ---------- text ----------
eq(distanceText(42, 13), 'You’re about 40 m from the lab, ±15 m', 'distance text');
eq(distanceText(2400, 30), 'You’re about 2.4 km from the lab, ±30 m', 'km');

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
