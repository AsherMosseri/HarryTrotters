// Shift streaks, the same on profiles, the lab log's "nice work" screen, and
// anything on the server that wants them. Days and weeks are the team's
// (New York), weeks start on Monday.
//
// weekly: weeks in a row with at least one shift. A week with no school
// (winter and spring break, summer) never breaks it; a shift in one still
// adds a week.
// daily: school days in a row with at least one shift (shared/school.js).
// Days without school (weekends, holidays, breaks, summer) never break the
// daily streak, and a shift on one doesn't add to it.
// Team management's day changes (school.js canBreak, canAdd) can only help:
// a meet day adds when you come and breaks nothing when you don't, and a
// school day marked off breaks nothing.
// The current week (or school day) counts once it has a shift; until then the
// streak still stands from before, since there's time left to keep it going.
// None of this ever lowers a streak the old rules (calendar weeks, school
// days) gave: it only stops days and weeks off from breaking them.

import { teamDay } from './coins.js';
import { canAdd, canBreak, weekCanBreak } from './school.js';

export const addDay = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// The Monday of a day's week ('YYYY-MM-DD').
export const weekStart = (day) => addDay(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));

// The team days someone had a shift on. A shift that runs past midnight
// counts for both days. shifts: under current names (rename first).
export function shiftDays(name, shifts, now = Date.now()) {
  const days = new Set();
  for (const s of shifts) {
    if (s.person !== name || !Number.isFinite(s.start)) continue;
    const last = teamDay(Math.max(s.start, s.end ?? now));
    for (let d = teamDay(s.start), i = 0; d <= last && i < 3; d = addDay(d, 1), i++) days.add(d);
  }
  return days;
}

// The run of days behind a daily streak, newest first: the days it counted
// (canAdd days with a shift), walking back from today and skipping days that
// can't break it, until a day that can (canBreak) had no shift. Today counts
// only once it has a shift. The walk has no calendar window: it ends where
// the run breaks or, at the latest, at the person's first shift (nothing
// before it can add), so a long run's first day, and with it the one-time key
// of each streak milestone (streakRewards.js), never moves while it lasts.
export function dailyRun(days, today) {
  const out = [];
  if (!days.size) return out;
  const first = [...days].reduce((a, b) => (b < a ? b : a));
  if (canAdd(today) && days.has(today)) out.push(today);
  for (let d = addDay(today, -1); d >= first; d = addDay(d, -1)) {
    if (days.has(d)) {
      if (canAdd(d)) out.push(d);
    } else if (canBreak(d)) break;
  }
  return out;
}

// The weeks behind a weekly streak (Mondays), newest first: weeks with a
// shift, skipping weeks that can't break it (no school), until one that can
// had none. This week counts only once it has a shift. Like dailyRun, no
// calendar window: it ends where the run breaks or at the first shift's week.
export function weeklyRun(days, today) {
  const weeks = new Set([...days].map(weekStart));
  const thisWeek = weekStart(today);
  const out = weeks.has(thisWeek) ? [thisWeek] : [];
  if (!weeks.size) return out;
  const first = [...weeks].reduce((a, b) => (b < a ? b : a));
  for (let w = addDay(thisWeek, -7); w >= first; w = addDay(w, -7)) {
    if (weeks.has(w)) out.push(w);
    else if (weekCanBreak(w)) break;
  }
  return out;
}

// { daily, weekly, today, thisWeek }: the two streaks, and whether today
// (a school day) and this week already count.
export function streaksOf(name, shifts, now = Date.now()) {
  const days = shiftDays(name, shifts, now);
  const today = teamDay(now);
  const d = dailyRun(days, today);
  const w = weeklyRun(days, today);
  return { daily: d.length, weekly: w.length, today: d[0] === today, thisWeek: w[0] === weekStart(today) };
}

// "3 school days", "1 week"
export const streakLabel = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;

// Short lines for the lab log's "nice work" screen, e.g.
// ["4 school days in a row at the lab", "6 weeks in a row"]. Empty when
// there's no streak worth a line.
export function streakLines({ daily, weekly }) {
  const out = [];
  if (daily > 1) out.push(`${streakLabel(daily, 'school day')} in a row at the lab`);
  if (weekly > 1) out.push(`${streakLabel(weekly, 'week')} in a row`);
  return out;
}
