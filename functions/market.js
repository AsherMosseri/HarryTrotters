// The market (F1) and pets (H3) on the server. Everything that costs coins
// happens here: the balance is read fresh (freshCoins) inside a transaction
// that also touches the buyer's bank doc, so two buys at once take turns and
// the second sees the first. The rules never let the app write purchases,
// pets, tournaments, refunds or market spends (firestore.rules).
//
// Callables:
//   buy({ item, text })            pet items, perks, chat extras, cat gear
//                                  ('gear:<id>', 4.0: once each, into petUnlocks)
//   buy({ action: 'extraSwitch', id, on })  turn your own chat extra off or
//                                  back on (no coins move)
//   buy({ action: 'candyGot', id })  say you got the candy you bought
//   buy({ item: 'perk:candy-…' })   candy: one fewer in stock, in the sale's
//                                  transaction ("Out of stock" when none left)
//   joinTournament({ id })         pay the entry, join, add it to the pot
//   marketManage({ action, … })    team management: approve/decline/redeem a
//                                  perk, hand over or cancel (refund) candy, take down a shout-out, start or
//                                  cancel a tournament (and delete it), delete
//                                  a finished one, void a result, clear or
//                                  void a run held for review
//   pet({ action, … })             adopt, rename, show in chat, rehome, style,
//                                  hatch a baby, give a pet to a teammate,
//                                  photos of real pets (petphotos.js), best
//                                  scores in the pet games (petgames.js),
//                                  paying respects to a pet that died and
//                                  asking to turn pet death off (petdeath.js)
// Scheduled: payTournaments (every 10 minutes) pays out the ones that ended.
// The checks themselves are in shared/market.js and shared/pets.js (demo
// mode runs the same ones).

import { randomBytes } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import * as market from './shared/market.js';
import { petsIn, withPet } from './shared/pets.js';
import { feedXp, withXp, xpPay } from './shared/petxp.js';
import { unitePets } from './petsUnite.js';
import { petFamily } from './petfamily.js';
import { petPhotos } from './petphotos.js';
import { petGames } from './petgames.js';
import { PHOTO_ACTIONS } from './shared/petphotos.js';
import { DEATH_ACTIONS } from './shared/petdeath.js';
import { isOwner, memberOk } from './shared/team.js';
import { coinsText } from './shared/coinText.js';
import { RULES_V4 } from './shared/coins.js';

const OPEN = { maxInstances: 5, invoker: 'public' };

// v4For(name), rulesFor(name): functions/v4.js (4.0 and the coin rules).
export function marketFunctions({ db, coinData, freshCoins, notify, bankRef, personId, owner, timeZone, loanLock = async () => null, petDeath = null, v4For = async () => true, rulesFor = async () => RULES_V4 }) {
  const note = (title, body = '') => ({ note: { title, body } });
  const first = (n) => (n || 'Someone').split(' ')[0];

  // The caller: a password member, under their current name.
  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const data = await coinData();
    const me = data.rename(member.get('name'));
    return { uid, me, admin: member.get('admin') === true, owner: isOwner(member.data(), data.rename), data, aliases: data.rename.aliases(me).slice(0, 30) };
  }
  // The balance after a sale, sent back with the answer so the app can check
  // its own number against it (null if it couldn't be worked out).
  async function balanceAfter(me, data) {
    try {
      return (await freshCoins(me, (await bankRef(me).get()).data() || {}, data)).balance;
    } catch (e) {
      logger.warn('balanceAfter', e.message);
      return null;
    }
  }
  // Coins switched off in Controls: nobody but Asher buys anything.
  // ownerHere: the caller is the owner (shared/team.js isOwner).
  async function coinsOff(ownerHere) {
    if (ownerHere) return false;
    const controls = (await db.doc('settings/controls').get()).data() || {};
    return (controls.off || []).includes('coins');
  }
  // An overdue loan (functions/loans.js) locks buying until it's paid.
  async function locked(me) {
    const lock = await loanLock(me);
    return lock ? note(lock.title, lock.body) : null;
  }
  // Team management's names (current spellings), for notifications.
  async function managers(rename) {
    const snap = await db.collection('members').where('admin', '==', true).get();
    return [...new Set(snap.docs.map((d) => rename(d.get('name') || '')).filter(Boolean))];
  }
  // A person's pet doc, under any name they've gone by (the id follows the
  // name they adopted it with).
  async function petRefOf(aliases, tx) {
    for (const n of aliases) {
      const ref = db.doc(`pets/${personId(n)}`);
      const snap = tx ? await tx.get(ref) : await ref.get();
      if (snap.exists) return { ref, snap };
    }
    return { ref: db.doc(`pets/${personId(aliases[0])}`), snap: null };
  }

  // A person's petUnlocks doc (event, winter and cat gear), under any name
  // they've gone by (petevents.js keeps it the same way).
  async function unlockOf(tx, aliases) {
    for (const n of aliases) {
      const ref = db.doc(`petUnlocks/${personId(n)}`);
      const snap = await tx.get(ref);
      if (snap.exists) return { ref, data: snap.data() };
    }
    return { ref: db.doc(`petUnlocks/${personId(aliases[0])}`), data: null };
  }

  // A person's pet XP doc for the day (petXp/{personId}, shared/petxp.js),
  // under any name they've gone by.
  async function xpLedger(tx, aliases) {
    for (const n of aliases) {
      const ref = db.doc(`petXp/${personId(n)}`);
      const snap = await tx.get(ref);
      if (snap.exists) return { ref, data: snap.data() };
    }
    return { ref: db.doc(`petXp/${personId(aliases[0])}`), data: null };
  }

  // Turning your own chat extra off or back on (3.2.7): buy({ action:
  // 'extraSwitch', id, on }). No coins move, so it works even with coins off
  // or a loan overdue. Only the buyer (under any name they've gone by), and
  // asking twice changes nothing.
  async function extraSwitch({ aliases }, d) {
    const id = String(d?.id || '');
    if (!/^[\w-]{1,40}$/.test(id)) return note('Which one?');
    const on = d?.on === true;
    const ref = db.doc(`purchases/${id}`);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const p = snap.exists ? snap.data() : null;
      const now = Date.now();
      // Other shout-outs on Today, for the limit when one comes back on.
      const others = p?.item === 'extra:banner' && on ? (await tx.get(db.collection('purchases').where('item', '==', p.item))).docs.filter((x) => x.id !== id).map((x) => x.data()) : [];
      const r = market.extraSwitchCheck(p, on, { aliases, now, purchases: others });
      if (r.error) return note(r.error, r.body);
      if (r.patch) tx.update(ref, { ...r.patch, ...(r.patch.pausedAt === null && { pausedAt: FieldValue.delete() }) });
      return { ok: true, on, changed: !r.same };
    });
  }

  // The buyer saying they got their candy (buy({ action: 'candyGot', id })).
  // No coins move. Only the buyer, and asking twice changes nothing.
  async function candyGot({ aliases }, d) {
    const id = String(d?.id || '');
    if (!/^[\w-]{1,40}$/.test(id)) return note('Which one?');
    const ref = db.doc(`purchases/${id}`);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const r = market.candyGotCheck(snap.exists ? snap.data() : null, { aliases, now: Date.now() });
      if (r.error) return note(r.error);
      if (r.patch) tx.update(ref, r.patch);
      return { ok: true, changed: !r.same };
    });
  }

  const buy = onCall(OPEN, async (req) => {
    const ctx = await caller(req);
    if (req.data?.action === 'extraSwitch') return extraSwitch(ctx, req.data);
    if (req.data?.action === 'candyGot') return candyGot(ctx, req.data);
    const { me, data, aliases } = ctx;
    if (await coinsOff(ctx.owner)) return note('🪙 Jackson coins are off right now.');
    const lock = await locked(me);
    if (lock) return lock;
    const item = String(req.data?.item || '').slice(0, 80);
    const [kind, id] = item.split(/:(.*)/s);
    if (!['pet', 'perk', 'extra', 'gear'].includes(kind) || !id || !/^[\w-]{1,40}$/.test(id)) return note('That isn’t for sale.');
    // Pets under two of your names: one doc first, so the pet fed is the one you see.
    if (kind === 'pet') await unitePets(db, personId, aliases);
    // 4.0 for me? (candy is for sale, and a full pet can be fed, only with it)
    const v4 = await v4For(me);
    const result = await db.runTransaction(async (tx) => {
      // Reads first (a transaction reads before it writes).
      const myBank = (await tx.get(bankRef(me))).data() || {};
      const pet = kind === 'pet' ? await petRefOf(aliases, tx) : null;
      // Which of your pets (the first, unless the app says which one).
      const pets = pet?.snap ? petsIn(pet.snap.data()) : [];
      const at = req.data?.born == null ? 0 : pets.findIndex((p) => p.adoptedAt === Number(req.data.born));
      // Its XP for today (3.12: a pet item pays the pet fed some XP, up to a daily cap).
      const ledger = kind === 'pet' ? await xpLedger(tx, aliases) : null;
      const perkRef = kind === 'perk' ? db.doc(`perks/${id}`) : null;
      const perkSnap = perkRef ? await tx.get(perkRef) : null;
      const bought = kind === 'pet' || kind === 'gear' ? null : await tx.get(db.collection('purchases').where('item', '==', item));
      // Cat gear: the buyer's petUnlocks doc, read here so two buys take turns.
      const unlocks = kind === 'gear' ? await unlockOf(tx, aliases) : null;
      // A key from the app makes the buy safe to send twice (a double tap, a
      // retry after a lost answer): the spend's id comes from it, so a second
      // try finds it and charges nothing. (An app from before sends none.)
      const key = /^[\w-]{8,40}$/.test(String(req.data?.key || '')) ? String(req.data.key) : '';
      const spendRef = key ? db.doc(`coins/buy-${personId(me)}-${key}`) : db.collection('coins').doc();
      if (key) {
        const before = await tx.get(spendRef);
        if (before.exists) return { ok: true, repeat: true, price: before.get('amount') || 0, purchase: null, pet: null };
      }
      const { balance } = await freshCoins(me, myBank, data);
      const now = Date.now();
      const r = market.buyCheck(item, {
        me,
        aliases,
        balance,
        now,
        pet: pets[at] || null,
        perk: perkSnap?.exists ? perkSnap.data() : null,
        purchases: bought ? bought.docs.map((d) => d.data()) : [],
        text: req.data?.text,
        extra: req.data?.extra === true,
        owner: first(owner),
        v4,
        unlocks: unlocks?.data || null,
      });
      if (r.error) return note(r.error, r.body);
      tx.set(spendRef, market.spendEntry(me, item, r.price, r.label, now));
      // Candy: one fewer left, in the same write as the sale.
      if (r.stockLeft != null) tx.update(perkRef, { stock: r.stockLeft });
      tx.set(bankRef(me), { ...myBank, name: me, touched: now });
      let purchaseId = null;
      if (r.purchase) {
        const ref = db.collection('purchases').doc();
        purchaseId = ref.id;
        tx.set(ref, r.purchase);
      }
      // Cat gear: it's theirs, in the same write as the spend.
      if (r.unlock) tx.set(unlocks.ref, r.unlock);
      // The whole doc again (it was read in this transaction), with the one pet
      // fed, and the XP that pays (the same write; XP never touches coins).
      let xp = null;
      if (r.pet) {
        const pay = xpPay(ledger.data, 'feed', feedXp(id), { now });
        const fed = withPet({ ...pet.snap.data(), person: me }, at, { ...r.pet, cared: (pets[at].cared || 0) + 1, caredAt: now });
        tx.set(pet.ref, withXp(fed, at, pay.xp));
        if (pay.ledger) tx.set(ledger.ref, { ...pay.ledger, person: me, at: now });
        xp = { xp: pay.xp, xpPet: pets[at].name || '', ...(pay.capped && { xpCapped: true }) };
      }
      return { ok: true, price: r.price, purchase: r.purchase ? { id: purchaseId, ...r.purchase } : null, pet: r.pet || null, ...(r.unlock && { gear: id }), ...xp };
    });
    // A perk: tell team management (after the sale, outside the transaction).
    if (result.ok && result.purchase?.kind === 'perk') {
      const p = result.purchase;
      // Candy came with 4.0: managers without it aren't told (it'd show them a shop they don't have).
      const all = (await managers(data.rename)).filter((n) => n !== me);
      const to = p.candy ? (await Promise.all(all.map(async (n) => ((await v4For(n)) ? n : null)))).filter(Boolean) : all;
      await notify(
        to.map((n) => ({
          to: n,
          type: 'market',
          icon: p.candy ? p.emoji || '🍬' : '🛍️',
          title: `${first(me)} bought “${p.name}”`,
          body: p.candy
            ? `${first(owner)} hands it over, then taps Handed over in the Market’s Candy shop.`
            : p.status === 'pending'
              ? 'Approve or decline it in the Market.'
              : 'Mark it done in the Market once it happens.',
          open: 'view:market',
          by: me,
        })),
      ).catch((e) => logger.warn('market notify', e.message));
    }
    if (result.ok) result.balance = await balanceAfter(me, data);
    return result;
  });

  const joinTournament = onCall(OPEN, async (req) => {
    const { me, data, aliases, owner: ownerHere } = await caller(req);
    if (await coinsOff(ownerHere)) return note('🪙 Jackson coins are off right now.');
    const lock = await locked(me);
    if (lock) return lock;
    const id = String(req.data?.id || '');
    if (!/^[\w-]{1,40}$/.test(id)) return note('Which tournament?');
    const ref = db.doc(`tournaments/${id}`);
    const res = await db.runTransaction(async (tx) => {
      const [snap, bank] = await Promise.all([tx.get(ref), tx.get(bankRef(me))]);
      const myBank = bank.data() || {};
      const t = snap.exists ? snap.data() : null;
      const { balance } = await freshCoins(me, myBank, data);
      const now = Date.now();
      const r = market.joinCheck(t, { me, aliases, balance, now });
      if (r.error) return note(r.error);
      tx.set(db.collection('coins').doc(), {
        type: 'spend',
        person: me,
        amount: t.entry,
        what: 'tournament',
        item: `tour:${id}`,
        label: `Tournament entry: ${t.title}`.slice(0, 80),
        at: now,
      });
      tx.set(bankRef(me), { ...myBank, name: me, touched: now });
      // A FieldPath, so a name with a dot in it stays one key.
      tx.update(ref, 'pot', r.pot, new FieldPath('players', me), r.player);
      return { ok: true, pot: r.pot };
    });
    return res.ok ? { ...res, balance: await balanceAfter(me, data) } : res;
  });

  // Pays one tournament that has ended (or is being cancelled; del: and
  // deleted, 3.2.7). Returns the payout, or null if it was already settled.
  async function settle(id, { cancel = false, by = '', del = false } = {}) {
    const ref = db.doc(`tournaments/${id}`);
    const data = await coinData();
    const rename = data.rename;
    const out = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const t = snap.data();
      const now = Date.now();
      if (!t || t.status !== 'open' || (!cancel && t.endsAt > now)) return null;
      // A held run that could still win: wait for team management (a while).
      if (!cancel && market.reviewHolds(t, now)) return null;
      const r0 = cancel
        ? { winners: [], pays: [], refunds: Object.keys(t.players || {}).map((n) => ({ name: rename(n), amount: t.entry })) }
        : market.payoutOf(t, rename);
      // Nobody ends up over their ceiling (their coin rules): each prize or
      // entry back pays up to it at most; the rest isn't paid to anyone.
      const names = [...new Set([...r0.pays, ...r0.refunds].map((p) => p.name))];
      const banks = await Promise.all(names.map((n) => tx.get(bankRef(n))));
      const have = Object.fromEntries(
        await Promise.all(names.map(async (n, i) => [n, (await freshCoins(n, banks[i].data() || {}, data)).balance])),
      );
      const rules = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await rulesFor(n)])));
      const r = { ...r0, pays: market.capPays(r0.pays, have, (n) => rules[n]), refunds: market.capPays(r0.refunds, have, (n) => rules[n]) };
      // A prize past 2^53 can be a few lines that add up to it exactly (payParts).
      for (const p of r.pays)
        for (const amount of market.payParts(p))
          tx.set(db.collection('coins').doc(), {
            type: 'prize',
            person: p.name,
            amount,
            what: 'tournament',
            label: market.prizeLabel(t),
            item: `tour:${id}`,
            at: now,
          });
      for (const p of r.refunds) tx.set(db.collection('coins').doc(), market.refundEntry(p.name, p.amount, t.title, `tour:${id}`, now));
      tx.update(ref, {
        status: 'done',
        winners: r.winners,
        paid: r.pays.map(({ parts: _p, ...x }) => x),
        paidAt: now,
        ...(cancel && { cancelled: true, cancelledBy: by }),
        ...(cancel && del && { deleted: true, deletedBy: by, deletedAt: now }),
      });
      return { t, ...r };
    });
    if (out && !cancel) {
      const names = Object.keys(out.t.players || {}).map(rename);
      const won = new Map(out.pays.map((p) => [p.name, p.amount]));
      await notify(
        names.map((n) => ({
          to: n,
          type: 'market',
          icon: '🏆',
          title: won.has(n) ? `You won ${coinsText(won.get(n))} coins in ${out.t.title}` : `${out.t.title} is over`,
          body: out.winners.length
            ? won.has(n)
              ? 'Best score. Nice.'
              : `Winner: ${out.winners.join(', ')}`
            : 'Nobody played, so everyone got their entry back.',
          open: 'view:market',
          quiet: !won.has(n),
        })),
      ).catch((e) => logger.warn('tournament notify', e.message));
    }
    return out;
  }

  // Deleting a cancelled or finished tournament (3.2.7): it's flagged
  // deleted and the lists leave it out. The doc stays (with who played and
  // what was paid) because runs, payouts and reviews point at its id; no coins
  // move and nobody's history changes (those lines carry their own label).
  // An open one has to be cancelled first. Asking twice is fine.
  async function deleteTournament(id, me) {
    const ref = db.doc(`tournaments/${id}`);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const t = snap.exists ? snap.data() : null;
      const r = market.deleteCheck(t);
      if (r.error) return note(r.error);
      if (!r.same) tx.update(ref, { deleted: true, deletedBy: me, deletedAt: Date.now() });
      return { ok: true, changed: !r.same };
    });
  }

  const payTournaments = onSchedule({ schedule: 'every 10 minutes', timeZone }, async () => {
    // Only a few are open at a time; filtering here needs no composite index.
    const open = await db.collection('tournaments').where('status', '==', 'open').get();
    const due = open.docs.filter((d) => (d.get('endsAt') || 0) <= Date.now());
    for (const d of due) await settle(d.id).catch((e) => logger.error('tournament payout', d.id, e));
  });

  const marketManage = onCall(OPEN, async (req) => {
    const { me, admin, data } = await caller(req);
    if (!admin) throw new HttpsError('permission-denied', 'Team management only.');
    const { action, id = '' } = req.data || {};
    if (action !== 'createTournament' && !/^[\w-]{1,40}$/.test(String(id))) return note('Which one?');

    if (action === 'decide') {
      const ref = db.doc(`purchases/${id}`);
      const pre = (await ref.get()).data();
      const buyerRules = pre?.person ? await rulesFor(data.rename(pre.person)) : RULES_V4;
      const r = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const p = snap.data();
        const d = market.decideCheck(p, req.data.status);
        if (d.error) return note(d.error);
        // Candy cancelled: one goes back in stock (if it has a count).
        const perkRef = d.restock ? db.doc(`perks/${String(p.item).slice(5)}`) : null;
        const perk = perkRef ? await tx.get(perkRef) : null;
        // A refund pays up to the buyer's ceiling at most (their bank doc read
        // here, so a bet of theirs at the same moment takes turns with this).
        const buyer = d.refund ? data.rename(p.person) : '';
        const buyerBank = buyer ? await tx.get(bankRef(buyer)) : null;
        const back = buyer
          ? market.capPays([{ name: buyer, amount: p.price }], { [buyer]: (await freshCoins(buyer, buyerBank.data() || {}, data)).balance }, () => buyerRules)[0]?.amount || 0
          : 0;
        const now = Date.now();
        tx.update(ref, { status: d.status, decidedBy: me, decidedAt: now, ...(d.status === 'handed' && { handedBy: me, handedAt: now }) });
        if (back > 0) tx.set(db.collection('coins').doc(), market.refundEntry(p.person, back, p.name, p.item, now));
        if (perk?.exists && perk.get('stock') != null) tx.update(perkRef, { stock: Math.min(1000, perk.get('stock') + 1) });
        return { ok: true, p, status: d.status, back };
      });
      if (r.ok && r.status === 'cancelled') {
        await notify([
          {
            to: data.rename(r.p.person),
            type: 'market',
            icon: '↩️',
            title: `Your “${r.p.name}” was cancelled`,
            body: r.back < r.p.price ? `${coinsText(r.back)} of your ${coinsText(r.p.price)} coins are back (you’re at the most anyone can hold).` : `Your ${coinsText(r.p.price)} coins are back.`,
            open: 'view:market',
            by: me,
          },
        ]).catch((e) => logger.warn('market notify', e.message));
      }
      if (r.ok && !['redeemed', 'handed', 'cancelled'].includes(r.status)) {
        const buyer = data.rename(r.p.person);
        await notify([
          {
            to: buyer,
            type: 'market',
            icon: r.status === 'approved' ? '✅' : '↩️',
            title: r.status === 'approved' ? `“${r.p.name}” is approved` : `“${r.p.name}” was declined`,
            body: r.status === 'approved' ? 'Team management will make it happen.' : `Your ${coinsText(r.p.price)} coins are back.`,
            open: 'view:market',
            by: me,
          },
        ]).catch((e) => logger.warn('market notify', e.message));
      }
      return r.ok ? { ok: true, status: r.status } : r;
    }

    if (action === 'removeBanner') {
      const ref = db.doc(`purchases/${id}`);
      const snap = await ref.get();
      if (!snap.exists || snap.get('item') !== 'extra:banner') return note('That shout-out is gone.');
      await ref.update({ status: 'removed', removedBy: me, removedAt: Date.now() });
      return { ok: true };
    }

    if (action === 'createTournament') {
      const { seed, ...t } = market.newTournament(req.data || {}, { by: me, now: Date.now(), seed: randomBytes(6).toString('hex'), rules: await rulesFor(me) });
      if (t.error) return note(t.error);
      // The seed goes where only the server reads it.
      const ref = db.collection('tournaments').doc();
      const batch = db.batch();
      batch.set(ref, t);
      batch.set(db.doc(`tournamentSecrets/${ref.id}`), { seed });
      await batch.commit();
      return { ok: true, id: ref.id };
    }

    // Void a player's result: it stops counting. Before the payout the pot
    // goes to the next best; after it, nothing is taken back (the
    // tournament just shows who was voided).
    if (action === 'voidResult') {
      const ref = db.doc(`tournaments/${id}`);
      return db.runTransaction(async (tx) => {
        const t = (await tx.get(ref)).data();
        const name = String(req.data?.name || '');
        if (!t || t.cancelled) return note('That tournament is gone.');
        if (!t.players?.[name]) return note('They’re not in that tournament.');
        if (t.players[name].voided) return note('Already voided.');
        const now = Date.now();
        const patch = [new FieldPath('players', name, 'voided'), { by: me, at: now, afterPayout: t.status === 'done' }];
        // Their runs waiting for review go too.
        for (const r of market.pendingReview(t)) if (r.name === name) patch.push(new FieldPath('review', r.id), FieldValue.delete());
        tx.update(ref, ...patch);
        return { ok: true };
      });
    }

    // A run held for review (too fast for a person): clear it (it counts, if
    // it's their best) or void it.
    if (action === 'review') {
      const ref = db.doc(`tournaments/${id}`);
      const run = String(req.data?.run || '');
      if (!/^[\w-]{1,40}$/.test(run)) return note('Which run?');
      const clear = req.data?.clear === true;
      return db.runTransaction(async (tx) => {
        const t = (await tx.get(ref)).data();
        const r = t?.review?.[run];
        if (!r) return note('That run was already checked.');
        const now = Date.now();
        const patch = [new FieldPath('review', run), FieldValue.delete()];
        const best = clear && t.status === 'open' ? market.clearedBest(t, r) : null;
        if (best) patch.push(new FieldPath('players', r.name, 'best'), best.best, new FieldPath('players', r.name, 'at'), best.at);
        tx.update(ref, ...patch);
        tx.set(db.doc(`funGames/${run}`), { review: clear ? 'cleared' : 'voided', reviewedBy: me, reviewedAt: now }, { merge: true });
        return { ok: true, counted: !!best };
      });
    }

    // Cancel: everyone who joined gets their entry back. With del (3.2.7) it
    // also comes off the list, in the same write; asked again after it was
    // already cancelled, the delete still happens (and nothing is refunded twice).
    if (action === 'cancelTournament') {
      const del = req.data?.delete === true;
      const out = await settle(id, { cancel: true, by: me, del });
      if (out) return { ok: true };
      if (del) return deleteTournament(id, me);
      return note('That tournament is already over.');
    }

    if (action === 'deleteTournament') return deleteTournament(id, me);
    throw new HttpsError('invalid-argument', 'Unknown action.');
  });

  // Pets: free to adopt, name, show, dress up and rehome; a pet can have one
  // baby, and can be given to a teammate (petfamily.js). Care is bought (buy).
  const runPet = petFamily({ db, notify, personId, v4For });
  // Photos of real pets (petphotos.js) ride on the same callable.
  const runPhotos = petPhotos({ db, notify, personId, managers, owner });
  // Best scores in the pet games, for the team boards (petgames.js).
  const runGames = petGames({ db, personId });
  const pet = onCall(OPEN, async (req) => {
    const ctx = await caller(req);
    await unitePets(db, personId, ctx.aliases);
    if (PHOTO_ACTIONS.includes(req.data?.action)) return runPhotos(ctx, req.data);
    if (req.data?.action === 'gameScore') return runGames(ctx, req.data);
    // Paying respects, asking Asher to turn pet death off and his answer (petdeath.js).
    if (petDeath && DEATH_ACTIONS.includes(req.data?.action)) return petDeath(ctx, req.data);
    return runPet(ctx, req.data || {});
  });

  return { buy, joinTournament, marketManage, pet, payTournaments, settleTournament: settle };
}
