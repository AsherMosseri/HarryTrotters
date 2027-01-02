// The robot horse's gallop, as CSS keyframes for the winter loading screen
// (winter.html). Worked out at build time, so the page itself runs no code
// for it: only transforms that the phone moves on its own while the app starts.
//
// One stride, 0 to 1. Angles are degrees from straight down, + is forward (the
// horse runs to the right). Units are the drawing's (1 unit = 0.1em); y is down.
//
// The legs swing by the tables below. While a hoof is down, its leg is worked
// out from the ground instead (two-bone reach), so the hoof stays on one spot
// of the snow and moves back exactly as fast as the ground does.

export const STRIDES = 1.9; // a second
export const STRIDE = 1 / STRIDES; // seconds
export const GROUND = 128; // the snow, below the middle of the body
export const SPEED = 372; // how far the ground goes by in one stride

// [point in the stride, upper, middle, lower]
const FRONT = [[0, 52, 46, 60], [0.2, 8, 4, 20], [0.42, -38, -44, -20], [0.58, -22, -95, -120], [0.78, 45, -50, -95]];
const HIND = [[0, 48, -2, 30], [0.2, 16, -24, 4], [0.42, -20, -52, -30], [0.58, 0, -80, -75], [0.78, 48, -48, -30]];

// bones: upper, middle, lower. at: where the leg hangs from the body. late:
// how much of a stride it's behind. down: when its hoof is on the snow, and
// how far ahead of the joint it lands.
export const LEGS = {
  nh: { table: HIND, at: [-64, 6], bones: [50, 46, 36], late: 0, down: [0.1, 0.36], land: 44 },
  fh: { table: HIND, at: [-54, 4], bones: [50, 46, 36], late: 0.12, down: [0.1, 0.36], land: 44 },
  nf: { table: FRONT, at: [60, 11], bones: [50, 44, 24], late: 0.5, down: [0.11, 0.32], land: 42 },
  ff: { table: FRONT, at: [68, 14], bones: [50, 44, 24], late: 0.62, down: [0.11, 0.32], land: 41 },
};

const rad = Math.PI / 180;
const mod = (x) => ((x % 1) + 1) % 1;
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

// A smooth loop through a table's points (Catmull-Rom over uneven steps).
function smooth(table, i, p) {
  const n = table.length;
  const at = (k) => [table[((k % n) + n) % n][0] + Math.floor(k / n), table[((k % n) + n) % n][i]];
  let k = n - 1;
  while (k >= 0 && table[k][0] > p) k--;
  const [t0, a] = at(k);
  const [t1, b] = at(k + 1);
  const slope = (j) => (at(j + 1)[1] - at(j - 1)[1]) / (at(j + 1)[0] - at(j - 1)[0]);
  const d = t1 - t0;
  const u = (p - t0) / d;
  const m0 = slope(k) * d;
  const m1 = slope(k + 1) * d;
  return (2 * u ** 3 - 3 * u ** 2 + 1) * a + (u ** 3 - 2 * u ** 2 + u) * m0 + (-2 * u ** 3 + 3 * u ** 2) * b + (u ** 3 - u ** 2) * m1;
}

// The body: nose up as the hind legs push, down as the front ones land, about
// 5 degrees in all, and a little lift while all four are off the ground.
export const body = (p) => ({ tilt: -2.5 * Math.cos(2 * Math.PI * (p - 0.3)), y: -3.2 * Math.cos(2 * Math.PI * (p - 0.05)) });

// A point of the body (x, y) where it is on the screen, and back.
export function onScreen([x, y], p) {
  const { tilt, y: up } = body(p);
  const c = Math.cos(tilt * rad);
  const s = Math.sin(tilt * rad);
  return [x * c - y * s, x * s + y * c + up];
}
function onBody([x, y], p) {
  const { tilt, y: up } = body(p);
  const c = Math.cos(tilt * rad);
  const s = Math.sin(tilt * rad);
  return [x * c + (y - up) * s, -x * s + (y - up) * c];
}

// Where a planted hoof is: it lands ahead of its joint and goes back with the ground.
const planted = (leg, q) => [leg.at[0] + leg.land - SPEED * (q - leg.down[0]), GROUND];
const swing = (leg, q) => [1, 2, 3].map((i) => smooth(leg.table, i, mod(q)));

// The leg's three angles that put its hoof on a spot (given on the body).
function reach(leg, spot, low) {
  const [a, b, c] = leg.bones;
  const x = spot[0] - leg.at[0] - c * Math.sin(low * rad);
  const y = spot[1] - leg.at[1] - c * Math.cos(low * rad);
  const far = Math.min(Math.hypot(x, y), a + b - 0.01);
  const to = Math.atan2(x, y) / rad;
  const A = Math.acos((a * a + far * far - b * b) / (2 * a * far)) / rad;
  const B = Math.acos((b * b + far * far - a * a) / (2 * b * far)) / rad;
  return [to + A, to - B, low]; // knee and hock both bend this way
}

// A leg's angles (from the body's own straight down) at a point of the stride.
const NEAR = 0.075; // how long it takes to go from the table to the ground and back
export function pose(name, p) {
  const leg = LEGS[name];
  const q = mod(p - leg.late);
  const [t0, t1] = leg.down;
  const free = swing(leg, q);
  if (q < t0 - NEAR || q > t1 + NEAR) return free;
  // The hoof lies flat as it lands and tips up onto its toe as it leaves.
  const at = Math.min(Math.max(q, t0), t1);
  const low = leg.table === FRONT ? mix(24, -14, (at - t0) / (t1 - t0)) : mix(16, -20, (at - t0) / (t1 - t0));
  const spot = planted(leg, at);
  if (q < t0) spot[1] -= 90 * (t0 - q) * (t0 - q) * 6;
  if (q < t0) spot[0] += SPEED * 0.25 * (t0 - q);
  if (q > t1) spot[0] -= SPEED * 0.8 * (q - t1);
  if (q > t1) spot[1] -= 160 * (q - t1);
  const held = reach(leg, onBody(spot, p), low);
  const w = q < t0 ? ease((t0 - q) / NEAR) : q > t1 ? ease((q - t1) / NEAR) : 0;
  return held.map((a, i) => mix(a, free[i], w));
}

// Where the hoof is on the screen for a set of angles.
export function hoof(name, angles, p) {
  const leg = LEGS[name];
  let [x, y] = leg.at;
  leg.bones.forEach((len, i) => {
    x += len * Math.sin(angles[i] * rad);
    y += len * Math.cos(angles[i] * rad);
  });
  return onScreen([x, y], p);
}

// Standing still (animations off, Reduce Motion): all four hooves flat on the
// snow. ahead: how far in front of its joint each one is.
const STAND = { nh: -4, fh: 9, nf: 2, ff: 11 };
export function standing(name) {
  const leg = LEGS[name];
  return reach(leg, [leg.at[0] + STAND[name], GROUND], leg.table === FRONT ? 14 : 3);
}

// ---------- the keyframes ----------
const STOPS = 20;
const r1 = (n) => String(Math.round(n * 10) / 10).replace(/^(-?)0\./, '$1.');
const frames = (name, at) =>
  `@keyframes ${name}{${Array.from({ length: STOPS + 1 }, (_, i) => `${r1((i / STOPS) * 100)}%{transform:${at(i / STOPS)}}`).join('')}}`;

export function gallopCss() {
  const out = [];
  for (const name of Object.keys(LEGS)) {
    // Each bone turns inside the one above it. (Clockwise is + in CSS, and backward here.)
    const all = Array.from({ length: STOPS + 1 }, (_, i) => pose(name, (i % STOPS) / STOPS));
    ['u', 'm', 'l'].forEach((part, i) => out.push(frames(`${name}${part}`, (p) => `rotate(${r1(-(all[Math.round(p * STOPS)][i] - (i ? all[Math.round(p * STOPS)][i - 1] : 0)))}deg)`)));
  }
  out.push(frames('rock', (p) => `translateY(${r1(body(p % 1).y / 10)}em) rotate(${r1(body(p % 1).tilt)}deg)`));
  return out.join('\n');
}

// Each bone's turn inside the one above it, in CSS degrees (a standing leg's).
export const turns = (angles) => angles.map((a, i) => -(a - (i ? angles[i - 1] : 0)));

// When each hoof lands (a point of the stride) and where: the snow it kicks up starts there.
export const landings = Object.fromEntries(
  Object.entries(LEGS).map(([name, leg]) => [name, { at: mod(leg.down[0] + leg.late), x: leg.at[0] + leg.land }]),
);
