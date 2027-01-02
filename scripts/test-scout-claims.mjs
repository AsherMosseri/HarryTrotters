// The new Scout's saved answers (functions/shared/scout2.js):
//  - "Want them as a partner?" is kept with the match and counted for us, and
//    never reaches a partner (scoutExport.js, scoutFeed.js and its docs),
//  - a counter nobody touched is 0 only in a part of the match they counted,
//  - who's watching which robot: old, other-match and your own notes are left
//    out, and nothing that reads scouting takes one for a match or a pit,
//  - the rules: a watching note is only ever your own.
import { readFileSync } from 'node:fs';
import { checks } from './assert.mjs';
import { CHOICES, CLAIM_MS, MATCH_KEYS, PRIVATE_KEYS, claimId, cleanMatch, countsFrom, isClaim, matchLine, matchStats, shareable, watching } from '../functions/shared/scout2.js';
import { exportItems, exampleAnswer } from '../functions/shared/scoutExport.js';
import * as feed from '../functions/shared/scoutFeed.js';

const { eq, ok, done } = checks();
const ALL = { matches: true, pit: true, photos: true, autos: true };

// ---------- want them as a partner ----------
eq(cleanMatch({ wantPartner: 'Yes' }), { wantPartner: 'Yes' }, 'kept as answered');
eq(cleanMatch({ wantPartner: 'yes' }), {}, 'only the three answers');
eq(cleanMatch({ teleopPollen: 3 }).wantPartner, undefined, 'not answered is left out');
ok(!MATCH_KEYS.includes('wantPartner') && !CHOICES.some(([k]) => k === 'wantPartner'), 'not in the lists the partner docs and checks are made from');
const st = matchStats([{ d: { teleopPollen: 8, wantPartner: 'Yes', brokeDown: false, endgamePark: true } }, { d: { teleopPollen: 4, wantPartner: 'Maybe', brokeDown: true, endgamePark: false } }, { d: { wantPartner: 'Yes' } }]);
eq(st.want, { Yes: 2, Maybe: 1, No: 0 }, 'every answer counted');
eq([st.n, st.avg.teleopPollen], [2, 6], 'wanting them alone isn’t a counted match, and doesn’t pull the averages down');
eq([st.parked, st.broke], [{ yes: 1, of: 2 }, { yes: 1, of: 2 }], 'parked and broke down, out of the matches that said');
eq(matchStats([]).want, { Yes: 0, Maybe: 0, No: 0 }, 'nobody asked yet');
ok(matchLine({ teleopPollen: 4, wantPartner: 'No' }).endsWith('Want them: No'), 'in our own one-line summary');

// Nothing a partner reads has it, whatever is shared.
const rename = (n) => n;
const match = (d) => ({ id: 'abc', event: 'USFLFNM3', at: 1, updatedAt: 2, entry: { team: 5, match: 'Q1', ratings: { auto: 3 }, tags: [], note: 'private', createdBy: 'Emma Novak' }, detail: { kind: 'match', d } });
const sent = exportItems({ matches: [match({ teleopPollen: 4, wantPartner: 'Yes', alliance: 'red', path: { alliance: 'red', start: '', pts: [1, 2, 3, 4], marks: [] } })], share: ALL, rename });
eq(sent.length, 2, 'the match and its auto are shared');
ok(!/want|partner"/i.test(JSON.stringify(sent)), 'without whether we want them');
eq(exportItems({ matches: [{ ...match({ wantPartner: 'Yes' }), entry: { team: 5, match: 'Q1', ratings: {}, tags: [], createdBy: 'A' } }], share: ALL, rename }), [], 'a match with only that answer isn’t sent at all');
eq(shareable({ a: 1, wantPartner: 'No' }), { a: 1 }, 'taken out by name');
eq(PRIVATE_KEYS, ['wantPartner'], 'the private answers');
ok(!/wantPartner|as a partner\?/.test(JSON.stringify(exampleAnswer())), 'not in the docs’ example');
ok(!readFileSync(new URL('../docs/scout-api.md', import.meta.url), 'utf8').includes('wantPartner'), 'not in the partner docs');
const got = feed.validateFeed({ entries: [{ id: 'x1', kind: 'match', team: 5, event: 'USFLFNM3', match: 'Q1', teleopPollen: 3, wantPartner: 'Yes' }] }, Date.now());
eq(!!got.error || 'wantPartner' in (got.entries[0].d || {}), false, 'and one sent to us isn’t taken for our own answer');

// ---------- counting ----------
eq(countsFrom({}), {}, 'nothing counted: nothing known');
eq(countsFrom({ autoPollenHive: 2 }), { autoPollenHive: 2, autoHiveTips: 0 }, 'auto counted: no Hive tips is a real 0, TeleOp stays unknown');
eq(countsFrom({ teleopPollen: 9, teleopHiveTips: 1 }), { teleopPollen: 9, teleopNectar: 0, teleopHiveTips: 1 }, 'TeleOp counted: no Nectar is a real 0, auto stays unknown');
eq(countsFrom({ autoPollenHive: 0, teleopPollen: 0 }), {}, 'counted and taken back again: unknown');

// ---------- who's watching ----------
const now = 1800000000000;
const c = (uid, by, team, m, ago, event = 'E1') => ({ id: claimId(uid), kind: 'claim', team, event, by, byUid: uid, d: { match: m, at: now - ago }, at: now - ago });
const notes = [c('u1', 'Emma Novak', 16236, 'Q12', 60000), c('u2', 'Owen Parker', 16236, 'Q12', 2000), c('u3', 'Grace Molina', 9794, 'Q12', CLAIM_MS + 1), c('u4', 'Daniel Reyes', 9794, 'Q11', 1000), c('u5', 'Leonard Brandt', 9794, 'Q12', 1000, 'E2'), c('me', 'Asher Mosseri', 7244, 'Q12', 1000), c('u6', 'Fast Clock', 7244, 'Q12', -60000)];
const w = watching(notes, { event: 'E1', match: 'Q12', now, uid: 'me' });
eq([...w], [[16236, ['Emma Novak', 'Owen Parker']], [7244, ['Fast Clock']]], 'this match, this event, the last ten minutes, not you');
eq([...watching(notes, { event: 'E1', match: '', now })], [], 'no match, nobody');
eq([...watching([{ kind: 'match', team: 1, event: 'E1', d: { match: 'Q12', at: now }, by: 'A' }], { event: 'E1', match: 'Q12', now })], [], 'a scouted match isn’t a note');
eq([...watching([{ kind: 'claim', team: 1, event: 'E1', by: 'A' }], { event: 'E1', match: 'Q12', now })], [], 'a broken note is skipped');
ok(notes.every(isClaim) && !isClaim({ kind: 'pit' }), 'told apart by kind');

// Everything that reads scoutData picks its kind, so a note is never a match
// or a pit scout. (If a new reader turns up, this list asks for a look.)
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const fn = read('functions/scoutExport.js');
ok(/filter\(\(d\) => d\.get\('kind'\) === 'match'\)/.test(fn) && /filter\(\(d\) => d\.get\('kind'\) === 'pit'\)/.test(fn) && /d\.exists && d\.get\('kind'\) === 'match'/.test(fn), 'the export takes matches and pits by kind');
eq(exportItems({ matches: [{ ...match({}), id: 'claim-u1', entry: {}, detail: null }], share: ALL, rename }), [], 'a note has no entry, so nothing would leave anyway');
const page = read('src/components/scout/Scout2.jsx');
ok(page.includes("x.kind === 'match'") && page.includes("x.kind === 'pit'"), 'the Scout page too');

// ---------- the rules ----------
const rules = read('firestore.rules');
ok(rules.includes("d.kind in ['match', 'pit', 'claim'] && (d.kind == 'claim' ? id == 'claim-' + request.auth.uid : !id.matches('claim-.*'))"), 'a watching note only under your own id, and nothing else there');
ok(rules.length < 79000, `the rules still fit (${rules.length} characters)`);

done();
