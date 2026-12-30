// The weekly casino tournament (the coin reset). Everyone's bank doc keeps
// this week's casino and arcade net (shared/casino.js bankAfter, `week`), so
// the board is just the bank docs (shared/coins.js weeklyBoard). Monday
// morning (New York) this posts last week's winner and top 3 in #arcade,
// once: weeklyCasino/{monday} is created in the same transaction as the post,
// so a second run (or a retry) finds it and does nothing. If team management
// set a coin prize (settings/team.coins.weekly.coins), the winner gets it as a
// 'prize' line with a fixed id (coins/weekly-{monday}), paid once, cut to fit
// under the ceiling. A week with no winnings posts nothing (but is marked done).

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { ceilingRoom, teamMidnight, teamWeek, weekBefore, weeklyFromDocs, weeklyPost } from './shared/coins.js';
import { ARCADE } from './shared/commandRules.js';
import { weekCounts } from './shared/v4.js';

// v4State(): functions/v4.js state ({ live, liveAt }). The weekly board came
// with 4.0: until it launches this does nothing at all (no post, and the week
// isn't marked done), and after, only a whole week that started after the
// launch is posted (shared/v4.js weekCounts), so launch day never posts an old
// week full of numbers from before the reset.
export function weeklyFunctions({ db, coinData, freshCoins, bankRef, timeZone, v4State = async () => ({ live: true, liveAt: 0 }) }) {
  async function runWeekly(now = Date.now()) {
    const mon = weekBefore(teamWeek(now));
    const v = await v4State();
    if (!weekCounts({ live: v.live, at: v.liveAt }, teamMidnight(mon))) return { ok: true, skipped: true, mon };
    const doneRef = db.doc(`weeklyCasino/${mon}`);
    if ((await doneRef.get()).exists) return { ok: true, already: true, mon };
    const data = await coinData();
    const docs = (await db.collection('bank').get()).docs.map((d) => d.data());
    const rows = weeklyFromDocs(docs, mon, data.rename);
    const winner = rows[0] && rows[0].net > 0 ? rows[0] : null;
    const { prize, coins } = data.cfg.weekly;
    // The winner's balance now, for the ceiling on a coin prize.
    const room = winner && coins > 0 ? ceilingRoom((await freshCoins(winner.name, (await bankRef(winner.name).get()).data() || {}, data)).balance) : 0;
    const paid = winner ? Math.min(coins, Math.floor(room)) : 0;
    const text = winner ? weeklyPost(rows, { prize, paid }) : '';
    return db.runTransaction(async (tx) => {
      if ((await tx.get(doneRef)).exists) return { ok: true, already: true, mon };
      const prizeRef = db.doc(`coins/weekly-${mon}`);
      const had = paid > 0 ? (await tx.get(prizeRef)).exists : true;
      let msgId = null;
      if (text) {
        const msg = db.collection(`channels/${ARCADE}/messages`).doc();
        msgId = msg.id;
        tx.set(msg, {
          text,
          by: 'Trotbot',
          byUid: 'trotbot',
          bot: true,
          at: now,
          mentions: rows.filter((r) => r.net > 0).slice(0, 3).map((r) => r.name),
          taskIds: [],
          replyTo: null,
          reactions: {},
          photo: null,
        });
      }
      if (!had)
        tx.set(prizeRef, { type: 'prize', person: winner.name, what: 'tournament', amount: paid, label: 'Weekly casino winner', week: mon, at: now });
      tx.set(doneRef, { mon, at: now, top: rows.slice(0, 3), winner: winner?.name || null, prize: prize || '', coins: had ? 0 : paid, msgId });
      return { ok: true, mon, winner: winner?.name || null, paid: had ? 0 : paid, posted: !!text };
    });
  }

  // Monday 8:10 AM, team time.
  const weeklyCasino = onSchedule({ schedule: '10 8 * * 1', timeZone }, async () => {
    try {
      await runWeekly();
    } catch (e) {
      logger.error('weekly casino', e);
    }
  });
  return { weeklyCasino, runWeekly };
}
