// FTCScout team stats (functions/shared/teamStats.js): the query, and what
// a team's answer turns into. Run: node scripts/test-team-stats.mjs
import { pointsOf, recordOf, statsFromScout, summaryOf, teamsQuery } from '../functions/shared/teamStats.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- the query ----------
const q = teamsQuery([7244, '16236', 7244, 0, -3, 1e6], 2026);
eq((q.match(/teamByNumber\(number: \d+\)/g) || []).length, 2, 'query: each real team once');
eq(/t7244: teamByNumber\(number: 7244\)/.test(q) && /t16236: teamByNumber/.test(q), true, 'query: aliased by number');
eq(q.includes('... on TeamEventStats2026') && q.includes('... on TeamEventStats2025') && q.includes('... on MatchScores2026'), true, 'query: this season and last');
eq(teamsQuery([1], 2027, [2026]).includes('TeamEventStats2027'), false, 'query: without a season FTCScout has no types for');
eq(q.includes('quickStats(season: 2026)') && q.includes('events(season: 2026)'), true, 'query: the season asked for');

// ---------- a team's answer ----------
const match = (n, level, ourSide, us, them, red, blue, at) => ({
  alliance: ourSide,
  matchId: n,
  match: {
    matchNum: n,
    series: level === 'DoubleElim' ? 3 : 0,
    tournamentLevel: level,
    scheduledStartTime: at,
    actualStartTime: null,
    scores: us == null ? null : { __typename: 'MatchScores2026', red: { totalPoints: ourSide === 'Red' ? us : them }, blue: { totalPoints: ourSide === 'Blue' ? us : them } },
    teams: [...red.map((t) => ({ alliance: 'Red', teamNumber: t })), ...blue.map((t) => ({ alliance: 'Blue', teamNumber: t }))],
  },
});
const team = {
  number: 7244,
  name: 'Byte Force',
  rookieYear: 2019,
  location: { city: 'Newark', state: 'NJ', country: 'USA' },
  quickStats: { tot: { value: 85.437, rank: 120 }, auto: { value: 30.2, rank: 90 }, dc: { value: 50, rank: 200 }, eg: { value: 5.1, rank: 300 }, count: 5000 },
  events: [
    {
      eventCode: 'USNJQ2',
      event: { name: 'NJ Qualifier 2', start: '2026-12-12', end: '2026-12-12' },
      stats: { __typename: 'TeamEventStats2026', rank: 3, rp: 2.5, wins: 4, losses: 1, ties: 0, qualMatchesPlayed: 5, opr: { totalPointsNp: 88.04, autoPoints: 31, dcPoints: 52 }, avg: { totalPointsNp: 90, autoPoints: 30, dcPoints: 55 } },
      matches: [
        match(4, 'Quals', 'Blue', 95, 80, [1, 2], [7244, 3], '2026-12-12T15:00:00Z'),
        match(2, 'DoubleElim', 'Red', 70, 90, [7244, 5], [6, 7], '2026-12-12T20:00:00Z'),
      ],
    },
    {
      eventCode: 'USNJL1',
      event: { name: 'NJ League Meet 1', start: '2026-11-07', end: '2026-11-07' },
      stats: { __typename: 'TeamEventStats2026', rank: 8, rp: 1, wins: 2, losses: 2, ties: 1, qualMatchesPlayed: 5, opr: { totalPointsNp: 60, autoPoints: 20, dcPoints: 40 }, avg: { totalPointsNp: 61, autoPoints: 21, dcPoints: 40 } },
      matches: [match(9, 'Quals', 'Red', 60, 60, [7244, 8], [9, 10], '2026-11-07T15:00:00Z'), match(12, 'Quals', 'Red', null, null, [7244, 8], [9, 10], '2026-11-07T16:00:00Z')],
    },
    { eventCode: 'USNJQ9', event: { name: 'Not played yet', start: '2027-01-30' }, stats: null, matches: [] },
  ],
};
const s = statsFromScout(team, 2026);
eq([s.number, s.name, s.city, s.rookieYear, s.season], [7244, 'Byte Force', 'Newark, NJ', 2019, 2026], 'team: who');
eq(s.quick.tot, { value: 85.4, rank: 120 }, 'team: season OPR and world rank, one decimal');
eq(s.events.map((e) => e.code), ['USNJL1', 'USNJQ2', 'USNJQ9'], 'team: events in date order');
eq([s.events[1].rank, s.events[1].wins, s.events[1].losses, s.events[1].played, s.events[1].opr], [3, 4, 1, 5, { tot: 88, auto: 31, dc: 52 }], 'team: an event: place, record, OPR');
eq(s.events[2].rank, undefined, 'team: an event not played yet has no stats');
eq(s.matches.map((m) => m.label), ['Q9', 'Q12', 'Q4', 'P3-2'], 'team: matches in time order, labeled');
eq(s.matches[2], { event: 'USNJQ2', label: 'Q4', level: 'qual', time: Date.parse('2026-12-12T15:00:00Z'), alliance: 'blue', partners: [3], opponents: [1, 2], ours: 95, theirs: 80, result: 'W' }, 'team: a match from its side');
eq([s.matches[0].result, s.matches[1].result, s.matches[3].result, s.matches[3].level], ['T', null, 'L', 'playoff'], 'team: tie, not played, a playoff loss');
eq(recordOf(s), { w: 1, l: 1, t: 1, played: 3, pct: 50 }, 'record: the season (a tie counts half)');
eq(recordOf(s, { event: 'USNJQ2' }), { w: 1, l: 1, t: 0, played: 2, pct: 50 }, 'record: one event');
eq(recordOf({ matches: [] }), null, 'record: nothing played');
eq(pointsOf(s), { for: 75, against: 77, high: 95 }, 'points: average for and against, best');
eq(summaryOf(s), { name: 'Byte Force', opr: 85.4, oprRank: 120, auto: 30.2, dc: 50, eg: 5.1, ev: { USNJL1: { tot: 60, auto: 20, dc: 40, n: 5 }, USNJQ2: { tot: 88, auto: 31, dc: 52, n: 5 } }, w: 1, l: 1, t: 1, pct: 50 }, 'summary: the line for lists and predictions');
eq(statsFromScout(null, 2026), null, 'team: FTCScout doesn\'t know them');
eq(statsFromScout({ number: 5, quickStats: null, events: [] }, 2026).quick, null, 'team: no season yet');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
