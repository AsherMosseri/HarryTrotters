// Something is over the whole app for a moment (the launch film, src/film):
// everything under it stays exactly as it was, and what moves by itself stops.
//   coverApp()        it's up; returns the function that takes it off
//   useAppCovered()   …is it? Season Wrapped's music and Tetris wait
// The pet games and Pet City already pause when the window loses focus (a
// call, another app), so they're told just that.
//   guardInput(…)     its keys and taps are its own: nothing under it hears them
//
// Some games can't pause: a /crash round, a duel, a type race, Tetris against
// someone. They say so (useCantWait), and what wants to cover the app waits
// until they're over (cantWait), so nobody loses one to it.
//
// The update screen (UpdateGate.jsx) and a cover never share the screen: a
// cover doesn't start while an update is waiting, and an update that comes in
// the middle waits for the cover to go (useUpdateWaiting tells it to).
import { useEffect, useSyncExternalStore } from 'react';

function flag() {
  let on = false;
  const subs = new Set();
  const subscribe = (f) => {
    subs.add(f);
    return () => subs.delete(f);
  };
  return {
    get: () => on,
    set(v) {
      if (on === v) return;
      on = v;
      subs.forEach((f) => f());
    },
    use: () => useSyncExternalStore(subscribe, () => on, () => on),
  };
}

const covered = flag();
const update = flag();
let covers = 0;
export function coverApp(win = typeof window === 'undefined' ? null : window) {
  if (!covers++) {
    win?.dispatchEvent(new Event('blur'));
    covered.set(true);
  }
  let up = true;
  return () => {
    if (!up) return;
    up = false;
    if (!--covers) covered.set(false);
  };
}
export const useAppCovered = covered.use;
export const appCovered = covered.get;
export const setUpdateWaiting = update.set;
export const useUpdateWaiting = update.use;

// A game that can't pause. Never waited for longer than this: one left open,
// or a card left half-finished in a chat (those say a shorter time: a round is
// over in seconds), can't hold it back for good.
export const LONGEST_WAIT = 5 * 60 * 1000;
export const ONE_ROUND = 60 * 1000;
const games = new Map();
export function holdCover(now = Date.now(), longest = LONGEST_WAIT) {
  const id = {};
  games.set(id, now + longest);
  return () => games.delete(id);
}
// A video someone made full screen is on top of everything the app can draw: a
// cover would be hidden under it, holding the taps.
const fullScreen = () => typeof document !== 'undefined' && !!(document.fullscreenElement || document.webkitFullscreenElement);
export const cantWait = (now = Date.now()) => fullScreen() || [...games.values()].some((until) => now < until);
export function useCantWait(on, longest) {
  const yes = !!on;
  useEffect(() => (yes ? holdCover(Date.now(), longest) : undefined), [yes, longest]);
}
// The camera and the file picker are pages of the device's own: the app can't
// tell it's under one, and would play out loud behind it.
export function waitForPicker(win) {
  let go = null;
  const over = () => {
    go?.();
    go = null;
  };
  const file = (f) => (e) => e.target?.type === 'file' && f();
  win.addEventListener('click', file(() => (over(), (go = holdCover()))), true);
  for (const t of ['change', 'cancel']) win.addEventListener(t, file(over), true);
}

// Keys and taps. The games listen on the window itself, some of them first
// thing (capture), so only a listener from before any of them can keep a key
// from them: this file loads with the app, the games later. It's always there
// and does nothing until a cover asks for it.
//   guard({ el, onKey, onTap })  el: the cover's own page. It gets every key,
//     and the clicks (onTap: its buttons can't hear them either). Returns the
//     function that ends it; an el that's gone from the page ends it too.
// What was pressed before it came up is let go under it, and what was pressed
// on it is let go on it, even if it closes in between: no game is left with a
// key that's stuck, and Escape held a moment too long closes one thing.
const DOWN = { keydown: 'key', pointerdown: 'pointer', mousedown: 'mouse', touchstart: 'touch' };
const UP = { keyup: 'key', pointerup: 'pointer', pointercancel: 'pointer', mouseup: 'mouse', touchend: 'touch', touchcancel: 'touch' };
const REST = ['keypress', 'click', 'auxclick', 'dblclick', 'contextmenu', 'pointermove', 'mousemove', 'touchmove', 'wheel'];
export function inputGuard(win) {
  let top = null;
  const held = new Set(); // pressed on the cover and not let go yet
  const which = (e) => e.code || e.key || (e.pointerId ?? e.changedTouches?.[0]?.identifier ?? e.button);
  const hear = (e) => {
    if (top && !top.el.isConnected) top = null;
    if (!top && !held.size) return;
    const { type } = e;
    const id = `${DOWN[type] || UP[type]} ${which(e)}`;
    if (UP[type]) {
      if (!held.delete(id)) return; // pressed before the cover came up
    } else if (!top) {
      if (!DOWN[type] || !held.has(id)) return;
      if (!e.repeat) return void held.delete(id); // a new press: the last one's end got lost
      e.preventDefault();
    } else if (DOWN[type] && !e.repeat) held.add(id);
    e.stopImmediatePropagation();
    if (type.startsWith('key')) top?.onKey?.(e);
    else if (type === 'click') top?.onTap?.(e);
  };
  for (const t of [...Object.keys(DOWN), ...Object.keys(UP), ...REST]) win?.addEventListener(t, hear, { capture: true, passive: !t.startsWith('key') });
  return (cover) => {
    top = cover;
    return () => {
      if (top === cover) top = null;
    };
  };
}
const page = typeof window === 'undefined' ? null : window;
export const guardInput = inputGuard(page);
if (page) waitForPicker(page);
