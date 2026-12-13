// Emulator check for Trotbot's finished-work posts (functions/doneposts.js):
// the evening "Done today" post is written once per team day (a second run,
// or two at once, finds it there), a day with nothing finished posts nothing,
// a task moved back out of Done isn't named, and a milestone's shout-out is
// written once ever, and no member can take a post's id first (the rules).
// No coins are touched.
// Run inside: npx firebase-tools emulators:exec --only firestore,auth --project demo-easy2 "node scripts/emu-done-posts.mjs"
import { createRequire } from 'node:module';
import { initializeApp as clientApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore as clientDb, setDoc } from 'firebase/firestore';
import { donePostFunctions } from '../functions/doneposts.js';
import { teamDay, teamMidnight } from '../functions/shared/coins.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-easy2';
const db = getFirestore(initializeApp({ projectId: PROJECT }, 'admin'));

let pass = 0;
let fail = 0;
const ok = (cond, msg, extra = '') => {
  if (cond) pass++;
  else fail++;
  console.log(cond ? 'PASS' : 'FAIL', msg, cond ? '' : extra);
};

// A fixed evening: 8:45 PM team time on a known day.
const DAY = '2026-12-12';
const NIGHT = teamMidnight(DAY) + (20 * 60 + 45) * 60000;
const at = (h) => new Date(teamMidnight(DAY) + h * 3600000);
const fns = donePostFunctions({ db, renamer: async () => (n) => n, timeZone: 'America/New_York', clock: { now: () => NIGHT } });
ok(teamDay(NIGHT) === DAY, 'the clock is on the test day');

// Nothing finished yet: no post.
let r = await fns.postDoneToday();
ok(r.none === true, 'nothing finished: no post', JSON.stringify(r));
ok(!(await db.doc(`channels/general/messages/doneday-${DAY}`).get()).exists, 'nothing finished: no message written');

const coinsBefore = (await db.collection('coins').get()).size;
await db.doc('tasks/a').set({ title: 'Mount the shooter', status: 'done', assignees: ['Cooper Mlezcko'], completedAt: at(15), updatedBy: 'Cooper Mlezcko' });
await db.doc('tasks/b').set({ title: 'Portfolio page', status: 'done', assignees: ['Katarina Jurasic'], completedAt: at(17), updatedBy: 'Katarina Jurasic' });
// Finished yesterday: not today's.
await db.doc('tasks/c').set({ title: 'Old thing', status: 'done', assignees: ['Ira Kumar'], completedAt: at(-5), updatedBy: 'Ira Kumar' });
// Finished today, then moved back (completedAt cleared by derivedFields).
await db.doc('tasks/d').set({ title: 'Undone thing', status: 'in_progress', assignees: ['Jackson Lucks'], completedAt: null, updatedBy: 'Jackson Lucks' });
// Deleted after finishing: not named.
await db.doc('tasks/e').set({ title: 'Trashed thing', status: 'done', assignees: ['Jackson Lucks'], completedAt: at(16), deletedAt: at(18), updatedBy: 'Jackson Lucks' });

// Two runs at the same moment: one post.
const [x, y] = await Promise.all([fns.postDoneToday(), fns.postDoneToday()]);
ok([x, y].filter((v) => v.posted).length === 1 && [x, y].filter((v) => v.already).length === 1, 'two runs at once: posted once', JSON.stringify([x, y]));
const snap = await db.doc(`channels/general/messages/doneday-${DAY}`).get();
const m = snap.data() || {};
ok(snap.exists && m.by === 'Trotbot' && m.bot === true && m.four === true && m.kind === 'doneday' && m.day === DAY, 'the post is from Trotbot, 4.0 only', JSON.stringify(m));
ok(/Mount the shooter \(Cooper\)/.test(m.text) && /Portfolio page \(Katarina\)/.test(m.text), 'names the tasks and who finished them', m.text);
ok(!/Old thing|Undone thing|Trashed thing/.test(m.text || ''), 'leaves out yesterday, moved-back and deleted tasks', m.text);
ok(m.at === NIGHT, 'posted at the run time');

// A later run the same day: already there, unchanged.
await db.doc('tasks/f').set({ title: 'Late thing', status: 'done', assignees: ['Ira Kumar'], completedAt: at(20.9), updatedBy: 'Ira Kumar' });
r = await fns.postDoneToday();
ok(r.already === true, 'a second run the same day: already posted', JSON.stringify(r));
ok((await db.doc(`channels/general/messages/doneday-${DAY}`).get()).get('text') === m.text, 'the post stays as it was');
ok((await db.collection('channels/general/messages').get()).size === 1, 'one message in #general');

// Milestone shout-out: once ever.
await db.doc('milestones/m1').set({ title: 'Before League Meet 2', done: true, start: '2026-12-01', end: '2026-12-24' });
await db.doc('tasks/g').set({ title: 'Pack the pit box', status: 'done', assignees: ['Sophia Bermudez'], milestoneId: 'm1', completedAt: at(14), updatedBy: 'Sophia Bermudez' });
const [s1, s2] = await Promise.all([fns.shoutMilestone('m1', { title: 'Before League Meet 2', done: true, owners: ['Asher Mosseri'] }), fns.shoutMilestone('m1', { title: 'Before League Meet 2', done: true, owners: ['Asher Mosseri'] })]);
ok([s1, s2].filter((v) => v.posted).length === 1, 'milestone shout-out: once when two runs race', JSON.stringify([s1, s2]));
const shout = (await db.doc('channels/general/messages/msdone-m1').get()).data() || {};
ok(/Before League Meet 2. 1 of 1 task done/.test(shout.text) && shout.four === true && shout.kind === 'msdone' && shout.milestone === 'm1', 'the shout-out names the milestone, 4.0 only', JSON.stringify(shout));
r = await fns.shoutMilestone('m1', { title: 'Before League Meet 2', done: true, owners: ['Asher Mosseri'] });
ok(r.already === true, 'ticked Done again later: no second shout-out', JSON.stringify(r));

ok((await db.collection('coins').get()).size === coinsBefore, 'no coins written');

// A member can't take tomorrow's post id (or a milestone's) ahead of Trotbot,
// but still posts normally.
const app = clientApp({ apiKey: 'demo', projectId: PROJECT }, 'member');
const auth = getAuth(app);
connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
const cdb = clientDb(app);
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
connectFirestoreEmulator(cdb, host, Number(port));
const { user } = await signInAnonymously(auth);
await db.doc(`members/${user.uid}`).set({ name: 'Cooper Mlezcko', via: 'password' });
const msg = { text: 'hi', by: 'Cooper Mlezcko', byUid: user.uid, at: Date.now(), mentions: [], taskIds: [], replyTo: null, reactions: {}, photo: null };
const tries = async (id) => setDoc(doc(cdb, 'channels/general/messages', id), msg).then(() => true, () => false);
ok((await tries('regular-id-123')) === true, 'a member posts a normal message');
ok((await tries('doneday-2026-12-13')) === false, 'a member can’t take a Done today id');
ok((await tries('msdone-m2')) === false, 'a member can’t take a milestone shout-out id');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
