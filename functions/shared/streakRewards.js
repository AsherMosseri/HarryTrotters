// Coins for streak milestones (3.0): a few coins when your daily streak
// (days in a row at the lab: school days, and from Dec 28 2026 any day with
// a shift, shared/streaks.js dayAdds) or weekly streak (weeks in a row)
// reaches a milestone. Paid by the server when a shift ends (functions/life.js),
// through awardCoins with source 'streak' and a one-time key per milestone
// per streak, so a streak pays each milestone once; a new streak (after one
// breaks) can earn them again. Only the highest milestone reached so far is
// paid, so turning this on doesn't pay out a long streak's whole history.
// The app and the server use this same file.

import { teamDay } from './coins.js';
import { dailyRun, shiftDays, weeklyRun } from './streaks.js';
import { nameKey } from './team.js';

// [streak length, coins]
export const DAILY_MILESTONES = [
  [5, 3],
  [10, 5],
  [20, 8],
  [40, 10],
  [60, 12],
  [100, 15],
];
export const WEEKLY_MILESTONES = [
  [4, 3],
  [8, 5],
  [12, 8],
  [16, 10],
  [26, 12],
  [40, 15],
];

// Where the current streaks started: the first day (daily) and the Monday
// of the first week (weekly) of the run, or '' with no streak. Days and
// weeks off (shared/streaks.js) are inside a run, never its start, so a
// streak keeps one start (and its milestones their one-time keys) across a
// weekend, a break or summer.
export function streakStarts(name, shifts, now = Date.now()) {
  const days = shiftDays(name, shifts, now);
  const today = teamDay(now);
  const d = dailyRun(days, today);
  const w = weeklyRun(days, today);
  return { daily: d.length, weekly: w.length, dailyStart: d.at(-1) || '', weeklyStart: w.at(-1) || '' };
}

const best = (list, n) => [...list].reverse().find(([at]) => n >= at) || null;

// The milestone awards due for this person right now (at most one daily and
// one weekly): [{ kind, n, amount, key, label }].
export function streakAwards(name, shifts, now = Date.now()) {
  const s = streakStarts(name, shifts, now);
  const pid = nameKey(name);
  const out = [];
  const d = best(DAILY_MILESTONES, s.daily);
  if (d)
    out.push({
      kind: 'daily',
      n: d[0],
      amount: d[1],
      key: `streak-daily-${d[0]}-${pid}-${s.dailyStart}`,
      label: `Streak: ${d[0]} days in a row`,
    });
  const w = best(WEEKLY_MILESTONES, s.weekly);
  if (w)
    out.push({
      kind: 'weekly',
      n: w[0],
      amount: w[1],
      key: `streak-weekly-${w[0]}-${pid}-${s.weeklyStart}`,
      label: `Streak: ${w[0]} weeks in a row`,
    });
  return out;
}
