// The film's clock. Everything on screen is a pure function of t (seconds),
// and the score is written on the same times, so picture and sound can't
// drift, and any moment can be drawn by itself.
export const T = {
  count: 1.5, n: 5,                 // 5 4 3 2 1, a second each
  scene: 6.5,                       // the glowing lines wake up, with no words yet
  lines: 10, each: 3.5,             // four lines
  hush: 24,                         // dark and silent
  slam: 24.5, rest: 25.375,         // logo + name, then the rest of the headline
  soon: 31.9, end: 32.9,            // Coming soon; the buttons
};
export const LINES = ['All those hours in the lab.', 'Every task. Every match.', 'We built this together…', '…and it’s about to get bigger.'];
export const BEAT = 0.4375;                // 8 beats a line, 137 a minute (feels like 69)
export const LOCK = (i) => 13.5 + i * BEAT;  // when each robot part turns solid
// The robot: its lines drift in, every one is in place (whole), the wires plug in, the power comes on.
export const RT = { lock: LOCK, gather: 7, whole: 13.1, wire: 19.4, wireEnd: 21, power: 21 };
export const SHELLS = [                    // fireworks: time, x, y (of the screen), size, colors
  [25.25, .20, .19, 1.0, 0], [25.70, .82, .15, 1.1, 1], [26.25, .48, .11, .8, 2], [26.60, .10, .36, .9, 1], [27.00, .90, .33, 1.0, 0],
  [27.50, .30, .13, 1.1, 2], [27.90, .74, .20, 1.0, 1], [28.30, .10, .22, .9, 0], [28.65, .91, .15, .95, 2], [28.90, .06, .46, .8, 1],
  [29.10, .95, .44, .8, 0], [29.35, .22, .14, 1.05, 0], [29.55, .80, .13, 1.05, 1], [29.85, .50, .14, 1.35, 0],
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
