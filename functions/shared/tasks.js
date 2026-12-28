// 4.0's easier Tasks: the pure parts, shared by the app, demo mode and the
// server (no imports from the app, so node tests run them as they are).
//
//   parseQuickAdd   "Fix intake jam @Leonard fri" → title, people, due day
//   dueChoices      the Today / Tomorrow / Fri / Next week chips
//   mineGroups      your open tasks: Overdue, This week, Later (+ Done this week)
//   teamGroups      everyone's open tasks, by person, overdue counted
//   undoDone        the patch that puts a task back the way it was before Done
//   suggestMilestone "Before League Meet 2", from the next competition
//   doneTodayText   Trotbot's "Done today: …" line in #general
//   milestoneShout  Trotbot's line when a milestone is finished
//   shortNames      first names, with a last initial when two people share one
//   taskUsageEvents tasks made and finished, milestones made (the Usage page)
//
// Days are 'YYYY-MM-DD' strings and are only ever compared or counted by the
// calendar (no clocks, no time zones): pass `today` in. Overdue goes by the
// school calendar (shared/school.js isOverdue): nothing turns overdue over a
// weekend, a day off or a break, and due dates never move.

import { teamDay } from './coins.js';
import { isOverdue, isTeamDay, nextTeamDay } from './school.js';

const DAY = 86400000;
const toUTC = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day, n) => fromUTC(toUTC(day) + n * DAY);
export const daysFrom = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);
// 0 = Monday … 6 = Sunday.
const weekdayOf = (day) => (new Date(toUTC(day)).getUTCDay() + 6) % 7;
export const mondayOf = (day) => addDays(day, -weekdayOf(day));
const isRealDay = (y, m, d) => {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const pad = (n) => String(n).padStart(2, '0');
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : 0);

// ---------- due day chips ----------
// [{ id, label, day }]: Today, Tomorrow, the coming Friday (next week's on a
// Friday, when Today already is one), and next Monday.
export function dueChoices(today) {
  const wd = weekdayOf(today);
  const fri = addDays(today, wd < 4 ? 4 - wd : 11 - wd);
  return [
    { id: 'today', label: 'Today', day: today },
    { id: 'tomorrow', label: 'Tomorrow', day: addDays(today, 1) },
    { id: 'fri', label: 'Fri', day: fri },
    { id: 'nextweek', label: 'Next week', day: addDays(mondayOf(today), 7) },
  ];
}

// ---------- quick add ----------
const WEEKDAYS = [
  ['mon', 'monday'],
  ['tue', 'tues', 'tuesday'],
  ['wed', 'weds', 'wednesday'],
  ['thu', 'thur', 'thurs', 'thursday'],
  ['fri', 'friday'],
  ['sat', 'saturday'],
  ['sun', 'sunday'],
];
const WEEKDAY = new Map(WEEKDAYS.flatMap((words, i) => words.map((w) => [w, i])));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_LONG = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthOf = (w) => {
  const s = w.replace(/\.$/, '');
  let i = MONTH_LONG.indexOf(s);
  if (i < 0) i = MONTHS.indexOf(s);
  if (i < 0 && s === 'sept') i = 8;
  return i;
};
const dayNum = (w) => {
  const m = /^(\d{1,2})(st|nd|rd|th)?,?$/.exec(w);
  return m ? Number(m[1]) : 0;
};
const yearNum = (w) => {
  const m = /^(\d{4})$/.exec(w);
  return m ? Number(m[1]) : 0;
};
// A month and day with no year: the next one, today included (a day that has
// passed this year is next year's).
function nextMonthDay(today, m, d) {
  const y = Number(today.slice(0, 4));
  for (const yy of [y, y + 1, y + 2]) {
    if (!isRealDay(yy, m, d)) continue; // Feb 29 waits for a leap year
    const day = `${yy}-${pad(m)}-${pad(d)}`;
    if (day >= today) return day;
  }
  return '';
}
const LEAD = new Set(['by', 'on', 'due', 'before', 'for', 'until']);

// The date words at the very end of `words` (lowercased, a trailing comma or
// period taken off): { day, n } (how many words it used), or null. Only the
// end counts, so a date word inside a title ("Make the Friday checklist",
// "Test the 12/18 build") stays in the title.
function trailingDate(words, today) {
  const w = words.map((x) => x.toLowerCase().replace(/[,.!?;:]+$/, ''));
  const k = w.length;
  if (!k) return null;
  const last = w[k - 1];
  const prev = k > 1 ? w[k - 2] : '';
  const prev2 = k > 2 ? w[k - 3] : '';
  const wd = weekdayOf(today);
  if (last === 'today' || last === 'tonight') return { day: today, n: 1 };
  if (last === 'tomorrow' || last === 'tmrw' || last === 'tmr') return { day: addDays(today, 1), n: 1 };
  // "next week" (next Monday), "next month" no.
  if (last === 'week' && prev === 'next') return { day: addDays(mondayOf(today), 7), n: 2 };
  // "in 3 days", "in 2 weeks"
  if ((last === 'days' || last === 'day' || last === 'weeks' || last === 'week') && /^\d{1,3}$/.test(prev) && prev2 === 'in') {
    const n = Number(prev) * (last.startsWith('week') ? 7 : 1);
    if (n > 0 && n <= 366) return { day: addDays(today, n), n: 3 };
  }
  // A weekday: the next one, today included; "next fri" is next week's.
  if (WEEKDAY.has(last)) {
    const want = WEEKDAY.get(last);
    if (prev === 'next') return { day: addDays(mondayOf(today), 7 + want), n: 2 };
    const ahead = (want - wd + 7) % 7;
    return { day: addDays(today, ahead), n: prev === 'this' ? 2 : 1 };
  }
  // 12/18, 12/18/26, 12/18/2026
  const slash = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(last);
  if (slash) {
    const m = Number(slash[1]);
    const d = Number(slash[2]);
    if (slash[3]) {
      const y = slash[3].length === 2 ? 2000 + Number(slash[3]) : Number(slash[3]);
      return isRealDay(y, m, d) ? { day: `${y}-${pad(m)}-${pad(d)}`, n: 1 } : null;
    }
    const day = nextMonthDay(today, m, d);
    return day ? { day, n: 1 } : null;
  }
  // Dec 18 · December 18th · Dec 18 2026 · Dec 18, 2026 · 18 Dec
  const tryMonthDay = (mw, dw, yw, n) => {
    const mi = monthOf(mw);
    const d = dayNum(dw);
    if (mi < 0 || !d) return null;
    if (yw) return isRealDay(yw, mi + 1, d) ? { day: `${yw}-${pad(mi + 1)}-${pad(d)}`, n } : null;
    const day = nextMonthDay(today, mi + 1, d);
    return day ? { day, n } : null;
  };
  const y = yearNum(last);
  if (y && k >= 3) {
    const r = tryMonthDay(prev2, prev, y, 3);
    if (r) return r;
  }
  return tryMonthDay(prev, last, 0, 2) || (dayNum(prev) && monthOf(last) >= 0 ? tryMonthDay(last, prev, 0, 2) : null);
}

const loose = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9À-￿]+/g, ' ')
    .trim();

// Everyone a mention could mean: [{ name, keys: [full, first, display, old
// names…] }]. people: current real names; renames: old name → newer name
// (settings/names); displays: Map(name → display name).
function directory(people = [], renames = {}, displays = new Map()) {
  const rename = (n) => {
    let x = n;
    for (let i = 0; i < 10 && renames[x] && renames[x] !== x; i++) x = renames[x];
    return x;
  };
  const list = [...new Set(people.filter(Boolean))].map((name) => ({ name, full: [loose(name)], first: [loose(name.split(' ')[0])], last: [], display: [] }));
  const by = new Map(list.map((p) => [p.name, p]));
  for (const p of list) {
    const parts = p.name.split(' ');
    if (parts.length > 1) p.last.push(loose(parts[parts.length - 1]));
    const d = displays instanceof Map ? displays.get(p.name) : displays?.[p.name];
    if (d) p.display.push(loose(d));
  }
  for (const old of Object.keys(renames || {})) {
    const p = by.get(rename(old));
    if (!p || old === p.name) continue;
    p.full.push(loose(old));
    p.first.push(loose(old.split(' ')[0]));
  }
  return list;
}

// Who "@words" means. Tries the longest run of words first (a full name or a
// display name with spaces), then one word: a full or old name, a display
// name, a first name, a last name, then the start of a first name. Gives back
// { name, n } (words used), { choices: [names], n: 1 } when it could be more
// than one person, or { n: 1 } for nobody.
function whoIs(words, dir, me) {
  const w0 = loose(words[0]);
  if (w0 === 'me' || w0 === 'myself') return { name: me, n: 1 };
  for (let n = Math.min(4, words.length); n >= 2; n--) {
    const key = loose(words.slice(0, n).join(' '));
    const hit = dir.filter((p) => p.full.includes(key) || p.display.includes(key));
    if (hit.length === 1) return { name: hit[0].name, n };
  }
  if (!w0) return { n: 1 };
  const tiers = [(p) => p.full.includes(w0) || p.display.includes(w0), (p) => p.first.includes(w0), (p) => p.last.includes(w0), (p) => p.first.some((f) => f.startsWith(w0)) || p.display.some((d) => d.startsWith(w0))];
  for (const test of tiers) {
    const hit = dir.filter(test);
    if (hit.length === 1) return { name: hit[0].name, n: 1 };
    if (hit.length > 1) return { choices: hit.map((p) => p.name), n: 1 };
  }
  return { n: 1 };
}

export const TITLE_MAX = 200;

// One quick-add line → what it would add:
//   { title, assignees, dueDate, subteam, mentions: [{ text, name } | { text,
//     choices } | { text }], dateWords, ready }
// No @ means it's yours (me); no date words means no due date; the subteam is
// the first person's (subteamOf(name)). ready: there's a title and every @
// found its person (a mention that could be two people, or nobody, waits for
// a tap). opts: { me, people, renames, displays, today, subteamOf }.
export function parseQuickAdd(text, { me = '', people = [], renames = {}, displays = new Map(), today, subteamOf = () => '' } = {}) {
  const raw = String(text || '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim();
  const dir = directory(people, renames, displays);
  const words = raw.split(/\s+/).filter(Boolean);
  const kept = [];
  const mentions = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.startsWith('@') && w.length > 1) {
      const rest = [w.slice(1), ...words.slice(i + 1)].map((x) => x.replace(/[,.!?;:]+$/, ''));
      // A mention stops at the next @ or a date word, so "@Leonard fri" is Leonard, Friday.
      const stop = rest.findIndex((x, j) => j > 0 && x.startsWith('@'));
      const who = whoIs(stop > 0 ? rest.slice(0, stop) : rest, dir, me);
      const used = words.slice(i, i + who.n).join(' ').replace(/[,.!?;:]+$/, '');
      mentions.push(who.name ? { text: used, name: who.name } : who.choices ? { text: used, choices: who.choices } : { text: used });
      i += who.n - 1;
      continue;
    }
    kept.push(w);
  }
  // The date words at the end (after the mentions are out), with a "by"/"on"
  // in front of them, as long as some title is left.
  let dueDate = '';
  let dateWords = '';
  const date = trailingDate(kept, today);
  if (date && kept.length > date.n) {
    let n = date.n;
    if (kept.length > n + 1 && LEAD.has(kept[kept.length - n - 1].toLowerCase())) n++;
    dueDate = date.day;
    dateWords = kept.slice(kept.length - n).join(' ');
    kept.splice(kept.length - n, n);
  }
  let title = kept
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s,;:–—-]+$/, '')
    .trim();
  if (title.length > TITLE_MAX) title = title.slice(0, TITLE_MAX).trim();
  const named = [...new Set(mentions.filter((m) => m.name).map((m) => m.name))];
  const waiting = mentions.some((m) => !m.name);
  const assignees = mentions.length ? named : me ? [me] : [];
  const subteam = assignees.length ? subteamOf(assignees[0]) || '' : '';
  return { title, assignees, dueDate, subteam, mentions, dateWords, ready: !!title && !waiting };
}

// ---------- Mine and Team ----------
const RANK = { blocked: 0, in_progress: 1, testing: 2, todo: 3, backlog: 4 };
const PRIO = { urgent: 0, high: 1, medium: 2, low: 3 };
// Soonest due first (no due day last), then priority, then how far along, then title.
export function bySoonest(a, b) {
  return (
    (a.dueDate || '9999').localeCompare(b.dueDate || '9999') ||
    (PRIO[a.priority] ?? 9) - (PRIO[b.priority] ?? 9) ||
    (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9) ||
    String(a.title || '').localeCompare(String(b.title || '')) ||
    String(a.id || '').localeCompare(String(b.id || ''))
  );
}
const live = (t) => t && !t.deletedAt;
const open = (t) => live(t) && t.status !== 'done';
// Which group a task's due day puts it in: 'overdue', 'week' (today and the
// next 6 days, and a day already past that isn't overdue yet because school
// is out) or 'later' (further out, or no due day).
export function dueGroup(dueDate, today) {
  if (!dueDate) return 'later';
  if (isOverdue(dueDate, today)) return 'overdue';
  return daysFrom(today, dueDate) <= 6 ? 'week' : 'later';
}
// How many of these tasks are overdue on `today`.
export const overdueCount = (list, today) => (list || []).filter((t) => isOverdue(t?.dueDate, today)).length;
// Your tasks: { overdue, week, later, doneWeek }. weekStart: ms when this
// week began (Monday 00:00, team time); doneWeek is newest first.
export function mineGroups(tasks = [], me, today, weekStart = 0) {
  const out = { overdue: [], week: [], later: [], doneWeek: [] };
  for (const t of tasks || []) {
    if (!live(t) || !(t.assignees || []).includes(me)) continue;
    if (t.status === 'done') {
      if (toMs(t.completedAt) >= weekStart && weekStart > 0) out.doneWeek.push(t);
      continue;
    }
    out[dueGroup(t.dueDate, today)].push(t);
  }
  for (const k of ['overdue', 'week', 'later']) out[k].sort(bySoonest);
  out.doneWeek.sort((a, b) => toMs(b.completedAt) - toMs(a.completedAt));
  return out;
}
// A few open tasks to pick up, for someone with none of their own: the ones
// nobody has first, then other people's, each soonest due first.
export function grabTasks(tasks = [], me, max = 4) {
  const list = (tasks || []).filter((t) => open(t) && !(t.assignees || []).includes(me)).sort(bySoonest);
  const free = list.filter((t) => !(t.assignees || []).length);
  return [...free, ...list.filter((t) => (t.assignees || []).length)].slice(0, max);
}
// Everyone's open tasks by person: [{ name, tasks, overdue }], people with
// overdue tasks first (most first), then the most open, then by name; a task
// with two people is under both. Tasks with nobody on them come last, as
// name ''. roster: the team's names (people with nothing open aren't listed).
export function teamGroups(tasks = [], today, rename = (n) => n) {
  const by = new Map();
  const none = [];
  for (const t of tasks || []) {
    if (!open(t)) continue;
    const who = [...new Set((t.assignees || []).map(rename).filter(Boolean))];
    if (!who.length) none.push(t);
    for (const n of who) {
      if (!by.has(n)) by.set(n, []);
      by.get(n).push(t);
    }
  }
  const groups = [...by].map(([name, list]) => ({ name, tasks: list.sort(bySoonest), overdue: overdueCount(list, today) }));
  groups.sort((a, b) => b.overdue - a.overdue || b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
  if (none.length) groups.push({ name: '', tasks: none.sort(bySoonest), overdue: overdueCount(none, today) });
  return groups;
}

// ---------- the circle ----------
// What to save to finish a task with the circle, and the Undo that puts it
// back: the status it had (and a blocked task's reason, which moving to Done
// clears). Both go through the app's usual task update, so activity,
// notifications and anything the server does on Done are the same as moving
// it to Done by hand.
export const DONE_PATCH = { status: 'done' };
export function undoDone(before) {
  const status = before?.status && before.status !== 'done' ? before.status : 'todo';
  return status === 'blocked' ? { status, blockedReason: before.blockedReason || '' } : { status };
}

// ---------- milestones from competitions ----------
export const MILESTONE_STEPS = {
  base: ['Robot inspection check', 'Pack the pit box', '10 full practice runs', 'Fix the robot’s known issues'],
  judged: ['Update the portfolio pages', 'Practice the judge interview'],
};
// Is this milestone the one for this competition? Made from it (compId), or
// it ends the day before, or its title has the competition's name.
export function milestoneFor(m, c) {
  if (!m || !c) return false;
  if (m.compId && m.compId === c.id) return true;
  if (c.start && m.end && m.end === addDays(c.start, -1)) return true;
  const name = loose(c.name);
  return !!name && loose(m.title).includes(name);
}
// The milestone to suggest: the first competition coming up (2 to 60 days
// away, so there's time for one) with no milestone for it, and not set
// aside on this device (skip: competition ids). null when there's none.
// { comp, title: 'Before League Meet 2', start: today, end: the day before,
//   steps: [text] }
export function suggestMilestone({ competitions = [], milestones = [], today, skip = [] } = {}) {
  const list = (competitions || [])
    .filter((c) => c && c.id && c.name && /^\d{4}-\d{2}-\d{2}$/.test(c.start || ''))
    .filter((c) => {
      const d = daysFrom(today, c.start);
      return d >= 2 && d <= 60;
    })
    .sort((a, b) => a.start.localeCompare(b.start));
  for (const c of list) {
    if (skip.includes(c.id)) continue;
    if ((milestones || []).some((m) => milestoneFor(m, c))) continue;
    const judged = ['qualifier', 'championship'].includes(c.kind);
    return {
      comp: c,
      title: `Before ${String(c.name).slice(0, 100)}`,
      start: today,
      end: addDays(c.start, -1),
      steps: [...MILESTONE_STEPS.base, ...(judged ? MILESTONE_STEPS.judged : [])],
    };
  }
  return null;
}

// ---------- names, the team's way ----------
// First names, or "First L." when two people on the team share a first name.
// everyone: all the team's names (to spot the shared first names).
export function shortNames(names = [], everyone = []) {
  const firsts = new Map();
  for (const n of new Set([...(everyone || []), ...(names || [])])) {
    const f = String(n || '').split(' ')[0];
    if (f) firsts.set(f.toLowerCase(), (firsts.get(f.toLowerCase()) || 0) + 1);
  }
  return (names || []).map((n) => {
    const parts = String(n || '').split(' ');
    const f = parts[0];
    if ((firsts.get(f.toLowerCase()) || 0) > 1 && parts.length > 1) return `${f} ${parts[parts.length - 1][0]}.`;
    return f;
  });
}
// "Leonard", "Leonard and Grace", "Leonard, Grace and Priya"
export function andList(list = []) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);

// ---------- finished work ----------
// The tasks finished on a team day (still Done now), first finished first.
export function doneOn(tasks = [], day) {
  return (tasks || [])
    .filter((t) => live(t) && t.status === 'done' && toMs(t.completedAt) && teamDay(toMs(t.completedAt)) === day)
    .sort((a, b) => toMs(a.completedAt) - toMs(b.completedAt) || String(a.id || '').localeCompare(String(b.id || '')));
}
// Who a finished task is credited to: its people, or whoever moved it to Done.
export const doneBy = (t, rename = (n) => n) => {
  const who = [...new Set((t.assignees || []).map(rename).filter(Boolean))];
  return who.length ? who : t.updatedBy ? [rename(t.updatedBy)] : [];
};
// Trotbot's daily line: "✅ Done today: Mount the new shooter (Leonard), Fix
// drift (Owen and Emma). Nice work!" '' when nothing was finished.
// Names only, no coins. max: tasks named before "and 3 more".
export function doneTodayText(tasks = [], day, { everyone = [], rename = (n) => n, max = 8 } = {}) {
  const list = doneOn(tasks, day);
  if (!list.length) return '';
  const items = list.slice(0, max).map((t) => {
    const who = shortNames(doneBy(t, rename), everyone);
    const title = clip(String(t.title || 'A task').replace(/\s+/g, ' ').trim(), 60);
    return who.length ? `${title} (${andList(who)})` : title;
  });
  const more = list.length - items.length;
  const body = more > 0 ? `${items.join(', ')} and ${more} more` : andList(items);
  return clip(`✅ Done today: ${body}. Nice work!`, 900);
}
// Trotbot's line when a milestone is finished.
export function milestoneShout(m, { everyone = [], rename = (n) => n, tasks = [] } = {}) {
  const owners = [...new Set((m?.owners || []).map(rename).filter(Boolean))];
  const linked = (tasks || []).filter((t) => live(t) && t.milestoneId && t.milestoneId === m?.id);
  const done = linked.filter((t) => t.status === 'done').length;
  const title = clip(String(m?.title || 'A milestone').replace(/\s+/g, ' ').trim(), 100);
  const steps = linked.length ? ` ${done} of ${linked.length} ${linked.length === 1 ? 'task' : 'tasks'} done.` : '';
  const thanks = owners.length ? `Nice work, ${andList(shortNames(owners, everyone))}!` : 'Nice work, team!';
  return `🎉 Milestone done: ${title}.${steps} ${thanks}`;
}

// ---------- usage ----------
// Tasks made (createdBy, createdAt), tasks finished (completedAt, credited to
// the first person on it, or whoever finished it) and milestones made, as
// Usage events ({ name, feature, at }). Trashed tasks don't count.
export function taskUsageEvents(tasks = [], milestones = [], rename = (n) => n) {
  const out = [];
  for (const t of tasks || []) {
    if (!t || t.deletedAt) continue;
    const made = toMs(t.createdAt);
    if (t.createdBy && made) out.push({ name: rename(t.createdBy), feature: 'tasksMade', at: made });
    const fin = toMs(t.completedAt);
    if (t.status === 'done' && fin) {
      const who = doneBy(t, rename)[0];
      if (who) out.push({ name: who, feature: 'tasksDone', at: fin });
    }
  }
  for (const m of milestones || []) {
    const made = toMs(m?.createdAt);
    if (m?.createdBy && made) out.push({ name: rename(m.createdBy), feature: 'milestonesMade', at: made });
  }
  return out;
}

// ---------- the weekly plan ----------
// The lines of a plan, one task each (blank lines out, 15 at most).
export const PLAN_MAX = 15;
export function planLines(text) {
  return String(text || '')
    .split(/\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, PLAN_MAX);
}
// Is the weekly plan card up? Team management, on the week's first three
// team days (Monday to Wednesday in a usual week; from Tuesday after a
// Monday off; never on a weekend, a day off or in a break week), until it's
// planned or set aside this week (handled: the Monday it was).
export function planDue(today, { manager = false, handled = '' } = {}) {
  if (!manager || !isTeamDay(today)) return false;
  const mon = mondayOf(today);
  if (handled === mon) return false;
  let before = 0;
  for (let d = mon; d < today; d = addDays(d, 1)) if (isTeamDay(d)) before++;
  return before < 3;
}

// ---------- due-day reminders ----------
// The due days the morning reminder (functions/index.js dueTomorrow) covers
// on `today`: none on a day the team doesn't meet (a weekend, a day off, a
// break), so nobody is reminded over a break; on a team day, tomorrow and
// every day up to the next team day, so a task due on a Saturday or in a
// break is still mentioned the last team day before it. Three weeks at most
// (the start of summer).
export const REMIND_MAX_DAYS = 21;
export function dueReminderDays(today) {
  if (!isTeamDay(today)) return [];
  const next = nextTeamDay(today);
  const out = [];
  for (let d = addDays(today, 1), i = 0; i < REMIND_MAX_DAYS; d = addDays(d, 1), i++) {
    out.push(d);
    if (!next || d >= next) break;
  }
  return out;
}
