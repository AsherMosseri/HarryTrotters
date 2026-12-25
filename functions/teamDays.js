// Team management's day changes (settings/team.teamDays: days the team meets
// on a day off, school days it doesn't; shared/school.js) for the server.
// Rules in shared/ read them from school.js, so anything on the server that
// counts days (streak milestones, the recap, bingo, due-day reminders, the
// check-in, Wrapped, lab log nudges) calls loadTeamDays(db) first. Read at
// most once a minute per instance: they change a few times a season.
//
// If the read fails, the last copy this instance read stays in use. Before
// any good read there is none, and loadTeamDays answers false: paying then
// (streak milestones, bingo) could use another calendar than the one that
// paid before, so another one-time key, so those skip and pay on a later try.
// Displays don't need to care: the school calendar alone is close enough.

import { logger } from 'firebase-functions';
import { setTeamDays } from './shared/school.js';

// In the emulator every call reads them, so a test that changes them sees it.
const FRESH_MS = process.env.FUNCTIONS_EMULATOR === 'true' ? 0 : 60 * 1000;
let loadedAt = 0;
let good = false;

// true: school.js has team days read from the database (now or earlier).
export async function loadTeamDays(db, now = Date.now()) {
  if (good && now - loadedAt < FRESH_MS) return true;
  try {
    const snap = await db.doc('settings/team').get();
    setTeamDays(snap.get('teamDays') || null);
    loadedAt = now;
    good = true;
  } catch (e) {
    logger.warn('team days: settings/team unreadable', good ? 'keeping the last copy' : 'no copy yet', e?.message || e);
  }
  return good;
}
// Tests (and a settings change seen in the same instance): read again next
// time. all: also forget the last good copy (as a fresh instance).
export const forgetTeamDays = (all = false) => {
  loadedAt = 0;
  if (all) good = false;
};
