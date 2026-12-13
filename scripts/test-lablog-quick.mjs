// 4.0's one-screen lab log (src/labLog.js): the form filled in from what the
// app knows (prefillLog), "Same as last time" (sameAsLast, samePreview), the
// catch-up list (owedDays), chips and the note (chipChoices, composeNote,
// splitNote), outcomes (nextOutcome, taskMoves), and the "nice work" words
// for an old day (payoffLines). The saved shape stays logFields'.
// Run: node scripts/test-lablog-quick.mjs
import {
  LAB_LOG_START,
  areasFrom,
  chipChoices,
  composeNote,
  dayOf,
  logFields,
  missingLogDay,
  nextOutcome,
  overlapped,
  owedDays,
  payoffLines,
  prefillLog,
  sameAsLast,
  samePreview,
  shiftName,
  splitNote,
  taskMoves,
} from '../src/labLog.js';
import { buildNotebook } from '../src/notebook.js';

let passes = 0;
let failures = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const H = 3600000;
const MIN = 60000;
const at = (day, h, m = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`).getTime();
const DAY = '2026-12-14';
const ME = 'Cooper Mlezcko';
const J = 'Jackson Lucks';
const S = 'Sophia Bermudez';
const tasks = [
  { id: 't-cad', title: 'Finish intake roller CAD', subteam: 'CAD', status: 'in_progress', assignees: [ME], updatedAt: at(DAY, 9) },
  { id: 't-shoot', title: 'Mount the new shooter', subteam: 'Assembly', status: 'todo', assignees: [J], updatedAt: at(DAY, 8) },
  { id: 't-bear', title: 'Replace left drivetrain bearings', subteam: 'Mechanical', status: 'in_progress', assignees: [ME], updatedAt: at(DAY, 7) },
  { id: 't-old', title: 'Old finished task', subteam: 'CAD', status: 'done', assignees: [ME], updatedAt: at(DAY, 6) },
  { id: 't-gone', title: 'Deleted task', subteam: 'CAD', status: 'todo', assignees: [ME], deletedAt: 5 },
];
const myShift = { id: 's1', person: ME, start: at(DAY, 11, 50), end: at(DAY, 12, 35), auto: 'lunch', note: 'Fixing the intake', subteam: 'Mechanical', taskIds: ['t-shoot'] };
const shifts = [
  myShift,
  { id: 's2', person: J, start: at(DAY, 12, 0), end: at(DAY, 13, 0) },
  { id: 's3', person: S, start: at(DAY, 15, 0), end: at(DAY, 16, 0) }, // not overlapping
  { id: 's4', person: 'Mia', start: at(DAY, 11, 0), end: null }, // still there
];

// ---------- prefill ----------
const now = at(DAY, 12, 40);
const f = prefillLog({ day: DAY, person: ME, shift: myShift, tasks, shifts, logs: [], touched: ['t-cad', 't-gone'], subteams: ['Programming'], now });
eq(f.picks.map((p) => p.id), ['t-cad', 't-shoot'], 'ticked: tasks touched today and the shift’s (deleted ones left out)');
eq(f.picks.map((p) => p.outcome), ['progress', 'progress'], 'each starts as Made progress');
eq(f.areas, ['cad', 'assembly'], 'areas come from the tasks');
eq(f.note, 'Fixing the intake', 'the line starts with the note typed when the shift started (Q3)');
eq(f.workedWith.sort(), [J, 'Mia'].sort(), 'teammates whose shifts overlapped (a running one too), not later ones');
eq(f.suggested, ['t-bear'], 'suggested, not ticked: my other open tasks (not done, not ticked)');
const f2 = prefillLog({ day: DAY, person: ME, shift: { ...myShift, taskIds: [] }, tasks, shifts, touched: [], subteams: ['Programming'], now });
eq(f2.areas, ['mechanical'], 'no tasks: the shift’s subteam (Q3), not the profile');
eq(areasFrom([], '', ['Programming', 'CAD']), ['coding', 'cad'], 'no tasks, no shift subteam: profile subteams');
eq(areasFrom([], '', []), ['general'], 'nothing at all: General');
eq(prefillLog({ day: DAY, person: ME, tasks, shifts, touched: ['t-old'], now }).picks[0].outcome, 'done', 'a task already done today starts as Finished');
// With no shift given: that day's shifts.
eq(prefillLog({ day: DAY, person: ME, tasks, shifts, now }).picks.map((p) => p.id), ['t-shoot'], 'no shift given: that day’s shifts’ tasks');
// A teammate's log that day suggests their tasks.
const jLog = { person: J, day: DAY, ...logFields({ areas: ['assembly'], picks: [{ id: 't-bear', title: 'x', area: 'mechanical', outcome: 'progress' }], note: '', chips: [], workedWith: [] }) };
eq(prefillLog({ day: DAY, person: ME, shift: { ...myShift, taskIds: [] }, tasks, shifts, logs: [jLog], now }).suggested[0], 't-bear', 'tasks a teammate who was there logged come first in suggestions');

// ---------- overlap ----------
eq(overlapped([myShift], ME, shifts, now).includes(S), false, 'a shift after mine is not overlapping');
eq(overlapped([], ME, shifts, now), [], 'no shifts: nobody');

// ---------- outcomes ----------
eq([nextOutcome('progress'), nextOutcome('done'), nextOutcome('stuck'), nextOutcome('started'), nextOutcome('')], ['done', 'stuck', 'started', 'progress', 'progress'], 'one tap cycles Made progress → Finished → Stuck → Just started');
eq(taskMoves([{ id: 't-cad', outcome: 'done' }, { id: 't-old', outcome: 'done' }, { id: 't-bear', outcome: 'progress' }, { id: null, outcome: 'done' }, { id: 't-gone', outcome: 'done' }], tasks), { done: ['t-cad'] }, 'Finished moves the task to Done (not already done, not deleted, not “something else”)');

// ---------- chips and the note ----------
const prev = { person: ME, day: '2026-12-11', ...logFields({ areas: ['cad'], picks: [{ id: 't-cad', title: 'Finish intake roller CAD', area: 'cad', outcome: 'progress' }, { id: 't-old', title: 'Old', area: 'cad', outcome: 'done' }, { id: 't-bear', title: 'B', area: 'mechanical', outcome: 'done' }], note: 'Modeled a part, fit check. Long day', chips: ['cad-part', 'asm-fit'], workedWith: [J, S] }) };
eq(prev.chips, ['cad-part', 'asm-fit'], 'the old log kept its chips (they are in its note)');
const choices = chipChoices(['mechanical'], prev, { 'mech-fixed': 9 });
eq(choices.slice(0, 3).map((c) => c.id), ['cad-part', 'asm-fit', 'mech-fixed'], 'chips used last time first, then the most-tapped');
eq(new Set(choices.map((c) => c.text)).size, choices.length, 'no chip twice');
eq(composeNote('Fixed the intake', ['cad-part', 'asm-fit']), 'Fixed the intake, modeled a part, fit check', 'the saved note: the line, then the chips');
eq(composeNote('', ['cad-part']), 'Modeled a part', 'chips alone');
eq(composeNote('Modeled a part today', ['cad-part']), 'Modeled a part today', 'a chip already in the line is not added twice');
eq(splitNote('Fixed the intake, modeled a part, fit check', ['cad-part', 'asm-fit']), { line: 'Fixed the intake', chips: ['cad-part', 'asm-fit'] }, 'and back: the line and the chips');
const saved = logFields({ areas: ['cad'], picks: [], note: composeNote('Fixed it', ['cad-part']), chips: ['cad-part'], workedWith: [] });
eq([saved.note, saved.chips], ['Fixed it, modeled a part', ['cad-part']], 'logFields keeps the chips of a composed note');

// ---------- same as last time ----------
const same = sameAsLast(prev, { day: DAY, person: ME, shift: myShift, tasks, shifts, now });
eq(same.picks.map((p) => [p.id, p.outcome]), [['t-cad', 'progress']], 'copies the still-open tasks as Made progress (not finished ones, not tasks done since)');
eq(same.chips, ['cad-part', 'asm-fit'], 'copies the chips');
eq(same.note, 'Modeled a part, fit check', 'the note is just the chips (not last time’s line)');
eq(same.workedWith, [J], 'teammates only if they were there this time (Jackson overlapped, Sophia didn’t)');
eq(same.areas, ['cad', 'assembly'], 'areas from the tasks and chips');
eq(sameAsLast(prev, { day: DAY, person: ME, tasks, shifts: [], now }).workedWith, [], 'can’t tell who was there: nobody');
eq(sameAsLast(null, {}), null, 'no last log: nothing');
const oldStyle = { person: ME, day: '2026-11-02', note: 'Helped out', taskIds: ['t-cad'], doneTaskIds: [] };
const sameOld = sameAsLast(oldStyle, { day: DAY, person: ME, tasks, shifts, now });
eq([sameOld.picks.map((p) => p.id), sameOld.areas, sameOld.chips], [['t-cad'], ['cad'], []], 'works from a log from before 3.0 too');
const fields = logFields({ ...same, picks: same.picks, photos: [], voice: null });
eq([fields.v, fields.taskIds, fields.chips, fields.areas.length > 0], [2, ['t-cad'], ['cad-part', 'asm-fit'], true], 'saves the usual shape (v2, taskIds, chips, areas)');
eq(samePreview(same), 'Finish intake roller CAD · Modeled a part, Fit check · with Jackson', 'the one line shown before the tap');
eq(samePreview({ areas: ['cad'], picks: [], chips: [], workedWith: [] }), 'CAD', 'nothing else: the areas');
eq(samePreview({ areas: [], picks: [1, 2, 3].map((i) => ({ title: `T${i}` })), chips: [], workedWith: [] }), 'T1, T2 +1', 'long lists are shortened');

// ---------- the notebook still reads it ----------
const nb = buildNotebook({ logs: [{ ...fields, day: DAY, person: ME, id: 'x' }], shifts, tasks, from: DAY, to: DAY });
const e = nb.weeks?.[0]?.days?.[0]?.entries?.find((x) => x.person === ME);
eq([e?.person, e?.areas, e?.tasks?.map((i) => i.id), e?.chips], [ME, ['cad', 'assembly'], ['t-cad'], ['cad-part', 'asm-fit']], 'the notebook export reads a one-tap log like any other');

// ---------- catch-up list ----------
const s = (day, h, hours, extra = {}) => ({ person: ME, start: at(day, h), end: at(day, h) + hours * H, ...extra });
const list = [s('2026-12-10', 12, 0.75), s('2026-12-11', 15, 1.75), s('2026-12-11', 12, 0.5), s('2026-12-12', 12, 0.1), s('2026-12-09', 12, 1)];
const logs = [{ person: ME, day: '2026-12-09' }];
const owed = owedDays(ME, list, logs, '2026-11-15');
eq(owed.map((o) => o.day), ['2026-12-10', '2026-12-11'], 'owed days, oldest first (logged and too-short ones left out)');
eq(owed[1].shifts.map((x) => new Date(x.start).getHours()), [12, 15], 'a day’s shifts in order');
eq(owed[1].ms, 2.25 * H, 'a day’s time adds up');
eq(missingLogDay(ME, list, logs, '2026-11-15'), '2026-12-10', 'missingLogDay is still the first owed day');
eq(owedDays(ME, list, logs, '2026-12-11').map((o) => o.day), ['2026-12-11'], 'days before the loaded window never ask');
eq(owedDays(ME, [s('2026-10-20', 12, 2)], [], '').length, 0, 'shifts before the lab log came out never ask');
eq(LAB_LOG_START < at('2026-10-29', 0), true, 'lab log start sanity');

// ---------- names ----------
eq([shiftName({ auto: 'lunch' }), shiftName({ auto: 'after' }), shiftName({})], ['Lunch shift', 'After-school shift', 'Shift'], 'shift names');

// ---------- "nice work" for an old day (Q4) ----------
const nowDec = at('2026-12-14', 9);
const nov = { person: ME, day: '2026-11-12', areas: ['cad'], tasks: [{ outcome: 'progress' }, { outcome: 'done' }] };
const novShift = { person: ME, start: at('2026-11-12', 15), end: at('2026-11-12', 17) };
const decShift = { person: ME, start: at('2026-12-10', 15), end: at('2026-12-10', 18) };
const decLog = { person: ME, day: '2026-12-10', areas: ['cad'] };
const lines = payoffLines(ME, nov, [nov, decLog], [novShift, decShift], [], nowDec);
const texts = lines.map((l) => `${l.num} ${l.text}`);
eq(texts[0], '2 h on CAD in November', 'hours count the log’s month (November, not December’s 3 h)');
eq(texts.some((t) => /moved forward today/.test(t)), false, 'an old day never says “today”');
eq(texts.some((t) => /moved forward on .*Nov.*12/.test(t)), true, 'it says the day instead');
const todayLines = payoffLines(ME, { ...decLog, day: dayOf(nowDec), tasks: [{ outcome: 'progress' }] }, [decLog], [decShift], [], nowDec).map((l) => l.text);
eq(todayLines.some((t) => t === 'task moved forward today'), true, 'today still says today');
eq(payoffLines(ME, decLog, [decLog], [decShift], [], nowDec)[0].text, 'on CAD this month', 'this month says this month');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
