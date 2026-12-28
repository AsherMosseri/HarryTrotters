// Emulator check for "seen follows the account" (src/seen.js): the flags live
// on each person's own chatReads record.
// - you can save yours, and it leaves how far you've read each chat alone
// - nobody else can read or write them, not even team management
// - someone new: nothing there at first (the server says so, not the device's
//   copy), and the record starts with the first chat reads
// - on a bad connection someone new still gets the welcome, and an existing
//   member never does
// - someone renamed on the Roster keeps them (onRename moves the record,
//   and puts the two together when the new name already has one)
// Names are made up. Run (needs a dummy functions/.secret.local):
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixe1 "node scripts/emu-seen.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, disableNetwork, doc, enableNetwork, getDoc, getFirestore, onSnapshot, setDoc } from 'firebase/firestore';
import { HEARD_NOTHING, accountKind, deviceSeen, heard, maySaveReads, mergeSeen, seenPatch } from '../src/seen.js';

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

// ---- a bad connection ----
// The app's part of it: its listener (firebaseStore.js subscribeSeen), and the
// chat reads it marks by itself on the first open, held until they may go.
const openApp = (fs, name, id, { mine = false } = {}) => {
  let state = HEARD_NOTHING;
  let wrote = false;
  const kinds = [];
  const ref = doc(fs, `chatReads/${id}`);
  const kind = () => accountKind({ loaded: state.loaded, had: state.had, seen: state.seen, mine, joined: Date.now() });
  const reads = () => {
    if (wrote || !maySaveReads({ loaded: state.loaded, mine })) return;
    wrote = true;
    setDoc(ref, { owner: name, reads: { general: 5 } }, { merge: true }).catch(() => {});
  };
  const off = onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
    state = heard(state, { seen: snap.data()?.seen || {}, had: snap.exists(), loaded: !snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites });
    if (kinds.at(-1) !== kind()) kinds.push(kind());
    setTimeout(reads, 30);
  });
  setTimeout(reads, 300);
  return { kinds, kind, off, wrote: () => wrote };
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
{
  const fs = await device('omar', 'Omar Pike');
  await disableNetwork(fs);
  const app = openApp(fs, 'Omar Pike', 'omar-pike');
  await wait(1500);
  eq([app.kind(), app.wrote()], ['wait', false], 'brand new, no connection at first: nothing is decided, and nothing is written yet');
  await enableNetwork(fs);
  await until(() => app.kind() !== 'wait');
  eq(app.kind(), 'new', '…connected: the welcome');
  const saved = await until(async () => (await db.doc('chatReads/omar-pike').get()).data());
  await wait(500);
  eq([saved?.reads, app.kinds.includes('known')], [{ general: 5 }, false], '…and their chat reads are saved after that, without making them look like an old member');
  app.off();
}
{
  // On the team for a while, with nothing about the welcome saved yet.
  await db.doc('chatReads/lena-moss').set({ owner: 'Lena Moss', reads: { general: 50 } });
  const fs = await device('lena', 'Lena Moss');
  await disableNetwork(fs);
  const app = openApp(fs, 'Lena Moss', 'lena-moss');
  await wait(1000);
  await enableNetwork(fs);
  await until(() => app.kind() !== 'wait');
  await wait(500);
  eq(app.kinds.filter((k) => k !== 'wait'), ['known'], 'an existing member on a new device, no connection at first: never the welcome');
  app.off();
  // …and with something of theirs still waiting to be sent when it answers.
  await disableNetwork(fs);
  setDoc(doc(fs, 'chatReads/lena-moss'), { owner: 'Lena Moss', reads: { build: 9 } }, { merge: true }).catch(() => {});
  const again = openApp(fs, 'Lena Moss', 'lena-moss', { mine: true });
  await wait(500);
  await enableNetwork(fs);
  await until(() => again.kind() !== 'wait');
  await wait(500);
  eq(again.kinds.filter((k) => k !== 'wait'), ['known'], '…or with a change still waiting to be sent');
  again.off();
}

// ---- renamed on the Roster ----
await db.doc('settings/names').set({ renames: { [RORY]: 'Rory Vane' } });
const moved = await until(async () => {
  const d = await db.doc('chatReads/rory-vane').get();
  return d.exists ? d.data() : null;
});
eq(moved?.seen, { welcome: 50, version: '4.0.0', flow: { hello: 60, tour: 70 }, tips: { shifts: 7, chat: 80 } }, 'a new name keeps what was seen');

// The new name already has a record of its own (they signed in with it first).
await db.doc('chatReads/mia-holt').set({ owner: 'Mia Holt', reads: { general: 100, build: 7 }, seen: { welcome: 5, version: '4.0.0', flow: { hello: 1, look: 2, tour: 3 }, look: { first: true, season: '2026', picks: { palette: { v: 'newer', at: 90 }, theme: { v: 'guess', at: 0 } } }, coin: 2, tips: { start: 4, chat: 6 } } });
await db.doc('chatReads/mia-hale').set({ owner: 'Mia Hale', reads: { general: 200 }, seen: { version: '3.12.0', look: { picks: { palette: { v: 'older', at: 40 }, season: { v: 'only here', at: 2 }, theme: { v: 'carried', at: 2 } } }, tips: { chat: 9, shifts: 8 } } });
await db.doc('settings/names').set({ renames: { [RORY]: 'Rory Vane', 'Mia Holt': 'Mia Hale' } });
await until(async () => !(await db.doc('chatReads/mia-holt').get()).exists);
eq(
  (await db.doc('chatReads/mia-hale').get()).data(),
  { owner: 'Mia Hale', reads: { general: 200, build: 7 }, seen: { welcome: 5, version: '4.0.0', flow: { hello: 1, look: 2, tour: 3 }, look: { first: true, season: '2026', picks: { palette: { v: 'newer', at: 90 }, season: { v: 'only here', at: 2 }, theme: { v: 'carried', at: 2 } } }, coin: 2, tips: { start: 4, chat: 9, shifts: 8 } } },
  'the new name had a record too: seen under either name is seen, and each part of the look is the last one picked (never a guess over a real one)',
);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
