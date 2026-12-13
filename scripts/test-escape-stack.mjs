// The app's one Escape stack (src/escapeStack.js, used by util.js useEscape):
// Escape closes only the newest layer, nothing else hears a handled Escape,
// a layer can let one go by, layers can close out of order, and keys other
// than Escape pass through.
// Run: node scripts/test-escape-stack.mjs
import { createEscapeStack } from '../src/escapeStack.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// A pretend keydown with the parts the stack uses.
const key = (k, extra = {}) => ({
  key: k,
  defaultPrevented: false,
  stopped: false,
  preventDefault() {
    this.defaultPrevented = true;
  },
  stopImmediatePropagation() {
    this.stopped = true;
  },
  ...extra,
});

{
  const s = createEscapeStack();
  const closed = [];
  const layer = (name, fn) => ({ current: fn || (() => closed.push(name)) });
  const editor = layer('profile editor');
  const picker = layer('emoji picker');
  const offEditor = s.push(editor);
  const offPicker = s.push(picker);
  eq([s.size, s.isTop(picker), s.isTop(editor)], [2, true, false], 'two layers: the picker is on top');

  const e1 = key('Escape');
  eq(s.handle(e1), true, 'Escape: taken');
  eq(closed, ['emoji picker'], 'Escape: only the picker closes, not the editor under it');
  eq([e1.defaultPrevented, e1.stopped], [true, true], 'Escape: nobody else hears it (a panel\'s own listener stays quiet)');
  offPicker();
  eq([s.size, s.isTop(editor)], [1, true], 'picker gone: the editor is on top again');
  s.handle(key('Escape'));
  eq(closed, ['emoji picker', 'profile editor'], 'second Escape: the editor closes');
  offEditor();
  eq(s.size, 0, 'nothing open');
  const e3 = key('Escape');
  eq([s.handle(e3), e3.stopped, e3.defaultPrevented], [false, false, false], 'nothing open: Escape passes through untouched');
}

{
  // The photo viewer with "Delete this photo?" over it.
  const s = createEscapeStack();
  const closed = [];
  const viewer = { current: () => closed.push('viewer') };
  const ask = { current: () => closed.push('dialog') };
  s.push(viewer);
  const offAsk = s.push(ask);
  eq(s.isTop(viewer), false, 'viewer under a dialog: its arrow keys stay quiet');
  s.handle(key('Escape'));
  eq(closed, ['dialog'], 'photo: Escape closes the dialog, the viewer stays');
  offAsk();
  eq(s.isTop(viewer), true, 'photo: the viewer\'s keys work again');
}

{
  // Other keys, a key already handled, typing in a language with a composer.
  const s = createEscapeStack();
  let n = 0;
  s.push({ current: () => n++ });
  const enter = key('Enter');
  eq([s.handle(enter), enter.stopped, n], [false, false, 0], 'Enter: not the stack\'s');
  eq(s.handle(key('Escape', { defaultPrevented: true })), false, 'Escape already handled (an inline edit undoing): no layer closes');
  eq(s.handle(key('Escape', { isComposing: true })), false, 'Escape while composing text: left alone');
  eq(n, 0, 'none of those closed anything');
}

{
  // A layer that lets an Escape go by (the task panel while you type).
  const s = createEscapeStack();
  const closed = [];
  s.push({ current: () => closed.push('under') });
  let typing = true;
  s.push({ current: () => (typing ? false : (closed.push('task'), true)) });
  const e = key('Escape');
  eq([s.handle(e), e.stopped, closed], [false, false, []], 'let go by: nothing closes, not even the layer under it');
  typing = false;
  s.handle(key('Escape'));
  eq(closed, ['task'], 'not typing: the task panel closes');
}

{
  // Layers closing out of order (a toast-like layer under goes first).
  const s = createEscapeStack();
  const a = { current: () => {} };
  const b = { current: () => {} };
  const c = { current: () => {} };
  const offA = s.push(a);
  s.push(b);
  s.push(c);
  offA();
  eq([s.size, s.isTop(c)], [2, true], 'out of order: the right one leaves');
  // The same layer twice (a remount) leaves one copy at a time.
  const offB2 = s.push(b);
  offB2();
  eq([s.size, s.isTop(c)], [2, true], 'the same layer pushed twice: one copy leaves');
  const off = s.push({ current: () => {} });
  off();
  off();
  eq(s.size, 2, 'removing twice is harmless');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
