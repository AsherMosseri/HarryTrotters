// The coin reset (owner only): coinSeason({ action: 'reset' | 'undo' | 'launch' }).
// The pure part is shared/coinSeason.js; how balances count a season is in
// shared/coins.js (wallet, seasonBank).
//
// reset({ confirm: 'RESET', cancelLoans = true, clearExtras = false }):
//   1. everyone's balance now is saved as the hall of fame of the season that
//      ends (coinSeasons/{n}, readable by the team);
//   2. in one transaction: every bank doc's net is moved aside (pastNet) and
//      settings/coinSeason starts the new season at `now` with 100 each.
//      Nothing bought or bet with old-season coins pays in the new one: every
//      game going on (gameSecrets) ends with no payout (held bets go back to
//      the old season), the Friday lottery and the daily jackpot start over
//      empty, and open market tournaments close with no prizes or refunds.
//      If ticked, every open loan is closed (no coins move: the old debts
//      were in numbers that meant nothing);
//   3. then, if ticked, bought chat extras and perks are taken down (candy
//      owed is real candy: never touched).
// undo(): the season before comes back (settings/coinSeason), and every bank
//   doc's net that was moved aside is put back. Loans and extras closed by
//   the reset stay closed. The saved hall of fame is marked undone.
// launch({ confirm: 'RESET', reset }): Launch 4.0 in Controls. Turns 4.0 on for
//   everyone, with a reset (loans closed, extras kept) if asked, in the same
//   transaction: both happen or neither, so after an error it can just be
//   pressed again. Refused once 4.0 is on, so a second press (or one from
//   another device) never starts a second season.
// Nothing here ever deletes a coin line, a task, a shift or a bank line.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { isOwner, memberOk } from './shared/team.js';
import { OPEN as LOAN_OPEN, seasonClosePatch } from './shared/loans.js';
import { RESET_WORD, alreadyOn, bankAtReset, bankAtUndo, endAtReset, lotteryAtReset, nextSeason, previousSeason, resetOptions, seasonSnapshot } from './shared/coinSeason.js';
import { emptyPot } from './shared/jackpot.js';
import { SEASON_START } from './shared/coins.js';

// Twice the usual memory: a reset holds every ledger line and open card at once.
const OPEN = { maxInstances: 5, invoker: 'public', memory: '512MiB' };

export function coinSeasonFunctions({ db, coinData, freshCoins, owner, personId, clearCache = () => {} }) {
  const seasonRef = db.doc('settings/coinSeason');
  const controlsRef = db.doc('settings/controls');
  const note = (title, body = '') => ({ note: { title, body } });

  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const data = await coinData();
    const me = data.rename(member.get('name'));
    if (!isOwner(member.data(), data.rename)) throw new HttpsError('permission-denied', 'Only the owner can do that.');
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

  // In the launch's transaction: already on? Then nothing more happens. This
  // can be the first answer the owner sees (the one that launched got lost), so
  // it says which season is on, never that none was started.
  async function launched(tx) {
    if ((await tx.get(controlsRef)).get('v4Live') !== true) return null;
    return { already: true, ...alreadyOn((await tx.get(seasonRef)).get('n')) };
  }
  // The other switches stay as they are.
  const turnOn = (tx, me) => {
    const at = Date.now();
    tx.set(controlsRef, { v4Live: true, v4LiveAt: at, by: me, updatedAt: at }, { merge: true });
  };

  // opts.launch: 4.0 goes on in the same transaction.
  async function reset(me, data, opts) {
    const now = Date.now();
    const cur = (await seasonRef.get()).data() || null;
    const { ending, doc } = nextSeason(cur, { now, by: me, start: SEASON_START });
    const rows = await snapshotRows(data);
    const snap = seasonSnapshot(rows, { n: ending, from: cur?.from || null, to: now, by: me });
    const banksQ = db.collection('bank');
    const out = await db.runTransaction(async (tx) => {
      const on = opts.launch ? await launched(tx) : null;
      if (on) return on;
      // Reads first: the season (nobody else reset in between), every bank
      // doc, and everything still going on that holds old-season coins.
      const again = (await tx.get(seasonRef)).data() || null;
      if ((again?.n || 0) !== (cur?.n || 0)) return note('Someone just changed the season.', 'Open it again and look first.');
      const [banks, secrets, lottery, pots, tours, open] = await Promise.all([
        tx.get(banksQ),
        tx.get(db.collection('gameSecrets')),
        tx.get(db.doc('lottery/current')),
        tx.get(db.collection('jackpot').where('drawAt', '>=', now - 2 * 86400000)),
        tx.get(db.collection('tournaments').where('status', '==', 'open')),
        opts.cancelLoans ? tx.get(db.collection('loans').where('status', 'in', LOAN_OPEN)) : { docs: [], size: 0 },
      ]);
      const cardRef = (d) => (d.get('where')?.conv ? db.doc(`channels/${d.get('where').conv}/messages/${d.id}`) : null);
      const gameCards = secrets.docs.map(cardRef);
      const livePots = pots.docs.filter((d) => !d.get('drawn'));
      const potCards = livePots.map((d) => (d.get('open')?.conv && d.get('open')?.id ? db.doc(`channels/${d.get('open').conv}/messages/${d.get('open').id}`) : null));
      const toRead = [...gameCards, ...potCards].filter(Boolean);
      const read = toRead.length ? await tx.getAll(...toRead) : [];
      const card = new Map(read.map((c) => [c.ref.path, c]));
      // One transaction holds at most 500 writes.
      if (banks.size + 2 * secrets.size + 2 * livePots.length + tours.size + open.size + 5 > 480)
        return note('Too much is going on to reset right now.', 'Try again when fewer games are being played.');
      for (const d of banks.docs) {
        const next = bankAtReset(d.data(), doc.n);
        if (next) tx.set(d.ref, next);
      }
      // Games going on: over, no payout (their held bets went back to the old season above).
      let games = 0;
      secrets.docs.forEach((d, i) => {
        const c = gameCards[i] && card.get(gameCards[i].path);
        const patch = c?.exists ? endAtReset(c.get('cmd'), doc.n) : null;
        if (patch) {
          tx.update(c.ref, patch);
          games += 1;
        }
        tx.delete(d.ref);
      });
      if (lottery.exists) tx.set(lottery.ref, lotteryAtReset(lottery.data(), doc.n));
      // The daily jackpot not drawn yet: an empty pot, the old card closed.
      livePots.forEach((d, i) => {
        tx.set(d.ref, { ...emptyPot(d.id), drawAt: d.get('drawAt'), resetSeason: doc.n });
        const c = potCards[i] && card.get(potCards[i].path);
        if (c?.exists) tx.update(c.ref, { 'cmd.closed': true, 'cmd.winner': null, 'cmd.season': doc.n });
      });
      // Market tournaments: closed, no prizes and no entries back.
      for (const t of tours.docs) tx.update(t.ref, { status: 'done', cancelled: true, cancelledBy: 'season', winners: [], paid: [], paidAt: now, season: doc.n });
      for (const l of open.docs) tx.update(l.ref, seasonClosePatch(l.data(), now));
      tx.set(db.doc(`coinSeasons/${ending}`), { ...snap, undone: false });
      tx.set(seasonRef, doc);
      if (opts.launch) turnOn(tx, me);
      return { ok: true, n: doc.n, ended: ending, banks: banks.size, games, tournaments: tours.size, loans: open.size };
    });
    clearCache();
    if (!out.ok) return out;
    let extras = 0;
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
    return { ...out, extras };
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
    if (d.action === 'launch') {
      if (!resetOptions(d).confirmed) return note(`Type ${RESET_WORD} to start a new season.`);
      if (d.reset === true) return reset(me, data, { cancelLoans: true, clearExtras: false, launch: true });
      return db.runTransaction(async (tx) => {
        const on = await launched(tx);
        if (on) return on;
        turnOn(tx, me);
        return { ok: true };
      });
    }
    throw new HttpsError('invalid-argument', 'Unknown action.');
  });

  return { coinSeason };
}
