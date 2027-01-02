// Half-done scouting, kept on this device: a match being counted and a pit
// being answered survive leaving the page, closing the app and having no
// signal. One match at a time (you can't watch two), and one pit a team. Each
// person's own (personalKeys.js), and gone once it's saved or thrown away.
import { useSyncExternalStore } from 'react';
import { personalKey } from '../../personalKeys.js';
import { emptyMatch, matchStarted } from './matchModel.js';
import { putBack } from './pitSave.js';

// (person '': nothing is kept. The owner looking at the app as somebody else.)
const KEEP = 4 * 86400000; // a meet is over by then
const MATCH = 'scout-draft-match';
const ASIDE = 'scout-matches-aside';
const PITS = 'scout-draft-pits';

const storageOf = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
};
const keyOf = (what, person, storage) => (person ? personalKey(what, person, { move: false, storage }) : '');
// What the storage wouldn't take (full, or a private window) lives here while
// the page is open.
const here = new Map();
function read(key, storage) {
  if (!key) return null;
  if (here.has(key)) return here.get(key);
  try {
    return JSON.parse(storage?.getItem(key) || 'null');
  } catch {
    return null;
  }
}
function write(key, value, storage) {
  if (!key) return false;
  try {
    if (value == null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
    here.delete(key);
    return true;
  } catch {
    here.set(key, value);
    return false;
  }
}

/* ---------- a match ---------- */
// (What's in a match: matchModel.js.) { …, stage: 'count' or 'after', at }

export function loadMatch(person, { event = '', now = Date.now(), storage = storageOf() } = {}) {
  const m = read(keyOf(MATCH, person, storage), storage);
  if (!m || typeof m !== 'object' || !(Number(m.team) > 0) || !(now - Number(m.at) < KEEP)) return null;
  // Counted at another event (the lab's event was changed since): not this one's.
  if (event && m.event && m.event !== event) return null;
  const whole = { ...emptyMatch(m), ...m };
  return matchStarted(whole) ? whole : null;
}
export const keepMatch = (person, m, { now = Date.now(), storage = storageOf() } = {}) => write(keyOf(MATCH, person, storage), matchStarted(m) ? { ...m, at: now } : null, storage);
export const dropMatch = (person, { storage = storageOf() } = {}) => write(keyOf(MATCH, person, storage), null, storage);

// Matches that came back: a save that was turned down (why: 'save'), a change
// to a saved one that was (why: 'edit', look: its id, saw: what was saved when
// it was changed), or one you put back
// while another was open (why: 'undo'). Each waits on Scout's front page until
// it's tried again or thrown away.
export const asideMatches = (person, { now = Date.now(), storage = storageOf() } = {}) => {
  const all = read(keyOf(ASIDE, person, storage), storage);
  return Array.isArray(all) ? all.filter((m) => Number(m?.team) > 0 && now - Number(m.at) < KEEP).map((m) => ({ ...emptyMatch(m), ...m })) : [];
};
const keepAside = (person, list, storage) => write(keyOf(ASIDE, person, storage), list.length ? list : null, storage);
export function setAside(person, m, why, { now = Date.now(), storage = storageOf() } = {}) {
  const aside = `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const ok = keepAside(person, [...asideMatches(person, { now, storage }), { ...m, aside, why, at: now }], storage);
  draftsChanged();
  return ok;
}
export function dropAside(person, aside, { now = Date.now(), storage = storageOf() } = {}) {
  keepAside(person, asideMatches(person, { now, storage }).filter((m) => m.aside !== aside), storage);
  draftsChanged();
}
// The one being counted now: nothing else may take its place.
let counting = false;
export const countingNow = (on) => void (counting = on);
// A match that comes back goes where it was, or next to the one that's there.
export function returnMatch(person, m, why, { storage = storageOf() } = {}) {
  if (counting || loadMatch(person, { storage })) return setAside(person, m, why, { storage });
  keepMatch(person, m, { storage });
  draftsChanged();
  return true;
}

// Something kept here changed behind the page's back: it looks again.
let version = 0;
const subs = new Set();
export const draftsChanged = () => {
  version++;
  subs.forEach((f) => f());
};
export const useDrafts = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => version,
  );

/* ---------- pits ---------- */
// { [event|team]: { d, at, base, gone } }: the answers, the saved pit scout
// they started from and the photos taken out (both: pitSave.js).
const pitKey = (event, team) => `${event || ''}|${team}`;
export const pitStarted = (d) => !!d && Object.values(d).some((v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : v != null));
const pitsKept = (person, now, storage) => Object.entries(read(keyOf(PITS, person, storage), storage) || {}).filter(([, v]) => v?.d && now - Number(v.at) < KEEP);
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
export function keepPit(person, { event = '', team, d, base = null, gone = [] }, { now = Date.now(), storage = storageOf() } = {}) {
  const all = Object.fromEntries(pitsKept(person, now, storage));
  if (pitStarted(d)) all[pitKey(event, team)] = { d, at: now, ...(base ? { base } : {}), ...(gone.length ? { gone } : {}) };
  else delete all[pitKey(event, team)];
  return write(keyOf(PITS, person, storage), Object.keys(all).length ? all : null, storage);
}
export const dropPit = (person, { event = '', team }, opts) => keepPit(person, { event, team, d: null }, opts);

// Answers coming back to a team: to its form if that's open (it says so with
// pitOpen), otherwise to what's kept. Newer ones are never replaced (putBack).
const openPits = new Map();
export function pitOpen(event, team, form) {
  const k = pitKey(event, team);
  openPits.set(k, form); // (old) => …
  return () => openPits.get(k) === form && openPits.delete(k);
}
export function returnPit(person, { event = '', team }, old) {
  const form = openPits.get(pitKey(event, team));
  if (form) form(old);
  else keepPit(person, { event, team, ...putBack(loadPit(person, { event, team }), old) });
  draftsChanged();
}
