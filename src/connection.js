import { useSyncExternalStore } from 'react';

// The same test as data/store.js isDemo (that file imports this one).
const isDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');

// Can the app reach the server right now? Two signals: the browser's own
// online/offline events (instant), and Firestore's word on whether its live
// listener is talking to the server (firebaseStore feeds it through
// setServerReachable), which also catches Wi-Fi that's connected but dead.
// Demo mode never feeds either one; it pretends to be offline with
// ?demo&offline or the switch on the demo banner (simulateOffline).
// The Offline label beside the page title waits this long before it shows,
// so a short drop (a tunnel, Wi-Fi handing over) never shows at all; back
// online, it just goes. What the app does (isOnline) changes at once.
export const OFFLINE_SHOWN_AFTER = 3000;

let realOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
let simulated = isDemo && new URLSearchParams(location.search).has('offline');
let browserOnline = realOnline && !simulated;
let serverReachable = true;
let online = browserOnline;
// What the label shows: 'online' (nothing) or 'offline'. Opened with no
// connection, it shows at once.
let status = online ? 'online' : 'offline';
let offTimer = null;
const subs = new Set();
let snap = null;
const notify = () => {
  snap = null;
  subs.forEach((f) => f());
};

function update() {
  const wasBrowser = browserOnline;
  browserOnline = realOnline && !simulated;
  const next = browserOnline && serverReachable;
  if (next === online) {
    if (browserOnline !== wasBrowser) notify();
    return;
  }
  online = next;
  clearTimeout(offTimer);
  if (online) {
    status = 'online';
  } else {
    offTimer = setTimeout(() => {
      if (online) return;
      status = 'offline';
      notify();
    }, OFFLINE_SHOWN_AFTER);
  }
  notify();
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    realOnline = true;
    update();
  });
  window.addEventListener('offline', () => {
    realOnline = false;
    update();
  });
}

// firebaseStore: whether the live listener is reaching the server.
export function setServerReachable(ok) {
  serverReachable = ok;
  update();
}

// Demo mode only: pretend there's no connection (or stop pretending).
export function simulateOffline(on) {
  simulated = !!on;
  update();
}
export const isSimulatedOffline = () => simulated;

export const isOnline = () => online;
// Only what the browser itself says: enough to refuse a call that can't go out,
// without blocking one on a wrong guess about the server.
export const browserIsOnline = () => browserOnline;
const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
// 'online' | 'offline' (the label's, after its wait)
// Outside React (demoStore.js): told when any of this changes.
export const onConnection = (f) => subscribe(f);
export const useConnection = () => useSyncExternalStore(subscribe, () => status);
// For the buttons of things that need the server (coins, games, buying): true
// when they can't work right now, on the browser's own word, the same test
// the server calls themselves use (firebaseStore callable).
export const useNeedsConnection = () => useSyncExternalStore(subscribe, () => !browserOnline);

// ---------- Changes waiting to send ----------
// Every change the app makes to the team's data (firebaseStore's setDoc,
// updateDoc, deleteDoc and batches) is counted from the moment it's made
// until the server confirms it or turns it down: Firestore's own promise for
// the write, which only settles once the server answers. The count is kept
// in localStorage, so every tab shows the same number and it's still there
// when the app is closed and opened again offline; changes left from an
// earlier visit are counted until Firestore says all it had waiting has gone
// (settleLeftover). Background bookkeeping (who's online, what you've read)
// isn't counted.
const UNSENT_KEY = isDemo ? 'offline-unsent-demo' : 'offline-unsent';
let memoryCount = 0; // when localStorage isn't available
function readUnsent() {
  try {
    const n = Number(localStorage.getItem(UNSENT_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return memoryCount;
  }
}
let count = readUnsent();
let leftover = count;
let live = 0; // this tab's own changes the server hasn't answered yet
let era = 0; // one per account (forgetUnsent)
function adjust(d) {
  const next = Math.max(0, readUnsent() + d);
  memoryCount = next;
  try {
    if (next) localStorage.setItem(UNSENT_KEY, String(next));
    else localStorage.removeItem(UNSENT_KEY);
  } catch {
    /* private mode: memoryCount */
  }
  changed(next);
}
function changed(next) {
  if (next === count) return;
  count = next;
  notify();
}
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === UNSENT_KEY || e.key === null) changed(readUnsent());
  });

// A change was made: counted until its promise settles (sent, or turned down).
export function trackWrite(p) {
  const mine = era;
  live++;
  adjust(1);
  const done = () => {
    if (mine !== era) return; // that account has gone, and its changes with it
    live--;
    adjust(-1);
  };
  p.then(done, done);
  return p;
}
// Changes from an earlier visit: done once `drained` settles.
export function settleLeftover(drained) {
  if (!leftover) {
    drained.catch(() => {}); // it's turned down when someone signs out: nothing to do
    return;
  }
  const mine = era;
  const done = () => {
    if (mine !== era) return;
    adjust(-leftover);
    leftover = 0;
  };
  drained.then(done, done);
}
// The server just took a write of ours. Changes go out in the order they were
// made, so every older one has gone too: the only ones still waiting are this
// tab's own. (An earlier visit's, or a closed tab's, can't say so themselves.)
export function heardFromServer() {
  leftover = 0;
  const n = live - readUnsent();
  if (n < 0) adjust(n);
}
// Signed out: this device's next account can't send the last one's changes, so
// they're gone, and the next person must not be told they're waiting.
export function forgetUnsent() {
  era++;
  live = 0;
  leftover = 0;
  adjust(-readUnsent());
}

// { status, pending }: status = what the label shows ('online' or
// 'offline'); pending = changes waiting to send.
export const pendingCount = () => count;
export const syncSnapshot = () => (snap ||= { status, pending: count });
export const useSync = () => useSyncExternalStore(subscribe, syncSnapshot);

// What the Offline label says when tapped, as [what, more], or null when
// there's nothing to say. syncText: the two in one line.
export function syncParts({ status: s, pending }) {
  const changes = `${pending} change${pending === 1 ? '' : 's'}`;
  if (s === 'offline') return ['Offline', pending ? `${changes} waiting to send` : 'changes send when you’re back'];
  return null;
}
export const syncText = (sync) => syncParts(sync)?.filter(Boolean).join(' · ') || '';

// Server calls (coins, games, buying, uploads) can't wait offline: they say so.
export const NEEDS_CONNECTION = 'Needs a connection';
export const NEEDS_INTERNET = 'Needs a connection. Try again when you’re back online.';
// An error the app throws when something needs the server and it can't be reached.
export function needsInternet(message = NEEDS_INTERNET, code = 'offline') {
  return Object.assign(new Error(message), { code });
}

// Errors that just mean "no connection" (browser fetch, Firebase auth,
// callable functions, Firestore reads of what isn't cached).
const NETWORK_CODES = new Set([
  'auth/network-request-failed',
  'functions/unavailable',
  'functions/deadline-exceeded',
  'unavailable',
  'storage/retry-limit-exceeded',
]);
export const isNetworkError = (e) =>
  !!e && (e.code === 'offline' || NETWORK_CODES.has(e.code) || (!online && /offline|network|fetch/i.test(String(e.message || ''))));

// For the screens that turn an error into a note ({ title, body }).
export const noteFor = (e, title) =>
  e?.code === 'offline'
    ? { title: NEEDS_CONNECTION, body: 'This works again once you’re back online.' }
    : { title, body: e?.message || String(e) };
