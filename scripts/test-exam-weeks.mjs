// Exam weeks count like breaks (functions/shared/school.js EXAM_WEEKS): nothing
// in one counts against anyone, and lab time still helps. Checked here:
// - the weeks match the school's calendar (whole weeks, right before a break
//   or the end of the year; the early dismissals of 2027-28 are inside them);
// - the week already past (Dec 14-18 2026) changes nothing that was counted or
//   paid: every rule answers the same as before for every day up to the first
//   exam week that counts, for thousands of made-up histories;
// - from then on no streak is ever lower than under the old rule, and a run's
//   first day (its streak milestones' one-time key) never moves while it lasts,
//   so no milestone can be paid twice;
// - what each rule does in an exam week, a team's own meet day included;
// - the team robot, which pays nothing, skips the past exam week as well.
// Names are made up; "now" is always fixed.
// Run: node scripts/test-exam-weeks.mjs
import { checks } from './assert.mjs';
import {
  EXAM_WEEKS,
  EXAMS_OFF_FROM,
  SCHOOL_YEARS,
  canAdd,
  canBreak,
  examWeek,
  isExamDay,
  isOverdue,
  isSchoolDay,
  isTeamDay,
  lastTeamDay,
  nextTeamDay,
  setTeamDays,
  teamDaysInWeek,
  useExamWeeks,
  wasExamDay,
  weekCanBreak,
} from '../functions/shared/school.js';
import { addDay, dailyRun, questionPrev, questionStreak, shiftDays, streaksOf, weeklyRun, weekStart } from '../functions/shared/streaks.js';
import { streakAwards } from '../functions/shared/streakRewards.js';
import { bingoCard } from '../functions/shared/bingo.js';
import { mascotState, onSchoolBreak, petState, petXp, schoolDaysAway } from '../functions/shared/pets.js';
import { buildRecap, compareWeek, recapQuiet } from '../functions/shared/recap.js';
import { robotFact } from '../functions/shared/today.js';
import { nextSchoolDay, scheduledOn } from '../functions/shared/checkin.js';
import { dueReminderDays, planDue } from '../functions/shared/tasks.js';
import { logStreak, missingFrom, missingLogs, weekChoices } from '../functions/shared/labPage.js';
import { longestStreaks } from '../functions/shared/wrapped.js';

const { eq, ok, done } = checks();
const QUICK = process.env.QUICK === '1';
const H = 3600000;
const summer = (d) => (d >= '2026-03-08' && d < '2026-11-01') || (d >= '2027-03-14' && d < '2027-11-07') || d >= '2028-03-12' || (d >= '2025-03-09' && d < '2025-11-02');
const at = (day, hh) => Date.parse(`${day}T00:00:00Z`) + (hh + (summer(day) ? 4 : 5)) * H;
const days = (from, to) => {
  const out = [];
  for (let d = from; d <= to; d = addDay(d, 1)) out.push(d);
  return out;
};
const P = 'Sky Arden';
const shift = (day, person = P) => ({ id: `${day}-${person}`, person, start: at(day, 15), end: at(day, 17) });
const maker = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const FIRST = '2027-06-01'; // the first exam day that counts
const examDays = EXAM_WEEKS.flatMap(([a, b]) => days(a, b));

/* ---------- the calendar ---------- */
eq(EXAM_WEEKS, [['2026-12-14', '2026-12-18'], ['2027-06-01', '2027-06-04'], ['2027-12-13', '2027-12-17'], ['2028-05-30', '2028-06-02']], 'the four exam weeks');
eq(examDays.filter((d) => !isSchoolDay(d)), [], 'every exam day is still a school day (the daily question, pet XP)');
for (const [a, b] of EXAM_WEEKS) {
  const week = days(weekStart(a), addDay(weekStart(a), 4));
  eq(week.filter((d) => isSchoolDay(d) && !(d >= a && d <= b)), [], `the whole school week of ${a}`);
  ok(!isSchoolDay(addDay(b, 3)), `and a break or summer comes right after ${b}`);
}
eq(SCHOOL_YEARS[1].early.filter((d) => /-(12|05-30|05-31|06)/.test(d) && !examDays.includes(d)), [], 'the early dismissals of December and June 2028 are in exam weeks');
ok(EXAMS_OFF_FROM > '2026-12-28' && EXAMS_OFF_FROM < FIRST, 'they count from after this went live and before the next one');
{
  const last = SCHOOL_YEARS.at(-1);
  ok(EXAM_WEEKS.some(([a]) => a > addDay(last.last, -30)), `a school year on the list has its exam weeks too (${last.name})`);
}

/* ---------- the past one is left alone ---------- */
{
  const past = days('2026-08-01', '2027-05-20');
  const answers = () => past.map((d) => [isTeamDay(d), canBreak(d), canAdd(d), lastTeamDay(d), nextTeamDay(d), weekCanBreak(d), teamDaysInWeek(d), isOverdue(addDay(d, -4), d), dueReminderDays(d).join(), planDue(d, { manager: true }), missingFrom(d), compareWeek(weekStart(d)), scheduledOn({ on: true, mode: 'school' }, d)].join('|'));
  const now = answers();
  const undo = useExamWeeks([]);
  const before = answers();
  undo();
  eq(past.filter((d, i) => now[i] !== before[i]), [], 'every rule answers as before for every day up to late May 2027, Dec 14-18 2026 included');
  eq(days('2026-12-14', '2026-12-18').map((d) => [isExamDay(d), wasExamDay(d), isTeamDay(d), canBreak(d)].join()), Array(5).fill('false,true,true,true'), 'Dec 14-18 2026 still counts as school');
}

/* ---------- old rule against new, thousands of histories ---------- */
{
  const TRIALS = QUICK ? 60 : 400;
  const rnd = maker(11);
  let compared = 0;
  let histories = 0;
  const bad = { same: '', lower: '', moved: '', twice: '' };
  for (let t = 0; t < TRIALS; t++) {
    const p = 0.35 + rnd() * 0.62;
    // Some people come in exam weeks, some never do.
    const inExams = [0, 0.3, p][t % 3];
    const list = days('2025-09-01', '2028-06-30').filter((d) => rnd() < (examDays.includes(d) ? inExams : new Date(`${d}T12:00:00Z`).getUTCDay() % 6 ? p : p / 3));
    const wd = (d) => new Date(`${d}T12:00:00Z`).getUTCDay();
    setTeamDays(t % 2 ? { meet: days('2026-08-26', '2028-06-02').filter((d) => (examDays.includes(d) || wd(d) % 6 === 0) && rnd() < 0.1), off: days('2026-08-26', '2028-06-02').filter((d) => wd(d) % 6 && rnd() < 0.02) } : null);
    const set = new Set(list);
    // Every day around the exam weeks and the breaks after them, and now and then in between.
    const looks = days('2026-09-01', '2028-06-30').filter((d) => (d > '2026-12-07' && d < '2027-01-20') || (d > '2027-05-20' && d < '2027-09-20') || (d > '2027-12-01' && d < '2028-01-20') || d > '2028-05-20' || rnd() < 0.05);
    histories += looks.length;
    const runs = (today) => {
      const have = new Set([...set].filter((d) => d <= today));
      return [dailyRun(have, today), weeklyRun(have, today)];
    };
    const now = looks.map(runs);
    const undo = useExamWeeks([]);
    const was = looks.map(runs);
    undo();
    const before = [null, null];
    looks.forEach((today, i) => {
      for (const k of [0, 1]) {
        compared++;
        const a = now[i][k];
        const b = was[i][k];
        const where = `${k ? 'weekly' : 'daily'} on ${today}, history ${t}`;
        if (today < FIRST && a.join() !== b.join()) bad.same ||= where;
        if (a.length < b.length) bad.lower ||= `${where}: ${a.length} < ${b.length}`;
        // A run that shares any day with the one seen before starts on the same day.
        const last = before[k];
        if (last?.length && a.length && a.at(-1) <= last[0] && a.at(-1) !== last.at(-1)) bad.moved ||= `${where}: ${last.at(-1)} to ${a.at(-1)}`;
        // What the old rule could have paid before the first one that counts keeps its key.
        if (a.length) before[k] = a;
      }
    });
  }
  setTeamDays(null);
  eq(bad.same, '', `the same runs, and so the same milestone keys, on every day before ${FIRST}`);
  eq(bad.lower, '', 'no streak is ever lower than under the old rule');
  eq(bad.moved, '', 'a run’s first day never moves while it lasts, so its milestones are paid once');
  ok(histories > 10000, `(${TRIALS} people, ${histories} histories, ${compared} streaks compared)`);
}
{
  // The same through the awards themselves, paid day by day across an exam week.
  const list = days('2027-05-10', '2027-09-10').filter((d) => (isSchoolDay(d) && !examDays.includes(d)) || d === '2027-06-02');
  const paid = new Map();
  for (const today of days('2027-05-10', '2027-09-10')) {
    for (const a of streakAwards(P, list.filter((d) => d <= today).map((d) => shift(d)), at(today, 20))) if (!paid.has(a.key)) paid.set(a.key, today);
  }
  const keys = [...paid.keys()];
  eq(new Set(keys.map((k) => k.replace(/-\d{4}-\d{2}-\d{2}$/, ''))).size, keys.length, `each milestone once from May to September (${keys.length} paid)`);
  ok(keys.length >= 3 && keys.every((k) => k.endsWith(weekStart('2027-05-10'))), 'all keyed by the run’s first day in May');
}

/* ---------- what an exam week does ---------- */
{
  const D = '2027-12-15'; // the Wednesday
  const MON = '2027-12-13';
  eq([isExamDay(D), isTeamDay(D), canBreak(D), canAdd(D), isSchoolDay(D)], [true, false, false, true, true], 'an exam day: no team day, breaks nothing, a shift adds, still a school day');
  eq([weekCanBreak(MON), teamDaysInWeek(MON)], [false, 0], 'the week can’t break a weekly streak');
  eq([weekCanBreak('2027-06-02'), weekCanBreak('2028-05-29')], [false, false], 'nor can the two with Memorial Day in or before them');
  eq([lastTeamDay(D), nextTeamDay(D)], ['2027-12-10', '2028-01-03'], 'team days around it: the Friday before, and after winter break');
  const all = days('2027-11-29', '2027-12-10').filter(isSchoolDay);
  const s = (list, today) => streaksOf(P, list.map((d) => shift(d)), at(today, 20));
  eq([s(all, '2028-01-03').daily, s(all, '2028-01-03').weekly], [10, 2], 'nobody at the lab all exam week and break: both streaks stand on Jan 3');
  eq(s([...all, '2027-12-14'], '2027-12-17').daily, 11, 'an exam day at the lab adds a day');
  eq(s([...all, '2027-12-14'], '2027-12-17').weekly, 3, 'and the week');
  eq(isOverdue('2027-12-13', '2027-12-17'), false, 'due in the exam week: not overdue in it');
  eq(isOverdue('2027-12-10', '2027-12-17'), false, 'due the Friday before: not either');
  eq(isOverdue('2027-12-10', '2028-01-03'), true, 'overdue once school is back');
  eq(dueReminderDays(D), [], 'no due reminders');
  ok(dueReminderDays('2027-12-10').includes('2027-12-15'), 'what’s due in it is mentioned the Friday before');
  eq(planDue(MON, { manager: true }), false, 'no plan-the-week card');
  eq(scheduledOn({ on: true, mode: 'school' }, D), false, 'the “every school day” check-in doesn’t ask');
  eq(scheduledOn({ on: true, mode: 'days', days: [3] }, D), true, 'one on picked weekdays still does');
  eq(nextSchoolDay('2027-12-10'), '2028-01-03', '“next school day” for the check-in is after the break');
  eq(recapQuiet({}, MON), true, 'nothing happened: no Sunday recap');
  eq(recapQuiet({ shifts: [shift(D)] }, MON), false, 'something did: there is one');
  eq(compareWeek('2028-01-03'), '2027-12-06', 'the recap after it compares with the last normal week');
  eq(schoolDaysAway(P, all.map((d) => shift(d)), at('2027-09-01', 9), at('2027-12-18', 12)), 0, 'the pet doesn’t miss you');
  eq(petXp(P, [shift(D)], 1, at(D, 20)), 8 + 4, 'and an exam day at the lab gives it the same XP');
  eq(weekChoices(at('2028-01-04', 12), { count: 2 }), ['2028-01-03', '2027-12-06'], 'the lab log’s weeks skip it');
  eq(weekChoices(at('2028-01-04', 12), { count: 2, has: (w) => w === MON }), ['2028-01-03', MON], 'unless something is in it');
  const missing = (day) => missingLogs({ shifts: [shift(day)], now: at('2027-12-17', 21), start: 0 }).length;
  eq([missing('2027-12-10'), missing(D)], [1, 0], 'a shift in an exam week with no log isn’t a missing log');
  eq(logStreak(P, { shifts: [...all, D].map((d) => shift(d)), logs: all.map((day) => ({ person: P, day })), now: at('2027-12-17', 21), start: 0 }), 10, 'nor does it end a logging streak');
  eq(missingLogs({ shifts: [shift('2026-12-15')], now: at('2026-12-28', 21), start: 0 }).length, 1, 'the past exam week’s are listed as they were');
  eq(longestStreaks(new Set([...all, '2028-01-03', '2028-01-04']), '2027-11-01', '2028-01-31').daily, 12, 'Wrapped’s longest streak runs across it');
  // Bingo asks for the same as before: 0 team days is a full week's ask, like a break.
  const label = (week) => bingoCard(P, { shifts: [], logs: [] }, { week, now: at(week, 12) }).squares.map((q) => q.label).join('|');
  for (const w of EXAM_WEEKS.map(([a]) => weekStart(a))) {
    const now = label(w);
    const undo = useExamWeeks([]);
    eq(now, label(w), `the bingo card of ${w} asks for exactly what it did`);
    undo();
  }
  // The team's own meet day.
  setTeamDays({ meet: [D], off: [] });
  eq([isExamDay(D), isTeamDay(D), canBreak(D), canAdd(D)], [false, true, false, true], 'a meet day in an exam week is a team day, and missing it still breaks nothing');
  eq(teamDaysInWeek(MON), 1, 'the week has one');
  eq(scheduledOn({ on: true, mode: 'school' }, D), true, 'so the check-in asks that day');
  eq(isTeamDay('2027-12-16'), false, 'and only that day');
  setTeamDays({ meet: [], off: [D] });
  eq([isTeamDay(D), canBreak(D), canAdd(D)], [false, false, true], 'marked off as well: the same');
  setTeamDays(null);
}

/* ---------- what it says ---------- */
{
  const words = (week, shifts, now) => buildRecap({ shifts, roster: [P] }, now, week).intro;
  const intro = (week, shifts, now) => JSON.stringify(words(week, shifts, now));
  ok(intro('2027-12-13', [], at('2027-12-19', 18)).includes('Exam week, so no lab time to report.'), 'the recap of an empty exam week says so');
  ok(intro('2027-12-13', [shift('2027-12-15')], at('2027-12-19', 18)).includes('in exam week.'), 'and of one with lab time');
  ok(intro('2027-12-20', [], at('2027-12-26', 18)).includes('No school this week'), 'a break week reads as before');
  eq(examWeek('2027-12-15'), true, 'examWeek: any day of it');
  eq([examWeek('2027-12-22'), examWeek('2026-12-16')], [false, false], 'not a break week, nor the past one');
  const m = mascotState({ now: at('2027-12-15', 12) });
  eq([m.onBreak, m.exams], [true, true], 'the robot knows it’s an exam week');
  eq(mascotState({ now: at('2027-12-22', 12) }).exams, false, 'and a break isn’t');
  eq(robotFact({ mood: 'ok', energy: 60, onBreak: true, exams: true }), 'Exam week, 60%', 'and says so');
}

/* ---------- the daily question ---------- */
// It still comes out in exam weeks (they are school days, and it pays coins),
// but skipping it then doesn't end anyone's streak of answering.
{
  const posted = Object.fromEntries(['2027-12-09', '2027-12-10', '2027-12-13', '2027-12-14'].map((d) => [d, 'q']));
  eq(questionPrev(posted, '2027-12-10'), '2027-12-09', 'on a usual day, the question before it');
  eq(questionPrev(posted, '2028-01-03'), '2027-12-10', 'after an exam week, the last one before it');
  eq(questionPrev({}, '2027-12-10'), '', 'the very first: none');
  eq(questionPrev({ '2026-12-17': 1, '2026-12-18': 1 }, '2027-01-04'), '2026-12-18', 'the past exam week counts as it did');
  eq(questionStreak({ streak: 5, lastDay: '2027-12-10' }, '2027-12-10'), 6, 'answered the last one that counts: goes on');
  eq(questionStreak({ streak: 6, lastDay: '2027-12-14' }, '2027-12-10'), 7, 'and answered one in the exam week: goes on');
  eq(questionStreak({ streak: 5, lastDay: '2027-12-09' }, '2027-12-10'), 1, 'missed one that counts: starts over');
  eq(questionStreak({}, '2027-12-10'), 1, 'never answered: 1');
  eq(questionStreak({ streak: 3, lastDay: '2027-12-10' }, ''), 1, 'no question before: 1');
}

/* ---------- the team robot ---------- */
{
  const N = at('2026-12-28', 12);
  const people = ['Sky Arden', 'Bo Lane', 'Cy Marsh', 'Di Stone', 'Ed Vale'];
  const busy = days('2026-12-07', '2026-12-11').flatMap((d) => people.map((p) => shift(d, p)));
  const m = mascotState({ shifts: busy, roster: people, now: N });
  eq(m.parts[0].have, 50, 'over winter break it goes by Dec 7-11, not the exam week');
  eq(m.parts[0].pct, 1, 'so a busy week before exams keeps it charged');
  const extra = mascotState({ shifts: [...busy, shift('2026-12-16')], roster: people, now: N });
  eq(extra.parts[0].have, 52, 'and lab time in the exam week still adds');
  eq([onSchoolBreak('2026-12-28'), onSchoolBreak('2027-12-15')], [true, true], 'it rests over breaks and exam weeks');
  const back = mascotState({ shifts: busy, roster: people, now: at('2027-01-04', 8) });
  eq(back.schoolDays, 5, 'back at school it still has five days to go by');
  setTeamDays({ meet: ['2026-12-16'], off: [] });
  eq(mascotState({ shifts: busy, roster: people, now: N }).parts[0].have, 40, 'a meet day in the exam week counts for it');
  setTeamDays(null);
  // Pets go by what counted: nothing about a past day changes.
  const pet = { person: P, adoptedAt: at('2026-10-01', 12), foodAt: 0 };
  const undo = useExamWeeks([]);
  const was = days('2026-12-10', '2027-01-15').map((d) => petState(pet, { shifts: busy, now: at(d, 12) }));
  undo();
  eq(days('2026-12-10', '2027-01-15').map((d) => petState(pet, { shifts: busy, now: at(d, 12) })), was, 'pets: moods, hunger and XP are the same on every day around Dec 14-18 2026');
}
ok(shiftDays(P, [shift('2027-12-15')], at('2027-12-16', 9)).has('2027-12-15'), '(the made-up shifts land on their day)');
done();
