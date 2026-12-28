// The owner's Reverse on a coin history line (functions/shared/disputes.js
// reverseCheck, used by the ownerRefund function, demo mode and the app): a
// line is put right once, even after a rename changes its words, and lines
// that are still changing can't be reversed at all.
// Run: node scripts/test-coin-reverse.mjs
import { lineKey, linkCard, reversedIn, reverseCheck, reverseEntry } from '../functions/shared/disputes.js';
import { historyKey } from '../functions/shared/coins.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const NOW = Date.UTC(2026, 11, 10, 17);
const H = 3600000;
const D = 24 * H;
const gift = { kind: 'gift-out', at: NOW - 5 * D, amount: -50, label: 'To Kimmy Oda' };
const slots = { kind: 'casino', at: NOW - 2 * D, amount: -40, label: 'Slots: lost 40' };
const linked = { kind: 'casino', at: NOW - 2 * D + 1, amount: -30, label: 'Mines: lost 30', card: 'arcade/m1' };
const held = { kind: 'casino', at: NOW - H, amount: -20, label: 'Bet held: Mines 20 (playing)', held: true };
const older = { kind: 'casino', at: 5, amount: -500, label: 'Earlier casino and economy' };
const lab = { kind: 'hours', at: NOW - H, amount: 8, label: '2 h at the lab', day: '2026-12-10' };
const labOld = { kind: 'hours', at: NOW - 3 * D, amount: 8, label: '2 h at the lab', day: '2026-12-07' };
const none = { kind: 'task', at: NOW - 3 * D, amount: 0, label: 'Over the limit' };
const all = [held, lab, linked, slots, labOld, none, gift, older];
const undo = (x, over = {}) => ({ kind: 'grant', at: NOW - 60000, amount: -x.amount, label: `Reversed: ${x.label}`, reverses: historyKey(x), ...over });
const check = (x, history = all) => reverseCheck(history, historyKey(x), { now: NOW });

// ---------- what can be reversed ----------
eq(check(slots).line, slots, 'a loss');
eq(check(gift).line, gift, 'a gift');
eq(check(labOld).line, labOld, 'an earlier day at the lab');
eq(check(linked).problem, 'That goes through the game’s card.', 'a line with its card: only through the card, which has its own once-only key');
eq(check(held).problem, 'That bet is still held.', 'a held bet');
eq(check(older).problem, 'That line is many results in one.', 'the older lines keep growing: 500 now could be 600 tomorrow, and pay again');
eq(check(lab).problem, 'Today’s lab time is still adding up.', 'so does today’s lab time');
eq(check(none).problem, 'That line has no coins on it.', 'nothing to reverse');
eq(reverseCheck(all, 'casino|1|-9|Made up', { now: NOW }).problem, 'That line isn’t in their history any more.', 'a line that isn’t there (the amount is never taken from the app)');
eq(reverseCheck(all, '', { now: NOW }).problem, 'That line isn’t in their history any more.', 'no line');

// ---------- once ----------
const after = [undo(slots), ...all];
eq(check(slots, after).problem, 'That line was already reversed.', 'a second time');
eq(check(undo(slots), after).problem, 'That line is a reversal itself.', 'a reversal isn’t reversed');
eq(check(gift, after).line, gift, 'another line still can be');
// A rename changes the words in a line, not its time.
const renamed = { ...gift, label: 'To Kim Oda' };
eq(check(renamed, [undo(gift), renamed]).problem, 'That line was already reversed.', 'the same gift under a new name isn’t paid again');
const bigger = { ...labOld, amount: 9, label: '2.3 h at the lab' };
eq(check(bigger, [undo(labOld), bigger]).problem, 'That line was already reversed.', 'nor lab time whose shift was fixed since');
// Two lines from the same moment: one reversed, the other still can be.
const a = { kind: 'gift-in', at: NOW - D, amount: 5, label: 'From Bo Li' };
const b = { kind: 'gift-in', at: NOW - D, amount: 5, label: 'From Ana Ruiz' };
eq(check(b, [undo(a), a, b]).line, b, 'the other one');
eq(check(a, [undo(a), a, b]).problem, 'That line was already reversed.', 'not the same one');
eq(check(b, [undo(b), undo(a), a, b]).problem, 'That line was already reversed.', 'both done');
eq([slots, linked, gift].map(reversedIn(after)), [true, false, false], 'what the history marks as Reversed');
eq(reversedIn([undo(gift), renamed])(renamed), true, 'and after a rename');

// Two tasks finished in the same moment (a batch): told apart by the task.
const t1 = { kind: 'task', id: 't1', at: NOW - D, amount: 15, label: 'Alpha' };
const t2 = { ...t1, id: 't2', label: 'Beta' };
const t1b = { ...t1, label: 'Alpha 2' };
eq(historyKey(t1) === historyKey({ ...t1, id: 't2' }), false, 'same words, another task');
eq(check(t1b, [undo(t1), t1b, t2]).problem, 'That line was already reversed.', 'retitled: still that task');
eq(check(t2, [undo(t1), t1b, t2]).line, t2, 'the other task');
eq(check({ ...t1b, at: NOW - H }, [undo(t1), { ...t1b, at: NOW - H }]).problem, 'That line was already reversed.', 'reopened and finished again: still that task');
// Reversed by the app from before, whose key had the words but not the task.
const old = { ...undo(t1), reverses: `task|${t1.at}|15|Alpha` };
eq(check(t1, [old, t1, t2]).problem, 'That line was already reversed.', 'an old reversal of it');
eq(check(t2, [old, t1, t2]).line, t2, 'the other one still can be');
eq(check(t1b, [old, t1b, t2]).problem, 'I can’t tell if that line was already reversed.', 'retitled since: one of these two was, so neither is guessed');
eq(check(t1b, [old, t1b]).problem, 'That line was already reversed.', 'on its own it’s clear');

// ---------- a card's line, with the ones already reversed ----------
const card = { conv: 'arcade', msgId: 'm5', game: 'mines', net: -50, cardAt: NOW - 3 * D };
const mines = (min) => ({ at: card.cardAt + min * 60000, amount: -50, label: 'Mines: lost 50' });
const link = (recent, gone) => linkCard(recent, gone.map(lineKey), card);
eq(link([mines(1)], []).reverses, lineKey(mines(1)), 'its line');
eq(link([], []), { reverses: '' }, 'no line left and nothing reversed: the card alone decides');
eq(link([mines(1)], [mines(1)]).problem, 'Already reversed in their coin history.', 'its line was reversed');
eq(/use Add in Coins/.test(link([mines(1)], [mines(1)]).body), true, 'an old line could be a look-alike: points to Add');
eq(link([], [mines(1)]).problem, 'A result like this one was already reversed.', 'reversed, and gone from the history since');
eq(link([mines(90)], [mines(1)]).problem, 'A result like this one was already reversed.', 'the reversed one is nearer the card than what’s left');
eq(link([mines(1)], [mines(90)]).reverses, lineKey(mines(1)), 'its own line is nearer: refunded');
eq(link([], [{ ...mines(1), amount: -60, label: 'Mines: lost 60' }, { ...mines(1), label: 'Slots: lost 50' }, mines(60 * 24 * 3), mines(-60)]), { reverses: '' }, 'another amount, game or time isn’t it');
eq(link([{ ...mines(1), card: 'arcade/m5' }], [mines(2)]).reverses, lineKey(mines(1)), 'a line with its card needs no guess');
eq(link([{ ...mines(1), amount: -9, card: 'arcade/m5' }], []).problem, 'The card and their coin history don’t match.', 'unless it says something else');

// ---------- what's written: the line's own amount, the other way ----------
eq(
  reverseEntry(slots, { person: 'Bo Li', by: 'Asher Mosseri', now: NOW }),
  { type: 'grant', to: 'Bo Li', amount: 40, note: 'Reversed: Slots: lost 40', by: 'Asher Mosseri', at: NOW, reverses: historyKey(slots) },
  'a refund',
);
eq(reverseEntry({ ...slots, amount: 12, label: 'x'.repeat(300) }, { person: 'Bo Li', by: 'A', now: 1 }).amount, -12, 'a gain is taken away');
eq(reverseEntry({ ...slots, label: 'x'.repeat(300) }, { person: 'Bo Li', by: 'A', now: 1 }).note.length, 140, 'a long label is cut');

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
