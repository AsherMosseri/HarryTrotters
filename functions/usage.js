// The owner's Usage page (owner only): usage({ refresh }). Reads what the app
// already keeps for the last 10 weeks (message authors and times, lab
// touches, shifts, lab logs, Market spending, scouting entries, Learn answers,
// Pet City visits; never what anyone wrote), sums it up with
// shared/usage.js, and keeps the summary for 10 minutes in serverCache/usage, a doc the rules let nobody read or write, so
// opening the page again doesn't read everything again. Anyone else gets
// permission-denied.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { isOwner, memberOk } from './shared/team.js';
import { teamMidnight } from './shared/coins.js';
import { logger } from 'firebase-functions';
import { BARELY, CALLED_OFF, POOLED, USAGE_GAMES, USAGE_TTL, buildUsage, gameUsage, learnEvents, marketEvents, playOf, playTotals, usageFrom, usageTeam } from './shared/usage.js';
import { taskUsageEvents } from './shared/tasks.js';
import { peopleIn } from './shared/jackpot.js';
import { ARCADE } from './shared/commandRules.js';
import { managersFrom } from './shared/roster.js';

export function usageFunctions({ db, coinData, owner }) {
  const cacheRef = db.doc('serverCache/usage');

  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const data = await coinData();
    const me = data.rename(member.get('name'));
    if (!isOwner(member.data(), data.rename)) throw new HttpsError('permission-denied', 'Only the owner can see this.');
    return { me, data };
  }

  // Every event since `fromDay` (shared/usage.js says what each one is).
  // Also each game played in #arcade (its card's command name, or a lottery
  // or jackpot draw's head count; never any text), for Barely used.
  async function collect(fromDay, now = Date.now(), rename = (n) => n) {
    const fromMs = teamMidnight(fromDay);
    const events = [];
    const plays = [];
    const add = (name, feature, at, day) => name && events.push(day ? { name, feature, day } : { name, feature, at });
    // Messages: each channel (private ones included) and DM, by time only.
    const [channels, privates, dms] = await Promise.all([db.collection('channels').get(), db.collection('privateChannels').get(), db.collection('dms').get()]);
    const convs = [
      ...[...channels.docs, ...privates.docs].map((d) => ['channels', d.id]),
      ...dms.docs.map((d) => ['dms', d.id]),
    ];
    for (let i = 0; i < convs.length; i += 10) {
      const snaps = await Promise.all(
        convs.slice(i, i + 10).map(([col, id]) => {
          const q = db.collection(`${col}/${id}/messages`).where('at', '>=', fromMs);
          return (col === 'channels' && id === ARCADE ? q.select('by', 'at', 'bot', 'cmd.name', 'cmd.draw.people', 'cmd.game.how') : q.select('by', 'at')).get();
        }),
      );
      snaps.forEach((s, j) => {
        const arcade = convs[i + j][0] === 'channels' && convs[i + j][1] === ARCADE;
        for (const d of s.docs) {
          add(d.get('by'), arcade ? 'arcade' : 'chat', Number(d.get('at')));
          const p = arcade ? playOf(d.data()) : null;
          if (p) plays.push(p);
        }
      });
    }
    const [touches, shifts, logs, ledger, scouting, daily, quiz, city] = await Promise.all([
      db.collection('labTouches').where('day', '>=', fromDay).select('person', 'day').get(),
      db.collection('shifts').where('start', '>=', fromMs).select('person', 'start').get(),
      db.collection('labLogs').where('day', '>=', fromDay).select('person', 'day').get(),
      db.collection('coins').where('at', '>=', fromMs).select('type', 'what', 'source', 'person', 'at').get(),
      db.collection('scoutEntries').where('createdAt', '>=', new Date(fromMs)).select('createdBy', 'createdAt').get(),
      db.collection('dailyAnswers').where('day', '>=', fromDay).select('name', 'day').get(),
      db.collection('quizState').select('name', 'days', 'lastAnswerAt', 'auto.at').get(),
      db.collection('cityVisits').where('day', '>=', fromDay).select('person', 'day').get(),
    ]);
    const rows = (q) => q.docs.map((d) => d.data());
    for (const d of touches.docs) add(d.get('person'), 'tasks', 0, d.get('day'));
    for (const d of shifts.docs) add(d.get('person'), 'shifts', Number(d.get('start')));
    for (const d of logs.docs) add(d.get('person'), 'lablogs', 0, d.get('day'));
    for (const d of scouting.docs) add(d.get('createdBy'), 'scouting', d.get('createdAt')?.toMillis?.() ?? 0);
    for (const d of city.docs) add(d.get('person'), 'city', 0, d.get('day'));
    // Market buys come from the coin ledger: a pet's food or gear has no
    // purchases doc, so counting those left most buys out.
    events.push(...marketEvents(rows(ledger)), ...learnEvents({ daily: rows(daily), ledger: rows(ledger), states: rows(quiz), rename }));
    // Tasks made and finished, milestones made (shared/tasks.js taskUsageEvents),
    // from who made them and when (no new tracking). Only these fields are read.
    const madeSince = new Date(fromMs);
    const [made, finished, stones] = await Promise.all([
      db.collection('tasks').where('createdAt', '>=', madeSince).select('createdBy', 'createdAt', 'deletedAt').get(),
      db.collection('tasks').where('completedAt', '>=', madeSince).select('status', 'completedAt', 'assignees', 'updatedBy', 'deletedAt').get(),
      db.collection('milestones').where('createdAt', '>=', madeSince).select('createdBy', 'createdAt').get(),
    ]);
    for (const e of [
      ...taskUsageEvents(rows(made)).filter((x) => x.feature === 'tasksMade'),
      ...taskUsageEvents(rows(finished)).filter((x) => x.feature === 'tasksDone'),
      ...taskUsageEvents([], rows(stones)),
    ])
      add(e.name, e.feature, e.at);
    // Rounds not drawn yet: today's jackpot and this week's lottery (their people).
    const since = now - BARELY.days * 86400000;
    const [pots, lot] = await Promise.all([db.collection('jackpot').where('drawAt', '>=', since).get(), db.doc('lottery/current').get()]);
    for (const d of pots.docs) if (!d.get('drawn') && peopleIn(d.data())) plays.push({ game: 'jackpot', at: Number(d.get('lastAt')) || now, n: peopleIn(d.data()) });
    const lotPeople = Object.keys(lot.get('tickets') || {}).length;
    // (When it was opened, for "last played": its card's time.)
    const open = lot.get('open');
    const openAt = lotPeople && open?.conv && open?.id ? Number((await db.doc(`channels/${open.conv}/messages/${open.id}`).get()).get('at')) || 0 : 0;
    if (lotPeople) plays.push({ game: 'lottery', at: openAt || now, n: lotPeople });
    return { events, plays };
  }

  // Every game's plays since the start, counted the way playOf counts the last
  // 30 days: its cards in #arcade that Trotbot didn't post and that weren't
  // called off, and for the lottery and jackpot the people in each draw.
  // Firestore counts them, so the cards themselves aren't read. If that fails
  // the page still opens, just without all-time numbers.
  async function allTime() {
    const cards = db.collection(`channels/${ARCADE}/messages`);
    const count = async (q) => (await q.count().get()).data().count;
    try {
      const [draws, ...games] = await Promise.all([
        cards.where('cmd.draw.people', '>', 0).select('at', 'cmd.name', 'cmd.draw.people').get(),
        ...USAGE_GAMES.filter((g) => !POOLED.includes(g.id)).map(async ({ id }) => {
          const all = cards.where('cmd.name', '==', id);
          const off = all.where('cmd.game.how', 'in', CALLED_OFF);
          const [n, bot, gone, both] = await Promise.all([count(all), count(all.where('bot', '==', true)), count(off), count(off.where('bot', '==', true))]);
          return { game: id, n: n - bot - gone + both };
        }),
      ]);
      return playTotals([...games, ...draws.docs.map((d) => playOf(d.data()))].filter((p) => p?.n > 0));
    } catch (e) {
      logger.warn('usage: all-time plays', e.message);
      return {};
    }
  }

  async function summary(data, now = Date.now()) {
    const fromDay = usageFrom(now);
    const [people, roles, bosses] = await Promise.all([db.collection('people').get(), db.collection('roles').get(), db.doc('settings/managers').get()]);
    const docs = (q) => q.docs.map((d) => d.data());
    const { team, others } = usageTeam({ people: docs(people), roles: docs(roles), managers: managersFrom(bosses.exists ? bosses.data() : null), rename: data.rename });
    const [{ events, plays }, totals] = await Promise.all([collect(fromDay, now, data.rename), allTime()]);
    return { ...buildUsage(events, { now, people: team, others, rename: data.rename }), games: gameUsage(plays, { now, totals }) };
  }

  const usage = onCall({ maxInstances: 2, invoker: 'public', timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
    const { data } = await caller(req);
    const now = Date.now();
    const cached = (await cacheRef.get()).data();
    // Refresh skips the cache, but not more than once a minute.
    const age = now - (cached?.at || 0);
    if (cached && age < USAGE_TTL && !(req.data?.refresh === true && age > 60000)) return { ok: true, at: cached.at, cached: true, usage: cached.usage };
    const sum = await summary(data, now);
    await cacheRef.set({ at: now, usage: sum });
    return { ok: true, at: now, cached: false, usage: sum };
  });

  return { usage, summary };
}
