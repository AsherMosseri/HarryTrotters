// Half-done scouting, kept on this device: a match being counted and a pit
// being answered survive leaving the page, closing the app and having no
// signal. One match at a time (you can't watch two), and one pit a team. Each
// person's own (personalKeys.js), and gone once it's saved or thrown away.
import { personalKey } from '../../personalKeys.js';
import { emptyMatch, matchStarted } from './matchModel.js';

const KEEP = 4 * 86400000; // a meet is over by then
const MATCH = 'scout-draft-match';
const PITS = 'scout-draft-pits';

const storageOf = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
};
function read(key, storage) {
  try {
    return JSON.parse(storage?.getItem(key) || 'null');
  } catch {
    return null;
  }
}
function write(key, value, storage) {
  try {
    if (value == null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // full or private: it still lives while the page is open
  }
}

/* ---------- a match ---------- */
// (What's in a match: matchModel.js.) { …, stage: 'count' or 'after', at }

export function loadMatch(person, { event = '', now = Date.now(), storage = storageOf() } = {}) {
  const m = read(personalKey(MATCH, person, { move: false, storage }), storage);
  if (!m || typeof m !== 'object' || !(Number(m.team) > 0) || !(now - Number(m.at) < KEEP)) return null;
  // Counted at another event (the lab's event was changed since): not this one's.
  if (event && m.event && m.event !== event) return null;
  const whole = { ...emptyMatch(m), ...m };
  return matchStarted(whole) ? whole : null;
}
export const keepMatch = (person, m, { now = Date.now(), storage = storageOf() } = {}) => write(personalKey(MATCH, person, { move: false, storage }), matchStarted(m) ? { ...m, at: now } : null, storage);
export const dropMatch = (person, { storage = storageOf() } = {}) => write(personalKey(MATCH, person, { move: false, storage }), null, storage);

/* ---------- pits ---------- */
// { [event|team]: { d, at } }
const pitKey = (event, team) => `${event || ''}|${team}`;
export const pitStarted = (d) => !!d && Object.values(d).some((v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : v != null));
export function loadPits(person, { event = '', now = Date.now(), storage = storageOf() } = {}) {
  const all = read(personalKey(PITS, person, { move: false, storage }), storage) || {};
  const out = new Map();
  for (const [k, v] of Object.entries(all)) {
    const [ev, team] = k.split('|');
    if (ev === (event || '') && Number(team) > 0 && v?.d && now - Number(v.at) < KEEP) out.set(Number(team), v.d);
  }
  return out;
}
export function keepPit(person, { event = '', team, d }, { now = Date.now(), storage = storageOf() } = {}) {
  const key = personalKey(PITS, person, { move: false, storage });
  const all = Object.fromEntries(Object.entries(read(key, storage) || {}).filter(([, v]) => now - Number(v?.at) < KEEP));
  if (pitStarted(d)) all[pitKey(event, team)] = { d, at: now };
  else delete all[pitKey(event, team)];
  return write(key, Object.keys(all).length ? all : null, storage);
}
export const dropPit = (person, { event = '', team }, opts) => keepPit(person, { event, team, d: null }, opts);
