// Counts how long the app is open and in use on this device (4.0), for your
// own Season Wrapped (functions/shared/appTime.js). Only while it's on the
// screen, and not once nobody has touched it for ten minutes, so an iPad left
// on a table isn't "using" it. Kept on the device by person, so a shared iPad
// never mixes two people up, and sent now and then; what couldn't be sent
// goes the next time.
import { useEffect, useRef } from 'react';
import { teamDay } from '../functions/shared/coins.js';
import { DAY_MAX, KEEP_DAYS } from '../functions/shared/appTime.js';
import { addDay } from '../functions/shared/streaks.js';

const KEY = 'app-time';
export const TICK = 15000;
export const IDLE = 10 * 60000;
const SEND_EVERY = 10 * 60000;
const SOON = 20000;
const TOUCHES = ['pointerdown', 'keydown', 'wheel', 'touchmove'];

const newDevice = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
export function readTime(storage) {
  try {
    const x = JSON.parse(storage.getItem(KEY));
    if (x?.dev && x.by) return x;
  } catch {
    // none yet, or not readable
  }
  return { dev: newDevice(), last: 0, by: {} };
}
function writeTime(storage, x) {
  try {
    storage.setItem(KEY, JSON.stringify(x));
  } catch {
    // storage full or off: this little bit isn't counted
  }
}

// Adds the time since the last look to a person's day. Two windows of the app
// on one device share `last`, so the same minute is never counted twice; a
// long gap (the device was asleep) isn't time in the app.
export function addTime(x, person, from, now) {
  const start = Math.max(from, x.last > now ? 0 : x.last);
  const ms = now - start;
  if (ms <= 0) return x;
  const next = { ...x, last: now };
  if (ms > TICK * 3) return next;
  const day = teamDay(now);
  const floor = addDay(day, -KEEP_DAYS);
  const mine = Object.fromEntries(Object.entries(x.by[person] || {}).filter(([d]) => d >= floor));
  const had = mine[day] || { ms: 0, sent: 0 };
  mine[day] = { ...had, ms: Math.min(DAY_MAX * 60000, had.ms + ms) };
  return { ...next, by: { ...x.by, [person]: mine } };
}
// The whole minutes of each day the server doesn't have yet.
export function unsent(x, person) {
  const out = {};
  for (const [day, d] of Object.entries(x.by[person] || {})) {
    const min = Math.floor(d.ms / 60000);
    if (min > (d.sent || 0)) out[day] = min;
  }
  return out;
}
export function markSent(x, person, days) {
  const mine = { ...(x.by[person] || {}) };
  for (const [day, min] of Object.entries(days)) if (mine[day]) mine[day] = { ...mine[day], sent: Math.max(mine[day].sent || 0, min) };
  return { ...x, by: { ...x.by, [person]: mine } };
}

// on: only with 4.0, and never while looking at the app as someone else.
// Returns a ref: .current() counts and sends right now (Switch user, while
// this person is still the one signed in).
export function useAppTime({ store, actor, on }) {
  const person = actor.name;
  const now = useRef(async () => {});
  const who = useRef(actor);
  who.current = actor;
  useEffect(() => {
    if (!on || !person || !store.wrapped) return undefined;
    const s = window.localStorage;
    let at = Date.now(); // counted up to here
    let touched = at;
    let sending = null;
    let triedAt = 0;
    const showing = () => document.visibilityState === 'visible';
    const count = () => {
      const now = Date.now();
      const until = Math.min(now, touched + IDLE);
      if (until > at) writeTime(s, addTime(readTime(s), person, at, until));
      at = now;
    };
    const sendOnce = async () => {
      const x = readTime(s);
      const days = unsent(x, person);
      if (!Object.keys(days).length || navigator.onLine === false) return;
      triedAt = Date.now();
      try {
        const r = await store.wrapped({ action: 'time', dev: x.dev, days }, who.current);
        if (r?.ok) writeTime(s, markSent(readTime(s), person, days));
      } catch {
        // no signal: it goes next time
      }
    };
    const send = () => (sending ||= sendOnce().finally(() => (sending = null)));
    now.current = async () => {
      if (showing()) count();
      await sending; // one already on its way doesn't have the last minutes
      await send();
    };
    const tick = () => {
      if (!showing()) return;
      count();
      if (Date.now() - triedAt > SEND_EVERY) send();
    };
    const seen = () => {
      if (showing()) at = touched = Date.now();
      else {
        count();
        send();
      }
    };
    const touch = () => {
      const now = Date.now();
      // Back after a rest: that rest wasn't time in the app.
      if (now - touched > IDLE) {
        count();
        at = now;
      }
      touched = now;
    };
    triedAt = Date.now() - SEND_EVERY + SOON; // what's left from last time, soon after opening
    const t = setInterval(tick, TICK);
    document.addEventListener('visibilitychange', seen);
    const opts = { passive: true, capture: true };
    for (const e of TOUCHES) window.addEventListener(e, touch, opts);
    return () => {
      now.current = async () => {};
      if (showing()) count();
      clearInterval(t);
      document.removeEventListener('visibilitychange', seen);
      for (const e of TOUCHES) window.removeEventListener(e, touch, opts);
    };
  }, [store, person, on]);
  return now;
}
