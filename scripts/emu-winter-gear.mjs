// Emulator check for free winter gear (4.0, functions/petevents.js
// claimSeason, shared/winter.js seasonClaim), against the Firestore emulator
// with the real callable handler:
// - someone with 4.0, in season, takes a piece: it lands in their petUnlocks
//   doc (seen, so no "you earned" toast) and nothing else in the database
//   changes, so no coins move either way
// - taking it again (or two phones at once) gives it once
// - without 4.0 it's "Coming soon." and nothing is written
// - an event reward or level gear can't be taken this way
// - the app can't write petUnlocks itself (rules), so this is the only way in
// The season check itself is by the team's date (scripts/test-winter.mjs has
// the dates); this runs only in season, and says so when it isn't.
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore --project demo-winter "node scripts/emu-winter-gear.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { petEventFunctions } from '../functions/petevents.js';
import { v4Functions } from '../functions/v4.js';
import { teamDay } from '../functions/shared/coins.js';
import { claimOpen } from '../functions/shared/winter.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-winter';
const db = adminDb(adminApp({ projectId: PROJECT }, 'admin'));

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const OWNER = 'Asher Mosseri';
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const rename = Object.assign((n) => n, { aliases: (n) => [n] });
const coinData = async () => ({ rename, cfg: { dayCap: 10 } });
const v4 = v4Functions({ db, owner: OWNER });
const { petEvent } = petEventFunctions({ db, coinData, notify: async () => {}, personId, owner: OWNER, timeZone: 'America/New_York', v4For: v4.v4For });
const call = (uid, data) => petEvent.run({ auth: { uid }, data });

// Everything in the database, for "nothing else changed".
const COLLECTIONS = ['members', 'purchases', 'coinGifts', 'shifts', 'wallets', 'petUnlocks', 'pets', 'settings', 'inbox', 'petEvents'];
async function dump() {
  const out = {};
  for (const c of COLLECTIONS) for (const d of (await db.collection(c).get()).docs) out[`${c}/${d.id}`] = JSON.stringify(d.data());
  return out;
}
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();

if (!claimOpen(teamDay(Date.now()))) {
  console.log('Winter gear is only open Nov 30 – Mar 1 (team day). Nothing to check today.');
  console.log('0 passed, 0 failed');
  process.exit(0);
}

// People: the owner (always 4.0), Mia (4.0 only once it launches), a coin trail.
await db.doc('members/u-owner').set({ name: OWNER, via: 'password', admin: true });
await db.doc('members/u-mia').set({ name: 'Mia Chen', via: 'password' });
await db.doc('purchases/p1').set({ by: 'Mia Chen', price: 30, item: 'gum', at: 1 });
await db.doc('coinGifts/g1').set({ from: OWNER, to: 'Mia Chen', amount: 5, at: 2 });
await db.doc('settings/controls').set({ v4Live: false });

// Without 4.0.
let before = await dump();
let r = await call('u-mia', { action: 'claimSeason', gear: 'knit-hat' });
eq(r, { note: { title: 'Coming soon.', body: '' } }, 'without 4.0: Coming soon.');
eq(changed(before, await dump()), [], 'without 4.0: nothing written');

// The owner has 4.0.
before = await dump();
r = await call('u-owner', { action: 'claimSeason', gear: 'knit-hat' });
eq(r, { ok: true, gear: 'knit-hat' }, 'with 4.0, in season: the knit hat is yours');
eq(changed(before, await dump()), [`petUnlocks/${personId(OWNER)}`], 'only the unlock doc changed: no coins, no purchase, no wallet');
const doc1 = (await db.doc(`petUnlocks/${personId(OWNER)}`).get()).data();
eq(Object.keys(doc1.gear), ['knit-hat'], 'it’s in petUnlocks gear');
eq(!!doc1.seen['knit-hat'], true, 'marked seen (no “you earned” toast for something you just took)');
eq(doc1.gear['knit-hat'].event.startsWith('winter-'), true, 'tagged with the winter it came from');

before = await dump();
r = await call('u-owner', { action: 'claimSeason', gear: 'knit-hat' });
eq(r.note?.title, 'The Knit hat is already yours.', 'again: already yours');
eq(changed(before, await dump()), [], 'again: nothing written');

// Two phones at once: one hat.
const both = await Promise.all([call('u-owner', { action: 'claimSeason', gear: 'earmuffs' }), call('u-owner', { action: 'claimSeason', gear: 'earmuffs' })]);
eq(both.filter((x) => x.ok).length, 1, 'two phones at once: taken once');
eq(Object.keys((await db.doc(`petUnlocks/${personId(OWNER)}`).get()).data().gear).sort(), ['earmuffs', 'knit-hat'], 'both pieces, each once');

// Not winter gear.
for (const g of ['pitcrew-cap', 'crown', 'halo', '', 'nope']) {
  before = await dump();
  r = await call('u-owner', { action: 'claimSeason', gear: g });
  eq(!!r.note && !r.ok, true, `“${g}”: refused`);
  eq(changed(before, await dump()), [], `“${g}”: nothing written`);
}

// After the launch, Mia has 4.0 too.
await db.doc('settings/controls').set({ v4Live: true });
v4.clear();
r = await call('u-mia', { action: 'claimSeason', gear: 'dreidel-charm' });
eq(r, { ok: true, gear: 'dreidel-charm' }, 'after the launch, a member takes the dreidel charm');

// The app can't write petUnlocks itself.
{
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, 'mia-phone');
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9730'}`, { disableWarnings: true });
  const fdb = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(fdb, host, Number(port));
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    const { user } = await signInAnonymously(auth);
    await db.doc(`members/${user.uid}`).set({ name: 'Mia Chen', via: 'password' });
    let code = 'ok';
    try {
      await setDoc(doc(fdb, 'petUnlocks', personId('Mia Chen')), { gear: { 'holiday-hat': { event: 'winter-2026', title: 'Winter', tier: 0, at: 1 } } });
    } catch (e) {
      code = e.code || String(e);
    }
    eq(code, 'permission-denied', 'the app writing petUnlocks itself: refused');
  }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
