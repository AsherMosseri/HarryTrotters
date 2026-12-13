// Emulator check for the question banks in Firestore (step 1 of moving them
// out of the code):
//  1. the rules: nobody's app can read or write quizBanks (signed out, a
//     member, team management);
//  2. the seed (scripts/seed-quiz-banks.mjs): the first run writes, the second
//     says "unchanged", --check writes nothing, and it never prints a question;
//  3. Learn on the server path (functions/learn.js with bankStore and NO code
//     fallback): questions come from the Firestore copy and answers are
//     checked against it (a copy with every rules answer moved proves it);
//     a right answer pays coins.
// Run inside: npx firebase-tools emulators:exec --only firestore,auth --project demo-repofix "node scripts/emu-quiz-banks.mjs"
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, setDoc } from 'firebase/firestore';
import { checks } from './assert.mjs';
import { FROM_CODE, SOURCE as CODE_BANKS } from './quiz-fixture.mjs';
import { COLLECTION, META_ID, chunkId, packBanks } from '../functions/banks/pack.js';
import { bankStore } from '../functions/bankStore.js';
import { learnFunctions } from '../functions/learn.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-repofix';
const adb = adminDb(adminApp({ projectId: PROJECT }, 'admin'));
const { eq, ok, done } = checks();
const tmp = mkdtempSync(join(tmpdir(), 'quizbanks-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
// After step 2 there are no banks in the code: seed made-up ones from a file.
const fixture = join(tmp, 'fixture.json');
writeFileSync(fixture, JSON.stringify(CODE_BANKS));
const base = FROM_CODE ? {} : { BANKS_FILE: fixture };
const from = FROM_CODE ? 'the code' : 'a private copy';

// ---------- 2. the seed (first, so the rules have docs to refuse) ----------
const seed = (args = [], env = {}) =>
  execFileSync(process.execPath, ['scripts/seed-quiz-banks.mjs', ...args], { env: { ...process.env, PROJECT, ...base, ...env }, encoding: 'utf8' }).trim();
const code = packBanks(CODE_BANKS);
const first = seed();
console.log('seed 1:', first);
ok(first.startsWith(`Quiz banks seeded from ${from}`) && first.includes(code.hash.slice(0, 12)) && first.includes('was none'), 'first run: seeded, with the hash');
const second = seed();
console.log('seed 2:', second);
ok(second.startsWith('Quiz banks unchanged') && second.includes(code.hash.slice(0, 12)), 'second run: unchanged');
const meta = (await adb.doc(`${COLLECTION}/${META_ID}`).get()).data();
eq([meta.hash, meta.chunks, meta.counts], [code.hash, code.chunks.length, code.counts], 'the meta doc: hash, parts and counts');
ok(!!meta.seededAt, 'the meta doc has the seed time');
const parts = await adb.collection(COLLECTION).get();
eq(parts.size, code.chunks.length + 1, 'the parts and the meta doc, nothing else');
// The output names no question (prompts, choices or explanations).
const sample = [...CODE_BANKS.banks.rules.slice(0, 50), ...CODE_BANKS.banks.parts.slice(0, 50)].flatMap((q) => [q.prompt, q.explain, ...(q.choices || [])]).filter((t) => t && t.length > 12);
ok(!sample.some((t) => first.includes(t) || second.includes(t)), 'the seed prints no question text');

// --export refuses a path inside the repo; outside it, it saves a private copy.
const file = join(tmp, 'banks.json');
if (FROM_CODE) {
  let refused = '';
  try {
    seed(['--export', 'banks.json']);
  } catch (e) {
    refused = String(e.stderr);
  }
  ok(refused.includes('outside this repo'), '--export refuses a file inside the repo');
  ok(seed(['--export', file]).startsWith('Saved'), '--export saves a private copy');
} else writeFileSync(file, JSON.stringify(CODE_BANKS));

// ---------- 1. the rules ----------
async function device(name, member) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, `${name}-${Math.random()}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  if (member) {
    const { user } = await signInAnonymously(auth);
    await adb.doc(`members/${user.uid}`).set({ name, via: 'password', admin: member === 'manager' });
    return { db, uid: user.uid };
  }
  return { db, uid: null };
}
const refusedOp = async (p) => {
  try {
    await p;
    return false;
  } catch (e) {
    return e.code === 'permission-denied';
  }
};
const learner = await device('Pat Example', 'member');
for (const [who, d] of [
  ['signed out', await device('Nobody', null)],
  ['a member', learner],
  ['team management', await device('Morgan Example', 'manager')],
]) {
  ok(await refusedOp(getDoc(doc(d.db, COLLECTION, META_ID))), `${who}: can't read the meta doc`);
  ok(await refusedOp(getDoc(doc(d.db, COLLECTION, chunkId(code.hash, 0)))), `${who}: can't read a part`);
  ok(await refusedOp(getDocs(collection(d.db, COLLECTION))), `${who}: can't list the banks`);
  ok(await refusedOp(setDoc(doc(d.db, COLLECTION, META_ID), { hash: 'x', chunks: 1 })), `${who}: can't change the meta doc`);
  ok(await refusedOp(setDoc(doc(d.db, COLLECTION, 'new-0'), { json: '{}' })), `${who}: can't add a part`);
  ok(await refusedOp(deleteDoc(doc(d.db, COLLECTION, chunkId(code.hash, 0)))), `${who}: can't delete a part`);
}
eq((await adb.doc(`${COLLECTION}/${META_ID}`).get()).get('hash'), code.hash, 'the copy is untouched');

// ---------- 3. Learn on the server path ----------
// A private copy where every rules answer is moved one choice along (so the
// code's answer is wrong and only the Firestore copy's is right), seeded.
const moved = JSON.parse(readFileSync(file, 'utf8'));
for (const q of moved.banks.rules) if (q.kind === 'choice') q.answer = (q.answer + 1) % q.choices.length;
writeFileSync(file, JSON.stringify(moved));
const third = seed([], { BANKS_FILE: file });
console.log('seed 3:', third);
ok(third.startsWith('Quiz banks seeded from a private copy') && third.includes(`was ${code.hash.slice(0, 12)}`), 'a changed copy: seeded over the old one');
eq((await adb.collection(COLLECTION).get()).size, code.chunks.length + 1, 'the old parts were removed');

const rename = (n) => n;
rename.aliases = (n) => [n];
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const logs = [];
const store = bankStore(adb, { fallback: null, log: (m, info) => logs.push(`${m} ${JSON.stringify(info)}`) });
const learn = learnFunctions({ db: adb, renamer: async () => rename, personId, banks: store });
const call = (fn, data) => fn.run({ data, auth: { uid: learner.uid } });
const codeAnswer = new Map(CODE_BANKS.banks.rules.map((q) => [q.id, q.answer]));
const copyAnswer = new Map(moved.banks.rules.map((q) => [q.id, q.answer]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const warm = await learn.quizNext.run({ data: { warm: true } });
eq(warm, { warm: true }, 'a warm-up call still answers at once');
ok(logs.some((l) => l.includes('"source":"firestore"')), 'the warm-up loaded the Firestore copy');

let right = 0;
let wrong = 0;
let coins = 0;
for (let i = 0; i < 4; i++) {
  const next = await call(learn.quizNext, { bank: 'rules' });
  const q = next.question;
  ok(!!q && q.bank === 'rules' && q.answer === undefined && q.explain === undefined, `question ${i + 1}: from the rules bank, no answer sent`);
  if (q.kind !== 'choice') continue;
  await wait(450);
  const useCopy = i % 2 === 0;
  const given = useCopy ? copyAnswer.get(q.id) : codeAnswer.get(q.id);
  const res = await call(learn.quizAnswer, { id: q.id, answer: given });
  if (useCopy) {
    eq(res.correct, true, `question ${i + 1}: the Firestore copy’s answer is right`);
    right++;
    coins += res.coins;
  } else {
    eq(res.correct, false, `question ${i + 1}: the code’s (old) answer is wrong`);
    eq(res.answer, copyAnswer.get(q.id), `question ${i + 1}: the reveal is the Firestore copy’s answer`);
    wrong++;
  }
}
ok(right >= 1 && wrong >= 1, 'answered with both copies', { right, wrong });
ok(coins > 0, 'a right answer paid coins', coins);
const paid = await adb.collection('coins').where('person', '==', 'Pat Example').where('source', '==', 'quiz').get();
eq(paid.size, right, 'one coin record per right answer');
const progress = await call(learn.quizProgress, {});
eq(progress.totals.rules, moved.banks.rules.length, 'progress counts the Firestore copy’s questions');

// Back to the code's banks: seeded, then unchanged.
ok(seed().startsWith(`Quiz banks seeded from ${from}`), `reseeded from ${from}`);
ok(seed().startsWith('Quiz banks unchanged'), 'and unchanged after that');
ok(seed(['--check']).startsWith('Quiz banks unchanged'), '--check: unchanged');

done();
