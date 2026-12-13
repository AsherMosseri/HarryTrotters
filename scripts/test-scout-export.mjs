// Reading our scouting (functions/shared/scoutExport.js): what a key may
// read per its settings, the owner's changes, the "Shared with" line, the
// read limits, the query and cursor, our docs in the send format (and that
// they pass our own send checks and come back the same), paging and the ids
// for deletions.
// Run: node scripts/test-scout-export.mjs
import { checks } from './assert.mjs';
import * as X from '../functions/shared/scoutExport.js';
import { validateFeed } from '../functions/shared/scoutFeed.js';
import { pairPts } from '../functions/shared/scout2.js';

const { eq, ok, done } = checks();
const NOW = Date.UTC(2027, 0, 16, 15, 30, 10);
const ALL = { matches: true, pit: true, photos: true, autos: true };
const NONE = { matches: false, pit: false, photos: false, autos: false };

// ---------- a key's settings ----------
eq(X.readSettings({}), { canRead: false, share: { matches: true, pit: false, photos: false, autos: false } }, 'an old key: send only');
eq(X.readSettings({ canRead: true }).share.matches, true, 'reading on: matches by default');
eq(X.readSettings({ canRead: true, revoked: true }).canRead, false, 'a revoked key reads nothing');
eq(X.readSettings({ canRead: 'yes' }).canRead, false, 'only true turns reading on');
eq(X.readSettings({ canRead: true, share: { photos: true } }).share.photos, false, 'photos need pit scouting');
eq(X.readSettings({ canRead: true, share: { pit: true, photos: true, matches: false } }).share, { matches: false, pit: true, photos: true, autos: false }, 'as ticked');

eq(X.shareChange({}, { canRead: true }), { canRead: true, share: { matches: true, pit: false, photos: false, autos: false } }, 'turning reading on');
eq(X.shareChange({ canRead: true, share: { matches: true } }, { share: { pit: true, photos: true } }).share, { matches: true, pit: true, photos: true, autos: false }, 'a change keeps the rest');
eq(X.shareChange({ canRead: true, share: { pit: true, photos: true } }, { share: { pit: false } }).share.photos, false, 'pit off takes photos with it');
eq(X.shareChange({ canRead: true }, { canRead: false }).canRead, false, 'reading off');
ok(!!X.shareChange({}, { canRead: 1 }).error, 'canRead must be true or false');
ok(!!X.shareChange({}, { share: { notes: true } }).error, 'notes can’t be shared (unknown)');
ok(!!X.shareChange({}, { share: { pit: 'yes' } }).error, 'each one is true or false');
ok(!!X.shareChange({}, { share: [] }).error, 'share must be an object');

// ---------- who reads, for the screens ----------
const keys = [
  { name: 'Stallyn Scout', canRead: true, share: { matches: true, pit: true } },
  { name: 'Orbit Scout', canRead: true, share: { matches: false, autos: true } },
  { name: 'Gone Scout', canRead: true, revoked: true },
  { name: 'Send Only', canRead: false },
  { name: 'Stallyn Scout', canRead: true },
];
eq(X.sharingSummary(keys), { match: ['Orbit Scout', 'Stallyn Scout'], pit: ['Stallyn Scout'] }, 'per screen, live reading keys only, no doubles');
eq(X.shareLine([]), '', 'nobody reads: no line');
eq(X.shareLine(['Stallyn Scout']), 'Shared with Stallyn Scout with your name', 'one partner');
eq(X.shareLine(['A', 'B', 'C']), 'Shared with A, B and C with your name', 'several');

// ---------- limits ----------
let use = {};
for (let i = 0; i < 60; i++) use = X.readRateCheck(use, NOW + i * 100).use;
eq(use.calls, 60, '60 calls in a minute are fine');
const over = X.readRateCheck(use, NOW + 6100);
eq([over.ok, over.retryAfter], [false, 60 - 16], 'the 61st: 429, Retry-After till the next minute');
eq(X.readRateCheck(use, NOW + 60000).ok, true, 'a new minute starts over');
const day = X.readRateCheck({ day: '2027-01-16', dayCalls: 5000 }, NOW);
eq([day.ok, day.retryAfter], [false, Math.ceil((Date.UTC(2027, 0, 17) - NOW) / 1000)], '5,000 a day, then until midnight UTC');
eq(X.readRateCheck({ day: '2027-01-15', dayCalls: 5000 }, NOW).ok, true, 'a new day starts over');

// ---------- the query ----------
const q = (o) => X.readQuery(o, NOW);
eq(q({}).status, 400, 'no event: 400');
ok(q({}).error.startsWith('event:'), 'says event');
eq(q({ event: 'usflfnm3' }), { event: 'USFLFNM3', since: 0, after: '', asOf: NOW, limit: 50 }, 'an event code, any case; 50 a page');
eq(q({ event: 'Meet 3!' }).status, 400, 'not an event code');
eq(q({ event: 'X', limit: '500' }).status, 400, 'a code is 3 to 20 letters and digits');
eq(q({ event: 'USFLFNM3', limit: '500' }).limit, 100, 'a limit over 100 is 100');
eq(q({ event: 'USFLFNM3', limit: '0' }).status, 400, 'limit 0');
eq(q({ event: 'USFLFNM3', limit: '2.5' }).status, 400, 'a fraction');
eq(q({ event: 'USFLFNM3', updatedSince: '2027-01-16T10:00:00Z' }).since, Date.UTC(2027, 0, 16, 10), 'updatedSince as ISO');
eq(q({ event: 'USFLFNM3', updatedSince: String(NOW - 5000) }).since, NOW - 5000, 'as milliseconds');
eq(q({ event: 'USFLFNM3', updatedSince: '1800000000' }).since, 1800000000000, 'as seconds');
eq(q({ event: 'USFLFNM3', updatedSince: 'yesterday' }).status, 400, 'not a time');
eq(q({ event: ['USFLFNM3', 'X'] }).event, 'USFLFNM3', 'a repeated query key: the first');
const cur = X.encodeCursor({ event: 'USFLFNM3', since: 7, after: 'match-abc', asOf: NOW - 10 });
ok(/^[A-Za-z0-9_-]+$/.test(cur), 'a URL-safe cursor');
eq(q({ cursor: cur, limit: '10' }), { event: 'USFLFNM3', since: 7, after: 'match-abc', asOf: NOW - 10, limit: 10 }, 'a cursor carries the event, since and the read’s asOf');
eq(q({ cursor: cur, event: 'USFLFNM3' }).after, 'match-abc', 'the same event with it is fine');
eq(q({ cursor: cur, event: 'USFLFNM2' }).status, 400, 'another event with a cursor: 400');
eq(q({ cursor: cur, updatedSince: '9' }).status, 400, 'another updatedSince with a cursor: 400');
eq(q({ cursor: 'nonsense!!' }).status, 400, 'a made-up cursor: 400');
eq(q({ cursor: X.encodeCursor({ event: 'x y', since: 0, after: 'a', asOf: 1 }) }).status, 400, 'a cursor with a bad event: 400');

// ---------- our docs in the send format ----------
const renames = { 'Old Name': 'New Name' };
const rename = (n) => renames[n] || n;
const path = { alliance: 'blue', start: 'rear', pts: [24, 9, 40, 30, 36, 60], marks: [{ x: 36, y: 60, k: 'score' }] };
const d = { alliance: 'blue', autoLeave: true, autoPollenHive: 3, teleopPollen: 11, scoringRating: 'OK', endgamePark: true, lotsOfFouls: true, path };
const match = {
  id: 'abc123',
  event: 'USFLFNM3',
  at: Date.UTC(2027, 0, 16, 10, 42),
  updatedAt: Date.UTC(2027, 0, 16, 10, 43),
  entry: { team: 16759, match: 'Q14', ratings: { auto: 4, teleop: 9, drive: 2.5, endgame: 3 }, tags: ['fastCycles', 'madeUp'], note: 'Their coach was rude', createdBy: 'Old Name', createdByUid: 'uid-123', event: 'USFLFNM3' },
  detail: { kind: 'match', d, by: 'Old Name', byUid: 'uid-123' },
};
const [auto, m] = X.exportItems({ matches: [match], share: ALL, rename });
eq(m.entry, { id: 'match-abc123', kind: 'match', team: 16759, event: 'USFLFNM3', matchNumber: 'Q14', alliance: 'Blue', scouterName: 'New Name', scouterTeam: 32313, at: '2027-01-16T10:42:00.000Z', updatedAt: '2027-01-16T10:43:00.000Z', autoPollenHive: 3, teleopPollen: 11, autoLeave: true, endgamePark: true, lotsOfFouls: true, scoringRating: 'OK', ratings: { auto: 4, endgame: 3 }, ratingScale: 5, tags: ['fastCycles'] }, 'a match: the send format’s names, current scout name, only real ratings and tags');
const text = JSON.stringify(X.exportItems({ matches: [match], share: ALL, rename }).map((x) => x.entry));
ok(!text.includes('rude') && !text.includes('uid-123') && !text.includes('Old Name') && !/"note"/.test(text), 'never the note, a uid or an old name');
eq(auto.entry.kind, 'auto', 'its auto path as its own entry');
eq(auto.entry.id, 'auto-abc123', 'with its own id');
eq(auto.entry.poses[0], [0.8333, 0.9375], 'points on the robot’s own (blue) side, as shares');
eq(auto.entry.marks, [{ x: 0.75, y: 0.5833, kind: 'score' }], 'marks too');

// What we send passes our own send checks and comes back the same.
const back = validateFeed({ entries: [m.entry, auto.entry] }, NOW);
eq(back.error, undefined, 'our match and auto pass the send checks');
const { path: _p, alliance: _a, ...dNoPath } = d;
eq(back.entries[0].d, { ...dNoPath, autoLeave: true }, 'the match’s answers come back the same');
eq([back.entries[0].scouter, back.entries[0].match, back.entries[0].alliance, back.entries[0].at], ['New Name', 'Q14', 'blue', match.at], 'name, match, alliance and time too');
eq(back.entries[0].ratings, { auto: 4, endgame: 3 }, 'ratings on 5 stay');
eq(back.entries[1].path.pts, path.pts, 'the auto path comes back to the same red-side points');
eq(back.entries[1].path.start, 'rear', 'and the same start');

eq(X.exportItems({ matches: [match], share: { ...NONE, autos: true }, rename }).map((x) => x.id), ['auto-abc123'], 'autos only');
eq(X.exportItems({ matches: [match], share: { ...NONE, matches: true }, rename }).map((x) => x.id), ['match-abc123'], 'matches only');
eq(X.exportItems({ matches: [match], share: NONE, rename }), [], 'nothing shared');
const noteOnly = { ...match, id: 'n1', entry: { team: 5, match: 'Q1', ratings: {}, tags: [], note: 'just a note', createdBy: 'A' }, detail: null };
eq(X.exportItems({ matches: [noteOnly], share: ALL, rename }), [], 'an entry with only a note isn’t sent');
const oldEntry = { ...match, id: 'o1', entry: { team: 5, match: 'Q1', ratings: { teleop: 3 }, tags: [], createdBy: 'A' }, detail: null };
eq(X.exportItems({ matches: [oldEntry], share: ALL, rename }).map((x) => Object.keys(x.entry).includes('ratings')), [true], 'an entry from before 4.0 (ratings, no details) is sent');
eq(X.exportItems({ matches: [{ ...match, id: 'bad/id' }], share: ALL, rename }), [], 'an odd doc id is skipped');
eq(X.scouterName('someone@example.com'), '', 'never an email');

// Pit scouting.
const pitDoc = (over = {}) => ({ id: 'p1', event: 'USFLFNM3', updatedAt: NOW - 1000, data: { kind: 'pit', team: 14270, by: 'Old Name', byUid: 'uid-9', at: NOW - 5000, d: { drivetrain: 'Swerve', scoresIn: ['Hive'], autoCapabilities: ['Launches'], parksAtEnd: true, extraNotes: 'They said their budget is tiny', photos: [{ path: 'scout/ab12/cd34', url: 'https://firebasestorage.example/token', by: 'Old Name' }, { path: 'petphotos/uid/x', url: 'https://x' }] }, ...over } });
const pit = X.pitItem(pitDoc(), ALL, rename);
eq(pit.entry, { id: 'pit-p1', kind: 'pit', team: 14270, event: 'USFLFNM3', scouterName: 'New Name', scouterTeam: 32313, at: new Date(NOW - 5000).toISOString(), updatedAt: new Date(NOW - 1000).toISOString(), drivetrain: 'Swerve', scoresIn: ['Hive'], autoCapabilities: ['Launches'], parksAtEnd: true }, 'a pit scout: the five answers, never the notes');
eq(pit.photoPaths, ['scout/ab12/cd34'], 'only our own scout photo files get links (never another folder)');
ok(!JSON.stringify(pit.entry).includes('firebasestorage') && !JSON.stringify(pit.entry).includes('budget'), 'no lasting photo link, no notes');
eq(X.pitItem(pitDoc(), { ...ALL, photos: false }, rename).photoPaths, [], 'photos off: no files');
eq(X.pitItem(pitDoc(), { ...ALL, pit: false }, rename), null, 'pit off: nothing');
eq(X.pitItem(pitDoc({ d: { extraNotes: 'only notes' } }), ALL, rename), null, 'only notes: not sent');
eq(X.pitItem(pitDoc({ d: { photos: [{ path: 'scout/a/b', url: 'https://x' }] } }), { ...ALL, photos: false }, rename), null, 'only photos while photos are off: not sent');
eq(X.pitItem(pitDoc({ d: { photos: [{ path: 'scout/a/b', url: 'https://x' }] } }), ALL, rename).photoPaths, ['scout/a/b'], 'only photos while photos are on: sent');
eq(validateFeed({ entries: [pit.entry] }, NOW).entries[0].pit, { drivetrain: 'Swerve', scoresIn: ['Hive'], autoCapabilities: ['Launches'], parksAtEnd: true }, 'the pit entry passes the send checks and comes back the same');

// ---------- paging and deletions ----------
const many = Array.from({ length: 7 }, (_, i) => ({ ...match, id: `m${i}`, updatedAt: 1000 + i }));
const items = X.exportItems({ matches: many, share: { ...NONE, matches: true }, rename });
eq(items.map((x) => x.id), ['match-m0', 'match-m1', 'match-m2', 'match-m3', 'match-m4', 'match-m5', 'match-m6'], 'in id order');
let after = '';
const seen = [];
let pages = 0;
let last;
do {
  last = X.pageOf(items, { after, limit: 3 });
  seen.push(...last.page.map((x) => x.id));
  after = last.next;
  pages++;
  if (last.next) ok(last.ids === null, 'no ids before the last page');
} while (after);
eq([pages, seen.length, new Set(seen).size], [3, 7, 7], 'three pages of 3, 3, 1: each entry once');
eq(last.ids, items.map((x) => x.id), 'the last page has every id');
const fresh = X.pageOf(items, { since: 1005, limit: 3 });
eq(fresh.page.map((x) => x.id), ['match-m5', 'match-m6'], 'updatedSince: only what changed (at or after)');
eq(fresh.ids.length, 7, 'but ids still lists everything shared, for deletions');
const gone = X.pageOf(items.filter((x) => x.id !== 'match-m2'), { since: 1005, limit: 50 });
ok(!gone.ids.includes('match-m2'), 'a deleted entry drops out of ids');
eq(X.pageOf([], { limit: 5 }), { page: [], next: null, ids: [] }, 'nothing: an empty last page');

const ans = X.answerOf({ event: 'USFLFNM3', asOf: NOW, since: 0, share: ALL, page: [pit], next: 'pit-p1', ids: null, photos: { 'pit-p1': ['https://signed.example/a.jpg'] }, photoUntil: NOW + 3600000 });
eq([ans.entries[0].photos, ans.entries[0].photosExpireAt], [['https://signed.example/a.jpg'], new Date(NOW + 3600000).toISOString()], 'photos as short-lived links, with when they stop');
eq(X.decodeCursor(ans.next), { event: 'USFLFNM3', since: 0, after: 'pit-p1', asOf: NOW }, 'next is a cursor to the next page');
ok(!('ids' in ans), 'no ids while there’s more');
eq(X.answerOf({ event: 'E12', asOf: NOW, since: 0, share: NONE, page: [], next: null, ids: [] }).next, null, 'the last page: next is null');

// The docs' example is worked out by this code.
const ex = X.exampleAnswer();
eq(ex.entries.map((e) => e.kind), ['auto', 'match', 'pit'], 'the docs’ example answer');
eq(validateFeed({ entries: ex.entries }, Date.UTC(2027, 0, 17)).error, undefined, 'and it passes the send checks');
ok(X.exportUrl('ftc-32313-tasks').endsWith('/scoutExport'), 'the address');

done();
