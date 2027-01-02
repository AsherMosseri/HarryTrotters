// One robot in one match while it's being scouted: what was tapped, the
// answers after, and what gets saved from that. No page here (tests:
// scripts/test-scout-page.mjs).
//   taps     { counter key: n }, only the ones touched
//   a        the answers, under the saved keys: autoLeave, brokeDown, wantPartner…
//   log      what was done, in order, for Undo
//   exact    a saved match being edited: its counters are what they say, and
//            one that isn't there is unknown (while counting, see countsFrom)
import { NOTE_MAX, cleanEntry } from '../../../functions/shared/scout.js';
import { COUNTERS, cleanMatch, countsFrom, estimate, tagsFromMatch } from '../../../functions/shared/scout2.js';

const COUNTER_KEYS = COUNTERS.map(([k]) => k);
const MAX = Object.fromEntries(COUNTERS.map(([k, , , max]) => [k, max]));
const AUTO_COUNTS = COUNTERS.filter(([, , p]) => p === 'auto').map(([k]) => k);

export const emptyMatch = ({ team, match = '', alliance = '', event = '', name = '' }) => ({
  team, match, alliance, event, name, taps: {}, a: {}, ratings: {}, note: '', path: null, log: [], phase: 'auto', switched: false, startedAt: 0, stage: 'count', at: 0,
});
// The tags of the page before 4.0 that are an answer here.
const TAG_ANSWERS = { brokeDown: 'brokeDown', penalties: 'lotsOfFouls' };
// A saved match, opened to change it. One scouted before 4.0 (or changed on
// the old page since) has some of its answers only in its tags.
export function fromSaved({ team, match = '', alliance = '', d = {}, ratings = {}, note = '', path = null, tags = [] }) {
  const taps = Object.fromEntries(COUNTER_KEYS.filter((k) => d[k] != null).map((k) => [k, d[k]]));
  const a = Object.fromEntries(Object.entries(d).filter(([k]) => !COUNTER_KEYS.includes(k)));
  for (const [tag, k] of Object.entries(TAG_ANSWERS)) if (tags.includes(tag)) a[k] = true;
  return { ...emptyMatch({ team, match, alliance }), taps, a, ratings: { ...ratings }, note, path, stage: 'after', exact: true };
}
// Is there anything in it worth keeping? (Opening a robot and going back isn't.)
export const matchStarted = (m) =>
  !!m && (Object.values(m.taps || {}).some((n) => n > 0) || Object.values(m.a || {}).some((v) => v != null) || Object.keys(m.ratings || {}).length > 0 || !!String(m.note || '').trim() || !!m.path);

/* ---------- changing it (each gives a new one) ---------- */
// Something in auto: then it didn't "do nothing".
const didSomething = (a) => {
  if (!a.autoDidNothing) return a;
  const { autoDidNothing, ...rest } = a;
  return rest;
};
export function tap(m, k) {
  const n = Number(m.taps[k]) || 0;
  if (n >= MAX[k]) return m;
  return { ...m, taps: { ...m.taps, [k]: n + 1 }, a: AUTO_COUNTS.includes(k) ? didSomething(m.a) : m.a, log: [...m.log, k] };
}
// The fixing afterward: straight to a number.
export const setCount = (m, k, n) => ({ ...m, taps: { ...m.taps, [k]: Math.max(0, Math.min(MAX[k], n)) }, a: AUTO_COUNTS.includes(k) && n > 0 ? didSomething(m.a) : m.a, log: [] });
// Left the wall and Parked, while counting: on, or not said.
export function toggleAuto(m, k) {
  const on = m.a[k] === true;
  const { [k]: _, ...rest } = m.a;
  return { ...m, a: on ? rest : didSomething({ ...rest, [k]: true }), log: [...m.log, `${on ? '-' : '+'}${k}`] };
}
export function undoLast(m) {
  const last = m.log[m.log.length - 1];
  if (!last) return m;
  const log = m.log.slice(0, -1);
  if (last[0] === '+' || last[0] === '-') {
    const k = last.slice(1);
    const { [k]: _, ...rest } = m.a;
    return { ...m, a: last[0] === '+' ? rest : { ...rest, [k]: true }, log };
  }
  const { [last]: n, ...taps } = m.taps;
  return { ...m, taps: n > 1 ? { ...taps, [last]: n - 1 } : taps, log };
}
// An answer: undefined takes it back to not answered.
export function answer(m, k, v) {
  const { [k]: _, ...rest } = m.a;
  if (v === undefined) return { ...m, a: rest };
  // "Did nothing in auto" and leaving or parking can't both be so.
  if (k === 'autoDidNothing') {
    const { autoLeave, autoPark, ...a } = rest;
    return { ...m, a: { ...a, autoDidNothing: v } };
  }
  return { ...m, a: (k === 'autoLeave' || k === 'autoPark') && v ? didSomething({ ...rest, [k]: v }) : { ...rest, [k]: v } };
}
export function rate(m, id, v) {
  const { [id]: _, ...rest } = m.ratings;
  return { ...m, ratings: v > 0 ? { ...rest, [id]: v } : rest };
}

/* ---------- reading it ---------- */
// The details as they're saved. Nothing unanswered is in here.
export const details = (m) => cleanMatch({ ...(m.exact ? m.taps : countsFrom(m.taps)), ...m.a });
export const points = (m) => estimate(details(m)).total;
export const didInAuto = (m) => AUTO_COUNTS.some((k) => m.taps[k] > 0) || m.a.autoLeave === true || m.a.autoPark === true;
// "14 Pollen, 2 Nectar, 3 Hive tips", as [number, what] to set in type. A
// part nobody counted isn't in it: 0 means they watched all of it and saw none.
export function counted(m) {
  const t = details(m);
  const sum = (...ks) => {
    const n = ks.reduce((a, k) => a + (Number(t[k]) || 0), 0);
    return n || ks.every((k) => t[k] != null) ? n : null;
  };
  const tips = sum('autoHiveTips', 'teleopHiveTips');
  return [
    [sum('autoPollenHive', 'teleopPollen'), 'Pollen'],
    [sum('teleopNectar'), 'Nectar'],
    [tips, tips === 1 ? 'Hive tip' : 'Hive tips'],
  ].filter(([n]) => n != null);
}
// How many of the questions under "Add more" have an answer.
export const moreAnswered = (m) =>
  ['scoringRating', 'defense'].filter((k) => m.a[k] != null).length + ['doesNectar', 'autoDidNothing', 'lotsOfFouls'].filter((k) => m.a[k] != null).length + Object.keys(m.ratings).length + (m.path ? 1 : 0) + (String(m.note || '').trim() ? 1 : 0);
// What goes to the store: { entry, detail } (an ordinary scoutEntries doc and
// its details), the same shape as always.
export function toSave(m) {
  const d = details(m);
  const entry = cleanEntry({ team: m.team, match: m.match, ratings: m.ratings, tags: tagsFromMatch(d), note: m.note });
  const side = m.alliance === 'red' || m.alliance === 'blue' ? m.alliance : '';
  return { entry, detail: { ...d, ...(side ? { alliance: side } : {}), ...(m.path ? { path: { ...m.path, alliance: m.path.alliance || side || 'red' } } : {}) } };
}
// Do these two say the same? (The server sorts what it keeps.)
const sorted = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
export const sameMatch = (a, b) => JSON.stringify(sorted(toSave(a))) === JSON.stringify(sorted(toSave(b)));
// The tags after changing a saved match: what the answers say now, and the
// ones there's no question for here stay as they were. "Scores in auto" says
// less than a count does, so it only goes once auto was counted (or they did
// nothing in it).
export function tagsAfter(before = [], d = {}) {
  const own = ['autoScores', ...Object.keys(TAG_ANSWERS)];
  const noAuto = d.autoPollenHive == null && d.autoHiveTips == null;
  return [...new Set([...before.filter((t) => !own.includes(t) || (t === 'autoScores' && noAuto)), ...tagsFromMatch(d)])];
}
export { NOTE_MAX };

/* ---------- the match clock ---------- */
// 30 seconds of auto, 8 to pick up the controllers, then 2:00 of TeleOp.
export const AUTO_S = 30;
export const TELE_AT = 38;
export const MATCH_S = 158;
export const secondsIn = (startedAt, now = Date.now()) => (startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0);
export function clockText(startedAt, now = Date.now()) {
  const s = secondsIn(startedAt, now);
  const left = s < AUTO_S ? AUTO_S - s : s < TELE_AT ? MATCH_S - TELE_AT : Math.max(0, MATCH_S - s);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}
