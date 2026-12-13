// Daily and weekly goals on the server (shared/goals.js says which goals and
// what they need). earn.js calls task() when a task someone else gave you is
// marked done and shift() when a lab shift ends. Each updates the person's
// goals doc for the day and the week (goals/{key}_{day}, goals/{key}_w{mon};
// only the server writes them, the person and team management read them)
// and pays any goal just reached, in the same transaction: an 'award' line
// with a one-time key (functions/award.js prepareAward), under the daily cap
// and the ceiling. Asking twice, or the same task or shift again, pays nothing.
// Off in Controls ('goals', or coins), or 4.0 not on for them yet: nothing is counted or paid.

import { prepareAward } from './award.js';
import { isOwnerName, nameKey } from './shared/team.js';
import * as G from './shared/goals.js';

// v4For(name): goals came with 4.0 (functions/v4.js): nobody else's are counted or paid.
export function goalFunctions({ db, owner, clock = { now: () => Date.now() }, v4For = async () => true }) {
  async function off(name) {
    if (name === owner || isOwnerName(name)) return false;
    if (!(await v4For(name))) return true;
    const list = ((await db.doc('settings/controls').get()).data() || {}).off || [];
    return list.includes('goals') || list.includes('coins');
  }

  // One goals doc: apply the change, pay what it reached.
  // sofar: { base } of goal coins prepared earlier in this transaction (the
  // day's goals before the week's), so two reached together stay under the cap.
  async function update(tx, ref, base, change, goals, span, name, now, sofar = { base: 0 }) {
    const snap = await tx.get(ref);
    const doc = snap.exists ? snap.data() : {};
    const patch = change(doc);
    if (!patch) return { doc, write: () => {}, pays: [] };
    const next = { ...doc, ...patch };
    const reached = G.newlyReached(goals, next);
    const awards = [];
    for (const g of reached) {
      const a = await prepareAward(tx, db, { person: name, amount: g.coins, source: 'goal', label: `Goal: ${g.text}`, key: G.goalKey(nameKey(name), span, g.id), pending: sofar.base }, now);
      sofar.base += a.base || 0;
      awards.push({ g, a });
    }
    return {
      pays: awards.map(({ g, a }) => ({ id: g.id, paid: a.pay })),
      write: (t) => {
        for (const { a } of awards) a.write(t);
        t.set(ref, { ...base, ...next, paid: [...new Set([...(doc.paid || []), ...reached.map((g) => g.id)])], person: name, at: now });
      },
    };
  }

  async function record(name, span, change, now) {
    const key = nameKey(name);
    const dayRef = db.doc(`goals/${G.dayDocId(key, span.day)}`);
    const weekRef = db.doc(`goals/${G.weekDocId(key, span.mon)}`);
    return db.runTransaction(async (tx) => {
      const sofar = { base: 0 };
      const d = await update(tx, dayRef, { day: span.day }, change, G.dailyGoals(key, span.day), span.day, name, now, sofar);
      const w = await update(tx, weekRef, { mon: span.mon }, change, G.WEEKLY_GOALS, `w${span.mon}`, name, now, sofar);
      d.write(tx);
      w.write(tx);
      return [...d.pays, ...w.pays];
    });
  }

  return {
    async task(name, taskId) {
      if (await off(name)) return [];
      const now = clock.now();
      return record(name, G.todaySpan(now), (doc) => G.withTask(doc, taskId), now);
    },
    async shift(name, shift, shiftId) {
      if (await off(name)) return [];
      const now = clock.now();
      const span = G.shiftSpan(shift.start, now);
      if (!span || !(shift.end > shift.start)) return [];
      return record(name, span, (doc) => G.withShift(doc, shiftId, (shift.end - shift.start) / 60000), now);
    },
  };
}
