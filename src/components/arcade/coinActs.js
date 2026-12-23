// The Arcade's coin actions (4.0): Daily bonus, Work, Beg and Rob, each a
// tile in the header that opens its own sheet (CoinActs.jsx). This file is
// the plain math those screens show: the daily streak calendar's days, a
// cooldown ring's fill and the clock lines. It only reads what the bank doc
// already has (daily: { day, streak }, cooldowns) and never decides a
// result: the play function does (functions/shared/casino.js), and the
// sheets show what it answered.
//
// Days are team days, 'YYYY-MM-DD' (functions/shared/coins.js teamDay).
import { dailyAmount } from '../../../functions/shared/casino.js';
import { nextMidnight } from '../../../functions/shared/coins.js';

const DAY = 86400000;
const parts = (day) => String(day || '').split('-').map(Number);
const utc = (day) => {
  const [y, m, d] = parts(day);
  return Date.UTC(y, (m || 1) - 1, d || 1);
};
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// A day n days after (or before, n < 0) another: month and year ends included.
export const addDays = (day, n) => {
  const [y, m, d] = parts(day);
  return iso(Date.UTC(y, (m || 1) - 1, (d || 1) + n));
};
// Whole days from a to b (b later: positive).
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
// 0 Sunday … 6 Saturday.
export const weekdayOf = (day) => new Date(utc(day)).getUTCDay();
export const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (day) => MONTHS[(parts(day)[1] || 1) - 1];
export const dayNum = (day) => parts(day)[2] || 0;

// Where the streak stands today, from the bank doc's daily ({ day, streak }:
// the last claim and the streak it made). today and yesterday: the same team
// days the server compares (casino.js daily: yesterday is teamDay(now - 24 h)).
//   done      today's bonus is claimed
//   streak    days in a row so far, today's included when done (0: none going)
//   next      the streak number today's claim makes (done: tomorrow's)
//   claimed   the days in the streak that are claimed, oldest first (only
//             what daily.day and daily.streak say: consecutive days ending on
//             the last claim)
//   broken    a streak that ended (a day was missed): { streak, last }
//   pay       what the next claim pays (today's, or tomorrow's when done)
export function streakView(daily, today, yesterday = addDays(today, -1)) {
  const last = daily?.day || '';
  const s = Math.max(0, Math.floor(Number(daily?.streak) || 0));
  const done = !!last && last === today;
  const alive = done || (!!last && last === yesterday);
  const kept = alive ? Math.max(1, s) : 0;
  const claimed = Array.from({ length: kept }, (_, i) => addDays(last, i - kept + 1));
  const next = done ? kept + 1 : alive ? kept + 1 : 1;
  const broken = !alive && last && s > 0 ? { streak: s, last } : null;
  return { today, done, streak: kept, next, claimed, broken, pay: dailyAmount(next), todayPay: done ? dailyAmount(kept) : dailyAmount(next) };
}

// The streak number (and pay) a day gets if every day from now on is claimed.
// null for a day before today that isn't in the streak.
export function dayPlan(view, day) {
  const k = daysBetween(view.today, day);
  if (view.claimed.includes(day)) {
    const n = view.claimed.indexOf(day) + 1;
    return { n, pay: dailyAmount(n) };
  }
  if (k < 0) return null;
  // Today not claimed yet: today is `next`; done: tomorrow is `next`.
  const n = view.done ? view.next + k - 1 : view.next + k;
  return { n, pay: dailyAmount(n) };
}

// One square of the calendar: kind is
//   'stamped'  claimed, in the streak (today's too, once claimed)
//   'today'    today, not claimed yet
//   'next'     the next day to claim (tomorrow, when today is done)
//   'future'   later days, with what they'd pay
//   'past'     an earlier day that isn't in the streak (missed, or before it)
function square(view, day) {
  const plan = dayPlan(view, day);
  const isToday = day === view.today;
  const stamped = view.claimed.includes(day);
  const kind = stamped ? 'stamped' : isToday ? 'today' : !plan ? 'past' : view.done && day === addDays(view.today, 1) ? 'next' : 'future';
  return { day, kind, today: isToday, n: plan?.n || 0, pay: plan?.pay || 0 };
}

// A week strip of len days with today in it: up to `back` streak days before
// today (fewer when the streak is shorter, so a new streak starts at the
// left), then today and the days after it.
export function weekStrip(view, len = 7, back = 3) {
  const before = view.claimed.filter((d) => d < view.today).length;
  const start = addDays(view.today, -Math.min(before, back, len - 1));
  return Array.from({ length: len }, (_, i) => square(view, addDays(start, i)));
}

// The month around today as weeks of seven (Sunday first), for wider
// screens. Days outside the month are null.
export function monthGrid(view) {
  const [y, m] = parts(view.today);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const days = daysBetween(first, `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`);
  const lead = weekdayOf(first);
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => square(view, addDays(first, i)))];
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// How long until the team day starts over (and today's bonus is claimable
// again): ms from now to the next team midnight.
export const resetIn = (today, now) => Math.max(0, nextMidnight(today) - now);

// A cooldown ring's fill, 0 (just started) to 1 (ready).
export const ringFill = (wait, total) => (!(total > 0) || !(wait > 0) ? 1 : Math.min(1, Math.max(0, 1 - wait / total)));

// A wait said short: "45 min", "2 h 5 min", "1 h"; under a minute: "1 min".
// A number and its unit never wrap apart (no-break spaces).
const NB = '\u00a0';
export const clockText = (ms) => {
  const min = Math.max(1, Math.ceil(ms / 60000));
  if (min < 60) return `${min}${NB}min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h}${NB}h ${min % 60}${NB}min` : `${h}${NB}h`;
};
// The same, shorter, for a tile: "45 min", "2h 5m", "3h".
export const shortClock = (ms) => {
  const min = Math.max(1, Math.ceil(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h}h ${min % 60}m` : `${h}h`;
};
