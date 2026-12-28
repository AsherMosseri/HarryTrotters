// Breaks, weekends and the school calendar (functions/shared/school.js) in
// every rule that counts days or weeks against someone:
// - the calendar itself: 2026-27 and 2027-28, summer between them, PSAT days
//   off, early dismissals still school, team management's day-off overrides;
// - streaks (shared/streaks.js, streakRewards.js): missing a weekend, a day
//   off or a break never breaks one; real lab time on them still counts for
//   the weekly streak; a rule change never lowers anyone's streak;
// - lab log weeks, the logging streak and the missing-logs window
//   (shared/labPage.js);
// - overdue tasks, due-day reminders and the Monday plan (shared/tasks.js,
//   shared/today.js);
// - the weekly recap's break weeks (shared/recap.js), bingo's short weeks
//   (shared/bingo.js), pets' "misses you" (shared/pets.js), Wrapped's
//   longest streaks and the check-in's school-day schedule.
// Calendars here are the real one plus made-up ones (useSchoolYears), and
// "now" is always fixed. Names are made up.
// Run: node scripts/test-school-days.mjs
import { checks } from './assert.mjs';
import {
  SCHOOL_YEARS,
  NO_SCHOOL,
  isSchoolDay,
  isTeamDay,
  canBreak,
  canAdd,
  setTeamDays,
  teamDaysOf,
  useSchoolYears,
  lastTeamDay,
  nextTeamDay,
  weekCanBreak,
  teamDaysInWeek,
  isOverdue,
  schoolYearOf,
  cleanTeamDays,
} from '../functions/shared/school.js';
import { streaksOf, addDay } from '../functions/shared/streaks.js';
import { streakStarts, streakAwards, DAILY_MILESTONES, WEEKLY_MILESTONES } from '../functions/shared/streakRewards.js';
import { logStreak, weekChoices, missingLogs, missingFrom } from '../functions/shared/labPage.js';
import { dueGroup, mineGroups, teamGroups, planDue, dueReminderDays } from '../functions/shared/tasks.js';
import { needsTask, tasksFact } from '../functions/shared/today.js';
import { buildRecap, recapQuiet, compareWeek } from '../functions/shared/recap.js';
import { bingoCard, cardSquares } from '../functions/shared/bingo.js';
import { schoolDaysAway } from '../functions/shared/pets.js';
import { longestStreaks } from '../functions/shared/wrapped.js';
import { scheduledOn, nextSchoolDay } from '../functions/shared/checkin.js';

const { eq, ok, done } = checks();
const H = 3600000;
// 'YYYY-MM-DD' at hh:00 New York time (EST -5 from Nov 1 to Mar 14, EDT -4 otherwise).
const edt = (day) => (day >= '2026-11-01' && day < '2027-03-14') || (day >= '2027-11-07' && day < '2028-03-12') ? 5 : 4;
const at = (day, hh) => Date.parse(`${day}T00:00:00Z`) + (hh + edt(day)) * H;
const shift = (person, day, from = 16, to = 17.5) => ({ person, start: at(day, from), end: at(day, to) });
const days = (from, to) => {
  const out = [];
  for (let d = from; d <= to; d = addDay(d, 1)) out.push(d);
  return out;
};
const reset = () => setTeamDays(null);

// ---------- the calendar ----------
{
  eq(SCHOOL_YEARS.length >= 2, true, 'two school years');
  eq(schoolYearOf('2026-09-01')?.first, '2026-08-26', '2026-27 starts Aug 26');
  eq(schoolYearOf('2027-09-01')?.first, '2027-08-25', '2027-28 starts Aug 25, 2027');
  eq(schoolYearOf('2027-07-04'), null, 'summer 2027 is in no school year');
  // 2026-27 as before.
  eq(isSchoolDay('2026-08-26'), true, 'first day 2026-27');
  eq(isSchoolDay('2026-08-25'), false, 'the day before');
  eq(isSchoolDay('2027-06-04'), true, 'last day 2026-27');
  eq(isSchoolDay('2027-06-07'), false, 'summer 2027 (a Monday)');
  eq(isSchoolDay('2026-10-22'), false, 'PSAT day 2026 stays off');
  eq(isSchoolDay('2027-03-03'), false, 'PSAT/SAT day 2027 stays off');
  eq(isSchoolDay('2026-11-24'), true, 'Tue of Thanksgiving week is school');
  eq(isSchoolDay('2026-11-25'), false, 'Wed of Thanksgiving week is off');
  eq(isSchoolDay('2026-12-23'), false, 'winter break');
  eq(isSchoolDay('2027-01-04'), true, 'back from winter break');
  eq(NO_SCHOOL.has('2026-12-25') && NO_SCHOOL.has('2027-12-24'), true, 'NO_SCHOOL holds both years');
  // 2027-28.
  eq(isSchoolDay('2027-08-24'), false, 'summer: Tue Aug 24, 2027');
  eq(isSchoolDay('2027-08-25'), true, 'first day 2027-28');
  eq(isSchoolDay('2027-09-06'), false, 'Labor Day 2027');
  eq(isSchoolDay('2027-10-11'), false, 'Oct 11, 2027');
  eq(isSchoolDay('2027-10-27'), false, 'PSAT Oct 27, 2027 counts as off');
  eq(['2027-11-01', '2027-11-02'].map(isSchoolDay), [false, false], 'Nov 1-2, 2027');
  eq(['2027-11-23', '2027-11-24', '2027-11-25', '2027-11-26'].map(isSchoolDay), [true, false, false, false], 'Thanksgiving 2027');
  eq(['2027-12-17', '2027-12-20', '2027-12-31', '2028-01-03'].map(isSchoolDay), [true, false, false, true], 'winter break 2027 (early dismissal Dec 17 is school)');
  eq(['2028-01-14', '2028-01-17', '2028-02-18', '2028-02-21'].map(isSchoolDay), [false, false, false, false], 'Jan and Feb days off 2028');
  eq(isSchoolDay('2028-01-26'), true, 'early dismissal Jan 26, 2028 is school');
  eq(isSchoolDay('2028-03-01'), false, 'PSAT 8/9 and SAT Mar 1, 2028 counts as off');
  eq(days('2028-03-13', '2028-03-17').some(isSchoolDay), false, 'spring break 2028');
  eq(['2028-04-14', '2028-04-17', '2028-05-29'].map(isSchoolDay), [false, false, false], 'Apr and May days off 2028');
  eq(['2028-05-30', '2028-06-02', '2028-06-05'].map(isSchoolDay), [true, true, false], 'last days 2028 (early dismissal) and after');
  eq(isSchoolDay('2027-08-28'), false, 'a Saturday is never school');
}

// ---------- a made-up calendar ----------
{
  const undo = useSchoolYears([
    { name: 'A', first: '2030-01-07', last: '2030-01-18', off: ['2030-01-09'] },
    { name: 'B', first: '2030-02-04', last: '2030-02-08', off: [], someGrades: ['2030-02-06'] },
  ]);
  eq(isSchoolDay('2030-01-08'), true, 'made-up: a school day');
  eq(isSchoolDay('2030-01-09'), false, 'made-up: a day off');
  eq(isSchoolDay('2030-01-28'), false, 'made-up: the gap between years is off');
  eq(isSchoolDay('2030-02-06'), false, 'made-up: some-grades day off');
  eq(nextTeamDay('2030-01-18'), '2030-02-04', 'made-up: next team day after year A is year B');
  eq(lastTeamDay('2030-02-02'), '2030-01-18', 'made-up: last team day over the gap');
  eq(isSchoolDay('2026-09-01'), false, 'made-up calendar replaces the real one');
  undo();
  eq(isSchoolDay('2026-09-01'), true, 'undo puts the real calendar back');
}

// ---------- team management's overrides ----------
{
  reset();
  eq(isTeamDay('2026-12-23'), false, 'winter break is not a team day');
  setTeamDays({ meet: ['2026-12-23', '2026-12-26'], off: ['2026-12-18'] });
  eq(isTeamDay('2026-12-23'), true, 'a meet day on break is a team day');
  eq(isTeamDay('2026-12-26'), true, 'a meet Saturday is a team day');
  eq(isTeamDay('2026-12-18'), false, 'a school day marked off is not');
  eq(isSchoolDay('2026-12-18'), true, 'the school calendar itself is unchanged');
  eq(canBreak('2026-12-23'), false, 'missing a meet day never breaks a streak');
  eq(canBreak('2026-12-18'), false, 'missing a school day marked off never breaks one');
  eq(canAdd('2026-12-23'), true, 'being there on a meet day adds');
  eq(canAdd('2026-12-18'), true, 'being there on a school day marked off still adds (it counted before)');
  eq(teamDaysOf(), { meet: ['2026-12-23', '2026-12-26'], off: ['2026-12-18'] }, 'teamDaysOf reads back');
  eq(cleanTeamDays({ meet: ['2026-12-26', 'nope', '2026-12-23', '2026-12-26'], off: ['2026-12-18', '2026-12-26'], junk: 1 }), { meet: ['2026-12-23', '2026-12-26'], off: ['2026-12-18'] }, 'cleanTeamDays: days only, sorted, no repeats, a day in one list only');
  reset();
  eq(isTeamDay('2026-12-23'), false, 'reset clears overrides');
}

// ---------- week helpers ----------
{
  eq(weekCanBreak('2026-12-21'), false, 'winter break week 1 has no school');
  eq(weekCanBreak('2026-12-28'), false, 'winter break week 2 has no school');
  eq(weekCanBreak('2026-11-23'), true, 'Thanksgiving week has school');
  eq(teamDaysInWeek('2026-11-23'), 2, 'Thanksgiving week: 2 team days');
  eq(teamDaysInWeek('2026-10-19'), 3, 'PSAT week: 3 team days');
  eq(teamDaysInWeek('2026-12-07'), 5, 'a full week: 5');
  eq(teamDaysInWeek('2026-12-21'), 0, 'break week: 0');
  setTeamDays({ meet: ['2026-12-22'] });
  eq(teamDaysInWeek('2026-12-21'), 1, 'break week with a meet day: 1');
  eq(weekCanBreak('2026-12-21'), false, 'a meet day alone never makes a week able to break a streak');
  reset();
  eq(lastTeamDay('2026-12-26'), '2026-12-18', 'last team day from a break Saturday');
  eq(lastTeamDay('2026-12-18'), '2026-12-18', 'last team day on a team day is today');
  eq(nextTeamDay('2026-12-18'), '2027-01-04', 'next team day after the break');
  eq(nextTeamDay('2027-06-04'), '2027-08-25', 'summer to the first school day of 2027-28');
  eq(lastTeamDay('2027-08-24'), '2027-05-28', 'last team day across summer (the last week is exams, test-exam-weeks.mjs)');
  eq(nextTeamDay('2028-06-02'), '2028-06-05', 'after the 2028 last day plain weekdays count (until 2028-29 is added)');
}

// ---------- streaks ----------
const P = 'Rory Vale';
{
  reset();
  // Friday to Monday: a weekend never breaks the daily streak.
  const s = [shift(P, '2026-12-10'), shift(P, '2026-12-11'), shift(P, '2026-12-14')];
  const r = streaksOf(P, s, at('2026-12-14', 18));
  eq(r.daily, 3, 'Thu, Fri, Mon: 3 school days in a row');
  eq(r.today, true, 'today counts');
  // Before Dec 28 2026 a weekend shift doesn't add to the daily streak (or
  // break it); from then it adds (scripts/test-weekend-streak.mjs).
  eq(streaksOf(P, [...s, shift(P, '2026-12-12')], at('2026-12-14', 18)).daily, 3, 'a Saturday shift before Dec 28 adds nothing to the daily streak');
  // Monday morning before any shift: Thu, Fri still stand.
  eq(streaksOf(P, s.slice(0, 2), at('2026-12-14', 8)).daily, 2, 'Monday morning: the streak still stands');
  eq(streaksOf(P, s.slice(0, 2), at('2026-12-15', 8)).daily, 0, 'missing Monday (a school day) breaks it');
}
{
  // Across winter break: last shifts Dec 17, 18, back Jan 4.
  reset();
  const s = [shift(P, '2026-12-17'), shift(P, '2026-12-18'), shift(P, '2027-01-04')];
  eq(streaksOf(P, s.slice(0, 2), at('2026-12-30', 12)).daily, 2, 'during break: daily streak stands');
  eq(streaksOf(P, s, at('2027-01-04', 18)).daily, 3, 'back from break: 3 in a row');
  // Weekly: weeks of Dec 14 and Jan 4; the two break weeks don't break it.
  eq(streaksOf(P, s, at('2027-01-04', 18)).weekly, 2, 'weekly streak skips the two break weeks');
  eq(streaksOf(P, s.slice(0, 2), at('2027-01-05', 8)).weekly, 1, 'first week back, no shift yet: still 1 (this week has time)');
  eq(streaksOf(P, s.slice(0, 2), at('2027-01-11', 8)).weekly, 0, 'a missed school week after the break breaks it');
  // A shift during the break counts as a week.
  const brk = [...s, shift(P, '2026-12-29')];
  eq(streaksOf(P, brk, at('2027-01-04', 18)).weekly, 3, 'a break-week shift adds a week');
  // Old rule was: consecutive calendar weeks. Never lower.
  eq(streaksOf(P, brk, at('2027-01-04', 18)).weekly >= 1, true, 'never lower than before');
}
{
  // Thanksgiving week: Mon, Tue school, Wed-Fri off. Coming Mon+Tue keeps the daily streak to the next Monday.
  reset();
  const s = ['2026-11-19', '2026-11-20', '2026-11-23', '2026-11-24', '2026-11-30'].map((d) => shift(P, d));
  eq(streaksOf(P, s, at('2026-11-30', 18)).daily, 5, 'Thanksgiving days off never break the daily streak');
  // Missing Thanksgiving week entirely breaks the weekly streak (it has school days).
  const w = ['2026-11-16', '2026-11-30'].map((d) => shift(P, d));
  eq(streaksOf(P, w, at('2026-11-30', 18)).weekly, 1, 'missing a week with school days breaks the weekly streak');
}
{
  // A PSAT day (Thu Oct 22, 2026, off) and the PD day after.
  reset();
  const s = ['2026-10-20', '2026-10-21', '2026-10-26'].map((d) => shift(P, d));
  eq(streaksOf(P, s, at('2026-10-26', 18)).daily, 3, 'PSAT and PD days never break the daily streak');
}
{
  // DST weekends: Nov 1, 2026 (fall back) and Mar 14, 2027 (spring forward). Late shifts near midnight.
  reset();
  const s = [shift(P, '2026-10-30', 21, 23.5), shift(P, '2026-11-02', 0.5, 1.5), shift(P, '2026-10-29', 16, 17)];
  // Oct 30 is a conference day (off); Oct 29 Thu, Nov 2 Mon.
  eq(streaksOf(P, s, at('2026-11-02', 18)).daily, 2, 'over the fall-back weekend: Thu and Mon');
  const m = [shift(P, '2027-03-12', 22, 23.9), shift(P, '2027-03-15', 0.2, 1)];
  eq(streaksOf(P, m, at('2027-03-15', 12)).daily, 2, 'over the spring-forward weekend: Fri and Mon');
}
{
  // Summer to the first school day of 2027-28.
  reset();
  const s = [shift(P, '2027-06-03'), shift(P, '2027-06-04'), shift(P, '2027-08-25')];
  const r = streaksOf(P, s, at('2027-08-25', 18));
  eq(r.daily, 3, 'summer never breaks the daily streak');
  eq(r.weekly, 2, 'summer weeks never break the weekly streak');
  eq(streaksOf(P, s.slice(0, 2), at('2027-08-25', 8)).daily, 2, 'first morning of 2027-28 after summer: the streak stands');
  eq(streaksOf(P, s.slice(0, 2), at('2027-08-26', 8)).daily, 0, 'missing the first school day breaks it');
}
{
  // The 2028 last day.
  reset();
  const s = ['2028-05-31', '2028-06-01', '2028-06-02'].map((d) => shift(P, d));
  eq(streaksOf(P, s, at('2028-06-02', 18)).daily, 3, 'the last days of 2027-28');
  // No 2028-29 calendar yet: plain weekdays after Jun 2 can break it.
  eq(streaksOf(P, s, at('2028-06-03', 12)).daily, 3, 'the Saturday after: still 3');
  eq(streaksOf(P, s, at('2028-06-20', 12)).daily, 0, 'into summer 2028 with no calendar: plain weekdays broke it');
}
{
  // Day-off overrides: a meet day helps when you come, never hurts when you don't.
  reset();
  const s = [shift(P, '2026-12-17'), shift(P, '2026-12-18'), shift(P, '2026-12-22')];
  setTeamDays({ meet: ['2026-12-22'] });
  eq(streaksOf(P, s, at('2026-12-22', 18)).daily, 3, 'coming on a meet day adds');
  eq(streaksOf(P, s.slice(0, 2), at('2026-12-23', 12)).daily, 2, 'missing a meet day breaks nothing');
  // An off-marked school day you miss doesn't break it; one you came to still counts.
  setTeamDays({ off: ['2026-12-16'] });
  eq(streaksOf(P, [shift(P, '2026-12-15'), shift(P, '2026-12-17')], at('2026-12-17', 18)).daily, 2, 'a school day marked off never breaks the streak');
  eq(streaksOf(P, ['2026-12-15', '2026-12-16', '2026-12-17'].map((d) => shift(P, d)), at('2026-12-17', 18)).daily, 3, 'coming on a school day marked off still counts');
  reset();
}
{
  // Never lower than the old rule: random histories over 2026-27.
  reset();
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const oldDaily = (set, today) => {
    let n = set.has(today) && isSchoolDay(today) ? 1 : 0;
    for (let d = addDay(today, -1), i = 0; i < 400; d = addDay(d, -1), i++) {
      if (!isSchoolDay(d)) continue;
      if (!set.has(d)) break;
      n++;
    }
    return n;
  };
  const mon = (d) => addDay(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  const oldWeekly = (set, today) => {
    const weeks = new Set([...set].map(mon));
    let n = weeks.has(mon(today)) ? 1 : 0;
    for (let w = addDay(mon(today), -7); weeks.has(w); w = addDay(w, -7)) n++;
    return n;
  };
  let lower = 0;
  for (let k = 0; k < 40; k++) {
    const list = days('2026-11-01', '2027-02-15').filter(() => rand() < 0.7);
    const sh = list.map((d) => shift(P, d));
    const set = new Set(list);
    for (const today of ['2026-12-18', '2026-12-30', '2027-01-04', '2027-01-12', '2027-02-15']) {
      const r = streaksOf(P, sh, at(today, 20));
      if (r.daily < oldDaily(set, today) || r.weekly < oldWeekly(set, today)) lower++;
    }
  }
  eq(lower, 0, 'the new rules never give a lower streak than the old ones');
}

// ---------- streak rewards ----------
{
  reset();
  // 4 weeks in a row with winter break in the middle: Nov 30, Dec 7, Dec 14, Jan 4 → the 4-week milestone, keyed from Nov 30.
  const s = ['2026-12-01', '2026-12-08', '2026-12-15', '2027-01-05'].map((d) => shift(P, d));
  const st = streakStarts(P, s, at('2027-01-05', 18));
  eq(st.weekly, 4, 'weekly streak 4 across the break');
  eq(st.weeklyStart, '2026-11-30', 'it started the week of Nov 30');
  const aw = streakAwards(P, s, at('2027-01-05', 18)).filter((a) => a.kind === 'weekly');
  eq(aw.map((a) => [a.n, a.amount, a.key]), [[4, 3, 'streak-weekly-4-rory-vale-2026-11-30']], 'one 4-week award, keyed by the first week (pays once)');
  // The key is the same a day later: the server's one-time key can't pay twice.
  eq(streakAwards(P, s, at('2027-01-06', 18)).filter((a) => a.kind === 'weekly').map((a) => a.key), ['streak-weekly-4-rory-vale-2026-11-30'], 'same key the next day');
  // Daily: 5 school days across the weekend and winter break, start is the first.
  const d = ['2026-12-16', '2026-12-17', '2026-12-18', '2027-01-04', '2027-01-05'].map((x) => shift(P, x));
  const sd = streakStarts(P, d, at('2027-01-05', 18));
  eq([sd.daily, sd.dailyStart], [5, '2026-12-16'], 'daily start across the break');
  // A meet day adds to the daily streak; its start is still the first counted day.
  setTeamDays({ meet: ['2026-12-19'] });
  const m = [...d, shift(P, '2026-12-19')];
  eq([streakStarts(P, m, at('2027-01-05', 18)).daily, streakStarts(P, m, at('2027-01-05', 18)).dailyStart], [6, '2026-12-16'], 'a meet Saturday adds, start unchanged');
  reset();
}

{
  // Before the first school year the app knows (Aug 26, 2026) the plain
  // calendar decides, as it always did: a summer 2026 week with no shift
  // breaks a weekly streak. Otherwise a run would reach back into the
  // summer, get an earlier start, and its milestone keys would pay again.
  reset();
  const summer = ['2026-06-02', '2026-06-09', '2026-07-21'].map((d) => shift(P, d));
  const fall = days('2026-08-31', '2026-12-18').filter((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 2).map((d) => shift(P, d));
  const st = streakStarts(P, [...summer, ...fall], at('2026-12-18', 18));
  eq([st.weekly, st.weeklyStart], [16, '2026-08-31'], 'summer 2026 weeks don’t join the fall streak (start stays Aug 31)');
  eq(weekCanBreak('2026-07-27'), true, 'a summer 2026 week (before the calendar) can break a weekly streak');
  eq(weekCanBreak('2027-07-26'), false, 'summer 2027 (between known years) can’t');
  // Same starts as the old rule for every run that ended before winter break,
  // so no milestone already paid gets a new key.
  const mon = (d) => addDay(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  const oldWeeklyStart = (set, today) => {
    const weeks = new Set([...set].map(mon));
    let w = weeks.has(mon(today)) ? mon(today) : addDay(mon(today), -7);
    if (!weeks.has(w)) return '';
    while (weeks.has(addDay(w, -7))) w = addDay(w, -7);
    return w;
  };
  // The old daily rule: school days with a shift, back to a missed school day.
  const oldDailyStart = (set, today) => {
    let start = set.has(today) && isSchoolDay(today) ? today : '';
    for (let d = addDay(today, -1), i = 0; i < 400; d = addDay(d, -1), i++) {
      if (!isSchoolDay(d)) continue;
      if (!set.has(d)) break;
      start = d;
    }
    return start;
  };
  let seed = 11;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let moved = 0;
  for (let k = 0; k < 60; k++) {
    const list = days('2026-04-01', '2026-12-18').filter(() => rand() < 0.25);
    for (const today of ['2026-09-15', '2026-10-20', '2026-11-30', '2026-12-18']) {
      const past = list.filter((d) => d <= today);
      const st = streakStarts(P, past.map((d) => shift(P, d)), at(today, 20));
      if (st.weeklyStart !== oldWeeklyStart(new Set(past), today) || st.dailyStart !== oldDailyStart(new Set(past), today)) moved++;
    }
  }
  eq(moved, 0, 'daily and weekly starts up to winter break are the same as the old rule’s (no milestone key changes)');
}

// ---------- the lab log ----------
const N = 30 * 60000;
{
  reset();
  // Logging streak: an unlogged weekend or break shift doesn't break it; a logged one adds.
  const shifts = [shift(P, '2026-12-17'), shift(P, '2026-12-18'), shift(P, '2026-12-19'), shift(P, '2027-01-04')];
  const logs = ['2026-12-17', '2026-12-18', '2027-01-04'].map((day) => ({ person: P, day }));
  const dayOf = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 10);
  eq(logStreak(P, { shifts, logs, now: at('2027-01-04', 20), dayOf, minShift: N, start: 0 }), 3, 'an unlogged Saturday shift never breaks the logging streak');
  eq(logStreak(P, { shifts, logs: [...logs, { person: P, day: '2026-12-19' }], now: at('2027-01-04', 20), dayOf, minShift: N, start: 0 }), 4, 'a logged Saturday adds');
  eq(logStreak(P, { shifts: [...shifts, shift(P, '2026-12-16')], logs, now: at('2027-01-04', 20), dayOf, minShift: N, start: 0 }), 3, 'an unlogged school day still breaks it');
  // Week picker: break weeks with nothing in them are skipped (no zero weeks).
  const w = weekChoices(at('2027-01-06', 12), { dayOf, count: 4, start: '2026-10-28' });
  eq(w, ['2027-01-04', '2026-12-14', '2026-12-07', '2026-11-30'], 'winter break weeks are skipped');
  const w2 = weekChoices(at('2027-01-06', 12), { dayOf, count: 4, start: '2026-10-28', has: (mon) => mon === '2026-12-28' });
  eq(w2, ['2027-01-04', '2026-12-28', '2026-12-14', '2026-12-07'], 'a break week with lab time stays');
  const w3 = weekChoices(at('2026-12-30', 12), { dayOf, count: 3, start: '2026-10-28' });
  eq(w3, ['2026-12-14', '2026-12-07', '2026-11-30'], 'during the break the newest school week comes first');
  eq(weekChoices(at('2026-11-25', 12), { dayOf, count: 2, start: '2026-10-28' }), ['2026-11-23', '2026-11-16'], 'Thanksgiving week stays (it has school days)');
  setTeamDays({ meet: ['2026-12-29'] });
  eq(weekChoices(at('2027-01-06', 12), { dayOf, count: 2, start: '2026-10-28' }), ['2027-01-04', '2026-12-28'], 'a break week with a meet day stays');
  reset();
  // Missing logs: the window covers the last two weeks of team days, so the break never pushes a shift out.
  eq(missingFrom('2027-01-04'), '2026-12-08', 'Jan 4: back to Dec 8 (10 team days with today)');
  eq(missingFrom('2026-12-11'), '2026-11-28', 'a normal week: 14 days back at least');
  const m = missingLogs({ shifts: [shift(P, '2026-12-18')], logs: [], now: at('2027-01-04', 12), dayOf, minShift: N, start: 0 });
  eq(m.map((x) => x.day), ['2026-12-18'], 'a shift from before the break is still missing on Jan 4');
}

// ---------- overdue and due days ----------
{
  reset();
  eq(isOverdue('2026-12-17', '2026-12-18'), true, 'due Thu, Fri: overdue');
  eq(isOverdue('2026-12-18', '2026-12-19'), false, 'due Fri, Saturday: due, not overdue');
  eq(isOverdue('2026-12-18', '2026-12-21'), false, 'due Fri, during break: not overdue');
  eq(isOverdue('2026-12-23', '2026-12-30'), false, 'due during break: not overdue during break');
  eq(isOverdue('2026-12-18', '2027-01-04'), true, 'first school day back: overdue');
  eq(isOverdue('2026-12-23', '2027-01-04'), true, 'due in the break, first day back: overdue');
  eq(isOverdue('2026-12-16', '2026-12-26'), true, 'already overdue before the break stays overdue');
  eq(isOverdue('2026-12-11', '2026-12-12'), false, 'due Fri, Saturday after: not overdue');
  eq(isOverdue('2026-12-11', '2026-12-14'), true, 'due Fri, Monday: overdue');
  eq(isOverdue('2026-11-24', '2026-11-27'), false, 'due Tue of Thanksgiving week, Friday: not overdue');
  eq(isOverdue('2026-11-24', '2026-11-30'), true, 'Monday after Thanksgiving: overdue');
  eq(isOverdue('2027-06-04', '2027-07-15'), false, 'due on the last day, summer: not overdue');
  eq(isOverdue('2027-06-04', '2027-08-25'), true, 'first day of 2027-28: overdue');
  eq(isOverdue('', '2027-08-25'), false, 'no due day: never');
  eq(isOverdue('2027-01-04', '2027-01-04'), false, 'due today: not overdue');
  setTeamDays({ meet: ['2026-12-22'] });
  eq(isOverdue('2026-12-18', '2026-12-22'), true, 'a meet day in the break: overdue that day');
  reset();
  // Groups and Today.
  const tasks = [
    { id: 'a', title: 'A', status: 'todo', assignees: [P], dueDate: '2026-12-18' },
    { id: 'b', title: 'B', status: 'todo', assignees: [P], dueDate: '2026-12-16' },
  ];
  eq(dueGroup('2026-12-18', '2026-12-23'), 'week', 'past due in a break shows as due this week');
  eq(dueGroup('2026-12-16', '2026-12-23'), 'overdue', 'already overdue before the break');
  const g = mineGroups(tasks, P, '2026-12-23');
  eq([g.overdue.map((t) => t.id), g.week.map((t) => t.id)], [['b'], ['a']], 'mineGroups over the break');
  eq(teamGroups(tasks, '2026-12-23')[0].overdue, 1, 'teamGroups counts only the real overdue one');
  const n = needsTask(tasks, P, '2026-12-23');
  eq([n.task.id, n.overdue], ['b', 1], 'needsTask: one overdue');
  eq(tasksFact(tasks, P, '2026-12-23'), '2, 1 overdue', 'tasksFact over the break');
  eq(tasksFact([tasks[0]], P, '2026-12-23'), '1, next due Dec 18', 'tasksFact: past due over the break says due');
  // Due-day reminders: none on a day off; on a team day, everything due up to the next team day.
  eq(dueReminderDays('2026-12-19'), [], 'no reminders on a Saturday');
  eq(dueReminderDays('2026-12-23'), [], 'no reminders in the break');
  eq(dueReminderDays('2026-12-10'), ['2026-12-11'], 'Thursday: tomorrow');
  eq(dueReminderDays('2026-12-11'), ['2026-12-12', '2026-12-13', '2026-12-14'], 'Friday: the weekend and Monday');
  eq(dueReminderDays('2026-12-18').at(-1), '2027-01-04', 'last day before the break: up to the first day back');
  eq(dueReminderDays('2026-12-18').length, 17, 'every day of the break');
  eq(dueReminderDays('2027-05-28').length, 21, 'before summer: three weeks at most');
  // The Monday plan.
  eq(planDue('2026-12-23', { manager: true }), false, 'no Monday plan on the Wednesday of winter break');
  eq(planDue('2026-12-21', { manager: true }), false, 'nor its Monday');
  eq(planDue('2027-01-04', { manager: true }), true, 'first day back');
  eq(planDue('2027-01-06', { manager: true }), true, 'Wednesday back');
  eq(planDue('2027-01-19', { manager: true }), true, 'MLK week: Tuesday is its first team day');
  eq(planDue('2027-01-21', { manager: true }), true, 'MLK week: Thursday is its third');
  eq(planDue('2027-01-22', { manager: true }), false, 'MLK week: Friday is its fourth');
  eq(planDue('2027-01-16', { manager: true }), false, 'never on a weekend');
  eq(planDue('2027-01-04', { manager: false }), false, 'managers only');
}

// ---------- the weekly recap ----------
{
  reset();
  const empty = { shifts: [], tasks: [], logs: [], runs: [], roster: [] };
  eq(recapQuiet(empty, '2026-12-21'), true, 'a break week with nothing in it stays quiet');
  eq(recapQuiet({ ...empty, shifts: [shift(P, '2026-12-22')] }, '2026-12-21'), false, 'a break week with lab time still posts');
  eq(recapQuiet(empty, '2026-12-14'), false, 'a school week posts');
  eq(compareWeek('2027-01-04'), '2026-12-14', 'first week back compares to the last school week');
  eq(compareWeek('2026-12-14'), '2026-12-07', 'a normal week compares to last week');
  const data = { ...empty, shifts: [shift(P, '2026-12-15', 16, 20), shift(P, '2027-01-05', 16, 18)], roster: [P] };
  const r = buildRecap(data, at('2027-01-10', 18), '2027-01-04');
  eq(r.vs.find((v) => v.id === 'hours').last, 4, 'first week back: hours compared with the week of Dec 14');
  eq(r.vsLabel, 'the week of Dec 14', 'and says which week');
  const r2 = buildRecap(data, at('2026-12-27', 18), '2026-12-21');
  eq(r2.vs.length, 0, 'a break week has no red minus numbers');
  ok(!/nobody clocked in/.test(r2.intro), 'and doesn’t say nobody clocked in');
}

// ---------- bingo's short weeks ----------
{
  reset();
  const card = (week, shifts, logs = []) => bingoCard(P, { shifts, logs }, { week, now: at(addDay(week, 6), 20) });
  const sq = (c, id) => c.squares.find((s) => s.id === id);
  const FULL = { days3: 3, days4: 4, logs3: 3 };
  const word = { days3: 'At the lab', days4: 'At the lab', logs3: 'Lab logs on' };
  // Every week of both school years: the day squares ask for at most the
  // week's team days (never fewer than 1; a week with none asks the full count).
  let short = null;
  let bad = 0;
  for (let w = '2026-08-24'; w <= '2028-06-05'; w = addDay(w, 7)) {
    const k = teamDaysInWeek(w);
    const c = card(w, []);
    for (const id of Object.keys(FULL)) {
      const s = sq(c, id);
      if (!s) continue;
      const need = k > 0 && k < FULL[id] ? k : FULL[id];
      if (s.label !== `${word[id]} ${need} ${need === 1 ? 'day' : 'days'}`) bad++;
      if (need < FULL[id] && id !== 'logs3' && !short) short = { w, id, need };
    }
  }
  eq(bad, 0, 'labels follow each week’s team days');
  ok(!!short, 'some short week has a day square');
  // On that short week, being there every team day fills it; one day fewer doesn't.
  const teamDays = days(short.w, addDay(short.w, 6)).filter(isTeamDay);
  eq(sq(card(short.w, teamDays.map((d) => shift(P, d))), short.id).done, true, `short week ${short.w}: every team day fills ${short.id}`);
  eq(sq(card(short.w, teamDays.slice(1).map((d) => shift(P, d))), short.id).done, false, 'one day fewer doesn’t');
  // A break week (no team days) keeps the full count: never easier than a school week.
  const ids = Object.keys(FULL);
  const brk = card('2026-12-21', [shift(P, '2026-12-22')]);
  for (const id of ids.filter((i) => cardSquares('2026-12-21').includes(i))) eq(sq(brk, id).done, false, `break week: ${id} still needs the full count`);
  // A full week is unchanged: two days don't fill a 3- or 4-day square.
  const full = card('2026-12-07', ['2026-12-07', '2026-12-08'].map((d) => shift(P, d)));
  for (const id of ids.filter((i) => cardSquares('2026-12-07').includes(i))) eq(sq(full, id).done, false, `full week: ${id} unchanged`);
}

// ---------- pets, Wrapped, the check-in ----------
{
  reset();
  // Last at the lab Thu Dec 17: on Jan 5 the school days away are Dec 18 and Jan 4.
  eq(schoolDaysAway(P, [shift(P, '2026-12-17')], at('2026-09-01', 12), at('2027-01-05', 9)), 2, 'break days never count as days away');
  setTeamDays({ off: ['2026-12-18'], meet: ['2026-12-22'] });
  eq(schoolDaysAway(P, [shift(P, '2026-12-17')], at('2026-09-01', 12), at('2027-01-05', 9)), 1, 'a school day marked off and a missed meet day don’t count');
  reset();
  const set = new Set(['2026-12-17', '2026-12-18', '2027-01-04', '2026-12-01', '2026-12-08', '2026-12-15']);
  const ls = longestStreaks(set, '2026-11-01', '2027-01-10');
  eq(ls.daily, 3, 'Wrapped: daily run across the break');
  eq(ls.weekly, 4, 'Wrapped: weekly run skips the break weeks');
  // Check-in on school days: overrides follow.
  const sch = { on: true, mode: 'school' };
  setTeamDays({ meet: ['2026-12-22'], off: ['2026-12-18'] });
  eq([scheduledOn(sch, '2026-12-22'), scheduledOn(sch, '2026-12-18')], [true, false], 'the school-day check-in follows team days');
  eq(nextSchoolDay('2026-12-17'), '2026-12-22', '"Not tomorrow" goes to the next team day');
  reset();
  eq(nextSchoolDay('2026-12-18'), '2027-01-04', 'and over the break');
}

// ---------- review round 1: milestone keys never move ----------
// One key per milestone level for a run that hasn't broken, however long it
// runs (review-c drift.mjs), whatever team management stores (cap.mjs), and
// the same keys as the old rule up to winter break (cmp.mjs).
const keysByLevel = (list) => {
  const m = new Map();
  for (const a of list) {
    const lv = `${a.kind}-${a.n}`;
    m.set(lv, new Set([...(m.get(lv) || []), a.key]));
  }
  return m;
};
const moving = (m) => [...m].filter(([, ks]) => ks.size > 1).map(([lv, ks]) => `${lv}: ${[...ks].join(', ')}`);
{
  // Three-plus years of perfect attendance (every weekday from the first
  // day of 2026-27 into 2029, and some weekends and break days too, which
  // add to the daily streak from Dec 28 2026): checked every day, one key
  // per level.
  reset();
  let wseed = 5;
  const wrand = () => ((wseed = (wseed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const all = days('2026-08-26', '2029-12-31').filter((d) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) || wrand() < 0.3);
  const sh = all.map((d) => shift(P, d));
  const seen = [];
  let i = 0;
  for (const today of days('2026-08-26', '2029-12-31')) {
    while (i < sh.length && all[i] <= today) i++;
    seen.push(...streakAwards(P, sh.slice(0, i), at(today, 20)));
  }
  const m = keysByLevel(seen);
  eq(moving(m), [], 'perfect attendance for three-plus years, weekends mixed in: one key per milestone level');
  eq(m.has('weekly-40') && m.has('daily-100'), true, 'and it reaches the top levels');
}
{
  // drift.mjs: one shift in every week that can break, from Sep 2025.
  reset();
  const sh = [];
  for (let w = '2025-09-01'; w <= '2030-12-30'; w = addDay(w, 7)) if (weekCanBreak(w)) sh.push(shift(P, addDay(w, 2)));
  const seen = [];
  for (let w = '2026-09-02'; w <= '2030-12-31'; w = addDay(w, 7)) {
    const now = at(w, 20);
    seen.push(...streakAwards(P, sh.filter((s) => s.start <= now), now).filter((a) => a.kind === 'weekly'));
  }
  eq(moving(keysByLevel(seen)), [], 'a weekly run longer than two years keeps one key per level (no 110-week window)');
}
{
  // cap.mjs: a run whose start depends on a day marked off keeps its key
  // however many days are stored after it, junk included.
  reset();
  const sh = days('2026-08-26', '2026-10-09').filter((d) => isSchoolDay(d) && d !== '2026-09-01').map((d) => shift(P, d));
  const now = at('2026-10-09', 19);
  setTeamDays({ meet: [], off: ['2026-09-01'] });
  const before = streakAwards(P, sh, now).map((a) => a.key);
  const more = days('2027-09-01', '2028-02-01');
  setTeamDays({ meet: ['9999-12-31'], off: ['2026-09-01', ...more] });
  eq(teamDaysOf().off.length, more.length + 1, 'every stored day is kept (no newest-120 cut)');
  eq(streakAwards(P, sh, now).map((a) => a.key), before, 'the run keeps its key with 150+ more days stored');
  eq(cleanTeamDays({ off: ['2026-09-01', ...more] }).off.length, more.length + 1, 'cleanTeamDays drops nothing');
  reset();
}
{
  // After the last school year we have (Jun 2, 2028): weekdays count,
  // weekends are off, as before the first.
  reset();
  const may = days('2028-05-01', '2028-06-02').filter(isSchoolDay).map((d) => shift(P, d));
  const r = streaksOf(P, [...may, shift(P, '2028-10-02')], at('2028-10-02', 19));
  eq([r.daily, r.weekly], [1, 1], 'a streak from May 2028 breaks over a Sep 2028 absence');
  eq(isOverdue('2028-06-10', '2028-09-01'), true, 'overdue after the last known year (plain weekdays)');
  eq(isOverdue('2028-06-09', '2028-06-10'), false, 'but not over a weekend');
  eq([canBreak('2028-09-04'), canBreak('2028-09-02'), isSchoolDay('2028-09-04')], [true, false, false], 'a weekday after it can break, a weekend can’t; still not a school day (Learn posts on school days only)');
  eq(lastTeamDay('2029-03-01'), '2029-03-01', 'lastTeamDay follows plain weekdays');
}
{
  // cmp.mjs: the same keys as the old rule (shared/streaks.js and
  // streakRewards.js before this batch) up to winter break.
  reset();
  const mon = (d) => addDay(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  const best = (list, n) => [...list].reverse().find(([x]) => n >= x) || null;
  const oldKeys = (set, today) => {
    let daily = set.has(today) && isSchoolDay(today) ? 1 : 0;
    let dStart = daily ? today : '';
    for (let d = addDay(today, -1), i = 0; i < 800; d = addDay(d, -1), i++) {
      if (!isSchoolDay(d)) continue;
      if (!set.has(d)) break;
      daily++;
      dStart = d;
    }
    const weeks = new Set([...set].map(mon));
    let weekly = weeks.has(mon(today)) ? 1 : 0;
    for (let w = addDay(mon(today), -7); weeks.has(w); w = addDay(w, -7)) weekly++;
    let w = mon(today);
    if (!weeks.has(w)) w = addDay(w, -7);
    while (weeks.has(addDay(w, -7))) w = addDay(w, -7);
    const out = [];
    const d = best(DAILY_MILESTONES, daily);
    if (d) out.push(`streak-daily-${d[0]}-rory-vale-${dStart}`);
    const k = best(WEEKLY_MILESTONES, weekly);
    if (k) out.push(`streak-weekly-${k[0]}-rory-vale-${w}`);
    return out;
  };
  let seed = 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let diff = 0;
  let example = '';
  for (let trial = 0; trial < 12; trial++) {
    const p = 0.4 + rnd() * 0.55;
    const list = days('2025-08-01', '2026-12-27').filter(() => rnd() < p);
    // To Dec 27: from Dec 28 weekend and break shifts add to the daily
    // streak (scripts/test-weekend-streak.mjs checks that move no start).
    for (const today of days('2026-08-20', '2026-12-27')) {
      const past = list.filter((d) => d <= today);
      const a = streakAwards(P, past.map((d) => shift(P, d)), at(today, 20)).map((x) => x.key);
      const b = oldKeys(new Set(past), today);
      if (a.join() !== b.join()) {
        diff++;
        example ||= `${today}: ${a.join()} | old: ${b.join()}`;
        break;
      }
    }
  }
  eq([diff, example], [0, ''], 'milestone keys match the old rule every day up to Dec 27 2026');
}

{
  // Reminder: the next school year must be in SCHOOL_YEARS before the last
  // one listed ends, or summer days already past would change and re-key
  // streaks (see the comment above SCHOOL_YEARS). Fails from 60 days before.
  const last = SCHOOL_YEARS[SCHOOL_YEARS.length - 1].last;
  const warn = new Date(`${last}T12:00:00Z`);
  warn.setUTCDate(warn.getUTCDate() - 60);
  const today = new Date().toISOString().slice(0, 10);
  ok(
    today < warn.toISOString().slice(0, 10),
    `the next school year after ${SCHOOL_YEARS[SCHOOL_YEARS.length - 1].name} is added to functions/shared/school.js before ${last}`
  );
}

done();
