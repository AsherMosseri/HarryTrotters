// Pet Rally's levels (3.2): side-view tracks for the car game on the pet
// screen (src/petgames/rally.js drives on them). Each level is a list of
// pieces laid end to end; buildLevel turns it into a ground line (x always
// going right, so the ground is a height for each x) plus what to draw on it.
// Plain data and math, no Firebase: the app plays it, and the server reads
// each level's length to check a reported time is possible
// (shared/petgames.js).
//
// 3.5: ten harder levels (11–20) with new pieces, the six difficulties
// (RALLY_MODES: how the car handles, how loose the pet sits, how wide the
// gaps are) and Infinite, one endless track from a seed that gets harder the
// further it goes (buildInfinite, extendLevel).
//
// Units are meters, y up. Pieces:
//   ['flat', len]
//   ['hills', len, amp, waves]     smooth rolling hills that end where they start
//   ['bumps', len, amp, count]     short sharp bumps
//   ['slope', len, dy]             an S-shaped climb (dy > 0) or drop
//   ['ramp', len, h]               a kicker that lifts h, then drops off steeply
//   ['gap', width, depth]          a pit with water: jump it or splash
//   ['bridge', len, sag]           a wooden bridge over a river (it sags a bit)
//   ['steps', count, h, w]         rounded steps up (h > 0) or down
//   ['cones', ...xs]               traffic cones to drive past (just for show)
// New in 3.5:
//   ['on', 'ice' | 'mud' | 'ground'] the ground from here on: ice has little
//                                  grip, mud is sticky and slow
//   ['wind', len, force]           wind over the next len meters (+ pushes
//                                  forward, − against you); lays no ground
//   ['seesaw', len, tilt]          a plank over a pit, on a pivot: it tips when
//                                  the car passes its middle
//   ['pistons', count, w, amp, period] platforms over a pit going up and down
//   ['crumble', len]               old boards over a pit: each one drops a
//                                  moment after a wheel touches it
//   ['cliff', drop, len]           a sharp edge, then a steep landing slope down

// How each difficulty plays (shared/petModes.js). Handling: grip (tires),
// drive (motor), spinMax (top wheel speed, rad/s), airTilt (how hard the
// buttons tip the car in the air). The pet's seat: belt (held in), rim (how
// far it can lift before it's out, m), toss (how hard a big, level pop
// throws it over the side), hold (how hard the pet holds on, in
// g: a bump that drops the car away faster than that lifts it), bounce (0
// soaks a bump up, 1 springs it back). The track: gapScale (pits and jumps get wider), wind (×),
// crumble (seconds a board holds), pistons (× their speed), ice (grip there).
export const RALLY_MODES = {
  easy: { grip: 1.3, drive: 2.5, spinMax: 33, airTilt: 8.5, belt: true, rim: 0.4, toss: 0, hold: 2.5, bounce: 0.1, gapScale: 0.9, wind: 0.6, crumble: 1.3, pistons: 0.8, ice: 0.45 },
  normal: { grip: 1.15, drive: 2.6, spinMax: 33, airTilt: 10, belt: false, rim: 0.25, toss: 1.3, hold: 0.8, bounce: 0.5, gapScale: 1, wind: 1, crumble: 0.9, pistons: 1, ice: 0.34 },
  hard: { grip: 1.05, drive: 2.75, spinMax: 34, airTilt: 11.5, belt: false, rim: 0.22, toss: 1.8, hold: 0.7, bounce: 0.55, gapScale: 1.03, wind: 1.15, crumble: 0.75, pistons: 1.1, ice: 0.3 },
  harder: { grip: 0.95, drive: 2.9, spinMax: 35, airTilt: 13, belt: false, rim: 0.2, toss: 1.4, hold: 0.6, bounce: 0.6, gapScale: 1.06, wind: 1.3, crumble: 0.62, pistons: 1.2, ice: 0.26 },
  wayharder: { grip: 0.86, drive: 3.0, spinMax: 36, airTilt: 14.5, belt: false, rim: 0.18, toss: 1.45, hold: 0.5, bounce: 0.65, gapScale: 1.09, wind: 1.45, crumble: 0.52, pistons: 1.3, ice: 0.23 },
  impossible: { grip: 0.76, drive: 3.1, spinMax: 37, airTilt: 16, belt: false, rim: 0.15, toss: 1.5, hold: 0.4, bounce: 0.7, gapScale: 1.12, wind: 1.6, crumble: 0.44, pistons: 1.45, ice: 0.2 },
  // 3.9: way past Impossible.
  nightmare: { grip: 0.62, drive: 3.25, spinMax: 38.5, airTilt: 18.5, belt: false, rim: 0.1, toss: 3.5, hold: 0.25, bounce: 0.8, gapScale: 1.17, wind: 2, crumble: 0.36, pistons: 1.7, ice: 0.16 },
};
// Infinite drives like Normal; the track itself gets harder.
RALLY_MODES.infinite = { ...RALLY_MODES.normal };
export const rallyMode = (mode) => RALLY_MODES[mode] || RALLY_MODES.normal;

export const RALLY_LEVELS = [
  { id: 1, name: 'Pit Lane', tip: 'Hold Gas and roll to the flag.', pieces: [['flat', 10], ['hills', 36, 1.2, 2], ['flat', 6], ['bumps', 14, 0.25, 4], ['flat', 12]] },
  { id: 2, name: 'Practice Field', tip: 'Ease off on the big hills.', pieces: [['flat', 8], ['hills', 40, 2.4, 2], ['slope', 14, 3], ['hills', 30, 1.6, 2], ['slope', 14, -3], ['flat', 12]] },
  { id: 3, name: 'Bumpy Backlot', tip: 'Bumps bounce you. Keep it steady.', pieces: [['flat', 8], ['bumps', 24, 0.4, 7], ['hills', 24, 1.6, 1], ['bumps', 22, 0.5, 6], ['steps', 4, 0.45, 3.4], ['flat', 12]] },
  { id: 4, name: 'Bridge Day', tip: 'Bridges sag in the middle.', pieces: [['flat', 10], ['slope', 10, 1.5], ['bridge', 22, 0.9], ['hills', 26, 1.8, 2], ['bridge', 28, 1.2], ['slope', 10, -1.5], ['flat', 12]] },
  { id: 5, name: 'First Jump', tip: 'Speed up for the ramp. Tap Brake in the air to tip the nose down.', pieces: [['flat', 14], ['ramp', 7, 1.6], ['flat', 16], ['hills', 26, 1.8, 2], ['ramp', 7, 1.8], ['flat', 14]] },
  { id: 6, name: 'Gear Hills', tip: 'Steep climbs: Gas lifts the nose, Brake tips it down.', pieces: [['flat', 8], ['hills', 34, 3.2, 2], ['slope', 16, 4.5], ['hills', 26, 2.2, 2], ['slope', 16, -4.5], ['hills', 30, 3.4, 2], ['flat', 12]] },
  { id: 7, name: 'Over the Pit', tip: 'Full speed off the ramp to clear the water.', pieces: [['flat', 16], ['ramp', 7, 1.5], ['gap', 4.5, 4], ['flat', 12], ['bumps', 14, 0.4, 4], ['flat', 12], ['ramp', 7, 1.6], ['gap', 5.5, 4], ['flat', 14]] },
  { id: 8, name: 'River Run', tip: 'Bridges, bumps and a jump. Steady wins.', pieces: [['flat', 10], ['bridge', 24, 1.2], ['bumps', 18, 0.5, 5], ['slope', 12, 2.5], ['bridge', 26, 1.5], ['flat', 12], ['ramp', 7, 2.1], ['gap', 6, 4], ['hills', 28, 2, 2], ['flat', 12]] },
  { id: 9, name: 'Stair Climb', tip: 'Big steps. Keep the nose down.', pieces: [['flat', 10], ['steps', 5, 0.6, 3.6], ['hills', 24, 2.4, 1], ['steps', 5, -0.6, 3.6], ['bumps', 16, 0.55, 5], ['steps', 6, 0.55, 3.2], ['flat', 18], ['ramp', 7, 2.2], ['gap', 6, 5], ['flat', 14]] },
  { id: 10, name: 'Championship', tip: 'Everything at once. You and your pet can do it.', pieces: [['flat', 12], ['hills', 30, 3, 2], ['ramp', 7, 1.6], ['gap', 5.5, 5], ['flat', 10], ['bridge', 26, 1.5], ['steps', 4, 0.6, 3.4], ['bumps', 18, 0.6, 5], ['slope', 14, -3], ['flat', 10], ['ramp', 7, 2.3], ['gap', 6.5, 5], ['flat', 8], ['hills', 30, 3.4, 2], ['flat', 14]] },
  // 3.5: harder levels, with the new pieces.
  { id: 11, name: 'Seesaw Scrimmage', tip: 'Creep up the seesaw. It tips when you pass the middle.', pieces: [['flat', 10], ['hills', 24, 1.4, 2], ['flat', 6], ['seesaw', 9, 0.3], ['flat', 10], ['bumps', 14, 0.4, 4], ['flat', 6], ['seesaw', 10, 0.32], ['flat', 12]] },
  { id: 12, name: 'Linear Slides', tip: 'The slides go up and down. Take them slowly.', pieces: [['flat', 12], ['pistons', 4, 2.6, 0.22, 2.4], ['flat', 10], ['hills', 20, 1.6, 1], ['flat', 6], ['pistons', 6, 2.4, 0.3, 2], ['flat', 12]] },
  { id: 13, name: 'Cold Storage', tip: 'Ice! Easy on the gas, or the wheels just spin.', pieces: [['flat', 8], ['on', 'ice'], ['flat', 10], ['hills', 30, 1.4, 2], ['on', 'ground'], ['flat', 6], ['on', 'ice'], ['slope', 18, 2.2], ['flat', 8], ['slope', 16, -2.2], ['on', 'ground'], ['flat', 6], ['ramp', 7, 1.5], ['gap', 4.5, 4], ['flat', 12]] },
  { id: 14, name: 'Rainy Outreach', tip: 'Mud slows you down. Build up speed before the jumps.', pieces: [['flat', 10], ['on', 'mud'], ['flat', 12], ['bumps', 14, 0.3, 4], ['on', 'ground'], ['flat', 10], ['ramp', 7, 1.6], ['gap', 4.8, 4], ['flat', 8], ['on', 'mud'], ['hills', 24, 1.4, 2], ['on', 'ground'], ['flat', 12], ['ramp', 7, 1.8], ['gap', 5.2, 4], ['flat', 12]] },
  { id: 15, name: 'Wind Tunnel Test', tip: 'Wind pushes you around. Keep the nose level in the air.', pieces: [['flat', 10], ['wind', 40, -4], ['hills', 30, 1.8, 2], ['flat', 10], ['wind', 30, 3.5], ['flat', 8], ['ramp', 7, 1.8], ['gap', 6, 4], ['flat', 12], ['wind', 30, -5], ['bumps', 16, 0.4, 4], ['flat', 14]] },
  { id: 16, name: 'Old Bleachers', tip: 'The boards drop right after you touch them. Don’t stop!', pieces: [['flat', 14], ['crumble', 14], ['flat', 8], ['hills', 20, 1.6, 1], ['flat', 8], ['crumble', 20], ['flat', 10], ['ramp', 7, 1.5], ['gap', 5, 4], ['flat', 12]] },
  { id: 17, name: 'Loading Dock', tip: 'Big drops. Tap Brake in the air so your pet lands softly.', pieces: [['flat', 10], ['slope', 14, 3.5], ['flat', 8], ['cliff', 3.5, 8], ['flat', 10], ['slope', 12, 3], ['flat', 6], ['cliff', 4.5, 9], ['flat', 8], ['bumps', 12, 0.4, 3], ['flat', 12]] },
  { id: 18, name: 'Inspection Line', tip: 'Steps, ice, a seesaw and slides. Slow and steady passes.', pieces: [['flat', 8], ['steps', 4, 0.5, 3.4], ['flat', 4], ['on', 'ice'], ['flat', 8], ['on', 'ground'], ['seesaw', 10, 0.3], ['flat', 8], ['pistons', 5, 2.4, 0.28, 2.2], ['flat', 8], ['on', 'ice'], ['hills', 24, 1.6, 2], ['on', 'ground'], ['steps', 4, -0.5, 3.4], ['flat', 12]] },
  { id: 19, name: 'Alliance Selection', tip: 'Wind, falling boards and a drop. Pick your moment.', pieces: [['flat', 12], ['wind', 36, -4], ['crumble', 16], ['flat', 8], ['slope', 12, 3], ['flat', 6], ['cliff', 4, 8], ['flat', 10], ['ramp', 7, 2], ['gap', 6, 5], ['flat', 8], ['on', 'mud'], ['bumps', 14, 0.4, 4], ['on', 'ground'], ['flat', 6], ['seesaw', 10, 0.3], ['flat', 12]] },
  { id: 20, name: 'World Championship', tip: 'Every trick in the book. Your pet believes in you.', pieces: [['flat', 12], ['hills', 28, 2.4, 2], ['flat', 4], ['ramp', 7, 1.8], ['gap', 6, 5], ['flat', 8], ['crumble', 16], ['flat', 8], ['seesaw', 10, 0.3], ['flat', 8], ['on', 'ice'], ['hills', 20, 1.4, 1], ['on', 'ground'], ['flat', 6], ['wind', 30, -5], ['pistons', 5, 2.4, 0.3, 2], ['flat', 10], ['slope', 12, 3.5], ['flat', 6], ['cliff', 5, 9], ['flat', 10], ['ramp', 7, 2.2], ['gap', 6.5, 5], ['flat', 8], ['steps', 4, 0.6, 3.4], ['flat', 14]] },
];
export const RALLY_COUNT = RALLY_LEVELS.length;
// The first ten (3.2); their Normal bests from before 3.5 still count.
export const CLASSIC_COUNT = 10;
export const rallyLevel = (n) => RALLY_LEVELS[n - 1] || null;

const STEP = 0.5;
const r3 = (n) => Math.round(n * 1000) / 1000;

// A track being laid, piece by piece (a level is one, finished).
function newTrack() {
  return {
    pts: [[-30, 0]],
    kind: [], // per segment: 'ground' | 'ice' | 'mud' | 'bridge' | 'pit'
    water: [],
    props: [],
    wind: [], // [x0, x1, force]
    seesaws: [], // { px, py, half, tilt } (a pivoting plank)
    pistons: [], // { x0, x1, y, amp, period, phase } (a platform going up and down)
    planks: [], // { x0, x1, y, hold } (a board that drops `hold` s after a touch)
    x: 0,
    y: 0,
    minY: 0,
    mat: 'ground',
  };
}
function to(T, nx, ny, k) {
  T.pts.push([r3(nx), r3(ny)]);
  T.kind.push(k || T.mat);
  T.minY = Math.min(T.minY, ny);
}
// A pit with water between x0 and x1 (the walls are steep). The water
// says what's over it: 'gap' (nothing: jump it), 'seesaw', 'pistons' or 'crumble'.
function pit(T, x0, x1, depth, over = 'gap') {
  const bottom = T.y - depth;
  to(T, x0 + 0.3, bottom, 'pit');
  to(T, x1 - 0.3, bottom, 'pit');
  to(T, x1, T.y, 'pit');
  T.water.push([x0, x1, bottom + depth * 0.55, over]);
}

// Lays one piece on the end. o: { gapScale, wind, crumble, pistons } from the
// difficulty (RALLY_MODES), or the Infinite track's own.
function lay(T, [type, a, b, c, d], o) {
  const { x, y } = T;
  if (type === 'flat') {
    for (let s = STEP * 4; s <= a + 1e-9; s += STEP * 4) to(T, x + s, y);
    if (a % (STEP * 4) > 1e-6) to(T, x + a, y);
    T.x += a;
  } else if (type === 'hills') {
    // amp up and back down, `waves` times (cosine, so slopes start flat).
    const steps = Math.max(4, Math.round(a / STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      to(T, x + a * t, y + (b * (1 - Math.cos(2 * Math.PI * c * t))) / 2);
    }
    T.x += a;
  } else if (type === 'bumps') {
    const w = a / c;
    for (let k = 0; k < c; k++) {
      const x0 = x + k * w;
      const flat = w * 0.35;
      to(T, x0 + flat, y);
      const bw = w - flat;
      for (let i = 1; i <= 6; i++) to(T, x0 + flat + (bw * i) / 6, y + b * Math.sin((Math.PI * i) / 6));
    }
    T.x += a;
  } else if (type === 'slope') {
    const steps = Math.max(4, Math.round(a / STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      to(T, x + a * t, y + (b * (1 - Math.cos(Math.PI * t))) / 2);
    }
    T.x += a;
    T.y += b;
  } else if (type === 'ramp') {
    // A curved kicker: flat at the start, steepest at the lip.
    const steps = Math.max(6, Math.round(a / STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      to(T, x + a * t, y + b * t * t);
    }
    T.props.push({ kind: 'ramp', x: x + a, y: y + b, h: b });
    // the drop back down, steep but not a wall (the ground is one height per x)
    to(T, x + a + 0.35, y);
    T.x += a + 0.35;
  } else if (type === 'gap') {
    const width = r3(a * o.gapScale);
    pit(T, x, x + width, b);
    T.x += width;
  } else if (type === 'bridge') {
    // The deck sags like a rope bridge; posts at both ends, a river below.
    const steps = Math.max(6, Math.round(a / STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      to(T, x + a * t, y - b * Math.sin(Math.PI * t), 'bridge');
    }
    T.water.push([x, x + a, y - b - 1.6, 'river']);
    T.props.push({ kind: 'post', x, y }, { kind: 'post', x: x + a, y });
    T.x += a;
  } else if (type === 'steps') {
    // b: rise of each step (negative goes down), c: tread length.
    let sx = x;
    for (let k = 0; k < a; k++) {
      to(T, sx + c * 0.55, T.y);
      const edge = Math.max(1, Math.abs(b) * 2.2);
      for (let i = 1; i <= 4; i++) {
        const t = i / 4;
        to(T, sx + c * 0.55 + edge * t, T.y + (b * (1 - Math.cos(Math.PI * t))) / 2);
      }
      T.y += b;
      to(T, sx + c, T.y);
      sx += c;
    }
    T.x = sx;
  } else if (type === 'on') {
    T.mat = a === 'ice' || a === 'mud' ? a : 'ground';
  } else if (type === 'wind') {
    T.wind.push([x, x + a, r3(b * o.wind)]);
  } else if (type === 'seesaw') {
    // The plank's left end rests on the ground; past the pivot it tips and
    // its right end comes down on the far side. A pit under it.
    const half = a / 2;
    const tilt = b;
    const xl = x + 0.4;
    const px = xl + half * Math.cos(tilt);
    const xr = px + half * Math.cos(tilt);
    to(T, xl + 0.3, y);
    T.y = y;
    pit(T, xl + 0.3, xr - 0.3, 3.2, 'seesaw');
    to(T, xr + 0.4, y);
    T.seesaws.push({ px: r3(px), py: r3(y + half * Math.sin(tilt)), half, tilt });
    T.x = xr + 0.4;
  } else if (type === 'pistons') {
    // count platforms w long, 0.4 m apart, each going amp up and down.
    const period = r3(d / o.pistons);
    const x0 = x + 0.5;
    const span = a * b + (a - 1) * 0.4;
    to(T, x0, y);
    pit(T, x0, x0 + span, 3.4, 'pistons');
    for (let i = 0; i < a; i++) {
      const p0 = x0 + i * (b + 0.4);
      T.pistons.push({ x0: r3(p0), x1: r3(p0 + b), y, amp: c, period, phase: r3(i * 0.7) });
    }
    to(T, x0 + span + 0.5, y);
    T.x = x0 + span + 0.5;
  } else if (type === 'crumble') {
    // Boards 1.2 m long, flush with the ground at both ends, over a pit.
    const n = Math.max(2, Math.round(a / 1.2));
    const w = a / n;
    pit(T, x, x + a, 3.4, 'crumble');
    for (let i = 0; i < n; i++) T.planks.push({ x0: r3(x + i * w + 0.01), x1: r3(x + (i + 1) * w - 0.01), y, hold: o.crumble });
    T.props.push({ kind: 'post', x, y }, { kind: 'post', x: x + a, y });
    T.x += a;
  } else if (type === 'cliff') {
    // A sharp lip, then a landing slope that starts steep and flattens out.
    to(T, x + 0.3, y - a * 0.3);
    const steps = Math.max(6, Math.round(b / STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      to(T, x + 0.3 + b * t, y - a * 0.3 - a * 0.7 * (1 - (1 - t) * (1 - t)));
    }
    T.props.push({ kind: 'edge', x, y });
    T.x += 0.3 + b;
    T.y -= a;
  }
}

// Field gear along the way (only drawn): a cone or a gear on a stick on
// flat ground, every 31 m from `from` to `till`.
function decorate(T, from, till) {
  for (let gx = from; gx < till; gx += 31) {
    const gy = groundAt(T, gx);
    const flat = Math.abs(groundAt(T, gx - 0.6) - gy) + Math.abs(groundAt(T, gx + 0.6) - gy) < 0.15;
    const inPit = T.water.some(([a, b]) => gx > a - 1 && gx < b + 1) || T.seesaws.some((s) => Math.abs(gx - s.px) < s.half + 1) || T.pistons.some((p) => gx > p.x0 - 1 && gx < p.x1 + 1);
    if (flat && !inPit) T.props.push({ kind: Math.round(gx) % 2 ? 'cone' : 'gear', x: gx, y: gy });
  }
}

// The ground of level n at a difficulty (shared/petModes.js): { pts:
// [[x, y]…], kind: [per segment], water: [[x0, x1, y]…], props: [{ kind, x, y }],
// wind, seesaws, pistons, planks, startX, flagX, length, killY, ice }.
// n can also be a level of your own ({ id, name, tip, pieces }), for tests.
export function buildLevel(n, mode = 'normal') {
  const lv = typeof n === 'object' ? n : rallyLevel(n);
  if (!lv) return null;
  const M = rallyMode(mode);
  const T = newTrack();
  to(T, 0, 0);
  for (const piece of lv.pieces) lay(T, piece, M);
  const length = T.x;
  // The run-out after the flag.
  for (let s = 2; s <= 30; s += 2) to(T, T.x + s, T.y);
  const flagX = length - 4;
  const fy = groundAt(T, flagX);
  T.props.push({ kind: 'flag', x: flagX, y: fy });
  // Cones by the start line and some field gear along the way (only drawn).
  T.props.push({ kind: 'cone', x: 2.5, y: 0 }, { kind: 'cone', x: 4.2, y: 0 });
  decorate(T, 22, length - 10);
  const { pts, kind, water, props, wind, seesaws, pistons, planks, minY } = T;
  return { n: lv.id, name: lv.name, tip: lv.tip, mode, pts, kind, water, props, wind, seesaws, pistons, planks, ice: M.ice, startX: 2.4, flagX, length, killY: minY - 1.5 };
}

// ---------- Infinite ----------
// One endless track from a seed. extendLevel lays more of it as the car
// gets near the end; the same seed always lays the same track, however it's
// called. It gets harder every INF_TIER meters: bigger hills, wider jumps,
// then ice and mud, seesaws, slides, falling boards, wind and drops.
export const INF_TIER = 250;
export const INF_MAX_TIER = 8;
export const infTier = (x) => Math.min(INF_MAX_TIER, Math.max(0, x) / INF_TIER);

function rnd(T) {
  T.rs = (T.rs + 0x6d2b79f5) >>> 0;
  let t = T.rs;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function buildInfinite(seed = 1) {
  const T = newTrack();
  T.rs = seed >>> 0 || 1;
  T.seed = seed >>> 0 || 1;
  to(T, 0, 0);
  lay(T, ['flat', 16], {});
  const level = Object.assign(T, { n: 0, infinite: true, name: 'Infinite', tip: 'Drive as far as you can. It gets harder the further you go.', mode: 'infinite', ice: RALLY_MODES.normal.ice, startX: 2.4, flagX: Infinity, length: Infinity, killY: -1.5, decorated: 22, marked: 0 });
  level.props.push({ kind: 'cone', x: 2.5, y: 0 }, { kind: 'cone', x: 4.2, y: 0 });
  extendLevel(level, 160);
  return level;
}

// The next piece of the Infinite track at tier t (0 at the start, up to INF_MAX_TIER).
function nextPieces(T, t) {
  const r = () => rnd(T);
  const pick = (lo, hi) => lo + (hi - lo) * r();
  const o = { gapScale: 1, wind: 1, crumble: Math.max(0.45, 1 - t * 0.07), pistons: 1 + t * 0.06 };
  // Stay near y = 0: climbs when low, drops when high.
  const up = T.y < -6 ? 1 : T.y > 6 ? -1 : r() < 0.5 ? 1 : -1;
  const menu = [
    [1, 0, () => {
      // No steeper than the classic levels' biggest hills.
      const len = pick(18, 30);
      const waves = Math.round(pick(1, 2.5));
      return [['hills', len, Math.min(3.4, pick(0.8, 1.4) + t * 0.3, (0.2 * len) / waves), waves]];
    }],
    [0.7, 0, () => {
      const len = pick(10, 18);
      return [['bumps', len, Math.min(0.5, 0.25 + t * 0.04), Math.max(2, Math.round(len / pick(3, 4.2)))]];
    }],
    [0.7, 0.3, () => [['slope', pick(10, 16), up * Math.min(4.5, 1.5 + t * 0.4)]]],
    [1, 0.6, () => [['flat', 12 + t], ['ramp', 7, Math.min(2.3, 1.4 + t * 0.12)], ['gap', Math.min(7, 3.6 + t * 0.45), 4.5], ['flat', 8]]],
    [0.5, 0.4, () => [['bridge', pick(18, 26), Math.min(1.8, 0.8 + t * 0.15)]]],
    [0.6, 1.2, () => [['steps', Math.round(pick(3, 5)), up * Math.min(0.6, 0.4 + t * 0.03), 3.4]]],
    [0.6, 1.6, () => [['on', 'ice'], ['hills', pick(16, 24), Math.min(2, 1 + t * 0.12), 1], ['on', 'ground']]],
    [0.5, 1.6, () => [['on', 'mud'], ['flat', 4], ['bumps', pick(10, 16), 0.3, 3], ['on', 'ground'], ['flat', 6]]],
    [0.7, 2.2, () => [['flat', 6], ['seesaw', pick(9, 10.5), 0.3], ['flat', 6]]],
    [0.7, 2.6, () => [['flat', 6], ['pistons', Math.round(pick(3, 6)), 2.4, Math.min(0.32, 0.2 + t * 0.015), 2.2], ['flat', 6]]],
    [0.7, 3, () => [['flat', 8], ['crumble', pick(12, 20)], ['flat', 6]]],
    [0.6, 3.4, () => [['wind', 32, (r() < 0.7 ? -1 : 1) * Math.min(6, 3 + t * 0.4)], ['hills', 26, 1.6, 2]]],
    [0.6, 3.8, () => [['slope', 12, Math.min(4, 2.5 + t * 0.2)], ['flat', 6], ['cliff', Math.min(6, 3 + t * 0.35), 8]]],
  ].filter(([, from]) => t >= from);
  let total = 0;
  for (const [w] of menu) total += w;
  let roll = r() * total;
  let chosen = menu[0][2];
  for (const [w, , fn] of menu) {
    roll -= w;
    if (roll <= 0) {
      chosen = fn;
      break;
    }
  }
  // A breather between pieces, shorter as it gets harder.
  return { pieces: [...chosen(), ['flat', Math.max(4, Math.round(10 - t))]], o };
}

// Lays the Infinite track up to at least x = till.
export function extendLevel(level, till) {
  if (!level?.infinite) return level;
  while (level.x < till) {
    const { pieces, o } = nextPieces(level, infTier(level.x));
    for (const p of pieces) lay(level, p, o);
  }
  decorate(level, level.decorated, level.x - 6);
  level.decorated = Math.max(level.decorated, Math.floor((level.x - 6 - 22) / 31) * 31 + 22 + 31);
  // A sign every 100 m.
  for (let m = level.marked + 100; m < level.x - 2; m += 100) {
    level.props.push({ kind: 'sign', x: m + level.startX, y: groundAt(level, m + level.startX), text: `${m} m` });
    level.marked = m;
  }
  level.killY = level.minY - 1.5;
  return level;
}

// The ground's height at x (the first segment that covers it).
export function groundAt(level, x) {
  const { pts } = level;
  let lo = 0;
  let hi = pts.length - 1;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[hi][0]) return pts[hi][1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][0] <= x) lo = mid;
    else hi = mid;
  }
  const [x0, y0] = pts[lo];
  const [x1, y1] = pts[hi];
  return x1 === x0 ? Math.max(y0, y1) : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

// The level lengths, for the server's "is this time possible" check: at
// Normal (RALLY_LENGTHS, as before), and at any difficulty.
export const RALLY_LENGTHS = RALLY_LEVELS.map((_, i) => buildLevel(i + 1).length);
const lengths = {};
export function rallyLength(n, mode = 'normal') {
  const m = RALLY_MODES[mode] && mode !== 'infinite' ? mode : 'normal';
  if (!lengths[m]) lengths[m] = RALLY_LEVELS.map((_, i) => buildLevel(i + 1, m).length);
  return lengths[m][n - 1] || 0;
}
