// Team management's day changes (settings/team.teamDays: days the team meets
// on a day off, school days it doesn't; shared/school.js) for the server.
// Rules in shared/ read them from school.js, so anything on the server that
// counts days (streak milestones, the recap, bingo, due-day reminders, the
// check-in, Wrapped, lab log nudges) calls loadTeamDays(db) first. Read at
// most once a minute per instance: they change a few times a season.

import { setTeamDays } from './shared/school.js';

// In the emulator every call reads them, so a test that changes them sees it.
const FRESH_MS = process.env.FUNCTIONS_EMULATOR === 'true' ? 0 : 60 * 1000;
let loadedAt = 0;

export async function loadTeamDays(db, now = Date.now()) {
  if (now - loadedAt < FRESH_MS) return;
  try {
    const snap = await db.doc('settings/team').get();
    setTeamDays(snap.get('teamDays') || null);
    loadedAt = now;
  } catch {
    // Without them the school calendar alone decides (the changes only help).
  }
}
// Tests (and a settings change seen in the same instance): read again next time.
export const forgetTeamDays = () => {
  loadedAt = 0;
};
