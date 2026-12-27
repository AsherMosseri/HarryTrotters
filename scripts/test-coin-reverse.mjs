// The owner's Reverse on a coin history line (functions/shared/disputes.js
// reverseCheck, used by the ownerRefund function, demo mode and the app): a
// line is put right once, even after a rename changes its words, and lines
// that are still changing can't be reversed at all.
// Run: node scripts/test-coin-reverse.mjs
import { reversedIn, reverseCheck, reverseEntry } from '../functions/shared/disputes.js';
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
