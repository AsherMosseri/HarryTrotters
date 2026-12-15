// 4.0 launches by itself at the time in shared/v4.js V4_LAUNCH: the same
// write as the owner's Launch 4.0 in Controls (settings/controls v4Live and
// v4LiveAt), without a new coin season. In a transaction, so two runs at
// once launch it once. If it's on already, or it was launched before and
// turned back off, this does nothing.

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { V4_LAUNCH, autoLaunchDue } from './shared/v4.js';

// clear: functions/v4.js clear (this instance sees the launch right away).
export function launchFunctions({ db, timeZone, clear = () => {} }) {
  async function runLaunch(now = Date.now()) {
    const ref = db.doc('settings/controls');
    const r = await db.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data() || {};
      if (!autoLaunchDue(d, now)) return { ok: true, skipped: true };
      tx.set(ref, { v4Live: true, v4LiveAt: now, by: 'Trotbot', updatedAt: now }, { merge: true });
      return { ok: true, launched: true };
    });
    if (r.launched) {
      clear();
      logger.info('4.0 launched by itself', now);
    }
    return r;
  }
  const launch4 = onSchedule({ schedule: V4_LAUNCH.cron, timeZone }, async () => {
    await runLaunch();
  });
  return { runLaunch, launch4 };
}
