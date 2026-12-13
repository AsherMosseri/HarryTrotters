// Paying coins from the server: 'award' entries in the coins ledger. Only
// server code writes them (the rules never let the app create one), each
// source has a daily cap per person (AWARD_CAPS, team days), and a `key`
// makes an award one-time (the same question, the same bingo row, the same
// streak milestone), so nothing can be farmed by repeating it.
import { teamDay, AWARD_CAPS, ceilingRoom, scaledPay } from './shared/coins.js';

// The person's coin rules and balance. Set once by functions/index.js.
// balanceFor(person, now) → { rules, low, balance }: with the 4.0 rules an
// award is cut to what still fits under the ceiling (1,000,000); with the
// rules from before 4.0 (rules.scale) it grows with the balance (EARN_SCALE:
// low is the balance earnings go by, its lowest in the last day).
let balanceFor = null;
export const setEarnBalance = (fn) => {
  balanceFor = fn;
};

// Every name the person has gone by (their name now first), so the daily
// cap counts what was paid under an old name too. Set once by functions/index.js.
let aliasesOf = null;
export const setAwardAliases = (fn) => {
  aliasesOf = fn;
};

// Returns how many coins were actually paid (0 if capped, repeated or invalid).
export async function awardCoins(db, args, now = Date.now()) {
  if (!payable(args)) return 0;
  return db.runTransaction(async (tx) => {
    const a = await prepareAward(tx, db, args, now);
    a.write(tx);
    return a.pay;
  });
}

const payable = ({ person, amount, source }) => !!person && Math.floor(Number(amount) || 0) > 0 && !!AWARD_CAPS[source];

// The same award inside a transaction the caller runs (like /daily, which
// also updates the bank doc): reads first, as transactions need, and gives
// back how much it pays and write(tx), to call once the caller's own reads
// are done.
// pending: base coins of this source already prepared in the same
// transaction (its own query can't see them yet: goals reached together).
export async function prepareAward(tx, db, { person, amount, source, label = '', key = '', pending = 0 }, now = Date.now()) {
  const none = { pay: 0, write: () => {} };
  if (!payable({ person, amount, source })) return none;
  const want = Math.floor(Number(amount));
  const cap = AWARD_CAPS[source];
  const day = teamDay(now);
  const keyRef = key ? db.doc(`awardKeys/${String(key).replace(/\//g, '_').slice(0, 300)}`) : null;
  if (keyRef && (await tx.get(keyRef)).exists) return none;
  const names = aliasesOf ? [...new Set([person, ...((await aliasesOf(person).catch(() => null)) || [])])].slice(0, 30) : [person];
  const today = await tx.get(
    db.collection('coins').where('type', '==', 'award').where('person', 'in', names).where('source', '==', source).where('day', '==', day),
  );
  // The daily cap counts normal coins (base), so a big balance pays more for
  // the same earnings (before 4.0), not more earnings.
  const sofar = today.docs.reduce((t, d) => t + (d.data().base ?? d.data().amount ?? 0), 0) + (Number(pending) || 0);
  let base = Math.min(want, Math.max(0, cap - sofar));
  if (!base) return none;
  let pay = base;
  if (balanceFor) {
    const b = await balanceFor(person, now).catch(() => null);
    if (b?.rules?.scale) pay = scaledPay(source, base, b.low, b.rules);
    else if (b) pay = base = Math.min(base, Math.floor(ceilingRoom(b.balance, b.rules)));
  }
  if (!(pay > 0)) return none;
  return {
    pay,
    base,
    write: (t) => {
      t.set(db.collection('coins').doc(), {
        type: 'award',
        person,
        amount: pay,
        ...(pay !== base && { base }),
        source,
        label: String(label).slice(0, 80),
        day,
        at: now,
      });
      if (keyRef) t.set(keyRef, { person, source, day, at: now });
    },
  };
}
