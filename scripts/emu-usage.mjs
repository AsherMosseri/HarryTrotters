// Emulator check: the owner's Usage page on the server (functions/usage.js),
// with the real handler and the real rules:
// - only the owner can ask
// - the team is the Roster and team management: accounts that only signed in
//   are listed apart and don't change the percent
// - pet food (a ledger line with no purchases doc) counts as Market use, and
//   a perk (both a ledger line and a purchases doc) counts once
// - Learn: the server keeps answers a day in quizState (functions/learn.js)
// - Pet City: the app notes a visit in cityVisits, only for yourself
// - a game's all-time plays are never fewer than its last 30 days
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixc3 "node scripts/emu-usage.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import { bankStore } from '../functions/bankStore.js';
import { SOURCE as CODE_BANKS } from './quiz-fixture.mjs';
import { learnFunctions } from '../functions/learn.js';
import { usageFunctions } from '../functions/usage.js';
import { teamDay } from '../functions/shared/coins.js';
import { teamShare } from '../functions/shared/usage.js';

// Only ever against the emulator (see emu-pet-fun-full.mjs).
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
const refused = (p) => p.then(() => 'let in', (e) => e.code);

const OWNER = 'Asher Mosseri';
const NOW = Date.now();
const DAY = 86400000;
const personId = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Kim was called Kimmy before.
const rename = Object.assign((n) => (n === 'Kimmy Oda' ? 'Kim Oda' : n), { aliases: (n) => (n === 'Kim Oda' ? ['Kim Oda', 'Kimmy Oda'] : [n]) });

// ---------- a made-up team ----------
const batch = db.batch();
batch.set(db.doc('settings/managers'), { names: ['Rosa Vega'] });
for (const n of ['Kim Oda', 'Bo Li', 'Ana Ruiz']) batch.set(db.doc(`roles/${personId(n)}`), { name: n });
batch.set(db.doc('roles/lee-park'), { name: 'Lee Park', removed: true });
// Signed in: two of the team, a test name, a spare account and someone removed.
for (const [i, n] of ['Kimmy Oda', 'Bo Li', 'Test', 'Spare Account', 'Lee Park', OWNER].entries()) batch.set(db.doc(`people/dev${i}`), { name: n });
batch.set(db.doc('members/uid-owner'), { name: OWNER, admin: true, via: 'password' });
batch.set(db.doc('members/uid-kim'), { name: 'Kim Oda', via: 'password' });
// The Market: pet food is only a ledger line; a perk is a line and a purchase.
batch.set(db.doc('coins/a'), { type: 'spend', what: 'market', item: 'pet:treat', person: 'Bo Li', amount: 3, at: NOW - 5000 });
batch.set(db.doc('coins/b'), { type: 'spend', what: 'market', item: 'perk:p1', person: 'Bo Li', amount: 30, at: NOW - 4000 });
batch.set(db.doc('purchases/b'), { kind: 'perk', item: 'perk:p1', person: 'Bo Li', at: NOW - 4000 });
batch.set(db.doc('coins/c'), { type: 'refund', person: 'Bo Li', amount: 30, item: 'perk:p1', at: NOW - 3000 });
// Pet battles: 4 finished lately (none with coins on them), 1 declined, 2 long
// ago, and one of Trotbot's tournament matches.
const card = (id, at, game, extra = {}) => batch.set(db.doc(`channels/arcade/messages/${id}`), { by: 'Test', at, cmd: { name: 'battle', game }, ...extra });
batch.set(db.doc('channels/arcade'), { name: 'arcade' });
for (let i = 0; i < 4; i++) card(`new${i}`, NOW - (i + 2) * DAY, { how: 'ko' });
card('no', NOW - DAY, { how: 'declined' });
card('old1', NOW - 80 * DAY, { how: 'rounds' });
card('old2', NOW - 90 * DAY, { how: 'ko' });
card('oldno', NOW - 90 * DAY, { how: 'expired' });
card('cup', NOW - 2 * DAY, { how: 'ko' }, { by: 'Trotbot', bot: true });
card('cupno', NOW - 2 * DAY, { how: 'gone' }, { by: 'Trotbot', bot: true });
for (const [id, ago, people] of [['j1', 2, 3], ['j2', 70, 5]])
  batch.set(db.doc(`channels/arcade/messages/${id}`), { by: 'Trotbot', bot: true, at: NOW - ago * DAY, cmd: { name: 'jackpot', draw: { people } } });
await batch.commit();

// ---------- Learn, played for real ----------
const banks = bankStore(db, { fallback: CODE_BANKS });
const { quizNext, quizAnswer } = learnFunctions({ db, renamer: async () => rename, personId, banks });
const asKim = (data) => ({ auth: { uid: 'uid-kim' }, data });
for (let i = 0; i < 3; i++) {
  const { question } = await quizNext.run(asKim({ bank: 'rules' }));
  await new Promise((r) => setTimeout(r, 450));
  await quizAnswer.run(asKim({ id: question.id, answer: 0 }));
}
const today = teamDay(NOW);
eq((await db.doc('quizState/kim-oda').get()).get('days'), { [today]: 3 }, 'three answers, right or wrong, are three that day');

// ---------- Pet City, from the app, under the real rules ----------
const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, appId: '1:1:web:1' });
const auth = getAuth(app);
connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
const fdb = getFirestore(app);
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
connectFirestoreEmulator(fdb, host, Number(port));
const { user } = await signInAnonymously(auth);
const visit = (id, data) => refused(setDoc(doc(fdb, 'cityVisits', id), data));
const mine = { day: today, person: 'Kim Oda', at: NOW };
eq(await visit(`${today}_kim-oda`, mine), 'permission-denied', 'not before signing in');
await db.doc(`members/${user.uid}`).set({ name: 'Kim Oda', via: 'password' });
eq(await visit(`${today}_kim-oda`, mine), 'let in', 'your own visit is noted');
eq(await visit(`${today}_kim-oda`, { ...mine, at: NOW + 1 }), 'let in', 'again from another device: the same doc');
eq(await visit(`${today}_bo-li`, { ...mine, person: 'Bo Li' }), 'permission-denied', 'not somebody else’s');
eq(await visit(`2026-01-01_kim-oda`, mine), 'permission-denied', 'the id has to be that day');
eq(await visit(`${today}_kim-oda`, { ...mine, extra: 1 }), 'permission-denied', 'nothing else in it');
eq(await visit(`${today}_kim-oda-2`, mine), 'permission-denied', 'one doc a day: no other id for the same day');
eq(await visit('someday-xx_kim-oda', { ...mine, day: 'someday-xx' }), 'permission-denied', 'and it has to be a day');
// Renamed since this device joined: the id has the new name, like the app writes it.
await db.doc(`members/${user.uid}`).update({ name: 'Kimmy Oda' });
await db.doc('settings/names').set({ renames: { 'Kimmy Oda': 'Kim Oda' } });
eq(await visit(`${today}_kim-oda`, mine), 'let in', 'after a rename: still your own day');
await db.doc(`members/${user.uid}`).update({ name: 'Kim Oda' });
eq(await refused(getDoc(doc(fdb, 'cityVisits', `${today}_kim-oda`))), 'permission-denied', 'the app can’t read them');
eq(await refused(deleteDoc(doc(fdb, 'cityVisits', `${today}_kim-oda`))), 'permission-denied', 'or delete them');

// ---------- the page ----------
const { usage } = usageFunctions({ db, renamer: async () => rename });
eq(await refused(usage.run(asKim({}))), 'permission-denied', 'a teammate can’t open Usage');
const res = await usage.run({ auth: { uid: 'uid-owner' }, data: {} });
const u = res.usage;
eq(u.people.map((p) => p.name).sort(), ['Ana Ruiz', OWNER, 'Bo Li', 'Kim Oda', 'Rosa Vega'].sort(), 'the team: the Roster and team management');
eq(u.others.sort(), ['Spare Account', 'Test'], 'accounts that aren’t on it, listed apart');
eq(teamShare(u.weeks.at(-1).active, u.people.length), 40, '2 of 5 active: 40%, not 2 of 7');
const f = (id) => u.features.find((x) => x.id === id);
const sum = (id) => f(id).weeks.reduce((a, b) => a + b, 0);
eq([sum('market'), f('market').people.at(-1)], [2, 1], 'Market: the pet treat and the perk, once each');
eq([sum('learn'), sum('city')], [3, 1], 'Learn: 3 answers; Pet City: one visit');
const g = (id) => u.games.find((x) => x.id === id);
eq([g('battle').plays, g('battle').total], [4, 6], 'pet battles: 4 in 30 days, 6 all time');
eq([g('jackpot').plays, g('jackpot').total], [3, 8], 'jackpot: people in the draws, both ways');
eq([g('chess').plays, g('chess').total], [0, 0], 'never played');
eq((await usage.run({ auth: { uid: 'uid-owner' }, data: {} })).cached, true, 'kept for the next time');
// Opening it again reuses the saved one; Refresh reads again, however new that is.
await db.doc('scoutEntries/late').set({ createdBy: 'Ana Ruiz', createdAt: new Date() });
const scouted = (r) => [r.cached, r.usage.features.find((x) => x.id === 'scouting').weeks.reduce((x, y) => x + y, 0)];
const [again, fresh] = [await usage.run({ auth: { uid: 'uid-owner' }, data: {} }), await usage.run({ auth: { uid: 'uid-owner' }, data: { refresh: true } })];
eq([scouted(again), scouted(fresh)], [[true, 0], [false, 1]], 'opened again: the saved one; Refresh: read again');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
