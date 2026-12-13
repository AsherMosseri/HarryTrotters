// Pet games' best scores on the server (3.2): the `pet` callable's
// gameScore action (market.js) keeps each person's best Pet Hop score, best
// Pet Rally time per level and best Pet Jam score per song and difficulty
// (3.4) in petGames/{personId}, for the team boards; since 3.5 also a best
// for each difficulty and for Infinite (with the run's time, and its track).
// The games run on the phone, so this only keeps scores sane
// (shared/petgames.js: whole numbers in range, possible times, levels in
// order) and writes a new best. Nothing here pays coins.
// 3.12: a finished game sent with its run id (run) also pays the pet played
// with (born, its adoptedAt; the first pet when it's missing) some XP (shared/petxp.js), in the same transaction: a little for
// any game, more on harder difficulties and for a new best, up to the day's
// cap, and a run id seen before pays nothing. A best sent without a run id
// (the app catching up after playing offline) pays no XP.

import { cleanScore, scoreAfter } from './shared/petgames.js';
import { petsIn } from './shared/pets.js';
import { cleanRun, gameXp, playingPet, withXp, xpPay } from './shared/petxp.js';

export function petGames({ db, personId }) {
  // A person's doc in a collection, under any name they've gone by.
  async function docIn(tx, col, aliases) {
    for (const n of aliases) {
      const ref = db.doc(`${col}/${personId(n)}`);
      const snap = await tx.get(ref);
      if (snap.exists) return { ref, data: snap.data() };
    }
    return { ref: db.doc(`${col}/${personId(aliases[0])}`), data: null };
  }

  // ctx: the caller (me, aliases). Returns { ok, better, xp, xpPet, xpCapped? } or { note }.
  return async function run({ me, aliases }, input) {
    const score = cleanScore(input);
    if (score.note) return score;
    const runId = cleanRun(input?.run);
    const now = Date.now();
    return db.runTransaction(async (tx) => {
      // Reads first (a transaction reads before it writes).
      const mine = await docIn(tx, 'petGames', aliases);
      const pets = runId ? await docIn(tx, 'pets', aliases) : null;
      const ledger = runId ? await docIn(tx, 'petXp', aliases) : null;
      const r = scoreAfter(mine.data, score, { me, now });
      if (r.note) return r;
      if (r.better) tx.set(mine.ref, r.doc);
      const list = pets?.data ? petsIn(pets.data) : [];
      const at = playingPet(list, input?.born);
      const lead = list[at] || null;
      if (!lead) return { ok: true, better: r.better, xp: 0 };
      const pay = xpPay(ledger.data, 'games', gameXp(score, r.better), { now, run: runId });
      if (pay.ledger) tx.set(ledger.ref, { ...pay.ledger, person: me, at: now });
      if (pay.xp > 0) tx.set(pets.ref, withXp({ ...pets.data, person: me }, at, pay.xp));
      return { ok: true, better: r.better, xp: pay.xp, xpPet: lead.name || '', ...(pay.capped && { xpCapped: true }), ...(pay.dup && { dup: true }) };
    });
  };
}
