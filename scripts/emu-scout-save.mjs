// Emulator check for how Scout saves to the real store (src/data/
// firebaseStore.js): its own code for matches and pit scouts, cut out of the
// file, against the real Firestore library and firestore.rules. A match from
// before 4.0 can be changed; nothing undefined reaches Firestore; changing a
// pit scout changes only what you changed; a photo that comes later joins it;
// the same person signed in again is still that person.
// Run (firestore and auth emulators):
//   npx firebase-tools emulators:exec --only firestore,auth --project demo-scout "node scripts/emu-scout-save.mjs"
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import * as F from 'firebase/firestore';
import { emptyMatch, fromSaved, tagsAfter, toSave } from '../src/components/scout/matchModel.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-scout';
const adb = adminDb(adminApp({ projectId: PROJECT }, 'admin'));

let pass = 0;
let fail = 0;
const ok = (cond, msg, extra = '') => {
  if (cond) pass++;
  else fail++;
  console.log(cond ? 'PASS' : 'FAIL', msg, cond ? '' : extra);
};
const src = readFileSync(new URL('../src/data/firebaseStore.js', import.meta.url), 'utf8');
const cut = (from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`${from} isn’t in firebaseStore.js anymore`);
  return src.slice(a, b);
};
const plain = src.includes('const noUndefined') ? cut('const noUndefined', '// Coins can’t wait offline'.replace('’', "'")) : '';
const make = (db) =>
  new Function('F', 'db', `const { writeBatch, doc, collection, serverTimestamp, setDoc, deleteDoc, deleteField, arrayUnion, arrayRemove, getDocFromServer, getDocsFromServer, query, where } = F; const readDoc = (d) => ({ ...d.data(), id: d.id }); ${plain}; return { ${cut('  createScoutMatch(', '  deleteScoutMatch(')} ${cut(src.includes('  createScoutPit(') ? '  createScoutPit(' : '  saveScoutPit(', src.includes('  async getScoutPit(') ? '  async uploadScoutPhoto(' : '  deleteScoutData(')} };`)(F, db);
async function device(name, admin = false, id = name) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, id);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const db = F.getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  F.connectFirestoreEmulator(db, host, Number(port));
  const { user } = await signInAnonymously(auth);
  await adb.doc(`members/${user.uid}`).set({ name, via: 'password', ...(admin ? { admin: true } : {}) });
  return { actor: { name, uid: user.uid }, store: make(db) };
}
// What went wrong, or ''.
const tried = async (fn) => {
  try {
    await fn();
    return '';
  } catch (e) {
    return String(e.message || e).slice(0, 160);
  }
};
const read = async (path) => (await adb.doc(path).get()).data();
const sam = await device('Sam Lee');
const boss = await device('Leonard Brandt', true);

/* ---------- a match from before 4.0 ---------- */
const old = { team: 7244, match: 'Q3', event: 'DEMO', ratings: { auto: 3 }, tags: ['brokeDown', 'penalties', 'fastCycles'], note: '', createdBy: sam.actor.name, createdByUid: sam.actor.uid };
await adb.doc('scoutEntries/old').set({ ...old, createdAt: new Date() });
const form = { ...fromSaved({ ...old, d: {} }), note: 'Fixed the match.' };
const { entry, detail } = toSave({ ...emptyMatch({ team: 7244 }), ...form });
const patch = { team: old.team, event: old.event, match: 'Q4', ratings: entry.ratings, tags: tagsAfter(old.tags, detail), note: entry.note };
let err = await tried(() => sam.store.updateScoutMatch('old', patch, detail, null, sam.actor));
ok(!err, 'it saves', err);
const [e1, d1] = [await read('scoutEntries/old'), await read('scoutData/old')];
ok(e1.match === 'Q4' && ['brokeDown', 'penalties', 'fastCycles'].every((t) => e1.tags.includes(t)), 'with the tags it had', JSON.stringify(e1.tags));
ok(d1?.team === 7244 && d1.event === 'DEMO' && d1.d.brokeDown === true && d1.byUid === sam.actor.uid, 'and its details have a team and an event', JSON.stringify(d1));
err = await tried(() => sam.store.updateScoutMatch('old', { match: 'Q5', ratings: {}, tags: [], note: undefined, team: 7244 }, { brokeDown: undefined, autoLeave: true }, null, sam.actor));
ok(!err, 'nothing undefined gets as far as Firestore', err);
err = await tried(() => sam.store.createScoutMatch({ team: 7244, match: 'Q6', event: 'DEMO', ratings: {}, tags: [], note: '' }, { teleopPollen: 3, endgamePark: undefined }, sam.actor));
ok(!err, 'nor from a new one', err);

/* ---------- pit scouts ---------- */
if (sam.store.createScoutPit) {
  const photo = (id) => ({ id, path: `scout/${id}`, url: `https://example.org/${id}`, at: 1 });
  err = await tried(() => sam.store.createScoutPit('pit1', { team: 7244, event: 'DEMO', d: { drivetrain: 'Tank', parksAtEnd: true, extraNotes: undefined } }, sam.actor));
  ok(!err, 'a new pit scout saves', err);
  err = await tried(() => sam.store.updateScoutPit('pit1', { add: [photo('a')] }));
  ok(!err && (await read('scoutData/pit1')).d.photos.length === 1, 'its photo joins it later', err);
  err = await tried(() => boss.store.updateScoutPit('pit1', { set: { extraNotes: 'New arm' }, unset: ['parksAtEnd'] }));
  ok(!err, 'team management changes an answer', err);
  err = await tried(() => sam.store.updateScoutPit('pit1', { set: { drivetrain: 'Swerve' }, add: [photo('b')], take: [photo('a')] }));
  const p = await read('scoutData/pit1');
  ok(!err && p.d.drivetrain === 'Swerve' && p.d.extraNotes === 'New arm' && !('parksAtEnd' in p.d) && p.by === 'Sam Lee', 'each save changes only its own answers', JSON.stringify(p.d));
  ok(String(p.d.photos.map((x) => x.id)) === 'b', 'one photo out, one in', JSON.stringify(p.d.photos));
  const ana = await device('Ana Ruiz');
  ok(/permission/i.test(await tried(() => ana.store.updateScoutPit('pit1', { set: { drivetrain: 'Other' } }))), 'another teammate can’t change it');
  ok(/permission/i.test(await tried(() => ana.store.updateScoutPit('pit1', { add: [photo('z')] }))), 'nor add a photo');

  /* ---------- the same person, signed in again (a new id) ---------- */
  const again = await device('Sam Lee', false, 'sam-2');
  ok(again.actor.uid !== sam.actor.uid, '(a new sign-in is a new id)');
  err = await tried(() => again.store.updateScoutPit('pit1', { set: { extraNotes: 'Said again' } }));
  ok(!err && (await read('scoutData/pit1')).d.extraNotes === 'Said again', 'changes the pit scout they saved before', err);
  err = await tried(() => again.store.updateScoutPit('pit1', { add: [photo('c')] }));
  ok(!err && (await read('scoutData/pit1')).d.photos.some((x) => x.id === 'c'), 'and a waiting photo joins it', err);
  await tried(() => again.store.updateScoutPit('pit1', { add: [photo('c')] }));
  ok((await read('scoutData/pit1')).d.photos.filter((x) => x.id === 'c').length === 1, 'sent twice, it’s there once');
  ok((await read('scoutData/pit1')).byUid === sam.actor.uid, 'it keeps the id it was saved with');
  await adb.doc('settings/names').set({ renames: { 'Sam Lee': 'Sam Leeds' } });
  const renamed = await device('Sam Leeds', false, 'sam-3');
  err = await tried(() => renamed.store.updateScoutPit('pit1', { set: { extraNotes: 'Renamed' } }));
  ok(!err, 'also after a new name', err);
  ok(/permission/i.test(await tried(() => ana.store.deleteScoutData('pit1'))), 'somebody else can’t delete it');
  ok(!(await tried(() => again.store.deleteScoutData('pit1'))) && !(await read('scoutData/pit1')), 'they can');

  /* ---------- a photo for one that was deleted ---------- */
  // (The app's own answer to it: cut out of Workspace.jsx.)
  const ws = readFileSync(new URL('../src/components/Workspace.jsx', import.meta.url), 'utf8');
  const from = ws.indexOf('addScoutPitPhoto: async');
  const join = (who) => new Function('store', 'actor', `return { ${ws.slice(from, ws.indexOf('takeScoutPitPhoto:', from))} }.addScoutPitPhoto`)(who.store, who.actor);
  ok(/permission/i.test(await tried(() => again.store.updateScoutPit('pit1', { add: [photo('d')] }))), '(the rules say no permission, not that it’s gone)');
  ok((await join(again)('pit1', photo('d'))) === 'gone', 'a teammate’s photo: it’s gone, quietly');
  ok((await join(boss)('pit1', photo('d'))) === 'gone', 'team management’s too');
  await boss.store.createScoutPit('pit2', { team: 7244, event: 'DEMO', d: { drivetrain: 'Tank' } }, boss.actor);
  ok(/permission/i.test(await tried(() => join(ana)('pit2', photo('e')))), 'one that is there and isn’t theirs: still no');
  ok((await join(boss)('pit2', photo('e'))) === 'in', 'joined: only when the server has it');
  const now = await ana.store.getScoutPits(7244);
  ok(now.length === 1 && now[0].id === 'pit2' && now[0].d.photos[0].id === 'e', 'a team’s pit scouts as the server has them', JSON.stringify(now));
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
