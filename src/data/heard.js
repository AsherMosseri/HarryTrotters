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
// known answer is the best there is, and `sure` says yes to it (useSure).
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
// A listener is starting: a report to call with 'heard' or 'sure'. Every
// listener of one subscribeX has to answer before it counts.
export function listening() {
  const call = now;
  if (!call) return () => {};
  const mine = { heard: false, sure: false };
  call.parts.push(mine);
  return (what) => {
    if (what === 'sure' ? mine.sure : mine.heard) return;
    if (what === 'sure') mine.sure = true;
    mine.heard = true;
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
        const call = { name, parts: [], heard: false, sure: false };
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
export const hasHeard = (list) => every(list, (k) => k.heard);
export const isSure = (list) => every(list, (k) => k.sure || (k.heard && longOffline()));

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
// useHeard('Pets'), useSure(['Tasks', 'Checkins']): the names without "subscribe".
export const useHeard = (list) => useSyncExternalStore(subscribe, () => hasHeard(list));
export const useSure = (list) => useSyncExternalStore(subscribe, () => isSure(list));

// For the tests.
export const forget = () => (known.clear(), tell());
