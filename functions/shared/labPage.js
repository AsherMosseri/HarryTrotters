// The Lab log page (4.0): #lab-log's feed on its own page, with reactions and
// comments on each log, and team management's missing logs and weekly
// summary. The logs themselves don't change (labLogs/<day>_<person>, written
// by the app as before, src/labLog.js). This file is the page's own logic,
// with no Firebase or React in it, so the app, demo mode, the server and the
// tests all use the same:
//
//   labRoute(target)        old links (chat:lab-log, view:lablog) and the
//                           page's own (labpage:log/<id>) → where to open it
//   filterLogs / dayCards   the Days list: filters, newest day first
//   nextWindow              paging older logs in, two weeks at a time
//   openBlockers, photosOf  the Blockers and Photos tabs
//   threadsOf, reactionsOf  reactions and comments, read from #lab-log's
//                           messages (a Trotbot "entry" message per log holds
//                           its reactions; comments are people's messages
//                           with labLog: <log id>, four: true)
//   commentData             a new comment's message
//   commentNotes            who a comment notifies (functions/index.js)
//   missingLogs             shifts with no log, for the last two weeks of
//                           team days (missingFrom)
//   weekChoices             the weeks to pick from (break weeks with
//                           nothing in them left out)
//   weekSummary, weekText   the weekly summary and its plain text
//   logStreak               your logging streak
//
// Days are 'YYYY-MM-DD' on the phone's clock (the same days logs are saved
// under). Functions that turn a time into a day take dayOf; the server
// passes the team's day (coins.js teamDay).

import { hoursOf, mergedMs, msByPerson } from './hours.js';
import { addDay, weekStart } from './streaks.js';
import { RECAP_AREAS } from './recap.js';
import { canBreak, isExamDay, isTeamDay, teamDaysInWeek } from './school.js';

export const LAB_VIEW = 'lablog';
export const LAB_CONV = 'lab-log';
// Shifts shorter than this don't need a log (src/labLog.js asks the same).
export const MIN_SHIFT = 15 * 60000;
// Logs are asked for shifts that ended after the lab log came out (2.70).
export const LAB_LOG_START = Date.parse('2026-10-28T16:30:00Z');
export const LAB_LOG_START_DAY = '2026-10-28';
// The reactions on a log, in this order.
export const LAB_REACTIONS = ['👏', '💡', '🔥', '👀', '✅'];
export const COMMENT_MAX = 500;
// Missing logs look this many days back (today included), and further over
// a break: far enough to take in MISSING_TEAM_DAYS team days (missingFrom).
export const MISSING_DAYS = 14;
export const MISSING_TEAM_DAYS = 10;
// Older logs page in this many days at a time.
export const PAGE_DAYS = 14;
export const AREA_LABEL = Object.fromEntries(RECAP_AREAS);
export const AREA_IDS = RECAP_AREAS.map(([id]) => id);

const localDay = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (d) => typeof d === 'string' && DAY_RE.test(d);
const first = (name) => String(name || '').split(' ')[0];
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

// A log's id is <day>_<person id> (src/labLog.js logId).
export const validLogId = (id) => typeof id === 'string' && /^\d{4}-\d{2}-\d{2}_[a-z0-9-]{1,80}$/.test(id);
// The Trotbot message in #lab-log that holds a log's reactions.
export const entryMsgId = (logId) => `labentry-${logId}`;
// Is this log (by id) someone's? person id: personId(name).
export const logIsBy = (logId, pid) => typeof logId === 'string' && !!pid && logId.endsWith(`_${pid}`);

// "Tue, Dec 15" for a day.
export const dayWords = (day) =>
  isDay(day) ? new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
// "Dec 7 – Dec 13" for a week.
export const weekWords = (mon) => {
  const f = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return isDay(mon) ? `${f(mon)} – ${f(addDay(mon, 6))}` : '';
};
// The nudge's words.
export const nudgeLine = (day) => `Log what you did on ${dayWords(day)}`;

// ---------- where a link opens ----------
// Old ways in (#lab-log, its notifications) and the page's own links:
//   chat:lab-log, view:lablog, lablog-page   → Days
//   labpage, labpage:days|blockers|photos|team
//   labpage:log/<log id>                     → that log, with its comments
// Not 'lablog:<shift id>' (the log form for a shift, src/labLog.js). null
// for anything else, and for everything when the page is off (on false).
export const LAB_TABS = ['days', 'blockers', 'photos', 'team'];
export function labRoute(target, on = true) {
  if (!on || typeof target !== 'string') return null;
  const t = target.trim();
  if (t === `chat:${LAB_CONV}` || t === `view:${LAB_VIEW}` || t === LAB_VIEW || t === 'labpage') return { tab: 'days' };
  const m = /^labpage:([a-z]+)(?:\/([\w-]{1,120}))?$/.exec(t);
  if (!m) return null;
  const [, what, id] = m;
  if (what === 'log') return validLogId(id) ? { tab: 'days', log: id } : { tab: 'days' };
  return { tab: LAB_TABS.includes(what) ? what : 'days' };
}
export const logLink = (logId) => `labpage:log/${logId}`;

// ---------- reading logs ----------
// tasksOf(log): the log's tasks as [{ id, title, area, outcome, blocker }]
// (src/labLog.js entryTasks for old logs too); areasOf(log): its areas.
const plainTasks = (log) => (Array.isArray(log?.tasks) ? log.tasks : []);
const plainAreas = (log) => (Array.isArray(log?.areas) ? log.areas : []);
const byNewest = (a, b) => (b.day || '').localeCompare(a.day || '') || num(b.at) - num(a.at);

// The filters: { person, area, from, to, q }. q matches the note, task
// titles and blockers (every word, any case).
export function filterLogs(logs = [], f = {}, { tasksOf = plainTasks, areasOf = plainAreas } = {}) {
  const words = String(f.q || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return (Array.isArray(logs) ? logs : []).filter((l) => {
    if (!l || !isDay(l.day)) return false;
    if (f.person && l.person !== f.person) return false;
    if (f.from && l.day < f.from) return false;
    if (f.to && l.day > f.to) return false;
    if (f.area && !areasOf(l).includes(f.area)) return false;
    if (words.length) {
      const tasks = tasksOf(l);
      const hay = [l.note, l.blockers, l.next, ...tasks.map((t) => `${t.title || ''} ${t.blocker || ''}`)].join(' ').toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}
export const anyFilter = (f = {}) => !!(f.person || f.area || f.from || f.to || String(f.q || '').trim());

// One card per day, newest day first; each day's logs in the order they came in.
export function dayCards(logs = []) {
  const by = new Map();
  for (const l of logs) if (l && isDay(l.day)) by.set(l.day, [...(by.get(l.day) || []), l]);
  return [...by]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, list]) => ({ day, logs: list.sort((a, b) => num(a.at) - num(b.at)) }));
}

// The next older days to load, before `oldest` (the oldest day loaded):
// { from, to } (to is not included), never before the lab log started.
// null when there's nothing older. back: a day to reach in one go (a From
// date, an older week), when it's further away than one page.
export function nextWindow(oldest, { start = LAB_LOG_START_DAY, days = PAGE_DAYS, back = '' } = {}) {
  if (!isDay(oldest) || oldest <= start) return null;
  let from = addDay(oldest, -days);
  if (isDay(back) && back < from) from = back;
  return { from: from < start ? start : from, to: oldest };
}

// How many of the day cards (dayCards) are in the newest `weeks` weeks that
// have logs. The page draws a week of them at a time.
export function cardsInWeeks(cards = [], weeks = 1) {
  const seen = new Set();
  let n = 0;
  for (const c of cards) {
    seen.add(weekStart(c.day));
    if (seen.size > weeks) break;
    n++;
  }
  return n;
}

// Merge pages of logs by id; later lists win (the live one goes last).
export function mergeLogs(...lists) {
  const by = new Map();
  for (const list of lists) for (const l of list || []) if (l?.id) by.set(l.id, l);
  return [...by.values()];
}

// ---------- Blockers ----------
// Open blockers from the logs, newest first: a task someone was stuck on
// whose newest mention in the logs is still stuck, and that isn't done. A
// task with no id is followed by its title and person. Logs from before 3.0
// kept blockers as text: open while it's that person's newest log.
// taskById: id → task (its status now).
export function openBlockers(logs = [], { tasksOf = plainTasks, taskById = new Map() } = {}) {
  const sorted = [...logs].filter((l) => l && isDay(l.day)).sort(byNewest);
  const seen = new Set();
  const out = [];
  const newestOf = new Map();
  for (const l of sorted) if (!newestOf.has(l.person)) newestOf.set(l.person, l.id);
  for (const l of sorted) {
    const tasks = tasksOf(l);
    for (const t of tasks) {
      const key = t.id ? `id:${t.id}` : `t:${l.person}|${String(t.title || '').trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (t.outcome !== 'stuck') continue;
      const task = t.id ? taskById.get(t.id) : null;
      if (task && (task.status === 'done' || task.deletedAt)) continue;
      out.push({ key, logId: l.id, day: l.day, person: l.person, title: t.title || 'A task', taskId: t.id || null, blocker: t.blocker || '', at: num(l.at) });
    }
    if (l.blockers && !tasks.some((t) => t.blocker) && newestOf.get(l.person) === l.id) {
      out.push({ key: `old:${l.id}`, logId: l.id, day: l.day, person: l.person, title: '', taskId: null, blocker: String(l.blockers), at: num(l.at) });
    }
  }
  return out;
}

// ---------- Photos ----------
export function photosOf(logs = []) {
  return [...logs]
    .filter((l) => l && isDay(l.day))
    .sort(byNewest)
    .flatMap((l) =>
      (Array.isArray(l.photos) ? l.photos : [])
        .filter((p) => p && (p.url || p.thumbUrl))
        .map((p, i) => ({ key: `${l.id}#${i}`, url: p.url || p.thumbUrl, thumbUrl: p.thumbUrl || p.url, width: p.width, height: p.height, logId: l.id, person: l.person, day: l.day })),
    );
}

// ---------- reactions and comments ----------
// From #lab-log's messages: { [log id]: { entry, comments } }. entry is the
// log's Trotbot message (reactions); comments are people's, oldest first,
// without deleted ones.
export const isEntry = (m) => !!m && m.bot === true && m.labEntry === true && validLogId(m.labLog);
export const isComment = (m) => !!m && !m.bot && m.labEntry !== true && m.four === true && validLogId(m.labLog);
export function threadsOf(msgs = []) {
  const out = {};
  const get = (id) => (out[id] ||= { entry: null, comments: [] });
  for (const m of Array.isArray(msgs) ? msgs : []) {
    if (isEntry(m)) get(m.labLog).entry = m;
    else if (isComment(m) && !m.deleted) get(m.labLog).comments.push(m);
  }
  for (const t of Object.values(out)) t.comments.sort((a, b) => num(a.at) - num(b.at));
  return out;
}
// A log's reactions ({ [emoji]: { [uid]: name } }) as rows: the usual five
// always, any other emoji after them when someone used one.
export function reactionsOf(entry, me = '') {
  const r = entry?.reactions && typeof entry.reactions === 'object' ? entry.reactions : {};
  const list = [...LAB_REACTIONS, ...Object.keys(r).filter((e) => !LAB_REACTIONS.includes(e))];
  return list
    .map((emoji) => {
      const names = [...new Set(Object.values(r[emoji] || {}).filter((n) => typeof n === 'string' && n))];
      return { emoji, names, count: names.length, mine: !!me && names.includes(me) };
    })
    .filter((x) => LAB_REACTIONS.includes(x.emoji) || x.count > 0);
}
export const reactionCount = (entry) => reactionsOf(entry).reduce((n, x) => n + x.count, 0);

// People @named in a comment (whole names from the roster).
// The longest name wins (@Grace Molina is Grace Molina, not Grace too).
export function mentionsIn(text, roster = []) {
  let t = String(text || '');
  const out = [];
  const names = [...new Set((Array.isArray(roster) ? roster : []).filter((n) => typeof n === 'string' && n))].sort((a, b) => b.length - a.length);
  for (const n of names) {
    const re = new RegExp(`@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'g');
    if (!re.test(t)) continue;
    out.push(n);
    t = t.replace(re, ' ');
  }
  return out;
}
// A new comment on a log: { data } (the message to send to #lab-log) or { error }.
export function commentData({ logId, text, roster = [], mentionsOn = true } = {}) {
  if (!validLogId(logId)) return { error: 'Which log?' };
  const body = String(text || '').trim();
  if (!body) return { error: 'Write something first.' };
  if (body.length > COMMENT_MAX) return { error: `Keep it under ${COMMENT_MAX} characters.` };
  return {
    data: { text: body, mentions: mentionsOn ? mentionsIn(body, roster) : [], four: true, labLog: logId, taskIds: [], replyTo: null, photo: null, reactions: {} },
  };
}
export const canEditComment = (m, me) => !!m && !m.deleted && !!me && m.by === me;
export const canRemoveComment = (m, me, isManager) => !!m && !m.deleted && (!!isManager || (!!me && m.by === me));

// Who a new comment tells (functions/index.js onChatMessage). author: the
// log's person; level(name): their #lab-log setting ('all', 'mentions',
// 'none'). The author hears about every comment on their log, like a
// mention; people @named hear they were; anyone on All messages hears the
// rest. Not the person who wrote it. The caller drops people without 4.0.
export function commentNotes({ m, logId, author = '', sender = '', people = [], level = () => 'mentions' } = {}) {
  if (!m || !validLogId(logId)) return [];
  const mentioned = new Set(Array.isArray(m.mentions) ? m.mentions : []);
  const body = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const open = logLink(logId);
  const whose = (to) => (to === author ? 'your lab log' : `${first(author)}’s lab log`);
  const notes = [];
  for (const to of new Set([author, ...mentioned, ...people])) {
    if (!to || to === sender) continue;
    const wants = level(to) || 'mentions';
    if (wants === 'none') continue;
    if (to === author) notes.push({ to, type: 'mention', title: `${first(sender)} commented on your lab log`, body, open, by: sender, tag: open });
    else if (mentioned.has(to)) notes.push({ to, type: 'mention', title: `${first(sender)} mentioned you on ${whose(to)}`, body, open, by: sender });
    else if (wants === 'all') notes.push({ to, type: 'message', title: `${first(sender)} commented on ${whose(to)}`, body, open, by: sender, tag: open });
  }
  return notes;
}

// ---------- missing logs (team management) ----------
// The first day missing logs look back to from `today`: 14 days, or further
// to take in the last 10 team days (two school weeks), so a weekend, a day
// off or a break never pushes a school day's shift out of the list before
// school is back. Never more than about two months.
export function missingFrom(today) {
  let from = addDay(today, -(MISSING_DAYS - 1));
  let seen = 0;
  for (let d = today, i = 0; i < 60 && seen < MISSING_TEAM_DAYS; d = addDay(d, -1), i++) {
    if (isTeamDay(d)) seen++;
    if (d < from) from = d;
  }
  return from;
}
// Everyone who had a shift (MIN_SHIFT or longer, ended after the lab log
// started) on one of those days with no log for that day, newest day first:
// [{ id, person, day, ms, shiftIds, shiftId }]. shiftId: the day's last
// shift (the nudge opens its log). Running shifts don't count yet, and a
// shift in an exam week is never missing a log. days:
// a plain number of days back instead.
export function missingLogs({ shifts = [], logs = [], now = Date.now(), days = 0, dayOf = localDay, minShift = MIN_SHIFT, start = LAB_LOG_START, personId = null } = {}) {
  const today = dayOf(now);
  const from = days > 0 ? addDay(today, -(days - 1)) : missingFrom(today);
  const have = new Set((logs || []).filter((l) => l?.person && isDay(l.day)).map((l) => `${l.day}|${l.person}`));
  const by = new Map();
  for (const s of shifts || []) {
    if (!s?.person || !Number.isFinite(s.start) || !Number.isFinite(s.end) || s.end < start || s.end - s.start < minShift) continue;
    const day = dayOf(s.start);
    if (day < from || day > today || isExamDay(day) || have.has(`${day}|${s.person}`)) continue;
    const k = `${day}|${s.person}`;
    by.set(k, [...(by.get(k) || []), s]);
  }
  return [...by]
    .map(([k, list]) => {
      const [day, person] = k.split('|');
      const sorted = list.sort((a, b) => a.start - b.start);
      return {
        id: personId ? `${day}_${personId(person)}` : k,
        person,
        day,
        ms: mergedMs(sorted, now),
        shiftIds: sorted.map((s) => s.id).filter(Boolean),
        shiftId: sorted.at(-1)?.id || null,
      };
    })
    .sort((a, b) => b.day.localeCompare(a.day) || a.person.localeCompare(b.person));
}

// ---------- the weekly summary (team management) ----------
// The weeks to pick from: Mondays, this week first, back to the lab log's
// start. A week with no team days (a break, summer) is left out unless
// has(monday) says it had lab time or logs, so there are no empty weeks to
// scroll past; a week with school days stays even if it was quiet.
export function weekChoices(now = Date.now(), { dayOf = localDay, count = 8, start = LAB_LOG_START_DAY, has = () => false } = {}) {
  const out = [];
  let mon = weekStart(dayOf(now));
  const floor = weekStart(start);
  for (let i = 0; out.length < count && mon >= floor && i < 120; i++) {
    if (teamDaysInWeek(mon) > 0 || has(mon)) out.push(mon);
    mon = addDay(mon, -7);
  }
  return out;
}
// The week the summary opens on: this week, or the latest one with logs when
// nobody has logged this week (weeks: weekChoices', newest first).
export function weekToOpen(weeks = [], logs = []) {
  const have = new Set((logs || []).filter((l) => l && isDay(l.day)).map((l) => weekStart(l.day)));
  return weeks.find((w) => have.has(w)) || weeks[0] || '';
}
// The arrows: the listed week before (-1) or after (1) this one, so break
// weeks are skipped. '' at either end.
export function weekStep(weeks = [], mon, dir) {
  return (dir < 0 ? weeks.find((w) => w < mon) : weeks.filter((w) => w > mon).at(-1)) || '';
}
// A day picked on the calendar: its week, or the closest listed one before
// it (a break), or the first one.
export function weekOfDay(weeks = [], day) {
  if (!isDay(day)) return '';
  const mon = weekStart(day);
  return weeks.find((w) => w <= mon) || weeks.at(-1) || '';
}
// The Mondays of the weeks that had a shift or a log (weekChoices' has).
export function activeWeeks({ shifts = [], logs = [], dayOf = localDay } = {}) {
  const out = new Set();
  for (const s of shifts || []) if (s && Number.isFinite(s.start)) out.add(weekStart(dayOf(s.start)));
  for (const l of logs || []) if (l && isDay(l.day)) out.add(weekStart(l.day));
  return out;
}

// One week (mon: its Monday) from the logs and shifts:
// { mon, sun, hours, areas: [{ id, label, hours }], done: [{ title, person, day }],
//   blockers (open ones raised that week), photos, logs, loggers: [{ name, logs }],
//   unlogged: [{ name, days }] (lab days with no log) }
export function weekSummary({ logs = [], shifts = [], mon, now = Date.now(), dayOf = localDay, tasksOf = plainTasks, areasOf = plainAreas, taskById = new Map() } = {}) {
  const sun = addDay(mon, 6);
  const inWeek = (day) => isDay(day) && day >= mon && day <= sun;
  const weekShifts = (shifts || []).filter((s) => s?.person && Number.isFinite(s.start) && inWeek(dayOf(s.start)));
  const totalMs = [...msByPerson(weekShifts, now).values()].reduce((t, x) => t + x, 0);
  const weekLogs = (logs || []).filter((l) => l?.person && inWeek(l.day));
  const logOf = new Map(weekLogs.map((l) => [`${l.day}|${l.person}`, l]));
  const perDay = new Map();
  for (const s of weekShifts) {
    const k = `${dayOf(s.start)}|${s.person}`;
    perDay.set(k, [...(perDay.get(k) || []), s]);
  }
  const areaMs = {};
  const unlogged = new Map();
  for (const [k, list] of perDay) {
    const ms = mergedMs(list, now);
    const log = logOf.get(k);
    const areas = log ? areasOf(log).filter((a) => AREA_IDS.includes(a)) : [];
    if (!areas.length) areaMs.unlogged = (areaMs.unlogged || 0) + ms;
    else for (const a of areas) areaMs[a] = (areaMs[a] || 0) + ms / areas.length;
    const ended = list.every((s) => Number.isFinite(s.end));
    if (!log && ended && ms >= MIN_SHIFT) {
      const name = k.split('|')[1];
      unlogged.set(name, (unlogged.get(name) || 0) + 1);
    }
  }
  const areas = [...RECAP_AREAS, ['unlogged', 'Not logged']]
    .map(([id, label]) => ({ id, label, hours: hoursOf(areaMs[id] || 0) }))
    .filter((a) => a.hours > 0)
    .sort((a, b) => (a.id === 'unlogged') - (b.id === 'unlogged') || b.hours - a.hours);
  const doneSeen = new Set();
  const done = [];
  for (const l of [...weekLogs].sort((a, b) => a.day.localeCompare(b.day) || num(a.at) - num(b.at)))
    for (const t of tasksOf(l)) {
      if (t.outcome !== 'done') continue;
      const key = t.id || `${l.person}|${String(t.title || '').toLowerCase()}`;
      if (doneSeen.has(key)) continue;
      doneSeen.add(key);
      done.push({ title: t.title || 'A task', person: l.person, day: l.day, taskId: t.id || null });
    }
  const loggers = new Map();
  for (const l of weekLogs) loggers.set(l.person, (loggers.get(l.person) || 0) + 1);
  const blockers = openBlockers(logs, { tasksOf, taskById }).filter((b) => inWeek(b.day));
  return {
    mon,
    sun,
    hours: hoursOf(totalMs),
    areas,
    done,
    blockers,
    photos: weekLogs.reduce((n, l) => n + (Array.isArray(l.photos) ? l.photos.length : 0), 0),
    logs: weekLogs.length,
    loggers: [...loggers].map(([name, n]) => ({ name, logs: n })).sort((a, b) => b.logs - a.logs || a.name.localeCompare(b.name)),
    unlogged: [...unlogged].map(([name, n]) => ({ name, days: n })).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)),
  };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// The summary as plain text (Copy as text).
export function weekText(s, { team = 'Harry Trotters' } = {}) {
  if (!s) return '';
  const lines = [`${team} lab log, week of ${weekWords(s.mon)}`, ''];
  const areas = s.areas.map((a) => `${a.label} ${a.hours} h`).join(', ');
  lines.push(`${s.hours} hours at the lab${areas ? ` (${areas})` : ''}`);
  lines.push(`${plural(s.done.length, 'task')} done${s.done.length ? `: ${s.done.map((t) => t.title).join('; ')}` : ''}`);
  lines.push(`${plural(s.blockers.length, 'open blocker')}${s.blockers.length ? `: ${s.blockers.map((b) => (b.title ? `${b.title}${b.blocker ? ` (${b.blocker})` : ''}` : b.blocker)).join('; ')}` : ''}`);
  lines.push(plural(s.photos, 'photo'));
  lines.push(`${plural(s.logs, 'log')} from ${plural(s.loggers.length, 'person', 'people')}${s.loggers.length ? `: ${s.loggers.map((p) => `${first(p.name)} (${p.logs})`).join(', ')}` : ''}`);
  if (s.unlogged.length) lines.push(`No log: ${s.unlogged.map((p) => `${first(p.name)} (${plural(p.days, 'day')})`).join(', ')}`);
  return lines.join('\n');
}

// ---------- you ----------
// Your logging streak: your lab days (a shift of MIN_SHIFT or more, or a
// log) in a row, newest first, that you logged. Days you weren't at the lab
// don't break it; today doesn't either while you can still log it. A lab day
// with no school (a weekend, a day off, a break) adds when you logged it and
// never breaks it when you didn't (shared/school.js canBreak).
export function logStreak(person, opts = {}) {
  return logStreakState(person, opts).n;
}
// The same count, and whether it's the real one yet: the page loads logs a
// few weeks at a time, and a lab day before loadedFrom (the oldest day whose
// logs are loaded) looks unlogged when it may not be. { n, known }: known is
// false when the count reached such a day without ending, so the page loads
// further back before it shows a number (it showed 2, then 11 once the Team
// tab had loaded older weeks). No loadedFrom, or one at or before the lab
// log's start: every log is there.
export function logStreakState(person, { shifts = [], logs = [], now = Date.now(), dayOf = localDay, minShift = MIN_SHIFT, start = LAB_LOG_START, loadedFrom = null } = {}) {
  const logged = new Set((logs || []).filter((l) => l?.person === person && isDay(l.day)).map((l) => l.day));
  const labDays = new Set(logged);
  for (const s of shifts || [])
    if (s?.person === person && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end >= start && s.end - s.start >= minShift) labDays.add(dayOf(s.start));
  const today = dayOf(now);
  const partial = isDay(loadedFrom) && loadedFrom > dayOf(start);
  let n = 0;
  for (const day of [...labDays].sort().reverse()) {
    if (day > today) continue;
    if (partial && day < loadedFrom) return { n, known: false };
    if (logged.has(day)) n++;
    else if (day === today || !canBreak(day)) continue;
    else break;
  }
  return { n, known: true };
}
// What the streak badge shows, from logStreakState and how loading went:
//   null                      still counting ("…")
//   { n, exact: true }        the real count
//   { n, exact: false }       at least n: older logs didn't load ("6+")
//   { n: null, exact: false } can't count it now (no shifts, or nothing so far)
// failed: loading older logs failed; stalled: the shifts or recent logs never
// arrived. Without the shifts a count could be too high, so there's no number.
export function streakShown(st, { ready = true, shiftsReady = true, failed = false, stalled = false } = {}) {
  if (ready && st?.known) return { n: st.n, exact: true };
  if (!failed && !stalled) return null;
  if (!shiftsReady || !(st?.n > 0)) return { n: null, exact: false };
  return { n: st.n, exact: false };
}
// Your newest log.
export const lastLogOf = (person, logs = []) => [...(logs || [])].filter((l) => l?.person === person && isDay(l.day)).sort(byNewest)[0] || null;
