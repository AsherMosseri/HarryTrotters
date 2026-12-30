// The message at the bottom (src/toast.js): one about a page goes when you
// leave that page ("Switched to Winter" was still up on Notifications); one
// with Undo, or one that says something wasn't saved, stays its whole time.
import { SETTLE_MS, afterMove, toastStays } from '../src/toast.js';
import { checks } from './assert.mjs';

const { eq, done } = checks();
const undo = { text: 'Muted #parts', action: { label: 'Undo', run() {} } };
eq(toastStays({ text: 'Perk saved.' }), false, 'a plain message goes with its page');
eq(toastStays({ text: 'Task added: Fix the intake', action: { label: 'Open', run() {} } }), false, 'so does one with a shortcut');
eq(toastStays(undo), true, 'Undo stays');
eq(toastStays({ text: 'Deleted', action: { label: 'Put back', run() {} }, gone() {} }), true, 'so does anything undoable() put up');
eq(toastStays({ ...undo, text: 'Switched to Winter', stays: false }), false, 'a new look doesn’t: the theme menu changes it back any time');
for (const text of ['That didn’t go through.', 'Your comment didn’t go through.', 'That didn’t save.', 'Couldn’t load your Wrapped. Try again in a moment.', "Couldn't turn on notifications: x", 'Something went wrong.', "You don't have permission to do that."])
  eq(toastStays({ text }), true, `not saved: “${text}” stays`);
eq(toastStays({ text: 'Quota exceeded', stays: true }), true, 'an error whose words don’t say so');

const said = { text: 'Perk saved.' };
eq(afterMove({ toast: said, from: 'market', to: 'market', age: 3000 }), 'keep', 'still on the page');
eq(afterMove({ toast: said, from: 'market', to: 'today', age: 3000 }), 'close', 'left it');
eq(afterMove({ toast: undo, from: 'chat', to: 'today', age: 3000 }), 'keep', 'Undo follows you');
eq(afterMove({ toast: said, from: 'market', to: 'shifts', age: SETTLE_MS - 1 }), 'adopt', 'the tap that said it also opened the page: it’s about the new one');
done();
