// Auto shifts from the lab check-in (functions/shared/autoshift.js): the
// times by grade, who gets one and when, the same id every time (made
// once), the skips, ending at the planned end, and the stay-later limit.
// Run: node scripts/test-auto-shifts.mjs
import {
  AUTO_WINDOWS,
  STAY_LATER_MIN,
  answersOf,
  autoEnds,
  autoShiftDoc,
  autoShiftId,
  cleanTimes,
  endFor,
  endReminders,
  planAutoShifts,
  plannedEndOk,
  stayLaterChoices,
  windowOf,
  windowOn,
  yesText,
} from '../functions/shared/autoshift.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const MIN = 60000;
const day = '2026-12-14'; // a Monday, New York on standard time (UTC−5)
const ny = (hhmm) => Date.parse(`${day}T${hhmm}:00-05:00`);

// ---------- windows ----------
eq(windowOf('lunch', 7), 'ms', '7th grade: middle school lunch');
eq(windowOf('lunch', 8), 'ms', '8th grade: middle school lunch');
eq(windowOf('lunch', 9), 'hs', '9th grade: high school lunch');
eq(windowOf('lunch', 12), 'hs', '12th grade: high school lunch');
eq(windowOf('lunch', null), 'hs', 'no grade (a mentor): high school lunch');
eq(windowOf('lunch', 'x'), 'hs', 'nonsense grade: high school lunch');
eq(windowOf('after', 6), 'after', 'after school is the same for everyone');
eq(windowOf('dinner', 9), null, 'unknown time: none');

const ms = windowOn(day, 'lunch', 8);
eq([ms.start, ms.end, ms.latestEnd], [ny('11:50'), ny('12:35'), ny('12:55')], 'middle school lunch 11:50–12:35, latest 12:55');
const hs = windowOn(day, 'lunch', 10);
eq([hs.start, hs.end], [ny('12:50'), ny('13:35')], 'high school lunch 12:50–1:35');
const after = windowOn(day, 'after', 10);
eq([after.start, after.end, after.latestEnd], [ny('15:35'), ny('17:45'), ny('18:05')], 'after school 3:35–5:45, latest 6:05');
// Summer time: July is UTC−4.
eq(windowOn('2026-07-13', 'after', 9).start, Date.parse('2026-07-13T15:35:00-04:00'), 'New York time in summer too');

// ---------- times team management changed ----------
const custom = { ms: { start: '11:40', end: '12:30' }, hs: { start: '13:00', end: '12:00' }, after: { start: '3pm', end: '17:00' } };
eq(cleanTimes(custom), { ms: { start: '11:40', end: '12:30' }, hs: { start: '12:50', end: '13:35' }, after: { start: '15:35', end: '17:45' } }, 'bad times fall back to the defaults');
eq(cleanTimes(null).ms.start, AUTO_WINDOWS.ms.start, 'no saved times: defaults');
eq(windowOn(day, 'lunch', 7, custom).start, ny('11:40'), 'changed times are used');
eq(yesText('lunch', 7), 'Yes starts your shift at 11:50', 'what Yes means (middle school)');
eq(yesText('lunch', 11), 'Yes starts your shift at 12:50', 'what Yes means (high school)');
eq(yesText('after', 11), 'Yes starts your shift at 3:35', 'what Yes means (after school)');

// ---------- who gets one ----------
const grades = { 'Cooper Mlezcko': 8, 'Jackson Lucks': 10, 'Asher Mosseri': 11 };
const gradeOf = (n) => grades[n] ?? null;
const checkin = (answers, extra = {}) => ({ id: 'c1', date: day, slots: ['lunch', 'after'], answers, ...extra });
const yesBoth = { lunch: true, after: true };
const base = { day, gradeOf, checkins: [checkin({ 'Cooper Mlezcko': yesBoth, 'Jackson Lucks': yesBoth, 'Sophia Bermudez': { lunch: false, after: false } })] };

eq(planAutoShifts({ ...base, now: ny('11:49') }).length, 0, 'nothing before any start');
let p = planAutoShifts({ ...base, now: ny('11:50') });
eq(p.map((x) => [x.person, x.slot, x.window]), [['Cooper Mlezcko', 'lunch', 'ms']], 'at 11:50: only the middle schooler');
eq(p[0].start, ny('11:50'), 'starts at the time’s start');
eq(p[0].id, autoShiftId(day, 'lunch', 'Cooper Mlezcko'), 'the same id for the same person, day and time');
eq(p[0].id, 'auto-2026-12-14-lunch-cooper-mlezcko', 'id spelled out');
p = planAutoShifts({ ...base, now: ny('12:52') });
eq(p.map((x) => x.person), ['Jackson Lucks'], 'at 12:52: middle school lunch is over, high school lunch is on');
p = planAutoShifts({ ...base, now: ny('12:20') });
eq(p[0].start, ny('11:50'), 'made late (the sweep ran late), still starts at 11:50, not when it ran');
eq(planAutoShifts({ ...base, now: ny('12:35') }).length, 0, 'at the end (12:35): too late for middle school lunch, before high school');
eq(planAutoShifts({ ...base, now: ny('17:45') }).length, 0, 'never made after the time ended');
eq(planAutoShifts({ ...base, now: ny('16:00') }).map((x) => x.slot), ['after', 'after'], 'after school for both at 4:00');

// The same plan twice (a retry, two overlapping runs): ids already made are skipped.
const first = planAutoShifts({ ...base, now: ny('11:52') });
const again = planAutoShifts({ ...base, now: ny('11:57'), made: new Set(first.map((x) => x.id)) });
eq(again.length, 0, 'already made: never made again');
const shiftsNow = first.map((x) => ({ ...autoShiftDoc(x, ny('11:52')), id: x.id }));
eq(planAutoShifts({ ...base, now: ny('11:57'), shifts: shiftsNow }).length, 0, 'their auto shift is running: nothing new');
// A deleted (cancelled) one isn't in shifts any more, but the log still has it.
eq(planAutoShifts({ ...base, now: ny('12:00'), made: new Set([first[0].id]) }).length, 0, 'cancelled: not made again');

// ---------- skips ----------
const only = (answers, extra, now = ny('12:00')) => planAutoShifts({ day, gradeOf, now, checkins: [checkin(answers, extra)] });
eq(only({ 'Cooper Mlezcko': { lunch: false, after: true } }).length, 0, 'No for lunch: no lunch shift');
eq(only({ 'Cooper Mlezcko': { after: true } }).length, 0, 'no answer for lunch: none');
eq(only({ 'Cooper Mlezcko': { lunch: 'yes' } }).length, 0, 'only a real true counts');
eq(only({ 'Cooper Mlezcko': yesBoth }, { off: { lunch: 'Teacher meeting' } }).length, 0, 'lunch marked not available: none');
eq(only({ 'Cooper Mlezcko': yesBoth }, { off: { lunch: '' } }).length, 0, 'not available with no reason: none');
eq(only({ 'Cooper Mlezcko': yesBoth }, { slots: ['after'] }).length, 0, 'lunch not asked on this check-in: none');
eq(only({ 'Cooper Mlezcko': yesBoth }, { date: '2026-12-13' }).length, 0, 'yesterday’s check-in: none');
eq(planAutoShifts({ day, gradeOf, now: ny('12:00'), checkins: [] }).length, 0, 'no check-in that day: none');
// Clocked in by hand already.
const byHand = [{ id: 'h1', person: 'Cooper Mlezcko', start: ny('11:30'), end: null }];
eq(planAutoShifts({ ...base, now: ny('12:00'), shifts: byHand }).length, 0, 'clocked in by hand (running): none');
const earlier = [{ id: 'h2', person: 'Cooper Mlezcko', start: ny('11:45'), end: ny('11:55') }];
eq(planAutoShifts({ ...base, now: ny('12:00'), shifts: earlier }).length, 0, 'a shift overlapping the time: none');
const morning = [{ id: 'h3', person: 'Cooper Mlezcko', start: ny('07:00'), end: ny('08:00') }];
eq(planAutoShifts({ ...base, now: ny('12:00'), shifts: morning }).length, 1, 'a morning shift that ended: still gets the lunch one');
const someoneElse = [{ id: 'h4', person: 'Jackson Lucks', start: ny('11:00'), end: null }];
eq(planAutoShifts({ ...base, now: ny('12:00'), shifts: someoneElse }).length, 1, 'someone else on shift doesn’t matter');

// Renames: an answer under an old name is the person's.
const rename = (n) => (n === 'Coop M' ? 'Cooper Mlezcko' : n);
eq(answersOf({ answers: { 'Coop M': { lunch: true } } }, rename).get('Cooper Mlezcko'), { lunch: true }, 'old name maps to the current one');
eq(answersOf({ answers: { 'Coop M': { lunch: true }, 'Cooper Mlezcko': { lunch: false } } }, rename).get('Cooper Mlezcko'), { lunch: false }, 'the answer under the current name wins');
eq(planAutoShifts({ day, gradeOf, rename, now: ny('12:00'), checkins: [checkin({ 'Coop M': yesBoth, 'Cooper Mlezcko': { lunch: false } })] }).length, 0, '…and a No under the current name means no shift');
// Two check-ins the same day: still one shift.
eq(
  planAutoShifts({ day, gradeOf, now: ny('12:00'), checkins: [checkin({ 'Cooper Mlezcko': yesBoth }), { ...checkin({ 'Cooper Mlezcko': yesBoth }), id: 'c2' }] }).length,
  1,
  'two check-ins that day: one shift',
);

// ---------- the doc ----------
const doc = autoShiftDoc({ ...first[0], day }, ny('11:52'));
eq([doc.start, doc.end, doc.plannedEnd, doc.latestEnd, doc.auto, doc.window], [ny('11:50'), null, ny('12:35'), ny('12:55'), 'lunch', 'ms'], 'shift doc fields');
eq(doc.latestEnd - doc.plannedEnd, STAY_LATER_MIN * MIN, 'latest end is 20 minutes past the time’s end');

// ---------- ending ----------
const running = { id: 'a1', person: 'Cooper Mlezcko', start: ny('11:50'), end: null, auto: 'lunch', plannedEnd: ny('12:35'), latestEnd: ny('12:55') };
eq(autoEnds([running], ny('12:34')), [], 'not before the planned end');
eq(autoEnds([running], ny('12:35')), [{ id: 'a1', end: ny('12:35') }], 'at the planned end');
eq(autoEnds([running], ny('12:40')), [{ id: 'a1', end: ny('12:35') }], 'a late sweep still ends it at the planned end');
eq(autoEnds([{ ...running, plannedEnd: ny('12:45') }], ny('12:44')), [], 'pushed later: keeps running');
eq(autoEnds([{ ...running, plannedEnd: ny('12:45') }], ny('12:50')), [{ id: 'a1', end: ny('12:45') }], 'pushed later: ends at the new end');
eq(autoEnds([{ ...running, plannedEnd: ny('13:30') }], ny('13:31')), [{ id: 'a1', end: ny('12:55') }], 'a planned end past the latest is capped there');
eq(autoEnds([{ ...running, plannedEnd: ny('13:30') }], ny('13:00')), [{ id: 'a1', end: ny('12:55') }], '…and ends once the latest end has passed, not waiting for the planned end');
eq(autoEnds([{ ...running, end: ny('12:10') }], ny('12:40')), [], 'ended early by hand: left alone');
eq(autoEnds([{ ...running, auto: undefined }], ny('12:40')), [], 'not an auto shift: left alone');
eq(endFor(running, ny('12:20')), ny('12:20'), 'ending early ends then');
eq(endFor(running, ny('12:41')), ny('12:35'), 'ending after the planned end (before the sweep) ends at the planned end');
eq(endFor({ start: 1, end: null }, 99), 99, 'a normal shift ends when you end it');
eq(endReminders([running], ny('12:20')).length, 0, 'no reminder 15 minutes before');
eq(endReminders([running], ny('12:26')).length, 1, 'reminder within 10 minutes of the end');
eq(endReminders([{ ...running, endReminded: true }], ny('12:26')).length, 0, 'only one reminder');

// ---------- stay later ----------
eq(stayLaterChoices(running).map((c) => c.at), [ny('12:45'), ny('12:55')], 'stay later: +10 (12:45) and +20 (12:55)');
eq(stayLaterChoices({ ...running, plannedEnd: ny('12:45') }).map((c) => c.at), [ny('12:45'), ny('12:55')], 'the choices don’t stack when tapped twice');
eq(plannedEndOk(running, ny('12:55'), ny('12:30')), true, 'up to the latest end is fine');
eq(plannedEndOk(running, ny('12:55') + 1, ny('12:30')), false, 'past the latest end is not');
eq(plannedEndOk(running, ny('12:10'), ny('12:30')), false, 'not in the past');
eq(plannedEndOk(running, ny('12:30'), ny('12:30')), true, 'now is fine (ends at the next sweep)');
eq(plannedEndOk({ ...running, end: ny('12:20') }, ny('12:45'), ny('12:30')), false, 'not on a finished shift');
eq(plannedEndOk({ ...running, auto: undefined }, ny('12:45'), ny('12:30')), false, 'not on a normal shift');
eq(plannedEndOk(running, ny('12:45') + 0.5, ny('12:30')), false, 'whole ms only');

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
