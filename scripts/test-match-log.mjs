// The Match log's order and numbers (src/runLog.js): runs sorted by date,
// then match number (a day's runs used to come out in the order they were
// typed in, so one event read Q37, Q26, Q12 and another Q16, Q23, Q28);
// averages that leave out runs with no points entered (two empty practices
// pulled "Average auto" down from about 18 to 15); and the note when an
// event day has fewer than the 5 qualification matches a league meet has.
import { byRunOrder, emptyRun, runAverages, shortEvents, QUALS_PER_EVENT } from '../src/runLog.js';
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
done();
