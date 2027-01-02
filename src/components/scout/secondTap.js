// A double tap is meant as one. When a tap changes what's under the finger (a
// screen opens or closes, the next team takes the top spot), the second tap
// would press whatever is there now: Save, a tab, the next team's Picked.
// After such a change, settle() lets a tap in the same place do nothing for a
// moment, and on the buttons named in `also`, wherever it lands. Any other tap
// works at once. A keyboard or a switch presses a button without touching the
// screen, so those always work.
const NEAR = 48; // how far off a second tap lands, in px
const EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'];

let last = null; // where the last tap was: { x, y }
let until = 0;
let only = '';
let eating = false; // a tap that came too soon: all of it, also what comes late
let judged = false; // this tap's start was seen, so its click goes the same way

// Is this tap one to ignore? Pure (tests: scripts/test-scout-page.mjs).
export const tooSoon = ({ now, until: end, last: l, x, y, on }) => now < end && (on || (!!l && Math.hypot(x - l.x, y - l.y) <= NEAR));

function guard(e) {
  // Pressed without a pointer (Enter, a switch): never held back.
  if (e.type === 'click' && !e.detail && e.pointerType !== 'touch' && e.pointerType !== 'mouse') return;
  const { clientX: x, clientY: y } = e;
  const starts = e.type === 'pointerdown';
  if (starts || (e.type === 'click' && !judged)) {
    eating = tooSoon({ now: performance.now(), until, last, x, y, on: !!only && !!e.target.closest?.(only) });
    if (!eating) last = { x, y };
    judged = starts;
  }
  if (e.type === 'click') judged = false;
  if (!eating) return;
  e.stopPropagation();
  if (e.cancelable) e.preventDefault();
  if (e.type === 'click') eating = false;
}
if (typeof window !== 'undefined') for (const t of EVENTS) window.addEventListener(t, guard, true);

export function settle(ms = 500, also = '') {
  until = performance.now() + ms;
  only = also;
}
