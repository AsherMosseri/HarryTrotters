// Robot photos on their way up. A photo taken in the pits is kept on this
// device the moment it's taken (IndexedDB, already shrunk) and stays here
// until the pit scout it's for really has it. Each one is a row with two
// things still to happen, in this order:
//   1. it goes up (then the row has `photo`: where it is)
//   2. it joins the saved pit scout (`pit`), once there is one; only when the
//      server has said yes to that does the row go
// Until its form is saved a row belongs to the form (`form`), which shows it
// from here: photos are never in the half-done answers. Anything that goes
// wrong, or that nobody answers, leaves the row as it was: it's tried again,
// and the ones behind it go on. Several windows of the app share the rows.
// Where IndexedDB isn't there (a private window), they're kept until the page
// closes.
import { useMemo, useSyncExternalStore } from 'react';
import { isOnline, onConnection } from '../../connection.js';
import { tossPhotos } from './pitSave.js';

const DB = 'scout-photos';
const STORE = 'photos';
export const WAITING = 'scout-photos-waiting'; // says somebody has some, so the app knows to send them when it opens
const AGAIN = 30000;
const REFUSED = 10 * 60000; // told no: trying at once doesn't help
const UPLOAD = 90000; // how long the others wait for one
const ANSWER = 45000;
const DEVICE = 10000; // one read or write on the device
const UNDO = 60000; // "Start over" can be undone for less than this

/* ---------- on the device ---------- */
// The connection can die while the app is in the background (iOS): every
// failure opens it again. Nothing here ever reads "couldn't" as "isn't there".
let opening = null;
const within = (p, ms, what) => {
  let t;
  return Promise.race([p, new Promise((_, no) => (t = setTimeout(() => no(Object.assign(new Error(`${what}: no answer`), { code: 'no-answer' })), ms)))]).finally(() => clearTimeout(t));
};
const connect = () =>
  (opening ||= new Promise((yes, no) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => {
      req.result.onclose = () => (opening = null);
      yes(req.result);
    };
    req.onerror = () => no(req.error);
  }));
// fn(store, answer). Throws when it didn't go through.
async function once(mode, fn) {
  let tx = null;
  try {
    const db = await within(connect(), 4000, 'photos');
    const done = new Promise((yes, no) => {
      let out;
      tx = db.transaction(STORE, mode);
      tx.oncomplete = () => yes(out);
      tx.onerror = tx.onabort = () => no(tx.error || new Error('photos: aborted'));
      fn(tx.objectStore(STORE), (v) => (out = v));
    });
    return await within(done, DEVICE, 'photos');
  } catch (e) {
    opening = null;
    // (One that never answered doesn't get to write later, over something newer.)
    try {
      tx?.abort();
    } catch {
      /* it was over already */
    }
    throw e;
  }
}
const run = (mode, fn) => once(mode, fn).catch(() => once(mode, fn));

/* ---------- the rows ---------- */
// { key, person, event, team, form, pit, off, at, full, thumb (both bytes),
//   width, height, photo, there, tries, why, until, missing }, and here in the
// page `url`, to show it, and `unkept`: the device wouldn't take it (full).
//   there  its pit scout was on the server at some point
//   off    when it was thrown away, while that can be undone
//   tries, why ('storage' | 'pit' | 'other'), until: it didn't work, and when it's tried next
let rows = []; // this person's
let others = 0; // how many of them are somebody else's
let sure = false; // the device's have been read
let fresh = true; // not yet since this person signed in
let todo = new Map(); // changes not on the device yet: key → a whole row, a change to one, or null (gone)
let unkept = new Set(); // photos only this page has: it has to stay open until they're up
let who = null; // { api, person }
let line = Promise.resolve(); // one thing at a time on the device
const subs = new Set();
const friends = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DB);

const tell = () => {
  try {
    if (rows.length || others) localStorage.setItem(WAITING, '1');
    else if (sure) localStorage.removeItem(WAITING);
  } catch {
    /* storage unavailable: they're sent once Scout opens */
  }
  subs.forEach((f) => f());
};
// Small changes the device wouldn't take are noted here too, in case the app
// closes first: which pit scout a photo is for, and that one is done with.
const NOTED = 'scout-photos-todo';
try {
  todo = new Map(JSON.parse(localStorage.getItem(NOTED) || '[]'));
} catch {
  /* nothing noted */
}
let noted = todo.size > 0;
const note = (on) => {
  const small = on ? [...todo].filter(([, x]) => !x?.key) : [];
  if (!small.length && !noted) return;
  try {
    if (small.length) localStorage.setItem(NOTED, JSON.stringify(small));
    else localStorage.removeItem(NOTED);
    noted = small.length > 0;
  } catch {
    /* storage unavailable */
  }
};
const urls = new Map();
const urlOf = (x) => {
  if (!urls.has(x.key)) urls.set(x.key, URL.createObjectURL(new Blob([x.thumb], { type: 'image/jpeg' })));
  return urls.get(x.key);
};
function show(list) {
  rows = list.sort((a, b) => a.at - b.at).map((x) => ({ ...x, url: urlOf(x), unkept: unkept.has(x.key) }));
  for (const [k, url] of urls)
    if (!rows.some((x) => x.key === k)) {
      URL.revokeObjectURL(url);
      urls.delete(k);
    }
  tell();
}
async function write() {
  try {
    await writeAll();
  } finally {
    note(todo.size > 0);
  }
}
// Each on its own: one the device won't take (it's full) doesn't hold up the
// others. It's sent from here.
async function writeAll() {
  let some = false;
  const not = new Set();
  for (const [key, x] of [...todo]) {
    try {
      await run('readwrite', (s) => {
        if (!x) s.delete(key);
        else if (x.key) s.put(x);
        // (Gone from another window meanwhile: it stays gone.)
        else s.get(key).onsuccess = (e) => e.target.result && s.put({ ...e.target.result, ...x });
      });
      if (todo.get(key) === x) todo.delete(key);
      some = true;
    } catch (e) {
      if (x?.key) not.add(key);
      console.warn('scout photos', e);
      if (e?.code === 'no-answer') break; // nor will the next
    }
  }
  const news = not.size !== unkept.size || [...not].some((k) => !unkept.has(k));
  unkept = not;
  if (news) show(rows);
  if (some) friends?.postMessage(1);
}
const inLine = (fn) => (line = line.then(fn, fn));
// Everything on the device as it is now. false: it can't be read, and what's
// here stays as it is.
const refresh = () =>
  inLine(async () => {
    try {
      await write();
      const all = await run('readonly', (s, answer) => (s.getAll().onsuccess = (e) => answer(e.target.result)));
      const mine = all.filter((x) => x.person === who?.person);
      others = all.length - mine.length;
      sure = true;
      const now = mine.filter((x) => todo.get(x.key) !== null).map((x) => ({ ...x, ...todo.get(x.key) }));
      for (const x of todo.values()) if (x?.key && x.person === who?.person && !now.some((y) => y.key === x.key)) now.push(x);
      show(now);
      // The app was closed in the middle of changing a saved pit scout: what
      // was typed is gone, but the photo was taken for that one.
      if (fresh) change(now.filter((x) => String(x.form).startsWith('edit|')).map((x) => x.key), (x) => ({ pit: x.form.slice(5), form: '', there: true }));
      fresh = false;
      return true;
    } catch (e) {
      console.warn('scout photos', e);
      return false;
    }
  });
// fn(row) → its change, or null to take it out.
function change(keys, fn) {
  if (!keys.length) return;
  const out = [];
  for (const x of rows) {
    const p = keys.includes(x.key) ? fn(x) : undefined;
    if (p === undefined) out.push(x);
    else {
      if (p) out.push({ ...x, ...p });
      const was = todo.get(x.key);
      todo.set(x.key, p && was !== null ? { ...was, ...p } : null);
    }
  }
  show(out);
  inLine(() => write().catch((e) => console.warn('scout photos', e)));
}

/* ---------- for the screens ---------- */
// (None for person '': the owner looking at the app as somebody else.)
const NONE = [];
export function useScoutPhotos(person) {
  const all = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => rows,
  );
  return useMemo(() => (person ? all.filter((x) => x.person === person && !x.off) : NONE), [all, person]);
}
export const pitForm = (event, team) => `${event || ''}|${team}`;
export const editForm = (id) => `edit|${id}`;
// Still to go up, or to join its pit scout.
export const onItsWay = (x) => !x.photo || !!x.pit;
// Told no, or tried more than once.
export const isStuck = (x) => onItsWay(x) && !!x.why && (x.why !== 'other' || x.tries > 1);

export async function addPhoto({ person, event = '', team, form = '', pit = '' }, { full, thumb, width, height }) {
  const x = { key: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, person, event, team, form, pit, off: 0, at: Date.now(), full: await full.arrayBuffer(), thumb: await thumb.arrayBuffer(), width, height };
  todo.set(x.key, x);
  if (person === who?.person) show([...rows, x]);
  await inLine(() => write().catch((e) => console.warn('scout photos', e)));
  send();
}
// Taken out by this person: the file goes too, if it's up.
export function dropPhotos(keys) {
  const some = rows.filter((x) => keys.includes(x.key));
  if (!some.length) return;
  change(keys, () => null);
  some.forEach(toss);
}
async function toss({ photo, pit, team }) {
  if (!photo || !who) return;
  const { api } = who;
  // (It may have joined without our hearing about it.)
  if (pit) await api.takeScoutPitPhoto(pit, photo);
  tossPhotos(api, team, [photo]);
}
// Thrown away for now, and back (Undo).
export const photosOff = (keys, off) => (change(keys, () => ({ off: off ? Date.now() : 0 })), send());
export const tryAgain = (keys) => (change(keys, () => ({ until: 0 })), send());
// Its form is being saved as `pit`. sent: false when that was turned down, and
// then they belong to the team's form again.
const saving = new Set();
export function photosSaved(keys, { pit, form, sent }) {
  saving.add(pit);
  change(keys, () => ({ pit, form: '' }));
  sent.then((ok) => {
    change(rows.filter((x) => x.pit === pit).map((x) => x.key), () => (ok === false ? { pit: '', form } : { there: true }));
    saving.delete(pit);
    send();
  });
}

/* ---------- sending ---------- */
let busy = false;
let again = 0;
let misses = 0; // the device couldn't be read, this many times in a row
// api: sendScoutPhoto uploads, addScoutPitPhoto puts one in a saved pit scout
// ('in', or 'gone' when that was deleted). Never in a preview: nothing is
// saved there.
export async function startPhotos(api, person) {
  const same = who?.person === person;
  who = { api, person };
  if (!same) {
    fresh = true;
    show([]);
    await refresh();
  }
  send();
}
const todoNow = (x) => !x.off && (!x.photo || (!!x.pit && !saving.has(x.pit)));
async function send() {
  clearTimeout(again);
  if (busy || !who || !isOnline()) return;
  busy = true;
  let all = true;
  try {
    // (One window at a time.)
    if (navigator.locks) await navigator.locks.request(DB, { ifAvailable: true }, (lock) => (lock ? sendAll() : (all = false)));
    else await sendAll();
  } catch (e) {
    console.warn('scout photos', e);
    all = false;
  }
  busy = false;
  const next = rows.filter(todoNow).map((x) => (x.until || 0) - Date.now());
  clearTimeout(again);
  if (next.length || misses) again = setTimeout(send, Math.max(all ? 50 : 5000, next.length ? Math.min(...next) : 0));
}
async function sendAll() {
  for (;;) {
    // Not readable just now: nothing is sent on a guess. (Never was: a private
    // window. Then there's only what's here.)
    misses = (await refresh()) ? 0 : misses + 1;
    if (misses && (sure || misses < 3)) throw new Error('the photos can’t be read right now');
    misses = 0;
    if (!isOnline() || !who) return;
    dropPhotos(rows.filter((x) => x.off && Date.now() - x.off > UNDO).map((x) => x.key));
    const x = rows.find((y) => todoNow(y) && !(y.until > Date.now()));
    if (!x) return;
    try {
      await (x.photo ? join(x) : upload(x));
    } catch (e) {
      console.warn('scout photo', e);
      if (!isOnline()) return;
      const no = /unauthorized|permission-denied/.test(e?.code || '');
      const tries = (x.tries || 0) + 1;
      change([x.key], () => ({ tries, why: no ? (x.photo ? 'pit' : 'storage') : 'other', until: Date.now() + (no ? REFUSED : Math.min(REFUSED, AGAIN * 2 ** (tries - 1))) }));
    }
  }
}
function upload(x) {
  const { api, person } = who;
  const jpeg = (b) => new Blob([b], { type: 'image/jpeg' });
  const up = api.sendScoutPhoto({ full: jpeg(x.full), thumb: jpeg(x.thumb), width: x.width, height: x.height }).then((photo) => {
    if (!photo?.url) throw new Error('nothing came back');
    const got = { photo, tries: 0, why: '', until: 0 };
    // Somebody else signed in meanwhile: it's noted on the device.
    if (who?.person !== person) return void (todo.set(x.key, { ...todo.get(x.key), ...got }), refresh());
    const now = rows.find((y) => y.key === x.key);
    if (now && !now.photo) change([x.key], () => got);
    else tossPhotos(api, x.team, [photo]); // taken out meanwhile, or up twice
  });
  return within(up, UPLOAD, 'upload');
}
async function join(x) {
  const got = await within(who.api.addScoutPitPhoto(x.pit, x.photo), ANSWER, 'joining');
  const now = rows.find((y) => y.key === x.key);
  if (!now || now.pit !== x.pit) return;
  if (got === 'in') change([x.key], () => null);
  // It isn't there. Asked twice: it may only just have been saved somewhere
  // else. It never got there (the answers were lost with a "Switch user"): the
  // photo is a started one again. It did: somebody deleted it.
  else if (got === 'gone' && x.missing && !x.there) change([x.key], () => ({ pit: '', form: pitForm(x.event, x.team), missing: false }));
  else if (got === 'gone' && x.missing) {
    change([x.key], () => null);
    tossPhotos(who.api, x.team, [x.photo]);
  }
  else if (got === 'gone') change([x.key], () => ({ missing: true, until: Date.now() + AGAIN }));
  else throw new Error('nothing came back');
}
// Back online, or back in the app: what only didn't get through is tried at once.
const wake = () => {
  if (!isOnline()) return;
  const some = rows.filter((x) => x.why === 'other' && x.until > Date.now()).map((x) => x.key);
  if (some.length) change(some, () => ({ until: 0 }));
  send();
};
if (typeof window !== 'undefined') {
  onConnection(wake);
  document.addEventListener('visibilitychange', () => document.hidden || wake());
  if (friends) friends.onmessage = () => who && refresh().then(send);
}
