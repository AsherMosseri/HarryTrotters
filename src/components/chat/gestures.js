// 4.0 chat gestures, for a message or a row in the chat list: press and hold
// for its menu, and (messages) swipe right to reply. A plain tap does nothing
// here, so scrolling never opens a menu by accident. A mouse uses the right
// button instead of holding (and keeps the buttons that show on hover).
// The element needs `touch-action: pan-y` (chat4.css), so up-and-down still
// scrolls the list while sideways moves come here.
import { useEffect, useRef } from 'react';

// How long a hold takes (ms), how far a finger may drift while holding (px),
// and how far a swipe goes before it counts as a reply (px).
export const HOLD_MS = 420;
const DRIFT = 10;
export const SWIPE_AT = 56;
const SWIPE_MAX = 76;
// Taps on these are their own (a link, a button, a poll choice, a game card).
const OWN = 'a, button, input, textarea, select, label, video, audio, .spoiler:not(.shown), .cmd-card, .poll, .yt, [role="button"]';

// After a hold opens a menu, the finger lifting can still make a click, and
// it would land on whatever just opened under it (a reaction, Mute). Swallow
// that one click: the first after the finger lifts, unless a new touch starts.
function swallowLiftClick() {
  let upAt = 0;
  const done = () => {
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointerdown', done, true);
    window.removeEventListener('click', click, true);
    clearTimeout(timer);
  };
  const up = () => (upAt = upAt || Date.now());
  const click = (e) => {
    if (!upAt || Date.now() - upAt < 450) {
      e.preventDefault();
      e.stopPropagation();
    }
    done();
  };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointerdown', done, true);
  window.addEventListener('click', click, true);
  const timer = setTimeout(done, 3000);
}

// → props to spread on the element. onHold(): the menu; onSwipe(): reply
// (leave it out for no swipe).
export function usePress({ onHold, onSwipe, on = true }) {
  const st = useRef(null); // { x, y, id, el, timer, swiping, dx }
  const fired = useRef(0);
  const live = useRef({ onHold, onSwipe });
  live.current = { onHold, onSwipe };
  const reset = (el, animate = true) => {
    if (!el) return;
    el.style.transition = animate ? 'transform 0.18s ease' : '';
    el.style.transform = '';
    el.style.removeProperty('--swipe');
    el.classList.remove('swiping');
  };
  const stop = () => {
    const s = st.current;
    if (!s) return;
    clearTimeout(s.timer);
    if (s.swiping) reset(s.el);
    st.current = null;
  };
  useEffect(() => () => stop(), []);
  if (!on) return {};
  return {
    onPointerDown(e) {
      if (e.pointerType === 'mouse' || e.button > 0) return;
      // A card's top line still opens the menu (the rest of the card is for playing).
      // A chat list row (or a pinned circle) is a button itself: holding it is the row's own.
      const t = e.target;
      const own = t.closest?.(OWN);
      if (own && !own.matches('.c4-row-main, .c4-pin-main, .c4-fold-main') && !(t.closest('.cmd-head') && !t.closest('a, button, input, select, textarea'))) return;
      stop();
      const el = e.currentTarget;
      const s = { x: e.clientX, y: e.clientY, id: e.pointerId, el, swiping: false, dx: 0 };
      s.timer = setTimeout(() => {
        if (st.current !== s || s.swiping) return;
        st.current = null;
        fired.current = Date.now();
        try {
          navigator.vibrate?.(8);
        } catch {
          /* no vibration here */
        }
        swallowLiftClick();
        live.current.onHold?.();
      }, HOLD_MS);
      st.current = s;
    },
    onPointerMove(e) {
      const s = st.current;
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.swiping) {
        if (Math.abs(dy) > DRIFT && Math.abs(dy) >= Math.abs(dx)) return stop();
        if (!live.current.onSwipe || dx < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) {
          if (Math.abs(dx) > DRIFT) stop();
          return;
        }
        s.swiping = true;
        clearTimeout(s.timer);
        s.el.style.transition = 'none';
        s.el.classList.add('swiping');
      }
      // Follows the finger, slower past the point where it counts.
      const d = Math.max(0, dx);
      const shown = d < SWIPE_AT ? d : Math.min(SWIPE_MAX, SWIPE_AT + (d - SWIPE_AT) * 0.35);
      s.dx = d;
      s.el.style.transform = `translateX(${shown}px)`;
      s.el.style.setProperty('--swipe', String(Math.min(1, d / SWIPE_AT)));
    },
    onPointerUp(e) {
      const s = st.current;
      if (!s || e.pointerId !== s.id) return;
      const go = s.swiping && s.dx >= SWIPE_AT;
      stop();
      if (go) {
        fired.current = Date.now();
        live.current.onSwipe?.();
      }
    },
    onPointerCancel: stop,
    onPointerLeave(e) {
      if (st.current && e.pointerType !== 'mouse' && !st.current.swiping) stop();
    },
    // The right mouse button (and Android's own long press) opens the menu too.
    onContextMenu(e) {
      if (e.target.closest?.('a, input, textarea, img')) return;
      e.preventDefault();
      stop();
      if (Date.now() - fired.current < 700) return;
      fired.current = Date.now();
      live.current.onHold?.();
    },
    // The click a hold or swipe ends with isn't a tap.
    onClickCapture(e) {
      if (Date.now() - fired.current < 700) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
