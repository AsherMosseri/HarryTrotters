// Emulator check for the requests rules (Feature requests, 4.0's Feedback;
// functions/shared/feedback.js): a create from an older app (no type, no
// tags) still saves, the new optional type and up to 3 tags save, a wrong
// type or a 4th tag is refused, members still only change their own vote,
// and the owner retags. Also the Bug screenshot folder in Storage.
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,storage --project demo-bugfix "node scripts/emu-requests.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, deleteField, doc, FieldPath, getFirestore, setDoc, updateDoc } from 'firebase/firestore';
import { connectStorageEmulator, deleteObject, getStorage, ref, uploadBytes } from 'firebase/storage';
import { feedbackFields } from '../functions/shared/feedback.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-bugfix';
const adb = adminDb(adminApp({ projectId: PROJECT }, 'admin'));

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

async function device(name, { admin = false } = {}) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  let storage = null;
  if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
    storage = getStorage(app);
    const [sh, sp] = process.env.FIREBASE_STORAGE_EMULATOR_HOST.split(':');
    connectStorageEmulator(storage, sh, Number(sp));
  }
  const { user } = await signInAnonymously(auth);
  await adb.doc(`members/${user.uid}`).set({ name, via: 'password', ...(admin ? { admin: true } : {}) });
  return { db, storage, name, uid: user.uid };
}
const ok = async (p) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e.code || String(e);
  }
};
const base = (d) => ({ text: 'Dark mode for the robot tab', by: d.name, byUid: d.uid, at: Date.now(), status: 'new', votes: {} });

const owner = await device('Asher Mosseri', { admin: true });
const mia = await device('Mia Chen');
const leo = await device('Leonard Brandt');

// Creates.
eq(await ok(setDoc(doc(mia.db, 'requests', 'old'), base(mia))), 'ok', 'an older app (no type, no tags): saves');
eq(await ok(setDoc(doc(mia.db, 'requests', 'kind'), { ...base(mia), kind: 'style' })), 'ok', 'a profile style request: saves as before');
eq(await ok(setDoc(doc(mia.db, 'requests', 'bug'), { ...base(mia), ...feedbackFields({ type: 'bug', tags: ['Chat', 'Speed'] }) })), 'ok', 'a Bug with 2 tags: saves');
eq(await ok(setDoc(doc(mia.db, 'requests', 'three'), { ...base(mia), type: 'change', tags: ['Tasks', 'Chat', 'Pets'] })), 'ok', '3 tags: saves');
eq(await ok(setDoc(doc(mia.db, 'requests', 'idea'), { ...base(mia), type: 'idea', tags: [] })), 'ok', 'an Idea with no tags: saves');
eq(await ok(setDoc(doc(mia.db, 'requests', 'four'), { ...base(mia), type: 'idea', tags: ['Tasks', 'Chat', 'Pets', 'Speed'] })), 'permission-denied', 'a 4th tag: refused');
eq(await ok(setDoc(doc(mia.db, 'requests', 'weird'), { ...base(mia), type: 'rant' })), 'permission-denied', 'an unknown type: refused');
eq(await ok(setDoc(doc(mia.db, 'requests', 'str'), { ...base(mia), tags: 'Chat' })), 'permission-denied', 'tags that aren’t a list: refused');
eq(await ok(setDoc(doc(mia.db, 'requests', 'shot'), { ...base(mia), ...feedbackFields({ type: 'bug', shot: { id: 'p', path: 'feedback/p/x', url: 'u', thumbUrl: 't' } }) })), 'ok', 'a Bug with a screenshot: saves');
eq(await ok(setDoc(doc(mia.db, 'requests', 'as-leo'), { ...base(mia), by: 'Leonard Brandt' })), 'permission-denied', 'as someone else: still refused');

// Updates.
eq(await ok(updateDoc(doc(leo.db, 'requests', 'bug'), new FieldPath('votes', 'Leonard Brandt'), true)), 'ok', 'a member’s own 👍: saves');
eq(await ok(updateDoc(doc(leo.db, 'requests', 'bug'), { tags: ['Games'] })), 'permission-denied', 'a member retagging: refused');
eq(await ok(updateDoc(doc(mia.db, 'requests', 'bug'), { type: 'idea' })), 'permission-denied', 'the author changing the type: refused (only the owner triages)');
eq(await ok(updateDoc(doc(owner.db, 'requests', 'old'), { type: 'bug', tags: ['Sign-in'], updatedBy: 'Asher Mosseri' })), 'ok', 'the owner retags an old request');
eq((await adb.doc('requests/old').get()).data().tags, ['Sign-in'], 'and it sticks');
eq(await ok(updateDoc(doc(owner.db, 'requests', 'old'), { tags: deleteField() })), 'ok', 'the owner clears the tags');

// The Bug screenshot folder.
if (mia.storage) {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const meta = (d) => ({ contentType: 'image/jpeg', customMetadata: { uid: d.uid } });
  eq(await ok(uploadBytes(ref(mia.storage, 'feedback/f1/a.jpg'), jpeg, meta(mia))), 'ok', 'storage: a member uploads a screenshot');
  eq(await ok(uploadBytes(ref(mia.storage, 'feedback/f1/b.png'), jpeg, { contentType: 'image/png', customMetadata: { uid: mia.uid } })), 'storage/unauthorized', 'storage: not a JPEG: refused');
  eq(await ok(uploadBytes(ref(mia.storage, 'feedback/f1/c.jpg'), jpeg, meta(leo))), 'storage/unauthorized', 'storage: naming another device: refused');
  eq(await ok(deleteObject(ref(leo.storage, 'feedback/f1/a.jpg'))), 'storage/unauthorized', 'storage: someone else deleting it: refused');
  eq(await ok(deleteObject(ref(mia.storage, 'feedback/f1/a.jpg'))), 'ok', 'storage: the uploader deletes it');
} else console.log('(storage emulator not running: storage checks skipped)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
