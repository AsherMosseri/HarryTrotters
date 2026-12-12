// Daily and weekly goals (functions/shared/goals.js): which three a person
// gets today, progress from the goals doc, paying each once, and which
// shifts count. The server (functions/goals.js) and demo mode share these.
// Run: node scripts/test-goals.mjs
import * as G from '../functions/shared/goals.js';
import { AWARD_CAPS } from '../functions/shared/coins.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const NOW = Date.UTC(2026, 11, 10, 17);

const a = G.dailyGoals('maya-cohen', '2026-12-10');
eq(a.length, 3, 'three goals a day');
eq(new Set(a.map((g) => g.id)).size, 3, 'all different');
eq(G.dailyGoals('maya-cohen', '2026-12-10').map((g) => g.id), a.map((g) => g.id), 'the same three all day');
const days = new Set(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'].map((d) => G.dailyGoals('maya-cohen', d).map((g) => g.id).join()));
eq(days.size > 1, true, 'they change from day to day');
const people = new Set(['maya-cohen', 'sam-lee', 'ana-ruiz', 'ben-ota'].map((k) => G.dailyGoals(k, '2026-12-10').map((g) => g.id).join()));
eq(people.size > 1, true, 'people get different ones');

// Progress and paying once.
let doc = {};
doc = { ...doc, ...G.withTask(doc, 't1') };
eq(G.withTask(doc, 't1'), null, 'the same task again changes nothing');
doc = { ...doc, ...G.withShift(doc, 's1', 45.7) };
eq(G.progressOf(doc), { tasks: 1, minutes: 45 }, 'one task, 45 minutes');
eq(G.withShift(doc, 's1', 45), null, 'the same shift again changes nothing');
doc = { ...doc, ...G.withShift(doc, 's1', 50) };
eq(G.progressOf(doc).minutes, 50, 'an edited shift counts its new length, once');
doc = { ...doc, ...G.withShift(doc, 's2', 60 * 30) };
eq(G.progressOf(doc).minutes, 50 + 12 * 60, 'one shift counts 12 hours at most');
const pool = G.DAILY_GOALS;
const reached = G.newlyReached(pool, { tasks: ['t1'], shifts: { s1: 40 } }).map((g) => g.id);
eq(reached, ['task1', 'lab30', 'both'], 'reached: a task, 30 minutes, both');
eq(G.newlyReached(pool, { tasks: ['t1'], shifts: { s1: 40 }, paid: ['task1', 'lab30', 'both'] }).length, 0, 'already paid: nothing again');
const rows = G.goalRows([pool[1], pool[5]], { tasks: ['t1'], shifts: { s1: 10 } });
eq([rows[0].left, rows[0].part, rows[0].done], ['1 more task', 0.5, false], 'Finish 2 tasks: halfway');
eq(rows[1].left, '20 more minutes', 'both: the minutes left');
eq(G.goalRows(G.WEEKLY_GOALS, { tasks: [1, 2, 3, 4, 5], paid: ['wtasks5'] })[0].paid, true, 'weekly: paid');

// Which shifts count.
eq(G.shiftSpan(NOW - 3600000, NOW), { day: '2026-12-10', mon: '2026-12-07' }, 'a shift today');
eq(G.shiftSpan(NOW - 86400000, NOW)?.day, '2026-12-09', 'yesterday’s still counts');
eq(G.shiftSpan(NOW - 3 * 86400000, NOW), null, 'older ones don’t reach back');
eq(G.goalKey('maya-cohen', '2026-12-10', 'task1'), 'goal-maya-cohen-2026-12-10-task1', 'one-time key per person, day and goal');

// The daily cap covers the most a day can pay.
const most = Math.max(...[...Array(200)].map((_, i) => G.dailyGoals(`p${i}`, '2026-12-10').reduce((t, g) => t + g.coins, 0)));
eq(most + G.WEEKLY_GOALS.reduce((t, g) => t + g.coins, 0) <= AWARD_CAPS.goal, true, `the cap (${AWARD_CAPS.goal}) fits 3 goals and both weekly ones`);

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
