// Emulator check for the partner API (functions/scoutFeed.js) and the Scout
// 2.0 rules: a good key saves; sending again updates (never doubles);
// deleted removes; a bad or revoked key is 401; a malformed body 400; too
// many entries 413; over the limit 429; the OPTIONS preflight; only the
// owner makes keys, and only the key's hash is kept. Rules: nobody reads
// keys, imports are the owner's until 4.0 is live, scoutData is written as
// yourself.
// Run (functions, firestore and auth emulators, real HTTP):
//   npx firebase-tools emulators:exec --only functions,firestore,auth --project demo-scout "FN_HOST=127.0.0.1:5001 node scripts/emu-scout-feed.mjs"
//   (FN_HOST: the functions emulator's host and port; functions/.secret.local
//   needs dummy FTC_API_USER and FTC_API_KEY lines for the emulator to load)
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getDocs, collection, getFirestore, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-scout';
const adb = adminDb(adminApp({ projectId: PROJECT }, 'admin'));
const FN_HOST = process.env.FN_HOST || process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const FEED = `http://${FN_HOST.replace(/^http:\/\//, '')}/${PROJECT}/us-central1/scoutFeed`;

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
  const [fh, fp] = FN_HOST.replace(/^http:\/\//, '').split(':');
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
const post = (body, key, extra = {}) =>
  fetch(FEED, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}), ...extra }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const imports = async () => (await adb.collection('scoutImports').get()).docs;

const owner = await device('Asher Mosseri', { admin: true });
const manager = await device('Leonard Brandt', { admin: true });
const member = await device('Sam Lee');

// ---------- keys ----------
ok(await denied(member.call({ action: 'make', name: 'Stallyn Scout' })), 'a teammate can’t make keys');
ok(await denied(manager.call({ action: 'list' })), 'team management (not the owner) can’t list keys');
const made = await owner.call({ action: 'make', name: 'Stallyn Scout' });
ok(/^htk_[A-Za-z0-9_-]{43}$/.test(made.key), 'the owner makes a key, shown once');
const keyDocs = (await adb.collection('scoutKeys').get()).docs;
ok(keyDocs.length === 1 && keyDocs[0].id === sha(made.key), 'stored under its SHA-256 hash');
ok(!JSON.stringify(keyDocs[0].data()).includes(made.key.slice(8)), 'the key itself is not stored');
const listed = await owner.call({ action: 'list' });
ok(listed.keys.length === 1 && listed.keys[0].name === 'Stallyn Scout' && !('key' in listed.keys[0]) && !JSON.stringify(listed).includes(made.key.slice(8)), 'the list never shows the key');
ok(await denied(getDocs(collection(owner.db, 'scoutKeys'))), 'nobody reads scoutKeys from the app (not even the owner)');
ok(await denied(setDoc(doc(owner.db, 'scoutKeys', 'x'), { name: 'x' })), 'nobody writes scoutKeys from the app');

// ---------- the endpoint ----------
const pre = await fetch(FEED, { method: 'OPTIONS', headers: { Origin: 'https://partner.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, content-type' } });
const allowOrigin = pre.headers.get('access-control-allow-origin');
ok(pre.status === 204 && ['*', 'https://partner.example'].includes(allowOrigin) && /authorization/i.test(pre.headers.get('access-control-allow-headers') || '') && /POST/.test(pre.headers.get('access-control-allow-methods') || ''), 'OPTIONS preflight: 204, any origin may POST with Authorization', JSON.stringify([...pre.headers]));
// The emulator answers a preflight itself; in production it reaches the
// handler, so ask the handler directly too.
{
  const { feedHandler } = await import('../functions/scoutFeed.js');
  const headers = {};
  let status = 0;
  const res = { set: (k, v) => (headers[k.toLowerCase()] = v), status: (s) => ((status = s), res), send: () => res, json: () => res };
  await feedHandler({ db: adb })({ method: 'OPTIONS', headers: {}, get: () => undefined }, res);
  ok(status === 204 && headers['access-control-allow-origin'] === '*' && headers['access-control-allow-methods'] === 'POST, OPTIONS' && headers['access-control-allow-headers'] === 'Authorization, Content-Type', 'the handler’s own preflight answer', JSON.stringify({ status, headers }));
}
ok((await fetch(FEED)).status === 405, 'GET: 405');
const entries = [
  { id: 'm1', kind: 'match', team: 16759, event: 'League Meet 3', matchNumber: 14, alliance: 'Red', scouterName: 'Scout A', autoLeave: true, teleopPollen: 11, endgamePark: true },
  { id: 'p1', kind: 'pit', team: 16760, drivetrain: 'Mecanum', scoresIn: ['Hive'] },
];
let r = await post({ entries });
ok(r.status === 401, 'no key: 401');
r = await post({ entries }, `htk_${'B'.repeat(43)}`);
ok(r.status === 401 && (await r.json()).ok === false, 'a wrong key: 401');
r = await post({ entries }, made.key);
let j = await r.json();
ok(r.status === 200 && j.ok && j.saved === 2 && j.updated === 0, 'a good key saves', JSON.stringify(j));
ok(r.headers.get('access-control-allow-origin') === '*', 'CORS on the answer');
let docs = await imports();
ok(docs.length === 2, 'two docs');
const m1 = docs.find((d) => d.get('srcId') === 'm1')?.data();
ok(m1?.partner === 'Stallyn Scout' && m1.event === 'USFLFNM3' && m1.match === 'Q14' && m1.d.teleopPollen === 11 && m1.scouter === 'Scout A', 'the match is stored with its fields', JSON.stringify(m1));
r = await post({ entries: [{ ...entries[0], teleopPollen: 12 }, entries[1]] }, made.key);
j = await r.json();
ok(j.saved === 0 && j.updated === 2, 'sending again updates', JSON.stringify(j));
docs = await imports();
ok(docs.length === 2 && docs.find((d) => d.get('srcId') === 'm1').get('d').teleopPollen === 12, 'no duplicates; the edit is there');
r = await post({ entries: [{ id: 'p1', deleted: true }, { id: 'never', deleted: true }] }, made.key);
j = await r.json();
ok(j.removed === 1 && (await imports()).length === 1, 'deleted removes (and an unknown id removes nothing)', JSON.stringify(j));
r = await post({ entries: [{ id: 'x1', team: 5 }, { id: 'x2', team: 5, teleopPollen: 'lots' }] }, made.key);
j = await r.json();
ok(r.status === 400 && /entries\[1\]\.teleopPollen/.test(j.error) && (await imports()).length === 1, 'malformed: 400 with where, nothing saved', j.error);
r = await post('{not json', made.key);
ok(r.status === 400, 'not JSON: 400');
r = await post({ entries: Array.from({ length: 101 }, (_, i) => ({ id: `e${i}`, team: 1 })) }, made.key);
ok(r.status === 413, 'over 100 entries: 413');
// Over the limit: this minute's calls at 60.
const keyRef = adb.doc(`scoutKeys/${sha(made.key)}`);
await keyRef.update({ use: { minute: Math.floor(Date.now() / 60000), calls: 60, day: new Date().toISOString().slice(0, 10), entries: 10 } });
r = await post({ entries: [entries[0]] }, made.key);
ok(r.status === 429 && Number(r.headers.get('retry-after')) > 0, 'over 60 a minute: 429 with Retry-After', r.status);
await keyRef.update({ use: { minute: 0, calls: 0, day: new Date().toISOString().slice(0, 10), entries: 4999 } });
r = await post({ entries }, made.key);
ok(r.status === 429, 'over 5,000 a day: 429');
await keyRef.update({ use: {} });
const kd = (await keyRef.get()).data();
ok(kd.received >= 6 && kd.lastUsedAt > 0, 'last used and entries received kept', JSON.stringify({ received: kd.received }));
// A second key for the same partner updates the same docs.
const second = await owner.call({ action: 'make', name: 'Stallyn Scout' });
r = await post({ entries: [entries[0]] }, second.key);
j = await r.json();
ok(j.updated === 1 && (await imports()).length === 1, 'a new key for the same partner updates, never doubles', JSON.stringify(j));
await owner.call({ action: 'revoke', id: made.id });
r = await post({ entries }, made.key);
ok(r.status === 401, 'a revoked key: 401');
ok((await owner.call({ action: 'list' })).keys.find((k) => k.id === made.id).revoked === true, 'revoked shows in the list');

// ---------- rules: imports ----------
const anImport = (await imports())[0].id;
ok(!(await denied(getDoc(doc(owner.db, 'scoutImports', anImport)))), 'the owner reads imports before the launch');
ok(await denied(getDoc(doc(member.db, 'scoutImports', anImport))), 'a teammate doesn’t, before the launch');
await adb.doc('settings/controls').set({ v4Live: true });
ok(!(await denied(getDocs(collection(member.db, 'scoutImports')))), 'everyone does once 4.0 is live');
ok(await denied(setDoc(doc(owner.db, 'scoutImports', 'x'), { team: 1 })), 'nobody writes imports from the app');
ok(await denied(deleteDoc(doc(owner.db, 'scoutImports', anImport))), 'nor deletes them');

// ---------- rules: scoutData ----------
const data = (who, extra = {}) => ({ kind: 'match', team: 16759, event: 'DEMO', d: { teleopPollen: 3 }, by: who.name, byUid: who.uid, at: 1, ...extra });
ok(!(await denied(setDoc(doc(member.db, 'scoutData', 's1'), data(member)))), 'a teammate saves a match’s details as themself');
ok(await denied(setDoc(doc(member.db, 'scoutData', 's2'), data(member, { by: 'Asher Mosseri' }))), 'not as someone else');
ok(await denied(setDoc(doc(member.db, 'scoutData', 's3'), data(member, { byUid: owner.uid }))), 'not with another device');
ok(await denied(setDoc(doc(member.db, 'scoutData', 's4'), data(member, { kind: 'meme' }))), 'only match, pit or claim');
ok(await denied(setDoc(doc(member.db, 'scoutData', 's5'), data(member, { d: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, i])) }))), 'at most 40 fields');
ok(await denied(setDoc(doc(member.db, 'scoutData', 's6'), data(member, { coins: 5 }))), 'no other fields');
const other = await device('Ana Ruiz');
ok(await denied(updateDoc(doc(other.db, 'scoutData', 's1'), { d: { teleopPollen: 9 } })), 'another teammate can’t change it');
ok(!(await denied(updateDoc(doc(manager.db, 'scoutData', 's1'), { d: { teleopPollen: 4 } }))), 'team management can');
ok(await denied(updateDoc(doc(manager.db, 'scoutData', 's1'), { by: 'Leonard Brandt' })), 'but not whose it is');
ok(!(await denied(updateDoc(doc(member.db, 'scoutData', 's1'), { d: { teleopPollen: 5 }, updatedAt: 2 }))), 'its scout changes it');
ok(await denied(deleteDoc(doc(other.db, 'scoutData', 's1'))), 'another teammate can’t delete it');
ok(!(await denied(deleteDoc(doc(member.db, 'scoutData', 's1')))), 'its scout deletes it');

// ---------- rules: who's watching a robot (kind 'claim') ----------
const mine = `claim-${member.uid}`;
const claim = (who, extra = {}) => data(who, { kind: 'claim', d: { match: 'Q1', at: 1 }, ...extra });
ok(!(await denied(setDoc(doc(member.db, 'scoutData', mine), claim(member)))), 'a teammate says they’re watching a robot');
ok(!(await denied(setDoc(doc(member.db, 'scoutData', mine), claim(member, { team: 9794, d: { match: 'Q2', at: 2 }, at: 2 })))), 'and then the next one, in the same place');
ok(await denied(setDoc(doc(member.db, 'scoutData', `claim-${other.uid}`), claim(member))), 'not in someone else’s place');
ok(await denied(setDoc(doc(other.db, 'scoutData', mine), claim(other))), 'nobody writes over yours');
ok(await denied(setDoc(doc(member.db, 'scoutData', 's7'), claim(member))), 'only one a person: no other id');
ok(await denied(setDoc(doc(member.db, 'scoutData', `claim-${member.uid}`), claim(member, { by: 'Ana Ruiz' }))), 'nor with someone else’s name');
// A match or a pit scout in someone's place would keep them from ever saying it.
const third = await device('Sofia Moreau');
for (const kind of ['match', 'pit']) {
  ok(await denied(setDoc(doc(member.db, 'scoutData', `claim-${third.uid}`), data(member, { kind }))), `no ${kind} in someone else’s place`);
  ok(await denied(setDoc(doc(member.db, 'scoutData', mine), data(member, { kind }))), `nor your own turned into a ${kind}`);
}
ok(await denied(setDoc(doc(member.db, 'scoutData', 'claim-nobody'), data(member))), 'nor with any claim- id');
ok(await denied(setDoc(doc(manager.db, 'scoutData', `claim-${third.uid}`), data(manager, { kind: 'pit' }))), 'nor does team management');
ok(!(await denied(setDoc(doc(third.db, 'scoutData', `claim-${third.uid}`), claim(third)))), 'so their place is free');
ok(!(await denied(setDoc(doc(member.db, 'scoutData', 'pclaim-1'), data(member, { kind: 'pit' })))), 'any other id is fine');
ok(!(await denied(getDoc(doc(other.db, 'scoutData', mine)))), 'the others see it');
ok(!(await denied(deleteDoc(doc(member.db, 'scoutData', mine)))), 'and it goes when they’re done');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
