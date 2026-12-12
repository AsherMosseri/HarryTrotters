// The owner's Usage page: who uses the app and what for, from data the app
// already keeps (no new tracking). The server (functions/usage.js) and demo
// mode collect the same kinds of events and summarize them here:
//   chat     a message in a channel or DM (not #arcade)
//   arcade   a message or game card in #arcade
//   tasks    a day someone opened, moved or commented on tasks (labTouches)
//   shifts   a lab shift started
//   lablogs  a lab log written
//   market   something bought in the Market
//   scouting a scouting entry
// An event is { name, feature, day } (a team day, 'YYYY-MM-DD') or with `at`
// (ms) instead of day. Only the team's people count (bots and old names left
// out). Counts only: what anyone wrote is never read into the summary.

import { teamDay, teamWeek } from './coins.js';

export const USAGE_FEATURES = [
  ['chat', 'Chat'],
  ['arcade', '#arcade games'],
  ['tasks', 'Tasks'],
  ['shifts', 'Lab shifts'],
  ['lablogs', 'Lab logs'],
  ['market', 'Market'],
  ['scouting', 'Scouting'],
];
export const USAGE_WEEKS = 10;
// The cache on the server is good for this long.
export const USAGE_TTL = 10 * 60000;

const DAY = 86400000;
const addDays = (day, n) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);

// The first team day counted: the Monday USAGE_WEEKS - 1 weeks before this week's.
export function usageFrom(now, weeks = USAGE_WEEKS) {
  return addDays(teamWeek(now), -7 * (weeks - 1));
}

// Went quiet: active on 3 or more days in the 14 before last, and on a third
// of that (or fewer) in the last 14.
export const wentQuiet = (recent, prior) => prior >= 3 && recent <= Math.floor(prior / 3);

// The summary: { from, today, days: [{ day, active }], weeks: [{ mon, active,
// features: { id: count } }], features: [{ id, label, weeks: [count], people:
// [count] }], people: [{ name, last, recent, prior, quiet, top }] }.
// people: the team's names now; rename: an old name to the current one.
export function buildUsage(events, { now = Date.now(), people = [], rename = (n) => n, weeks = USAGE_WEEKS } = {}) {
  const today = teamDay(now);
  const from = usageFrom(now, weeks);
  const team = new Set(people);
  const dayList = [];
  for (let d = from; d <= today; d = addDays(d, 1)) dayList.push(d);
  const monList = Array.from({ length: weeks }, (_, i) => addDays(from, 7 * i));
  const ids = USAGE_FEATURES.map(([id]) => id);
  // name -> day -> feature -> count
  const by = new Map();
  for (const e of events || []) {
    if (!e || !ids.includes(e.feature)) continue;
    const name = rename(e.name || '');
    if (!team.has(name)) continue;
    const day = e.day || (Number.isFinite(e.at) ? teamDay(e.at) : '');
    if (!day || day < from || day > today) continue;
    if (!by.has(name)) by.set(name, new Map());
    const days = by.get(name);
    if (!days.has(day)) days.set(day, {});
    const f = days.get(day);
    f[e.feature] = (f[e.feature] || 0) + (e.n || 1);
  }
  const activeOn = (day) => [...by.values()].filter((d) => d.has(day)).length;
  const days = dayList.map((day) => ({ day, active: activeOn(day) }));
  const weekOf = (day) => monList.filter((m) => m <= day).pop();
  const weekRows = monList.map((mon) => {
    const end = addDays(mon, 6);
    const who = new Set();
    const features = Object.fromEntries(ids.map((id) => [id, 0]));
    const users = Object.fromEntries(ids.map((id) => [id, new Set()]));
    for (const [name, d] of by)
      for (const [day, f] of d) {
        if (day < mon || day > end) continue;
        who.add(name);
        for (const [id, n] of Object.entries(f)) {
          features[id] += n;
          users[id].add(name);
        }
      }
    return { mon, active: who.size, features, users: Object.fromEntries(ids.map((id) => [id, users[id].size])) };
  });
  const features = USAGE_FEATURES.map(([id, label]) => ({
    id,
    label,
    weeks: weekRows.map((w) => w.features[id]),
    people: weekRows.map((w) => w.users[id]),
  }));
  // Per person: the last day they did anything, and active days in the last
  // 14 days against the 14 before.
  const recentFrom = addDays(today, -13);
  const priorFrom = addDays(today, -27);
  const rows = people.map((name) => {
    const d = by.get(name) || new Map();
    const list = [...d.keys()].sort();
    const recent = list.filter((x) => x >= recentFrom).length;
    const prior = list.filter((x) => x >= priorFrom && x < recentFrom).length;
    const totals = {};
    for (const f of d.values()) for (const [id, n] of Object.entries(f)) totals[id] = (totals[id] || 0) + n;
    const top = Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([id]) => id);
    return { name, last: list.length ? list[list.length - 1] : null, recent, prior, quiet: wentQuiet(recent, prior), top };
  });
  rows.sort((a, b) => Number(b.quiet) - Number(a.quiet) || (b.last || '').localeCompare(a.last || '') || a.name.localeCompare(b.name));
  return {
    from,
    today,
    days,
    weeks: weekRows.map(({ mon, active, features: f }) => ({ mon, active, features: f })),
    features,
    people: rows,
    weekOfToday: weekOf(today),
  };
}
