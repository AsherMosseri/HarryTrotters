// The Arcade's coin actions (4.0, arcade/coinActs.js): the daily streak
// calendar's day math (month and year ends, a missed day, a claim done
// today), what each future day pays, the week strip and month grid, the
// cooldown ring and the clock lines. Nothing here decides a result: these
// only read the bank doc's daily { day, streak } and cooldowns.
// Run: node scripts/test-coinacts.mjs
import { checks } from './assert.mjs';
import { addDays, clockText, shortClock, dayPlan, daysBetween, monthGrid, resetIn, ringFill, streakView, weekStrip, weekdayOf } from '../src/components/arcade/coinActs.js';
import { DAILY_COINS, daily, dailyAmount } from '../functions/shared/casino.js';
import { teamDay, teamMidnight } from '../functions/shared/coins.js';

const { eq, ok, done } = checks();

// ---------- day math ----------
eq(addDays('2026-12-22', 1), '2026-12-23', 'the next day');
eq(addDays('2026-12-31', 1), '2027-01-01', 'over the year end');
eq(addDays('2027-01-01', -1), '2026-12-31', 'back over the year end');
eq(addDays('2026-11-30', 1), '2026-12-01', 'over a month end');
eq(addDays('2028-02-28', 1), '2028-02-29', 'a leap day');
eq(addDays('2027-02-28', 1), '2027-03-01', 'no leap day in 2027');
eq(addDays('2026-03-08', 1), '2026-03-09', 'over the spring clock change');
eq(daysBetween('2026-12-30', '2027-01-02'), 3, 'days between, over the year end');
eq(daysBetween('2027-01-02', '2026-12-30'), -3, 'days between, backwards');
eq(weekdayOf('2026-12-22'), 2, '2026-12-22 is a Tuesday');

// ---------- where the streak stands ----------
const T = '2026-12-22';
const Y = '2026-12-21';
{
  const v = streakView({ day: Y, streak: 4 }, T, Y);
  eq([v.done, v.streak, v.next, v.pay, v.broken], [false, 4, 5, dailyAmount(5), null], 'claimed yesterday: 4 going, today makes 5');
  eq(v.claimed, ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'], 'the four claimed days end yesterday');
  // The same streak number the server would give.
  eq(daily({ daily: { day: Y, streak: 4 } }, T, Y).card.streak, v.next, 'today’s number matches casino.js daily');
}
{
  const v = streakView({ day: T, streak: 6 }, T, Y);
  eq([v.done, v.streak, v.next, v.todayPay, v.pay], [true, 6, 7, dailyAmount(6), dailyAmount(7)], 'done today: 6 days, tomorrow makes 7');
  eq(v.claimed.at(-1), T, 'today is stamped');
  eq(v.claimed[0], '2026-12-17', 'the streak started 5 days ago');
  eq(dayPlan(v, addDays(T, 1)), { n: 7, pay: dailyAmount(7) }, 'tomorrow pays for day 7');
}
{
  // A missed day: the last claim was two days ago.
  const v = streakView({ day: '2026-12-20', streak: 9 }, T, Y);
  eq([v.done, v.streak, v.next, v.pay], [false, 0, 1, DAILY_COINS.base], 'a missed day: starts over at day 1');
  eq(v.broken, { streak: 9, last: '2026-12-20' }, 'the streak that ended is kept to say so kindly');
  eq(v.claimed, [], 'nothing stamped');
  eq(daily({ daily: { day: '2026-12-20', streak: 9 } }, T, Y).card.streak, 1, 'the server agrees: day 1');
}
{
  const v = streakView(undefined, T, Y);
  eq([v.done, v.streak, v.next, v.broken], [false, 0, 1, null], 'never claimed: day 1, nothing broken');
  const v2 = streakView({}, T, Y);
  eq(v2.next, 1, 'an empty daily: day 1');
}
{
  // Over the year end: claimed on Dec 31, it's Jan 1.
  const v = streakView({ day: '2026-12-31', streak: 3 }, '2027-01-01', '2026-12-31');
  eq(v.claimed, ['2026-12-29', '2026-12-30', '2026-12-31'], 'claimed days over the year end');
  eq(v.next, 4, 'Jan 1 makes day 4');
}
{
  // Over a month end, done today (Dec 1), started in November.
  const v = streakView({ day: '2026-12-01', streak: 3 }, '2026-12-01', '2026-11-30');
  eq(v.claimed, ['2026-11-29', '2026-11-30', '2026-12-01'], 'claimed days over a month end');
}
{
  // A streak past the most it pays: still 15.
  const v = streakView({ day: Y, streak: 30 }, T, Y);
  eq(v.pay, DAILY_COINS.max, 'a long streak pays the most, 15');
  eq(dayPlan(v, addDays(T, 5)).pay, DAILY_COINS.max, 'and keeps paying 15');
}

// ---------- what each day pays ----------
{
  const v = streakView({ day: Y, streak: 1 }, T, Y);
  eq([0, 1, 2, 3].map((k) => dayPlan(v, addDays(T, k)).pay), [6, 7, 8, 9], 'today and the next days pay 6, 7, 8, 9');
  eq(dayPlan(v, addDays(T, -3)), null, 'a day before the streak: nothing');
  eq(dayPlan(v, Y), { n: 1, pay: 5 }, 'yesterday was day 1: 5');
  const fresh = streakView(null, T, Y);
  eq(Array.from({ length: 12 }, (_, k) => dayPlan(fresh, addDays(T, k)).pay), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 15], 'a new streak: 5 up to 15, then 15');
}

// ---------- the week strip ----------
{
  const v = streakView({ day: Y, streak: 2 }, T, Y);
  const w = weekStrip(v);
  eq(w.length, 7, 'seven days');
  eq(w.map((s) => s.kind), ['stamped', 'stamped', 'today', 'future', 'future', 'future', 'future'], 'two stamped, today, then what’s ahead');
  eq(w[2].day, T, 'today is third');
  eq(w.map((s) => s.pay), [5, 6, 7, 8, 9, 10, 11], 'each square’s pay');
}
{
  const v = streakView({ day: Y, streak: 12 }, T, Y);
  const w = weekStrip(v);
  eq(w.map((s) => s.kind), ['stamped', 'stamped', 'stamped', 'today', 'future', 'future', 'future'], 'a long streak shows the last three days');
  eq(w[0].n, 10, 'the first square is day 10');
}
{
  const v = streakView({ day: T, streak: 1 }, T, Y);
  const w = weekStrip(v);
  eq(w.map((s) => s.kind), ['stamped', 'next', 'future', 'future', 'future', 'future', 'future'], 'done on day 1: today stamped, tomorrow next');
  eq(w[0].today, true, 'today is marked as today');
  eq(w[1].pay, 6, 'tomorrow pays 6');
}
{
  const v = streakView({ day: '2026-12-19', streak: 5 }, T, Y);
  const w = weekStrip(v);
  eq(w[0].kind, 'today', 'missed a day: the strip starts on today (day 1)');
  eq(w[0].pay, 5, 'day 1 pays 5');
}
{
  // Over the year end.
  const v = streakView({ day: '2026-12-30', streak: 4 }, '2026-12-31', '2026-12-30');
  eq(weekStrip(v).map((s) => s.day), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'], 'the strip runs into January');
}

// ---------- the month grid ----------
{
  const v = streakView({ day: '2026-12-02', streak: 3 }, '2026-12-03', '2026-12-02');
  const g = monthGrid(v);
  ok(g.every((wk) => wk.length === 7), 'weeks of seven');
  const cells = g.flat().filter(Boolean);
  eq(cells.length, 31, 'December has 31 days');
  eq(g[0].findIndex(Boolean), 2, 'December 1, 2026 is a Tuesday (third column)');
  eq(cells.filter((c) => c.kind === 'stamped').map((c) => c.day), ['2026-12-01', '2026-12-02'], 'the streak days in this month are stamped (Nov 30 is outside it)');
  eq(cells.find((c) => c.today).kind, 'today', 'today, not claimed yet');
  eq(cells.find((c) => c.day === '2026-12-03').pay, 8, 'today makes day 4: 8');
}
{
  const v = streakView(null, '2028-02-10', '2028-02-09');
  eq(monthGrid(v).flat().filter(Boolean).length, 29, 'February 2028 has 29 days');
  eq(monthGrid(v).flat().filter((c) => c?.kind === 'past').length, 9, 'the days before today are past');
}

// ---------- the team day reset, rings and clocks ----------
{
  const now = Date.UTC(2026, 11, 22, 20, 0); // 3 PM in New York
  const day = teamDay(now);
  eq(day, '2026-12-22', 'team day');
  eq(resetIn(day, now), teamMidnight('2026-12-23') - now, 'resets at the next team midnight');
  eq(resetIn(day, now), 9 * 3600000, '9 hours from 3 PM');
}
eq(ringFill(0, 900000), 1, 'no wait: full ring');
eq(ringFill(900000, 900000), 0, 'just started: empty ring');
eq(ringFill(450000, 900000), 0.5, 'half way');
eq(ringFill(5, 0), 1, 'no cooldown: full');
const clock = (ms) => clockText(ms).replace(/\u00a0/g, '~');
eq(clock(30000), '1~min', 'under a minute says 1 min (a no-break space before the unit)');
eq(clock(45 * 60000), '45~min', 'minutes');
eq(clock(120 * 60000), '2~h', 'whole hours');
eq(clock(125 * 60000), '2~h 5~min', 'hours and minutes');
eq([shortClock(30000), shortClock(45 * 60000), shortClock(180 * 60000), shortClock(125 * 60000)], ['1 min', '45 min', '3h', '2h 5m'], 'the short clock (tiles)');

done();
