import { readFileSync } from 'node:fs';
// The FTC Events sync (syncEvent in functions/index.js) run against fake
// FTC Events answers and a fake Firestore that, like the real one, refuses
// undefined values. Run: node scripts/test-sync-event.mjs
import * as M from '../functions/shared/matches.js';
import { rankingFromApi } from '../functions/shared/scout.js';
import { teamDay } from '../functions/shared/coins.js';
const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('async function syncEvent'), src.indexOf('// Competition day: every 3 minutes'));
const check = (v, path) => {
  if (v === undefined) throw new Error('undefined at ' + path);
  if (v && typeof v === 'object' && !v.__sentinel) for (const [k, x] of Object.entries(v)) check(x, path + '.' + k);
};
const store = new Map();
const mkDoc = (p) => ({ id: p.split('/').pop(), path: p, get: async () => ({ data: () => store.get(p) }) });
let writes = 0;
const commits = [];
const db = {
  doc: mkDoc,
  collection: (c) => ({ doc: () => mkDoc(`${c}/auto${++writes}`), where: () => ({ get: async () => ({ docs: [...store].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.split('/')[1], data: () => v })) }) }), get: async () => ({ docs: [...store].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.split('/')[1], data: () => v })) }) }),
  batch: () => { const ops = []; return { set: (ref, data) => { check(data, ref.path); ops.push([ref.path, data]); }, commit: async () => { if (ops.length > 500) throw new Error('too many ops ' + ops.length); for (const [p, d] of ops) store.set(p, { ...(store.get(p) || {}), ...d }); commits.push(ops.length); } }; },
};
const FieldValue = { serverTimestamp: () => ({ __sentinel: 1 }), delete: () => ({ __sentinel: 1 }) };
const T = M.TEAM_NUMBER;
const teams = (n) => [T, 100 + n, 200 + n, 300 + n].map((t, i) => ({ teamNumber: n % 3 === 0 || i ? t : 4000 + n, station: ['Red1', 'Red2', 'Blue1', 'Blue2'][i], surrogate: false, noShow: false }));
const sched = Array.from({ length: 40 }, (_, i) => ({ description: `Qualification ${i + 1}`, field: '1', tournamentLevel: 'QUALIFICATION', series: 0, matchNumber: i + 1, startTime: `2026-12-05T${String(9 + Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}:00`, teams: teams(i + 1) }));
const results = sched.slice(0, 30).map((s) => ({ ...s, actualStartTime: s.startTime, scoreRedFinal: 100, scoreRedFoul: 5, scoreRedAuto: 30, scoreBlueFinal: 90, scoreBlueFoul: 0, scoreBlueAuto: 25 }));
const parts = { MatchScores: results.map((r) => ({ matchLevel: 'QUALIFICATION', matchSeries: 0, matchNumber: r.matchNumber, alliances: [{ alliance: 'Red', autoPoints: 30, endgamePoints: 10 }, { alliance: 'Blue', autoPoints: 25, endGamePoints: 12 }] })) };
let eventEnd = '';
const ftcGet = async (path) => {
  if (path.includes('/events?')) return { events: [{ code: 'X', name: 'Test', timezone: 'America/New_York', dateEnd: eventEnd }] };
  if (path.includes('/schedule/') && path.includes('qual')) return { schedule: sched };
  if (path.includes('/schedule/')) return null;
  if (path.includes('/matches/') && path.includes('qual')) return { matches: results };
  if (path.includes('/matches/')) return null;
  if (path.includes('/rankings/')) return { rankings: [{ rank: 1, teamNumber: T, teamName: 'Us', wins: 3, losses: 1, ties: 0, matchesPlayed: 4, sortOrder1: 2.5 }] };
  if (path.includes('/scores/') && path.includes('qual')) return parts;
  return null;
};
const fn = new Function('db', 'ftcGet', 'FieldValue', 'M', 'rankingFromApi', 'teamDay', `const { fromSchedule, scoreOf, endgameOf, withEndgame, officialOurs, eventMatchOf, rankOf, zonedMs: eventMs } = M; ${body}; return syncEvent;`)(db, ftcGet, FieldValue, M, rankingFromApi, teamDay);
let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
store.set('settings/team', { driveTeam: { drivers: ['Ava', 'Ben'], coach: 'Cy' } });
const r1 = await fn('X', 2026, 'auth');
eq([r1.ok, r1.count, r1.scored, r1.logged], [true, 13, 10, 10], 'sync: our matches, scores, and official scores logged');
const q3 = store.get('matches/x-q3');
eq(q3.score.parts.red, { auto: 30, teleop: 55, foul: 5, endgame: 10 }, 'sync: score parts with endgame split out');
eq([q3.ours.total, q3.ours.official, q3.result], [95, true, 'win'], 'sync: our official score on the match');
const run = store.get(`runs/${q3.ours.runId}`);
eq([run.auto, run.teleop, run.endgame, run.result, run.drivers, run.roles.coach, run.createdBy], [30, 55, 10, 'win', ['Ava', 'Ben'], 'Cy', 'FTC Events'], 'sync: a run in the match log');
const r2 = await fn('X', 2026, 'auth');
eq([r2.logged, commits.at(-1) <= 3], [0, true], 'sync again: nothing new is written');
// A score typed in by hand is never replaced.
store.set('matches/x-q6', { ...store.get('matches/x-q6'), ours: { auto: 1, teleop: 2, endgame: 3, total: 6, runId: 'mine' }, result: 'loss' });
await fn('X', 2026, 'auth');
eq([store.get('matches/x-q6').ours.total, store.get('matches/x-q6').result], [6, 'loss'], 'sync: a typed score wins');
eq(store.get('eventMatches/X').matches.length, 40, 'sync: the whole event saved');

// A past event (Pull results on Competitions): matches and the match log,
// but competition mode, the Scout page and today's drive team stay put.
const scoutWrites = () => [...store.keys()].filter((k) => k.startsWith('scoutTeams/')).map((k) => store.get(k).event);
store.set('settings/team', { ...store.get('settings/team'), compEvent: { code: 'NOW', name: 'Now', tz: 'America/New_York' }, compRank: { rank: 3 } });
const scoutBefore = JSON.stringify(scoutWrites());
eventEnd = '2025-11-15T00:00:00';
const rp = await fn('PAST', 2026, 'auth', { past: true });
const st = store.get('settings/team');
eq([rp.ok, rp.count, rp.logged], [true, 13, 10], 'past: matches and official scores logged');
eq([st.compEvent.code, st.compRank.rank], ['NOW', 3], 'past: competition mode untouched');
eq([st.pastResults.PAST.matches, st.pastResults.PAST.rank.rank, st.pastResults.PAST.name], [13, 1, 'Test'], 'past: our place kept on pastResults');
const pq = store.get('matches/past-q3');
const prun = store.get(`runs/${pq.ours.runId}`);
eq([prun.drivers, prun.roles.coach, prun.event, prun.date], [[], '', 'PAST', teamDay(pq.time)], 'past: no drive team from today, dated the match day');
eq(JSON.stringify(scoutWrites()), scoutBefore, 'past: Scout page places untouched');
eventEnd = '2099-01-01T00:00:00';
const rf = await fn('LATER', 2026, 'auth', { past: true });
eq([!!rf.error, store.has('eventMatches/LATER')], [true, false], 'past: an event that isn’t over is refused');
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
