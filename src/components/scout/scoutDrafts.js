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
// { [event|team]: { d, at, base, gone } }: the answers, the saved pit scout
// they started from and the photos taken out (both: pitSave.js).
const pitKey = (event, team) => `${event || ''}|${team}`;
export const pitStarted = (d) => !!d && Object.values(d).some((v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : v != null));
const pitsKept = (person, now, storage) => Object.entries(read(personalKey(PITS, person, { move: false, storage }), storage) || {}).filter(([, v]) => v?.d && now - Number(v.at) < KEEP);
export function loadPits(person, { event = '', now = Date.now(), storage = storageOf() } = {}) {
  const out = new Map();
  for (const [k, v] of pitsKept(person, now, storage)) {
    const [ev, team] = k.split('|');
    if (ev === (event || '') && Number(team) > 0) out.set(Number(team), v.d);
  }
  return out;
}
// One of them, with what it started from: { d, base, gone } or null.
export function loadPit(person, { event = '', team }, { now = Date.now(), storage = storageOf() } = {}) {
  const v = pitsKept(person, now, storage).find(([k]) => k === pitKey(event, team))?.[1];
  return v ? { d: v.d, base: v.base || null, gone: v.gone || [] } : null;
}
// waiting: a photo of theirs is still waiting to go up (photoQueue.js), so
// it's worth keeping with nothing answered yet.
export function keepPit(person, { event = '', team, d, base = null, gone = [], waiting = false }, { now = Date.now(), storage = storageOf() } = {}) {
  const all = Object.fromEntries(pitsKept(person, now, storage));
  if (pitStarted(d) || (waiting && d)) all[pitKey(event, team)] = { d, at: now, ...(base ? { base } : {}), ...(gone.length ? { gone } : {}) };
  else delete all[pitKey(event, team)];
  return write(personalKey(PITS, person, { move: false, storage }), Object.keys(all).length ? all : null, storage);
}
export const dropPit = (person, { event = '', team }, opts) => keepPit(person, { event, team, d: null }, opts);
