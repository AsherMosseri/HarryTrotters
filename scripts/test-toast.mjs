// The message at the bottom (src/toast.js): one about a page goes when you
// leave that page ("Switched to Winter" was still up on Notifications); one
// with Undo, or one that says something wasn't saved, stays its whole time.
import { readFileSync, readdirSync } from 'node:fs';
import { SETTLE_MS, afterMove, problem, toToast, toastStays } from '../src/toast.js';
import { checks } from './assert.mjs';

const { eq, done } = checks();
const undo = { text: 'Muted #parts', action: { label: 'Undo', run() {} } };
eq(toastStays({ text: 'Perk saved.' }), false, 'a plain message goes with its page');
eq(toastStays({ text: 'Task added: Fix the intake', action: { label: 'Open', run() {} } }), false, 'so does one with a shortcut');
eq(toastStays(undo), true, 'Undo stays');
eq(toastStays({ text: 'Deleted', action: { label: 'Put back', run() {} }, gone() {} }), true, 'so does anything undoable() put up');
eq(toastStays({ ...undo, text: 'Switched to Winter', stays: false }), false, 'a new look doesn’t: the theme menu changes it back any time');
// A refusal says so itself (problem), whatever its words are.
eq(toastStays({ text: 'Task added: Fix what can’t be reached' }), false, 'somebody’s own words decide nothing');
const answers = [
  { note: { title: 'You have a loan that’s overdue.', body: 'Pay it back to buy things again.' } },
  { note: { title: 'Sold out.' } },
  { note: { title: 'That’s 500 coins. You have 20.', body: '' } },
];
eq(answers.map((r) => problem(r).text), ['You have a loan that’s overdue. Pay it back to buy things again.', 'Sold out.', 'That’s 500 coins. You have 20.'], 'the server’s own words');
eq([...answers, new Error('Quota exceeded'), null, undefined, {}, 'Someone just took this one.'].map((r) => toastStays(problem(r))), Array(8).fill(true), 'any refusal stays');
eq([problem(null).text, problem({}, 'That didn’t save.').text, problem(new Error('Quota exceeded')).text], ['That didn’t go through.', 'That didn’t save.', 'Quota exceeded'], 'no words of its own: ours');
eq([toToast('Saved.'), toToast(problem('No.')), toToast('Shared.', { label: 'Open' })], [{ text: 'Saved.' }, { text: 'No.', stays: true }, { text: 'Shared.', action: { label: 'Open' } }], 'a page can pass words or a whole message');
// Nothing shows an answer's words without saying whether it's a refusal.
const files = readdirSync('src', { recursive: true }).filter((f) => /\.jsx?$/.test(f));
const bare = files.flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/(?:onToast\??\.?|setToast)\((?!problem)[^;\n]*?(?:\.note\.title|said\(r\) \|\||\be\??\.message|didn’t|Couldn.t)[^\n]*/g)].map((m) => `${f}: ${m[0]}`)).filter((l) => !/stays: true|problem\(/.test(l));
eq(bare, [], 'every refusal in the app uses problem()');
const drawn = files.flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/(\w+)\(problem\((?:[^()]|\([^()]*\))*\)(?!\.text)/g)].filter((m) => !/^(onToast|setToast)$/.test(m[1])).map((m) => `${f}: ${m[0]}`));
eq(drawn, [], '…and a form that draws the words gets the words (problem(r).text): a whole message blanks the app');
eq(problem({ error: 'Already yours.' }).text, 'Already yours.', 'an answer with { error }');
eq(toastStays({ text: 'Quota exceeded', stays: true }), true, 'an error whose words don’t say so');

const said = { text: 'Perk saved.' };
eq(afterMove({ toast: said, from: 'market', to: 'market', age: 3000 }), 'keep', 'still on the page');
eq(afterMove({ toast: said, from: 'market', to: 'today', age: 3000 }), 'close', 'left it');
eq(afterMove({ toast: undo, from: 'chat', to: 'today', age: 3000 }), 'keep', 'Undo follows you');
eq(afterMove({ toast: said, from: 'market', to: 'shifts', age: SETTLE_MS - 1 }), 'adopt', 'the tap that said it also opened the page: it’s about the new one');
done();
