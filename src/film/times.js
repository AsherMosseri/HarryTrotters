// The film's clock. Everything on screen is a pure function of t (seconds),
// and the score is written on the same times, so picture and sound can't
// drift, and any moment can be drawn by itself.
export const T = {
  count: 1.5, n: 5,                 // 5 4 3 2 1, a second each
  lines: 6.5, each: 3.5,            // four lines
  hush: 20.5,                       // dark and silent
  slam: 21.0, rest: 21.875,         // logo + name, then the rest of the headline
  soon: 28.4, end: 29.4,            // Coming soon; the buttons
};
export const LINES = ['All those hours in the lab.', 'Every task. Every match.', 'We built this together…', '…and it’s about to get bigger.'];
export const BEAT = 0.4375;                // 8 beats a line, 137 a minute (feels like 69)
export const LOCK = (i) => 10 + i * BEAT;  // when each robot part clicks in
export const SHELLS = [                    // fireworks: time, x, y (of the screen), size, colors
  [21.75, .20, .19, 1.0, 0], [22.2, .82, .15, 1.1, 1], [22.75, .48, .11, .8, 2], [23.1, .10, .36, .9, 1], [23.5, .90, .33, 1.0, 0],
  [24.0, .30, .13, 1.1, 2], [24.4, .74, .20, 1.0, 1], [24.8, .10, .22, .9, 0], [25.15, .91, .15, .95, 2], [25.4, .06, .46, .8, 1],
  [25.6, .95, .44, .8, 0], [25.85, .22, .14, 1.05, 0], [26.05, .80, .13, 1.05, 1], [26.35, .50, .14, 1.35, 0],
];

export const PARTS_LOCKING = 15;    // robot3d.js: parts lock on steps 0 to 14

/* ---------- small math ---------- */
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (k) => k * k * (3 - 2 * k);
export const outC = (k) => 1 - (1 - k) ** 3;
export const outE = (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k));
export const inC = (k) => k * k * k;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
