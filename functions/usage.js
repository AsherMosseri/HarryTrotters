// The owner's Usage page (owner only): usage({ refresh }). Reads what the app
// already keeps for the last 10 weeks (message authors and times, lab
// touches, shifts, lab logs, purchases, scouting entries; never what anyone
// wrote), sums it up with shared/usage.js, and keeps the summary for 10
// minutes in serverCache/usage, a doc the rules let nobody read or write, so
// opening the page again doesn't read everything again. Anyone else gets
// permission-denied.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { isOwner, memberOk } from './shared/team.js';
import { teamMidnight } from './shared/coins.js';
import { BARELY, USAGE_TTL, buildUsage, gameTotals, gameUsage, playOf, usageFrom } from './shared/usage.js';
import { taskUsageEvents } from './shared/tasks.js';
import { peopleIn } from './shared/jackpot.js';
import { ARCADE } from './shared/commandRules.js';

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
  async function collect(fromDay, now = Date.now()) {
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
          return (col === 'channels' && id === ARCADE ? q.select('by', 'at', 'bot', 'cmd.name', 'cmd.draw.people') : q.select('by', 'at')).get();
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
    const [touches, shifts, logs, buys, scouting] = await Promise.all([
      db.collection('labTouches').where('day', '>=', fromDay).select('person', 'day').get(),
      db.collection('shifts').where('start', '>=', fromMs).select('person', 'start').get(),
      db.collection('labLogs').where('day', '>=', fromDay).select('person', 'day').get(),
      db.collection('purchases').where('at', '>=', fromMs).select('person', 'at').get(),
      db.collection('scoutEntries').where('createdAt', '>=', new Date(fromMs)).select('createdBy', 'createdAt').get(),
    ]);
    for (const d of touches.docs) add(d.get('person'), 'tasks', 0, d.get('day'));
    for (const d of shifts.docs) add(d.get('person'), 'shifts', Number(d.get('start')));
    for (const d of logs.docs) add(d.get('person'), 'lablogs', 0, d.get('day'));
    for (const d of buys.docs) add(d.get('person'), 'market', Number(d.get('at')));
    for (const d of scouting.docs) add(d.get('createdBy'), 'scouting', d.get('createdAt')?.toMillis?.() ?? 0);
    // Tasks made and finished, milestones made (shared/tasks.js taskUsageEvents),
    // from who made them and when (no new tracking). Only these fields are read.
    const madeSince = new Date(fromMs);
    const [made, finished, stones] = await Promise.all([
      db.collection('tasks').where('createdAt', '>=', madeSince).select('createdBy', 'createdAt', 'deletedAt').get(),
      db.collection('tasks').where('completedAt', '>=', madeSince).select('status', 'completedAt', 'assignees', 'updatedBy', 'deletedAt').get(),
      db.collection('milestones').where('createdAt', '>=', madeSince).select('createdBy', 'createdAt').get(),
    ]);
    const rows = (q) => q.docs.map((d) => d.data());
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

  async function summary(data, now = Date.now()) {
    const fromDay = usageFrom(now);
    const people = (await db.collection('people').get()).docs.map((d) => data.rename(d.get('name') || '')).filter(Boolean);
    const { events, plays } = await collect(fromDay, now);
    const banks = (await db.collection('bank').select('stats.games').get()).docs.map((d) => d.data());
    return { ...buildUsage(events, { now, people: [...new Set(people)], rename: data.rename }), games: gameUsage(plays, { now, totals: gameTotals(banks) }) };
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
