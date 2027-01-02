// The rules behind keyboard.js, with nothing of the page in them (tests:
// scripts/test-screen-fit.mjs):
//   keyboardState  is the on-screen keyboard up?
//   fullHeight     how tall should the page be with no keyboard?
//   shortPage      the page is shorter than that with no keyboard: what now?

/* ---------- the keyboard ---------- */
// Anything shorter than this is the iPad suggestion bar, not a keyboard.
export const BAR_MAX = 150;
// Smaller than this isn't worth reacting to (rounding, a bounce).
export const BAR_MIN = 20;
// Once a full keyboard is counted, it counts until the covered height drops under this.
const FULL_OFF = 110;
// The short suggestion bar only counts while a box is focused, and this long after.
export const GRACE = 1500;
// With no box in focus any more, a keyboard that was up is still believed this long: it is
// sliding away, or a button next to the message box was tapped. Never for good: iOS can keep
// reporting a keyboard that is gone, and the app stayed squeezed for as long as it did.
export const LEFT_MS = 2000;
// A keyboard never covers more than this share of the page; more than that is a glitch.
const MAX_SHARE = 0.65;

// full: the page's height; visible: how much of it shows; typing: a text box has focus;
// sinceTyped: ms since one last did (Infinity: not since the app was opened or came back);
// settling: the page itself is changing size, so nothing is trusted unless a box has focus.
// Only a focused box can OPEN it: a window that changes size, or a stale reading after coming
// back to the app, looks just like a keyboard. Without one it can only stay up.
export function keyboardState({ full, visible, typing, sinceTyped, wasOpen, settling }) {
  const covered = Math.max(0, full - visible);
  const sane = covered < full * MAX_SHARE;
  const held = typing || (wasOpen && sinceTyped < LEFT_MS);
  const open = sane && held && (typing || !settling) && covered > (wasOpen ? FULL_OFF : BAR_MAX);
  // With a keyboard attached, iPad shows only its short suggestion bar.
  const bar = !open && sane && covered > BAR_MIN && covered <= BAR_MAX && (typing || sinceTyped < GRACE);
  return { open, bar };
}

/* ---------- a page left short ---------- */
// iOS shrinks a Home Screen app's page for the keyboard and doesn't always give the room back:
// put away while typing and opened again later, everything (the page, what's fixed to it,
// innerHeight, visualViewport) can stay as short as it was above the keyboard, with a blank
// band below. What still tells the truth is 100lvh (the web view's own height).

// The tallest status bar an iPhone has.
const STATUS_BAR = 62;
// Short by less than this is rounding.
const SLACK = 20;
export const HEAL_AFTER = 500;
export const HEAL_TRIES = 3;
export const STRETCH_AFTER = 1800;

// How tall the page should be. kind: 'phone' (iPhone), 'pad' (iPad) or '' (anything else: 0,
// nothing to say; Android and computers size the page themselves). known: the full height it
// had before at this width (0: never seen).
export function fullHeight({ kind, standalone, width, screenW, screenH, lvh, svh, known }) {
  if (!kind) return 0;
  // A browser tab has bars of its own that come and go: count them as showing.
  const seen = Math.round(standalone ? lvh : svh);
  if (kind !== 'phone' || !standalone) return seen; // an iPad window can really be this short
  const long = Math.max(screenW, screenH);
  const side = Math.min(screenW, screenH);
  const max = Math.abs(width - side) <= 2 ? long : Math.abs(width - long) <= 2 ? side : 0;
  if (!max || seen >= max - STATUS_BAR - SLACK) return seen;
  // 100lvh is short as well. An iPhone's Home Screen app always fills the screen.
  const portrait = max === long;
  if (known > max - STATUS_BAR - SLACK && known <= max) return known;
  return portrait ? max - STATUS_BAR : max;
}

// 'ok', 'keyboard' (leave it), 'wait', 'heal' (nudge iOS into measuring again), or 'stretch'
// (fill the screen ourselves). height: how tall the page is now; shortFor: ms it has been short;
// tries: heals so far. Only an iPhone is ever stretched, and only by more than a status bar's
// worth: on an iPad the window may really be that short.
// cut: stretching doesn't show here. iOS can go on drawing only down to where the keyboard was,
// whatever the page's height (Jan 2: More laid out for the whole screen and cut off at the
// keyboard's line, the tabs out of reach). Then the app stays in the part that shows ('fit').
export function shortPage({ kind, full, height, keyboard, shortFor, tries, cut = false }) {
  const gap = full - height;
  if (!kind || gap <= SLACK) return 'ok';
  if (keyboard) return 'keyboard';
  if (tries < HEAL_TRIES && shortFor >= HEAL_AFTER * (tries + 1)) return 'heal';
  if (kind === 'phone' && gap > BAR_MAX && shortFor >= STRETCH_AFTER) return cut ? 'fit' : 'stretch';
  return 'wait';
}
