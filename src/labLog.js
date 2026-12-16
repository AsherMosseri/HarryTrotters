// The lab log: what each person did at the lab, one log per person per day
// (labLogs/<day>_<person-id>). Ending a shift asks for it; #lab-log shows a
// Trotbot post per day with everyone's logs (made by the onLabLog function).
//
// Since 3.0 a log is mostly taps: the areas you worked in, the tasks and how
// each went, then an optional line, photo, voice note and who you worked
// with. Stored structured so it can become engineering notebook pages later:
//   { v: 2, day, person, uid, at, shiftId,
//     areas: ['coding', …],
//     tasks: [{ id | null, title, area, outcome, blocker }],
//     note, chips: ['coding-auto', …], photos: [...], voice: { url, path, type, ms } | null,
//     workedWith: [names],
//     taskIds, doneTaskIds, blockers }   ← kept filled in for older readers
// Logs from before 3.0 have only note, taskIds, doneTaskIds, photos,
// blockers and next; everything here reads both.
import { personId } from './data/diff.js';
import { hoursOf, msByPerson } from '../functions/shared/hours.js';

import { LAB_LOG_START, MIN_SHIFT } from '../functions/shared/labPage.js';

export const LAB_LOG_CHANNEL = 'lab-log';
// Shifts shorter than this (a mis-tap, a quick stop) don't need a log: ending
// one offers "Quick visit, nothing to log". Logs are asked for shifts that
// ended after the lab log came out (version 2.70, LAB_LOG_START). Both live
// in functions/shared/labPage.js, so the Lab log page and the server agree.
export { LAB_LOG_START, MIN_SHIFT };

const pad = (n) => String(n).padStart(2, '0');
// The day a time falls on, on this device: 2026-10-28.
export const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const logId = (day, name) => `${day}_${personId(name)}`;
export const dayLabel = (day) =>
  new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
export const shortDay = (day) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

// Hours each person spent at the lab on a day (shifts that started that day).
export function hoursOn(day, shifts, now = Date.now()) {
  const by = msByPerson(shifts || [], now, (s) => dayOf(s.start) === day);
  return Object.fromEntries([...by].filter(([, ms]) => ms > 0).map(([n, ms]) => [n, hoursOf(ms)]));
}

// The first day the app loads logs from: 30 days back, or the 1st of the
// month if that's earlier (the "this month" hours after you log).
export function logsSince(now = Date.now()) {
  const back = dayOf(now - 30 * 86400000);
  const month = `${dayOf(now).slice(0, 7)}-01`;
  return back < month ? back : month;
}

// The first day this person still owes a log for: a shift of theirs that
// ended (by them, by team management, or by itself overnight) with no log
// for its day. Null if they're all caught up. Only days from `since` on
// count: older logs aren't loaded, so an older day would always look
// missing, and saving it again could never be seen to land.
export function missingLogDay(name, shifts, logs, since = '') {
  return owedDays(name, shifts, logs, since)[0]?.day || null;
}

// Every day this person still owes a log for, oldest first, with that day's
// ended shifts: [{ day, shifts, ms }] (the catch-up list). Same rules as
// missingLogDay.
export function owedDays(name, shifts, logs, since = '') {
  const have = new Set((logs || []).filter((l) => l.person === name).map((l) => l.day));
  const by = new Map();
  for (const s of shifts || []) {
    if (s.person !== name || !s.end || s.end < LAB_LOG_START || s.end - s.start < MIN_SHIFT) continue;
    const day = dayOf(s.start);
    if (day < since || have.has(day)) continue;
    by.set(day, [...(by.get(day) || []), s]);
  }
  return [...by]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => {
      const sorted = list.sort((a, b) => a.start - b.start);
      return { day, shifts: sorted, ms: sorted.reduce((t, s) => t + (s.end - s.start), 0) };
    });
}

// ---------- areas, outcomes and chips ----------

// What you can say you worked on. Coding is the Programming subteam; General
// covers Team Management and tasks with no subteam; Outreach isn't a
// subteam, so it has no tasks of its own.
export const AREAS = [
  { id: 'general', label: 'General', icon: 'team', subteams: ['Team Management', 'Secretary', ''] },
  { id: 'coding', label: 'Coding', icon: 'code', subteams: ['Programming'] },
  { id: 'mechanical', label: 'Mechanical', icon: 'wrench', subteams: ['Mechanical'] },
  { id: 'cad', label: 'CAD', icon: 'ruler', subteams: ['CAD'] },
  { id: 'electrical', label: 'Electrical', icon: 'bolt', subteams: ['Electrical'] },
  { id: 'assembly', label: 'Assembly', icon: 'nut', subteams: ['Assembly'] },
  { id: 'outreach', label: 'Outreach', icon: 'announce', subteams: [] },
];
export const areaById = Object.fromEntries(AREAS.map((a) => [a.id, a]));
const AREA_OF_SUBTEAM = Object.fromEntries(AREAS.flatMap((a) => a.subteams.map((s) => [s, a.id])));
export const areaOfSubteam = (s) => AREA_OF_SUBTEAM[s || ''] || 'general';
export const taskArea = (t) => areaOfSubteam(t?.subteam);
// Areas in the order they're shown.
export const sortAreas = (ids) => AREAS.map((a) => a.id).filter((id) => ids.includes(id));

export const OUTCOMES = [
  { id: 'done', label: 'Finished', icon: 'check' },
  { id: 'progress', label: 'Made progress', icon: 'progress' },
  { id: 'stuck', label: 'Stuck', icon: 'stuck' },
  { id: 'started', label: 'Just started', icon: 'play' },
];
export const outcomeById = Object.fromEntries(OUTCOMES.map((o) => [o.id, o]));
// Outcomes that count as moving a task forward (for the "nice work" screen).
export const FORWARD = ['done', 'progress', 'started'];

// Suggestion chips under "Anything worth noting?". Ids are stored (and
// counted in labChips/counts), so keep them when rewording a chip.
export const CHIPS = {
  coding: [
    ['coding-auto', 'Tuned auto'],
    ['coding-bug', 'Fixed a bug'],
    ['coding-test', 'Tested on the robot'],
    ['coding-teleop', 'Worked on TeleOp'],
    ['coding-vision', 'Vision / Limelight'],
  ],
  mechanical: [
    ['mech-built', 'Built'],
    ['mech-rebuilt', 'Took apart / rebuilt'],
    ['mech-fixed', 'Fixed something broken'],
    ['mech-tested', 'Measured / tested'],
  ],
  cad: [
    ['cad-part', 'Modeled a part'],
    ['cad-assembly', 'Updated the assembly'],
    ['cad-drawing', 'Made a drawing'],
    ['cad-print', 'Exported for printing'],
  ],
  electrical: [
    ['elec-wired', 'Wired'],
    ['elec-cables', 'Cable managed'],
    ['elec-connection', 'Fixed a connection'],
    ['elec-tested', 'Tested motors / sensors'],
  ],
  assembly: [
    ['asm-subsystem', 'Put a subsystem together'],
    ['asm-mounted', 'Mounted parts on the robot'],
    ['asm-screws', 'Tightened / replaced screws'],
    ['asm-swap', 'Swapped a part'],
    ['asm-fit', 'Fit check'],
  ],
  outreach: [
    ['out-demo', 'Demo for visitors'],
    ['out-sponsor', 'Talked to a sponsor'],
    ['out-social', 'Social media post'],
    ['out-team', 'Helped another team'],
    ['out-portfolio', 'Worked on the portfolio'],
  ],
  general: [
    ['gen-cleanup', 'Cleaned up'],
    ['gen-helped', 'Helped someone'],
    ['gen-driving', 'Practiced driving'],
    ['gen-meeting', 'Meeting'],
    ['gen-outreach', 'Outreach'],
  ],
};
export const chipById = Object.fromEntries(Object.values(CHIPS).flatMap((list) => list.map(([id, text]) => [id, text])));

// The chips for the areas picked, most-tapped by the team first (counts from
// labChips/counts); ties keep the order above.
export function chipsFor(areas, counts = {}) {
  const list = sortAreas(areas).flatMap((a) => (CHIPS[a] || []).map(([id, text], i) => ({ id, text, area: a, i })));
  const seen = new Set();
  return list
    .filter((c) => !seen.has(c.text) && seen.add(c.text))
    .sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0) || sortAreas(areas).indexOf(a.area) - sortAreas(areas).indexOf(b.area) || a.i - b.i);
}

// Tapping a chip adds its words to the line ("Tuned auto, fixed a bug");
// tapping it again takes them out.
const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const chipIn = (note, text) => new RegExp(`(^|[,.;]\\s*)${escapeRe(text)}(?=$|[,.;\\s])`, 'i').test(note || '');
export function toggleChip(note, text) {
  const n = (note || '').trim();
  if (chipIn(n, text)) {
    return n
      .replace(new RegExp(`(^|[,.;]\\s*)${escapeRe(text)}(?=$|[,.;\\s])`, 'i'), '$1')
      .replace(/^[,;.\s]+|[,;\s]+$/g, '')
      .replace(/([,;])\s*[,;]\s*/g, '$1 ')
      .trim();
  }
  if (!n) return text;
  return `${n.replace(/[,;\s]+$/, '')}, ${lowerFirst(text)}`;
}

// ---------- reading logs of either shape ----------

export const isStructured = (log) => Array.isArray(log?.areas) && log.areas.length > 0;

// A log's tasks as [{ id, title, area, outcome, blocker }], for old logs too.
export function entryTasks(log, tasks = []) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  if (Array.isArray(log?.tasks)) return log.tasks.map((x) => ({ ...x, title: (x.id && byId.get(x.id)?.title) || x.title || 'A task' }));
  const done = log?.doneTaskIds || [];
  return (log?.taskIds || []).map((id) => {
    const t = byId.get(id);
    return { id, title: t?.title || 'A task', area: taskArea(t), outcome: done.includes(id) ? 'done' : '', blocker: '' };
  });
}

// A log's areas: what was picked, or (for old logs) the areas of its tasks.
export function entryAreas(log, tasks = []) {
  if (isStructured(log)) return sortAreas(log.areas);
  return sortAreas([...new Set(entryTasks(log, tasks).map((x) => x.area))]);
}

// Hours on each area in a month ('2026-11'; this month by default) for one
// person: each day's lab time is split evenly between the areas logged that day.
export function areaHoursThisMonth(person, logs, shifts, tasks = [], now = Date.now(), month = dayOf(now).slice(0, 7)) {
  const out = {};
  for (const l of logs || []) {
    if (l.person !== person || !l.day?.startsWith(month)) continue;
    const areas = entryAreas(l, tasks);
    const h = hoursOn(l.day, shifts, now)[person] || 0;
    if (!areas.length || !h) continue;
    for (const a of areas) out[a] = (out[a] || 0) + h / areas.length;
  }
  return Object.fromEntries(Object.entries(out).map(([a, h]) => [a, Math.round(h * 10) / 10]));
}

// The person's last log before this day (for "Same as last time").
export function previousLog(person, logs, day) {
  return (
    (logs || [])
      .filter((l) => l.person === person && l.day !== day && l.day < day)
      .sort((a, b) => b.day.localeCompare(a.day) || (b.at || 0) - (a.at || 0))[0] || null
  );
}

// Who else had a shift that day (for "Worked with").
export function teammatesOn(day, person, shifts) {
  return [...new Set((shifts || []).filter((s) => s.person && s.person !== person && s.start && dayOf(s.start) === day).map((s) => s.person))];
}

// ---------- tasks you touched today ----------
// Opening, moving or commenting on a task marks it for today's log (it's
// already picked when you log). Kept on this device and in labTouches/
// <day>_<person> so it follows you to your other devices.
const TOUCH_KEY = 'lablog-touched';
export function localTouches(day, name) {
  try {
    const v = JSON.parse(localStorage.getItem(TOUCH_KEY) || 'null');
    return v && v.day === day && v.name === name && Array.isArray(v.ids) ? v.ids : [];
  } catch {
    return [];
  }
}
// Adds a task to today's list; true if it wasn't there yet.
export function addLocalTouch(day, name, id) {
  const ids = localTouches(day, name);
  if (ids.includes(id)) return false;
  try {
    localStorage.setItem(TOUCH_KEY, JSON.stringify({ day, name, ids: [...ids, id].slice(-100) }));
  } catch {
    /* private mode: the database copy still has it */
  }
  return true;
}

// Every task this person touched on a day, from what the app already knows:
// tasks they changed or finished that day, the tasks they picked on that
// day's shifts, and the ones they opened or commented on (`extra`, from
// labTouches and this device).
export function touchedOn(day, person, tasks, shifts, extra = []) {
  const ids = new Set(extra);
  for (const t of tasks || []) {
    if (t.deletedAt) continue;
    if (t.updatedBy === person && t.updatedAt && dayOf(t.updatedAt) === day) ids.add(t.id);
  }
  for (const s of shifts || []) if (s.person === person && s.start && dayOf(s.start) === day) for (const id of s.taskIds || []) ids.add(id);
  return ids;
}

// The areas someone works in, from their subteams (Team Management and
// Secretary are General).
export const areasOfSubteams = (subteams) => sortAreas([...new Set((subteams || []).map(areaOfSubteam))]);

// What a log saves, from the form. The structured fields, plus the older ones
// (taskIds, doneTaskIds, blockers) that earlier versions of the app read.
export function logFields({ areas, picks, note, chips, photos, voice, workedWith }) {
  const tasks = picks.slice(0, 30).map((p) => ({
    id: p.id || null,
    title: (p.title || '').trim().slice(0, 200),
    area: p.area,
    outcome: p.outcome || '',
    blocker: p.outcome === 'stuck' ? (p.blocker || '').trim().slice(0, 300) : '',
  }));
  const text = (note || '').trim().slice(0, 1000);
  return {
    v: 2,
    areas: sortAreas([...new Set([...areas, ...tasks.map((t) => t.area)])]),
    tasks,
    note: text,
    chips: [...new Set(chips)].filter((id) => chipById[id] && chipIn(text, chipById[id])).slice(0, 30),
    photos: (photos || []).slice(0, 4),
    voice: voice || null,
    workedWith: [...new Set(workedWith || [])].slice(0, 20),
    taskIds: tasks.filter((t) => t.id).map((t) => t.id),
    doneTaskIds: tasks.filter((t) => t.id && t.outcome === 'done').map((t) => t.id),
    blockers: tasks
      .filter((t) => t.blocker)
      .map((t) => `${t.title}: ${t.blocker}`)
      .join('\n')
      .slice(0, 2000),
  };
}

// The "nice work" lines after you log: hours on your areas in the log's
// month ("this month", or "in November" for a log from an earlier month),
// and how many tasks moved forward that day ("today", or "on Thu, Nov 12").
export function payoffLines(person, entry, logs, shifts, tasks, now = Date.now()) {
  const day = entry.day || dayOf(now);
  const month = day.slice(0, 7);
  const monthWords =
    month === dayOf(now).slice(0, 7) ? 'this month' : `in ${new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'long' })}`;
  const when = day === dayOf(now) ? 'today' : `on ${shortDay(day)}`;
  const hours = areaHoursThisMonth(person, logs, shifts, tasks, now, month);
  const lines = [];
  for (const a of sortAreas(entry.areas || [])
    .filter((x) => hours[x])
    .sort((x, y) => hours[y] - hours[x])
    .slice(0, 2))
    lines.push({ num: `${hours[a]} h`, text: `on ${areaById[a].label} ${monthWords}`, icon: areaById[a].icon });
  const forward = (entry.tasks || []).filter((t) => FORWARD.includes(t.outcome)).length;
  const done = (entry.tasks || []).filter((t) => t.outcome === 'done').length;
  if (forward) lines.push({ num: String(forward), text: `${forward === 1 ? 'task' : 'tasks'} moved forward ${when}`, icon: 'progress' });
  if (done) lines.push({ num: String(done), text: `${done === 1 ? 'task' : 'tasks'} finished`, icon: 'check' });
  const team = new Set((logs || []).filter((l) => l.day === day).map((l) => l.person));
  team.add(person);
  if (team.size > 1) lines.push({ num: String(team.size), text: `people logged ${when}`, icon: 'team' });
  return lines;
}

// ---------- the one-screen log (4.0) ----------
// One screen instead of four steps, filled in from what the app knows: the
// tasks you touched that day and the ones picked on the shift (ticked, each
// "Made progress" until you tap it), areas worked out from those tasks (the
// shift's subteam, then your subteams, as fallbacks), the note you typed when
// the shift started, the chips you used last time first, and the teammates
// whose shifts overlapped yours. It saves the same fields (logFields), so
// #lab-log and the notebook export read it as before.

// One tap on a task's pill: Made progress → Finished → Stuck → Just started → …
export const OUTCOME_CYCLE = ['progress', 'done', 'stuck', 'started'];
export const nextOutcome = (o) => OUTCOME_CYCLE[(OUTCOME_CYCLE.indexOf(o) + 1) % OUTCOME_CYCLE.length];

// "Lunch shift", "After-school shift", or "Shift" (one you clocked in yourself).
export const shiftName = (s) => (s?.auto === 'after' ? 'After-school shift' : s?.auto === 'lunch' ? 'Lunch shift' : 'Shift');

// This person's shifts that started on a day, oldest first.
export const shiftsOn = (day, person, shifts) =>
  (shifts || []).filter((s) => s.person === person && s.start && dayOf(s.start) === day).sort((a, b) => a.start - b.start);

// Who was at the lab at the same time as any of these shifts (a running
// shift counts up to now).
export function overlapped(mine, person, shifts, now = Date.now()) {
  const spans = (mine || []).filter((s) => s?.start).map((s) => [s.start, s.end ?? now]);
  return [
    ...new Set(
      (shifts || [])
        .filter((s) => s.person && s.person !== person && s.start && spans.some(([a, b]) => s.start < b && (s.end ?? now) > a))
        .map((s) => s.person),
    ),
  ];
}

// The areas of a log: from its tasks; with none, the shift's subteam, then
// the person's subteams, then General.
export function areasFrom(picks, shiftSubteam, subteams) {
  const fromTasks = sortAreas([...new Set((picks || []).map((p) => p.area).filter((a) => areaById[a]))]);
  if (fromTasks.length) return fromTasks;
  if (shiftSubteam) return [areaOfSubteam(shiftSubteam)];
  const mine = areasOfSubteams(subteams);
  return mine.length ? mine : ['general'];
}

// The form for a new log. touched: task ids touched that day (touchedOn).
// Returns { picks, suggested, areas, note, workedWith }: picks are ticked
// ({ id, title, area, outcome, blocker }); suggested are task ids shown
// below them, not ticked (the ones teammates who were there logged that
// day, then your other open tasks).
export function prefillLog({ day, person, shift = null, tasks = [], shifts = [], logs = [], touched = [], subteams = [], now = Date.now() }) {
  const live = (tasks || []).filter((t) => !t.deletedAt);
  const byId = new Map(live.map((t) => [t.id, t]));
  const mine = shift ? [shift] : shiftsOn(day, person, shifts);
  const ids = [...new Set([...(touched || []), ...mine.flatMap((s) => s.taskIds || [])])].filter((id) => byId.has(id)).slice(0, 12);
  const picks = ids.map((id) => {
    const t = byId.get(id);
    return { id, title: t.title || 'Untitled task', area: taskArea(t), outcome: t.status === 'done' ? 'done' : 'progress', blocker: '' };
  });
  const workedWith = overlapped(mine, person, shifts, now);
  const teamToday = (logs || [])
    .filter((l) => l.day === day && workedWith.includes(l.person))
    .flatMap((l) => entryTasks(l, tasks))
    .map((x) => x.id)
    .filter(Boolean);
  const mineOpen = live
    .filter((t) => (t.assignees || []).includes(person) && t.status !== 'done')
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map((t) => t.id);
  const suggested = [...new Set([...teamToday, ...mineOpen])]
    .filter((id) => !ids.includes(id) && byId.get(id) && byId.get(id).status !== 'done')
    .slice(0, 3);
  const note = (mine.map((s) => (s.note || '').trim()).filter(Boolean).at(-1) || '').slice(0, 1000);
  const sub = mine.map((s) => s.subteam).filter(Boolean).at(-1) || '';
  return { picks, suggested, areas: areasFrom(picks, sub, subteams), note, workedWith };
}

// A chip's area (areas can be worked out from chips too).
const CHIP_AREA = Object.fromEntries(Object.entries(CHIPS).flatMap(([a, list]) => list.map(([id]) => [id, a])));
export const chipArea = (id) => CHIP_AREA[id] || null;

// "What you did" chips: the ones used last time first, then the areas' chips
// (most-tapped first). [{ id, text }]
export function chipChoices(areas, prev, counts = {}) {
  const out = [];
  const seen = new Set();
  const add = (id, text) => {
    if (!id || !text || seen.has(id) || seen.has(text)) return;
    seen.add(id);
    seen.add(text);
    out.push({ id, text });
  };
  for (const id of prev?.chips || []) add(id, chipById[id]);
  for (const c of chipsFor(areas || [], counts)) add(c.id, c.text);
  return out;
}

// The note to save: your line, then the chips you picked ("Fixed the
// intake, modeled a part, fit check"). Chips stay in the note's words, so
// older readers (and logFields) keep them.
export function composeNote(line, chipIds) {
  let note = (line || '').trim();
  for (const id of chipIds || []) if (chipById[id] && !chipIn(note, chipById[id])) note = toggleChip(note, chipById[id]);
  return note;
}
// A saved log's note back into the line and its chips.
export function splitNote(note, chipIds) {
  let line = (note || '').trim();
  const chips = [];
  for (const id of chipIds || []) {
    if (!chipById[id] || !chipIn(line, chipById[id])) continue;
    chips.push(id);
    line = toggleChip(line, chipById[id]);
  }
  return { line, chips };
}

// "Same as last time", saved in one tap: the last log's tasks that are still
// open (as "Made progress"), its chips, and the teammates from it who were
// there this time too (none if that can't be told). Not its note: that was
// about another day. Returns the form ({ areas, picks, note, chips,
// workedWith }), or null with no last log.
export function sameAsLast(prev, { day, person, shift = null, tasks = [], shifts = [], subteams = [], now = Date.now() } = {}) {
  if (!prev) return null;
  const byId = new Map((tasks || []).filter((t) => !t.deletedAt).map((t) => [t.id, t]));
  const picks = entryTasks(prev, tasks)
    .filter((x) => x.id && byId.has(x.id) && byId.get(x.id).status !== 'done' && x.outcome !== 'done')
    .map((x) => ({ id: x.id, title: byId.get(x.id).title || x.title, area: taskArea(byId.get(x.id)), outcome: 'progress', blocker: '' }));
  const chips = [...new Set((prev.chips || []).filter((id) => chipById[id]))];
  const mine = shift ? [shift] : shiftsOn(day, person, shifts);
  const there = mine.length ? overlapped(mine, person, shifts, now) : [];
  const workedWith = (prev.workedWith || []).filter((n) => there.includes(n));
  let areas = sortAreas([...new Set([...picks.map((p) => p.area), ...chips.map(chipArea).filter(Boolean)])]);
  if (!areas.length) areas = entryAreas(prev, tasks);
  if (!areas.length) areas = areasFrom([], mine.map((s) => s.subteam).filter(Boolean).at(-1), subteams);
  return { areas, picks, note: composeNote('', chips), chips, workedWith };
}

// What "Same as last time" will save, in one line: "Tune auto path ·
// Tuned auto, tested on the robot · with Owen".
export function samePreview(form, nameOf = (n) => (n || '').split(' ')[0]) {
  if (!form) return '';
  const parts = [];
  const short = (list) => (list.length > 2 ? `${list.slice(0, 2).join(', ')} +${list.length - 2}` : list.join(', '));
  const titles = form.picks.map((p) => p.title);
  if (titles.length) parts.push(short(titles));
  const chips = form.chips.map((id) => chipById[id]).filter(Boolean);
  if (chips.length) parts.push(short(chips));
  if (!parts.length) parts.push(form.areas.map((a) => areaById[a]?.label).filter(Boolean).join(', '));
  if (form.workedWith.length) parts.push(`with ${form.workedWith.map(nameOf).join(', ')}`);
  return parts.join(' · ');
}

// What saving does to tasks: the ones marked Finished move to Done (if they
// aren't already), the same way a tap on Done does.
export function taskMoves(picks, tasks) {
  const byId = new Map((tasks || []).filter((t) => !t.deletedAt).map((t) => [t.id, t]));
  return {
    done: [...new Set((picks || []).filter((p) => p.id && p.outcome === 'done' && byId.get(p.id) && byId.get(p.id).status !== 'done').map((p) => p.id))],
  };
}
