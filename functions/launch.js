// 4.0 launches by itself at the time in shared/v4.js V4_LAUNCH: the same as
// the owner's Launch 4.0 in Controls with "Start a new coin season" ticked.
//   1. The new coin season (functions/coinSeason.js launchReset: everyone
//      starts at 100, open loans closed, extras kept). If it doesn't go
//      through, 4.0 doesn't launch yet: the next run, 5 minutes later, tries
//      again. A season that already started at or after the launch time is
//      this one's, so a retry never resets twice.
//   2. settings/controls v4Live and v4LiveAt, in a transaction, so two runs
//      at once launch it once.
// If 4.0 is on already, or it was launched before and turned back off, this
// does nothing at all (no reset either).

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { V4_LAUNCH, autoLaunchDue } from './shared/v4.js';

// clear: functions/v4.js clear (this instance sees the launch right away).
// resetSeason: the coin reset for the launch (null: launch without one).
export function launchFunctions({ db, timeZone, clear = () => {}, resetSeason = null }) {
  async function runLaunch(now = Date.now()) {
    const ref = db.doc('settings/controls');
    if (!autoLaunchDue((await ref.get()).data() || {}, now)) return { ok: true, skipped: true };
    let season = null;
    if (resetSeason) {
      const cur = (await db.doc('settings/coinSeason').get()).data() || null;
      if (!(Number(cur?.from) >= V4_LAUNCH.at)) {
        season = await resetSeason().catch((e) => ({ note: { title: e?.message || 'The reset failed.' } }));
        if (!season?.ok) {
          logger.warn('4.0 launch waits: the coin reset didn’t go through', season?.note || season);
          return { ok: false, waiting: true, season };
        }
      }
    }
    const r = await db.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data() || {};
      if (!autoLaunchDue(d, now)) return { ok: true, skipped: true };
      tx.set(ref, { v4Live: true, v4LiveAt: now, by: 'Trotbot', updatedAt: now }, { merge: true });
      return { ok: true, launched: true };
    });
    if (r.launched) {
      clear();
      logger.info('4.0 launched by itself', now, season ? `season ${season.n}` : 'no new season');
    }
    return { ...r, season };
  }
  const launch4 = onSchedule({ schedule: V4_LAUNCH.cron, timeZone }, async () => {
    await runLaunch();
  });
  return { runLaunch, launch4 };
}
