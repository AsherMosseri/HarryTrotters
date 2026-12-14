// Display names (3.12): anyone can pick a name to show (up to 30
// characters, emoji fine), and the app always shows their real name next to
// it: "Display (Real Name)". Real names stay the keys everywhere (people,
// @mentions, docs, coins); a display name is only how a name looks.
//
// Written only by the server (the displayName callable, functions/names.js),
// checked here so the demo runs the same checks:
//   displayNames/{personId}  { name, display, at, by, log: [times it was changed] }
//   (everyone on the team reads them; nobody writes them directly)
// A person can change their own a few times a day (DAILY_CHANGES); team
// management can clear anyone's at any time.

import { sameName } from './team.js';

export const DISPLAY_MAX = 30;
export const DAILY_CHANGES = 3;
const DAY = 86400000;

const note = (title, body = '') => ({ note: { title, body } });
// Control characters (newlines and tabs too), and the invisible marks that
// flip text direction or hide it: never allowed, so the real name beside it
// always reads the way it should.
// eslint-disable-next-line no-control-regex
const BAD = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;
const loose = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

// A typed display name, checked: { display } or { note }.
// others: everyone else's real names (a display name can't be a teammate's name).
export function cleanDisplay(input, { me = '', others = [] } = {}) {
  if (typeof input !== 'string') return note('Type a display name.');
  if (BAD.test(input)) return note('Use one line of plain text.', 'No line breaks or hidden characters.');
  const display = input.trim().replace(/ {2,}/g, ' ');
  if (!display) return note('Type a display name.', 'To go back to your real name, tap Use my real name.');
  if (Array.from(display).length > DISPLAY_MAX) return note(`Keep it to ${DISPLAY_MAX} characters.`);
  const taken = others.find((n) => n && !sameName(n, me) && (sameName(n, display) || loose(n) === loose(display)));
  if (taken) return note('That’s a teammate’s name.', 'Pick a name that isn’t someone else’s.');
  return { display };
}

// The times a person changed their own in the last day (newest last).
export const recentChanges = (doc, now = Date.now()) => (Array.isArray(doc?.log) ? doc.log.filter((t) => Number.isFinite(t) && t > now - DAY && t <= now + 60000) : []);
export const changesLeft = (doc, now = Date.now()) => Math.max(0, DAILY_CHANGES - recentChanges(doc, now).length);

// A change: { ok, doc, same } (doc: what to save) or { note }.
// action: 'set' (with display) or 'clear'. me: the caller's current name;
// target: whose it is (current name); admin: the caller is team management;
// doc: the target's displayNames doc (or null); others: every real name on the team.
export function displayChange(action, input = {}, { me, target = me, admin = false, doc = null, others = [], now = Date.now() }) {
  if (!['set', 'clear'].includes(action)) return note('Unknown action.');
  const self = sameName(target, me);
  if (!self && !(admin && action === 'clear')) return note('That isn’t yours to change.', 'Team management can clear anyone’s display name.');
  const had = typeof doc?.display === 'string' ? doc.display : '';
  if (action === 'clear') {
    if (!had) return { ok: true, same: true, doc: null };
    // Team management clearing someone else's doesn't use up their changes.
    const log = self ? [...recentChanges(doc, now), now] : recentChanges(doc, now);
    if (self && recentChanges(doc, now).length >= DAILY_CHANGES) return note(`You can change it ${DAILY_CHANGES} times a day.`, 'Try again tomorrow.');
    return { ok: true, same: false, doc: { name: target, display: '', at: now, by: me, log, ...(!self && { clearedBy: me }) } };
  }
  const c = cleanDisplay(input.display, { me: target, others });
  if (c.note) return c;
  if (c.display === had) return { ok: true, same: true, doc: null, display: had };
  if (recentChanges(doc, now).length >= DAILY_CHANGES) return note(`You can change it ${DAILY_CHANGES} times a day.`, 'Try again tomorrow.');
  return { ok: true, same: false, display: c.display, doc: { name: target, display: c.display, at: now, by: me, log: [...recentChanges(doc, now), now] } };
}

// Everyone's display names by current name: Map(name → display). Docs under
// an old name (a rename) count for the current one; the newest wins.
export function displayMap(docs = [], rename = (n) => n) {
  const out = new Map();
  const at = new Map();
  for (const d of docs) {
    const name = rename(d?.name || '');
    if (!name || typeof d.display !== 'string') continue;
    if (at.has(name) && at.get(name) > (d.at || 0)) continue;
    at.set(name, d.at || 0);
    if (d.display && loose(d.display) !== loose(name)) out.set(name, d.display);
    else out.delete(name);
  }
  return out;
}

// How each person likes names shown (4.0, Appearance → Names, kept on the
// device): which comes first, the display name or the real name, and whether
// the other one shows after it in brackets. The default is 3.12's
// "Display (Real Name)".
export const NAME_STYLE = { first: 'display', other: true };
export const cleanNameStyle = (s) => ({ first: s?.first === 'real' ? 'real' : 'display', other: s?.other !== false });

// A name in parts, by the viewer's style: { main, sub, mainIsDisplay }.
// sub is the other name ('' when it's hidden or there's no display name).
export function nameParts(real, display, style = NAME_STYLE) {
  const r = real || '';
  if (!display || loose(display) === loose(r)) return { main: r, sub: '', mainIsDisplay: false };
  const { first, other } = cleanNameStyle(style);
  const realFirst = first === 'real';
  return { main: realFirst ? r : display, sub: other ? (realFirst ? display : r) : '', mainIsDisplay: !realFirst };
}

// How a name is shown as plain text: "Display (Real Name)" by default, or
// just the real name when there's no display name (or it's the same).
export function shownName(real, display, style = NAME_STYLE) {
  const { main, sub } = nameParts(real, display, style);
  return sub ? `${main} (${sub})` : main;
}

// Whether what's typed after @ matches a person, by their real name or their display name.
export function nameMatches(q, real, display = '') {
  const s = String(q || '').toLowerCase();
  const words = (n) => n.toLowerCase().split(/\s+/);
  if (!s) return true;
  if (real && (real.toLowerCase().startsWith(s) || words(real).some((w) => w.startsWith(s)))) return true;
  return !!display && (display.toLowerCase().startsWith(s) || words(display).some((w) => w.startsWith(s)));
}
