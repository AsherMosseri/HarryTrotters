// The new Scout page's own rules, without a page:
//  - one match while it's counted, and exactly what gets saved from it
//    (not answered is never saved as 0 or No),
//  - half-done scouting kept on the device,
//  - back goes one screen back, and the browser's history stays in step,
//  - the pick list's words, its second order and moving teams.
import { checks } from './assert.mjs';
import * as M from '../src/components/scout/matchModel.js';
import * as D from '../src/components/scout/scoutDrafts.js';
import { backSteps } from '../src/components/scout/backSteps.js';
import * as S from '../src/components/scout/pitSave.js';
import * as P from '../src/components/scout/pickText.js';
import { tooSoon } from '../src/components/scout/secondTap.js';
import { TEAM_NUMBER } from '../functions/shared/matches.js';

const { eq, ok, done } = checks();
const start = () => M.emptyMatch({ team: 16236, match: 'Q12', alliance: 'red', event: 'E1', name: 'Gear Goblins' });
const taps = (m, ...ks) => ks.reduce((a, k) => M.tap(a, k), m);

// ---------- counting ----------
let m = start();
eq(M.matchStarted(m), false, 'picking a robot is not scouting it yet');
eq(M.toSave(m).detail, { alliance: 'red' }, 'nothing tapped: nothing claimed, no zeros');
m = taps(m, 'autoPollenHive', 'autoPollenHive', 'autoHiveTips');
ok(M.matchStarted(m), 'one tap and it is worth keeping');
eq(M.toSave(m).detail, { autoPollenHive: 2, autoHiveTips: 1, alliance: 'red' }, 'only auto was counted: TeleOp stays unknown');
m = taps(m, 'teleopPollen');
eq([M.details(m).teleopPollen, M.details(m).teleopNectar, M.details(m).teleopHiveTips], [1, 0, 0], 'a part that was counted has its other counters at 0');
eq(M.counted(m), [[3, 'Pollen'], [0, 'Nectar'], [1, 'Hive tip']], 'what was counted, in words');
eq(M.counted({ ...m, taps: {}, a: {} }), [], 'nothing counted: no zeros');
eq(M.counted({ ...m, exact: false, taps: { autoPollenHive: 2 }, a: {} }), [[2, 'Pollen']], 'only auto was counted: nothing about TeleOp');
eq(M.counted({ ...m, exact: false, taps: { teleopPollen: 2 }, a: { autoLeave: true } }).slice(0, 2), [[2, 'Pollen'], [0, 'Nectar']], 'TeleOp was: no Nectar is an answer');
m = M.undoLast(m);
eq(m.taps, { autoPollenHive: 2, autoHiveTips: 1 }, 'Undo takes the last tap back, and its zero with it');
m = M.undoLast(M.undoLast(M.undoLast(m)));
eq([m.taps, m.log], [{}, []], 'Undo all the way back');
eq(M.undoLast(m), m, 'Undo with nothing left does nothing');
let full = start();
for (let i = 0; i < 60; i++) full = M.tap(full, 'autoPollenHive');
eq([full.taps.autoPollenHive, full.log.length], [40, 40], 'stops at the most there can be, and Undo is not padded');
eq([M.setCount(full, 'autoPollenHive', -3).taps.autoPollenHive, M.setCount(full, 'autoPollenHive', 99).taps.autoPollenHive], [0, 40], 'fixing a number stays in range');

// ---------- left the wall, parked, did nothing ----------
m = M.toggleAuto(start(), 'autoLeave');
eq(M.details(m).autoLeave, true, 'on');
eq('autoLeave' in M.details(M.toggleAuto(m, 'autoLeave')), false, 'off again is not said, never No');
eq(M.undoLast(m).a, {}, 'Undo turns it off');
eq(M.undoLast(M.toggleAuto(m, 'autoLeave')).a, { autoLeave: true }, 'Undo turns it back on');
m = M.answer(m, 'autoDidNothing', true);
eq(m.a, { autoDidNothing: true }, 'did nothing clears left the wall');
eq(M.tap(m, 'autoPollenHive').a, {}, 'scoring in auto clears did nothing');
eq(M.tap(m, 'teleopPollen').a, { autoDidNothing: true }, 'scoring in TeleOp does not');
eq(M.toggleAuto(m, 'autoPark').a, { autoPark: true }, 'so does parking');

// ---------- the answers after ----------
m = M.answer(start(), 'brokeDown', false);
eq(M.details(m).brokeDown, false, 'No is kept when it was tapped');
eq('brokeDown' in M.details(M.answer(m, 'brokeDown', undefined)), false, 'and taken back is unknown');
eq(M.details(M.answer(start(), 'wantPartner', 'Maybe')).wantPartner, 'Maybe', 'want them as a partner');
m = M.rate(M.rate(start(), 'auto', 4), 'drive', 1);
eq(M.toSave(m).entry.ratings, { auto: 4, drive: 1 }, 'only the points that were pulled out');
eq(M.toSave(M.rate(m, 'drive', 0)).entry.ratings, { auto: 4 }, 'pushed back to the middle is not rated');
eq(M.moreAnswered(M.rate({ ...m, note: ' fast ' }, 'auto', 2)), 3, 'how many under Add more: two ratings and a note');
eq(M.toSave({ ...start(), path: { pts: [[1, 2]] } }).detail.path.alliance, 'red', 'a drawing knows its side');

// ---------- a saved match, changed ----------
const saved = M.fromSaved({ team: 9794, match: 'Q3', alliance: 'blue', d: { teleopPollen: 7, brokeDown: false, wantPartner: 'Yes' }, ratings: { auto: 3 }, note: 'ok' });
eq(M.toSave(saved).detail, { teleopPollen: 7, brokeDown: false, wantPartner: 'Yes', alliance: 'blue' }, 'opened and saved: the same, no new zeros');
eq([M.toSave(saved).entry.ratings, M.toSave(saved).entry.note, saved.stage], [{ auto: 3 }, 'ok', 'after'], 'ratings and note too');

// ---------- the clock ----------
const at = (s) => M.clockText(1000, 1000 + s * 1000);
eq([M.clockText(0), at(0), at(29), at(30), at(37), at(38), at(39), at(158), at(500)], ['0:30', '0:30', '0:01', '2:00', '2:00', '2:00', '1:59', '0:00', '0:00'], 'auto, the pickup, TeleOp, and it stops at 0');

// ---------- kept on the device ----------
const box = () => {
  const s = new Map();
  return { getItem: (k) => s.get(k) ?? null, setItem: (k, v) => s.set(k, String(v)), removeItem: (k) => s.delete(k), key: (i) => [...s.keys()][i] ?? null, get length() { return s.size; } };
};
const storage = box();
const T = 1_800_000_000_000;
const DAY = 86400000;
const half = taps(start(), 'autoPollenHive');
D.keepMatch('a', half, { now: T, storage });
eq(D.loadMatch('a', { event: 'E1', now: T + 1, storage })?.taps, { autoPollenHive: 1 }, 'a half counted match comes back');
eq(D.loadMatch('b', { event: 'E1', now: T + 1, storage }), null, 'not for someone else on the same device');
eq(D.loadMatch('a', { event: 'E2', now: T + 1, storage }), null, 'not at another event');
eq(D.loadMatch('a', { event: 'E1', now: T + 5 * DAY, storage }), null, 'not after the meet');
D.keepMatch('a', start(), { now: T, storage });
eq(D.loadMatch('a', { event: 'E1', now: T, storage }), null, 'an empty one is not kept');
D.keepMatch('a', half, { now: T, storage });
D.dropMatch('a', { storage });
eq(D.loadMatch('a', { event: 'E1', now: T, storage }), null, 'thrown away');
D.keepPit('a', { event: 'E1', team: 16236, d: { drivetrain: 'Mecanum' } }, { now: T, storage });
D.keepPit('a', { event: 'E1', team: 9794, d: { note: 'tall' } }, { now: T, storage });
eq([...D.loadPits('a', { event: 'E1', now: T, storage }).keys()].sort((x, y) => x - y), [9794, 16236], 'pits are kept one a team');
D.dropPit('a', { event: 'E1', team: 16236 }, { now: T, storage });
eq([...D.loadPits('a', { event: 'E1', now: T, storage }).keys()], [9794], 'a saved one goes, the other stays');
D.keepPit('a', { event: 'E1', team: 9794, d: { note: ' ', scores: [] } }, { now: T, storage });
eq(D.loadPits('a', { event: 'E1', now: T, storage }).size, 0, 'emptied out again is not kept');
const broken = { getItem: () => '{oops', setItem: () => { throw new Error('full'); }, removeItem() {}, key: () => null, length: 0 };
eq([D.loadMatch('a', { storage: broken }), D.loadPits('a', { storage: broken }).size, D.keepMatch('a', half, { storage: broken })], [null, 0, false], 'a full or broken store never throws');
eq(D.loadMatch('a', { storage: broken })?.team, half.team, 'what it would not take stays while the page is open');
D.dropMatch('a', { storage });
eq(D.loadMatch('a', { storage }), null, 'and goes once it is dropped');
D.keepMatch('a', half, { storage: null });
eq(D.loadMatch('a', { storage: null })?.team, half.team, 'also when there is no store at all');
D.dropMatch('a', { storage });

D.keepPit('a', { event: 'E1', team: 5961, d: { drivetrain: 'Tank' }, base: { id: 'p1' }, gone: [{ path: 'x' }] }, { now: T, storage });
eq(D.loadPit('a', { event: 'E1', team: 5961 }, { now: T, storage }), { d: { drivetrain: 'Tank' }, base: { id: 'p1' }, gone: [{ path: 'x' }] }, 'a kept pit remembers what it started from');
D.keepPit('a', { event: 'E1', team: 5961, d: {} }, { now: T, storage });
eq(D.loadPit('a', { event: 'E1', team: 5961 }, { now: T, storage }), null, 'nothing in it: not kept');
// Nothing is kept for nobody (the owner looking at the app as somebody else),
// and nothing of anyone's is touched.
D.keepMatch('a', half, { now: T, storage });
D.dropMatch('', { storage });
eq([D.keepMatch('', half, { now: T, storage }), D.loadMatch('', { now: T, storage }), D.loadMatch('a', { now: T, storage })?.taps], [false, null, { autoPollenHive: 1 }], 'a preview keeps nothing and drops nothing');

// ---------- a match that comes back ----------
{
  const other = M.tap(M.emptyMatch({ team: 9794, match: 'Q13', event: 'E1' }), 'autoHiveTips');
  D.returnMatch('a', other, 'undo', { storage });
  eq([D.loadMatch('a', { storage }).team, D.asideMatches('a', { storage }).map((x) => [x.team, x.why, x.taps])], [half.team, [[9794, 'undo', { autoHiveTips: 1 }]]], 'next to the one that is there, not over it');
  const [x] = D.asideMatches('a', { storage });
  D.dropAside('a', x.aside, { storage });
  D.dropMatch('a', { storage });
  D.countingNow(true);
  D.returnMatch('a', other, 'undo', { storage });
  eq([D.loadMatch('a', { storage }), D.asideMatches('a', { storage }).length], [null, 1], 'also when the next one has no tap yet');
  D.countingNow(false);
  D.dropAside('a', D.asideMatches('a', { storage })[0].aside, { storage });
  D.returnMatch('a', other, 'undo', { storage });
  eq([D.loadMatch('a', { storage })?.team, D.asideMatches('a', { storage })], [9794, []], 'with nothing open it goes back where it was');
}

// ---------- answers that come back to a pit ----------
{
  const old = { d: { drivetrain: 'Tank', extraNotes: 'Long note', scoresIn: ['Hive'] }, base: { id: 'p1' }, gone: [{ path: 'x' }] };
  eq(S.putBack(null, old), old, 'nothing newer: as they were');
  eq(S.putBack({ d: { scoresIn: [] }, base: null, gone: [] }, old), old, 'nor with nothing answered');
  eq(S.putBack({ d: { drivetrain: 'Swerve', parksAtEnd: false }, base: null, gone: [] }, old), { d: { drivetrain: 'Swerve', extraNotes: 'Long note', scoresIn: ['Hive'], parksAtEnd: false }, base: { id: 'p1' }, gone: [{ path: 'x' }] }, 'newer answers stay, the others fill what is empty');
  const [a, b, c] = ['a', 'b', 'c'].map((x) => ({ path: x, url: x }));
  const base = S.baseOf({ id: 'p', d: { drivetrain: 'Tank', parksAtEnd: true, extraNotes: 'Saved', photos: [a] } });
  const back = (now, was) => S.putBack({ base, gone: [], ...now }, { base, gone: [], ...was });
  eq(back({ d: { drivetrain: 'Tank', parksAtEnd: true, extraNotes: 'Saved', scoresIn: ['Hive'], photos: [a] } }, { d: { drivetrain: 'Swerve', parksAtEnd: true, photos: [a, b] } }).d, { drivetrain: 'Swerve', parksAtEnd: true, photos: [a, b], scoresIn: ['Hive'] }, 'an old change comes back over what was only filled in, one that emptied an answer too');
  eq(back({ d: { extraNotes: '', photos: [c] }, gone: [{ path: 'a' }] }, { d: { drivetrain: 'Tank', parksAtEnd: true, extraNotes: 'Saved', photos: [a] } }), { d: { photos: [c] }, base, gone: [{ path: 'a' }] }, 'what was emptied or taken out since stays out');
  eq(back({ d: { drivetrain: 'Tank', photos: [a] } }, { d: { drivetrain: 'Tank' }, gone: [{ path: 'a' }] }).d.photos, undefined, 'a photo taken out before is out again');
  const emma = { id: 'e', team: 5961, by: 'Emma', d: { drivetrain: 'Tank', extraNotes: 'Hers' } };
  const both = S.putBack({ d: { ...emma.d, scoresIn: ['Garden'] }, base: S.baseOf(emma), gone: [] }, { d: { drivetrain: 'Swerve', extraNotes: 'Mine' }, base: null, gone: [] });
  eq(both, { d: { drivetrain: 'Swerve', extraNotes: 'Mine', scoresIn: ['Garden'] }, base: null, gone: [] }, 'somebody saved this team in between: yours are whole');
  const kept = S.pitSave({ pits: [emma], team: 5961, ...both });
  eq([kept.over, kept.clash], [null, 'new'], 'and are kept next to theirs');
}
{
  const photo = { path: 'scout/1', url: 'u' };
  const went = [];
  const api = (pits) => ({ scoutPitsNow: async () => pits, deleteScoutPhoto: async (p) => went.push(p.path) });
  await S.tossPhotos(api([{ id: 'p', d: { photos: [photo] } }]), 5961, [photo]);
  await S.tossPhotos(api(undefined), 5961, [photo]);
  await S.tossPhotos({ ...api([]), scoutPitsNow: async () => { throw new Error('offline'); } }, 5961, [photo]);
  eq(went, [], 'a photo somebody shows by now stays, and so it does when nobody can say');
  await S.tossPhotos(api([]), 5961, [photo]);
  eq(went, ['scout/1'], 'otherwise it goes');
}

// ---------- saving a pit scout ----------
{
  const ph = (n) => ({ path: `scout/${n}`, url: `https://example.org/${n}` });
  const pit = (id, d, x = {}) => ({ id, team: 5961, event: 'E1', by: 'Emma Novak', byUid: 'emma', at: 10, d, ...x });
  const at = { team: 5961, event: 'E1' };
  const emma = pit('p1', { drivetrain: 'Tank', photos: [ph(1), ph(2)] });
  const base = S.baseOf(emma);
  const name = (n) => n.split(' ')[0];
  let r = S.pitSave({ ...at, pits: [emma], base, d: { ...emma.d, parksAtEnd: true } });
  eq([r.over?.id, r.clash, r.loose], ['p1', '', []], 'nobody touched it: it is changed in place');
  r = S.pitSave({ ...at, pits: [emma], d: { drivetrain: 'Swerve' } });
  eq([r.over, r.clash, r.loose], [null, 'new', []], 'saved by somebody since you started: yours is a new one, and no photo goes');
  eq(S.clashText(r, 'Ana Ruiz', name), 'Emma saved this team while you were writing, so yours is kept next to theirs.', 'and it says so');
  const changed = pit('p1', { drivetrain: 'Mecanum', photos: [ph(1), ph(2)] });
  r = S.pitSave({ ...at, pits: [changed], base, d: { drivetrain: 'Swerve', photos: [ph(1)] }, gone: [S.goneOf(ph(2))] });
  eq([r.over, r.clash, r.loose], [null, 'changed', []], 'changed since: a new one, and a photo theirs still shows stays');
  r = S.pitSave({ ...at, pits: [emma], base, d: { drivetrain: 'Tank', photos: [ph(1)] }, gone: [S.goneOf(ph(2))] });
  eq([r.over?.id, r.d.photos, r.loose.map((p) => p.path)], ['p1', [ph(1)], ['scout/2']], 'a photo you took out goes');
  r = S.pitSave({ ...at, pits: [emma, pit('p2', { photos: [ph(2)] })], base, d: { photos: [ph(1)] }, gone: [S.goneOf(ph(2))] });
  eq(r.loose, [], 'not one another pit scout shows');
  const more = pit('p1', { drivetrain: 'Tank', photos: [ph(1), ph(2), ph(3)] });
  r = S.pitSave({ ...at, pits: [more], base, d: emma.d });
  eq([r.over?.id, r.d.photos.length, r.loose], ['p1', 3, []], 'a photo somebody added meanwhile stays, and is no clash');
  r = S.pitSave({ ...at, pits: [], base, d: emma.d });
  eq([r.over, r.clash, r.d.photos], [null, '', undefined], 'deleted meanwhile: a new one, without the photos that went with it');
  r = S.pitSave({ ...at, pits: [], base, d: emma.d, gone: [S.goneOf(ph(9))], sure: false });
  eq([r.over, r.d.photos.length, r.loose], [null, 2, []], 'what is saved is not known yet: nothing is changed or deleted');
  r = S.pitSave({ ...at, pits: [emma], base, d: { drivetrain: 'Swerve' }, mayEdit: () => false });
  eq([r.over, r.clash], [null, ''], 'not yours to change: yours is its own');
  eq(S.pitPatch({ drivetrain: 'Tank', parksAtEnd: true, photos: [ph(1)] }, { drivetrain: 'Tank', endgameFlowers: false, photos: [ph(2)] }), { set: { endgameFlowers: false }, unset: ['parksAtEnd'], add: [ph(2)], take: [ph(1)] }, 'only what changed is sent');
  eq(S.loosePhotos([ph(1), ph(2)], [emma, pit('p2', { photos: [ph(1)] })], 'p1').map((p) => p.path), ['scout/2'], 'deleting one keeps the photos another one shows');
}

// ---------- a match scouted before 4.0, changed here ----------
{
  const old = M.fromSaved({ team: 9773, match: 'Q3', tags: ['brokeDown', 'penalties', 'autoScores', 'fastCycles'] });
  eq([old.a.brokeDown, old.a.lotsOfFouls], [true, true], 'its tags are filled in as answers');
  eq(M.tagsAfter(['brokeDown', 'penalties', 'autoScores', 'fastCycles'], M.toSave(old).detail).sort(), ['autoScores', 'brokeDown', 'fastCycles', 'penalties'], 'and saved again just as they were');
  eq(M.tagsAfter(['brokeDown', 'autoScores'], M.toSave(M.answer(old, 'brokeDown', false)).detail).sort(), ['autoScores', 'penalties'], 'No takes the tag off');
  eq(M.tagsAfter(['autoScores'], { autoDidNothing: true, autoPollenHive: 0, autoHiveTips: 0 }), [], 'auto counted after all: that says it');
}

// ---------- back ----------
function browser() {
  const stack = [{ app: 1 }];
  let i = 0;
  let heard = () => {};
  const jobs = [];
  const history = {
    get state() { return stack[i]; },
    pushState(s) { stack.splice(i + 1); stack.push(s); i++; },
    replaceState(s) { stack[i] = s; },
    go(n) { jobs.push(() => { const j = Math.max(0, Math.min(stack.length - 1, i + n)); if (j !== i) { i = j; heard(); } }); },
  };
  const steps = backSteps({ history, listen: (f) => (heard = f), later: (f) => jobs.push(f) });
  const settle = () => { for (let n = 0; jobs.length && n < 200; n++) jobs.shift()(); };
  return { steps, settle, history, swipe: (n = 1) => { history.go(-n); settle(); }, at: () => i };
}
{
  const b = browser();
  const closed = [];
  let offTeams;
  let offTeam;
  offTeams = b.steps.add({ back: () => { closed.push('teams'); offTeams(); } });
  b.settle();
  offTeam = b.steps.add({ back: () => { closed.push('team'); offTeam(); } });
  b.settle();
  eq([b.at(), b.history.state.app], [2, 1], 'two screens open, two steps, and the app’s own mark stays');
  b.swipe();
  eq([closed, b.at()], [['team'], 1], 'back closes only the top one');
  b.swipe();
  eq([closed, b.at(), b.steps.size()], [['team', 'teams'], 0, 0], 'then the next');
  const off = b.steps.add({ back() {} });
  b.settle();
  off();
  b.settle();
  eq(b.at(), 0, 'the Back button on the screen takes its step out');
  const one = b.steps.add({ back() {} });
  b.settle();
  one();
  const two = b.steps.add({ back() {} });
  b.settle();
  eq(b.at(), 1, 'one closing as another opens is still one step');
  b.swipe();
  eq(b.at(), 1, 'something that stays open gets its step back');
  two();
  b.settle();
  eq(b.at(), 0, 'leaving Scout leaves nothing behind');
}
{
  // A slow phone: the step back lands after we've stopped waiting for it.
  const stack = [{ page: 'before the app' }, { app: 1 }];
  let i = 1;
  let heard;
  const soon = [];
  const late = [];
  const history = {
    get state() { return stack[i]; },
    pushState(s) { stack.splice(i + 1); stack.push(s); i++; },
    replaceState(s) { stack[i] = s; },
    go(n) { late.push(() => { i = Math.max(0, i + n); heard(); }); },
  };
  const steps = backSteps({ history, listen: (f) => (heard = f), later: (f) => soon.push(f) });
  const run = (q) => { for (let n = 0; q.length && n < 50; n++) q.shift()(); };
  const off = steps.add({ back() {} });
  run(soon);
  off();
  run(soon);
  eq(late.length, 1, 'a slow step back is asked for once');
  run(late);
  run(soon);
  eq([i, stack[i].app], [1, 1], 'and never goes on out of the app');
}

// ---------- the pick list's words ----------
const stats = (x = {}) => ({ n: 3, want: {}, broke: { yes: 0, of: 0 }, parked: { yes: 0, of: 0 }, avg: {}, usual: {}, est: {}, ...x });
const row = (number, s, rank) => ({ number, rank, info: { stats: s } });
eq(P.whyText(row(1, stats({ avg: { tips: 2 }, parked: { yes: 3, of: 3 }, want: { Yes: 2 } }))), 'Tips the Hive 2 times a match, parked every time. 2 scouts want them.', 'a plain reason');
eq(P.whyText(row(1, stats({ avg: { tips: 1 }, broke: { yes: 1, of: 3 }, parked: { yes: 1, of: 3 } }))), 'Broke down in 1 of 3 matches, tips the Hive once a match.', 'breaking down comes first');
eq(P.whyText({ number: 1, rank: { rank: 4 } }), 'Nobody has watched them yet. Officially #4.', 'nobody watched them');
eq(P.whyText({ number: 1, sum: { n: 2 } }), 'No counts yet, only ratings.', 'only old ratings');
eq([P.officially({ rank: 2, wins: 3, losses: 1 }), P.officially({ rank: 11 }), P.officially({ rank: 23, wins: 0, losses: 2, ties: 1 }), P.officially({ rank: 101 }), P.officially(null)], ['Ranked 2nd, won 3, lost 1', 'Ranked 11th', 'Ranked 23rd, won 0, lost 2, tied 1', 'Ranked 101st', ''], 'the official standing');
const rows = [
  row(10, stats({ est: { total: 30 } })),
  row(11, stats({ est: { total: 30 }, want: { Yes: 1 } })),
  row(12, stats({ est: { total: 40 }, broke: { yes: 2, of: 2 } })),
  row(13, null, { rank: 1 }),
  row(14, null),
  row(TEAM_NUMBER, stats({ est: { total: 99 } })),
];
eq(P.countedOrder(rows), [11, 10, 12, 13, 14], 'by what scouts counted: wanted up, broken down, unwatched last by rank, never us');
const marks = { dont: [3], taken: [5] };
const order = [1, 2, 3, 4, 5, 6];
eq(P.tableOrder(order, marks), { open: [1, 2, 4, 6], gone: [3, 5] }, 'still there, and gone');
eq(P.moveOpen(order, 4, -1, marks), [1, 4, 3, 2, 5, 6], 'up one, over the gone one, which keeps its place');
eq([P.moveOpen(order, 1, -1, marks), P.moveOpen(order, 6, 1, marks), P.moveOpen(order, 3, 1, marks)], [order, order, order], 'the ends and the gone ones stay');
eq(P.putOpen(order, [6, 4, 2, 1], marks), [6, 4, 3, 2, 5, 1], 'dragged into a new order');

// ---------- a second tap that came too soon ----------
const second = (x) => tooSoon({ now: 100, until: 500, last: { x: 200, y: 800 }, x: 204, y: 803, on: false, ...x });
eq([second(), second({ x: 230, y: 770 }), second({ x: 40, y: 500 }), second({ x: 40, y: 500, on: true })], [true, true, false, true], 'the same place, or a guarded button');
eq([second({ now: 500 }), second({ now: 501, on: true }), second({ last: null })], [false, false, false], 'later, or with nothing before it, it counts');
done();
