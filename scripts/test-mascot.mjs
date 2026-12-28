// The team robot's energy (functions/shared/pets.js mascotState) counts only
// school days (functions/shared/school.js):
// - it judges the last 5 school days before today (plus today), so a weekend
//   doesn't drain it: Saturday, Sunday and Monday morning read the same;
// - what the team does on a weekend still helps;
// - over a break (winter break, Thanksgiving, summer) it's "on break": the
//   charge it had on the last school day, and no tips;
// - a long weekend isn't a break;
// - goals shrink when there are fewer than 5 school days to look back on;
// - robotFact (functions/shared/today.js) says so.
// Names are made up.
// Run: node scripts/test-mascot.mjs
import { checks } from './assert.mjs';
import { MASCOT_GOALS, mascotState, onSchoolBreak } from '../functions/shared/pets.js';
import { robotFact } from '../functions/shared/today.js';
import { isSchoolDay } from '../functions/shared/school.js';

const { eq, ok, done } = checks();
const H = 3600000;
// 'YYYY-MM-DD' at hh:00 in New York (EST, UTC-5, in Nov to Mar).
const at = (day, hh) => Date.parse(`${day}T00:00:00Z`) + (hh + 5) * H;
const days = (from, to) => {
  const out = [];
  for (let d = new Date(`${from}T12:00:00Z`); d <= new Date(`${to}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
};

const roster = ['Ada Lane', 'Ben Fox', 'Cy Moss', 'Dot Reed', 'Eli Park'];
// Ada, Ben and Cy come every school day from Nov 16 to Dec 18, 4 to 5:30 PM.
// Dot comes on Mondays only (a weekly streak, no daily one). Eli never comes.
const shifts = [];
for (const d of days('2026-11-16', '2026-12-18').filter(isSchoolDay)) {
  for (const p of roster.slice(0, 3)) shifts.push({ person: p, start: at(d, 16), end: at(d, 17.5) });
  if (new Date(`${d}T12:00:00Z`).getUTCDay() === 1) shifts.push({ person: 'Dot Reed', start: at(d, 16), end: at(d, 17) });
}
// One task done each school day, one lab log from each of the three.
const tasks = days('2026-11-16', '2026-12-18')
  .filter(isSchoolDay)
  .map((d, i) => ({ id: `t${i}`, status: 'done', completedAt: at(d, 17) }));
const logs = days('2026-11-16', '2026-12-18')
  .filter(isSchoolDay)
  .flatMap((d) => roster.slice(0, 3).map((p) => ({ person: p, day: d })));
// Only what has happened by `now`.
const state = (now, extra = {}) =>
  mascotState({ shifts: (extra.shifts || shifts).filter((s) => s.start < now), tasks: tasks.filter((t) => t.completedAt < now), logs, roster, now });
const sig = (m) => m.parts.map((p) => `${p.key}:${p.have}/${p.goal}`).join(' ');

// ---- a normal weekend ----
const fri = state(at('2026-12-04', 20));
const sat = state(at('2026-12-05', 12));
const sun = state(at('2026-12-06', 22));
const monAm = state(at('2026-12-07', 7));
eq(sat.energy, sun.energy, 'Sunday night has the same energy as Saturday');
eq(sat.energy, monAm.energy, 'Monday morning has the same energy as Saturday');
eq(sig(sat), sig(monAm), 'the same numbers from Saturday to Monday morning');
eq(sat.energy, fri.energy, 'the weekend keeps Friday night’s charge');
eq(sat.onBreak, false, 'a weekend is not a break');
eq(sat.schoolDays, 5, 'judges 5 school days');
eq(sat.parts.find((p) => p.key === 'hours').goal, MASCOT_GOALS.hours, 'full hours goal on a normal week');
// 3 people x 1.5 h x 5 school days = 22.5 h, plus Dot's Monday hour.
eq(sat.parts.find((p) => p.key === 'hours').have, 23.5, 'lab hours over the last 5 school days');
eq(sat.parts.find((p) => p.key === 'tasks').have, 5, 'tasks over the last 5 school days');
eq(sat.parts.find((p) => p.key === 'logs').have, 15, 'logs over the last 5 school days');
eq(sat.parts.find((p) => p.key === 'streaks').have, 4, 'Ada, Ben, Cy (daily) and Dot (weekly) on a streak');
ok(sat.tips.length > 0, 'tips on a weekend when something is short');
// A school-day morning, before anyone is at the lab, keeps last night's charge.
eq(state(at('2026-12-08', 7)).energy, state(at('2026-12-07', 22)).energy, 'Tuesday morning keeps Monday night’s charge');

// Weekend work still helps.
const extra = [...shifts, { person: 'Eli Park', start: at('2026-12-05', 10), end: at('2026-12-05', 12) }];
const satWorked = state(at('2026-12-05', 14), { shifts: extra });
eq(satWorked.parts.find((p) => p.key === 'hours').have, 25.5, 'a Saturday shift counts');
ok(satWorked.energy > sat.energy, 'and lifts the energy');

// ---- winter break (Dec 19 to Jan 3) ----
const lastDay = state(at('2026-12-18', 21));
for (const d of ['2026-12-19', '2026-12-23', '2026-12-28', '2027-01-01', '2027-01-03']) {
  const m = state(at(d, 12));
  eq(m.onBreak, true, `${d} is on break`);
  eq(m.tips, [], `${d}: no tips on break`);
  eq(m.energy, lastDay.energy, `${d}: keeps the charge from the last school day`);
}
// Dot's weekly streak ended with the break, but it still counts here.
eq(state(at('2027-01-01', 12)).parts.find((p) => p.key === 'streaks').have, 4, 'streaks as of the last school day over the break');
ok(lastDay.energy >= 70, 'a good last week before the break is a happy robot');
eq(state(at('2027-01-01', 12)).mood, lastDay.mood, 'the same mood all break');
// Back at school: the robot looks at the 5 school days before (Dec 7 to 11: the week
// after was exams, which don't count here; test-exam-weeks.mjs).
const back = state(at('2027-01-04', 7));
eq(back.onBreak, false, 'January 4 is a school day');
eq(back.energy, lastDay.energy, 'the first morning back has the charge from before the break');

// ---- what counts as a break ----
eq(onSchoolBreak('2026-11-25'), true, 'Thanksgiving (Wed to Sun) is a break');
eq(onSchoolBreak('2026-09-07'), false, 'Labor Day weekend is not a break');
eq(onSchoolBreak('2027-01-18'), false, 'the MLK long weekend (Fri to Mon) is not a break');
eq(onSchoolBreak('2027-03-25'), true, 'spring break');
eq(onSchoolBreak('2027-07-01'), true, 'summer');
eq(onSchoolBreak('2026-12-09'), false, 'a school day is not a break');
eq(onSchoolBreak('2026-12-05'), false, 'a plain Saturday is not a break');

// ---- the start of the school year: fewer school days, smaller goals ----
const day2 = mascotState({ now: at('2026-08-27', 12) - 4 * H });
eq(day2.schoolDays, 2, 'two school days so far (Aug 26 and today)');
eq(
  day2.parts.map((p) => p.goal),
  [10, 2, 4, 2],
  'goals scaled to 2 of 5 school days',
);
const summer = mascotState({ now: at('2026-08-20', 12) - 4 * H });
eq(summer.onBreak, true, 'before the school year is a break');
eq(summer.tips, [], 'no tips before the school year');

// ---- robotFact ----
eq(robotFact({ mood: 'happy', energy: 82, onBreak: true }), 'On break, 82%', 'robot on break');
eq(robotFact({ mood: 'ok', energy: 55 }), 'Running fine, 55%', 'robot ok, not on break');

done();
