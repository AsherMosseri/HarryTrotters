// What a page over the whole app does while it's up (the launch film, New
// Year's), besides telling the app it's covered (cover.js): the phone's back
// closes it, keys, taps and the cursor stay in it, and where you were typing
// gets its place back.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { guardInput } from './cover.js';
import { backStep } from './film/backStep.js';

// First in line, so the app's own pages (Pet City's way back) don't hear ours.
const step = backStep(window.history);
window.addEventListener('popstate', (e) => step.popped() && e.stopImmediatePropagation(), true);

export const isPad = () => /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const SCROLLS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '];

// What was being typed in, with its cursor.
function whereTyping() {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  let sel = null;
  try {
    if (el.selectionStart != null) sel = [el.selectionStart, el.selectionEnd, el.selectionDirection];
  } catch {
    /* not a text field */
  }
  return { el, sel };
}
function backTo(spot) {
  if (!spot?.el.isConnected) return;
  spot.el.focus({ preventScroll: true });
  try {
    if (spot.sel) spot.el.setSelectionRange(...spot.sel);
  } catch {
    /* not a text field */
  }
}

// root: the page's own element (tabIndex -1). onTap(e): a click on it (its
// buttons can't hear it themselves: guardInput). onKey(e): a key that isn't
// Escape, Tab or a scrolling one.
export function useCoverPage(root, acts) {
  const now = useRef(acts);
  now.current = acts;

  // The phone's back.
  useEffect(() => {
    step.open(() => now.current.onClose());
    return () => step.close();
  }, []);

  useLayoutEffect(() => {
    const el = root.current;
    let spot = whereTyping();
    el.focus({ preventScroll: true });
    const focus = (e) => {
      if (el.contains(e.target)) return;
      // Something under it took the cursor (a pop-up that just came in): it has it back after.
      spot = whereTyping() || spot;
      el.focus({ preventScroll: true });
    };
    const onKey = (e) => {
      if (e.type !== 'keydown' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        now.current.onClose();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const all = [...el.querySelectorAll('button')];
        const i = all.indexOf(document.activeElement);
        const n = e.shiftKey ? (i < 1 ? all.length : i) - 1 : (i + 1) % all.length;
        all[n]?.focus({ preventScroll: true });
      } else if (SCROLLS.includes(e.key) && !(e.key === ' ' && e.target.closest?.('button'))) e.preventDefault();
      else now.current.onKey?.(e);
    };
    const onTap = (e) => el.contains(e.target) && now.current.onTap?.(e);
    const free = guardInput({ el, onKey, onTap });
    document.addEventListener('focusin', focus, true);
    return () => {
      document.removeEventListener('focusin', focus, true);
      free();
      backTo(spot);
    };
  }, [root]);
}
