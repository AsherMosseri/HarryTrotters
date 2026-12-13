// Emulator check for task checklist taps (functions/shared/taskLists.js, the
// transaction in firebaseStore.updateTaskList): two members ticking different
// steps at the same moment keep both ticks, the rules allow it, an outsider
// is refused, and the activity line is written.
// Run inside: npx firebase-tools emulators:exec --only firestore,auth --project demo-bugfix "node scripts/emu-task-lists.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getFirestore, runTransaction, serverTimestamp } from 'firebase/firestore';
import { applyListOp } from '../functions/shared/taskLists.js';
import { describeChanges } from '../src/data/diff.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb, FieldValue } = require('firebase-admin/firestore');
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

async function device(name, member = true) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  const { user } = await signInAnonymously(auth);
  if (member) await adb.doc(`members/${user.uid}`).set({ name, via: 'password' });
  return { db, name };
}
// The same steps as firebaseStore.updateTaskList's online path.
async function tap({ db, name }, id, field, op) {
  const ref = doc(db, 'tasks', id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const prev = snap.data();
    const next = applyListOp(prev[field], op);
    if (JSON.stringify(next) === JSON.stringify(prev[field] || [])) return;
    tx.update(ref, { [field]: next, updatedAt: serverTimestamp(), updatedBy: name });
    for (const c of describeChanges(prev, { [field]: next })) tx.set(doc(collection(ref, 'activity')), { ...c, by: name, at: serverTimestamp() });
  });
}

const step = (id, text) => ({ id, text, done: false });
await adb.doc('tasks/t1').set({
  title: 'Mount the intake',
  createdBy: 'Maya Cohen',
  createdAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp(),
  completedAt: null,
  status: 'doing',
  assignees: ['Maya Cohen'],
  checklist: [step('a', 'Cut plate'), step('b', 'Drill holes'), step('c', 'Mount')],
  links: [],
});
const maya = await device('Maya Cohen');
const leonard = await device('Leonard Brandt');
const outsider = await device('Someone Else', false);

// Both tap at the same moment.
await Promise.all([tap(maya, 't1', 'checklist', { id: 'a', done: true }), tap(leonard, 't1', 'checklist', { id: 'c', done: true })]);
let t = (await adb.doc('tasks/t1').get()).data();
eq(t.checklist.map((x) => x.done), [true, false, true], 'two ticks at once: both kept');
await Promise.all([tap(maya, 't1', 'checklist', { add: step('d', 'Paint') }), tap(leonard, 't1', 'checklist', { removeId: 'b' })]);
t = (await adb.doc('tasks/t1').get()).data();
eq(t.checklist.map((x) => x.id), ['a', 'c', 'd'], 'an add and a remove at once: both kept');
await Promise.all([tap(maya, 't1', 'links', { add: 'https://a.example' }), tap(leonard, 't1', 'links', { add: 'https://b.example' })]);
t = (await adb.doc('tasks/t1').get()).data();
eq([...t.links].sort(), ['https://a.example', 'https://b.example'], 'two links added at once: both kept');
const acts = await adb.collection('tasks/t1/activity').get();
eq(acts.size >= 5, true, `activity lines written (${acts.size})`);
let refused = '';
try {
  await tap(outsider, 't1', 'checklist', { id: 'd', done: true });
} catch (e) {
  refused = e.code;
}
eq(refused, 'permission-denied', 'someone not on the team: refused');
t = (await adb.doc('tasks/t1').get()).data();
eq(t.checklist.find((x) => x.id === 'd').done, false, 'and nothing changed');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
