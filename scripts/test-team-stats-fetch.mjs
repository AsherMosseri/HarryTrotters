// Asking FTCScout (functions/teamStats.js refreshTeams) with a fake FTCScout
// and a fake Firestore: one team per question, a lighter question when the
// full one fails, and a plain reason when nothing comes through.
// Run: node scripts/test-team-stats-fetch.mjs
import { refreshTeams } from '../functions/teamStats.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const store = new Map();
const doc = (p) => ({ path: p });
const db = {
  doc,
  getAll: async (...refs) => refs.map((r) => ({ data: () => store.get(r.path) })),
  batch: () => {
    const ops = [];
    return { set: (r, d) => ops.push([r.path, d]), commit: async () => ops.forEach(([p, d]) => store.set(p, { ...(store.get(p) || {}), ...d })) };
  },
};
const team = (n) => ({ number: n, name: `T${n}`, rookieYear: 2020, location: { city: 'X', state: 'Y' }, quickStats: { tot: { value: 50 + n, rank: 10 }, auto: null, dc: null, eg: null, count: 100 }, events: [] });
let mode = 'ok';
const asked = [];
globalThis.fetch = async (url, opts) => {
  const q = JSON.parse(opts.body).query;
  const n = Number(q.match(/t(\d+):/)[1]);
  const full = q.includes('matches {');
  asked.push(`${n}${full ? '' : '-light'}`);
  const json = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
  if (mode === 'refused') return json(403, { message: 'nope' });
  if (mode === 'down') throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  if (n === 404) return json(200, { data: { [`t${n}`]: null } });
  if (n === 500 && full) return json(200, { data: { [`t${n}`]: null }, errors: [{ message: 'Cannot return null for non-nullable field Match.scores', path: [`t${n}`] }] });
  return json(200, { data: { [`t${n}`]: team(n) } });
};
const r = await refreshTeams(db, [1, 2, 404, 500, 3, 4], 2026);
eq([r.updated, r.missing, r.failed], [5, [404], []], 'fetch: one per team; a team FTCScout lacks is missing');
eq(asked.filter((a) => a.startsWith('500')), ['500', '500-light'], 'fetch: a lighter ask when the full one fails');
eq(store.get('teamStats/500').quick.tot.value, 550, 'fetch: the lighter answer is saved');
eq(Object.keys(store.get('teamStatsIndex/2026').teams).length, 5, 'fetch: the index has every team that came through');
eq(store.get('teamStatsIndex/2026').lastAsk.why, '', 'fetch: no problem to report');
asked.length = 0;
const again = await refreshTeams(db, [1, 2], 2026);
eq([again.updated, again.fresh, asked.length], [0, 2, 0], 'fetch: fresh stats are not asked again');
mode = 'refused';
let err = null;
try {
  await refreshTeams(db, [7, 8], 2026);
} catch (e) {
  err = e;
}
eq([err?.code, err?.message], ['failed-precondition', 'FTCScout answered 403.'], 'fetch: refused, with the reason (passed through to the app)');
eq(store.get('teamStatsIndex/2026').lastAsk.why, 'FTCScout answered 403.', 'fetch: the reason is saved for the app');
eq(Object.keys(store.get('teamStatsIndex/2026').teams).length, 5, 'fetch: a failure keeps what was saved');
mode = 'down';
asked.length = 0;
try {
  await refreshTeams(db, [9, 10, 11, 12, 13, 14, 15, 16, 17], 2026);
} catch (e) {
  err = e;
}
eq(err.message, 'Couldn’t reach FTCScout (ENOTFOUND).', 'fetch: unreachable');
eq(asked.length, 4, 'fetch: stops asking when nothing gets through');
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
