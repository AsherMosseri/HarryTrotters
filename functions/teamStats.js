// Team stats from FTCScout (shared/teamStats.js): anyone on the team can
// ask for a refresh of a few teams (a team's page) or the whole event (team
// management). The answer is saved on teamStats/{number}, read-only to the
// app. A team refreshed in the last half hour is skipped, so the free API
// isn't asked twice for the same thing. No coins, nothing else changes.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { FTCSCOUT_API, statsFromScout, summaryOf, teamsQuery } from './shared/teamStats.js';
import { seasonOf, TEAM_NUMBER } from './shared/matches.js';
import { memberOk } from './shared/team.js';

const FRESH = 30 * 60000;
const PER_REQUEST = 8;
const MAX_TEAMS = 90;

async function ask(query) {
  let res;
  try {
    res = await fetch(FTCSCOUT_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'ftc-team-app (team stats)' },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(25000),
    });
  } catch (e) {
    logger.warn('ftcscout fetch', e?.message);
    throw new HttpsError('unavailable', 'Couldn’t reach FTCScout. Try again in a bit.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok && !body?.data) {
    logger.warn('ftcscout status', res.status, JSON.stringify(body?.errors || '').slice(0, 300));
    throw new HttpsError('unavailable', `FTCScout answered ${res.status}. Try again in a bit.`);
  }
  return body || {};
}

// Ask FTCScout for the teams not fetched in the last half hour and save
// them (teamStats/{n} and the season's index). Also used by the automatic
// competition-day update (index.js compAutoSync).
// `max`: at most this many teams asked this time (the rest wait their turn,
// in the order given); `fresh`: how old saved stats may be.
export async function refreshTeams(db, want, season, { max = MAX_TEAMS, fresh = FRESH } = {}) {
  const now = Date.now();
  const had = await db.getAll(...want.map((n) => db.doc(`teamStats/${n}`)));
  const stale = want
    .filter((n, i) => {
      const d = had[i].data();
      return !d || d.season !== season || now - (d.syncedAt || 0) > fresh;
    })
    .slice(0, max);
  let got = 0;
  const missing = [];
  let kinds = [season, season - 1];
  for (let i = 0; i < stale.length; i += PER_REQUEST) {
    const batch = stale.slice(i, i + PER_REQUEST);
    let body = await ask(teamsQuery(batch, season, kinds));
    // A season FTCScout doesn't have types for yet: ask without it.
    if (!body.data && JSON.stringify(body.errors || '').includes(`${kinds[0]}`) && kinds.length > 1) {
      kinds = kinds.slice(1);
      body = await ask(teamsQuery(batch, season, kinds));
    }
    if (!body.data) {
      logger.warn('ftcscout errors', JSON.stringify(body.errors || '').slice(0, 500));
      throw new HttpsError('unavailable', 'FTCScout couldn’t answer that. Try again in a bit.');
    }
    const write = db.batch();
    const index = {};
    for (const n of batch) {
      const doc = statsFromScout(body.data[`t${n}`], season);
      if (!doc) {
        missing.push(n);
        continue;
      }
      write.set(db.doc(`teamStats/${n}`), { ...doc, syncedAt: now });
      index[n] = { ...summaryOf(doc), syncedAt: now };
      got++;
    }
    // Every team's line for the rankings list, on one small doc.
    if (Object.keys(index).length) write.set(db.doc(`teamStatsIndex/${season}`), { season, teams: index, updatedAt: now }, { merge: true });
    await write.commit();
  }
  return { updated: got, fresh: want.length - stale.length, missing };
}

export function teamStatsFunctions({ db }) {
  const teamStats = onCall({ maxInstances: 2, timeoutSeconds: 120, invoker: 'public' }, async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = (await db.doc(`members/${uid}`).get()).data();
    if (!memberOk(member)) throw new HttpsError('permission-denied', 'Only the team can do that.');
    const manager = member?.admin === true;
    const season = Number(req.data?.season) || seasonOf(Date.now());
    // Which teams: the ones asked for, or (team management) everyone at the event.
    let want = (Array.isArray(req.data?.teams) ? req.data.teams : []).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 100000);
    if (req.data?.all) {
      if (!manager) throw new HttpsError('permission-denied', 'Team management refreshes the whole event.');
      const settings = (await db.doc('settings/team').get()).data() || {};
      const code = settings.compEvent?.code || '';
      const scout = (await db.collection('scoutTeams').get()).docs.map((d) => d.data()).filter((t) => !code || !t.event || t.event === code);
      const ev = code ? (await db.doc(`eventMatches/${code}`).get()).data() : null;
      want = [TEAM_NUMBER, ...scout.map((t) => t.number), ...(ev?.matches || []).flatMap((m) => [...(m.red || []), ...(m.blue || [])])];
    }
    want = [...new Set(want)].slice(0, manager ? MAX_TEAMS : 6);
    if (!want.length) throw new HttpsError('invalid-argument', 'No teams to look up yet. Pull from FTC Events first.');
    const r = await refreshTeams(db, want, season);
    return { ok: true, asked: want.length, ...r };
  });
  return { teamStats };
}
