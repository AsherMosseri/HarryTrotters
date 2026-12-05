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
const AT_ONCE = 4; // teams asked at the same time (one request each)
const MAX_TEAMS = 90;

// One question to FTCScout. Never throws: { data, errors, why } where `why`
// says in plain words what went wrong (shown in the app, so a failure can be
// told apart: unreachable, refused, too slow, or a question it didn't like).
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
    const slow = /abort|timeout/i.test(`${e?.name} ${e?.message}`);
    logger.warn('ftcscout fetch', e?.name, e?.message);
    return { why: slow ? 'FTCScout isn’t answering right now (predictions use this event’s official scores meanwhile).' : `Couldn’t reach FTCScout (${String(e?.cause?.code || e?.message || 'no connection').slice(0, 60)}).` };
  }
  const text = await res.text().catch(() => '');
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const errors = Array.isArray(body?.errors) ? body.errors : [];
  const first = errors[0]?.message ? String(errors[0].message).slice(0, 160) : '';
  if (!res.ok && !body?.data) {
    logger.warn('ftcscout status', res.status, first || text.slice(0, 200));
    return { errors, why: `FTCScout answered ${res.status}${first ? `: ${first}` : ''}.` };
  }
  if (errors.length) logger.warn('ftcscout errors', JSON.stringify(errors).slice(0, 500));
  return { data: body?.data || null, errors, why: first ? `FTCScout said: ${first}` : body?.data ? '' : 'FTCScout sent an empty answer.' };
}

// One team's season. Asks with every match first; if FTCScout can't answer
// that (an error, or the team comes back empty with an error), asks again
// without the matches so the OPR and events still come through.
// { doc } | { missing: true } | { why }
async function askTeam(n, season) {
  let kinds = [season, season - 1];
  let why = '';
  for (const withMatches of [true, false]) {
    let r = await ask(teamsQuery([n], season, kinds, { withMatches }));
    // A season FTCScout has no types for yet: ask without it.
    if (!r.data && kinds.length > 1 && JSON.stringify(r.errors || '').includes(`${kinds[0]}`)) {
      kinds = kinds.slice(1);
      r = await ask(teamsQuery([n], season, kinds, { withMatches }));
    }
    const team = r.data?.[`t${n}`];
    if (team) return { doc: statsFromScout(team, season) };
    if (r.data && !r.errors?.length) return { missing: true }; // FTCScout doesn't know this team
    why = r.why || why;
    if (!r.data && !r.errors?.length) break; // unreachable or refused: the lighter ask won't help
  }
  return { why: why || 'FTCScout couldn’t answer.' };
}

// Ask FTCScout for the teams not fetched lately and save them (teamStats/{n}
// and the season's index, with the last problem if there was one). Also used
// by the automatic competition-day update (index.js compAutoSync).
// `max`: at most this many teams this time (the rest wait their turn, in the
// order given); `fresh`: how old saved stats may be.
export async function refreshTeams(db, want, season, { max = MAX_TEAMS, fresh = FRESH } = {}) {
  const now = Date.now();
  const had = await db.getAll(...want.map((n) => db.doc(`teamStats/${n}`)));
  const stale = want
    .filter((n, i) => {
      const d = had[i].data();
      return !d || d.season !== season || now - (d.syncedAt || 0) > fresh;
    })
    .slice(0, max);
  const results = new Map();
  for (let i = 0; i < stale.length; i += AT_ONCE) {
    const group = stale.slice(i, i + AT_ONCE);
    const answers = await Promise.all(group.map((n) => askTeam(n, season)));
    group.forEach((n, k) => results.set(n, answers[k]));
    // Nothing is getting through: stop asking (and say why).
    if (i === 0 && answers.every((x) => x.why)) break;
  }
  const missing = [];
  const failed = [];
  const index = {};
  const write = db.batch();
  for (const [n, r] of results) {
    if (r.doc) {
      write.set(db.doc(`teamStats/${n}`), { ...r.doc, syncedAt: now });
      index[n] = { ...summaryOf(r.doc), syncedAt: now };
    } else if (r.missing) missing.push(n);
    else failed.push(n);
  }
  const why = [...results.values()].find((x) => x.why)?.why || '';
  // Every team's line for the rankings list, on one small doc, with how the last ask went.
  write.set(
    db.doc(`teamStatsIndex/${season}`),
    { season, ...(Object.keys(index).length ? { teams: index, updatedAt: now } : {}), lastAsk: { at: now, got: Object.keys(index).length, failed: failed.length, why: failed.length ? why : '' } },
    { merge: true },
  );
  await write.commit();
  const updated = Object.keys(index).length;
  if (stale.length && !updated && failed.length) throw new HttpsError('failed-precondition', why || 'FTCScout couldn’t answer. Try again in a bit.');
  return { updated, fresh: want.length - stale.length, missing, failed, why: failed.length ? why : '' };
}

export function teamStatsFunctions({ db }) {
  const teamStats = onCall({ maxInstances: 2, timeoutSeconds: 300, invoker: 'public' }, async (req) => {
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
