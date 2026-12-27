// Weekend and break shifts add to the daily streak (shared/streaks.js
// WEEKEND_ADDS_FROM, Asher's "count weekend shifts too"), without moving the
// start of any run that may already have paid a streak milestone. The
// cutoff, Dec 28 2026, is the day after the deploy (Sun Dec 27):
// - before Dec 28 the rule is the one before (only school days and meet days
//   add), so every daily key up to then is the same as the old rule's, and a
//   run that started before Dec 28 keeps its start on any later day;
// - the old rule, whatever meet days are set, can't pay a key starting on or
//   after Dec 28 before Jan 1, so every key it paid before the deploy starts
//   before the cutoff (including the review's case: meet days Dec 21–26);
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
const CUT = '2026-12-28';
const wd = (d) => new Date(`${d}T12:00:00Z`).getUTCDay();
// Random team days: meet days anywhere in winter break (Dec 19 – Jan 3) and
// a few over the year, and a few school days marked off.
const randomTeamDays = (rnd, breakOdds = 0.4) => ({
  meet: [...days('2026-12-19', '2027-01-03').filter(() => rnd() < breakOdds), ...days('2026-08-26', '2027-03-31').filter((d) => (wd(d) === 0 || wd(d) === 6) && rnd() < 0.03)],
  off: days('2026-08-26', '2027-03-31').filter((d) => wd(d) % 6 && rnd() < 0.02),
});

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

eq(WEEKEND_ADDS_FROM, CUT, 'weekend and break shifts add from Dec 28 2026, the day after the deploy');

{
  // Random histories (weekends and breaks included) from Aug 2025 to Dec 27
  // 2026, with and without random meet days: the same daily keys as the old
  // rule every day.
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let diff = 0;
  let example = '';
  for (let trial = 0; trial < 30 && !example; trial++) {
    setTeamDays(trial % 2 ? randomTeamDays(rnd) : null);
    const p = 0.45 + rnd() * 0.5;
    const list = days('2025-08-01', '2026-12-27').filter(() => rnd() < p);
    for (const today of days('2026-08-26', '2026-12-27')) {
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
  setTeamDays(null);
  eq([diff, example], [0, ''], 'daily keys match the old rule every day up to Dec 27 2026 (random meet days too)');
}

{
  // Histories that go on into 2027, with and without random meet days:
  // whenever the old rule's run started before Dec 28, the new run starts on
  // the same day (so its milestones keep their keys); only runs starting on
  // or after Dec 28 can start earlier.
  let seed = 9;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let moved = 0;
  let example = '';
  let checked = 0;
  for (let trial = 0; trial < 40; trial++) {
    setTeamDays(trial % 2 ? randomTeamDays(rnd) : null);
    const p = 0.5 + rnd() * 0.45;
    const list = days('2026-07-01', '2027-03-31').filter(() => rnd() < p);
    const all = new Set(list);
    for (const today of days('2026-12-19', '2027-03-31')) {
      const set = new Set([...all].filter((d) => d <= today));
      const was = oldDailyRun(set, today);
      if (!was.length || was.at(-1) >= CUT) continue;
      checked++;
      const now = dailyRun(shiftDays(P, [...set].map((d) => shift(d)), at(today, 20)), today);
      if (now.at(-1) !== was.at(-1)) {
        moved++;
        example ||= `${today}: ${now.at(-1)} vs ${was.at(-1)}`;
      }
    }
  }
  setTeamDays(null);
  eq([moved, example], [0, ''], `a run that started before Dec 28 keeps its start on every later day (${checked} checked)`);
  eq(checked > 500, true, `and plenty of such runs were checked (${checked})`);
}

{
  // Why a run starting on or after Dec 28 can't have paid before the deploy:
  // the old rule needs five adding days for the first milestone, so with ANY
  // meet days (random ones in the break, up to every day of it) no daily key
  // starting on or after Dec 28 is payable on or before Dec 31.
  let seed = 21;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let late = 0;
  let example = '';
  let keyed = 0;
  for (let trial = 0; trial < 200; trial++) {
    const td = trial === 0 ? { meet: days('2026-12-19', '2027-01-03'), off: [] } : randomTeamDays(rnd, rnd());
    setTeamDays(td);
    const set = new Set(days('2026-11-01', '2027-01-03').filter(() => trial === 0 || rnd() < 0.85));
    for (const today of days('2026-12-19', '2026-12-31')) {
      const k = oldKey(new Set([...set].filter((d) => d <= today)), today);
      if (k.length) keyed++;
      if (k.some((x) => x.slice(-10) >= CUT)) {
        late++;
        example ||= `${today}: ${k.join()} meet ${td.meet.filter((d) => d >= '2026-12-19' && d <= '2027-01-03').join(' ')}`;
      }
    }
  }
  setTeamDays(null);
  eq([late, example], [0, ''], 'with any meet days, the old rule pays no daily key starting on or after Dec 28 by Dec 31');
  eq(keyed > 500, true, `(and it did pay keys starting earlier: ${keyed} checked)`);
}

{
  // The review's case: meet days Dec 21, 22, 23, 24 and 26; shifts Dec 16,
  // 17, Sat Dec 19 and all five meet days, none on Fri Dec 18. The old code
  // (live until the deploy) pays the 5-day milestone on Dec 26, keyed Dec 21.
  // The new rule keeps that start on every day through March 2027, so it
  // never pays it again.
  setTeamDays({ meet: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26'], off: [] });
  const hist = ['2026-12-16', '2026-12-17', '2026-12-19', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26'];
  eq(oldKey(new Set(hist), '2026-12-26'), ['streak-daily-5-sky-arden-2026-12-21'], 'the old code pays it on Dec 26, keyed Dec 21');
  eq(dailyKeys(streakAwards(P, hist.map((d) => shift(d)), at('2026-12-26', 20))), ['streak-daily-5-sky-arden-2026-12-21'], 'the new code gives the same key that day');
  // Then shifts on every school day to the end of March 2027, and on some
  // break days and weekends.
  let seed = 4;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const more = [...hist, ...days('2026-12-27', '2027-03-31').filter((d) => canBreak(d) || rnd() < 0.5)];
  const starts = new Set();
  let longest = 0;
  for (const today of days('2026-12-26', '2027-03-31')) {
    const set = new Set(more.filter((d) => d <= today));
    const run = dailyRun(shiftDays(P, [...set].map((d) => shift(d)), at(today, 20)), today);
    if (run.length) starts.add(run.at(-1));
    longest = Math.max(longest, run.length);
  }
  eq([...starts], ['2026-12-21'], 'the run keeps its Dec 21 start every day through Mar 2027');
  eq(longest > 60, true, `and it kept going (${longest} days)`);
  setTeamDays(null);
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
  // Before the cutoff a weekend or break shift still doesn't add (the old rule).
  setTeamDays(null);
  const s = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-12'].map((d) => shift(d));
  eq(streaksOf(P, s, at('2026-12-17', 18)).daily, 4, 'Sat Dec 12 2026 (before Dec 28) doesn’t add');
  const early = [...days('2026-12-14', '2026-12-18'), '2026-12-19', '2026-12-22'].map((d) => shift(d));
  eq(streaksOf(P, early, at('2026-12-22', 18)).daily, 5, 'break shifts Dec 19 and 22 (before Dec 28) don’t add');
  // Winter break shifts from Dec 28 on (Dec 28 – Jan 3 is still break) add,
  // and the run keeps its start from before the break.
  const b = [...days('2026-12-14', '2026-12-18'), '2026-12-28', '2026-12-30', '2027-01-02'].map((d) => shift(d));
  eq(streaksOf(P, b, at('2027-01-02', 18)).daily, 8, 'Dec 14–18 plus three break shifts from Dec 28: 8');
  eq(dailyKeys(streakAwards(P, b, at('2027-01-02', 18))), ['streak-daily-5-sky-arden-2026-12-14'], 'keyed from Dec 14 as before');
}

{
  // Wrapped's longest daily streak follows the same rule.
  setTeamDays(null);
  const set = new Set(['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2026-12-12', '2026-12-14']);
  eq(longestStreaks(set, '2026-12-01', '2027-01-31').daily, 5, 'Wrapped: the Saturday counts after Dec 28 (5), not before');
}

done();
