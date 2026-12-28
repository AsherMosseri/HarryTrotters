// The lab check-in schedule (settings/team.checkinSchedule), shared by the
// app and the scheduledCheckin function so both agree on which days it's asked:
// { on, mode: 'school' | 'days', days: [0-6], time: 'HH:MM', newDay?, skip: ['YYYY-MM-DD'], question, slots, off }
// mode 'school' asks on school days (school.js isTeamDay: team management's
// meet days too, not school days they marked off); 'days' (or no mode, as saved
// before school days existed) on the picked weekdays. Days in skip are never asked;
// off holds single times not asked on a day (below).
// newDay (4.0): no set time. The day's check-in is there from midnight and tells
// nobody; the app asks each person the first time they open it that day.

import { isTeamDay } from './school.js';
import { sameName } from './team.js';

export const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekdayOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();

// Whether the schedule asks on this day, before any skips.
export function scheduledOn(s, day) {
  if (!s?.on) return false;
  return s.mode === 'school' ? isTeamDay(day) : (s.days || []).includes(weekdayOf(day));
}

// The first school day (team day) after this one ("Not tomorrow" on a
// Friday is Monday, or later after a long weekend or a break).
export function nextSchoolDay(day) {
  let d = addDays(day, 1);
  for (let i = 0; i < 120 && !isTeamDay(d); i++) d = addDays(d, 1);
  return d;
}

// The next n days the schedule would ask on (skipped ones included), from `from` on.
export function upcomingDays(s, from, n = 15) {
  const out = [];
  for (let d = from, i = 0; out.length < n && i < 120; d = addDays(d, 1), i++) if (scheduledOn(s, d)) out.push(d);
  return out;
}

// Skipped days to save: no past days (so the list doesn't grow forever), no
// repeats, in order.
export const cleanSkips = (skip, today) => [...new Set((skip || []).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && d >= today))].sort();

// ---------- times not asked (3.2.7) ----------
// Team management can mark one time of a day (lunch or after school) as not
// available, with a reason or none ("Lab closed for a teacher meeting"):
// - for a day the schedule will ask on: checkinSchedule.off =
//   { 'YYYY-MM-DD': { lunch: 'reason' } } (the scheduled check-in copies that
//   day's into its own `off` when it's made);
// - on a check-in already asked: checkins/{id}.off = { after: '' }.
// The reason is '' for none. A time that's off isn't asked: answers only need
// the open ones, and answers people already gave for it are kept but don't
// count or show while it's off. Every time off: that day isn't asked at all.
export const OFF_REASON_MAX = 100;
export const SLOT_IDS = ['lunch', 'after'];
export const cleanReason = (r) => String(r ?? '').replace(/\s+/g, ' ').trim().slice(0, OFF_REASON_MAX);

// A check-in's (or a schedule day's) times that are off: { slot: reason }, only
// the times it asks.
export function offOf(c) {
  const off = c?.off && typeof c.off === 'object' ? c.off : {};
  return Object.fromEntries((c?.slots || []).filter((s) => typeof off[s] === 'string').map((s) => [s, off[s]]));
}
// The times a check-in still asks.
export const openSlots = (c) => (c?.slots || []).filter((s) => !(s in offOf(c)));
// Has this answer (null: none) covered every time still asked?
export const answeredAll = (c, answer) => openSlots(c).every((s) => typeof answer?.[s] === 'boolean');

// The times off on one day of the schedule: { slot: reason }.
export function scheduleOffOn(s, day) {
  const off = s?.off?.[day];
  return offOf({ slots: s?.slots || [], off });
}
// Whether the schedule asks on this day: scheduled, not skipped, and at least
// one of its times still open.
export const asksOn = (s, day) =>
  scheduledOn(s, day) && !(s.skip || []).includes(day) && (s.slots || []).some((x) => !(x in scheduleOffOn(s, day)));

// What the scheduled check-in for this day starts with (the server's
// scheduledCheckin and the demo's): its times, and the ones off that day.
export function scheduledCheckinFields(s, day) {
  const off = scheduleOffOn(s, day);
  return { slots: s.slots, ...(Object.keys(off).length && { off }), ...(s.newDay === true && { quiet: true }) };
}

// Whether to make today's check-in now. At a set time: from then to 6 hours
// later (so a late deploy doesn't ask at night). New day: from midnight, since
// it buzzes nobody. Neither once every time it would ask about is over
// (until: shared/autoshift.js timesOver), like a schedule turned on in the
// evening; a set time later than that was picked on purpose and still asks.
// at: that time today in ms (the server works it out for the time zone).
export const ASK_LATE = 6 * 3600000;
export function askWindow(s, midnight, now, at = null, until = null) {
  if (s?.newDay === true) return now >= midnight && (until == null || now < until);
  if (!/^\d\d:\d\d$/.test(s?.time || '')) return false;
  const [h, m] = s.time.split(':').map(Number);
  const from = at ?? midnight + (h * 60 + m) * 60000;
  if (until != null && from < until && now >= until) return false;
  return now >= from && now <= from + ASK_LATE;
}

// Times off to save on the schedule: only days from today on, known times,
// tidy reasons, no empty days.
export function cleanOff(off, today) {
  const out = {};
  for (const [day, v] of Object.entries(off && typeof off === 'object' ? off : {})) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || day < today || !v || typeof v !== 'object') continue;
    const slots = Object.fromEntries(SLOT_IDS.filter((s) => typeof v[s] === 'string').map((s) => [s, cleanReason(v[s])]));
    if (Object.keys(slots).length) out[day] = slots;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}
// One time turned off (reason a string, '' for none) or back on (reason null).
export function withOff(off, day, slot, reason) {
  const next = { ...(off || {}) };
  const dayOff = { ...(next[day] || {}) };
  if (reason == null) delete dayOff[slot];
  else dayOff[slot] = cleanReason(reason);
  if (Object.keys(dayOff).length) next[day] = dayOff;
  else delete next[day];
  return next;
}
// "Not available: Lab closed for a teacher meeting", or just "Not available".
export const offText = (reason) => (reason ? `Not available: ${reason}` : 'Not available');
// What changed between two schedules' times off: [{ day, slot, reason }]
// (reason null: back on), so a day's check-in already asked can follow.
export function offChanges(before, after) {
  const out = [];
  const days = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const day of [...days].sort())
    for (const slot of SLOT_IDS) {
      const a = before?.[day]?.[slot];
      const b = after?.[day]?.[slot];
      if (a !== b && (typeof a === 'string' || typeof b === 'string')) out.push({ day, slot, reason: typeof b === 'string' ? b : null });
    }
  return out;
}

// ---------- your usual answer (4.0) ----------
// What someone usually answers on this weekday, from their own past answers:
// the same weekday over the last USUAL_WEEKS weeks, each time (lunch, after
// school) on its own. A time needs at least USUAL_MIN answers and a clear
// majority (more Yes than No, or more No than Yes); a tie or too few answers
// means no usual for that time. Nothing new is stored: it's worked out from
// the check-ins already there. New people have no usual.
export const USUAL_WEEKS = 5;
export const USUAL_MIN = 2;

// Someone's answer on a check-in, through renames and look-alike spellings
// (an answer saved under the exact name wins).
export function answerIn(c, name, rename = (n) => n) {
  let found = null;
  for (const [k, v] of Object.entries(c?.answers || {})) {
    if (!v || typeof v !== 'object') continue;
    const saved = rename(k);
    if (saved === name) return v;
    if (!found && sameName(saved, name)) found = v;
  }
  return found;
}

// { lunch: true, after: false }, only the times there's a usual for; null for none.
export function usualAnswer(name, day, checkins, { rename = (n) => n, weeks = USUAL_WEEKS } = {}) {
  if (!name || !/^\d{4}-\d\d-\d\d$/.test(day || '')) return null;
  const wd = weekdayOf(day);
  const from = addDays(day, -weeks * 7);
  // Newest first, so a day with two check-ins counts its latest answer once.
  const past = (checkins || [])
    .filter((c) => c && typeof c.date === 'string' && c.date < day && c.date >= from && weekdayOf(c.date) === wd)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  const votes = Object.fromEntries(SLOT_IDS.map((s) => [s, []]));
  const counted = new Set();
  for (const c of past) {
    const a = answerIn(c, name, rename);
    if (!a) continue;
    for (const s of openSlots(c)) {
      if (!(s in votes) || typeof a[s] !== 'boolean' || counted.has(`${c.date}|${s}`)) continue;
      counted.add(`${c.date}|${s}`);
      votes[s].push(a[s]);
    }
  }
  const out = {};
  for (const s of SLOT_IDS) {
    const yes = votes[s].filter(Boolean).length;
    const no = votes[s].length - yes;
    if (votes[s].length >= USUAL_MIN && yes !== no) out[s] = yes > no;
  }
  return Object.keys(out).length ? out : null;
}

// The usual as an answer to this check-in (every time it still asks), or null
// when any of them has no usual.
export function usualFor(c, usual) {
  const open = openSlots(c);
  if (!usual || !open.length || open.some((s) => typeof usual[s] !== 'boolean')) return null;
  return Object.fromEntries(open.map((s) => [s, usual[s]]));
}
// "lunch", "after school", "lunch and after school"; '' when it's all No.
export function usualWords(answer) {
  const yes = SLOT_IDS.filter((s) => answer?.[s] === true).map((s) => (s === 'lunch' ? 'lunch' : 'after school'));
  return yes.join(' and ');
}
export const capFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
// The same answer for every time this check-in asks?
export const sameAnswer = (c, a, b) => openSlots(c).every((s) => typeof a?.[s] === 'boolean' && a?.[s] === b?.[s]);

// One tap's answer: 'yes' (the usual, which has to say Yes to something) or
// 'no' (No for every time asked). Kept: answers already given for times that
// are off. Null when it can't be answered that way.
export function actAnswer(c, usual, act, existing = null) {
  const open = openSlots(c);
  if (!open.length) return null;
  let picked = null;
  if (act === 'no') picked = Object.fromEntries(open.map((s) => [s, false]));
  else if (act === 'yes') {
    const u = usualFor(c, usual);
    if (u && open.some((s) => u[s] === true)) picked = u;
  }
  if (!picked) return null;
  const { at: _at, ...kept } = existing && typeof existing === 'object' ? existing : {};
  return { ...kept, ...picked };
}

// The notification for a new check-in. Without 4.0 it's as before (opens
// Shifts). With it, it asks what Today's card asks ("Going to the lab
// today?"), says your usual under it ("You usually go at lunch") and opens
// the card; where the phone shows buttons on notifications, Yes (your
// usual) and No answer right there (through the checkinAct function).
export const CHECKIN_ASK = 'Going to the lab today?';
export function checkinNote({ id, by, question, usual = null, four = false }) {
  const from = (by || 'Someone').split(' ')[0];
  if (!four) return { title: `Lab check-in from ${from}`, body: question || 'Are you going to the lab today?', open: 'view:shifts', actions: [] };
  const open = `checkin:${id}`;
  if (!usual) return { title: CHECKIN_ASK, body: `From ${from}. Tap to answer.`, open, actions: [] };
  const words = usualWords(usual);
  if (!words) return { title: CHECKIN_ASK, body: 'You usually don’t go. Tap to answer.', open, actions: [{ id: 'no', title: 'No' }] };
  return {
    title: CHECKIN_ASK,
    body: `You usually go ${words.replace(/^lunch/, 'at lunch')}. Tap to answer.`,
    open,
    actions: [
      { id: 'yes', title: `Yes, ${words}` },
      { id: 'no', title: 'No' },
    ],
  };
}
