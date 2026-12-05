// Pet Putt (3.6): the holes and rules the game (src/petgames/putt.js) and
// the server's score checks (shared/petgames.js) share.
//
// 18 mini golf holes laid out in the lab and at the competition: bench tops,
// between robot carts, around the field walls; with ramps, foam tiles (slow,
// like sand), a spinning intake, conveyor belts, moving carts and bolt
// bumpers. No portals. A hole is played in strokes (fewer is better), with
// a most-strokes limit per difficulty; holes open in order, like Rally's
// levels. Infinite plays new holes made from a seed (buildPuttInf), harder
// as you go: your score is how many you sink before your spare strokes run
// out.
//
// A hole is in world units, 100 wide and 150 tall, y down:
//   { id, name, par, where: 'lab' | 'field', tip, tee: [x, y], cup: [x, y],
//     floor: [polygon], walls: [[x0, y0, x1, y1]] (the floor's edges and the
//     blocks'), blocks: [polygon] (solid: benches, toolboxes, field pieces),
//     posts: [{ x, y, r }] (round bolt bumpers),
//     zones: [{ kind: 'foam' | 'slope' | 'belt' | 'pit', r: [x0, y0, x1, y1], ax, ay }]
//       (slope: a push of (ax, ay) units/s²; belt: it carries the ball at (ax, ay) units/s;
//        pit: off the bench or into the field's gap: the ball comes back, and a stroke is added),
//     spinners: [{ x, y, len, speed, arms }] (a spinning intake: arms bars through the middle,
//       len from the middle to an end, speed in turns a second),
//     carts: [{ r, dx, dy, period, phase }] (a robot cart, the rectangle r, going back
//       and forth by (dx, dy) every period seconds) }
import { DIFFS, INFINITE, modeOr } from './petModes.js';
import { seeded } from './rng.js';

export const PUTT_W = 100;
export const PUTT_H = 150;
export const BALL_R = 1.5;

// Each difficulty: cupR: the cup's size; capture: the fastest a ball can go
// over the cup and still drop; mu: how much the green slows the ball (higher
// is slower, so a firm putt is less of a risk); guide: how far the aiming
// guide shows the ball's path (units); move: how fast moving parts go (×);
// limit: the most strokes a hole (a number, or 'par+n').
export const PUTT_MODES = {
  easy: { cupR: 3.5, capture: 42, mu: 38, guide: 80, move: 0.7, limit: 10 },
  normal: { cupR: 3.1, capture: 36, mu: 33, guide: 50, move: 0.85, limit: 8 },
  hard: { cupR: 2.8, capture: 32, mu: 29, guide: 32, move: 1, limit: 'par+3' },
  harder: { cupR: 2.6, capture: 29, mu: 26, guide: 21, move: 1.15, limit: 'par+2' },
  wayharder: { cupR: 2.4, capture: 26, mu: 23, guide: 13, move: 1.3, limit: 'par+2' },
  impossible: { cupR: 2.2, capture: 23, mu: 20, guide: 7, move: 1.45, limit: 'par+1' },
  // 3.9: no guide at all, and par is the most.
  nightmare: { cupR: 1.95, capture: 20, mu: 17, guide: 0, move: 1.7, limit: 'par+0' },
};
export const PUTT_VMAX = 135; // the hardest putt (units/s)
// Infinite: hole k (0 is the first) is at tier k × PUTT_INF_PER_HOLE
// (0 Easy … 5 Impossible, 6 Nightmare), then a little past it, up to PUTT_INF_TOP.
export const PUTT_INF_PER_HOLE = 0.4;
export const PUTT_INF_TOP = 8;
// Infinite's spare strokes: a hole can take par + spare; a hole sunk in
// fewer than par adds what's left, more takes it away. None left: done.
export const PUTT_INF_SPARE = 4;
export const PUTT_INF_SPARE_MAX = 9;
const NUMS = ['cupR', 'capture', 'mu', 'guide', 'move'];

// The rules for a mode (Infinite: at hole k).
export function puttRules(mode, k = 0) {
  const m = modeOr(mode);
  if (m === INFINITE) {
    const t = Math.min(PUTT_INF_TOP, k * PUTT_INF_PER_HOLE);
    const last = DIFFS.length - 1;
    if (t >= last) {
      const r = PUTT_MODES[DIFFS[last]];
      const f = t - last;
      return { ...r, move: r.move + 0.08 * f, cupR: r.cupR - 0.05 * f, tier: t };
    }
    const i = Math.floor(t);
    const f = t - i;
    const a = PUTT_MODES[DIFFS[i]];
    const b = PUTT_MODES[DIFFS[i + 1]];
    const out = { limit: 0 };
    for (const n of NUMS) out[n] = a[n] + (b[n] - a[n]) * f;
    return { ...out, tier: t };
  }
  return { ...PUTT_MODES[m], tier: DIFFS.indexOf(m) };
}
// The most strokes for a hole at a difficulty (Infinite: par + your spare).
export function puttLimit(par, mode, spare = PUTT_INF_SPARE) {
  const m = modeOr(mode);
  if (m === INFINITE) return par + Math.max(0, spare);
  const l = PUTT_MODES[m].limit;
  return typeof l === 'number' ? Math.max(l, par + 1) : par + Number(l.slice(4));
}

// ---------- building holes ----------
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const edges = (poly) => poly.map((p, i) => [p[0], p[1], poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]]);
// A hole from its outline (one polygon, the floor) and solid blocks inside.
function hole(h) {
  const outline = h.outline;
  const blocks = h.blocks || [];
  return {
    posts: [],
    zones: [],
    spinners: [],
    carts: [],
    ...h,
    blocks,
    floor: [outline],
    walls: [...edges(outline), ...blocks.flatMap(edges)],
  };
}

// The 18 holes. where: the look (lab bench tops, or the competition field).
export const PUTT_HOLES = [
  hole({
    id: 1,
    name: 'Bench Warmup',
    where: 'lab',
    par: 2,
    tip: 'Pull back anywhere to aim, and let go to putt.',
    outline: rect(30, 18, 70, 136),
    tee: [50, 122],
    cup: [50, 34],
  }),
  hole({
    id: 2,
    name: 'Dogleg Bench',
    where: 'lab',
    par: 2,
    tip: 'Around the corner. A bank off the wall works too.',
    outline: [
      [56, 136],
      [84, 136],
      [84, 16],
      [14, 16],
      [14, 50],
      [56, 50],
    ],
    tee: [70, 122],
    cup: [26, 32],
  }),
  hole({
    id: 3,
    name: 'Foam Patch',
    where: 'field',
    par: 2,
    tip: 'Foam tiles slow the ball a lot. Putt harder through them.',
    outline: rect(22, 16, 78, 136),
    tee: [50, 124],
    cup: [50, 30],
    zones: [{ kind: 'foam', r: [22, 66, 78, 92] }],
  }),
  hole({
    id: 4,
    name: 'Up the Ramp',
    where: 'lab',
    par: 2,
    tip: 'The ramp pushes back. Give it enough to reach the top.',
    outline: rect(28, 16, 72, 136),
    tee: [50, 124],
    cup: [50, 32],
    zones: [{ kind: 'slope', r: [28, 62, 72, 96], ax: 0, ay: 34 }],
  }),
  hole({
    id: 5,
    name: 'Cart Crossing',
    where: 'field',
    par: 2,
    tip: 'A robot cart drives across. Time your putt.',
    outline: rect(18, 16, 82, 136),
    tee: [50, 124],
    cup: [50, 30],
    carts: [{ r: [39, 70, 61, 82], dx: 16, dy: 0, period: 3.2, phase: 0 }],
  }),
  hole({
    id: 6,
    name: 'Bolt Bumpers',
    where: 'lab',
    par: 2,
    tip: 'Bolt heads bounce the ball. Find a clear line.',
    outline: rect(20, 16, 80, 136),
    tee: [50, 124],
    cup: [50, 30],
    posts: [
      { x: 50, y: 62, r: 3.2 },
      { x: 36, y: 80, r: 3.2 },
      { x: 64, y: 80, r: 3.2 },
      { x: 43, y: 98, r: 2.6 },
      { x: 57, y: 98, r: 2.6 },
    ],
  }),
  hole({
    id: 7,
    name: 'Spinning Intake',
    where: 'field',
    par: 2,
    tip: 'The intake spins in the gap. Wait for it to open up.',
    outline: rect(24, 16, 76, 136),
    blocks: [rect(24, 72, 41, 80), rect(59, 72, 76, 80)],
    tee: [50, 124],
    cup: [50, 30],
    spinners: [{ x: 50, y: 76, len: 5.5, speed: 0.4, arms: 2 }],
  }),
  hole({
    id: 8,
    name: 'Conveyor Run',
    where: 'lab',
    par: 2,
    tip: 'The belt carries the ball to the right. Aim left of the cup.',
    outline: rect(14, 16, 86, 136),
    tee: [72, 124],
    cup: [30, 30],
    zones: [{ kind: 'belt', r: [14, 64, 86, 86], ax: 30, ay: 0 }],
  }),
  hole({
    id: 9,
    name: 'Toolbox Maze',
    where: 'lab',
    par: 2,
    tip: 'Two toolboxes block the way. Go around them, one at a time.',
    outline: rect(14, 16, 86, 136),
    blocks: [rect(14, 96, 62, 104), rect(38, 54, 86, 62)],
    tee: [26, 124],
    cup: [72, 32],
  }),
  hole({
    id: 10,
    name: 'Field Corner',
    where: 'field',
    par: 2,
    tip: 'The field walls have cut corners. Use them.',
    outline: [
      [30, 14],
      [86, 14],
      [86, 120],
      [70, 136],
      [14, 136],
      [14, 30],
    ],
    blocks: [
      [
        [42, 66],
        [58, 66],
        [62, 80],
        [58, 94],
        [42, 94],
        [38, 80],
      ],
    ],
    tee: [74, 124],
    cup: [26, 28],
  }),
  hole({
    id: 11,
    name: 'Charging Dock',
    where: 'lab',
    par: 2,
    tip: 'Up the ramp to the dock, but not too hard: past the cup is off the bench.',
    outline: rect(26, 16, 74, 136),
    tee: [50, 124],
    cup: [50, 40],
    zones: [
      { kind: 'slope', r: [26, 66, 74, 92], ax: 0, ay: 30 },
      { kind: 'pit', r: [36, 16, 64, 25] },
    ],
  }),
  hole({
    id: 12,
    name: 'Wheel Well',
    where: 'field',
    par: 2,
    tip: 'A big wheel in the middle. Around the left or the right?',
    outline: rect(18, 16, 82, 136),
    posts: [{ x: 50, y: 76, r: 13 }],
    tee: [50, 124],
    cup: [50, 30],
  }),
  hole({
    id: 13,
    name: 'Pit Lane',
    where: 'field',
    par: 2,
    tip: 'Through the pit lane, past the cart, and up to the top.',
    outline: rect(10, 16, 90, 136),
    blocks: [rect(10, 48, 68, 56), rect(32, 96, 90, 104)],
    carts: [{ r: [44, 70, 56, 82], dx: 18, dy: 0, period: 3.6, phase: 0.3 }],
    tee: [78, 122],
    cup: [24, 30],
  }),
  hole({
    id: 14,
    name: 'Belt Swap',
    where: 'lab',
    par: 2,
    tip: 'Two belts, two ways. Straight up the middle is the quick way.',
    outline: rect(16, 16, 84, 136),
    tee: [50, 124],
    cup: [50, 30],
    zones: [
      { kind: 'belt', r: [16, 52, 84, 68], ax: -26, ay: 0 },
      { kind: 'belt', r: [16, 84, 84, 100], ax: 26, ay: 0 },
    ],
  }),
  hole({
    id: 15,
    name: 'Double Intake',
    where: 'field',
    par: 2,
    tip: 'Two intakes spin side by side. Pick a gap.',
    outline: rect(16, 16, 84, 136),
    blocks: [rect(16, 72, 25.5, 80), rect(43.5, 72, 56.5, 80), rect(74.5, 72, 84, 80)],
    spinners: [
      { x: 34.5, y: 76, len: 5.5, speed: 0.35, arms: 2 },
      { x: 65.5, y: 76, len: 5.5, speed: -0.35, arms: 2 },
    ],
    tee: [50, 124],
    cup: [50, 30],
  }),
  hole({
    id: 16,
    name: 'Foam Island',
    where: 'field',
    par: 2,
    tip: 'The cup sits on foam. Come in firm.',
    outline: rect(16, 16, 84, 136),
    zones: [{ kind: 'foam', r: [34, 20, 66, 52] }],
    posts: [
      { x: 30, y: 70, r: 3 },
      { x: 70, y: 70, r: 3 },
    ],
    tee: [50, 124],
    cup: [50, 34],
  }),
  hole({
    id: 17,
    name: 'Inspection Box',
    where: 'lab',
    par: 2,
    tip: 'The cup is in a box that opens to the side. Bank it in.',
    outline: rect(14, 16, 86, 136),
    blocks: [rect(34, 22, 66, 27), rect(61, 27, 66, 58), rect(34, 53, 61, 58)],
    tee: [40, 124],
    cup: [46, 40],
  }),
  hole({
    id: 18,
    name: 'Final Match',
    where: 'field',
    par: 2,
    tip: 'Everything at once: the ramp, the cart and the intake.',
    outline: rect(14, 16, 86, 136),
    blocks: [rect(14, 44, 41, 51), rect(59, 44, 86, 51)],
    zones: [{ kind: 'slope', r: [14, 98, 86, 116], ax: 0, ay: 26 }],
    carts: [{ r: [40, 70, 56, 80], dx: 22, dy: 0, period: 3.4, phase: 0 }],
    spinners: [{ x: 50, y: 47.5, len: 5.5, speed: 0.45, arms: 2 }],
    tee: [50, 128],
    cup: [50, 28],
  }),
];
export const PUTT_COUNT = PUTT_HOLES.length;
export const PUTT_PARS = PUTT_HOLES.map((h) => h.par);
// 3.9: every hole is par 2 (a careful player sinks each in 1 or 2). The pars
// before, kept so a best made under them still counts (a best is strokes,
// so an old one is never better than it could be today).
export const PUTT_PARS_V1 = [2, 2, 2, 2, 2, 2, 3, 3, 3, 2, 2, 2, 3, 3, 3, 2, 2, 3];
export const puttHole = (n) => PUTT_HOLES[n - 1] || null;
// The fewest strokes a hole can take, and the most at a difficulty.
export const puttMaxStrokes = (n, mode) => puttLimit(PUTT_PARS[n - 1] || 3, mode);
// The most a kept best can be: the limit then or now, whichever is more.
export const puttKeptMax = (n, mode) => puttLimit(Math.max(PUTT_PARS[n - 1] || 3, PUTT_PARS_V1[n - 1] || 3), mode);

// ---------- Infinite ----------
// Hole k (0, 1, 2…) of the endless course from `seed`: the same seed and k
// always make the same hole. It's a path through a 3 × 4 grid of rooms,
// bottom to top, with more turns and more in the way further on.
const COLS = 3;
const ROWS = 4;
const X0 = 6;
const Y0 = 10;
const CW = (PUTT_W - 2 * X0) / COLS;
const CH = (PUTT_H - 14 - Y0) / ROWS;
export function buildPuttInf(seed, k) {
  const r = seeded(((seed >>> 0) ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0);
  const rand = () => r.next() / 4294967296;
  const tier = puttRules(INFINITE, k).tier;
  // The path: from a room on the bottom row up to one on the top row,
  // with sideways steps (more of them further on).
  let col = Math.floor(rand() * COLS);
  let row = ROWS - 1;
  const path = [[col, row]];
  const turnChance = Math.min(0.75, 0.25 + tier * 0.09);
  while (row > 0) {
    if (rand() < turnChance) {
      const dir = col === 0 ? 1 : col === COLS - 1 ? -1 : rand() < 0.5 ? -1 : 1;
      const steps = tier > 2.5 && rand() < 0.4 && ((dir > 0 && col === 0) || (dir < 0 && col === COLS - 1)) ? 2 : 1;
      for (let s = 0; s < steps; s++) {
        col += dir;
        path.push([col, row]);
      }
    }
    row--;
    path.push([col, row]);
  }
  const key = (c, rw) => `${c},${rw}`;
  const on = new Set(path.map(([c, rw]) => key(c, rw)));
  const link = new Set();
  for (let i = 1; i < path.length; i++) {
    link.add(`${key(...path[i - 1])}|${key(...path[i])}`);
    link.add(`${key(...path[i])}|${key(...path[i - 1])}`);
  }
  const cx = (c) => X0 + CW * (c + 0.5);
  const cy = (rw) => Y0 + CH * (rw + 0.5);
  const rx = (c) => X0 + CW * c;
  const ry = (rw) => Y0 + CH * rw;
  // Walls: each room's sides that don't open into the next room on the path.
  const walls = [];
  const floor = [];
  for (const [c, rw] of path) {
    floor.push(rect(rx(c), ry(rw), rx(c + 1), ry(rw + 1)));
    const sides = [
      [c, rw - 1, rx(c), ry(rw), rx(c + 1), ry(rw)],
      [c + 1, rw, rx(c + 1), ry(rw), rx(c + 1), ry(rw + 1)],
      [c, rw + 1, rx(c + 1), ry(rw + 1), rx(c), ry(rw + 1)],
      [c - 1, rw, rx(c), ry(rw + 1), rx(c), ry(rw)],
    ];
    for (const [nc, nr, ax, ay, bx, by] of sides) if (!link.has(`${key(c, rw)}|${key(nc, nr)}`)) walls.push([ax, ay, bx, by]);
  }
  // Openings between rooms on the path but not next on it would let a ball
  // skip ahead; walls go there too (they're in the loop above: `link` has
  // only the path's own steps).
  void on;
  const first = path[0];
  const last = path[path.length - 1];
  const tee = [cx(first[0]), ry(first[1] + 1) - 8];
  const cup = [cx(last[0]) + (rand() - 0.5) * CW * 0.35, ry(last[1]) + 9 + rand() * 6];
  const h = { id: k + 1, name: `Hole ${k + 1}`, where: k % 2 ? 'field' : 'lab', tip: '', tee, cup, floor, walls, blocks: [], posts: [], zones: [], spinners: [], carts: [], seed, k };
  // Things in the way, in rooms between the first and the last, more of them
  // and more kinds further on. Each sits off the room's middle line so the
  // way through stays open.
  const mids = path.slice(1, -1);
  const want = Math.min(mids.length, Math.floor(tier * 0.8 + rand() * 1.6));
  const used = new Set();
  for (let n = 0; n < want; n++) {
    const i = Math.floor(rand() * mids.length);
    if (used.has(i)) continue;
    used.add(i);
    const [c, rw] = mids[i];
    const prev = path[path.indexOf(mids[i]) - 1];
    const next = path[path.indexOf(mids[i]) + 1];
    const vertical = prev[0] === c && next[0] === c;
    const horizontal = prev[1] === rw && next[1] === rw;
    const kinds = ['post'];
    if (tier >= 1) kinds.push('foam');
    if (tier >= 1.6 && vertical) kinds.push('slope');
    if (tier >= 2.2 && (vertical || horizontal)) kinds.push('belt');
    if (tier >= 2.8 && vertical) kinds.push('cart');
    if (tier >= 3.4 && vertical) kinds.push('spinner');
    const kind = kinds[Math.floor(rand() * kinds.length)];
    const x0 = rx(c);
    const y0 = ry(rw);
    const x1 = rx(c + 1);
    const y1 = ry(rw + 1);
    if (kind === 'post') {
      const side = rand() < 0.5 ? -1 : 1;
      h.posts.push({ x: cx(c) + side * CW * 0.22, y: cy(rw) + (rand() - 0.5) * 6, r: 2.4 + rand() * 1.2 });
    } else if (kind === 'foam') h.zones.push({ kind: 'foam', r: [x0, cy(rw) - 6, x1, cy(rw) + 6] });
    else if (kind === 'slope') h.zones.push({ kind: 'slope', r: [x0, y0 + 6, x1, y1 - 6], ax: 0, ay: 18 + tier * 3 });
    else if (kind === 'belt') h.zones.push({ kind: 'belt', r: vertical ? [x0, cy(rw) - 6, x1, cy(rw) + 6] : [cx(c) - 6, y0, cx(c) + 6, y1], ax: vertical ? (rand() < 0.5 ? -22 : 22) : 0, ay: vertical ? 0 : rand() < 0.5 ? -22 : 22 });
    else if (kind === 'cart') h.carts.push({ r: [cx(c) - 5, cy(rw) - 4, cx(c) + 5, cy(rw) + 4], dx: CW / 2 - 10, dy: 0, period: 3.4, phase: rand() });
    else h.spinners.push({ x: cx(c), y: cy(rw), len: Math.min(9, CW / 2 - 6), speed: rand() < 0.5 ? 0.35 : -0.35, arms: 2 });
  }
  // Par: 2, one more for a long way round (6 rooms or more) and one more for
  // something moving in the way. (About what a careful player takes, plus
  // one, like the 18 holes.)
  h.par = 2 + (path.length >= 6 ? 1 : 0) + (h.carts.length || h.spinners.length ? 1 : 0);
  return h;
}

// Infinite's spare strokes after a hole sunk in `strokes` (par − strokes more).
export const spareAfter = (spare, par, strokes) => Math.min(PUTT_INF_SPARE_MAX, spare + par - strokes);
// The most holes a run of `ms` can sink: each takes at least PUTT_INF_SEC
// (the game holds each new hole a moment before the first putt).
export const PUTT_INF_SEC = 1.2;
export const PUTT_INF_MAX = 9999;
export const puttInfMax = (ms) => Math.min(PUTT_INF_MAX, Math.floor(ms / 1000 / PUTT_INF_SEC) + 1);
