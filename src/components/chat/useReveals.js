import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from 'react';
import { animOn } from '../../motion.js';
import { createReveals } from '../../reveals.js';
import { serverNow } from '../../serverTime.js';

// Casino results that wait for their animation (src/reveals.js), for the
// whole app: the card, the Arcade's end panel and lists, and the coins on
// screen all go by the same clock.
export const reveals = createReveals({
  now: () => performance.now(),
  serverNow,
  moving: () => animOn('move'),
  // A little late, never early: a timer can fire a hair before the clock says so.
  later: (fn, ms) => setTimeout(fn, ms + 15),
});
const none = () => () => {};
// Drawn without a browser (scripts/test-arcade-cards.mjs): nothing moves, so nothing waits.
const noWait = () => false;

// true while this card's result is held back.
export function useHeld(m, mine = false) {
  const id = m?.id || '';
  const held = useSyncExternalStore(
    useCallback((fn) => (id ? reveals.watch(id, fn) : none()), [id]),
    () => reveals.look(m),
    noWait,
  );
  useEffect(() => {
    if (held) reveals.began(id, mine);
  }, [held, id, mine]);
  return held;
}
// Redraws when any card's result comes out (for lists that ask reveals.waits).
export function useRevealTick() {
  const [n, redraw] = useReducer((x) => x + 1, 0);
  useEffect(() => reveals.subscribe(redraw), []);
  return n;
}
// Your coins as the screen may show them: while a result is held back, the
// ones from before it (the total and the history both). Only for showing:
// the server checks every bet against the real ones.
export function useShownWallet(wallet) {
  const held = useSyncExternalStore(reveals.subscribe, reveals.coinsHeld, noWait);
  const shown = useRef(wallet);
  if (!held) shown.current = wallet;
  return shown.current;
}
