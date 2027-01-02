// Hours with the app open (4.0), for your own Season Wrapped and nobody
// else's. Each device adds up the minutes the app is open and in use
// (src/appTime.js) and sends its totals for the last days through the wrapped
// function, which keeps them in appTime/{person}: no rule reaches that, so the
// app can't read or write it, and nobody sees anyone's but their own.
//
//   appTime/{personId}   { name, days: { 'YYYY-MM-DD': { [device]: minutes } } }
//
// A device sends what a day adds up to so far, not what it added, so sending
// twice (or an answer that got lost) never counts anything twice.
import { addDay } from './streaks.js';

export const DAY_MAX = 24 * 60; // minutes
export const KEEP_DAYS = 14; // a device that was away can still send this far back
export const DEVICE_RE = /^[a-z0-9]{8}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// What a device sent, checked: { 'YYYY-MM-DD': minutes }, only recent days.
// A day ahead is fine: a clock can be a little off around midnight.
export function cleanDays(raw, today) {
  const from = addDay(today, -KEEP_DAYS);
  const to = addDay(today, 1);
  const out = {};
  for (const [day, v] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 40)) {
    const n = Math.floor(Number(v));
    if (DAY_RE.test(day) && day >= from && day <= to && n > 0) out[day] = Math.min(DAY_MAX, n);
  }
  return out;
}

// The saved days with a device's totals in them (never lower than they were),
// or null when that changes nothing.
export function mergeDays(saved = {}, dev, sent) {
  const out = { ...saved };
  let changed = false;
  for (const [day, n] of Object.entries(sent)) {
    if (n <= (Number(out[day]?.[dev]) || 0)) continue;
    out[day] = { ...out[day], [dev]: n };
    changed = true;
  }
  return changed ? out : null;
}

// A person's time from one day to another, in ms. Every device counts, but a
// day is never more than a day.
export function appMs(days = {}, from, to) {
  let min = 0;
  for (const [day, devs] of Object.entries(days || {})) {
    if (day < from || day > to) continue;
    min += Math.min(DAY_MAX, Object.values(devs || {}).reduce((t, n) => t + (Number(n) || 0), 0));
  }
  return min * 60000;
}

// Nothing was counted before January 2027, so that season's is its second half.
export const appTimeLabel = (sid) => (String(sid) === '2026' ? 'Semester 2' : 'This season');

// What it says about you, by hours.
export const APP_LINES = [
  [300, 'Do you live here? You owe rent.'],
  [100, 'Your other apps filed a missing person report.'],
  [40, 'The horse knows you by name.'],
  [10, 'That’s a part time job. You were not paid.'],
  [1, 'Just visiting. Respect.'],
  [0, 'Did you get lost on the way to another app?'],
];
export const appLine = (ms) => APP_LINES.find(([h]) => ms >= h * 3600000)[1];
