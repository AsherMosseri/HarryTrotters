// Emulator check for "seen follows the account" (src/seen.js): the flags live
// on each person's own chatReads record.
// - you can save yours, and it leaves how far you've read each chat alone
// - nobody else can read or write them, not even team management
// - someone new: nothing there at first (the server says so, not the device's
//   copy), and the record starts with the first chat reads
// - someone renamed on the Roster keeps them (onRename moves the record)
// Names are made up. Run (needs a dummy functions/.secret.local):
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixe1 "node scripts/emu-seen.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, onSnapshot, setDoc } from 'firebase/firestore';
import { accountKind, deviceSeen, mergeSeen, seenPatch } from '../src/seen.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-fixe1';
const db = adminDb(adminApp({ projectId: PROJECT }, 'admin'));

let pass = 0;
let fail = 0;
// Firestore gives a map's keys back in its own order.
const sorted = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const eq = (got, want, msg) => {
  const ok = JSON.stringify(sorted(got)) === JSON.stringify(sorted(want));
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const refused = async (p) => {
  try {
    await p;
    return false;
  } catch (e) {
    return e.code === 'permission-denied';
  }
};
const until = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
};

const device = async (app, name, extra = {}) => {
  const a = initializeApp({ apiKey: 'demo', projectId: PROJECT }, app);
  const auth = getAuth(a);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
  const fs = getFirestore(a);
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  connectFirestoreEmulator(fs, host, Number(port));
  const { user } = await signInAnonymously(auth);
  await db.doc(`members/${user.uid}`).set({ name, via: 'password', ...extra });
  return fs;
};
const RORY = 'Rory Vale';
const phone = await device('phone', RORY);
const laptop = await device('laptop', RORY);
const sam = await device('sam', 'Sam Ortiz');
const pat = await device('pat', 'Pat Quinn', { admin: true });
const mine = (fs) => doc(fs, 'chatReads/rory-vale');
// The two calls exactly as the app makes them (firebaseStore.js).
const saveSeen = (fs, seen) => setDoc(mine(fs), { owner: RORY, seen }, { merge: true });
const saveReads = (fs, reads) => setDoc(mine(fs), { owner: RORY, reads }, { merge: true });
const listen = (fs) =>
  new Promise((ok, no) => {
    const off = onSnapshot(mine(fs), { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) return;
      off();
      ok({ seen: snap.data()?.seen || {}, had: snap.exists() });
    }, no);
  });

// ---- brand new ----
const first = await listen(phone);
eq(first, { seen: {}, had: false }, 'someone new: the server says there’s nothing');
eq(accountKind({ loaded: true, ...first, joined: Date.now() }), 'new', '…so they get the welcome');
eq(await refused(saveSeen(phone, { welcome: 1 })), true, 'flags alone can’t start the record (the app waits for the chat reads)');
await saveReads(phone, { general: 100, 'dm:rory-vale_sam-ortiz': 5 });

// ---- the phone's flags go up, and the reads stay ----
const old = mergeSeen(deviceSeen({ version: '3.12.0', welcomed: true, tips: { shifts: 7 }, now: 50 }), {});
await saveSeen(phone, seenPatch(old, {}));
eq((await db.doc('chatReads/rory-vale').get()).data(), { owner: RORY, reads: { general: 100, 'dm:rory-vale_sam-ortiz': 5 }, seen: { welcome: 50, version: '3.12.0', tips: { shifts: 7 } } }, 'the flags are saved, and how far they’ve read each chat is untouched');

// ---- another device ----
const there = await listen(laptop);
eq(accountKind({ loaded: true, ...there }), 'known', 'on another device: not new');
eq(seenPatch(mergeSeen(deviceSeen({}), there.seen), there.seen), null, '…and nothing to write');
await saveSeen(laptop, { version: '4.0.0', flow: { hello: 60, tour: 70 }, tips: { chat: 80 } });
await saveReads(laptop, { general: 200 });
eq((await getDoc(mine(phone))).data(), { owner: RORY, reads: { general: 200, 'dm:rory-vale_sam-ortiz': 5 }, seen: { welcome: 50, version: '4.0.0', flow: { hello: 60, tour: 70 }, tips: { shifts: 7, chat: 80 } } }, 'both devices’ flags add up');

// ---- nobody else ----
eq(await refused(getDoc(mine(sam))), true, 'a teammate can’t read them');
eq(await refused(setDoc(mine(sam), { owner: RORY, seen: { version: '9.0.0' } }, { merge: true })), true, '…or write them');
eq(await refused(setDoc(mine(sam), { owner: 'Sam Ortiz', reads: {}, seen: {} })), true, '…or take the record over');
eq(await refused(getDoc(mine(pat))), true, 'team management can’t read them');
eq(await refused(setDoc(mine(pat), { owner: RORY, seen: {} }, { merge: true })), true, '…or write them');

// ---- renamed on the Roster ----
await db.doc('settings/names').set({ renames: { [RORY]: 'Rory Vane' } });
const moved = await until(async () => {
  const d = await db.doc('chatReads/rory-vane').get();
  return d.exists ? d.data() : null;
});
eq(moved?.seen, { welcome: 50, version: '4.0.0', flow: { hello: 60, tour: 70 }, tips: { shifts: 7, chat: 80 } }, 'a new name keeps what was seen');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
