// Season stats for the Shifts page and Today: team hours, tasks finished, and
// practice runs logged, for the season, this week, and last week. Weeks are
// the team's (New York), Monday to Sunday. Hours are added up like
// everywhere else (shared/hours.js): one person's overlapping shifts count once.

import { teamDay, teamMidnight } from './coins.js';
import { msByPerson } from './hours.js';
import { addDay, weekStart } from './streaks.js';

const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : 0);
const sum = (m) => [...m.values()].reduce((t, x) => t + x, 0);

// { hours, tasks, runs }, each { season, week, last, soFar } (hours in ms).
// last is all of last week; soFar is last week up to the same weekday and time
// as now (the fair thing to hold this week against, while this week is still
// going). shifts: under current names. runs: the match log ({ type, date }).
export function seasonStats({ shifts = [], tasks = [], runs = [], now = Date.now() }) {
  const today = teamDay(now);
  const monday = weekStart(today);
  const weekFrom = teamMidnight(monday);
  const lastFrom = teamMidnight(addDay(monday, -7));
  // The same moment of last week: as far into it as now is into this one.
  const cut = Math.min(weekFrom, lastFrom + Math.max(0, now - weekFrom));
  const inWeek = (ms) => ms >= weekFrom;
  const inLast = (ms) => ms >= lastFrom && ms < weekFrom;
  const inSoFar = (ms) => ms >= lastFrom && ms < cut;
  // Shifts that started last week by then, counted only up to then.
  const upToCut = shifts.filter((s) => Number.isFinite(s.start) && inSoFar(s.start)).map((s) => ({ ...s, end: Math.min(s.end ?? now, cut) }));

  const hours = {
    season: sum(msByPerson(shifts, now)),
    week: sum(msByPerson(shifts, now, (s) => inWeek(s.start))),
    last: sum(msByPerson(shifts, now, (s) => inLast(s.start))),
    soFar: sum(msByPerson(upToCut, cut)),
  };

  const done = tasks.filter((t) => t.status === 'done' && !t.deletedAt).map((t) => toMs(t.completedAt));
  const taskStats = { season: done.length, week: done.filter(inWeek).length, last: done.filter(inLast).length, soFar: done.filter(inSoFar).length };

  // A run without a type is a practice run (the match log's default). Runs
  // have a day, not a time: last week's so far is up to the same weekday.
  const practice = runs.filter((r) => (r.type || 'practice') === 'practice').map((r) => r.date || '');
  const lastMonday = addDay(monday, -7);
  const sameDay = addDay(today, -7);
  const runStats = {
    season: practice.length,
    week: practice.filter((d) => d >= monday).length,
    last: practice.filter((d) => d >= lastMonday && d < monday).length,
    soFar: practice.filter((d) => d >= lastMonday && d <= sameDay).length,
  };

  return { hours, tasks: taskStats, runs: runStats };
}

// Against last week up to now (seasonStats' soFar): "up 8 from same time last
// week", "down 2 from same time last week", "same as this time last week".
// diff in the same units as the numbers shown.
export const SAME_TIME = 'same time last week';
export function versusLastWeek(diff) {
  if (!diff) return 'same as this time last week';
  return `${diff > 0 ? 'up' : 'down'} ${Math.abs(diff)} from ${SAME_TIME}`;
}
