// Daily and weekly goals: three goals a day picked from a small pool (the
// same three for a person all day, different people get different ones),
// and two for the week. Each pays once, from the server, when it sees the
// real thing happen (functions/goals.js: a task someone else gave you marked
// done, an ended lab shift). Demo mode runs the same checks. Coins come
// through awardCoins ('goal', with a one-time key), under its daily cap and
// the ceiling. Team management can switch goals off in Controls ('goals').

import { teamDay, teamWeek } from './coins.js';

// need: { tasks, minutes } reached that day (or week).
export const DAILY_GOALS = [
  { id: 'task1', text: 'Finish a task', need: { tasks: 1 }, coins: 10 },
  { id: 'task2', text: 'Finish 2 tasks', need: { tasks: 2 }, coins: 15 },
  { id: 'lab30', text: '30 minutes at the lab', need: { minutes: 30 }, coins: 10 },
  { id: 'lab60', text: 'An hour at the lab', need: { minutes: 60 }, coins: 15 },
  { id: 'lab120', text: '2 hours at the lab', need: { minutes: 120 }, coins: 20 },
  { id: 'both', text: 'Finish a task and spend 30 minutes at the lab', need: { tasks: 1, minutes: 30 }, coins: 15 },
];
export const WEEKLY_GOALS = [
  { id: 'wtasks5', text: 'Finish 5 tasks this week', need: { tasks: 5 }, coins: 30 },
  { id: 'wlab4h', text: '4 hours at the lab this week', need: { minutes: 240 }, coins: 30 },
];
export const DAILY_PICK = 3;
// The most one shift adds (a forgotten clock-out doesn't finish a week's goal).
export const SHIFT_MAX_MIN = 12 * 60;

// A small, steady hash: the same person and day always pick the same goals.
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
// Today's three for a person (key: their nameKey), in pool order.
export function dailyGoals(key, day) {
  const order = DAILY_GOALS.map((g) => ({ g, r: hash(`${key}|${day}|${g.id}`) })).sort((a, b) => a.r - b.r);
  const ids = new Set(order.slice(0, DAILY_PICK).map((x) => x.g.id));
  return DAILY_GOALS.filter((g) => ids.has(g.id));
}

// Progress from a goals doc ({ tasks: [ids], shifts: { id: minutes } }).
export function progressOf(doc) {
  const tasks = new Set(doc?.tasks || []).size;
  const minutes = Object.values(doc?.shifts || {}).reduce((t, m) => t + Math.max(0, Math.min(SHIFT_MAX_MIN, Number(m) || 0)), 0);
  return { tasks, minutes };
}
export const reached = (goal, p) => Object.entries(goal.need).every(([k, v]) => (p[k] || 0) >= v);
// Each goal with how far along it is: { ...goal, part (0 to 1), left
// ('1 more task', '20 more minutes', or ''), done, paid }.
export function goalRows(goals, doc) {
  const p = progressOf(doc);
  const paid = new Set(doc?.paid || []);
  return goals.map((g) => {
    const needs = Object.entries(g.need);
    const part = needs.reduce((t, [k, v]) => t + Math.min(1, (p[k] || 0) / v), 0) / needs.length;
    const left = needs
      .map(([k, v]) => {
        const n = Math.max(0, v - (p[k] || 0));
        if (!n) return '';
        return k === 'tasks' ? `${n} more task${n === 1 ? '' : 's'}` : `${n} more minute${n === 1 ? '' : 's'}`;
      })
      .filter(Boolean)
      .join(', ');
    return { ...g, part, left, done: reached(g, p), paid: paid.has(g.id) };
  });
}

// Doc ids (goals/{id}): one per person per day, one per person per week.
export const dayDocId = (key, day) => `${key}_${day}`;
export const weekDocId = (key, mon) => `${key}_w${mon}`;
export const goalKey = (key, span, id) => `goal-${key}-${span}-${id}`;

// A goals doc after a finished task or an ended shift (only what changed).
export function withTask(doc, taskId) {
  const tasks = doc?.tasks || [];
  return tasks.includes(taskId) ? null : { tasks: [...tasks, taskId].slice(-200) };
}
export function withShift(doc, shiftId, minutes) {
  const m = Math.max(0, Math.min(SHIFT_MAX_MIN, Math.floor(minutes)));
  if ((doc?.shifts || {})[shiftId] === m) return null;
  return { shifts: { ...(doc?.shifts || {}), [shiftId]: m } };
}

// Which goals now pay: reached and not paid yet.
export function newlyReached(goals, doc) {
  const p = progressOf(doc);
  const paid = new Set(doc?.paid || []);
  return goals.filter((g) => !paid.has(g.id) && reached(g, p));
}

// The day and week a shift counts for: the day it started. Only today's or
// yesterday's (a shift added or changed later doesn't reach back).
export function shiftSpan(start, now) {
  const day = teamDay(start);
  const today = teamDay(now);
  const yesterday = teamDay(now - 86400000);
  if (day !== today && day !== yesterday) return null;
  return { day, mon: teamWeek(start) };
}
export const todaySpan = (now) => ({ day: teamDay(now), mon: teamWeek(now) });
