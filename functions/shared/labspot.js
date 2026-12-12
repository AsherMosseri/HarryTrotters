// The lab location check for shifts. Flags, never blocks: coins, pet XP and
// the shift itself are the same whatever it finds.
//
// Team management saves the lab's spot ({ lat, lng }) through the server
// (the labLocation callable, functions/autoshift.js); it's kept in
// labSpot/current, which only the server reads, and never in the app's
// code, the demo or logs. settings/team.locCheck holds what the app may
// know: { on, set, radius, since }.
//
// When a shift of yours is running and hasn't been checked, the app asks
// the phone where it is once and sends lat, lng and the accuracy the phone
// reported. The server works out the distance and keeps only the result,
// the distance and the accuracy (each rounded to 5 m), never where you were,
// in shiftLocs/{shiftId}, which only you and team management can read.

export const RADIUS_DEFAULT = 75;
export const RADIUS_MIN = 30;
export const RADIUS_MAX = 300;
// Accuracy worse than this (meters) can't tell you're at the lab.
export const UNSURE_ACC = 150;
// Checks per shift (a few retries, not enough to map out where the lab is).
export const CHECKS_PER_SHIFT = 6;

const R = 6371008.8; // mean Earth radius, meters
const rad = (d) => (d * Math.PI) / 180;

// Meters between two { lat, lng } points (haversine).
export function distanceM(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const round5 = (m) => Math.round(Math.max(0, m) / 5) * 5;

export const validPoint = (p) =>
  !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

// A radius team management picked, whole meters within [RADIUS_MIN, RADIUS_MAX].
export function cleanRadius(r) {
  const n = Math.round(Number(r));
  if (!Number.isFinite(n)) return RADIUS_DEFAULT;
  return Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, n));
}

// The result for one reading: dist and acc in meters.
// - 'away' when even the far edge of the phone's guess is outside the radius
//   (dist − acc > radius), whatever the accuracy
// - 'unsure' when the accuracy is worse than UNSURE_ACC (or missing)
// - 'here' when dist − acc ≤ radius
export function locResult(dist, acc, radius) {
  const r = cleanRadius(radius);
  if (!Number.isFinite(dist) || dist < 0) return 'unsure';
  const a = Number.isFinite(acc) && acc >= 0 ? acc : Infinity;
  if (a !== Infinity && dist - a > r) return 'away';
  if (a > UNSURE_ACC) return 'unsure';
  return 'here';
}

// A re-check may replace a worse result with a better one, never the other
// way round: 'here' beats everything; a sure 'away' isn't wiped out by a
// later 'unsure' or 'denied'.
export const RESULT_RANK = { denied: 0, unsure: 1, away: 2, here: 3 };
export const better = (next, prev) => !prev || (RESULT_RANK[next] ?? -1) > (RESULT_RANK[prev] ?? -1);

// What one check stores: never the coordinates.
export function checkRecord({ spot, point, acc, denied, radius, now }) {
  if (denied) return { result: 'denied', dist: null, acc: null, at: now };
  if (!validPoint(point) || !validPoint(spot)) return { result: 'unsure', dist: null, acc: null, at: now };
  const dist = distanceM(spot, point);
  const a = Number.isFinite(acc) && acc >= 0 ? Math.min(acc, 1e6) : null;
  return { result: locResult(dist, a ?? NaN, radius), dist: round5(dist), acc: a == null ? null : round5(a), at: now };
}

// "lat, lng" typed or pasted from Apple or Google Maps: "12.3, -45.6" or
// "12.3° N, 45.6° W" (N/S/E/W set the sign). null if it isn't one.
export function parseCoords(text) {
  const s = String(text || '')
    .trim()
    .replace(/[−–]/g, '-')
    .replace(/[º˚]/g, '°');
  const part = '([+-]?\\d{1,3}(?:\\.\\d+)?)\\s*°?\\s*([NSEWnsew])?';
  const m = s.match(new RegExp(`^\\(?\\s*${part}\\s*[,;\\s]\\s*${part}\\s*\\)?$`));
  if (!m) return null;
  const sign = (v, h, pos, neg) => {
    let n = Number(v);
    if (!h) return n;
    const H = h.toUpperCase();
    if (H !== pos && H !== neg) return NaN;
    if (n < 0) return NaN; // "-12.3° S" is ambiguous
    return H === neg ? -n : n;
  };
  const lat = sign(m[1], m[2], 'N', 'S');
  const lng = sign(m[3], m[4], 'E', 'W');
  const p = { lat, lng };
  return validPoint(p) ? p : null;
}

// What people see.
export const LOC_BADGES = {
  away: 'Not at the lab',
  unsure: 'Location unsure',
  denied: 'Location off',
  missing: 'Didn’t check in',
};
// Team management's badge for a shift: '' when there's nothing to flag.
// check: its shiftLocs doc (or null); locCheck: settings/team.locCheck.
// "Didn't check in" only for shifts that were live while checks were on (a
// missed shift added afterwards was never running, so it couldn't be checked).
export function locBadge(shift, check, locCheck) {
  if (check?.result) return check.result === 'here' ? '' : LOC_BADGES[check.result] || '';
  if (!locCheck?.on || !locCheck.since || !shift) return '';
  if (!(shift.start >= locCheck.since)) return '';
  const live = shift.end == null || shift.auto || (Number.isFinite(shift.at) && shift.at < shift.end);
  return live ? LOC_BADGES.missing : '';
}

// "You're about 40 m from the lab, ±15 m".
export function distanceText(dist, acc) {
  const d = dist >= 1000 ? `${(dist / 1000).toFixed(dist >= 10000 ? 0 : 1)} km` : `${round5(dist)} m`;
  return `You’re about ${d} from the lab${Number.isFinite(acc) ? `, ±${round5(acc)} m` : ''}`;
}
