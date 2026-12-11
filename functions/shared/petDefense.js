// Pet Defense (3.11): the maps, towers, junk and waves the game
// (src/petgames/defense.js) and the server's score checks (shared/petgames.js)
// share. No Firebase, no DOM.
//
// Junk, bugs and rogue parts come along a path toward the lab door. You
// build robot-part towers on the bolted pads beside the path with scrap
// (earned in the game, never coins), upgrade them twice, and move your pet,
// who guards the lab too: it nips at whatever's close and every few seconds
// barks, which stops everything near it for a moment. Whatever reaches the
// door costs lives. Clear every wave to win; run out of lives and you lose.
//
// The board is COLS × ROWS tiles, x to the right, y down (tile units; a
// tile's middle is at +0.5). Each map: { id, name, line, lanes: [[x, y]…]
// (one path, or two that join), pads: [[col, row]…], pet: [col, row] (where
// the pet starts, a pad too), door: [x, y] }.
//
// A difficulty is a map's waves at that difficulty (DEF_MODES); each is
// strictly harder than the one before: tougher, faster and more junk, less
// scrap to start with and less for each one stopped, fewer lives and more
// waves. Infinite: one map's waves with no end, starting at Easy and getting
// harder every wave, on past Nightmare.
//
// Score (a won map): points for everything stopped, plus LIFE_PTS for each
// life left. Stars: 3 with no lives lost, 2 with at least half left, 1 for
// any win. Infinite's score is waves cleared.
import { DIFFS, INFINITE, modeOr } from './petModes.js';
import { seeded } from './rng.js';

export const COLS = 9;
export const ROWS = 13;
export const LIFE_PTS = 50;

// ---------- maps ----------
export const DEF_MAPS = [
  {
    id: 1,
    name: 'Workbench',
    line: 'One winding path across the bench to the lab door.',
    lanes: [
      [
        [1.5, -1],
        [1.5, 3.5],
        [7.5, 3.5],
        [7.5, 7.5],
        [2.5, 7.5],
        [2.5, 10.5],
        [6.5, 10.5],
        [6.5, 13.6],
      ],
    ],
    pads: [[2, 1], [5, 2], [3, 4], [6, 5], [8, 5], [4, 6], [1, 8], [4, 8], [5, 9], [1, 10], [3, 11], [7, 11]],
    pet: [5, 12],
  },
  {
    id: 2,
    name: 'Parts Closet',
    line: 'Long switchbacks between the shelves.',
    lanes: [
      [
        [-1, 1.5],
        [7.5, 1.5],
        [7.5, 4.5],
        [1.5, 4.5],
        [1.5, 7.5],
        [7.5, 7.5],
        [7.5, 10.5],
        [2.5, 10.5],
        [2.5, 13.6],
      ],
    ],
    pads: [[2, 3], [5, 3], [8, 0], [3, 6], [6, 6], [0, 6], [4, 9], [8, 9], [1, 9], [5, 9], [3, 11], [1, 12]],
    pet: [3, 12],
  },
  {
    id: 3,
    name: 'Practice Field',
    line: 'A long loop around the field, with the lab in the middle.',
    lanes: [
      [
        [4.5, -1],
        [4.5, 1.5],
        [1.5, 1.5],
        [1.5, 11.5],
        [7.5, 11.5],
        [7.5, 3.5],
        [3.5, 3.5],
        [3.5, 9.5],
        [5.5, 9.5],
        [5.5, 6.2],
      ],
    ],
    pads: [[2, 2], [5, 2], [0, 5], [2, 6], [2, 9], [4, 10], [8, 7], [6, 7], [4, 5], [6, 4], [8, 2], [6, 10]],
    pet: [4, 7],
  },
  {
    id: 4,
    name: 'Loading Dock',
    line: 'Two doors, two paths that join. Watch both sides.',
    lanes: [
      [
        [-1, 1.5],
        [2.5, 1.5],
        [2.5, 4.5],
        [4.5, 4.5],
        [4.5, 6.5],
        [1.5, 6.5],
        [1.5, 9.5],
        [7.5, 9.5],
        [7.5, 11.5],
        [4.5, 11.5],
        [4.5, 13.6],
      ],
      [
        [10, 1.5],
        [6.5, 1.5],
        [6.5, 4.5],
        [4.5, 4.5],
        [4.5, 6.5],
        [1.5, 6.5],
        [1.5, 9.5],
        [7.5, 9.5],
        [7.5, 11.5],
        [4.5, 11.5],
        [4.5, 13.6],
      ],
    ],
    pads: [[1, 3], [7, 3], [4, 3], [3, 5], [5, 5], [2, 7], [3, 8], [5, 7], [3, 10], [5, 10], [6, 10], [5, 12]],
    pet: [2, 5],
  },
];
export const DEF_COUNT = DEF_MAPS.length;
// Infinite is played on this map (the longest path).
export const DEF_INF_MAP = 3;
export const mapOf = (id) => DEF_MAPS.find((m) => m.id === id) || null;
// Where a map's path ends (the lab door).
export const doorOf = (map) => map.lanes[0][map.lanes[0].length - 1];

// ---------- towers ----------
// cost: to build (level 1) and each upgrade (levels 2 and 3); range in
// tiles; dmg a hit; rate: hits a second. air: can it hit flying junk.
// bolt: one target at a time. coil: a pulse that hurts and slows everything
// in range. arc: a spark that jumps to `chain` targets close together.
// lobber: a gear that lands with a splash (radius); can't hit flyers.
// armor (on junk) takes that much off every hit (to 1 at least), so
// small, fast hits do little to armored junk.
export const TOWER_KINDS = ['bolt', 'coil', 'arc', 'lobber'];
export const TOWERS = {
  bolt: {
    name: 'Bolt Blaster',
    line: 'Fast shots at one target.',
    air: true,
    levels: [
      { cost: 50, range: 2.3, dmg: 6, rate: 2.2 },
      { cost: 45, range: 2.5, dmg: 10, rate: 2.6 },
      { cost: 80, range: 2.7, dmg: 16, rate: 3.0 },
    ],
  },
  coil: {
    name: 'Magnet Coil',
    line: 'Slows everything nearby, with a little zap.',
    air: true,
    levels: [
      { cost: 60, range: 1.8, dmg: 2, rate: 2, slow: 0.35 },
      { cost: 55, range: 2.0, dmg: 3, rate: 2, slow: 0.45 },
      { cost: 90, range: 2.2, dmg: 5, rate: 2, slow: 0.55 },
    ],
  },
  arc: {
    name: 'Spark Arc',
    line: 'A spark that jumps between junk.',
    air: true,
    levels: [
      { cost: 80, range: 2.2, dmg: 12, rate: 0.9, chain: 3 },
      { cost: 70, range: 2.4, dmg: 20, rate: 1.0, chain: 4 },
      { cost: 120, range: 2.6, dmg: 32, rate: 1.2, chain: 5 },
    ],
  },
  lobber: {
    name: 'Gear Lobber',
    line: 'Lobs heavy gears that splash. Can’t hit flyers.',
    air: false,
    levels: [
      { cost: 90, range: 3.0, dmg: 24, rate: 0.55, splash: 0.9, pierce: 4 },
      { cost: 80, range: 3.3, dmg: 40, rate: 0.6, splash: 1.0, pierce: 6 },
      { cost: 140, range: 3.6, dmg: 64, rate: 0.7, splash: 1.2, pierce: 8 },
    ],
  },
};
export const CHAIN_HOP = 1.5; // how far a spark jumps (tiles)
export const LOB_TIME = 0.6; // a gear's flight (seconds)
export const SELL_BACK = 0.6; // what selling gives back of what it cost
// The pet: nips at the closest junk in range, and every BARK_EVERY seconds
// barks, stopping everything in range for BARK_STUN seconds. Moving it to
// another pad takes PET_MOVE seconds (it doesn't guard on the way).
export const PET = { range: 1.9, dmg: 8, rate: 1.4, bark: 10, stun: 0.8, move: 1.2, air: true };

// ---------- junk ----------
// hp, speed (tiles a second), scrap for stopping it, points, armor, air
// (flies along the path; lobbers can't hit it), lives it costs at the door.
export const JUNK = {
  screw: { name: 'Loose screw', hp: 20, speed: 1.1, scrap: 4, pts: 10, armor: 0, air: false, lives: 1 },
  bug: { name: 'Grease bug', hp: 34, speed: 0.85, scrap: 5, pts: 15, armor: 0, air: false, lives: 1 },
  wheel: { name: 'Rogue wheel', hp: 26, speed: 1.7, scrap: 5, pts: 15, armor: 0, air: false, lives: 1 },
  drone: { name: 'Buzz drone', hp: 40, speed: 1.2, scrap: 7, pts: 25, armor: 0, air: true, lives: 1 },
  crate: { name: 'Scrap crate', hp: 120, speed: 0.55, scrap: 11, pts: 40, armor: 4, air: false, lives: 2 },
  golem: { name: 'Junk golem', hp: 900, speed: 0.42, scrap: 70, pts: 300, armor: 6, air: false, lives: 5 },
};
export const JUNK_KINDS = Object.keys(JUNK);
// How much each counts toward a wave's size.
const WEIGHT = { screw: 1, bug: 1.6, wheel: 1.4, drone: 2.2, crate: 5, golem: 30 };

// ---------- difficulties ----------
// hp, speed, count: × the junk's; grow: how much tougher each wave gets
// (× hp per wave); scrap: to start; reward: × the scrap each one gives;
// lives; waves; gap: seconds between junk in a wave (shrinks a little each wave).
export const DEF_MODES = {
  easy: { hp: 0.7, speed: 0.9, count: 0.8, grow: 0.06, scrap: 240, reward: 1.15, lives: 20, waves: 10, gap: 1.0 },
  normal: { hp: 1.0, speed: 1.0, count: 1.0, grow: 0.08, scrap: 220, reward: 1.0, lives: 15, waves: 12, gap: 0.9 },
  hard: { hp: 1.12, speed: 1.04, count: 1.08, grow: 0.095, scrap: 210, reward: 0.97, lives: 12, waves: 13, gap: 0.86 },
  harder: { hp: 1.26, speed: 1.08, count: 1.16, grow: 0.105, scrap: 200, reward: 0.94, lives: 10, waves: 14, gap: 0.82 },
  wayharder: { hp: 1.5, speed: 1.12, count: 1.24, grow: 0.115, scrap: 190, reward: 0.91, lives: 8, waves: 15, gap: 0.78 },
  impossible: { hp: 1.68, speed: 1.16, count: 1.32, grow: 0.125, scrap: 180, reward: 0.88, lives: 5, waves: 16, gap: 0.74 },
  nightmare: { hp: 1.8, speed: 1.2, count: 1.4, grow: 0.135, scrap: 170, reward: 0.85, lives: 3, waves: 17, gap: 0.7 },
};
// Infinite: wave k (1 is the first) is at tier (k − 1) × DEF_INF_PER_WAVE
// (0 Easy … 6 Nightmare), then on past it, growing without a top.
export const DEF_INF_PER_WAVE = 0.3;
export const DEF_INF_LIVES = 10;
const NUMS = ['hp', 'speed', 'count', 'grow', 'scrap', 'reward', 'gap'];

// The rules at a mode (Infinite: at wave k).
export function defRules(mode, k = 1) {
  const m = modeOr(mode);
  if (m === INFINITE) {
    const t = Math.max(0, (k - 1) * DEF_INF_PER_WAVE);
    const last = DIFFS.length - 1;
    if (t >= last) {
      const r = DEF_MODES[DIFFS[last]];
      const f = t - last;
      return { ...r, hp: r.hp * (1 + 0.12 * f), speed: Math.min(1.6, r.speed + 0.02 * f), count: r.count + 0.05 * f, lives: DEF_INF_LIVES, waves: 0, tier: t };
    }
    const i = Math.floor(t);
    const f = t - i;
    const a = DEF_MODES[DIFFS[i]];
    const b = DEF_MODES[DIFFS[i + 1]];
    const out = {};
    for (const n of NUMS) out[n] = a[n] + (b[n] - a[n]) * f;
    return { ...out, scrap: DEF_MODES.easy.scrap, lives: DEF_INF_LIVES, waves: 0, tier: t };
  }
  return { ...DEF_MODES[m], tier: DIFFS.indexOf(m) };
}

// ---------- waves ----------
// A wave's junk: [{ t (seconds after the wave starts), kind, lane, hp,
// speed, scrap }], and dur: the wave can't be skipped before this.
// The same map, mode and wave always make the same junk.
export const MIN_WAVE_SEC = 5;
const PATTERNS = [
  ['screw', 'wheel'],
  ['screw', 'bug'],
  ['crate', 'bug'],
  ['drone', 'screw'],
];
const OPEN_AT = { screw: 1, bug: 2, wheel: 3, drone: 5, crate: 6 };
// A golem leads waves 10, 15, 20… and the last wave of a map.
export function golemsIn(k, waves) {
  const boss = k >= 10 && k % 5 === 0;
  const last = waves && k === waves;
  if (!boss && !last) return 0;
  return k >= 20 ? 2 : 1;
}

export function waveOf(mapId, mode, k) {
  const map = mapOf(mapId) || DEF_MAPS[0];
  const m = modeOr(mode);
  const R = defRules(m, k);
  const waves = m === INFINITE ? 0 : R.waves;
  const r = seeded((map.id * 7919 + k * 104729) >>> 0);
  const pattern = PATTERNS[(k + map.id) % PATTERNS.length].filter((x) => k >= OPEN_AT[x]);
  const kinds = pattern.length ? pattern : ['screw'];
  let budget = (6 + 2.2 * k + 0.25 * k * k) * R.count;
  const out = [];
  const gap = Math.max(0.3, R.gap - 0.012 * k);
  let t = 0;
  const lanes = map.lanes.length;
  const tough = R.hp * (1 + R.grow * (k - 1));
  const add = (kind) => {
    const j = JUNK[kind];
    out.push({ t: Math.round(t * 100) / 100, kind, lane: lanes > 1 ? out.length % lanes : 0, hp: Math.round(j.hp * tough), speed: Math.round(j.speed * R.speed * 1000) / 1000, scrap: Math.max(1, Math.round(j.scrap * R.reward)) });
  };
  const g = golemsIn(k, waves);
  for (let i = 0; i < g; i++) {
    add('golem');
    t += 2.5;
    budget -= WEIGHT.golem * 0.5;
  }
  // Runs of one kind, then the other.
  let which = 0;
  while (budget > 0.5) {
    const kind = kinds[which % kinds.length];
    const run = 2 + r.int(4);
    for (let i = 0; i < run && budget > 0.5; i++) {
      add(kind);
      budget -= WEIGHT[kind];
      t += kind === 'crate' ? gap * 1.6 : kind === 'wheel' ? gap * 0.7 : gap;
    }
    t += gap;
    which++;
  }
  const last = out.length ? out[out.length - 1].t : 0;
  return { spawns: out, dur: Math.max(MIN_WAVE_SEC, last) };
}

// Scrap for each wave that comes after the first (for the one before it).
export const waveBonus = (mode, k) => (k <= 1 ? 0 : Math.round((20 + 6 * k) * defRules(mode, k).reward));

// Every wave of a map at a difficulty.
export function wavesOf(mapId, mode) {
  const n = DEF_MODES[modeOr(mode)]?.waves || 0;
  return Array.from({ length: n }, (_, i) => waveOf(mapId, mode, i + 1));
}

// ---------- scores ----------
// Stars for a win with `left` of `lives`.
export const starsFor = (left, lives) => (left >= lives ? 3 : left * 2 >= lives ? 2 : left > 0 ? 1 : 0);
// The most a map can score at a difficulty: every piece of junk stopped,
// and every life kept. With fewer stars, fewer lives can be left.
const maxCache = new Map();
export function defMax(mapId, mode, stars = 3) {
  const key = `${mapId}:${mode}`;
  if (!maxCache.has(key)) {
    const all = wavesOf(mapId, mode).reduce((n, w) => n + w.spawns.reduce((s, x) => s + JUNK[x.kind].pts, 0), 0);
    maxCache.set(key, all);
  }
  const lives = DEF_MODES[modeOr(mode)].lives;
  const kept = stars >= 3 ? lives : stars === 2 ? lives - 1 : Math.ceil(lives / 2) - 1;
  return maxCache.get(key) + Math.max(1, kept) * LIFE_PTS;
}
// The shortest a won map can take (ms of game time): a wave can't be sent
// before the one ahead of it has all come out, and the last one has to.
const msCache = new Map();
export function defMinMs(mapId, mode) {
  const key = `${mapId}:${mode}`;
  if (!msCache.has(key)) msCache.set(key, Math.floor(wavesOf(mapId, mode).reduce((n, w) => n + w.dur, 0) * 1000));
  return msCache.get(key);
}
// The least a win with `stars` can score: the fewest lives it can keep.
export function defMin(mode, stars) {
  const lives = DEF_MODES[modeOr(mode)].lives;
  return (stars >= 3 ? lives : stars === 2 ? Math.ceil(lives / 2) : 1) * LIFE_PTS;
}
export const DEF_MAX = 999999;
// Infinite: waves cleared in a run of `ms` (each wave takes at least MIN_WAVE_SEC).
export const DEF_INF_MAX = 9999;
export const defInfMax = (ms) => Math.min(DEF_INF_MAX, Math.floor(ms / 1000 / MIN_WAVE_SEC) + 2);
