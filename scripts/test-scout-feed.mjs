// The partner API's checks (functions/shared/scoutFeed.js): a call's body,
// field by field; our doc id for their entry; their star ratings on our 1-5;
// the per-key limits; the docs (docs/scout-api.md is the same text as the
// app's Copy the docs, with YOUR_KEY and never a real key).
// Run: node scripts/test-scout-feed.mjs
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checks } from './assert.mjs';
import * as F from '../functions/shared/scoutFeed.js';

const { eq, ok, done } = checks();
const NOW = Date.UTC(2027, 0, 16, 15, 30, 10);
const v = (entries) => F.validateFeed({ entries }, NOW);
const one = (e) => v([{ id: 'a1', team: 16759, ...e }]);

// ---------- keys ----------
const key = `htk_${'A'.repeat(43)}`;
ok(F.keyLooksRight(key), 'a key: htk_ and 43 URL-safe characters');
ok(!F.keyLooksRight('htk_short'), 'too short');
ok(!F.keyLooksRight(`xyz_${'A'.repeat(43)}`), 'wrong prefix');
eq(F.bearerKey(`Bearer ${key}`), key, 'the key from the header');
eq(F.bearerKey(`bearer   ${key} `), key, 'any case, spaces');
eq(F.bearerKey(key), '', 'no Bearer');
eq(F.bearerKey(undefined), '', 'no header');
eq(F.partnerIdOf('  Stallyn Scout! '), 'stallyn-scout', 'partner id from the name');
eq(F.cleanPartnerName(`  ${'x'.repeat(60)}`).length, 40, 'names capped');

// ---------- ids ----------
const digest = (s) => createHash('sha256').update(String(s)).digest('hex');
const id1 = F.importDocId('stallyn-scout', digest('match-1842'));
eq(id1, F.importDocId('stallyn-scout', digest('match-1842')), 'the same entry always gets the same doc');
ok(id1 !== F.importDocId('stallyn-scout', digest('match-1843')), 'another entry, another doc');
ok(id1 !== F.importDocId('other', digest('match-1842')), 'another partner, another doc');
ok(/^stallyn-scout__[0-9a-f]{32}$/.test(id1), 'a safe doc id', id1);

// ---------- the body ----------
eq(F.validateFeed(null).status, 400, 'no body');
eq(F.validateFeed({ entries: 'x' }).status, 400, 'entries not a list');
eq(F.validateFeed({ entries: [] }).status, 400, 'empty list');
eq(F.validateFeed({ entries: Array.from({ length: 101 }, (_, i) => ({ id: `e${i}`, team: 1 })) }).status, 413, '101 entries: too many');
eq(F.validateFeed({ entries: Array.from({ length: 100 }, (_, i) => ({ id: `e${i}`, team: 1 })) }).entries.length, 100, '100 entries are fine');

const full = one({
  kind: 'match',
  event: 'League Meet 3',
  matchNumber: 14,
  alliance: 'Red',
  scouterName: '  Scout   A ',
  scouterTeam: 32313,
  approved: true,
  at: '2027-01-16T10:42:00Z',
  autoLeave: 'Yes',
  autoPark: false,
  autoPollenHive: 3,
  autoHiveTips: 0,
  teleopPollen: 11,
  teleopNectar: 2,
  teleopHiveTips: 1,
  scoringRating: 'ok',
  doesNectar: 'No',
  defense: 'Heavy',
  endgamePark: true,
  problems: ['Lots Of Fouls'],
  note: 'Fast.',
  unknownField: { deep: true },
});
eq(full.error, undefined, 'a full match entry passes');
const e = full.entries[0];
eq(e.event, 'USFLFNM3', 'meet name → event code');
eq(e.eventName, 'League Meet 3', 'their name kept');
eq(e.match, 'Q14', 'match number → Q14');
eq(e.alliance, 'red', 'alliance');
eq(e.scouter, 'Scout A', 'scout name trimmed');
eq(e.at, Date.UTC(2027, 0, 16, 10, 42), 'ISO time');
eq(e.d, { autoPollenHive: 3, autoHiveTips: 0, teleopPollen: 11, teleopNectar: 2, teleopHiveTips: 1, autoLeave: true, autoPark: false, doesNectar: false, endgamePark: true, brokeDown: false, lotsOfFouls: true, scoringRating: 'OK', defense: 'Heavy' }, 'match fields: Yes/No, exact choices, problems');
ok(!('unknownField' in e), 'unknown fields ignored');

const bad = (entry, field, msg) => {
  const r = one(entry);
  ok(r.status === 400 && r.error.includes(field), msg, r);
};
bad({ teleopPollen: 2.5 }, 'entries[0].teleopPollen', 'a fraction is turned away');
bad({ teleopPollen: -1 }, 'teleopPollen', 'below 0');
bad({ teleopPollen: 100 }, 'teleopPollen', 'over the cap');
bad({ teleopPollen: '5' }, 'teleopPollen', 'a counter must be a number');
bad({ scoringRating: 'Great' }, 'scoringRating', 'not one of the choices');
bad({ autoLeave: 'maybe' }, 'autoLeave', 'not yes or no');
bad({ team: 0 }, 'team', 'team 0');
bad({ team: 100000 }, 'team', 'team too big');
bad({ team: null }, 'team', 'team missing');
bad({ id: '' }, 'id', 'id missing');
bad({ id: { x: 1 } }, 'id', 'id an object');
bad({ alliance: 'Green' }, 'alliance', 'alliance');
bad({ kind: 'meme' }, 'kind', 'unknown kind');
bad({ at: 'yesterday' }, '.at', 'a time that isn’t one');
bad({ at: NOW + 3 * 86400000 }, '.at', 'a time in the future');
bad({ photoUrl: 'http://x.example/p.jpg' }, 'photoUrl', 'links must be https');
bad({ photoUrl: 'javascript:alert(1)' }, 'photoUrl', 'no script links');
bad({ ratings: { auto: 11 } }, 'ratings.auto', 'a rating over 10');
bad({ ratingScale: 7 }, 'ratingScale', 'scale 5 or 10 only');
bad({ extra: { a: { b: 1 } } }, 'extra.a', 'extra is flat');
bad({ extra: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, i])) }, 'extra', 'extra: at most 40 fields');
bad({ tags: Array(13).fill('x') }, 'tags', 'at most 12 tags');
bad({ path: [[0.1, 0.2], [2000, 3]] }, 'path[1]', 'a point off the field');
bad({ problems: ['Sneezed'] }, 'problems[0]', 'an unknown problem');
eq(v([{ id: 'x', team: 1 }, { id: 'x', team: 2 }]).error, 'entries[1].id: "x" is in this call twice', 'the same id twice in one call');
eq(v([{ id: 'a', team: 1 }, { id: 'b', team: 'abc' }]).status, 400, 'one bad entry turns the whole call away');

eq(one({ team: '16759' }).entries[0].team, 16759, 'team as digits text');
eq(one({ matchNumber: 'p3' }).entries[0].match, 'P3', 'a playoff match as text');
eq(one({ at: 1800000000 }).entries[0].at, 1800000000000, 'seconds are read as seconds');
eq(one({ note: 'x'.repeat(2000) }).entries[0].note.length, 1000, 'long text is capped');
eq(one({ reviewStatus: 'Not used' }).entries[0].approved, false, 'Not used');
eq(one({ reviewStatus: 'Pending' }).entries[0].approved, undefined, 'Pending: no mark');
eq(v([{ id: 'gone', deleted: true }]).entries[0], { id: 'gone', deleted: true }, 'a delete needs only the id');
eq(one({ event: 'usflfnm2' }).entries[0].event, 'USFLFNM2', 'an event code as sent');
eq(one({ event: 'League Tournament' }).entries[0].event, 'USFLFNLT', 'the tournament');
eq(one({ event: 'Pre-season / Other' }).entries[0].event, '', 'no code for other events');

// Pit: Scores in is a list; their Auto is one answer (a list is fine too).
const pit = one({ kind: 'pit', drivetrain: 'mecanum', scoresIn: ['Flower', 'Hive'], autoCapabilities: 'Leave / Park', parksAtEnd: 'Yes', endgameFlowers: false, extraNotes: 'New intake' }).entries[0];
eq(pit.pit, { drivetrain: 'Mecanum', scoresIn: ['Hive', 'Flower'], autoCapabilities: ['Leave / Park'], parksAtEnd: true, endgameFlowers: false, extraNotes: 'New intake' }, 'pit fields');
eq(one({ kind: 'pit', scoresIn: 'Hive', autoCapabilities: ['Launches', 'Tips Hive'] }).entries[0].pit, { scoresIn: ['Hive'], autoCapabilities: ['Launches', 'Tips Hive'] }, 'one as text, several as a list');
bad({ drivetrain: 'Hover' }, 'drivetrain', 'unknown drive');

// Photo, video, auto path.
const ph = one({ kind: 'photo', photoUrl: 'https://cdn.example.org/p.jpg' }).entries[0];
eq(ph.photos, ['https://cdn.example.org/p.jpg'], 'a photo link');
const vid = one({ kind: 'video', videoUrl: 'https://cdn.example.org/v.mp4', part: 'teleop', caption: 'Cycle', matchNumber: 4 }).entries[0];
eq([vid.videoUrl, vid.part, vid.caption, vid.match], ['https://cdn.example.org/v.mp4', 'TeleOp', 'Cycle', 'Q4'], 'a video');
const auto = one({ kind: 'auto', alliance: 'Blue Alliance', pathMode: 'Tap Key Poses', poses: [{ x: 120 / 144, y: 135 / 144 }, [104 / 144, 114 / 144]], name: 'Near side' }).entries[0];
eq(auto.path, { alliance: 'blue', start: 'rear', pts: [24, 9, 40, 30], marks: [], mode: 'Tap Key Poses' }, 'poses as shares of the field, blue turned to the red side');
eq(one({ kind: 'auto', alliance: 'Both Sides', path: [[24, 9], [30, 40]] }).entries[0].path.both, true, 'both sides kept');
const longPath = one({ kind: 'auto', path: Array.from({ length: 300 }, (_, i) => [10 + (i % 50), 20 + Math.floor(i / 50)]) }).entries[0];
ok(longPath.path.pts.length <= 160, 'a long path is thinned to 80 points');

// ---------- ratings ----------
eq(F.ratingTo5(4), 4, '1-5 stays');
eq(F.ratingTo5(8), 4, 'over 5: out of 10, halved');
eq(F.ratingTo5(3, 10), 1.5, 'scale 10');
eq(F.ratingTo5(0), null, '0 is no rating');
eq(F.ratingTo5('4'), null, 'text is no rating');
eq(F.partnerRatings({ ratingAuto: 5, ratingTeleop: 3, ratingReliable: 4 }), { auto: 5, teleop: 3, reliability: 4 }, 'their stars → our Auto, TeleOp, Reliability (nothing made up)');
eq(F.partnerRatings({ ratings: { drive: 6 }, ratingScale: 10 }), { drive: 3 }, 'our rows by name, scale 10');
eq(one({ kind: 'rating', ratingAuto: 4.5 }).entries[0].ratings, { auto: 4.5 }, 'a half star kept');

// ---------- limits ----------
let use = {};
for (let i = 0; i < 60; i++) {
  const r = F.rateCheck(use, NOW + i * 100, 1);
  if (!r.ok) break;
  use = r.use;
}
eq(use.calls, 60, '60 calls in a minute are fine');
const over = F.rateCheck(use, NOW + 6100, 1);
eq(over.ok, false, 'the 61st is turned away');
eq(over.retryAfter, 60 - 16, 'Retry-After: till the next minute');
eq(F.rateCheck(use, NOW + 60000, 1).ok, true, 'a new minute starts over');
eq(F.rateCheck({ day: '2027-01-16', entries: 4950 }, NOW, 50).ok, true, 'exactly 5,000 a day');
const day = F.rateCheck({ day: '2027-01-16', entries: 4950 }, NOW, 51);
eq(day.ok, false, '5,001 is too many');
ok(day.error.includes('50 left'), 'says how many are left', day.error);
eq(day.retryAfter, Math.ceil((Date.UTC(2027, 0, 17) - NOW) / 1000), 'until midnight UTC');
eq(F.rateCheck({ day: '2027-01-15', entries: 5000 }, NOW, 100).ok, true, 'a new day starts over');
eq(F.rateCheck({}, NOW, 3).use, { minute: Math.floor(NOW / 60000), calls: 1, day: '2027-01-16', entries: 3 }, 'counters after a first call');

// ---------- the doc we keep ----------
eq(F.importDoc({ id: 'x', kind: 'note', team: 5, note: 'hi' }, { partner: 'Stallyn Scout', partnerId: 'stallyn-scout', now: NOW }), { kind: 'note', team: 5, note: 'hi', srcId: 'x', partner: 'Stallyn Scout', partnerId: 'stallyn-scout', receivedAt: NOW, at: NOW }, 'the stored doc');

// ---------- the docs ----------
const url = F.feedUrl('ftc-32313-tasks');
eq(url, 'https://us-central1-ftc-32313-tasks.cloudfunctions.net/scoutFeed', 'the endpoint');
const docs = F.feedDocs({ url });
ok(docs.includes('Authorization: Bearer YOUR_KEY') && !/htk_[A-Za-z0-9_-]{20,}/.test(docs), 'the docs use YOUR_KEY, never a real key');
for (const k of ['autoLeave', 'autoPark', 'autoPollenHive', 'autoHiveTips', 'autoDidNothing', 'teleopPollen', 'teleopNectar', 'teleopHiveTips', 'scoringRating', 'doesNectar', 'defense', 'endgamePark', 'problems', 'drivetrain', 'scoresIn', 'autoCapabilities', 'parksAtEnd', 'endgameFlowers', 'extraNotes', 'ratingAuto', 'ratingTeleop', 'ratingReliable', 'videoUrl', 'poses', 'scouterTeam', 'approved'])
  ok(docs.includes(`\`${k}\``), `the docs list ${k}`);
// The JSON examples in the docs pass our own checks.
const blocks = [...docs.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
eq(blocks.length, 3, 'a match and a pit example to send, and an answer from reading ours');
for (const b of blocks) eq(F.validateFeed(b, NOW).error, undefined, `the ${b.entries[0].kind} example is valid (what we send passes our own checks too)`);
ok(docs.includes('## Reading our scouting') && docs.includes('/scoutExport'), 'the docs have the reading section and its address');
ok(!/never sent/.test(docs), 'the example answer leaves out notes and photo files');
const repo = readFileSync(new URL('../docs/scout-api.md', import.meta.url), 'utf8');
eq(repo, docs, 'docs/scout-api.md is the same text as the app’s Copy the docs');

done();
