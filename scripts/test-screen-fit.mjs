// How the app fits the screen (src/screenFit.js): when the on-screen keyboard
// counts as up, and what to do when the page itself stays keyboard-short with
// no keyboard there ("the app opens squished": iOS leaves a Home Screen app's
// page at its keyboard height after it was put away while typing).
import { checks } from './assert.mjs';
import { keyboardState, fullHeight, shortPage, LEFT_MS, HEAL_AFTER, STRETCH_AFTER, HEAL_TRIES } from '../src/screenFit.js';

const { eq, ok, done } = checks();

/* ---------- the keyboard ---------- */
const kb = (o) => keyboardState({ full: 844, visible: 844, typing: false, sinceTyped: Infinity, wasOpen: false, settling: false, ...o });
const UP = { visible: 508 };
eq(kb({}), { open: false, bar: false }, 'nothing covered: no keyboard');
eq(kb({ ...UP, typing: true, sinceTyped: 0 }), { open: true, bar: false }, 'a box has focus and the bottom is covered: the keyboard is up');
eq(kb({ ...UP }), { open: false, bar: false }, 'a tall reading with nothing ever focused never opens it');
eq(kb({ ...UP, sinceTyped: 500 }), { open: false, bar: false }, 'nor just after a box lost focus: only a focused box opens it');
eq(kb({ ...UP, sinceTyped: 500, wasOpen: true }), { open: true, bar: false }, 'a button tapped beside the message box: it stays up');
eq(kb({ ...UP, sinceTyped: LEFT_MS - 1, wasOpen: true }).open, true, 'and still does a moment later');
eq(kb({ ...UP, sinceTyped: LEFT_MS + 1, wasOpen: true }).open, false, 'but not for good: with nothing focused it lets go');
eq(kb({ ...UP, sinceTyped: Infinity, wasOpen: true }).open, false, 'back from the background, nothing focused: gone at once');
ok(LEFT_MS <= 2000, 'a couple of seconds at most');
eq(kb({ visible: 700, sinceTyped: 1900, wasOpen: true }).open, true, 'one sliding away counts too');
eq(kb({ visible: 794, typing: true, sinceTyped: 0 }), { open: false, bar: true }, 'the iPad shortcut bar is not a keyboard');
eq(kb({ visible: 794 }), { open: false, bar: false }, 'and counts only near a focused box');
eq(kb({ visible: 100, typing: true, sinceTyped: 0 }).open, false, 'covering most of the page is a glitch');
eq(kb({ ...UP, sinceTyped: 100, wasOpen: true, settling: true }).open, false, 'a window changing size is never a keyboard');
eq(kb({ ...UP, typing: true, sinceTyped: 0, wasOpen: true, settling: true }).open, true, 'unless a box has focus: then it is');

/* ---------- how tall the page should be ---------- */
const phone = { kind: 'phone', standalone: true, width: 390, screenW: 390, screenH: 844, lvh: 844, svh: 844, known: 0 };
eq(fullHeight(phone), 844, 'Home Screen app on an iPhone: as tall as its window');
eq(fullHeight({ ...phone, lvh: 508, svh: 508, known: 844 }), 844, 'the window reads short too: the height it had before');
eq(fullHeight({ ...phone, lvh: 508, svh: 508, known: 0 }), 782, 'never seen full: the screen less the tallest status bar');
eq(fullHeight({ ...phone, lvh: 508, svh: 508, known: 9000 }), 782, 'a remembered height that cannot be is not used');
eq(fullHeight({ ...phone, width: 844, lvh: 390, svh: 390, known: 0 }), 390, 'landscape: the short side');
eq(fullHeight({ ...phone, width: 844, lvh: 390, svh: 390, known: 844 }), 390, 'landscape never takes a portrait height');
eq(fullHeight({ ...phone, standalone: false, lvh: 750, svh: 660 }), 660, 'a browser tab: with its bars showing');
eq(fullHeight({ ...phone, standalone: false, lvh: 750, svh: 400 }), 400, 'a tab never guesses from the screen');
eq(fullHeight({ ...phone, width: 320, lvh: 400, svh: 400, known: 844 }), 400, 'not as wide as the screen: a real window, as it is');
eq(fullHeight({ ...phone, kind: 'pad', width: 820, screenW: 820, screenH: 1180, lvh: 500, svh: 500, known: 1180 }), 500, 'iPad: a short window is really short');
eq(fullHeight({ ...phone, kind: '', lvh: 800, svh: 600 }), 0, 'Android and computers: nothing to say');

/* ---------- a page left short ---------- */
const sp = (o) => shortPage({ kind: 'phone', full: 844, height: 508, keyboard: false, shortFor: 0, tries: 0, ...o });
eq(sp({ height: 844 }), 'ok', 'full height: nothing to do');
eq(sp({ height: 830 }), 'ok', 'a few points off: rounding');
eq(sp({}), 'wait', 'just now: iOS may still be moving things');
eq(sp({ shortFor: HEAL_AFTER }), 'heal', 'still short: ask iOS to measure again');
eq(sp({ shortFor: HEAL_AFTER, tries: 1 }), 'wait', 'one try at a time');
eq(sp({ shortFor: HEAL_AFTER * 2, tries: 1 }), 'heal', 'then another');
eq(sp({ shortFor: STRETCH_AFTER, tries: HEAL_TRIES }), 'stretch', 'still short after a couple of seconds: fill the screen ourselves');
eq(sp({ shortFor: 60000, tries: HEAL_TRIES }), 'stretch', 'and stay that way');
eq(sp({ shortFor: 60000, tries: HEAL_TRIES, cut: true }), 'fit', 'where the stretched part doesn’t show: stay in the part that does');
eq(sp({ shortFor: HEAL_AFTER, cut: true }), 'heal', '(still asking iOS first)');
eq(sp({ shortFor: 60000, tries: 0, keyboard: true }), 'keyboard', 'never with the keyboard up');
eq(sp({ height: 785, shortFor: 60000, tries: HEAL_TRIES }), 'wait', 'short by a status bar: healed if iOS will, never stretched');
eq(sp({ height: 785, shortFor: HEAL_AFTER }), 'heal', '(but it does ask)');
eq(sp({ kind: 'pad', full: 1180, height: 700, shortFor: 60000, tries: HEAL_TRIES }), 'wait', 'iPad: never stretched');
eq(sp({ kind: 'pad', full: 1180, height: 700, shortFor: HEAL_AFTER }), 'heal', 'iPad: asks iOS to measure again');
eq(sp({ kind: '', full: 0, shortFor: 60000 }), 'ok', 'Android and computers are left alone');
ok(STRETCH_AFTER <= 2000, 'nobody waits more than about 2 seconds');
ok(HEAL_AFTER * HEAL_TRIES <= STRETCH_AFTER, 'every try fits in before that');
done();
