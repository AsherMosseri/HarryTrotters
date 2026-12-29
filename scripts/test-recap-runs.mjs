// The weekly recap's practice average: a run saved with no points entered
// isn't a 0 (the Match log already left those out; the recap counted them, so
// two blank runs beside a 30 said "average 10").
import { checks } from './assert.mjs';
import { buildRecap } from '../functions/shared/recap.js';

const { eq, done } = checks();
const WEEK = '2026-10-05';
const NOW = Date.UTC(2026, 9, 10, 16);
const run = (date, points, extra = {}) => ({ type: 'practice', date, auto: 0, teleop: points, endgame: 0, ...extra });
const of = (runs) => buildRecap({ shifts: [], logs: [], tasks: [], runs, roster: ['Ada Park'] }, NOW, WEEK).runs;

const some = of([run('2026-10-06', 30), run('2026-10-06', 0), run('2026-10-07', 0, { scored: false })]);
eq([some.count, some.best, some.avg, some.scored], [3, 30, 30, 1], 'three runs, one with points: its 30 is the average');
eq(of([run('2026-10-06', 30), run('2026-10-07', 0, { scored: true })]).avg, 15, 'a 0 someone typed is a real 0');
const none = of([run('2026-10-06', 0), run('2026-10-07', 0)]);
eq([none.count, none.scored, none.avg], [2, 0, 0], 'none with points: the recap knows, so it needn’t say average 0');
const last = of([run('2026-10-06', 20), run('2026-09-29', 40), run('2026-09-30', 0)]);
eq([last.avgLast, last.last, last.scoredLast], [40, 2, 1], 'and the same for last week');
done();
