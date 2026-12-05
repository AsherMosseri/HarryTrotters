// Match predictions and strategy (functions/shared/forecast.js), and the
// official score's parts (functions/shared/matches.js: scoreOf, endgameOf,
// withEndgame, officialOurs). Run: node scripts/test-forecast.mjs
import { EVENT_MIN, normalCdf, pctOf, powerOf, predictMatch, spreadOf, tipsFor } from '../functions/shared/forecast.js';
import { endgameOf, officialOurs, scoreOf, withEndgame, TEAM_NUMBER } from '../functions/shared/matches.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (got, want, tol, msg) => eq(Math.abs(got - want) <= tol, true, `${msg} (${got} ≈ ${want})`);

// ---------- the normal curve ----------
near(normalCdf(0), 0.5, 1e-6, 'cdf: middle');
near(normalCdf(1), 0.8413, 1e-3, 'cdf: one sigma');
near(normalCdf(-1.96), 0.025, 1e-3, 'cdf: two tails');
eq([pctOf(0.999), pctOf(0.001), pctOf(0.555)], [99, 1, 56], 'pct: never certain');

// ---------- a team's power ----------
const line = (opr, auto, dc, eg, ev = {}) => ({ opr, auto, dc, eg, ev });
eq(powerOf(line(80, 30, 42, 8), 'E1'), { tot: 80, auto: 30, dc: 42, eg: 8, from: 'season', n: null }, 'power: season OPR');
eq(powerOf(line(80, 30, 42, 8, { E1: { tot: 100, auto: 35, dc: 50, n: EVENT_MIN } }), 'E1'), { tot: 100, auto: 35, dc: 50, eg: 15, from: 'event', n: EVENT_MIN }, 'power: this event once played enough');
eq(powerOf(line(80, 30, 42, 8, { E1: { tot: 100, auto: 35, dc: 50, n: EVENT_MIN - 1 } }), 'E1').from, 'season', 'power: too few matches here');
eq(powerOf({ name: 'x' }, 'E1'), null, 'power: no OPR');
eq(powerOf({ opr: 50 }).auto, null, 'power: an old index line (total only)');

// ---------- predicting a match ----------
const index = {
  1: line(100, 35, 55, 10),
  2: line(60, 20, 32, 8),
  3: line(40, 12, 22, 6),
  4: line(30, 10, 15, 5),
  5: line(70, 20, 42, 8),
  [TEAM_NUMBER]: line(50, 15, 28, 7),
};
const p = predictMatch({ red: [1, 2], blue: [3, 4] }, index);
eq([p.red.tot, p.blue.tot, p.margin], [160, 70, 90], 'predict: alliance scores add up');
eq([p.red.auto, p.red.dc, p.red.eg], [55, 87, 18], 'predict: parts add up');
eq(p.redWin > 0.95 && p.redWin < 1, true, 'predict: a big gap is very likely');
near(p.redWin + p.blueWin, 1, 1e-9, 'predict: chances add to 1');
eq(p.sure, 'fair', 'predict: season OPR, spread not measured');
const even = predictMatch({ red: [1, 4], blue: [2, 5] }, index);
near(even.redWin, 0.5, 0.01, 'predict: equal alliances are a toss-up');
const flipped = predictMatch({ red: [3, 4], blue: [1, 2] }, index);
near(flipped.redWin, p.blueWin, 1e-9, 'predict: symmetric');
const rough = predictMatch({ red: [1, 99], blue: [3, 4] }, index);
eq([rough.sure, rough.guessed], ['rough', [99]], 'predict: a team without stats is a typical team');
eq(predictMatch({ red: [98], blue: [99] }, index), null, 'predict: nobody known');
eq(predictMatch({ red: [1], blue: [] }, index), null, 'predict: one side empty');
eq(predictMatch({ red: [1, 2], blue: [3, 4] }, null), null, 'predict: no stats at all');

// The spread is measured from played matches (without penalty points).
const played = [];
for (let i = 0; i < 10; i++) {
  const pred = 160 - 70;
  const off = i % 2 ? 20 : -20;
  played.push({ red: [1, 2], blue: [3, 4], score: { red: 70 + pred + off + 5, blue: 70, parts: { red: { foul: 5 }, blue: { foul: 0 } } } });
}
near(spreadOf(played, index, ''), 20, 1e-9, 'spread: root mean square, fouls taken out');
eq(spreadOf(played.slice(0, 5), index, ''), null, 'spread: too few matches');
const measured = predictMatch({ red: [1, 4], blue: [2, 3] }, index, { list: played });
eq([measured.measured, measured.sigma], [true, 20], 'predict: uses the measured spread');
eq(predictMatch({ red: [1, 2], blue: [3, 4] }, index, { spread: 0 }).measured, false, 'predict: spread 0 means not measured');

// ---------- strategy ----------
const kinds = (t) => t.map((x) => x.kind);
const fav = tipsFor(predictMatch({ red: [TEAM_NUMBER, 1], blue: [3, 4] }, index), 'red');
eq(fav[0].title, 'We’re favored', 'tips: favored headline');
eq(kinds(fav).includes('defense') || kinds(fav).includes('offense'), false, 'tips: no defense talk when favored');
eq(kinds(fav).includes('partner'), true, 'tips: a partner who scores much more');
// Underdog against one big scorer: defense pays when we score little.
const idx2 = { ...index, 10: line(150, 40, 100, 10), 11: line(20, 5, 12, 3), [TEAM_NUMBER]: line(25, 8, 14, 3), 12: line(40, 12, 22, 6) };
const dog = tipsFor(predictMatch({ red: [TEAM_NUMBER, 12], blue: [10, 11] }, idx2), 'red');
eq(dog[0].title === 'We’re the underdog' || dog[0].title === 'Long shot', true, 'tips: underdog headline');
const def = dog.find((t) => t.kind === 'defense');
eq(!!def && /We could defend 10/.test(def.text), true, 'tips: we (the weaker scorer) defend their carry');
// Underdog where our weakest robot scores a lot in teleop: offense.
const idx3 = { ...index, 20: line(110, 30, 70, 10), 21: line(100, 30, 60, 10), [TEAM_NUMBER]: line(90, 20, 60, 10), 22: line(95, 25, 60, 10) };
const off = tipsFor(predictMatch({ red: [TEAM_NUMBER, 22], blue: [20, 21] }, idx3), 'red');
eq(kinds(off).includes('offense'), true, 'tips: offense when scoring beats defending');
// Auto gap and endgame.
const idx4 = { [TEAM_NUMBER]: line(60, 10, 40, 10), 30: line(60, 10, 40, 10), 31: line(60, 30, 20, 10), 32: line(60, 30, 20, 10) };
const t4 = tipsFor(predictMatch({ red: [TEAM_NUMBER, 30], blue: [31, 32] }, idx4), 'red');
eq(kinds(t4).includes('auto') && t4.find((t) => t.kind === 'auto').title === 'Their auto is stronger', true, 'tips: their auto is stronger');
eq(kinds(t4).includes('endgame'), true, 'tips: endgame worth more than the gap');
eq(tipsFor(null, 'red'), [], 'tips: no prediction');
eq(tipsFor(p, ''), [], 'tips: not our match');
eq(kinds(tipsFor(rough, 'red')).includes('data'), true, 'tips: says when it is a rough guess');
// Names show in tips.
const named = tipsFor(predictMatch({ red: [TEAM_NUMBER, 12], blue: [10, 11] }, idx2), 'red', { names: new Map([[10, 'Byte Force']]) });
eq(named.some((t) => t.text.includes('10 (Byte Force)')), true, 'tips: team names');

// ---------- the official score's parts ----------
const fe = { tournamentLevel: 'QUALIFICATION', matchNumber: 7, scoreRedFinal: 120, scoreRedAuto: 40, scoreRedFoul: 10, scoreBlueFinal: 90, scoreBlueAuto: 30, scoreBlueFoul: 0 };
eq(scoreOf(fe), { label: 'Q7', score: { red: 120, blue: 90, parts: { red: { auto: 40, teleop: 70, foul: 10 }, blue: { auto: 30, teleop: 60, foul: 0 } } } }, 'score: parts from FTC Events');
eq(scoreOf({ ...fe, scoreRedAuto: null }).score, { red: 120, blue: 90 }, 'score: no parts when one is missing');
eq(scoreOf({ ...fe, scoreRedAuto: 500 }).score.parts, undefined, 'score: no parts when they don’t add up');
const det = {
  matchLevel: 'QUALIFICATION',
  matchNumber: 7,
  alliances: [
    { alliance: 'Red', autoPoints: 40, dcPoints: 70, endgameParkPoints: 5, endgamePoints: 20, totalPoints: 120 },
    { alliance: 'Blue', autoPoints: 30, dcPoints: 60, teleopEndGamePoints: 15, totalPoints: 90 },
  ],
};
eq(endgameOf(det), { label: 'Q7', red: 20, blue: 15 }, 'endgame: the biggest endgame total, any spelling');
eq(endgameOf({ matchLevel: 'PLAYOFF', matchSeries: 3, matchNumber: 1, alliances: [{ alliance: 'Red', autoPoints: 3 }] }), { label: 'P3', red: null, blue: null }, 'endgame: none found');
const split = withEndgame(scoreOf(fe).score, endgameOf(det));
eq(split.parts, { red: { auto: 40, teleop: 50, foul: 10, endgame: 20 }, blue: { auto: 30, teleop: 45, foul: 0, endgame: 15 } }, 'endgame: split out of teleop');
eq(withEndgame(scoreOf(fe).score, { red: 999, blue: 5 }).parts.red.endgame, undefined, 'endgame: never more than teleop');
eq(officialOurs(split, 'red'), { auto: 40, teleop: 50, endgame: 20, foul: 10, total: 110, joined: false, result: 'win' }, 'ours: our side, without fouls');
eq(officialOurs(scoreOf(fe).score, 'blue'), { auto: 30, teleop: 60, endgame: 0, foul: 0, total: 90, joined: true, result: 'loss' }, 'ours: endgame joined into teleop');
eq(officialOurs({ red: 5, blue: 5 }, 'red'), null, 'ours: no parts, nothing to log');
eq(officialOurs(split, ''), null, 'ours: not our match');
eq(officialOurs({ red: 50, blue: 50, parts: { red: { auto: 10, teleop: 40, foul: 0 }, blue: { auto: 10, teleop: 40, foul: 0 } } }, 'blue').result, 'tie', 'ours: a tie');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
