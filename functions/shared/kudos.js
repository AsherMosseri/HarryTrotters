// Kudos (4.0): tap a teammate, tap Kudos and write one line about what they
// did. They get a notification, and it stays on their profile for the team to
// see. No coins, no XP, nothing to buy or win: a kudos is only words, so
// there's nothing to trade it for.
//
// This file is the logic with no Firebase or React in it, so the server
// (functions/kudos.js), demo mode (src/data/demoKudos.js), the app and the
// tests all use the same:
//
//   kudosLine(text)       one line: newlines and runs of spaces become one
//                         space, trimmed
//   sendCheck(...)        can this person give this teammate kudos now? The
//                         line to save, or { error, body }
//   kudosId(day, from, to) one kudos per sender per teammate per team day, so
//                         the id says which: a double tap is the same doc
//   removeCheck(...)      who can take one back: whoever gave it, and team
//                         management (moderation)
//   kudosNote(...)        the teammate's notification
//   kudosFor(list, name)  someone's kudos, newest first (their profile)
//
// Where they live: kudos/<day>_<from>_<to> { to, from, text, at }, written
// only by the server (firestore.rules: the team reads them, nobody writes).
// kudosDays/<day>_<from> { to: [ids] } counts who someone gave kudos to that
// day, removed ones too, so giving one, taking it back and giving it again
// can't send the same person a pile of notifications (server only, no rules).

import { cleanName, nameKey, onTeam, sameName } from './team.js';

export const KUDOS_MAX = 140;
// The counter under the line shows from here.
export const KUDOS_NEAR = 110;
// Most kudos one person can give in a team day (one per teammate).
export const KUDOS_DAY_MAX = 10;
export const KUDOS_PLACEHOLDER = 'What did they do? e.g. Fixed the intake jam before the meet';
export const KUDOS_OPEN = 'kudos';

const first = (name) => String(name || 'Someone').split(' ')[0];
// Not a character anyone can see (zero-width spaces, joiners on their own).
const INVISIBLE = /[\s\u200b-\u200d\u2060\ufeff]/g;

// One line, tidied: newlines, tabs and other control characters become a
// space, runs of spaces become one, and the ends are trimmed.
export function kudosLine(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const kudosId = (day, from, to) => `${day}_${nameKey(from)}_${nameKey(to)}`;
export const kudosDayId = (day, from) => `${day}_${nameKey(from)}`;
export const validKudosId = (id) => typeof id === 'string' && /^\d{4}-\d\d-\d\d_[a-z0-9-]{1,80}_[a-z0-9-]{1,80}$/.test(id);

// Can `me` give `to` kudos now?
//   four: the sender has 4.0 (shared/v4.js has4, the server's v4For)
//   team: { rename, roles, people, managers }: who's on the team now (team.js onTeam)
//   sent: the ids (nameKey) of everyone `me` gave kudos to today, taken back or not
// → { to, toKey, text } or { error, body }
export function sendCheck({ me, to, text, four, team = {}, sent = [] }) {
  if (!four) return { error: 'Coming soon.', body: '' };
  const rename = team.rename || ((n) => n);
  const who = rename(cleanName(to));
  if (!nameKey(who) || sameName(who, 'Trotbot')) return { error: 'Who are they for?', body: '' };
  if (sameName(who, me)) return { error: 'Kudos are for teammates.', body: 'You can’t give yourself kudos.' };
  if (!onTeam(who, { ...team, rename })) return { error: `${first(who)} isn’t on the team.`, body: '' };
  const line = kudosLine(text);
  if (!line.replace(INVISIBLE, '')) return { error: 'Write one line about what they did.', body: '' };
  if (line.length > KUDOS_MAX) return { error: 'That’s a bit long.', body: `Kudos are one line, up to ${KUDOS_MAX} characters.` };
  const toKey = nameKey(who);
  const today = [...new Set((Array.isArray(sent) ? sent : []).filter((x) => typeof x === 'string'))];
  if (today.includes(toKey)) return { error: `You already gave ${first(who)} kudos today.`, body: 'You can give them more tomorrow.' };
  if (today.length >= KUDOS_DAY_MAX) return { error: `That’s ${KUDOS_DAY_MAX} kudos today.`, body: 'You can give more tomorrow.' };
  return { to: who, toKey, text: line };
}

// The kudos doc (no coins, no XP: these four fields are all there is).
export const kudosDoc = ({ to, from, text, at }) => ({ to, from, text, at });

// The day's count after a new kudos to toKey.
export const sentAfter = (sent = [], toKey) => [...new Set([...(Array.isArray(sent) ? sent : []), toKey])];

// Can `me` take this kudos back? The person who gave it, or team management.
// kudos: the doc's data (null when it's gone). → null or { error, body }
export function removeCheck({ kudos, me, admin = false, four = true, rename = (n) => n }) {
  if (!four) return { error: 'Coming soon.', body: '' };
  if (!kudos) return null;
  if (admin) return null;
  if (sameName(rename(kudos.from || ''), me)) return null;
  return { error: 'Only the person who gave it can take it back.', body: '' };
}

// The teammate's notification: "Kudos from Asher", the line, and it opens
// their own profile at the Kudos section.
export function kudosNote({ id, from, to, text }) {
  return { to, type: 'kudos', title: `Kudos from ${first(from)}`, body: text, open: `${KUDOS_OPEN}:${id}`, by: from, kudos: id };
}

// Someone's kudos, newest first. list: [{ id, to, from, text, at }].
export function kudosFor(list, name, rename = (n) => n) {
  return (Array.isArray(list) ? list : [])
    .filter((k) => k && typeof k.text === 'string' && sameName(rename(k.to || ''), name))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
}

// Can the viewer take this one back (the small remove control)?
export const canRemove = (k, actor, rename = (n) => n) => !!actor && (actor.admin === true || sameName(rename(k?.from || ''), actor.name));

// The counter: shown near the limit. → { left, show, over }
export function kudosCount(text) {
  const n = String(text ?? '').length;
  return { left: KUDOS_MAX - n, show: n >= KUDOS_NEAR, over: n > KUDOS_MAX };
}
