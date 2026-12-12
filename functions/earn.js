// Task and lab-time events, and hidden coins (3.2).
//
// Pay that grew with your balance (3.2's 'scale' top-ups) ended with the
// coin reset: onTaskEarn and onShiftEarn now only tell the daily and weekly
// goals (functions/goals.js) about a finished task or an ended shift, so a
// goal is paid when the server sees the real thing happen.
//
// Hidden coins: hiddenCoin({ action: 'spawn' }) maybe hands out a token (up
// to FIND.perDay a team day, at least FIND.gap apart, each good for FIND.ttl);
// hiddenCoin({ action: 'claim', token }) pays it once, through awardCoins
// ('find'), the amount rolled by the server when the token was made. The app
// only shows the coin; it can't make one up or claim one twice.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { randomBytes } from 'node:crypto';
import { teamDay } from './shared/coins.js';
import { memberOk, nameKey } from './shared/team.js';
import { secureRandom } from './shared/rng.js';
import { prepareAward } from './award.js';
import { FIND } from './shared/hiddenCoins.js';

export { FIND };

const OPEN = { maxInstances: 5, invoker: 'public' };
// The time everything here goes by (tests move it).
export const earnClock = { now: () => Date.now() };

export function earnFunctions({ db, coinData, freshCoins, bankRef, renamer, owner, clock = earnClock, goals = null }) {
  const note = (title, body = '') => ({ note: { title, body } });
  async function switchedOff(name, which = []) {
    if (name === owner) return false;
    const off = ((await db.doc('settings/controls').get()).data() || {}).off || [];
    return ['coins', ...which].some((x) => off.includes(x));
  }
  async function walletOf(name, data) {
    return freshCoins(name, (await bankRef(name).get()).data() || {}, data);
  }
  // For award.js: the balance now (an award is cut to fit under the ceiling).
  async function balanceFor(name) {
    const data = await coinData();
    const w = await walletOf(data.rename(name), data);
    return { balance: w.balance };
  }

  const onTaskEarn = onDocumentWritten('tasks/{taskId}', async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!after || after.status !== 'done' || after.deletedAt) return;
    const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v || 0);
    if (before?.status === 'done' && ms(before.completedAt) === ms(after.completedAt)) return;
    const rename = await renamer();
    const people = [...new Set((after.assignees || []).map(rename))].filter((n) => n && n !== rename(after.createdBy || ''));
    for (const name of people) {
      if (await switchedOff(name)) continue;
      await goals?.task(name, event.params.taskId, after).catch((e) => logger.warn('goals task', event.params.taskId, e.message));
    }
  });

  const onShiftEarn = onDocumentWritten('shifts/{id}', async (event) => {
    const after = event.data?.after?.data();
    if (!after || after.end == null || !after.person || !after.start) return;
    const rename = await renamer();
    const name = rename(after.person);
    if (await switchedOff(name)) return;
    await goals?.shift(name, after).catch((e) => logger.warn('goals shift', e.message));
  });

  // ---------- hidden coins ----------
  const dayRef = (name, day) => db.doc(`coinFinds/${nameKey(name)}-${day}`);
  const tokenRef = (token) => db.doc(`coinTokens/${token}`);
  async function spawn(me, now) {
    const day = teamDay(now);
    return db.runTransaction(async (tx) => {
      const d = (await tx.get(dayRef(me, day))).data() || {};
      const issued = d.issued || 0;
      if (issued >= FIND.perDay) return { ok: true, none: true, left: 0 };
      if (now - (d.lastAt || 0) < FIND.gap) return { ok: true, none: true, left: FIND.perDay - issued };
      // Not every time it could: a coin is a surprise. A miss still waits
      // the gap, so asking over and over doesn't help.
      if (secureRandom() >= FIND.chance) {
        tx.set(dayRef(me, day), { person: me, day, issued, lastAt: now, tries: (d.tries || 0) + 1 });
        return { ok: true, none: true, left: FIND.perDay - issued };
      }
      const token = randomBytes(16).toString('hex');
      const base = FIND.min + Math.floor(secureRandom() * (FIND.max - FIND.min + 1));
      tx.set(tokenRef(token), { person: me, day, at: now, exp: now + FIND.ttl, base, claimed: false });
      tx.set(dayRef(me, day), { person: me, day, issued: issued + 1, lastAt: now, tries: (d.tries || 0) + 1 });
      return { ok: true, token, exp: now + FIND.ttl, left: FIND.perDay - issued - 1 };
    });
  }
  async function claim(me, token, now) {
    if (typeof token !== 'string' || !/^[0-9a-f]{32}$/.test(token)) return note('That coin isn’t real.');
    const res = await db.runTransaction(async (tx) => {
      const t = await tx.get(tokenRef(token));
      if (!t.exists || t.get('person') !== me) return note('That coin isn’t yours.');
      if (t.get('claimed')) return note('Already picked up.');
      if (now > t.get('exp')) return note('Too late: it rolled away.');
      const a = await prepareAward(
        tx,
        db,
        { person: me, amount: t.get('base'), source: 'find', label: 'Found a hidden coin', key: `find-${token}` },
        now,
      );
      tx.update(t.ref, { claimed: true, claimedAt: now, paid: a.pay });
      a.write(tx);
      return { ok: true, paid: a.pay };
    });
    return res;
  }
  const hiddenCoin = onCall(OPEN, async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    const me = rename(member.get('name') || '');
    const now = clock.now();
    if (await switchedOff(me, ['hiddenCoins'])) return { ok: true, none: true, off: true };
    const { action, token } = req.data || {};
    if (action === 'spawn') return spawn(me, now);
    if (action === 'claim') return claim(me, token, now);
    return note('Unknown.');
  });

  return { onTaskEarn, onShiftEarn, hiddenCoin, boostTask, boostHours, balanceFor };
}
