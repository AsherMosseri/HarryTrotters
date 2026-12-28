// Emulator check: Launch 4.0 (Controls) with the real function (coinSeason
// { action: 'launch' } in functions/coinSeason.js). 4.0 and its new coin
// season start together or not at all, and only once:
// - one launch: 4.0 is on, one new season, open loans closed
// - pressed again, or on two devices at the same moment: one season
// - an error partway changes nothing, and trying again works
// - with the new season unticked, coins are left alone
// - turned back off, it can be launched again
// - only the owner, and the coin season tool still works by itself
// All names are made up. Run (needs a dummy functions/.secret.local):
//   npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixc3 "node scripts/emu-launch.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { RESET_WORD } from '../functions/shared/coinSeason.js';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('FIRESTORE_EMULATOR_HOST isn’t set: run this inside emulators:exec (see the top of this file).');
  process.exit(1);
}
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-fixc3';
const db = adminDb(adminApp({ projectId: PROJECT }, 'admin'));

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// A device: its own app, signed in, as this member.
let devices = 0;
async function device(name, more = {}) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, appId: `1:1:web:${++devices}` }, `d${devices}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const fns = getFunctions(app, 'us-central1');
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const { user } = await signInAnonymously(auth);
  await db.doc(`members/${user.uid}`).set({ name, via: 'password', ...more });
  const call = async (data) => {
    const r = await httpsCallable(fns, 'coinSeason')(data).then((x) => x.data, (e) => ({ error: e.message }));
    return r.ok ? 'ok' : r.note?.title || r.error;
  };
  const again = async () => (await httpsCallable(fns, 'coinSeason')({ action: 'launch', confirm: RESET_WORD, reset: true })).data.note?.body;
  return { call, again, launch: (reset = true) => call({ action: 'launch', confirm: RESET_WORD, reset }) };
}
const OWNER = 'Asher Mosseri';
const phone = await device(OWNER, { admin: true });
const laptop = await device(OWNER, { admin: true });
const mate = await device('Bo Li');
const ALREADY = '4.0 is already on for everyone.';

const controls = db.doc('settings/controls');
const season = db.doc('settings/coinSeason');
// The team before 4.0: coins, an open loan, a game going on, some switches set.
async function before() {
  for (const c of ['coinSeasons', 'gameSecrets', 'loans', 'bank']) await db.recursiveDelete(db.collection(c));
  await season.delete();
  await controls.set({ off: ['polls'], v4Live: false, by: OWNER, updatedAt: 1 });
  await db.doc('bank/bo-li').set({ name: 'Bo Li', net: 900, since: 1, recent: [] });
  await db.doc('bank/mia-fox').set({ name: 'Mia Fox', net: -40, since: 1, recent: [] });
  await db.doc('loans/l1').set({ borrower: 'Bo Li', lender: 'Mia Fox', status: 'active', history: [], terms: { amount: 50 } });
}
// What's there now: is 4.0 on, the season, seasons saved, Bo's coins, the loan.
async function now() {
  const [c, s, all, bo, loan] = await Promise.all([controls.get(), season.get(), db.collection('coinSeasons').get(), db.doc('bank/bo-li').get(), db.doc('loans/l1').get()]);
  return [c.get('v4Live'), s.get('n') || 1, all.size, bo.get('net'), loan.get('status')];
}
const NOTHING = [false, 1, 0, 900, 'active'];
const LAUNCHED = [true, 2, 1, 0, 'cancelled'];

// ---------- one launch ----------
await before();
eq((await mate.launch()).startsWith('Only the owner can do that.'), true, 'a teammate can’t launch');
eq(await phone.call({ action: 'launch', reset: true }), 'Type RESET to start a new season.', 'nor can a call without the confirmation');
eq(await now(), NOTHING, 'and nothing changed');
eq(await phone.launch(), 'ok', 'the owner launches 4.0');
eq(await now(), LAUNCHED, '4.0 is on, with one new season and the loan closed');
const c = (await controls.get()).data();
eq([Object.keys(c).sort(), c.off, c.by, Number.isInteger(c.v4LiveAt)], [['by', 'off', 'updatedAt', 'v4Live', 'v4LiveAt'], ['polls'], OWNER, true], 'the other switches are as they were');

// ---------- pressed again ----------
eq(await phone.launch(), ALREADY, 'pressed again: refused');
eq(await laptop.launch(false), ALREADY, 'and from another device');
eq([await now(), (await controls.get()).get('v4LiveAt')], [LAUNCHED, c.v4LiveAt], 'still one new season, and the launch time stays');

eq(await phone.again(), 'This press changed nothing. Coin season 2 is on.', 'and it names the season (the first answer may have been lost)');

// ---------- two at once ----------
for (let i = 1; i <= 3; i++) {
  await before();
  const both = await Promise.all([phone.launch(), laptop.launch(), phone.launch()]);
  eq([both.filter((x) => x === 'ok').length, await now()], [1, LAUNCHED], `three presses at the same moment, round ${i}: one season (${both.join(' / ')})`);
}

// ---------- an error partway, then again ----------
await before();
await db.doc('bank/mia-fox').set({ name: 'Mia Fox', net: -40, recent: 'broken' });
eq((await phone.launch()) === 'ok', false, 'an error in the middle of the reset');
eq(await now(), NOTHING, 'nothing changed: 4.0 is off, no new season, coins and loan as before');
await db.doc('bank/mia-fox').set({ name: 'Mia Fox', net: -40, recent: [] });
eq(await phone.launch(), 'ok', 'trying again works');
eq(await now(), LAUNCHED, 'with one new season');

await before();
const many = db.batch();
for (let i = 0; i < 250; i++) many.set(db.doc(`gameSecrets/g${i}`), { at: 1 });
await many.commit();
eq(await phone.launch(), 'Too much is going on to reset right now.', 'too many games going on');
eq(await now(), NOTHING, 'nothing changed');
await db.recursiveDelete(db.collection('gameSecrets'));
eq([await phone.launch(), await now()], ['ok', LAUNCHED], 'later it works, with one new season');

// ---------- without a new season, off and on again, the season tool ----------
await before();
eq([await phone.launch(false), await now()], ['ok', [true, 1, 0, 900, 'active']], 'the new season unticked: only 4.0');
await controls.set({ v4Live: false }, { merge: true });
eq([await phone.launch(), await now()], ['ok', LAUNCHED], 'turned back off, it can be launched again');
eq([await phone.call({ action: 'reset', confirm: RESET_WORD }), (await now()).slice(0, 3)], ['ok', [true, 3, 2]], 'the coin season tool still starts one with 4.0 on');
eq([await phone.call({ action: 'undo' }), (await now()).slice(0, 2)], ['ok', [true, 2]], 'and undoes it');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
