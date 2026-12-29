// The Match log's order and numbers (src/runLog.js): runs sorted by date,
// then match number (a day's runs used to come out in the order they were
// typed in, so one event read Q37, Q26, Q12 and another Q16, Q23, Q28);
// averages that leave out runs with no points entered (two empty practices
// pulled "Average auto" down from about 18 to 15); and the note when an
// event day has fewer than the 5 qualification matches a league meet has.
import { byRunOrder, chartLabels, chartRuns, emptyRun, padBoxes, pointBoxes, runAverages, runPoints, shortEvents, QUALS_PER_EVENT } from '../src/runLog.js';
import { lastRoles, roleCounts } from '../src/driveRoles.js';
import { runFromTimer } from '../src/matchTimer.js';
import { seasonRecord } from '../src/teamCommands.js';
import { readiness } from '../src/readiness.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
let n = 0;
const run = (date, extra = {}) => ({ id: `r${++n}`, date, type: 'match', auto: 10, teleop: 20, endgame: 5, createdAt: 1000 + n, ...extra });
const order = (runs) => [...runs].sort(byRunOrder).map((r) => r.matchNumber || r.id);

// ---------- order ----------
// Typed in out of order (newest typed first), the way the Dec 5 list showed them.
const dec5 = ['Q37', 'Q26', 'Q12', 'Q8', 'Q17'].map((m) => run('2026-12-05', { matchNumber: m }));
eq(order(dec5), ['Q8', 'Q12', 'Q17', 'Q26', 'Q37'], 'one day: by match number, as numbers (Q8 before Q12), whatever order they were typed in');
const nov14 = ['Q16', 'Q23', 'Q28', 'Q32'].map((m) => run('2026-11-14', { matchNumber: m }));
eq(order([...dec5, ...nov14]), ['Q16', 'Q23', 'Q28', 'Q32', 'Q8', 'Q12', 'Q17', 'Q26', 'Q37'], 'by date first, then match number');
eq(order([run('2026-12-05', { matchNumber: 'P2' }), run('2026-12-05', { matchNumber: 'Q30' }), run('2026-12-05', { matchNumber: 'P1' })]), ['Q30', 'P1', 'P2'], 'qualification matches before playoffs, playoffs in order');
eq(order([run('2026-12-05', { matchNumber: '12' }), run('2026-12-05', { matchNumber: 'q3' })]), ['q3', '12'], 'labels typed without a Q, or in lower case, still sort as numbers');
eq(order([run('2026-12-05', { matchNumber: 'P2-2' }), run('2026-12-05', { matchNumber: 'P2' }), run('2026-12-05', { matchNumber: 'P2-1' })]), ['P2', 'P2-1', 'P2-2'], 'a playoff series: game 1 before game 2');
const p1 = run('2026-12-05', { type: 'practice', matchNumber: '', id: 'practice-a' });
const p2 = run('2026-12-05', { type: 'practice', matchNumber: '', id: 'practice-b' });
eq(order([run('2026-12-05', { matchNumber: 'Q4' }), p2, p1]), ['practice-a', 'practice-b', 'Q4'], 'practice runs (no match number) come first on a day, in the order they were logged');
const sorted = [...dec5, ...nov14].sort(byRunOrder);
eq(
  [...sorted].reverse().map((r) => r.matchNumber).slice(0, 5),
  ['Q37', 'Q26', 'Q17', 'Q12', 'Q8'],
  'the list (newest first) is the exact reverse: one direction on every day',
);
ok([...dec5].sort(byRunOrder).every((r, i, a) => !i || byRunOrder(a[i - 1], r) < 0), 'the order is strict: no two runs compare equal');

// ---------- empty runs and averages ----------
ok(emptyRun({ auto: 0, teleop: 0, endgame: 0 }), 'all three at 0: no points entered');
ok(emptyRun({ auto: '', teleop: null }), 'blank or missing: no points entered');
ok(!emptyRun({ auto: 0, teleop: 3, endgame: 0 }), 'any points: not empty');
// The real-life case: 9 matches plus two practices saved with no points.
const totals = [16, 11, 3, 16, 11, 31, 31, 31, 16];
const real = totals.map((auto, i) => run('2026-12-05', { matchNumber: `Q${i + 1}`, auto, teleop: 0, endgame: 0 }));
const empties = [run('2026-12-06', { type: 'practice', auto: 0, teleop: 0, endgame: 0 }), run('2026-12-07', { type: 'practice', auto: 0, teleop: 0, endgame: 0 })];
const all = [...real, ...empties].sort(byRunOrder);
const a = runAverages(all);
eq(a.auto, Math.round(totals.reduce((s, x) => s + x, 0) / totals.length), 'average auto leaves out the two empty practices (18, not 15)');
eq(a.counted, 9, 'counted: the runs with points');
eq(a.empty, 2, 'empty: the runs left out');
eq(a.recentN, 5, 'last 5 with points');
eq(a.recent, Math.round((31 + 31 + 31 + 16 + 11) / 5), 'the average of the last 5 skips the empty runs at the end');
eq(a.best, 31, 'best total');
eq(runAverages([]), null, 'no runs: no numbers');
eq(runAverages(empties).auto, null, 'only empty runs: no average to show');
eq(runAverages(empties).best, 0, 'only empty runs: best is still 0');
eq(runAverages(empties).empty, 2, 'only empty runs: both counted as empty');

// ---------- events with fewer than 5 matches ----------
eq(QUALS_PER_EVENT, 5, 'a league meet has 5 qualification matches');
const today = '2026-12-27';
eq(shortEvents([...dec5, ...nov14], today), [{ date: '2026-11-14', count: 4 }], 'Nov 14 has 4 of 5; Dec 5 has all 5');
eq(shortEvents([...nov14, run('2026-11-14', { matchNumber: 'P1' })], today), [{ date: '2026-11-14', count: 4 }], 'playoff matches don’t count toward the 5');
eq(shortEvents([...nov14, run('2026-11-14', { type: 'practice' })], today), [{ date: '2026-11-14', count: 4 }], 'practice runs don’t either');
eq(shortEvents(nov14, '2026-11-14'), [], 'not while the event day is still going');
eq(shortEvents([], today), [], 'no matches: nothing to say');
eq(shortEvents([run('2026-11-14', { matchNumber: 'Q1' }), run('2026-11-14', { matchNumber: 'Q1' })], today), [{ date: '2026-11-14', count: 1 }], 'the same match logged twice counts once');

// Only days that look like real events, and only the latest one: the note
// used to list every day with a match on it and grow without limit.
const oct = ['Q3', 'Q9'].map((m) => run('2026-10-24', { matchNumber: m }));
eq(shortEvents([...oct, ...nov14, ...dec5], today), [{ date: '2026-11-14', count: 4 }], 'two short events: only the latest one is named');
eq(shortEvents([...oct, ...nov14], today, QUALS_PER_EVENT, 2), [{ date: '2026-10-24', count: 2 }, { date: '2026-11-14', count: 4 }], 'or the latest two, when asked');
eq(shortEvents([run('2026-11-20'), run('2026-11-20'), run('2026-11-20', { matchNumber: '' })], today), [], 'matches with no number: not an event day, and not 3 matches');
eq(shortEvents([...nov14, run('2026-11-14'), run('2026-11-14')], today), [{ date: '2026-11-14', count: 4 }], 'unnumbered matches on an event day don’t count as more qualification matches');
eq(shortEvents([run('2026-11-21', { matchNumber: 'warmup' })], today), [], 'a label with no number: not an event day');
eq(shortEvents([run('2026-11-21', { matchNumber: 'Q12', matchId: 'usfl1-q12', event: 'USFL1' })], today), [{ date: '2026-11-21', count: 1 }], 'a match scored from the match list counts');
eq(shortEvents([run('2026-11-21', { matchNumber: '', matchId: 'usfl1-x', event: 'USFL1' })], today), [{ date: '2026-11-21', count: 1 }], 'a run tied to an event match is an event day, label or not');
eq(shortEvents([run('2026-11-21', { matchNumber: 'SF1-1' }), run('2026-11-21', { matchNumber: 'F1' })], today), [], 'playoffs only: no qualification matches to count');
eq(shortEvents(['Q12', 'Qual 12', 'q 12', 'Match 12', '12'].map((m) => run('2026-11-22', { matchNumber: m })), today), [{ date: '2026-11-22', count: 1 }], 'the same match typed five ways counts once');

// ---------- typed match labels ----------
eq(
  order(['F1', 'SF1-2', 'Qual 12', 'SF1-1', 'Match 3', 'Q 7', 'P2'].map((m) => run('2026-12-12', { matchNumber: m }))),
  ['Match 3', 'Q 7', 'Qual 12', 'SF1-1', 'SF1-2', 'P2', 'F1'],
  '"Qual 12", "Q 7" and "Match 3" are qualification matches; semifinals and playoffs after them; finals last',
);
eq(order([run('2026-12-12', { matchNumber: 'F2' }), run('2026-12-12', { matchNumber: 'Final 1' })]), ['Final 1', 'F2'], 'finals in order');
eq(order([run('2026-12-12', { matchNumber: 'Q12' }), run('2026-12-12', { matchNumber: 'qualification #4' })]), ['qualification #4', 'Q12'], 'long words and a # still parse');
eq(order([run('2026-12-12', { matchNumber: 'Q2' }), run('2026-12-12', { matchNumber: 'scrimmage' })]), ['scrimmage', 'Q2'], 'a label with no number goes first, as before');

// ---------- a typed 0 isn't a blank ----------
eq(runPoints({ auto: '', teleop: '', endgame: '' }), { auto: 0, teleop: 0, endgame: 0, scored: false }, 'the form left blank: 0s, marked as no points entered');
eq(runPoints({ auto: '0', teleop: '', endgame: '' }), { auto: 0, teleop: 0, endgame: 0, scored: true }, 'a typed 0: points were entered');
eq(runPoints({ auto: '12', teleop: ' 7 ', endgame: '-3' }), { auto: 12, teleop: 7, endgame: 0, scored: true }, 'whole numbers, never below 0');
ok(!emptyRun({ auto: 0, teleop: 0, endgame: 0, scored: true }), 'a real 0 is a score');
ok(emptyRun({ auto: 0, teleop: 0, endgame: 0, scored: false }), 'saved blank: not a score');
ok(!emptyRun({ auto: 5, teleop: 0, endgame: 0, scored: false }), 'official points filled in later over a blank run: a score');
ok(emptyRun({ auto: 0, teleop: 0, endgame: 0, matchId: 'usfl1-q12' }), 'only Win tapped on the pit screen by an app from before `scored`: no points entered');
ok(!emptyRun({ auto: 0, teleop: 0, endgame: 0, matchId: 'usfl1-q12', scored: true }), 'a 0 typed on the pit screen is a real 0');
ok(!emptyRun({ auto: 0, teleop: 0, endgame: 0, matchId: 'usfl1-q12', source: 'official' }), 'an official 0 is a real 0');
ok(emptyRun({ auto: 0, teleop: 0, endgame: 0, matchId: 'usfl1-q12', source: 'official', scored: false }), 'an official score someone cleared is blank, not 0');
ok(!emptyRun({ auto: 0, teleop: 0, endgame: 0, matchId: 'usfl1-q12', source: 'official', scored: true }), 'cleared in the log, then scored officially (the sync says scored): a real 0');
// The pit screen's boxes when a match with a score is picked again.
eq(padBoxes(null), { auto: '', teleop: '', endgame: '' }, 'pit screen: no score yet, blank boxes');
eq(padBoxes({ auto: 0, teleop: 0, endgame: 0, total: 0, scored: false }), { auto: '', teleop: '', endgame: '' }, 'pit screen: saved with only Win, blank boxes again (Update would turn 0s into a real 0)');
eq(padBoxes({ auto: 0, teleop: 0, endgame: 0, total: 0 }), { auto: '', teleop: '', endgame: '' }, 'pit screen: the same, saved before `scored`');
eq(padBoxes({ auto: 0, teleop: 0, endgame: 0, total: 0, scored: true }), { auto: '0', teleop: '0', endgame: '0' }, 'pit screen: a typed 0 shows');
eq(padBoxes({ auto: 0, teleop: 0, endgame: 0, total: 0, official: true }), { auto: '0', teleop: '0', endgame: '0' }, 'pit screen: an official 0 shows');
eq(padBoxes({ auto: 12, teleop: 0, endgame: 5, total: 17 }), { auto: '12', teleop: '0', endgame: '5' }, 'pit screen: a score shows');
const withZero = runAverages([run('2026-12-05', { auto: 10, teleop: 0, endgame: 0 }), run('2026-12-05', { auto: 0, teleop: 0, endgame: 0, scored: true }), run('2026-12-05', { auto: 0, teleop: 0, endgame: 0 })]);
eq([withZero.auto, withZero.counted, withZero.empty], [5, 2, 1], 'averages: the real 0 counts, the blank run doesn’t');
eq(pointBoxes({ id: 'x', auto: 0, teleop: 0, endgame: 0 }), { auto: '', teleop: '', endgame: '' }, 'editing a run saved with no points: the boxes are blank, so saving a note doesn’t make it a 0');
eq(pointBoxes({ id: 'x', auto: 0, teleop: 0, endgame: 0, scored: true }), { auto: 0, teleop: 0, endgame: 0 }, 'editing a real 0: it shows');
eq(pointBoxes({ id: 'x', auto: 4, teleop: 0, endgame: 0 }), { auto: 4, teleop: 0, endgame: 0 }, 'editing any other run: as saved');
eq(pointBoxes({}), { auto: '', teleop: '', endgame: '' }, 'a new run: blank');

// ---------- the same rule outside the Match log ----------
const m = (more) => ({ type: 'match', auto: 0, teleop: 0, endgame: 0, ...more });
eq(seasonRecord([m({ auto: 40, result: 'win' }), m({ result: 'win' }), m({ auto: 20, result: 'loss' })]), { played: 3, wins: 2, losses: 1, ties: 0, best: 40, avg: 30 }, '/match: a match with only its result counts as played, not as 0 points');
eq(seasonRecord([m({ auto: 40 }), m({ scored: true })]).avg, 20, '/match: a real 0 counts');
eq(seasonRecord([m({ result: 'win' })]).avg, 0, '/match: no points anywhere');
const prac = (date, more) => ({ type: 'practice', date, auto: 0, teleop: 0, endgame: 0, ...more });
const before = (runs) => readiness({ runs, goal: 50, today: '2026-12-10', eventDate: '2026-12-12' }).practice;
eq(before([prac('2026-12-01', { auto: 60 }), prac('2026-12-02')])?.total, 60, 'Before the event: the last practice with points, not a blank one after it');
eq(before([prac('2026-12-01', { auto: 60 }), prac('2026-12-02', { scored: true })])?.total, 0, 'Before the event: a real 0 counts');
eq(before([prac('2026-12-02')]), null, 'Before the event: only a blank one, nothing to say');

// ---------- the chart ----------
const zero = run('2026-12-05', { matchNumber: 'Q50', auto: 0, teleop: 0, endgame: 0, scored: true });
const lots = Array.from({ length: 25 }, (_, i) => run('2026-12-08', { matchNumber: `Q${i + 1}` }));
eq(chartRuns([...real, ...empties, zero]).length, 10, 'the chart leaves out runs with no points entered (they left blank gaps) and keeps a real 0');
eq(chartRuns(lots).map((r) => r.matchNumber).at(0), 'Q6', 'the latest 20 runs');
eq(chartRuns([...lots, ...empties]).length, 20, 'empty runs don’t use up the 20');
const days = [run('2026-12-04', { type: 'practice', matchNumber: '' }), run('2026-12-04', { type: 'practice', matchNumber: '' }), ...['Q8', 'Qual 12', 'P1', ''].map((m) => run('2026-12-05', { matchNumber: m }))];
const wide = chartLabels(days, 80);
eq(wide.map((l) => l.run), ['', '', 'Q8', 'Q12', 'P1', ''], 'each match by its number, short; practice runs and unnumbered matches have none');
eq(wide.map((l) => l.day), ['2026-12-04', '', '2026-12-05', '', '', ''], 'each date once, under its first run');
const tight = chartLabels(lots, 16);
eq(tight[0].run, 'Q1', 'tight: the first still shows');
ok(tight.filter((l) => l.run).length < 25 && tight.filter((l) => l.run).length > 5, 'tight: some labels are skipped so they never touch');
const oneADay = Array.from({ length: 6 }, (_, i) => run(`2026-12-1${i}`, { type: 'practice', matchNumber: '' }));
const at = chartLabels(oneADay, 25).map((l, i) => (l.day ? i * 25 : null)).filter((x) => x !== null);
ok(at.length > 1 && at.every((x, i) => !i || x - at[i - 1] >= 48), 'tight: dates keep room between them');
eq(chartLabels([], 40), [], 'nothing to label');

// ---------- who did what ----------
const crew = { driver: 'Kim Vale', operator: 'Ola Reed', coach: '', human: '' };
const team = { drivers: ['Rory Vale', 'Ola Reed'], coach: 'Pat Quinn', human: '' };
const older = run('2026-12-05', { roles: { ...crew, driver: 'Sam Ortiz' } });
const newer = run('2026-12-05', { roles: crew });
eq(lastRoles([newer, older, run('2026-12-06')], team), crew, 'a new run starts with the last run’s drive team (skipping runs with none)');
eq(lastRoles([], team), { driver: 'Rory Vale', operator: 'Ola Reed', coach: 'Pat Quinn', human: '' }, 'no run has one yet: the pit screen’s drive team');
eq(lastRoles([], null), { driver: '', operator: '', coach: '', human: '' }, 'neither: blank');
eq(runFromTimer([older, newer], team, '2026-12-27').roles, crew, 'the match timer’s run starts the same way');
const counts = roleCounts([older, newer, run('2026-12-06'), run('2026-12-07', { drivers: ['Kim Vale'] })].map((r) => ({ run: r, total: 10 })));
eq(counts.map((p) => [p.name, p.runs]), [['Ola Reed', 2], ['Kim Vale', 1], ['Sam Ortiz', 1]], 'each person’s runs; a run that doesn’t say who did what counts for nobody');
eq(roleCounts([{ run: run('2026-12-06', { roles: { driver: 'Kim Vale', operator: 'Kim Vale' } }), total: 5 }])[0].runs, 1, 'two jobs in one run is one run');

// ---------- the note stays away from other events ----------
const q = (label, day, event = 'USFL1') => ({ id: `${event}-${label}`, label, event, time: Date.parse(`${day}T17:00:00Z`) });
const listed = (n, day = '2026-11-14') => Array.from({ length: n }, (_, i) => q(`Q${i + 1}`, day));
const four4 = (more = {}) => nov14.map((r) => ({ ...r, ...more }));
eq(shortEvents(four4(), today, 5, 1, listed(5)), [{ date: '2026-11-14', count: 4 }], 'the match list has 5 for that day: the note shows');
eq(shortEvents(four4(), today, 5, 1, listed(4)), [], 'the match list has 4 for that day: nothing is missing');
eq(shortEvents(four4(), today, 5, 1, listed(10)), [], 'a tournament of another size: no note');
eq(shortEvents(four4(), today, 5, 1, [...listed(3), q('Q4', '2026-12-28'), q('Q5', '2026-12-28')]), [], 'the event still has matches to play: no note');
eq(shortEvents([...four4(), run('2026-11-15', { matchNumber: 'Q40' })], today), [], 'an event over two days isn’t a league meet: no note');
done();
