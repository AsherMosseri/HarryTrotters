// The launch film: who sees it, and when. The owner's press in Controls writes
// settings/controls.film = { at, by }; every open app hears it and plays the
// film once. No React and no store here, so the test (scripts/test-film.mjs)
// runs it in node; useFilm.jsx does the playing.
//
// Seen follows the person, not the device (src/seen.js, `film`: the press they
// last saw), and this device keeps its own note too, so it can't play twice
// offline. It's marked when the film starts, not when it ends.

// Someone who opens the app later than this after the press doesn't see it.
export const SHOW_FOR = 14 * 24 * 60 * 60 * 1000;
// This soon after the press, each open device counts for itself: a phone and
// an iPad open side by side both play it, though the first one to start has
// already told the account.
export const FIRST_MINUTE = 60 * 1000;

// What's in the controls: { at, by }, or null (never pressed, stopped, junk).
export function filmOf(doc) {
  const f = doc?.film;
  return f && typeof f === 'object' && Number.isInteger(f.at) && f.at > 0 ? { at: f.at, by: String(f.by || '') } : null;
}
// The press is off until 4.0 is.
export const FILM_NEEDS_4 = 'Launch 4.0 for everyone first.';
// "Stop showing it".
export const stopped = (by) => ({ at: 0, by });
// The time of a new press: always newer than the last one, so whoever saw
// that one sees this one. A whole number: the rules want one.
export const nextAt = (film, now) => Math.max(Math.round(now), (film?.at || 0) + 1);

// Does this person still have it coming on this device? known: what the
// account has seen is in. here, account: the press last seen on this device
// and on the account.
export function filmDue({ film, four, preview = false, known, here = 0, account = 0, now }) {
  if (!film || !four || preview || !known || here >= film.at) return false;
  const since = now - film.at;
  return since <= SHOW_FOR && (!(account >= film.at) || since < FIRST_MINUTE);
}

// What it waits for ('' when it can start). Pop-ups that are the app opening
// (a password reset, 4.0's first open, the tour) come first. Everything else
// is covered, and is there again when the film closes.
const FIRST = ['reset', 'welcome', 'hello', 'look', 'notify', 'locate', 'whatsnew'];
export function filmWaits({ gate, flow, tour, update, splash, hidden, busy }) {
  if (update) return 'update';
  if (splash) return 'splash';
  if (FIRST.includes(gate)) return 'gate';
  if (flow) return 'flow';
  if (tour) return 'tour';
  if (hidden) return 'hidden';
  return busy ? 'busy' : '';
}
