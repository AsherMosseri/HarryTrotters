// The coin reset (owner only): coinSeason({ action: 'reset' | 'undo' }).
// The pure part is shared/coinSeason.js; how balances count a season is in
// shared/coins.js (wallet, seasonBank).
//
// reset({ confirm: 'RESET', cancelLoans = true, clearExtras = false }):
//   1. everyone's balance now is saved as the hall of fame of the season that
//      ends (coinSeasons/{n}, readable by the team);
//   2. in one transaction: every bank doc's net is moved aside (pastNet) and
//      settings/coinSeason starts the new season at `now` with 100 each;
//   3. then, if ticked: every open loan is closed (no coins move: the old
//      debts were in numbers that meant nothing), and bought chat extras and
//      perks are taken down (candy owed is real candy: never touched).
// undo(): the season before comes back (settings/coinSeason), and every bank
//   doc's net that was moved aside is put back. Loans and extras closed by
//   the reset stay closed. The saved hall of fame is marked undone.
// Nothing here ever deletes a coin line, a task, a shift or a bank line.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { memberOk } from './shared/team.js';
import { OPEN as LOAN_OPEN, seasonClosePatch } from './shared/loans.js';
import { RESET_WORD, bankAtReset, bankAtUndo, nextSeason, previousSeason, resetOptions, seasonSnapshot } from './shared/coinSeason.js';
import { SEASON_START } from './shared/coins.js';

const OPEN = { maxInstances: 5, invoker: 'public' };

export function coinSeasonFunctions({ db, coinData, freshCoins, owner, personId, clearCache = () => {} }) {
  const seasonRef = db.doc('settings/coinSeason');
  const note = (title, body = '') => ({ note: { title, body } });

  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const data = await coinData();
    const me = data.rename(member.get('name'));
    if (!(member.get('admin') === true && me === data.rename(owner))) throw new HttpsError('permission-denied', 'Only the owner can do that.');
    return { me, data };
  }

  // Everyone with coins right now: the team's people plus anyone with a bank doc.
  async function snapshotRows(data) {
    const [people, banks] = await Promise.all([db.collection('people').get(), db.collection('bank').get()]);
    const names = new Set(people.docs.map((d) => data.rename(d.get('name') || '')).filter(Boolean));
    for (const d of banks.docs) if (d.get('name')) names.add(data.rename(d.get('name')));
    const byId = new Map(banks.docs.map((d) => [d.id, d.data()]));
    const rows = [];
    for (const name of names) {
      const own = byId.get(personId(name)) || {};
      const w = await freshCoins(name, own, data).catch((e) => {
        logger.warn('season snapshot', name, e.message);
        return null;
      });
      if (!w) continue;
      rows.push({ name, balance: w.balance, earned: w.earned, casino: w.bank?.net || 0, played: own.stats?.played || 0, best: own.stats?.best || 0 });
    }
    return rows;
  }

  async function reset(me, data, opts) {
    const now = Date.now();
    const cur = (await seasonRef.get()).data() || null;
    const { ending, doc } = nextSeason(cur, { now, by: me, start: SEASON_START });
    const rows = await snapshotRows(data);
    const snap = seasonSnapshot(rows, { n: ending, from: cur?.from || null, to: now, by: me });
    const banksQ = db.collection('bank');
    const out = await db.runTransaction(async (tx) => {
      // Reads first: the season (nobody else reset in between) and every bank doc.
      const again = (await tx.get(seasonRef)).data() || null;
      if ((again?.n || 0) !== (cur?.n || 0)) return note('Someone just changed the season.', 'Open it again and look first.');
      const banks = await tx.get(banksQ);
      for (const d of banks.docs) {
        const next = bankAtReset(d.data(), doc.n);
        if (next) tx.set(d.ref, next);
      }
      tx.set(db.doc(`coinSeasons/${ending}`), { ...snap, undone: false });
      tx.set(seasonRef, doc);
      return { ok: true, n: doc.n, ended: ending, banks: banks.size };
    });
    clearCache();
    if (!out.ok) return out;
    let loans = 0;
    let extras = 0;
    if (opts.cancelLoans) {
      const open = await db.collection('loans').where('status', 'in', LOAN_OPEN).get();
      for (const d of open.docs) {
        await db
          .runTransaction(async (tx) => {
            const s = await tx.get(d.ref);
            if (!s.exists || !LOAN_OPEN.includes(s.get('status'))) return;
            tx.update(d.ref, seasonClosePatch(s.data(), now));
            loans += 1;
          })
          .catch((e) => logger.warn('season loan', d.id, e.message));
      }
    }
    if (opts.clearExtras) {
      const list = await db.collection('purchases').get();
      for (const d of list.docs) {
        const p = d.data();
        const extra = p.kind === 'extra' && p.status === 'active';
        const perk = p.kind === 'perk' && !p.candy && ['pending', 'approved'].includes(p.status);
        if (!extra && !perk) continue;
        await d.ref
          .update(extra ? { status: 'removed', removedBy: 'season', removedAt: now } : { status: 'cleared', decidedBy: 'season', decidedAt: now })
          .then(() => {
            extras += 1;
          })
          .catch((e) => logger.warn('season extra', d.id, e.message));
      }
    }
    return { ...out, loans, extras };
  }

  async function undo(me) {
    const now = Date.now();
    const cur = (await seasonRef.get()).data() || null;
    if (!cur || !(cur.n >= 2)) return note('There’s no reset to undo.');
    const back = previousSeason(cur);
    const out = await db.runTransaction(async (tx) => {
      const again = (await tx.get(seasonRef)).data() || null;
      if ((again?.n || 0) !== cur.n || again?.from !== cur.from) return note('Someone just changed the season.', 'Open it again and look first.');
      const banks = await tx.get(db.collection('bank'));
      for (const d of banks.docs) {
        const next = bankAtUndo(d.data(), cur.n);
        if (next) tx.set(d.ref, next);
      }
      tx.set(db.doc(`coinSeasons/${cur.n - 1}`), { undone: true, undoneAt: now, undoneBy: me }, { merge: true });
      tx.set(seasonRef, { ...back, undoneAt: now, undoneBy: me, undid: cur.n });
      return { ok: true, n: back.n || 1 };
    });
    clearCache();
    return out;
  }

  const coinSeason = onCall(OPEN, async (req) => {
    const { me, data } = await caller(req);
    const d = req.data || {};
    if (d.action === 'reset') {
      const opts = resetOptions(d);
      if (!opts.confirmed) return note(`Type ${RESET_WORD} to start a new season.`);
      return reset(me, data, opts);
    }
    if (d.action === 'undo') return undo(me);
    throw new HttpsError('invalid-argument', 'Unknown action.');
  });

  return { coinSeason };
}
