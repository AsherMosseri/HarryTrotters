// Weekend and break shifts add to the daily streak (shared/streaks.js
// WEEKEND_ADDS_FROM, Asher's "count weekend shifts too"), without moving the
// start of any run that may already have paid a streak milestone:
// - before Dec 19 2026 the rule is the one before (only school days and meet
//   days add), so every daily key up to then is the same as the old rule's,
//   and a run that started before Dec 19 keeps its start on any later day;
// - a Saturday shift (Jan 9 2027) adds a day and pays the 5-day milestone
//   sooner, once, with the same key afterwards;
// - a meet day on a Saturday counts once, not twice;
// - missing a weekend or break day still never breaks a streak.
// Names are made up; "now" is always fixed.
// Run: node scripts/test-weekend-streak.mjs
import { checks } from './assert.mjs';
import { canAdd, canBreak, setTeamDays } from '../functions/shared/school.js';
import { addDay, dailyRun, shiftDays, streaksOf, WEEKEND_ADDS_FROM } from '../functions/shared/streaks.js';
import { streakAwards, DAILY_MILESTONES } from '../functions/shared/streakRewards.js';
import { longestStreaks } from '../functions/shared/wrapped.js';

const { eq, done } = checks();
const H = 3600000;
const edt = (day) => (day >= '2026-11-01' && day < '2027-03-14') || (day >= '2025-11-02' && day < '2026-03-08') ? 5 : 4;
const at = (day, hh) => Date.parse(`${day}T00:00:00Z`) + (hh + edt(day)) * H;
const P = 'Sky Arden';
const shift = (day, from = 16, to = 17.5) => ({ person: P, start: at(day, from), end: at(day, to) });
const days = (from, to) => {
  const out = [];
  for (let d = from; d <= to; d = addDay(d, 1)) out.push(d);
  return out;
};
const dailyKeys = (list) => list.filter((a) => a.kind === 'daily').map((a) => a.key);

// The rule before this change: only canAdd days add (school days, meet days).
function oldDailyRun(set, today) {
  const out = [];
  if (!set.size) return out;
  const first = [...set].reduce((a, b) => (b < a ? b : a));
  if (canAdd(today) && set.has(today)) out.push(today);
  for (let d = addDay(today, -1); d >= first; d = addDay(d, -1)) {
    if (set.has(d)) {
      if (canAdd(d)) out.push(d);
    } else if (canBreak(d)) break;
  }
  return out;
}
const best = (n) => [...DAILY_MILESTONES].reverse().find(([x]) => n >= x) || null;
const oldKey = (set, today) => {
  const run = oldDailyRun(set, today);
  const b = best(run.length);
  return b ? [`streak-daily-${b[0]}-sky-arden-${run.at(-1)}`] : [];
};

eq(WEEKEND_ADDS_FROM, '2026-12-19', 'weekend and break shifts add from the first day of winter break');

{
  // Random histories (weekends and breaks included) from Aug 2025 to Dec 18
  // 2026: the same daily keys as the old rule every day.
  setTeamDays(null);
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let diff = 0;
  let example = '';
  for (let trial = 0; trial < 25 && !example; trial++) {
    const p = 0.45 + rnd() * 0.5;
    const list = days('2025-08-01', '2026-12-18').filter(() => rnd() < p);
    for (const today of days('2026-08-26', '2026-12-18')) {
      const past = list.filter((d) => d <= today);
      const a = dailyKeys(streakAwards(P, past.map((d) => shift(d)), at(today, 20)));
      const b = oldKey(new Set(past), today);
      if (a.join() !== b.join()) {
        diff++;
        example = `${today}: ${a.join()} | old: ${b.join()}`;
        break;
      }
    }
  }
  eq([diff, example], [0, ''], 'daily keys match the old rule every day up to Dec 18 2026');
}

{
  // Histories that go on into 2027: whenever the old rule's run started
  // before Dec 19, the new run starts on the same day (so its milestones keep
  // their keys); only runs starting on or after Dec 19 can start earlier.
  setTeamDays(null);
  let seed = 9;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let moved = 0;
  let example = '';
  let checked = 0;
  for (let trial = 0; trial < 30; trial++) {
    const p = 0.5 + rnd() * 0.45;
    const list = days('2026-07-01', '2027-03-31').filter(() => rnd() < p);
    const all = new Set(list);
    for (const today of days('2026-12-19', '2027-03-31')) {
      const set = new Set([...all].filter((d) => d <= today));
      const was = oldDailyRun(set, today);
      if (!was.length || was.at(-1) >= '2026-12-19') continue;
      checked++;
      const now = dailyRun(shiftDays(P, [...set].map((d) => shift(d)), at(today, 20)), today);
      if (now.at(-1) !== was.at(-1)) {
        moved++;
        example ||= `${today}: ${now.at(-1)} vs ${was.at(-1)}`;
      }
    }
  }
  eq([moved, example], [0, ''], `a run that started before Dec 19 keeps its start on every later day (${checked} checked)`);
  eq(checked > 300, true, `and plenty of such runs were checked (${checked})`);
}

{
  // Why a run starting from Dec 19 on can't have paid already: under the old
  // rule nothing adds from Dec 19 to Jan 3 (winter break) unless team
  // management sets a meet day, so the old run is empty or starts before
  // Dec 19 on every one of those days, however many break shifts there are.
  setTeamDays(null);
  let seed = 21;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let started = 0;
  for (let trial = 0; trial < 30; trial++) {
    const set = new Set(days('2026-11-01', '2027-01-03').filter(() => rnd() < 0.8));
    for (const today of days('2026-12-19', '2027-01-03')) {
      const was = oldDailyRun(new Set([...set].filter((d) => d <= today)), today);
      if (was.some((d) => d >= '2026-12-19')) started++;
    }
  }
  eq(started, 0, 'the old rule adds no day from Dec 19 to Jan 3 (no meet days)');
}

{
  // Tue Jan 5 to Fri Jan 8 2027, then Saturday Jan 9: 5 days on Saturday
  // (the old rule got there on Monday).
  setTeamDays(null);
  const s = ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09'].map((d) => shift(d));
  eq(streaksOf(P, s, at('2027-01-09', 18)).daily, 5, 'the Saturday shift adds a day');
  eq(streaksOf(P, s, at('2027-01-09', 18)).today, true, 'and today (Saturday) counts');
  eq(oldDailyRun(new Set(['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09']), '2027-01-09').length, 4, '(the old rule: 4)');
  eq(dailyKeys(streakAwards(P, s, at('2027-01-08', 20))), [], 'Friday Jan 8: 4 days, no milestone yet');
  eq(dailyKeys(streakAwards(P, s, at('2027-01-09', 18))), ['streak-daily-5-sky-arden-2027-01-05'], 'Saturday: the 5-day milestone, keyed from Tuesday');
  // Later days, more shifts: always the same key for the 5-day level.
  const more = [...s, ...['2027-01-11', '2027-01-12', '2027-01-13'].map((d) => shift(d))];
  const keys = new Set();
  for (const d of days('2027-01-09', '2027-01-15')) for (const k of dailyKeys(streakAwards(P, more.filter((x) => x.start <= at(d, 20)), at(d, 20)))) keys.add(k);
  eq([...keys], ['streak-daily-5-sky-arden-2027-01-05'], 'one 5-day key all week (pays once)');
  eq(streaksOf(P, more, at('2027-01-13', 18)).daily, 8, 'Tue–Fri, Sat, Mon–Wed: 8');
  // Missing a weekend or break day still never breaks it.
  eq(streaksOf(P, s.slice(0, 4), at('2027-01-11', 8)).daily, 4, 'no weekend shift: still 4 on Monday morning');
  eq(streaksOf(P, s, at('2027-01-11', 8)).daily, 5, 'with it: 5 on Monday morning');
  // A meet day on a Saturday counts once.
  setTeamDays({ meet: ['2027-01-09'], off: [] });
  eq(streaksOf(P, s, at('2027-01-09', 18)).daily, 5, 'a meet Saturday counts once, not twice');
  setTeamDays(null);
}

{
  // Before the cutoff a weekend shift still doesn't add (the old rule).
  setTeamDays(null);
  const s = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-12'].map((d) => shift(d));
  eq(streaksOf(P, s, at('2026-12-17', 18)).daily, 4, 'Sat Dec 12 2026 (before Dec 19) doesn’t add');
  // Winter break shifts (from Dec 19) add, and the run keeps its start from before the break.
  const b = [...days('2026-12-14', '2026-12-18'), '2026-12-19', '2026-12-22', '2026-12-28'].map((d) => shift(d));
  const r = streaksOf(P, b, at('2026-12-28', 18));
  eq(r.daily, 8, 'Dec 14–18 plus three break shifts: 8');
  eq(dailyKeys(streakAwards(P, b, at('2026-12-28', 18))), ['streak-daily-5-sky-arden-2026-12-14'], 'keyed from Dec 14 as before');
}

{
  // Wrapped's longest daily streak follows the same rule.
  setTeamDays(null);
  const set = new Set(['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2026-12-12', '2026-12-14']);
  eq(longestStreaks(set, '2026-12-01', '2027-01-31').daily, 5, 'Wrapped: the Saturday counts after Dec 19 (5), not before');
}

done();
