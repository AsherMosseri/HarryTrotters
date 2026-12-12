// The daily jackpot's draw (4.0, shared/jackpot.js has the rules). Every day
// at 6 PM team time this draws each day that's due and not drawn yet (looking
// back a week, so a missed run is caught up the next day). Each day is one
// transaction: it reads the day's pot (jackpot/{day}) and jackpotDraws/{day};
// if that doc is there the day was drawn and nothing happens, otherwise it
// creates it, settles everyone's held tickets through the server's payOut
// (the winner gets the pot, cut at their ceiling like every casino win; one
// person alone gets their coins back), marks the pot drawn, closes the day's
// card and posts the result in #arcade. Nobody entered: nothing is posted.
// Tickets are bought in the play function (functions/index.js).

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { secureRandom } from './shared/rng.js';
import { cappedText } from './shared/coins.js';
import { ARCADE } from './shared/commandRules.js';
import * as J from './shared/jackpot.js';

// payOut(tx, money, banks, now, card, data): index.js's (reads every bank,
// cuts wins at the ceiling, writes them; returns { name: net paid } for the cut ones).
export function jackpotFunctions({ db, coinData, payOut, rulesFor, timeZone, rng = secureRandom }) {
  async function drawDay(day, now, data) {
    const potRef = db.doc(`jackpot/${day}`);
    const drawRef = db.doc(`jackpotDraws/${day}`);
    return db.runTransaction(async (tx) => {
      const [potSnap, drawSnap] = await Promise.all([tx.get(potRef), tx.get(drawRef)]);
      if (drawSnap.exists) return { day, already: true };
      // Under everyone's current name (someone renamed today is one entry).
      const pot = J.renamePot(potSnap.data(), data.rename);
      if (!J.isDue(pot, now)) return { day, notDue: true };
      const openRef = pot.open?.conv && pot.open?.id ? db.doc(`channels/${pot.open.conv}/messages/${pot.open.id}`) : null;
      const openCard = openRef ? (await tx.get(openRef)).exists : false;
      const result = J.drawResult(pot, rng);
      if (result.kind === 'none') {
        if (openCard) tx.update(openRef, { 'cmd.closed': true, 'cmd.winner': null });
        tx.set(potRef, { ...pot, drawn: true, result: { kind: 'none' } });
        return { day, kind: 'none' };
      }
      // Reads (the banks) happen in payOut before any write.
      const winRules = result.kind === 'win' ? await rulesFor(result.winner) : null;
      const capped = await payOut(tx, J.drawMoney(pot, result), {}, now, { game: J.GAME, id: J.holdId(day), conv: '' }, data);
      const cut = result.kind === 'win' && capped[result.winner] !== undefined;
      // What the winner was paid: the pot, or their tickets back and the win cut to fit.
      const won = result.kind === 'win' ? (cut ? J.paidBy(pot, result.winner) + capped[result.winner] : result.pot) : 0;
      const tail = cut ? cappedText(winRules) : '';
      const draw = {
        day,
        at: now,
        kind: result.kind,
        pot: pot.pot,
        people: J.peopleIn(pot),
        ...(result.kind === 'win' ? { winner: result.winner, tickets: result.tickets, of: result.of, won, ...(cut && { capped: true }) } : { refunded: result.name, refund: result.refund }),
      };
      tx.set(drawRef, draw);
      tx.set(potRef, { ...pot, drawn: true, result: draw });
      if (openCard)
        tx.update(openRef, { 'cmd.closed': true, 'cmd.pot': pot.pot, 'cmd.people': draw.people, 'cmd.winner': result.kind === 'win' ? result.winner : null, ...(cut && { 'cmd.won': won }) });
      const text = J.drawText(day, result, { now, won, cut: tail });
      const who = result.kind === 'win' ? result.winner : result.name;
      tx.set(db.collection(`channels/${ARCADE}/messages`).doc(), {
        text,
        by: 'Trotbot',
        byUid: 'trotbot',
        bot: true,
        at: now,
        cmd: { name: J.GAME, draw, line: text.replace(/^🎰 /, '') },
        mentions: [who],
        taskIds: [],
        replyTo: null,
        reactions: {},
        photo: null,
      });
      return { day, kind: result.kind, winner: draw.winner || null, won };
    });
  }

  // Every due day, oldest first.
  async function runDraws(now = Date.now()) {
    const snap = await db
      .collection('jackpot')
      .where('drawAt', '>=', now - J.DUE_WINDOW_MS)
      .where('drawAt', '<=', now + J.DRAW_EARLY_MS)
      .orderBy('drawAt')
      .get();
    const due = snap.docs.filter((d) => J.isDue(d.data(), now));
    if (!due.length) return [];
    const data = await coinData();
    const out = [];
    for (const d of due) out.push(await drawDay(d.id, now, data).catch((e) => (logger.error('jackpot draw', d.id, e), { day: d.id, error: e.message })));
    return out;
  }

  // 6 PM every day, team time.
  const drawJackpot = onSchedule({ schedule: '0 18 * * *', timeZone }, async () => {
    await runDraws();
  });
  return { drawJackpot, runDraws, drawDay };
}
