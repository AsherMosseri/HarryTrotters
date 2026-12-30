// 4.0's one-glance Today: the pure parts (no imports from the app, so node
// tests run them as they are; scripts/test-today.mjs).
//
//   needsNow      which "Needs you now" cards show (at most 3, in a fixed
//                 order); the rest become one-line rows
//   needsTask     the overdue or due-today task for its card
//   newestMention the newest unread mention or DM for its card
//   countdown     the small band: "12 days to League Meet 2 · 4 tasks left"
//   *Fact         the one fact each folded row says
//
// Days are 'YYYY-MM-DD' strings, compared and counted by the calendar only.
// Overdue goes by the school calendar (shared/school.js isOverdue).

import { bySoonest, daysFrom, overdueCount } from './tasks.js';

// ---------- Needs you now ----------
// In this order: the lab check-in, the lab log after a shift, an overdue or
// due-today task, a mention, then team management's cards (approvals, then
// the Monday plan). Only the first MAX_NEEDS show as cards.
export const NEED_ORDER = ['checkin', 'lablog', 'task', 'mention', 'approve', 'plan'];
export const MAX_NEEDS = 3;
// items: [{ kind, ... }] in any order (unknown kinds and repeats are dropped).
// → { cards: up to MAX_NEEDS in NEED_ORDER, rest: the others, same order }.
export function needsNow(items = [], max = MAX_NEEDS) {
  const seen = new Set();
  const sorted = (items || [])
    .filter((it) => it && NEED_ORDER.includes(it.kind) && !seen.has(it.kind) && seen.add(it.kind))
    .sort((a, b) => NEED_ORDER.indexOf(a.kind) - NEED_ORDER.indexOf(b.kind));
  const n = Math.max(0, Math.floor(Number(max) || 0));
  return { cards: sorted.slice(0, n), rest: sorted.slice(n) };
}

const live = (t) => t && !t.deletedAt;
// The task for the card: your most overdue open task, else one due today.
// recent: ids just finished with the circle (their row stays, with Undo);
// pass the tasks with those already put back as they were. → { task, overdue,
// dueToday } or null.
export function needsTask(tasks = [], me, today, recent = new Set()) {
  const mine = (tasks || []).filter((t) => live(t) && (t.assignees || []).includes(me) && (t.status !== 'done' || recent.has(t.id)) && t.dueDate && t.dueDate <= today).sort(bySoonest);
  if (!mine.length) return null;
  return { task: mine[0], overdue: overdueCount(mine, today), dueToday: mine.filter((t) => t.dueDate === today).length };
}

// The newest unread mention or DM. unread: { key: { count, mentions, muted,
// mention } } where mention is that chat's newest unread message that's
// for you (Workspace.jsx); convs: [{ key, kind, name, short, announce }].
// Announcements are left out (they have their own banner). → { conv, msg } or null.
export function newestMention(convs = [], unread = {}) {
  let best = null;
  for (const c of convs || []) {
    const u = unread?.[c.key];
    const m = u?.mention;
    if (!m || !(u.mentions > 0) || c.announce || m.deleted) continue;
    if (!best || (m.at || 0) > (best.msg.at || 0)) best = { conv: c, msg: m };
  }
  return best;
}

// ---------- the band ----------
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const partsOf = (day) => day.split('-').map(Number);
const weekday = (day) => {
  const [y, m, d] = partsOf(day);
  return WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};
// 'Dec 30'
export const shortDay = (day) => {
  const [, m, d] = partsOf(day);
  return `${MONTH[m - 1]} ${d}`;
};
// A due day said plainly from today: 'today', 'tomorrow', 'Mon' (this week),
// 'Dec 30' (further), 'yesterday', '3 days ago'.
export function whenWords(day, today) {
  const n = daysFrom(today, day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n < 0) return `${-n} days ago`;
  if (n <= 6) return weekday(day);
  return shortDay(day);
}
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The countdown band. left: days to the competition (0 while it's on; -1 or
// no competition: none). tasksLeft: the team's open tasks due before it.
// → { num, label, sub } or null.
export function countdown({ left = -1, name = '', dates = '', on = false, tasksLeft = 0 } = {}) {
  if (!(left >= 0) || !name) return null;
  const label = left === 0 ? `${name} is ${on ? 'on' : 'today'}` : `${left === 1 ? 'day' : 'days'} to ${name}`;
  const sub = [dates, left > 0 && tasksLeft > 0 && `${plural(tasksLeft, 'task')} left before it`].filter(Boolean).join(' · ');
  return { num: left, label, sub };
}

// ---------- the rows' facts ----------
// Your tasks: "3, next due Mon" / "3, 1 overdue" / "3, no due dates" / null (none open).
export function tasksFact(tasks = [], me, today) {
  const mine = (tasks || []).filter((t) => live(t) && t.status !== 'done' && (t.assignees || []).includes(me));
  if (!mine.length) return null;
  const overdue = overdueCount(mine, today);
  if (overdue) return `${mine.length}, ${overdue} overdue`;
  const next = mine.filter((t) => t.dueDate).sort(bySoonest)[0];
  if (!next) return `${mine.length}, no due dates`;
  // A day already past that isn't overdue yet (school's out): its date.
  const w = next.dueDate < today ? shortDay(next.dueDate) : whenWords(next.dueDate, today);
  return `${mine.length}, ${w === 'today' ? 'one due today' : `next due ${w}`}`;
}
// Goals: "0 of 3 done today" / "All 3 done today".
export function goalsFact({ done = 0, total = 0 } = {}) {
  if (!(total > 0)) return null;
  return done >= total ? `All ${total} done today` : `${done} of ${total} done today`;
}
// At the lab: names are first names of the others there; me: you're on a shift.
export function labFact(names = [], me = false) {
  const n = names.length;
  if (!n) return me ? 'Just you' : 'Nobody right now';
  if (me) return n === 1 ? `You and ${names[0]}` : n === 2 ? `You, ${names[0]} and ${names[1]}` : `You and ${n} others`;
  return n === 1 ? names[0] : n === 2 ? `${names[0]} and ${names[1]}` : `${names[0]}, ${names[1]} and ${n - 2} more`;
}
// Team this week: hours this week, and last week's up to the same weekday and
// time (numbers of hours; shared/stats.js seasonStats soFar). A number and its
// "h" never split across lines (no-break spaces).
// "38.9 h · same time last week 9.7 h" / "No hours yet · same time last week 9.7 h".
const NB = '\u00a0';
export function weekFact({ hours = 0, last = 0 } = {}) {
  const h = Math.round(hours * 10) / 10;
  const l = Math.round(last * 10) / 10;
  const was = l > 0 ? ` · same time last week ${l.toFixed(1)}${NB}h` : '';
  return h > 0 ? `${h.toFixed(1)}${NB}h${was}` : `No hours yet${was}`;
}
// Unread: waiting = [{ kind: 'dm'|'channel', name, short, count }], newest first.
// "2 in #cad, 1 from Leonard" / "9 in 4 chats".
export function unreadFact(waiting = []) {
  const list = (waiting || []).filter((w) => w && w.count > 0);
  if (!list.length) return null;
  const total = list.reduce((s, w) => s + w.count, 0);
  if (list.length > 2) return `${total} in ${list.length} chats`;
  return list.map((w) => (w.kind === 'dm' ? `${w.count} from ${String(w.short || w.name || '').split(' ')[0]}` : `${w.count} in #${w.name}`)).join(', ');
}
// Pet City: a team event (functions/shared/events.js eventView), or how many
// pets live there.
export function petCityFact(v, pets = 0) {
  if (v && v.status === 'live') {
    if (v.done) return 'Every tier reached';
    if (v.next) return `${v.toNext} h to ${v.next.label}`;
    return `${Math.round(v.hours * 10) / 10} h so far`;
  }
  if (v && v.status === 'upcoming') return 'A team event is coming up';
  return pets > 0 ? `${plural(pets, 'pet')} in town` : 'Walk around town';
}
// The team robot (functions/shared/pets.js mascotState).
// On a school break it's resting: "On break, 82%" ("Exam week, 82%" in one).
export function robotFact({ mood = 'ok', energy = 0, onBreak = false, exams = false } = {}) {
  const word = exams ? 'Exam week' : onBreak ? 'On break' : mood === 'happy' ? 'Fully charged' : mood === 'ok' ? 'Running fine' : 'Low battery';
  return `${word}, ${Math.round(energy)}%`;
}
// Lab bingo: the week's card (functions/shared/bingo.js), or null while it loads.
export function bingoFact(card, size = 25) {
  if (!card) return null;
  if (card.full) return 'Full card!';
  const lines = (card.lines || []).filter((l) => l.done).length;
  return `${card.filled || 0} of ${size} squares${lines ? `, ${plural(lines, 'line')}` : ''}`;
}
// Before the event: how many of its lines are still open (src/readiness.js),
// counting only the ones this person can see (tasks, parts, checklists).
export function readyLeft(r, on = []) {
  if (!r) return 0;
  const has = (id) => on.includes(id);
  let n = 0;
  if (has('tasks') && r.due?.n > 0) n++;
  if (has('tasks') && r.blocked?.length > 0) n++;
  if (has('parts') && r.parts?.n > 0) n++;
  if (has('checklists')) n += (r.listsLeft || []).length;
  if (has('runs') && r.practice && !r.practice.met) n++;
  if (r.interview && !r.interview.practiced) n++;
  return n;
}
// What's left before the event, in the same units as the countdown band
// ("8 tasks left before it"): "8 tasks, 2 parts, 1 checklist left". Up to
// three kinds; the rest are "and N more". Just a count when there's no
// readiness to name (a number), "Ready" when nothing is left.
export function readyFact(r, on = []) {
  if (typeof r === 'number' || r == null) return r > 0 ? `${r} left` : 'Ready';
  const has = (id) => on.includes(id);
  const bits = [];
  if (has('tasks') && r.due?.n > 0) bits.push(plural(r.due.n, 'task'));
  if (has('tasks') && r.blocked?.length > 0) bits.push(`${r.blocked.length} blocked`);
  if (has('parts') && r.parts?.n > 0) bits.push(plural(r.parts.n, 'part'));
  if (has('checklists') && r.listsLeft?.length > 0) bits.push(plural(r.listsLeft.length, 'checklist'));
  if (has('runs') && r.practice && !r.practice.met) bits.push('the practice score');
  if (r.interview && !r.interview.practiced) bits.push('interview practice');
  if (!bits.length) return 'Ready';
  const shown = bits.slice(0, 3).join(', ');
  return bits.length > 3 ? `${shown} and ${bits.length - 3} more left` : `${shown} left`;
}
// "For you to approve (N)": each line counts what it holds (n, default 1).
export const approveCount = (lines = []) => (lines || []).reduce((s, l) => s + (!l ? 0 : l.n == null ? 1 : Math.max(0, Math.floor(Number(l.n) || 0))), 0);
// Done this week: "4 finished" (the team's).
export const doneFact = (n) => (n > 0 ? `${n} finished` : null);

// ---------- Tiles at a glance (4.0) ----------
// Under the countdown: a grid of visual tiles, each one tap to its page. A
// tile hides itself when its feature or tab is off, and the grid closes up
// (the CSS makes the last tile span the empty cells, so there are no holes).
// Owner-only things are never tiles (they're rows on top).
export const TILE_ORDER = ['goals', 'pet', 'hours', 'battery', 'bingo', 'city'];
// on: { goals, pet, hours, battery, bingo, city } (true: show it). → ids in order.
export function todayTiles(on = {}) {
  return TILE_ORDER.filter((id) => !!on?.[id]);
}
// The grid's columns for its width (phone 2, iPad 3 or 4), and each tile's
// span so the last row has no holes: with an odd count on a phone, the last
// tile spans 2. The app does this in CSS (shell.css .t4-tiles); this says
// the same thing for the tests.
export const tileCols = (width) => (width >= 760 ? 4 : width >= 480 ? 3 : 2);
export function tileSpans(n, cols) {
  const c = Math.max(1, Math.floor(Number(cols) || 1));
  const spans = Array.from({ length: n }, () => 1);
  const r = n % c;
  if (n && r) spans[n - 1] = c - r + 1;
  return { cols: c, spans };
}
// Competition mode's button on Today: big from two days before the event on,
// small before that (left: days until it, null or negative when none is coming).
export const COMP_MODE_NEAR = 2;
export const compModeFar = (left) => !(left >= 0 && left <= COMP_MODE_NEAR && left !== null);
// The rows on top (what needs you): at most max show, the rest behind "+N more".
export function topRows(entries = [], max = MAX_NEEDS) {
  const list = (entries || []).filter(Boolean);
  const n = Math.max(0, Math.floor(Number(max) || 0));
  return { shown: list.slice(0, n), hidden: list.slice(n) };
}
// Team hours tile: two bars, this week and last week up to the same time,
// as fractions of the bigger one (hours, numbers).
export function hoursBars({ hours = 0, last = 0 } = {}) {
  const h = Math.max(0, Number(hours) || 0);
  const l = Math.max(0, Number(last) || 0);
  const top = Math.max(h, l);
  return top > 0 ? { now: h / top, last: l / top } : { now: 0, last: 0 };
}
// Robot batteries tile (src/batteries.js docs): charged of the ones not
// retired. null when there are none (the tile hides).
export function batteryGauge(list = []) {
  const live = (list || []).filter((b) => b && b.status !== 'retired');
  if (!live.length) return null;
  const charged = live.filter((b) => b.status === 'charged').length;
  const robot = live.filter((b) => b.status === 'robot').length;
  return { charged, robot, total: live.length, level: charged / live.length };
}

// A long message on a small card, shortened between words (a word cut in two
// reads as a mistake). One long word, like a link, can only be cut.
export function wholeWords(text = '', most = 90) {
  const s = String(text || '').trim();
  if (s.length <= most) return s;
  const cut = s.slice(0, most);
  const at = /\s/.test(s[most - 1]) ? most - 1 : cut.search(/\s\S*$/);
  return `${(at > most / 3 ? cut.slice(0, at) : cut.slice(0, most - 1)).replace(/[\s,;:.–—-]+$/, '')}…`;
}
