// The owner's Usage page (owner only): usage({ refresh }). Reads what the app
// already keeps for the last 10 weeks (message authors and times, lab
// touches, shifts, lab logs, purchases, scouting entries; never what anyone
// wrote), sums it up with shared/usage.js, and keeps the summary for 10
// minutes in serverCache/usage, a doc the rules let nobody read or write, so
// opening the page again doesn't read everything again. Anyone else gets
// permission-denied.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { memberOk } from './shared/team.js';
import { teamMidnight } from './shared/coins.js';
import { USAGE_TTL, buildUsage, usageFrom } from './shared/usage.js';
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
    if (!(member.get('admin') === true && me === data.rename(owner))) throw new HttpsError('permission-denied', 'Only the owner can see this.');
    return { me, data };
  }

  // Every event since `fromDay` (shared/usage.js says what each one is).
  async function collect(fromDay) {
    const fromMs = teamMidnight(fromDay);
    const events = [];
    const add = (name, feature, at, day) => name && events.push(day ? { name, feature, day } : { name, feature, at });
    // Messages: each channel (private ones included) and DM, by time only.
    const [channels, privates, dms] = await Promise.all([db.collection('channels').get(), db.collection('privateChannels').get(), db.collection('dms').get()]);
    const convs = [
      ...[...channels.docs, ...privates.docs].map((d) => ['channels', d.id]),
      ...dms.docs.map((d) => ['dms', d.id]),
    ];
    for (let i = 0; i < convs.length; i += 10) {
      const snaps = await Promise.all(
        convs.slice(i, i + 10).map(([col, id]) => db.collection(`${col}/${id}/messages`).where('at', '>=', fromMs).select('by', 'at').get()),
      );
      snaps.forEach((s, j) => {
        const feature = convs[i + j][0] === 'channels' && convs[i + j][1] === ARCADE ? 'arcade' : 'chat';
        for (const d of s.docs) add(d.get('by'), feature, Number(d.get('at')));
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
    return events;
  }

  async function summary(data, now = Date.now()) {
    const fromDay = usageFrom(now);
    const people = (await db.collection('people').get()).docs.map((d) => data.rename(d.get('name') || '')).filter(Boolean);
    const events = await collect(fromDay);
    return buildUsage(events, { now, people: [...new Set(people)], rename: data.rename });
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
