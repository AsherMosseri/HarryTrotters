// Super-fat pets, only on your own screen (3.10). Feed one of your pets when
// it's already full and this device remembers one more "fat level" for it;
// your pet keeps getting bigger on your screen until it fills it. It eases
// back down by itself over a few days, and Slim down resets it. Nothing here
// goes to the server: no Firestore fields, no coins, no stats. Everyone else
// (and your other devices) see the normal look from the server.
//
// Stored in localStorage as pet-fat-v1: { [adoptedAt]: { v, at } }, where v
// is the level at time `at` (ms). The pure math is tested in
// scripts/test-city.mjs.

export const FAT_KEY = 'pet-fat-v1';
// Half of the extra size goes away every this many hours.
export const HALF_LIFE_H = 14;
// Below this it counts as back to normal.
export const FAT_FLOOR = 0.25;
// Each level makes the pet this much bigger (it compounds: 20 levels is
// about 11x, which covers a phone).
export const GROW = 1.13;
// A ceiling only for broken stored values, far past any screen.
const MAX_LEVEL = 400;

const finite = (n) => typeof n === 'number' && Number.isFinite(n);

// The level right now, from a stored { v, at } (0 for anything broken).
export function fatNow(entry, now = Date.now()) {
  if (!entry || !finite(entry.v) || !finite(entry.at) || entry.v <= 0) return 0;
  const v = Math.min(entry.v, MAX_LEVEL);
  const hours = Math.max(0, now - entry.at) / 3600000;
  const left = v * 0.5 ** (hours / HALF_LIFE_H);
  return left < FAT_FLOOR ? 0 : left;
}

// One more helping: the stored entry after it.
export function fatAdd(entry, now = Date.now(), by = 1) {
  const step = finite(by) && by > 0 ? Math.min(by, 10) : 1;
  return { v: Math.min(MAX_LEVEL, fatNow(entry, now) + step), at: now };
}

// How much bigger a pet at this level is drawn (1 = normal). No cap: the
// views clip it to the screen.
export const fatScale = (level) => (finite(level) && level > 0 ? GROW ** Math.min(level, MAX_LEVEL) : 1);

// The scale to draw at, given the pet's normal size and the room there is:
// `fit` caps it so the pet fills the room but no more (a huge number would
// only make the browser work harder).
export function shownScale(level, size, roomW, roomH, { fit = 1.5 } = {}) {
  const s = fatScale(level);
  if (!(size > 0) || !(roomW > 0) || !(roomH > 0)) return s;
  const fill = (Math.max(roomW, roomH) * fit) / size;
  return Math.max(1, Math.min(s, fill));
}

// True when a pet at this scale is bigger than the room (it "fills the screen").
export const fills = (scale, size, roomW, roomH) => scale * size >= Math.min(roomW, roomH) * 0.95;

// A fat pet is a bit wider, too (on top of the server's chubby look).
export const fatWiden = (level) => 1 + 0.05 * Math.min(Math.max(level, 0), 6);

// Reading and writing the stored map (every read and write is wrapped:
// private browsing or full storage just means no fatness).
export function readFat(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(FAT_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  } catch {
    return {};
  }
}

export function writeFat(map, storage = globalThis.localStorage) {
  try {
    // Drop the ones that are back to normal, so it stays small.
    const now = Date.now();
    const kept = Object.fromEntries(Object.entries(map).filter(([, e]) => fatNow(e, now) > 0));
    if (Object.keys(kept).length) storage?.setItem(FAT_KEY, JSON.stringify(kept));
    else storage?.removeItem(FAT_KEY);
  } catch {
    /* storage unavailable */
  }
}

// The level for one pet (by its adoptedAt), right now.
export const fatLevelOf = (born, map = readFat(), now = Date.now()) => fatNow(map[String(born)], now);
