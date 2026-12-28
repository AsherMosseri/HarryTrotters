// Auto shifts from the daily lab check-in. Answering Yes for a time of day
// (shared/checkin.js: 'lunch' or 'after') means the server starts a shift
// for you at that time's start, ends it at its end, and you can end it
// earlier or stay up to STAY_LATER_MIN minutes later. The server's sweep
// (functions/autoshift.js) and the demo (src/data/demoStore.js) both use
// these, so they agree on the times and on who gets one.
//
// A shift it starts is a normal shift (coins, pet XP, hours, edits all work
// the same) with a few more fields only the server (or team management)
// sets: auto ('lunch' | 'after'), window ('ms' | 'hs' | 'after'),
// plannedEnd (when it ends by itself; you can move it within
// [now, latestEnd]) and latestEnd (the time's end + STAY_LATER_MIN).

import { openSlots } from './checkin.js';
import { DEFAULT_GRADE, nameKey } from './team.js';
import { zonedMs } from './matches.js';

const MIN = 60000;
export const STAY_LATER_MIN = 20;
// Stay later: these many minutes past the time's end (never past latestEnd).
export const STAY_LATER_STEPS = [10, 20];
// The times (New York), changeable by team management in the check-in
// settings (settings/team.autoShiftTimes).
export const AUTO_WINDOWS = {
  ms: { label: 'Middle school lunch', start: '11:50', end: '12:35' },
  hs: { label: 'High school lunch', start: '12:50', end: '13:35' },
  after: { label: 'After school', start: '15:35', end: '17:45' },
};
export const WINDOW_IDS = Object.keys(AUTO_WINDOWS);

const hhmm = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

// Saved times with the defaults filled in; a time that isn't a clean
// 'HH:MM' pair ending after it starts falls back to its default.
export function cleanTimes(saved) {
  const out = {};
  for (const id of WINDOW_IDS) {
    const s = saved && typeof saved === 'object' ? saved[id] : null;
    const ok = s && hhmm(s.start) && hhmm(s.end) && s.end > s.start;
    out[id] = { start: ok ? s.start : AUTO_WINDOWS[id].start, end: ok ? s.end : AUTO_WINDOWS[id].end };
  }
  return out;
}

// Which time someone's Yes means: lunch splits by grade like lunchOf in
// src/config.js (8th grade and below: middle school lunch); no grade
// (mentors and such) is high school lunch.
export function windowOf(slot, grade) {
  if (slot === 'after') return 'after';
  if (slot !== 'lunch') return null;
  const g = Number(grade);
  return Number.isFinite(g) && g > 0 && g <= 8 ? 'ms' : 'hs';
}

// One day's window in ms: { window, start, end, latestEnd }.
export function windowOn(day, slot, grade, times) {
  const w = windowOf(slot, grade ?? DEFAULT_GRADE);
  if (!w) return null;
  const t = cleanTimes(times)[w];
  const start = zonedMs(`${day}T${t.start}`);
  const end = zonedMs(`${day}T${t.end}`);
  return { window: w, start, end, latestEnd: end + STAY_LATER_MIN * MIN };
}

// When the last time a check-in (or a schedule's day: { slots, off }) still
// asks about is over, in ms; null when it asks nothing. After that there's
// nothing left to say yes to, so it isn't made or put in anyone's way.
// Without a grade, lunch is over when the later of the two lunches is.
export function timesOver(day, c, times, grade) {
  const grades = grade == null ? [8, 9] : [grade];
  const ends = openSlots(c).flatMap((slot) => grades.map((g) => windowOn(day, slot, g, times)?.end ?? 0));
  return ends.length ? Math.max(...ends) : null;
}

// The same id for the same person, day and time, so it's made once however
// many sweeps run (and overlapping ones can't both make it).
export const autoShiftId = (day, slot, person) => `auto-${day}-${slot}-${nameKey(person)}`;

// Everyone's answers on a check-in under current names. An answer saved
// under the exact current name wins over one saved under an old name.
export function answersOf(checkin, rename = (n) => n) {
  const out = new Map();
  for (const [k, v] of Object.entries(checkin?.answers || {})) {
    if (!v || typeof v !== 'object') continue;
    const name = rename(k);
    if (!name) continue;
    if (!out.has(name) || k === name) out.set(name, v);
  }
  return out;
}

// Does this person have a running shift, or one overlapping [start, end)?
export function busyIn(shifts, person, start, end) {
  return shifts.some((s) => s.person === person && (s.end == null || (s.start < end && s.end > start)));
}

// The auto shifts to make now. Everything is under current names.
//   day: today ('YYYY-MM-DD', New York); now: ms
//   checkins: that day's check-ins; times: settings/team.autoShiftTimes
//   gradeOf(name): their grade (or null); shifts: their shifts around today
//   made: ids already made once (the server's log), never made again
// Skipped: No (or no answer, or changed to No), a time marked not available,
// no check-in that day, before the start or at/after the end, already made,
// or the person already on a shift (running, or overlapping the time).
export function planAutoShifts({ day, now, checkins, times, gradeOf = () => null, rename = (n) => n, shifts = [], made = new Set() }) {
  const out = [];
  const taken = new Set();
  for (const c of checkins || []) {
    if (!c || c.date !== day) continue;
    const open = openSlots(c);
    for (const [person, answer] of answersOf(c, rename))
      for (const slot of open) {
        if (answer[slot] !== true) continue;
        const id = autoShiftId(day, slot, person);
        if (taken.has(id) || made.has(id)) continue;
        const w = windowOn(day, slot, gradeOf(person), times);
        if (!w || !(now >= w.start && now < w.end)) continue;
        if (busyIn([...shifts, ...out], person, w.start, w.end)) continue;
        taken.add(id);
        out.push({ id, person, slot, ...w, checkinId: c.id || '' });
      }
  }
  return out;
}

// The shift doc the server writes for a plan from planAutoShifts.
export const autoShiftDoc = (p, now) => ({
  person: p.person,
  start: p.start,
  end: null,
  note: '',
  subteam: '',
  taskIds: [],
  auto: p.slot,
  window: p.window,
  plannedEnd: p.end,
  latestEnd: p.latestEnd,
  day: p.day || '',
  checkinId: p.checkinId || '',
  createdBy: 'Auto shift',
  byUid: '',
  at: now,
});

// Running auto shifts whose planned end has passed: { id, end }. Never later
// than latestEnd, never before the start.
export function autoEnds(shifts, now) {
  const endOf = (s) => Math.min(s.plannedEnd, Number.isFinite(s.latestEnd) ? s.latestEnd : s.plannedEnd);
  return shifts
    .filter((s) => s.auto && s.end == null && Number.isFinite(s.plannedEnd) && endOf(s) <= now)
    .map((s) => ({ id: s.id, end: Math.max(s.start, endOf(s)) }));
}

// "Ends at 12:35" reminders: running auto shifts ending within `lead` ms,
// not reminded yet.
export const endReminders = (shifts, now, lead = 10 * MIN) =>
  shifts.filter((s) => s.auto && s.end == null && !s.endReminded && Number.isFinite(s.plannedEnd) && s.plannedEnd > now && s.plannedEnd - now <= lead);

// The time's own end (before staying later).
export const slotEndOf = (s) => (Number.isFinite(s?.latestEnd) ? s.latestEnd - STAY_LATER_MIN * MIN : s?.plannedEnd);

// Stay later choices: [{ min, at }] (+10 min, +20 min past the time's end).
export const stayLaterChoices = (s) => STAY_LATER_STEPS.map((m) => ({ min: m, at: Math.min(s.latestEnd, slotEndOf(s) + m * MIN) }));

// Can the person move their running auto shift's planned end to `at`?
// Within [now, latestEnd], whole ms (the same check as firestore.rules,
// which also allows a minute for a phone's clock being a little off).
export function plannedEndOk(s, at, now) {
  if (!s?.auto || s.end != null) return false;
  if (!Number.isInteger(at) || !Number.isFinite(s.latestEnd)) return false;
  return at >= now - MIN && at <= s.latestEnd && at > s.start;
}

// When a shift really ends if ended at `at`: an auto shift never runs past
// its planned end (the sweep ends it there; ending a bit after, before the
// sweep came round, still ends there). Others end at `at`.
export function endFor(s, at) {
  if (!s?.auto || !Number.isFinite(s.plannedEnd)) return at;
  return Math.max(s.start, Math.min(at, s.plannedEnd));
}

// "Lunch shift" / "After-school shift".
export const autoLabel = (s) => (s?.auto === 'after' ? 'After-school shift' : 'Lunch shift');
// "lunch" / "after-school", for "Your lunch shift started".
export const autoWord = (s) => (s?.auto === 'after' ? 'after-school' : 'lunch');

// "11:50" → "11:50" (no AM/PM for a time everyone knows is the school day).
export function shortClock(t) {
  const [h, m] = String(t || '').split(':').map(Number);
  if (!Number.isFinite(h)) return '';
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')}`;
}
// What Yes means for this person, for the check-in: "Yes starts your shift at 11:50".
export function yesText(slot, grade, times) {
  const w = windowOf(slot, grade ?? DEFAULT_GRADE);
  if (!w) return '';
  return `Yes starts your shift at ${shortClock(cleanTimes(times)[w].start)}`;
}

// ---------- asking for the lab log when an auto shift ends (4.0) ----------
// Shifts shorter than this need no log (src/labLog.js MIN_SHIFT).
export const LOG_MIN_MS = 15 * MIN;
// "45 min", "1 h 45 min", "2 h".
export function spanWords(ms) {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}
// The note when an auto shift ends by itself: "Lunch shift done · 45 min.
// Tap to log it." It opens the log for that shift (lablog:<shift id>). Only
// for people with 4.0, when the lab log isn't off, for a shift long enough to
// log, and not when they already logged it. Null: no note.
export function autoEndNote(s, end, { four = false, labLog = 'required', logged = false } = {}) {
  if (!four || labLog === 'off' || logged || !s?.id) return null;
  if (!Number.isFinite(end) || !Number.isFinite(s.start) || end - s.start < LOG_MIN_MS) return null;
  return {
    title: `${autoLabel(s)} done · ${spanWords(end - s.start)}`,
    body: 'Tap to log it. It’s filled in from your shift.',
    open: `lablog:${s.id}`,
    tag: `autoend-${s.id}`,
  };
}
// The "ends at 12:35" reminder's words. With 4.0 (and the lab log on) it
// offers the log too, and a "Log it now" button where the phone shows them.
export function endReminderNote(s, { four = false, labLog = 'required' } = {}) {
  const more = Number.isFinite(s?.latestEnd) && s.plannedEnd < s.latestEnd ? Math.round((s.latestEnd - s.plannedEnd) / MIN) : 0;
  const log = four && labLog !== 'off';
  const stay = more ? `Staying later? Tap to add up to ${more} minutes.` : 'It ends by itself.';
  return {
    body: log ? `${stay} Or log it now.` : stay,
    actions: log ? [{ id: 'log', title: 'Log it now', open: `lablog:${s.id}` }] : [],
  };
}
