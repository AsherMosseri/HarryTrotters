// What the app really knows so far. Every list starts out empty, and for a
// moment after opening (on one bar: several seconds) empty only means "hasn't
// come yet". Today used to read it as "there's none" and said "Adopt a pet" to
// someone with a pet, and "Nothing needs you right now" before it knew.
//
// So each of the store's subscribeX calls is followed here:
//   heard  its last known answer is in: from this device's saved copy with
//          something in it, or from the server. Good enough to show what's there.
//   sure   the server has answered on this visit. Needed before saying that
//          something is NOT there. (An empty answer from the saved copy never
//          counts as either: it may only mean it was never saved.)
// With no connection there's nobody to ask: after a while offline, the last
// known answer is the best there is, and `sure` says yes to it (useSure). For
// an empty one that's only so if the server has answered this question on this
// device before (`before`, kept on the device): then it really was empty.
// Otherwise nothing is known, however long it takes: the screens keep their
// placeholders, and one line says the team's data can't be reached (useStuck).
//
// firebaseStore.js tells it about each listener it starts while subscribeX
// runs (listening()); a store that has none (demo) counts as sure when it answers.
import { useSyncExternalStore } from 'react';
import { isOnline, onConnection } from '../connection.js';

const known = new Map(); // subscribeX → { calls: its calls running now, heard, sure (from the last ones, once none are) }
const subs = new Set();
let soon = false;
// Many answers land together: tell the screens once.
const tell = () => {
  if (soon) return;
  soon = true;
  queueMicrotask(() => {
    soon = false;
    subs.forEach((f) => f());
  });
};
const of = (name) => {
  if (!known.has(name)) known.set(name, { calls: new Set(), heard: false, sure: false });
  return known.get(name);
};
// What the server last said to each question on this device, on any visit:
// 1 there was nothing (or it won't say), 0 there was something. An empty list that had something
// in it isn't empty: what was saved of it is gone.
const BEFORE = 'heard-lists';
const readBefore = () => {
  try {
    return new Map(JSON.parse(localStorage.getItem(BEFORE) || '[]'));
  } catch {
    return new Map();
  }
};
let before = readBefore();
let saving = null;
function remember(part, empty) {
  // The newest answers go last, so the oldest are the ones let go.
  for (const [key, was] of [[part.key, empty ? 1 : 0], ...(part.kind === part.key ? [] : [[part.kind, 1]])]) before.delete(key), before.set(key, was);
  saving ||= setTimeout(() => {
    saving = null;
    try {
      localStorage.setItem(BEFORE, JSON.stringify([...before].slice(-500)));
    } catch {
      /* private mode or full: only known on this visit */
    }
  }, 1000);
}
// Signed out: the next person's lists are other lists.
export function forgetLists() {
  before = new Map();
  clearTimeout(saving);
  saving = null;
  try {
    localStorage.removeItem(BEFORE);
  } catch {
    /* private mode */
  }
}
// One question: its name and what it asks for. kind: the same question on any
// day (today's goals): new every morning, so yesterday's answer can't tell what's
// in today's, but offline that's no reason to say the data can't be reached.
const keyOf = (name, args) => [name, ...args.filter((a) => typeof a === 'string' || typeof a === 'number').map((a) => (typeof a === 'number' ? '#' : a))].join('|');
const kindOf = (key) => key.replace(/\d{4}-\d\d-\d\d/g, 'day');

// Some run once per conversation (subscribeUnread): all of them have to have answered.
function work(name) {
  const k = of(name);
  if (k.calls.size) {
    const calls = [...k.calls];
    k.sure = calls.every((c) => c.sure);
    k.heard = k.sure || calls.every((c) => c.heard);
  }
  tell();
}

// The subscribeX that is starting right now, for its listeners to report to.
let now = null;
// A listener is starting: a report to call with 'heard', 'sure', 'refused' (it
// won't be answered: as good as sure, on this visit) or 'stuck' (nothing saved
// here, and no answer for a good while). Every listener of one subscribeX has
// to answer before it counts. empty: the server said there's nothing.
export function listening() {
  const call = now;
  if (!call) return () => {};
  const key = `${call.key}#${call.parts.length}`;
  const mine = { key, kind: kindOf(key), heard: false, sure: false, stuck: false, empty: null };
  call.parts.push(mine);
  return (what, empty = false) => {
    // Refused is remembered as nothing: the rules won't give what isn't there
    // (a password reset nobody asked for), so there's nothing missing offline either.
    if (what === 'refused') empty = true;
    const sure = what === 'sure' || what === 'refused';
    if (sure && mine.empty !== empty) remember(mine, (mine.empty = empty));
    if (sure ? mine.sure : mine.sure || mine[what]) return;
    if (what === 'stuck') mine.stuck = true;
    else mine.heard = true;
    if (sure) (mine.sure = true), (mine.stuck = false);
    call.heard = call.parts.every((p) => p.heard);
    call.sure = call.parts.every((p) => p.sure);
    work(call.name);
  };
}

// The store, with its subscribeX calls followed.
export function hearing(store) {
  const made = new Map();
  return new Proxy(store, {
    get(target, name) {
      const fn = target[name];
      if (typeof fn !== 'function' || typeof name !== 'string' || !name.startsWith('subscribe')) return fn;
      if (made.get(name)?.fn === fn) return made.get(name).wrapped;
      const wrapped = function (...args) {
        const call = { name, key: keyOf(name, args), parts: [], heard: false, sure: false };
        of(name).calls.add(call);
        // No listeners of its own (demo): its answer is the answer.
        const i = args.findIndex((a) => typeof a === 'function');
        if (i >= 0) {
          const cb = args[i];
          args[i] = (...got) => {
            if (!call.parts.length && !call.sure) (call.heard = call.sure = true), work(name);
            return cb(...got);
          };
        }
        const before = now;
        now = call;
        let stop;
        try {
          stop = fn.apply(target, args);
        } finally {
          now = before;
        }
        if (typeof stop !== 'function') return stop;
        return () => {
          of(name).calls.delete(call);
          work(name);
          return stop();
        };
      };
      made.set(name, { fn, wrapped });
      return wrapped;
    },
  });
}

// ---------- for the screens ----------
// Offline this long: the last known answers are what there is.
const OFFLINE_SURE = 4000;
let offlineSince = isOnline() ? 0 : Date.now();
let timer = null;
onConnection(() => {
  const off = !isOnline();
  if (off === !!offlineSince) return;
  offlineSince = off ? Date.now() : 0;
  clearTimeout(timer);
  if (off) timer = setTimeout(tell, OFFLINE_SURE + 20);
  tell();
});
if (offlineSince) timer = setTimeout(tell, OFFLINE_SURE + 20);
const longOffline = () => !!offlineSince && Date.now() - offlineSince >= OFFLINE_SURE;

// '?Unread': only if the app has asked for it (nothing to ask with no chats).
const every = (list, test) =>
  (Array.isArray(list) ? list : [list]).every((n) => {
    const k = known.get(`subscribe${n.replace('?', '')}`);
    return k ? test(k) : n.startsWith('?');
  });
// Offline for a while: what's saved here, or nothing if the server said so last time.
const lastKnown = (c) => c.heard || (c.parts.length > 0 && c.parts.every((p) => p.heard || before.get(p.key) === 1));
const offlineAnswer = (k) => longOffline() && (k.calls.size ? [...k.calls].every(lastKnown) : k.heard);
export const hasHeard = (list) => every(list, (k) => k.heard || offlineAnswer(k));
export const isSure = (list) => every(list, (k) => k.sure || offlineAnswer(k));
// Something on the screen can't be known: nothing saved here, no answer.
export const isStuck = () => {
  if (offlineSince && !longOffline()) return false;
  const known1 = (p) => offlineSince && (before.get(p.key) ?? before.get(p.kind)) === 1;
  return [...known.values()].some((k) => [...k.calls].some((c) => c.parts.some((p) => p.stuck && !p.sure && !known1(p))));
};

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
// useHeard('Pets'), useSure(['Tasks', 'Checkins']): the names without "subscribe".
export const useHeard = (list) => useSyncExternalStore(subscribe, () => hasHeard(list));
export const useSure = (list) => useSyncExternalStore(subscribe, () => isSure(list));
export const useStuck = () => useSyncExternalStore(subscribe, isStuck);

// For the tests.
export const forget = () => (known.clear(), tell());
