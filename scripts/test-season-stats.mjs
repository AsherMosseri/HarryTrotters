// The team's week against last week (functions/shared/stats.js): this week so
// far is held against last week up to the same weekday and time ("same time
// last week"), not all of last week. Run: node scripts/test-season-stats.mjs
import { checks } from './assert.mjs';
import { seasonStats, versusLastWeek } from '../functions/shared/stats.js';
import { teamMidnight } from '../functions/shared/coins.js';

const { eq, ok, done } = checks();
const H = 3600000;
// Wednesday Dec 16, 2026, 3 PM in New York (the team's time). Monday is Dec 14.
const at = (day, hour) => teamMidnight(day) + hour * H;
const NOW = at('2026-12-16', 15);
const shift = (person, day, from, to) => ({ person, start: at(day, from), end: to == null ? null : at(day, to) });

const shifts = [
  // This week: 2 h Monday, 1 h Wednesday morning.
  shift('A', '2026-12-14', 15, 17),
  shift('B', '2026-12-16', 9, 10),
  // Last week up to Wednesday 3 PM: 3 h Monday, and Wednesday 2–4 PM counts its first hour.
  shift('A', '2026-12-07', 15, 18),
  shift('B', '2026-12-09', 14, 16),
  // Last week after that: Thursday and Saturday (in "last", not in "so far").
  shift('A', '2026-12-10', 15, 19),
  shift('C', '2026-12-12', 9, 15),
];
const s = seasonStats({ shifts, now: NOW });
eq(s.hours.week / H, 3, 'this week: 3 h so far');
eq(s.hours.last / H, 3 + 2 + 4 + 6, 'last week: all of it');
eq(s.hours.soFar / H, 3 + 1, 'same time last week: up to Wednesday 3 PM, a shift running past it counts up to then');
ok(s.hours.soFar <= s.hours.last, 'so far is never more than all of last week');

// A shift that was still running a week ago (no end) counts up to the cut, not to now.
const open = seasonStats({ shifts: [{ person: 'D', start: at('2026-12-09', 14), end: null }], now: NOW });
eq(open.hours.soFar / H, 1, 'an open shift last week counts only up to the same time');

// Monday just after midnight: nothing of last week counts yet.
const early = seasonStats({ shifts, now: at('2026-12-14', 0) + 60000 });
eq(early.hours.soFar, 0, 'right at the start of the week: nothing to compare yet');

// Sunday night: last week so far is (nearly) all of last week.
const late = seasonStats({ shifts, now: at('2026-12-20', 23.9) });
eq(late.hours.soFar, late.hours.last, 'at the end of the week: same time last week is all of it');

// Tasks: by when they were finished.
const task = (day, hour) => ({ status: 'done', completedAt: at(day, hour) });
const t = seasonStats({ tasks: [task('2026-12-15', 10), task('2026-12-08', 10), task('2026-12-09', 16), task('2026-12-11', 9), { status: 'done', completedAt: at('2026-12-08', 9), deletedAt: 1 }, { status: 'todo' }], now: NOW });
eq([t.tasks.week, t.tasks.last, t.tasks.soFar], [1, 3, 1], 'tasks: this week, last week, and last week by Wednesday 3 PM');

// Practice runs have a day: so far is up to the same weekday.
const runs = [{ date: '2026-12-15' }, { date: '2026-12-07' }, { date: '2026-12-09' }, { date: '2026-12-10' }, { date: '2026-12-09', type: 'match' }];
const r = seasonStats({ runs, now: NOW });
eq([r.runs.week, r.runs.last, r.runs.soFar], [1, 3, 2], 'runs: up to last Wednesday, matches left out');

eq(versusLastWeek(2), 'up 2 from same time last week', 'more than last week');
eq(versusLastWeek(-1.5), 'down 1.5 from same time last week', 'less');
eq(versusLastWeek(0), 'same as this time last week', 'the same');
done();
