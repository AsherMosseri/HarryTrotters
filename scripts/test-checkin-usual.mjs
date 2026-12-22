// 4.0's one-tap check-in and the lab log asked when an auto shift ends:
// your usual answer (functions/shared/checkin.js usualAnswer, usualFor,
// actAnswer), the check-in notification's words and buttons (checkinNote),
// and the auto shift notes (functions/shared/autoshift.js autoEndNote,
// endReminderNote).
// Run: node scripts/test-checkin-usual.mjs
import { USUAL_MIN, actAnswer, answerIn, checkinNote, sameAnswer, usualAnswer, usualFor, usualWords } from '../functions/shared/checkin.js';
import { autoEndNote, endReminderNote, spanWords } from '../functions/shared/autoshift.js';

let passes = 0;
let failures = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const MON = '2026-12-14'; // a Monday
const back = (weeks, day = MON) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7 * weeks);
  return d.toISOString().slice(0, 10);
};
const ci = (date, answers, extra = {}) => ({ id: `c-${date}`, date, slots: ['lunch', 'after'], answers, at: 1, ...extra });
const A = 'Leonard Brandt';
const yesLunch = { lunch: true, after: false, at: 1 };
const noBoth = { lunch: false, after: false, at: 1 };

// ---------- usual ----------
eq(usualAnswer(A, MON, []), null, 'no past check-ins: no usual (new person)');
eq(usualAnswer(A, MON, [ci(back(1), { [A]: yesLunch })]), null, `one answer is not enough (needs ${USUAL_MIN})`);
eq(usualAnswer(A, MON, [ci(back(1), { [A]: yesLunch }), ci(back(2), { [A]: yesLunch })]), { lunch: true, after: false }, 'two Mondays the same: that is the usual');
eq(
  usualAnswer(A, MON, [ci(back(1), { [A]: yesLunch }), ci(back(2), { [A]: noBoth })]),
  { after: false },
  'lunch split 1–1: no usual for lunch; after school No twice is',
);
eq(
  usualAnswer(A, MON, [ci(back(1), { [A]: yesLunch }), ci(back(2), { [A]: noBoth }), ci(back(3), { [A]: yesLunch })]),
  { lunch: true, after: false },
  'majority of three',
);
// Other weekdays don't count.
eq(usualAnswer(A, MON, [ci('2026-12-08', { [A]: yesLunch }), ci('2026-12-09', { [A]: yesLunch })]), null, 'Tuesday and Wednesday answers do not make a Monday usual');
// Older than the window doesn't count.
eq(usualAnswer(A, MON, [ci(back(6), { [A]: yesLunch }), ci(back(7), { [A]: yesLunch })]), null, 'answers older than 5 weeks do not count');
eq(usualAnswer(A, MON, [ci(back(5), { [A]: yesLunch }), ci(back(4), { [A]: yesLunch })]).lunch, true, 'answers 4 and 5 weeks back count');
// Today and later don't count.
eq(usualAnswer(A, MON, [ci(MON, { [A]: yesLunch }), ci(back(-1), { [A]: yesLunch })]), null, 'today and future check-ins do not count');
// Someone else's answers don't count.
eq(usualAnswer(A, MON, [ci(back(1), { 'Owen Parker': yesLunch }), ci(back(2), { 'Owen Parker': yesLunch })]), null, 'only your own answers');
// Renames and look-alike spellings.
const rename = (n) => (n === 'Leonard M' ? A : n);
eq(usualAnswer(A, MON, [ci(back(1), { 'Leonard M': yesLunch }), ci(back(2), { 'leonard  brandt': yesLunch })], { rename }).lunch, true, 'answers under an old name and another spelling count');
eq(answerIn(ci(back(1), { 'leonard brandt': noBoth, [A]: yesLunch }), A).lunch, true, 'the exact name wins over a look-alike');
// A time that was off that day doesn't count; an unanswered time doesn't count.
eq(
  usualAnswer(A, MON, [ci(back(1), { [A]: yesLunch }, { off: { lunch: '' } }), ci(back(2), { [A]: yesLunch }), ci(back(3), { [A]: { after: false } })]),
  { after: false },
  'lunch off one week and unanswered another: only 1 lunch answer, no usual',
);
// Two check-ins on one day: the latest answer counts once.
eq(
  usualAnswer(A, MON, [ci(back(1), { [A]: yesLunch }, { id: 'early', at: 1 }), ci(back(1), { [A]: noBoth }, { id: 'late', at: 2 }), ci(back(2), { [A]: yesLunch })]),
  { after: false },
  'two check-ins on one Monday count once (the later one): lunch is 1–1, no usual',
);
eq(usualAnswer('', MON, [ci(back(1), { [A]: yesLunch })]), null, 'no name: none');
eq(usualAnswer(A, 'nonsense', []), null, 'bad day: none');

// ---------- usual for today's check-in ----------
const today = ci(MON, {});
const usual = { lunch: true, after: false };
eq(usualFor(today, usual), { lunch: true, after: false }, 'usual covers both times');
eq(usualFor(today, { lunch: true }), null, 'usual missing a time that is asked: none');
eq(usualFor({ ...today, off: { after: 'Lab closed' } }, { lunch: true }), { lunch: true }, 'a time that is off is not needed');
eq(usualFor({ ...today, slots: ['lunch', 'after'], off: { lunch: '', after: '' } }, usual), null, 'every time off: nothing to answer');
eq(usualWords({ lunch: true, after: false }), 'lunch', 'words: lunch');
eq(usualWords({ lunch: true, after: true }), 'lunch and after school', 'words: both');
eq(usualWords({ lunch: false, after: false }), '', 'words: all No');

// ---------- one tap ----------
eq(actAnswer(today, usual, 'yes'), { lunch: true, after: false }, 'Yes = the usual');
eq(actAnswer(today, { lunch: false, after: false }, 'yes'), null, 'Yes needs a usual with a Yes in it');
eq(actAnswer(today, null, 'yes'), null, 'Yes without a usual: no');
eq(actAnswer(today, null, 'no'), { lunch: false, after: false }, 'No lab today works for anyone');
eq(actAnswer(today, usual, 'maybe'), null, 'unknown button: no');
eq(actAnswer({ ...today, off: { after: '' } }, usual, 'no', { after: true, at: 5 }), { after: true, lunch: false }, 'an answer for a time that is off is kept; at is dropped');
eq(sameAnswer(today, { lunch: true, after: false, at: 3 }, actAnswer(today, usual, 'yes')), true, 'the same answer twice is the same (a double tap changes nothing)');
eq(sameAnswer(today, { lunch: true }, { lunch: true, after: false }), false, 'a missing time is not the same');

// ---------- the notification ----------
eq(checkinNote({ id: 'c1', by: 'Asher Mosseri', question: 'Who’s going to the lab today?', four: false, usual }), { title: 'Lab check-in from Asher', body: 'Who’s going to the lab today?', open: 'view:shifts', actions: [] }, 'without 4.0: as before, even with a usual');
eq(checkinNote({ id: 'c1', by: 'Asher Mosseri', question: '', four: true, usual: null }), { title: 'Going to the lab today?', body: 'From Asher. Tap to answer.', open: 'checkin:c1', actions: [] }, '4.0, no usual: asks what Today asks, opens Today');
const n4 = checkinNote({ id: 'c1', by: 'Asher Mosseri', four: true, usual: { lunch: true, after: false } });
eq([n4.title, n4.body, n4.open], ['Going to the lab today?', 'You usually go at lunch. Tap to answer.', 'checkin:c1'], '4.0 with a usual: the card’s question, and your usual under it');
eq(n4.actions, [{ id: 'yes', title: 'Yes, lunch' }, { id: 'no', title: 'No' }], 'buttons: Yes, lunch and No (as on the card)');
eq(checkinNote({ id: 'c1', four: true, usual: { lunch: true, after: true } }).body, 'You usually go at lunch and after school. Tap to answer.', 'both times');
eq(checkinNote({ id: 'c1', four: true, usual: { lunch: false, after: true } }).body, 'You usually go after school. Tap to answer.', 'after school only');
const nNo = checkinNote({ id: 'c1', four: true, usual: { lunch: false, after: false } });
eq([nNo.title, nNo.body, nNo.actions.map((a) => a.id)], ['Going to the lab today?', 'You usually don’t go. Tap to answer.', ['no']], 'usual is No: says so, only the No button');

// ---------- auto shift notes ----------
const MIN = 60000;
const s = { id: 'auto-x', auto: 'lunch', start: 1_000_000_000_000, plannedEnd: 1_000_000_000_000 + 45 * MIN, latestEnd: 1_000_000_000_000 + 65 * MIN };
eq(spanWords(45 * MIN), '45 min', 'span: 45 min');
eq(spanWords(105 * MIN), '1 h 45 min', 'span: 1 h 45 min');
eq(spanWords(120 * MIN), '2 h', 'span: 2 h');
eq(autoEndNote(s, s.plannedEnd, { four: true }), { title: 'Lunch shift done · 45 min', body: 'Tap to log it. It’s filled in from your shift.', open: 'lablog:auto-x', tag: 'autoend-auto-x' }, 'auto shift ends: Lunch shift done · 45 min, opens its log');
eq(autoEndNote({ ...s, auto: 'after' }, s.start + 130 * MIN, { four: true }).title, 'After-school shift done · 2 h 10 min', 'after school, real length');
eq(autoEndNote(s, s.plannedEnd, { four: false }), null, 'without 4.0: no note');
eq(autoEndNote(s, s.plannedEnd, { four: true, labLog: 'off' }), null, 'lab log off: no note');
eq(autoEndNote(s, s.plannedEnd, { four: true, labLog: 'optional' })?.open, 'lablog:auto-x', 'lab log optional: still asked');
eq(autoEndNote(s, s.plannedEnd, { four: true, logged: true }), null, 'already logged: no note');
eq(autoEndNote(s, s.start + 10 * MIN, { four: true }), null, 'under 15 minutes: nothing to log');
eq(endReminderNote(s, { four: false }), { body: 'Staying later? Tap to add up to 20 minutes.', actions: [] }, 'ends-at reminder without 4.0: as before');
eq(endReminderNote(s, { four: true }), { body: 'Staying later? Tap to add up to 20 minutes. Or log it now.', actions: [{ id: 'log', title: 'Log it now', open: 'lablog:auto-x' }] }, 'with 4.0: offers the log too');
eq(endReminderNote(s, { four: true, labLog: 'off' }).body, 'Staying later? Tap to add up to 20 minutes.', 'lab log off: no log offer');
eq(endReminderNote({ ...s, plannedEnd: s.latestEnd }, { four: true }).body, 'It ends by itself. Or log it now.', 'already staying the most: it ends by itself');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
