// Robot photos on their way up. A photo taken in the pits is kept on this
// device the moment it's taken (IndexedDB, already shrunk), and goes up when
// it can: now, when the Wi-Fi is back, or the next time the app opens. The
// answers never wait for it. Once it's up, it goes in the pit scout it was
// taken for: the open form, the half-done answers kept on this device, or the
// saved one. Where IndexedDB isn't there (a private window), it's kept until
// the page closes.
import { useSyncExternalStore } from 'react';
import { isOnline, onConnection } from '../../connection.js';
import { keepPit, loadPit } from './scoutDrafts.js';

const DB = 'scout-photos';
const STORE = 'photos';
export const WAITING = 'scout-photos-waiting'; // says there are some, so the app knows to send them when it opens
const KEEP = 30 * 86400000;
const AGAIN = 30000;
const REFUSED = 10 * 60000; // the storage rules said no: trying at once doesn't help

let opening = null;
const open = () =>
  (opening ||= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
const run = async (mode, fn) => {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
};

// What's waiting: { key, person, event, team, form, pit, off, at, full, thumb
// (both as bytes), width, height }, and here in the page: url (to show it).
//   form  the form it was taken in (pitForm), until that's saved
//   pit   the saved pit scout it belongs to
//   off   taken out with "Start over", while that can still be undone
//   safe  it's on the device, not only in this page (not kept)
let items = [];
let mine = []; // the same, for the screens: no `off` ones
const subs = new Set();
const tell = () => {
  mine = items.filter((x) => !x.off);
  try {
    if (items.length) localStorage.setItem(WAITING, '1');
    else localStorage.removeItem(WAITING);
  } catch {
    /* storage unavailable: it's sent once Scout opens */
  }
  subs.forEach((f) => f());
};
const kept = ({ url, safe, ...x }) => x; // eslint-disable-line no-unused-vars
const put = (x) => run('readwrite', (s) => s.put(kept(x)));
const change = (keys, patch) => {
  items = items.map((x) => (keys.includes(x.key) ? { ...x, ...patch } : x));
  items.filter((x) => keys.includes(x.key)).forEach(put);
  tell();
};
const shown = (x) => ({ ...x, safe: true, url: URL.createObjectURL(new Blob([x.thumb], { type: 'image/jpeg' })) });

export const useWaitingPhotos = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => mine,
  );
// A half-done pit came back (Undo): the lists look again.
export const draftsChanged = () => tell();
export const pitForm = (event, team) => `${event || ''}|${team}`;

export async function keepPhoto({ person, event = '', team, form = '', pit = '' }, { full, thumb, width, height }) {
  const x = shown({ key: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, person, event, team, form, pit, off: false, at: Date.now(), full: await full.arrayBuffer(), thumb: await thumb.arrayBuffer(), width, height });
  x.safe = false;
  items = [...items, x];
  tell();
  if (await put(x)) items = items.map((y) => (y.key === x.key ? { ...y, safe: true } : y));
  send();
}
export function dropPhotos(keys) {
  if (!keys.length) return;
  for (const x of items) if (keys.includes(x.key)) URL.revokeObjectURL(x.url);
  items = items.filter((x) => !keys.includes(x.key));
  tell();
  for (const k of keys) run('readwrite', (s) => s.delete(k));
}
// Its form was saved: from now on they belong to that pit scout.
export const photosSaved = (keys, pit) => keys.length && (change(keys, { pit, form: '' }), send());
// (That save was turned down: back to the form.)
export const photosBack = (keys, form) => keys.length && change(keys, { pit: '', form });
// "Start over" takes them out, its Undo puts them back.
export const photosOff = (keys, off) => keys.length && (change(keys, { off }), off || send());

// An open form takes its photos itself: takePhotos(form, (photo, key) => …).
const takers = new Map();
export function takePhotos(form, fn) {
  takers.set(form, fn);
  return () => takers.get(form) === fn && takers.delete(form);
}

/* ---------- sending ---------- */
let who = null; // { api, person }
let busy = false;
let again = 0;
// api: uploads (sendScoutPhoto), puts one in a saved pit scout
// (addScoutPitPhoto) and deletes one nobody wants anymore (deleteScoutPhoto).
export async function startPhotos(api, person) {
  const same = who?.person === person;
  who = { api, person };
  if (!same) {
    const all = ((await run('readonly', (s) => s.getAll())) || []).filter((x) => x.person === person);
    if (who?.person !== person) return;
    const old = all.filter((x) => x.off || Date.now() - x.at > KEEP).map((x) => x.key);
    items = all.filter((x) => !old.includes(x.key)).sort((a, b) => a.at - b.at).map(shown);
    for (const k of old) run('readwrite', (s) => s.delete(k));
    tell();
  }
  send();
}
const next = () => items.find((x) => !x.off);
async function send() {
  clearTimeout(again);
  if (busy || !who || !next() || !isOnline()) return;
  busy = true;
  let wait = AGAIN;
  try {
    // (Two windows of the app don't send the same one twice.)
    if (navigator.locks) await navigator.locks.request(DB, { ifAvailable: true }, (lock) => lock && sendAll());
    else await sendAll();
  } catch (e) {
    console.warn('scout photo', e);
    if (e?.code === 'storage/unauthorized') wait = REFUSED;
  }
  busy = false;
  clearTimeout(again);
  if (next()) again = setTimeout(send, wait);
}
async function sendAll() {
  for (let x = next(); x && isOnline(); x = next()) {
    const { api, person } = who;
    // Another window of the app may have sent it, or saved its form, since.
    const row = x.safe ? await run('readonly', (s) => s.get(x.key)) : x;
    if (!row) {
      dropPhotos([x.key]);
      continue;
    }
    const jpeg = (b) => new Blob([b], { type: 'image/jpeg' });
    const photo = await api.sendScoutPhoto({ full: jpeg(x.full), thumb: jpeg(x.thumb), width: x.width, height: x.height });
    // Where it goes is decided now: the form may have been saved meanwhile.
    const now = items.find((y) => y.key === x.key);
    if (!now || now.off || who?.person !== person) api.deleteScoutPhoto(photo);
    else if (now.pit || row.pit) api.addScoutPitPhoto(now.pit || row.pit, photo);
    else if (takers.has(now.form)) takers.get(now.form)(photo, now.key);
    else {
      const d = loadPit(person, { event: now.event, team: now.team }) || { d: {} };
      keepPit(person, { ...d, event: now.event, team: now.team, d: { ...d.d, photos: [...(d.d.photos || []), photo] } });
    }
    if (now && !now.off) dropPhotos([x.key]);
  }
}
if (typeof window !== 'undefined') {
  onConnection(() => isOnline() && send());
  document.addEventListener('visibilitychange', () => document.hidden || send());
}
