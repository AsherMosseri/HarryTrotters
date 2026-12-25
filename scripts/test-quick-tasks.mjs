// 4.0's easier Tasks (functions/shared/tasks.js): the quick-add line, the due
// chips, Mine and Team, the circle's Undo, the milestone suggested from the
// next competition, Trotbot's "Done today" and milestone lines, Usage counts
// and the weekly plan.
// Run: node scripts/test-quick-tasks.mjs
import { checks } from './assert.mjs';
import * as T from '../functions/shared/tasks.js';
import { teamMidnight } from '../functions/shared/coins.js';

const { eq, ok, done } = checks();

const PEOPLE = ['Asher Mosseri', 'Daniel Reyes', 'Owen Parker', 'Leonard Brandt', 'Nicholas Fischer', 'Lucas Hart', 'Emma Novak', 'Grace Molina', 'Arjun Mehta', 'Priya Mehta', 'Sam Lee', 'Sam Ortiz'];
const SUB = { 'Leonard Brandt': 'Mechanical', 'Asher Mosseri': 'Team Management', 'Owen Parker': 'Programming' };
// Sunday Dec 13, 2026 (team time), and a Wednesday and a Friday.
const SUN = '2026-12-13';
const WED = '2026-12-16';
const FRI = '2026-12-18';
const opts = (today = SUN, extra = {}) => ({
  me: 'Asher Mosseri',
  people: PEOPLE,
  renames: { 'Lucas Harte': 'Lucas Hart', 'Leo Brandt': 'Leonard Brandt' },
  displays: new Map([['Grace Molina', 'Captain Gears'], ['Nicholas Fischer', 'Nick']]),
  today,
  subteamOf: (n) => SUB[n] || '',
  ...extra,
});
const q = (text, today, extra) => T.parseQuickAdd(text, opts(today, extra));
const pick = (r) => ({ title: r.title, assignees: r.assignees, dueDate: r.dueDate, ready: r.ready });

// ---------- day helpers ----------
eq(T.addDays('2026-12-31', 1), '2027-01-01', 'addDays crosses the year');
eq(T.addDays('2026-03-07', 1), '2026-03-08', 'addDays over the clock change');
eq(T.mondayOf(SUN), '2026-12-07', 'a Sunday belongs to the week that started Monday before');
eq(T.mondayOf('2026-12-14'), '2026-12-14', 'a Monday is its own week');
eq(T.daysFrom(SUN, FRI), 5, 'daysFrom counts calendar days');

// ---------- due chips ----------
eq(T.dueChoices(SUN).map((c) => [c.label, c.day]), [['Today', SUN], ['Tomorrow', '2026-12-14'], ['Fri', FRI], ['Next week', '2026-12-14']], 'Sunday: Fri is this coming Friday, next week starts tomorrow');
eq(T.dueChoices(WED).map((c) => c.day), [WED, '2026-12-17', FRI, '2026-12-21'], 'Wednesday chips');
eq(T.dueChoices(FRI).find((c) => c.id === 'fri').day, '2026-12-25', 'on a Friday the Fri chip is next week’s (Today is already today)');
eq(T.dueChoices('2026-12-19').find((c) => c.id === 'fri').day, '2026-12-25', 'Saturday: the coming Friday');

// ---------- quick add: the example ----------
eq(pick(q('Fix intake jam @Leonard fri', SUN)), { title: 'Fix intake jam', assignees: ['Leonard Brandt'], dueDate: FRI, ready: true }, 'the example: title, Leonard, Fri Dec 18');
eq(q('Fix intake jam @Leonard fri', SUN).subteam, 'Mechanical', 'the subteam comes from the person');
eq(q('Fix intake jam @Leonard fri', SUN).dateWords, 'fri', 'it says which words were the date');
eq(pick(q('Fix intake jam', SUN)), { title: 'Fix intake jam', assignees: ['Asher Mosseri'], dueDate: '', ready: true }, 'no @: yours, no date: none');
eq(q('Fix intake jam', SUN).subteam, 'Team Management', 'yours: your subteam');
eq(q('Fix intake jam', SUN, { subteamOf: () => '' }).subteam, '', 'no subteam known: none');
eq(pick(q('', SUN)), { title: '', assignees: ['Asher Mosseri'], dueDate: '', ready: false }, 'empty: nothing to add');
eq(pick(q('   ', SUN)).ready, false, 'spaces only: nothing to add');
eq(pick(q('@Leonard', SUN)), { title: '', assignees: ['Leonard Brandt'], dueDate: '', ready: false }, 'only a name: no title yet');

// ---------- quick add: people ----------
eq(q('Wire the hub @leonard', SUN).assignees, ['Leonard Brandt'], 'first names in any case');
eq(q('Wire the hub @Leonard Brandt tomorrow', SUN).assignees, ['Leonard Brandt'], 'a full name with a space');
eq(q('Wire the hub @Leonard Brandt tomorrow', SUN).dueDate, '2026-12-14', '…and the date after it still counts');
eq(q('Wire the hub @Leo', SUN).assignees, ['Leonard Brandt'], 'the start of a first name, when only one fits');
eq(q('Wire the hub @Brandt', SUN).assignees, ['Leonard Brandt'], 'a last name, when only one fits');
const mehta = q('Portfolio page @Mehta', SUN);
eq(mehta.mentions, [{ text: '@Mehta', choices: ['Arjun Mehta', 'Priya Mehta'] }], 'a shared last name: both, to pick from');
eq([mehta.ready, mehta.assignees], [false, []], 'it waits for a pick (never guesses)');
const sam = q('Scout sheet @Sam fri', SUN);
eq(sam.mentions[0].choices, ['Sam Lee', 'Sam Ortiz'], 'a shared first name: both');
eq(sam.dueDate, FRI, '…the date still reads');
eq(q('Scout sheet @Sam Ortiz', SUN).assignees, ['Sam Ortiz'], 'the full name settles it');
eq(q('Scout sheet @L', SUN).mentions[0].choices, ['Leonard Brandt', 'Lucas Hart'], 'one letter: everyone it could be');
eq(q('Fix it @Bob', SUN).mentions, [{ text: '@Bob' }], 'nobody by that name: says so');
eq(q('Fix it @Bob', SUN).ready, false, '…and waits');
eq(q('Fix it @Bob', SUN).title, 'Fix it', 'the unknown name is out of the title');
eq(q('Calibrate arm @Lucas Harte', SUN).assignees, ['Lucas Hart'], 'an old name (renamed) finds the person now');
eq(q('Calibrate arm @Leo Brandt', SUN).assignees, ['Leonard Brandt'], 'a renamed full name');
eq(q('Calibrate arm @Captain Gears', SUN).assignees, ['Grace Molina'], 'a display name with a space');
eq(q('Calibrate arm @Nick', SUN).assignees, ['Nicholas Fischer'], 'a display name of one word');
eq(q('Calibrate arm @Nicholas', SUN).assignees, ['Nicholas Fischer'], 'the real first name still works with a display name set');
eq(q('Calibrate arm @me fri', SUN).assignees, ['Asher Mosseri'], '@me is you');
eq(q('Pair up @Leonard @Owen', SUN).assignees, ['Leonard Brandt', 'Owen Parker'], 'two people');
eq(q('Pair up @Leonard @Owen', SUN).subteam, 'Mechanical', 'the first person’s subteam');
eq(q('Pair up @Leonard @leonard', SUN).assignees, ['Leonard Brandt'], 'the same person twice: once');
eq(q('@Leonard fix the intake', SUN).title, 'fix the intake', 'the name first works too');
eq(q('Fix intake @Leonard, fri', SUN).assignees, ['Leonard Brandt'], 'a comma after the name');
eq(q('Email sponsor@example.com', SUN).assignees, ['Asher Mosseri'], 'an @ inside a word is not a mention');
eq(q('Email sponsor@example.com', SUN).title, 'Email sponsor@example.com', '…and stays in the title');

// ---------- quick add: dates ----------
const due = (text, today = SUN) => q(text, today).dueDate;
const title = (text, today = SUN) => q(text, today).title;
eq(due('Charge batteries today'), SUN, 'today');
eq(due('Charge batteries tonight'), SUN, 'tonight');
eq(due('Charge batteries tomorrow'), '2026-12-14', 'tomorrow');
eq(due('Charge batteries tmrw'), '2026-12-14', 'tmrw');
eq(due('Charge batteries fri', WED), FRI, 'fri from Wednesday: this Friday');
eq(due('Charge batteries friday', FRI), FRI, 'friday on a Friday: today');
eq(due('Charge batteries mon', WED), '2026-12-21', 'mon from Wednesday: next Monday (a day that has passed rolls forward)');
eq(due('Charge batteries Tues', SUN), '2026-12-15', 'Tues');
eq(due('Charge batteries thurs', SUN), '2026-12-17', 'thurs');
eq(due('Charge batteries next fri', WED), '2026-12-25', 'next fri: next week’s Friday');
eq(due('Charge batteries this fri', WED), FRI, 'this fri');
eq(title('Charge batteries this fri', WED), 'Charge batteries', '“this” goes with the date');
eq(due('Charge batteries next week', WED), '2026-12-21', 'next week: next Monday');
eq(due('Charge batteries in 3 days', WED), '2026-12-19', 'in 3 days');
eq(due('Charge batteries in 2 weeks', WED), '2026-12-30', 'in 2 weeks');
eq(due('Charge batteries 12/18'), FRI, '12/18');
eq(due('Charge batteries 12/18/2026'), FRI, '12/18/2026');
eq(due('Charge batteries 12/18/26'), FRI, '12/18/26');
eq(due('Charge batteries 12/1'), '2027-12-01', '12/1 has passed: next year’s');
eq(due('Charge batteries 1/5'), '2027-01-05', 'January: next year');
eq(due('Charge batteries 12/13'), SUN, 'today’s date: today');
eq(due('Charge batteries Dec 18'), FRI, 'Dec 18');
eq(due('Charge batteries December 18th'), FRI, 'December 18th');
eq(due('Charge batteries dec. 18'), FRI, 'dec. 18');
eq(due('Charge batteries Dec 18, 2026'), FRI, 'Dec 18, 2026');
eq(due('Charge batteries 18 Dec'), FRI, '18 Dec');
eq(due('Charge batteries Nov 2'), '2027-11-02', 'Nov 2 has passed: next year');
eq(due('Charge batteries Sept 9'), '2027-09-09', 'Sept');
eq(due('Charge batteries Feb 30'), '', 'a day that doesn’t exist: no date');
eq(title('Charge batteries Feb 30'), 'Charge batteries Feb 30', '…and the words stay in the title');
eq(due('Charge batteries 2/30'), '', '2/30: no date');
eq(due('Charge batteries 13/5'), '', 'month 13: no date');
eq(due('Charge batteries by fri', WED), FRI, 'by fri');
eq(title('Charge batteries by fri', WED), 'Charge batteries', '“by” goes with the date');
eq(title('Order snacks for sat', WED), 'Order snacks', '“for” goes too');
eq(title('Ship it due tomorrow', WED), 'Ship it', '“due” goes too');
eq(title('Charge batteries, fri', WED), 'Charge batteries', 'a comma before the date goes');
// Date words inside a title stay there.
eq(due('Make the Friday checklist'), '', 'Friday inside a title: no date');
eq(title('Make the Friday checklist'), 'Make the Friday checklist', '…title kept whole');
eq(due('Test the 12/18 build'), '', '12/18 inside a title: no date');
eq(due('Write the Dec 18 recap'), '', 'Dec 18 inside a title: no date');
eq(due('Prep for Friday’s meeting'), '', 'Friday’s: not a date');
eq(due('Plan today’s practice'), '', 'today’s: not a date');
eq(due('Sand the mar'), '', 'a month word with no day: no date');
eq(due('Buy sun gears'), '', 'a weekday word mid-title: no date');
eq(due('Tomorrow'), '', 'only a date word: it’s the title');
eq(title('Tomorrow'), 'Tomorrow', '…kept as the title');
eq(due('fri'), '', 'fri alone: the title');
eq(pick(q('Fix intake fri @Leonard', WED)), { title: 'Fix intake', assignees: ['Leonard Brandt'], dueDate: FRI, ready: true }, 'the date before the name');
eq(pick(q('Wire hub @Leonard Brandt 12/18', SUN)), { title: 'Wire hub', assignees: ['Leonard Brandt'], dueDate: FRI, ready: true }, 'full name then a slash date');
eq(q('Fix it @Priya Mehta next week', WED).assignees, ['Priya Mehta'], 'full name, then two date words');
eq(q('Fix it @Priya Mehta next week', WED).dueDate, '2026-12-21', '…both date words read');
eq(title('a'.repeat(300)).length, T.TITLE_MAX, 'long titles are cut to the limit');
eq(title('Fix\u0000 the\u0007 arm'), 'Fix the arm', 'control characters out');

// ---------- Mine ----------
const t = (id, extra) => ({ id, title: id, status: 'todo', assignees: ['Asher Mosseri'], dueDate: '', priority: 'medium', ...extra });
const weekStart = teamMidnight('2026-12-07');
const tasks = [
  t('late', { dueDate: '2026-12-12' }),
  t('later-late', { dueDate: '2026-12-01', status: 'in_progress' }),
  t('today', { dueDate: SUN }),
  t('sat', { dueDate: '2026-12-19' }),
  t('sun-next', { dueDate: '2026-12-20' }),
  t('nodate', {}),
  t('nodate-urgent', { priority: 'urgent' }),
  t('far', { dueDate: '2027-01-10' }),
  t('leonard', { assignees: ['Leonard Brandt'], dueDate: SUN }),
  t('trashed', { deletedAt: 5 }),
  t('done-week', { status: 'done', completedAt: weekStart + 3600000 }),
  t('done-week2', { status: 'done', completedAt: { toMillis: () => weekStart + 7200000 } }),
  t('done-old', { status: 'done', completedAt: weekStart - 1 }),
];
const g = T.mineGroups(tasks, 'Asher Mosseri', SUN, weekStart);
// SUN is a Sunday: a task due Saturday hasn't turned overdue yet (nothing
// does over a weekend, shared/school.js isOverdue); it stays in This week.
eq(g.overdue.map((x) => x.id), ['later-late'], 'Overdue: oldest due first (only what was overdue by Friday)');
eq(g.week.map((x) => x.id), ['late', 'today', 'sat'], 'This week: today to 6 days out, soonest first, and Saturday’s over the weekend');
eq(T.mineGroups(tasks, 'Asher Mosseri', '2026-12-14', weekStart).overdue.map((x) => x.id), ['later-late', 'late', 'today'], 'Monday: everything due by Sunday is overdue');
eq(g.later.map((x) => x.id), ['sun-next', 'far', 'nodate-urgent', 'nodate'], 'Later: further out, then no due day (urgent first)');
eq(g.doneWeek.map((x) => x.id), ['done-week2', 'done-week'], 'Done this week: newest first, Firestore times too, last week’s out');
eq(T.mineGroups(tasks, 'Asher Mosseri', SUN).doneWeek, [], 'no week start: no done list');
eq(T.dueGroup('', SUN), 'later', 'no due: later');
eq(T.dueGroup('2026-12-19', SUN), 'week', '6 days: this week');
eq(T.dueGroup('2026-12-20', SUN), 'later', '7 days: later');
eq(T.mineGroups(null, 'x', SUN, 1), { overdue: [], week: [], later: [], doneWeek: [] }, 'no tasks: empty groups');

// ---------- Team ----------
const team = [
  t('a1', { assignees: ['Leonard Brandt'], dueDate: '2026-12-01' }),
  t('a2', { assignees: ['Leonard Brandt'] }),
  t('b1', { assignees: ['Owen Parker', 'Leonard Brandt'], dueDate: '2026-12-20' }),
  t('c1', { assignees: ['Owen Parker'] }),
  t('c2', { assignees: ['Owen Parker'] }),
  t('d1', { assignees: ['Lucas Harte'], dueDate: '2026-12-02' }),
  t('d2', { assignees: ['Lucas Hart'], dueDate: '2026-12-03' }),
  t('n1', { assignees: [] }),
  t('done', { assignees: ['Priya Mehta'], status: 'done' }),
];
const rename = (n) => ({ 'Lucas Harte': 'Lucas Hart' })[n] || n;
const tg = T.teamGroups(team, SUN, rename);
eq(tg.map((x) => [x.name, x.tasks.length, x.overdue]), [['Lucas Hart', 2, 2], ['Leonard Brandt', 3, 1], ['Owen Parker', 3, 0], ['', 1, 0]], 'by person: most overdue first, renamed people under one name, nobody last, done left out');
eq(tg[1].tasks.map((x) => x.id), ['a1', 'b1', 'a2'], 'each person’s tasks soonest first');

// ---------- the circle ----------
eq(T.DONE_PATCH, { status: 'done' }, 'the circle saves status Done');
eq(T.undoDone({ status: 'in_progress' }), { status: 'in_progress' }, 'Undo puts the status back');
eq(T.undoDone({ status: 'blocked', blockedReason: 'Waiting on bolts' }), { status: 'blocked', blockedReason: 'Waiting on bolts' }, 'Undo on a blocked task puts its reason back too');
eq(T.undoDone({ status: 'done' }), { status: 'todo' }, 'a task already done: Undo goes to To Do');
eq(T.undoDone(null), { status: 'todo' }, 'nothing known: To Do');

// ---------- milestones from competitions ----------
const comps = [
  { id: 'scrim', name: 'Fall Scrimmage', kind: 'scrimmage', start: '2026-11-20' },
  { id: 'lm2', name: 'League Meet 2', kind: 'league', start: '2026-12-25' },
  { id: 'q1', name: 'NYC Qualifier', kind: 'qualifier', start: '2027-01-22', end: '2027-01-23' },
  { id: 'far', name: 'State', kind: 'championship', start: '2027-04-01' },
];
const s1 = T.suggestMilestone({ competitions: comps, milestones: [], today: SUN });
eq([s1.comp.id, s1.title, s1.start, s1.end], ['lm2', 'Before League Meet 2', SUN, '2026-12-24'], 'the next competition: Before League Meet 2, today to the day before');
eq(s1.steps, T.MILESTONE_STEPS.base, 'a league meet: the usual steps');
eq(T.suggestMilestone({ competitions: comps, milestones: [{ title: 'x', compId: 'lm2' }], today: SUN }).comp.id, 'q1', 'League Meet 2 has one (made from it): the qualifier next');
eq(T.suggestMilestone({ competitions: comps, milestones: [{ title: 'Robot ready', end: '2026-12-24' }], today: SUN }).comp.id, 'q1', 'a milestone ending the day before counts as its one');
eq(T.suggestMilestone({ competitions: comps, milestones: [{ title: 'Ready for league meet 2!', end: '2026-12-10' }], today: SUN }).comp.id, 'q1', 'a milestone with its name counts too');
eq(T.suggestMilestone({ competitions: comps, milestones: [], today: SUN, skip: ['lm2'] }).steps.includes('Practice the judge interview'), true, 'set aside on this device: the next one; a qualifier adds judging steps');
eq(T.suggestMilestone({ competitions: comps, milestones: [], today: '2026-12-24' }).comp.id, 'q1', 'one day away: too late to suggest');
eq(T.suggestMilestone({ competitions: comps, milestones: [], today: '2026-12-23' }).comp.id, 'lm2', 'two days away: still suggested');
eq(T.suggestMilestone({ competitions: [comps[3]], milestones: [], today: SUN }), null, 'more than 60 days out: not yet');
eq(T.suggestMilestone({ competitions: [], milestones: [], today: SUN }), null, 'no competitions: nothing');
eq(T.suggestMilestone({ competitions: [{ id: 'x', name: 'Bad', start: 'soon' }], today: SUN }), null, 'a competition with no real date: skipped');

// ---------- names ----------
eq(T.shortNames(['Leonard Brandt', 'Arjun Mehta'], PEOPLE), ['Leonard', 'Arjun'], 'first names');
eq(T.shortNames(['Sam Lee'], PEOPLE), ['Sam L.'], 'two Sams on the team: a last initial');
eq(T.andList(['A', 'B', 'C']), 'A, B and C', 'andList');

// ---------- Done today ----------
const day = SUN;
const atDay = (h) => teamMidnight(day) + h * 3600000;
const fin = [
  t('Mount the new shooter', { status: 'done', assignees: ['Leonard Brandt'], completedAt: atDay(15) }),
  t('Fix drift', { status: 'done', assignees: ['Owen Parker', 'Emma Novak'], completedAt: atDay(16) }),
  t('Sweep', { status: 'done', assignees: [], updatedBy: 'Sam Lee', completedAt: atDay(17) }),
  t('Yesterday', { status: 'done', assignees: ['Priya Mehta'], completedAt: atDay(-2) }),
  t('Undone', { status: 'in_progress', assignees: ['Priya Mehta'], completedAt: null }),
  t('Trashed', { status: 'done', assignees: ['Priya Mehta'], completedAt: atDay(10), deletedAt: 1 }),
];
eq(T.doneTodayText(fin, day, { everyone: PEOPLE }), '✅ Done today: Mount the new shooter (Leonard), Fix drift (Owen and Emma) and Sweep (Sam L.). Nice work!', 'Done today: in order, names the team’s way, no coins');
eq(T.doneTodayText(fin, '2026-12-14', { everyone: PEOPLE }), '', 'nothing finished: no post');
const many = Array.from({ length: 11 }, (_, i) => t(`Task ${i + 1}`, { status: 'done', assignees: ['Leonard Brandt'], completedAt: atDay(8 + i / 10) }));
ok(T.doneTodayText(many, day, { everyone: PEOPLE }).includes('and 3 more.'), 'more than 8: “and 3 more”');
ok(T.doneTodayText([t('x'.repeat(200), { status: 'done', completedAt: atDay(9) })], day).length < 120, 'long titles are cut');
eq(T.doneTodayText([t('Rename test', { status: 'done', assignees: ['Lucas Harte'], completedAt: atDay(9) })], day, { everyone: PEOPLE, rename }), '✅ Done today: Rename test (Lucas). Nice work!', 'a renamed person by their name now');

// ---------- milestone shout-out ----------
const ms = { id: 'm1', title: 'CAD revised intake', owners: ['Arjun Mehta', 'Lucas Hart'] };
eq(T.milestoneShout(ms, { everyone: PEOPLE, tasks: [t('a', { milestoneId: 'm1', status: 'done' }), t('b', { milestoneId: 'm1' }), t('c', { milestoneId: 'm2' })] }), '🎉 Milestone done: CAD revised intake. 1 of 2 tasks done. Nice work, Arjun and Lucas!', 'milestone shout-out with owners');
eq(T.milestoneShout({ title: 'Pack' }, {}), '🎉 Milestone done: Pack. Nice work, team!', 'no owners: the team');

// ---------- usage ----------
const ev = T.taskUsageEvents(
  [
    { createdBy: 'Asher Mosseri', createdAt: 100, status: 'done', assignees: ['Leonard Brandt', 'Priya Mehta'], completedAt: 200 },
    { createdBy: 'Lucas Harte', createdAt: { toMillis: () => 300 }, status: 'todo', completedAt: null },
    { createdBy: 'Asher Mosseri', createdAt: 400, status: 'done', assignees: [], updatedBy: 'Owen Parker', completedAt: 500 },
    { createdBy: 'Asher Mosseri', createdAt: 600, deletedAt: 1 },
    { createdAt: 700 },
  ],
  [{ createdBy: 'Asher Mosseri', createdAt: 800 }, { title: 'seeded, no maker' }],
  rename,
);
eq(ev, [
  { name: 'Asher Mosseri', feature: 'tasksMade', at: 100 },
  { name: 'Leonard Brandt', feature: 'tasksDone', at: 200 },
  { name: 'Lucas Hart', feature: 'tasksMade', at: 300 },
  { name: 'Asher Mosseri', feature: 'tasksMade', at: 400 },
  { name: 'Owen Parker', feature: 'tasksDone', at: 500 },
  { name: 'Asher Mosseri', feature: 'milestonesMade', at: 800 },
], 'usage: made, finished (one per task), milestones made; trashed and unsigned left out');

// ---------- the weekly plan ----------
eq(T.planLines('- Fix intake @Leonard fri\n\n2. Order bolts\n• Pack pit\n   '), ['Fix intake @Leonard fri', 'Order bolts', 'Pack pit'], 'plan lines: bullets and numbers off, blanks out');
eq(T.planLines(Array.from({ length: 30 }, (_, i) => `t${i}`).join('\n')).length, T.PLAN_MAX, 'at most 15 lines');
eq(T.planDue('2026-12-14', { manager: true }), true, 'Monday, team management: the card');
eq(T.planDue('2026-12-16', { manager: true }), true, 'still up on Wednesday');
eq(T.planDue('2026-12-17', { manager: true }), false, 'gone by Thursday');
eq(T.planDue('2026-12-14', { manager: false }), false, 'not for teammates');
eq(T.planDue('2026-12-15', { manager: true, handled: '2026-12-14' }), false, 'planned this week: gone');
eq(T.planDue('2026-12-21', { manager: true, handled: '2026-12-14' }), false, 'a new week in winter break: no card');
eq(T.planDue('2027-01-04', { manager: true, handled: '2026-12-14' }), true, 'a new school week: back');

done();
