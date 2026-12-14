// Scout 2.0 (functions/shared/scout2.js): what a scouted match is worth per
// phase, a team's averages, the old screens' tags, pit answers, and auto
// paths (smoothing, thinning, turning a blue path around, start spots).
// Run: node scripts/test-scout2.mjs
import { checks } from './assert.mjs';
import * as S from '../functions/shared/scout2.js';
import { AUTO } from '../functions/shared/autoPath.js';

const { eq, ok, done } = checks();

// ---------- a match ----------
eq(S.cleanMatch({ autoPollenHive: 3.4, teleopPollen: 500, autoLeave: 'yes', scoringRating: 'OK', defense: 'heavy', junk: 1 }), { autoPollenHive: 3, teleopPollen: 99, scoringRating: 'OK' }, 'counters whole and capped; only real true/false and exact choices');
eq(S.cleanMatch({ autoLeave: true, scoringRating: 'Strong', defense: 'Heavy' }), { autoLeave: true, scoringRating: 'Strong', defense: 'Heavy' }, 'exact choices kept');
eq(S.cleanMatch({ autoDidNothing: true, autoLeave: true, autoHiveTips: 2 }), { autoHiveTips: 0, autoDidNothing: true, autoLeave: false, autoPark: false, autoPollenHive: 0 }, 'did nothing clears the other auto answers');
eq(S.cleanMatch({ teleopNectar: 2 }).doesNectar, true, 'Nectar scored means it does Nectar');
eq(S.cleanMatch({ teleopNectar: 2, doesNectar: false }).doesNectar, false, 'an answer given stays');
eq(S.cleanMatch({ teleopPollen: -4 }).teleopPollen, 0, 'never below 0');

eq(S.estimate({}), { auto: 0, teleop: 0, endgame: 0, total: 0 }, 'nothing is worth 0');
eq(S.estimate({ autoLeave: true, autoPark: true, autoHiveTips: 1, teleopHiveTips: 2, endgamePark: true, teleopPollen: 30 }), { auto: 28, teleop: 40, endgame: 5, total: 73 }, 'LEAVE 3 + PARK 5 + tip 20; TeleOp tips 20; end PARK 5; Pollen not guessed');
eq(S.estimate({ autoLeave: true, autoPark: true }).auto, 8, 'leave + park is 8 (their example)');

eq(S.tagsFromMatch({ autoPollenHive: 2, brokeDown: true, lotsOfFouls: true }), ['autoScores', 'brokeDown', 'penalties'], 'tags for the old screens');
eq(S.tagsFromMatch({ autoPollenHive: 0 }), [], 'no tags from nothing');

eq(S.matchLine({ autoLeave: true, autoPollenHive: 3, teleopPollen: 11, scoringRating: 'OK', defense: 'Heavy', endgamePark: true }), 'Auto: left, 3 shot · 11 Pollen · Scoring: OK · Defense: Heavy · Parked: Yes', 'a match in one line');
eq(S.matchLine({ autoDidNothing: true, teleopPollen: 2 }), 'Auto: nothing · 2 Pollen', 'did nothing');

// ---------- a team's averages ----------
const st = S.matchStats([
  { d: { autoLeave: true, autoPark: true, autoPollenHive: 4, autoHiveTips: 1, teleopPollen: 10, teleopHiveTips: 1, endgamePark: true, scoringRating: 'Strong', defense: 'None', brokeDown: false } },
  { d: { autoLeave: false, teleopPollen: 6, teleopNectar: 2, endgamePark: false, scoringRating: 'OK', defense: 'Some', brokeDown: true, lotsOfFouls: true } },
  { d: { autoLeave: true, teleopPollen: 8, scoringRating: 'Strong' } },
  { d: {} },
]);
eq(st.n, 3, 'empty matches don’t count');
eq(st.est.auto, (28 + 0 + 3) / 3, 'average auto points');
eq(st.est.teleop, 20 / 3, 'average TeleOp points');
eq(st.est.endgame, 5 / 3, 'average endgame points');
eq(st.est.total, (53 + 0 + 3) / 3, 'average estimate');
eq(st.avg.teleopPollen, 8, 'average Pollen in TeleOp');
eq(st.avg.autoPollenHive, 4, 'only matches that counted it');
eq(st.avg.pollen, (14 + 6 + 8) / 3, 'Pollen per match, auto and TeleOp');
eq(st.avg.tips, 2, 'Hive tips per match, auto and TeleOp (matches that counted tips)');
ok(Math.abs(st.pct.autoLeave - 66.667) < 0.01, '% left the wall');
eq(st.pct.endgamePark, 50, '% parked at the end, of those answered');
eq(st.pct.doesNectar, 100, 'Nectar scored means does Nectar');
eq(st.usual.scoringRating, 'Strong', 'the usual scoring answer');
eq(st.usual.defense, 'Some', 'a tie goes to the stronger answer');
eq(st.problems, { brokeDown: 1, lotsOfFouls: 1 }, 'problems seen');
eq(S.matchStats([]).est.total, null, 'no matches: no average');

// ---------- pit ----------
eq(S.cleanPit({ drivetrain: 'Mecanum', scoresIn: ['Flower', 'Hive', 'Hive', 'Moon'], autoCapabilities: ['None', 'Launches'], parksAtEnd: false, extraNotes: '  new   intake ' }), {
  drivetrain: 'Mecanum',
  scoresIn: ['Hive', 'Flower'],
  autoCapabilities: ['Launches'],
  parksAtEnd: false,
  extraNotes: 'new intake',
}, 'pit answers: lists in order, None drops when something else is picked');
eq(S.cleanPit({ autoCapabilities: 'Tips Hive' }).autoCapabilities, ['Tips Hive'], 'a single auto answer becomes a list');
eq(S.cleanPit({ autoCapabilities: ['None'] }).autoCapabilities, ['None'], 'None alone stays');
eq(S.pitAnswered({ drivetrain: 'Tank', parksAtEnd: false }), 2, 'answered count (false is an answer)');
eq(S.cleanPit({ photos: [{ url: 'a' }, { url: 'b' }, { url: 'c' }, { url: 'd' }, { url: 'e' }, {}] }).photos.length, 4, 'at most 4 photos');

// ---------- paths ----------
const line = Array.from({ length: 50 }, (_, i) => [10 + i, 20 + (i % 2 ? 0.4 : -0.4)]);
const tidy = S.tidyStroke(line);
ok(tidy.length <= 4, 'a wobbly straight line becomes a few points', tidy);
eq(tidy[0], [10, 20], 'smoothing keeps the start');
eq(tidy.at(-1), [59, 20], 'and the end');
const corner = [...Array.from({ length: 20 }, (_, i) => [10 + i, 10]), ...Array.from({ length: 20 }, (_, i) => [30, 10 + i])];
const sm = S.smoothPath(corner, 2);
ok(sm.length > corner.length, 'smoothing adds points that cut the corner');
ok(!sm.some(([x, y]) => x === 30 && y === 10), 'the sharp corner is rounded');
const zig = Array.from({ length: 400 }, (_, i) => [5 + (i % 40) * 3, 5 + Math.floor(i / 40) * 12]);
ok(S.tidyStroke(zig).length <= S.PATH_MAX_POINTS, 'a long stroke is thinned to the limit');
eq(S.simplifyPath([[0, 0], [5, 0.5], [10, 0]], 1), [[0, 0], [10, 0]], 'nearly straight: middle dropped');
eq(S.simplifyPath([[0, 0], [5, 5], [10, 0]], 1), [[0, 0], [5, 5], [10, 0]], 'a real turn stays');

eq(S.mirrorPoint([24, 9]), [120, 135], 'turned around: red rear-wall start ↔ blue');
eq(S.mirrorPath(S.mirrorPath([[1, 2], [3, 4]])), [[1, 2], [3, 4]], 'turning twice gives it back');
const blueStarts = S.startsFor('blue');
eq(blueStarts.map((s) => [s.x, s.y]), AUTO.starts.map((s) => [144 - s.x, 144 - s.y]), 'blue’s starts are red’s turned around');
eq(S.startNear([26, 11]), 'rear', 'nearest start spot');
eq(S.startNear([120, 136], 'blue'), 'rear', 'blue start spot');
eq(S.startNear([70, 70]), null, 'nowhere near a start');

eq(S.flatPts([[1, 2], [3, 4]]), [1, 2, 3, 4], 'flat for Firestore');
eq(S.pairPts([1, 2, 3, 4, 5]), [[1, 2], [3, 4]], 'and back (an odd one left out)');

const red = S.cleanScoutPath({ alliance: 'red', points: [[24, 9], [40.4, 30.6], [8, 30]], marks: [{ x: 40, y: 30, k: 'score' }, { x: 1, y: 1, k: 'dance' }] });
eq(red, { alliance: 'red', start: 'rear', pts: [24, 9, 40, 31, 8, 30], marks: [{ x: 40, y: 30, k: 'score' }] }, 'a red path: whole inches, start found, unknown marks dropped');
const blue = S.cleanScoutPath({ alliance: 'blue', points: [[120, 135], [104, 114]], marks: [{ x: 104, y: 114, k: 'park' }] });
eq(blue, { alliance: 'blue', start: 'rear', pts: [24, 9, 40, 30], marks: [{ x: 40, y: 30, k: 'park' }] }, 'a blue path is kept from the red side');
eq(S.cleanScoutPath({ alliance: 'red', points: [] }), null, 'nothing drawn');
eq(S.cleanScoutPath({ alliance: 'red', points: [[500, -3]] }).pts, [144, 0], 'kept on the field');

eq(S.startCounts([{ start: 'rear' }, { start: 'wall' }, { start: 'rear' }, {}]), [
  { id: 'rear', label: 'Rear wall', n: 2 },
  { id: 'wall', label: 'Alliance wall', n: 1 },
], 'start spots, most used first');

eq(S.pointAlong([[0, 0], [10, 0], [10, 10]], 0.5), [10, 0], 'halfway along');
eq(S.pointAlong([[0, 0], [10, 0], [10, 10]], 1), [10, 10], 'the end');
eq(S.pointAlong([[0, 0], [10, 0]], 0.25), [2.5, 0], 'a quarter');

// ---------- still needed ----------
eq(S.stillNeeded([3, 1, 2, 4], [{ team: 1, d: { photos: [{ url: 'x' }] } }, { team: 2, d: {} }], [{ team: 3 }]), [
  { number: 2, pit: true, photo: false },
  { number: 3, pit: false, photo: true },
  { number: 4, pit: false, photo: false },
], 'who still needs a pit scout or a photo');

// ---------- counts that follow Ours / Partner / All ----------
{
  const looks = [
    { src: 'ours' },
    { src: 'ours' },
    { src: 'partner', approved: true },
    { src: 'partner' },
    { src: 'partner', approved: false },
  ];
  eq([S.scoutedIn(looks, 'ours'), S.scoutedIn(looks, 'partner'), S.scoutedIn(looks, 'all'), S.scoutedIn(looks)], [2, 2, 4, 4], 'scouted counts follow the source; a turned-down partner entry never counts');
  eq(S.scoutedIn([], 'partner'), 0, 'none is 0');
  eq(S.scoutedIn(looks, 'ours') + S.scoutedIn(looks, 'partner'), S.scoutedIn(looks, 'all'), 'Ours plus Partner is All');
}

done();
