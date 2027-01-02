// Emulator check for reading our scouting (functions/scoutExport.js): a
// send-only key is 403; the owner (only) turns reading on and picks what's
// shared; a read key gets only our own entries for the event, per its
// settings (no partner imports, no notes, no uids; scout names current after
// renames); pit photos as short-lived links; paging, updatedSince and the ids
// for deletions; 400s; 429 with Retry-After; revoking stops reading and
// sending (401); the key's last read and counts; everyone may see who reads
// (names only).
// Run (functions, firestore and auth emulators, real HTTP):
//   npx firebase-tools emulators:exec --only functions,firestore,auth --project demo-scout "FN_HOST=127.0.0.1:5001 node scripts/emu-scout-export.mjs"
//   (functions/.secret.local needs dummy FTC_API_USER and FTC_API_KEY lines
//   for the emulator to load)
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocs, collection, getFirestore, updateDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-scout';
const adb = adminDb(adminApp({ projectId: PROJECT }, 'admin'));
const FN_HOST = (process.env.FN_HOST || '127.0.0.1:5001').replace(/^http:\/\//, '');
const BASE = `http://${FN_HOST}/${PROJECT}/us-central1`;
const READ = `${BASE}/scoutExport`;
const FEED = `${BASE}/scoutFeed`;

let pass = 0;
let fail = 0;
const ok = (cond, msg, extra = '') => {
  if (cond) pass++;
  else fail++;
  console.log(cond ? 'PASS' : 'FAIL', msg, cond ? '' : extra);
};
const sha = (s) => createHash('sha256').update(s).digest('hex');

async function device(name, { admin = false } = {}) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, `${name}-${Math.random()}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  const fns = getFunctions(app, 'us-central1');
  const [fh, fp] = FN_HOST.split(':');
  connectFunctionsEmulator(fns, fh, Number(fp));
  const { user } = await signInAnonymously(auth);
  await adb.doc(`members/${user.uid}`).set({ name, via: 'password', ...(admin ? { admin: true } : {}) });
  return { db, uid: user.uid, name, call: (data) => httpsCallable(fns, 'scoutPartners')(data).then((r) => r.data) };
}
const denied = async (p) => {
  try {
    await p;
    return false;
  } catch (e) {
    return /permission|PERMISSION/.test(String(e.code || e.message));
  }
};
const get = (query, key) => fetch(`${READ}?${new URLSearchParams(query)}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
const read = async (query, key) => {
  const r = await get(query, key);
  return { status: r.status, headers: r.headers, body: await r.json() };
};
// Every page of a read: { entries, ids, asOf, pages }.
async function readAll(query, key) {
  let cursor = '';
  let page;
  const entries = [];
  let pages = 0;
  let asOf = null;
  let sameAsOf = true;
  do {
    const r = await read(cursor ? { cursor, ...(query.limit ? { limit: query.limit } : {}) } : query, key);
    if (r.status !== 200) return { status: r.status, body: r.body };
    page = r.body;
    if (asOf && page.asOf !== asOf) sameAsOf = false;
    asOf = page.asOf;
    entries.push(...page.entries);
    cursor = page.next;
    pages++;
    if (cursor && 'ids' in page) sameAsOf = false;
  } while (cursor && pages < 50);
  return { status: 200, entries, ids: page.ids, asOf, pages, sameAsOf, shared: page.shared };
}

const owner = await device('Asher Mosseri', { admin: true });
const manager = await device('Leonard Brandt', { admin: true });
const member = await device('Pat Old');
const EVENT = 'USFLFNM3';

// ---------- our scouting, a partner's import and another event ----------
await adb.doc('settings/names').set({ renames: { 'Pat Old': 'Pat New' } });
const mkMatch = async (id, { team = 16759, match = 'Q1', by = 'Pat Old', event = EVENT, d = null, note = '' } = {}) => {
  await adb.doc(`scoutEntries/${id}`).set({ team, match, ratings: { auto: 4, teleop: 3 }, tags: ['fastCycles'], note, event, createdBy: by, createdByUid: member.uid, createdAt: new Date(Date.now() - 60000) });
  if (d) await adb.doc(`scoutData/${id}`).set({ kind: 'match', team, event, d, by, byUid: member.uid, at: Date.now() - 60000 });
};
await mkMatch('m01', { d: { alliance: 'blue', autoLeave: true, teleopPollen: 11, endgamePark: true, wantPartner: 'Yes', path: { alliance: 'blue', start: 'rear', pts: [24, 9, 40, 30], marks: [] } }, note: 'SECRET match note' });
await mkMatch('m02', { team: 9794, match: 'Q2', by: 'Asher Mosseri' });
await mkMatch('m03', { event: 'USFLFNM2', note: 'other event' });
await adb.doc('scoutData/p01').set({ kind: 'pit', team: 14270, event: EVENT, d: { drivetrain: 'Swerve', scoresIn: ['Hive'], extraNotes: 'SECRET pit note', photos: [{ path: 'scout/f1/p1', url: 'https://firebasestorage.example/forever?token=x', by: 'Pat Old' }] }, by: 'Pat Old', byUid: member.uid, at: Date.now() - 50000 });
await adb.doc('scoutData/p02').set({ kind: 'pit', team: 3491, event: EVENT, d: { extraNotes: 'only notes' }, by: 'Pat Old', byUid: member.uid, at: Date.now() - 50000 });
// Who's watching a robot right now: not scouting, never sent.
await adb.doc(`scoutData/claim-${member.uid}`).set({ kind: 'claim', team: 4444, event: EVENT, d: { match: 'Q7', at: Date.now() }, by: 'Pat Old', byUid: member.uid, at: Date.now() - 40000 });
await adb.doc('scoutImports/stallyn-scout__abc').set({ kind: 'match', team: 5555, event: EVENT, match: 'Q9', d: { teleopPollen: 40 }, partner: 'Stallyn Scout', partnerId: 'stallyn-scout', scouter: 'PARTNER scout', srcId: 'x', at: Date.now() });

// ---------- keys and the owner's settings ----------
const made = await owner.call({ action: 'make', name: 'Stallyn Scout' });
let r = await read({ event: EVENT }, made.key);
ok(r.status === 403 && /can send/.test(r.body.error), 'a new (send-only) key: 403', JSON.stringify(r.body));
let listed = (await owner.call({ action: 'list' })).keys[0];
ok(listed.canRead === false && listed.share.matches === true && listed.share.pit === false, 'a new key reads nothing until turned on', JSON.stringify(listed));
ok(await denied(member.call({ action: 'share', id: made.id, canRead: true })), 'a teammate can’t turn reading on');
ok(await denied(manager.call({ action: 'share', id: made.id, canRead: true })), 'team management (not the owner) can’t either');
ok((await adb.doc(`scoutKeys/${sha(made.key)}`).get()).get('canRead') !== true, 'and nothing changed');
ok(await denied(updateDoc(doc(owner.db, 'scoutKeys', sha(made.key)), { canRead: true })), 'nobody changes a key from the app (not even the owner)');
ok(await denied(getDocs(collection(owner.db, 'scoutKeys'))), 'nobody reads keys from the app');
let s = await member.call({ action: 'sharing' });
ok(s.match.length === 0 && s.pit.length === 0, 'everyone may ask who reads: nobody yet', JSON.stringify(s));
const turnedOn = await owner.call({ action: 'share', id: made.id, canRead: true });
ok(turnedOn.ok && turnedOn.key.canRead === true && turnedOn.key.share.matches === true && !JSON.stringify(turnedOn).includes(made.key.slice(8)), 'the owner turns reading on (matches by default)', JSON.stringify(turnedOn));
s = await member.call({ action: 'sharing' });
ok(s.match.join() === 'Stallyn Scout' && s.pit.length === 0 && Object.keys(s).sort().join() === 'match,pit', 'a teammate sees who reads matches (names only)', JSON.stringify(s));

// ---------- reading: matches only ----------
let all = await readAll({ event: 'usflfnm3' }, made.key);
const text = () => JSON.stringify(all);
ok(all.status === 200 && all.entries.map((e) => e.id).sort().join() === 'match-m01,match-m02', 'only our matches at this event (not another event, not pit or autos yet)', text());
ok(!text().includes('PARTNER') && !text().includes('5555'), 'never a partner’s import');
ok(!text().includes('SECRET') && !/"note"/.test(text()), 'never a note');
ok(!text().includes(member.uid) && !text().includes('Uid'), 'never a uid');
ok(!/wantPartner|want/i.test(text()) && !text().includes('4444'), 'never who we want as a partner, nor who’s watching', text());
const m01 = all.entries.find((e) => e.id === 'match-m01');
ok(m01.scouterName === 'Pat New' && all.entries.find((e) => e.id === 'match-m02').scouterName === 'Asher Mosseri', 'each entry has the scout’s current name', JSON.stringify(m01));
ok(m01.teleopPollen === 11 && m01.autoLeave === true && m01.alliance === 'Blue' && m01.matchNumber === 'Q1' && m01.ratings.auto === 4 && m01.ratingScale === 5 && m01.event === EVENT && m01.scouterTeam === 32313, 'in the send format', JSON.stringify(m01));
ok(all.shared.matches === true && all.shared.pit === false, 'the answer says what’s shared');

// ---------- pit and autos ----------
await owner.call({ action: 'share', id: made.id, share: { pit: true, autos: true } });
s = await member.call({ action: 'sharing' });
ok(s.pit.join() === 'Stallyn Scout', 'the pit screen’s line too');
all = await readAll({ event: EVENT }, made.key);
ok(all.entries.map((e) => e.id).sort().join() === 'auto-m01,match-m01,match-m02,pit-p01', 'pit and autos once ticked (a notes-only pit scout isn’t sent)', text());
const p01 = all.entries.find((e) => e.id === 'pit-p01');
ok(p01.drivetrain === 'Swerve' && p01.scouterName === 'Pat New' && !('photos' in p01) && !text().includes('firebasestorage'), 'pit answers, no photos while photos are off, never the lasting link', JSON.stringify(p01));
ok(all.entries.find((e) => e.id === 'auto-m01').poses.length === 2, 'the auto path');
ok(!/wantPartner/i.test(text()) && !text().includes('claim') && !text().includes('4444'), 'with everything ticked, still not', text());
await owner.call({ action: 'share', id: made.id, share: { photos: true } });
all = await readAll({ event: EVENT }, made.key);
ok(all.status === 200 && !('photos' in all.entries.find((e) => e.id === 'pit-p01')), 'photos on, but the emulator can’t sign links: the photo is left out, the rest still comes', text());
{
  // The handler with a signer that works (in production, Storage signs).
  const { exportHandler } = await import('../functions/scoutExport.js');
  const signed = [];
  let status = 0;
  let body = null;
  const headers = {};
  const res = { set: (k, v) => (headers[k.toLowerCase()] = v), status: (x) => ((status = x), res), send: () => res, json: (b) => ((body = b), res) };
  const renamer = async () => (n) => ({ 'Pat Old': 'Pat New' })[n] || n;
  const signPhoto = async (path, until) => (signed.push([path, until]), `https://storage.example/${path}.jpg?sig=1`);
  await exportHandler({ db: adb, renamer, signPhoto })({ method: 'GET', query: { event: EVENT }, headers: { authorization: `Bearer ${made.key}` }, get: () => `Bearer ${made.key}` }, res);
  const pit = body?.entries?.find((e) => e.id === 'pit-p01');
  ok(status === 200 && pit?.photos?.[0] === 'https://storage.example/scout/f1/p1.jpg?sig=1' && Date.parse(pit.photosExpireAt) - Date.now() > 55 * 60000 && Date.parse(pit.photosExpireAt) - Date.now() <= 60 * 60000, 'photos as links signed for an hour', JSON.stringify(pit));
  ok(signed.length === 1 && signed[0][0] === 'scout/f1/p1', 'only that photo’s file was signed');
  // The emulator answers a preflight itself; ask the handler directly.
  await exportHandler({ db: adb, renamer })({ method: 'OPTIONS', headers: {}, get: () => undefined }, res);
  ok(status === 204 && headers['access-control-allow-origin'] === '*' && headers['access-control-allow-methods'] === 'GET, OPTIONS' && /Authorization/.test(headers['access-control-allow-headers']), 'the preflight: any origin may GET with Authorization', JSON.stringify(headers));
}
await owner.call({ action: 'share', id: made.id, share: { photos: false } });

// ---------- paging, updatedSince, deletions ----------
for (let i = 4; i <= 12; i++) await mkMatch(`m${String(i).padStart(2, '0')}`, { match: `Q${i}`, d: { teleopPollen: i } });
const first = await read({ event: EVENT, limit: '3' }, made.key);
ok(first.status === 200 && first.body.entries.length === 3 && typeof first.body.next === 'string' && !('ids' in first.body), 'a page of 3 with a next cursor', JSON.stringify(first.body).slice(0, 300));
ok(first.headers.get('access-control-allow-origin') === '*', 'CORS on the answer');
all = await readAll({ event: EVENT, limit: '4' }, made.key);
const got = all.entries.map((e) => e.id);
ok(all.pages === 4 && got.length === 13 && new Set(got).size === 13, 'paging: every entry once (13 in 4 pages of 4)', JSON.stringify({ pages: all.pages, n: got.length }));
ok(all.sameAsOf, 'every page of one read has the same asOf, and only the last has ids');
ok(JSON.stringify([...all.ids].sort()) === JSON.stringify([...got].sort()), 'the last page lists every id');
const asOf = all.asOf;
await new Promise((res) => setTimeout(res, 50));
await adb.doc('scoutData/m05').update({ 'd.teleopPollen': 30 });
const since = await readAll({ event: EVENT, updatedSince: asOf }, made.key);
ok(since.entries.map((e) => e.id).join() === 'match-m05' && since.entries[0].teleopPollen === 30, 'updatedSince: only what changed since (by the server’s time)', JSON.stringify(since.entries.map((e) => e.id)));
ok(since.ids.length === 13, 'its last page still lists every id');
await adb.doc('scoutEntries/m06').delete();
await adb.doc('scoutData/m06').delete();
const after = await readAll({ event: EVENT, updatedSince: since.asOf }, made.key);
ok(after.entries.length === 0 && after.ids.length === 12 && !after.ids.includes('match-m06'), 'a deleted entry drops out of ids (the partner removes it)', JSON.stringify(after.ids));
await owner.call({ action: 'share', id: made.id, share: { pit: false } });
const noPit = await readAll({ event: EVENT, updatedSince: since.asOf }, made.key);
ok(!noPit.ids.includes('pit-p01'), 'pit turned off: its ids go too, so the partner drops them');
await adb.doc('settings/names').set({ renames: { 'Pat Old': 'Pat New', 'Pat New': 'Pat Newest' } });
ok((await readAll({ event: EVENT }, made.key)).entries.find((e) => e.id === 'match-m01').scouterName === 'Pat Newest', 'a rename shows at once');

// ---------- errors ----------
r = await read({}, made.key);
ok(r.status === 400 && /event/.test(r.body.error), 'no event: 400', JSON.stringify(r.body));
r = await read({ cursor: 'made-up' }, made.key);
ok(r.status === 400 && /cursor/.test(r.body.error), 'a made-up cursor: 400');
r = await read({ cursor: first.body.next, event: 'USFLFNM2' }, made.key);
ok(r.status === 400, 'a cursor with another event: 400');
ok((await fetch(READ, { method: 'POST', headers: { Authorization: `Bearer ${made.key}` } })).status === 405, 'POST: 405');
ok((await read({ event: EVENT })).status === 401, 'no key: 401');
ok((await read({ event: EVENT }, `htk_${'Z'.repeat(43)}`)).status === 401, 'a wrong key: 401');

// ---------- limits and counts ----------
const keyRef = adb.doc(`scoutKeys/${sha(made.key)}`);
const before = (await keyRef.get()).data();
ok(before.lastReadAt > 0 && before.reads >= 10 && before.sent > 0, 'last read, reads and entries sent are kept', JSON.stringify({ reads: before.reads, sent: before.sent }));
listed = (await owner.call({ action: 'list' })).keys.find((k) => k.id === made.id);
ok(listed.lastReadAt === before.lastReadAt && listed.reads === before.reads && listed.sent === before.sent, 'and shown to the owner');
await keyRef.update({ readUse: { minute: Math.floor(Date.now() / 60000), calls: 60, day: new Date().toISOString().slice(0, 10), dayCalls: 100 } });
r = await read({ event: EVENT }, made.key);
ok(r.status === 429 && Number(r.headers.get('retry-after')) > 0 && Number(r.headers.get('retry-after')) <= 60, 'over 60 a minute: 429 with Retry-After', JSON.stringify([r.status, r.headers.get('retry-after')]));
await keyRef.update({ readUse: { minute: 0, calls: 0, day: new Date().toISOString().slice(0, 10), dayCalls: 5000 } });
r = await read({ event: EVENT }, made.key);
ok(r.status === 429, 'over 5,000 a day: 429');
await keyRef.update({ readUse: {} });
const sendOk = await fetch(FEED, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${made.key}` }, body: JSON.stringify({ entries: [{ id: 'z1', team: 7 }] }) });
ok(sendOk.status === 200, 'the same key still sends');
ok((await keyRef.get()).get('use')?.calls === 1, 'sending and reading count separately');

// ---------- turning off ----------
await owner.call({ action: 'share', id: made.id, canRead: false });
r = await read({ event: EVENT }, made.key);
ok(r.status === 403, 'reading off again: 403');
s = await member.call({ action: 'sharing' });
ok(s.match.length === 0 && s.pit.length === 0, 'and the screens’ line goes');
await owner.call({ action: 'share', id: made.id, canRead: true });
await owner.call({ action: 'revoke', id: made.id });
r = await read({ event: EVENT }, made.key);
ok(r.status === 401, 'a revoked key: 401 for reading');
const sendGone = await fetch(FEED, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${made.key}` }, body: JSON.stringify({ entries: [{ id: 'z2', team: 7 }] }) });
ok(sendGone.status === 401, 'and for sending, at once');
s = await member.call({ action: 'sharing' });
ok(s.match.length === 0, 'a revoked key isn’t listed as reading');
let refused = false;
try {
  await owner.call({ action: 'share', id: made.id, canRead: true });
} catch {
  refused = true;
}
ok(refused, 'a revoked key can’t be turned back on');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
