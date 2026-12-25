// Emulator check for the Lab log page's server calls (4.0,
// functions/labLogTools.js), against the Firestore emulator with the real
// callable handler and a stand-in for notify:
// - thread: without 4.0 "Coming soon." and nothing written; one reactions
//   message per log however it's asked for (again, a double tap, two phones
//   at once); a message someone put under its id first is replaced; a log
//   that isn't there, a made-up id, reactions off, lab log off: refused
// - nudge: team management only; one notification ("Log what you did on
//   Tue, Dec 15") that opens the log form for that day's shift; at most once
//   a day per log, also with a double tap and two managers at once; again
//   the next day; refused when they logged, had no shift long enough, it was
//   older than the missing-logs window (two school weeks), it's you, or the lab log is off
// - the rules: the app can't read or write labNudges, can't post or edit a
//   reactions message, can react on one, and can post and edit its own comments
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-lablog "node scripts/emu-lablog.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { FieldPath, connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, updateDoc } from 'firebase/firestore';
import { labLogFunctions } from '../functions/labLogTools.js';
import { v4Functions } from '../functions/v4.js';
import { teamDay } from '../functions/shared/coins.js';
import { commentData, entryMsgId, isEntry, nudgeLine } from '../functions/shared/labPage.js';
import { addDay } from '../functions/shared/streaks.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-lablog';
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
const DAN = 'Daniel Reyes';
const MIA = 'Mia Chen';
const LEO = 'Leonard Brandt';
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const rename = Object.assign((n) => n, { aliases: (n) => [n] });
const HOUR = 3600000;
const DAY = 24 * HOUR;
let now = Date.now();
const v4clock = { now: () => now };
const v4 = v4Functions({ db, owner: OWNER, clock: v4clock });
const sent = [];
const notify = async (list) => {
  for (const n of list) sent.push(n);
};
const { labLogTools } = labLogFunctions({ db, renamer: async () => rename, personId, v4For: v4.v4For, teamDay, notify, clock: () => now });
const call = (uid, data) => labLogTools.run({ auth: { uid }, data });
const attempt = async (uid, data) => {
  try {
    return await call(uid, data);
  } catch (e) {
    return { threw: e.code || String(e) };
  }
};
const title = (r) => r?.note?.title ?? (r?.threw ? `threw ${r.threw}` : r?.already ? 'already' : r?.ok ? 'ok' : JSON.stringify(r));
// v4For caches the setting for a while: move the clock past it.
const setControls = async (d) => {
  await db.doc('settings/controls').set(d);
  now += 10 * 60000;
};

// ---------- the team, the logs and the shifts ----------
const today = teamDay(now);
const dayAgo = (n) => addDay(today, -n);
const at = (day, h) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00-05:00`);
await db.doc('members/u-owner').set({ name: OWNER, via: 'password', admin: true });
await db.doc('members/u-owner-ipad').set({ name: OWNER, via: 'password', admin: true });
await db.doc('members/u-dan').set({ name: DAN, via: 'password', admin: true });
await db.doc('members/u-mia').set({ name: MIA, via: 'password' });
await db.doc('members/u-leo').set({ name: LEO, via: 'password' });
await db.doc('channels/lab-log').set({ name: 'lab-log', topic: 'What we did at the lab' });
await setControls({ v4Live: false });
const D1 = dayAgo(1);
const D2 = dayAgo(2);
const D3 = dayAgo(3);
const D4 = dayAgo(4);
const OLD = dayAgo(20);
const logA = `${D1}_mia-chen`;
const logB = `${D2}_mia-chen`;
const logC = `${D3}_mia-chen`;
for (const id of [logA, logB, logC]) await db.doc(`labLogs/${id}`).set({ person: MIA, day: id.slice(0, 10), at: at(id.slice(0, 10), 18), areas: ['coding'], note: 'Tuned auto' });
await db.doc('shifts/s-mia-1').set({ person: MIA, start: at(D1, 16), end: at(D1, 18) });
await db.doc('shifts/s-leo-2').set({ person: LEO, start: at(D2, 15), end: at(D2, 16) });
await db.doc('shifts/s-leo-2b').set({ person: LEO, start: at(D2, 17), end: at(D2, 18) });
await db.doc('shifts/s-leo-3').set({ person: LEO, start: at(D3, 12), end: at(D3, 12) + 10 * 60000 }); // 10 minutes
await db.doc('shifts/s-leo-4').set({ person: LEO, start: at(D4, 16), end: at(D4, 18) });
await db.doc('shifts/s-leo-old').set({ person: LEO, start: at(OLD, 16), end: at(OLD, 18) });
const entries = async () => (await db.collection('channels/lab-log/messages').get()).docs.filter((d) => d.id.startsWith('labentry-'));

// ---------- thread: the reactions message ----------
eq(title(await attempt('u-mia', { action: 'thread', id: logA })), 'Coming soon.', 'no 4.0: Coming soon.');
eq((await entries()).length, 0, 'no 4.0: nothing written');
eq(title(await attempt('u-owner', { action: 'thread', id: logA })), 'ok', 'the owner (4.0): the reactions message is made');
const e1 = (await db.doc(`channels/lab-log/messages/${entryMsgId(logA)}`).get()).data();
eq([isEntry(e1), e1.four, e1.by, e1.at], [true, true, 'Trotbot', at(D1, 18)], 'a 4.0-only Trotbot message, at the log’s time');
eq(title(await attempt('u-owner', { action: 'thread', id: logA })), 'already', 'asked again: already there');
const twice = await Promise.all([call('u-owner', { action: 'thread', id: logB }), call('u-owner', { action: 'thread', id: logB })]);
eq(twice.every((r) => r.ok), true, 'a double tap: both fine');
const phones = await Promise.all([call('u-owner', { action: 'thread', id: logC }), call('u-owner-ipad', { action: 'thread', id: logC }), call('u-owner', { action: 'thread', id: logC })]);
eq(phones.every((r) => r.ok), true, 'two devices at once: all fine');
eq((await entries()).map((d) => d.id).sort(), [logA, logB, logC].map(entryMsgId).sort(), 'one reactions message per log, however many taps');
await db.doc(`channels/lab-log/messages/${entryMsgId(logA)}`).update({ 'reactions.👏': { 'u-mia': MIA } });
eq(title(await attempt('u-owner', { action: 'thread', id: logA })), 'already', 'asked again after a reaction: already');
eq((await db.doc(`channels/lab-log/messages/${entryMsgId(logA)}`).get()).get('reactions'), { '👏': { 'u-mia': MIA } }, 'and the reactions stay');
// Someone else's message under the id first.
const logD = `${D4}_mia-chen`;
await db.doc(`labLogs/${logD}`).set({ person: MIA, day: D4, at: at(D4, 18), areas: ['cad'] });
await db.doc(`channels/lab-log/messages/${entryMsgId(logD)}`).set({ by: MIA, byUid: 'u-mia', text: 'mine', at: 1, labEntry: true, labLog: logD, four: true, reactions: { '🔥': { x: 'Fake' } } });
eq(title(await attempt('u-owner', { action: 'thread', id: logD })), 'ok', 'a squatter under the id: replaced');
const e4 = (await db.doc(`channels/lab-log/messages/${entryMsgId(logD)}`).get()).data();
eq([e4.bot, e4.by, e4.text, e4.reactions], [true, 'Trotbot', '', {}], 'the squatter’s words and reactions are gone');
eq(title(await attempt('u-owner', { action: 'thread', id: `${D1}_nobody` })), 'That log is gone.', 'a log that isn’t there');
eq(title(await attempt('u-owner', { action: 'thread', id: '../../members/u-owner' })), 'threw invalid-argument', 'a made-up id');
eq(title(await attempt('u-owner', { action: 'what' })), 'threw invalid-argument', 'a made-up action');
eq(title(await attempt('nobody', { action: 'thread', id: logA })), 'threw permission-denied', 'not on the team');
await setControls({ v4Live: true, off: ['reactions'] });
eq(title(await attempt('u-mia', { action: 'thread', id: `${D1}_leonard-brandt` })), 'Not right now.', 'reactions off: refused');
eq(title(await attempt('u-owner', { action: 'thread', id: logA })), 'already', 'reactions off: the owner still can');
await setControls({ v4Live: true, labLog: 'off' });
eq(title(await attempt('u-mia', { action: 'thread', id: logA })), 'The lab log is off right now.', 'lab log off: refused');
await setControls({ v4Live: false });

// ---------- nudge ----------
const nudges = async () => (await db.collection('labNudges').get()).docs.map((d) => d.id).sort();
eq(title(await attempt('u-dan', { action: 'nudge', person: LEO, day: D2 })), 'Coming soon.', 'a manager without 4.0: Coming soon.');
await setControls({ v4Live: true });
eq(title(await attempt('u-mia', { action: 'nudge', person: LEO, day: D2 })), 'Only team management can do that.', 'a member: refused');
eq([sent.length, (await nudges()).length], [0, 0], 'refused: nothing sent, nothing written');
eq(title(await attempt('u-owner', { action: 'nudge', person: LEO, day: D2 })), 'ok', 'team management nudges');
eq(sent.length, 1, 'one notification');
eq([sent[0].to, sent[0].type, sent[0].title, sent[0].open, sent[0].tag], [LEO, 'shift', nudgeLine(D2), 'lablog:s-leo-2b', `nudge-${D2}_leonard-brandt`], 'to Leo: “Log what you did on …”, opening the log form for that day’s last shift');
eq(sent[0].title, `Log what you did on ${new Date(`${D2}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}`, 'the words');
const n1 = (await db.doc(`labNudges/${D2}_leonard-brandt`).get()).data();
eq([n1.on, n1.person, n1.day, n1.count, n1.by], [teamDay(now), LEO, D2, 1, OWNER], 'the nudge is remembered (server only)');
eq(title(await attempt('u-dan', { action: 'nudge', person: LEO, day: D2 })), 'already', 'again the same day: already, no second one');
eq(sent.length, 1, 'still one notification');
sent.length = 0;
const rush = await Promise.all([
  call('u-owner', { action: 'nudge', person: LEO, day: D4 }),
  call('u-owner-ipad', { action: 'nudge', person: LEO, day: D4 }),
  call('u-dan', { action: 'nudge', person: LEO, day: D4 }),
  call('u-dan', { action: 'nudge', person: LEO, day: D4 }),
]);
eq(rush.every((r) => r.ok), true, 'a double tap and two managers at once: all fine');
eq([rush.filter((r) => !r.already).length, sent.length], [1, 1], 'and exactly one notification');
sent.length = 0;
now += DAY;
eq(title(await attempt('u-owner', { action: 'nudge', person: LEO, day: D2 })), 'ok', 'the next day: one more');
eq([sent.length, (await db.doc(`labNudges/${D2}_leonard-brandt`).get()).get('count')], [1, 2], 'one notification, counted');
now -= DAY;
sent.length = 0;
eq(title(await attempt('u-owner', { action: 'nudge', person: MIA, day: D1 })), 'Already logged.', 'logged already: refused');
eq(title(await attempt('u-owner', { action: 'nudge', person: LEO, day: D1 })), 'Nothing to log.', 'no shift that day: refused');
eq(title(await attempt('u-owner', { action: 'nudge', person: LEO, day: D3 })), 'Nothing to log.', 'a 10-minute shift: refused');
eq(title(await attempt('u-owner', { action: 'nudge', person: LEO, day: OLD })), 'Too long ago.', '20 days ago: refused');
eq(title(await attempt('u-owner', { action: 'nudge', person: LEO, day: addDay(today, 1) })), 'Too long ago.', 'tomorrow: refused');
eq(title(await attempt('u-owner', { action: 'nudge', person: OWNER, day: D2 })), 'That’s you.', 'yourself: refused');
eq(title(await attempt('u-owner', { action: 'nudge', person: LEO, day: 'Tuesday' })), 'threw invalid-argument', 'not a day');
eq(title(await attempt('u-owner', { action: 'nudge', person: '', day: D2 })), 'threw invalid-argument', 'nobody');
await setControls({ v4Live: true, labLog: 'off' });
eq(title(await attempt('u-dan', { action: 'nudge', person: LEO, day: D4 })), 'The lab log is off right now.', 'lab log off: refused');
eq(sent.length, 0, 'refused: nothing sent');
await setControls({ v4Live: true });

// ---------- the rules ----------
if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, 'mia-phone');
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const fdb = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(fdb, host, Number(port));
  const { user } = await signInAnonymously(auth);
  await db.doc(`members/${user.uid}`).set({ name: MIA, via: 'password' });
  const tryIt = async (fn) => {
    try {
      await fn();
      return 'ok';
    } catch (e) {
      return e.code || String(e);
    }
  };
  const M = 'channels/lab-log/messages';
  eq(await tryIt(() => getDoc(doc(fdb, `labNudges/${D2}_leonard-brandt`))), 'permission-denied', 'the app can’t read nudges');
  eq(await tryIt(() => setDoc(doc(fdb, `labNudges/${D1}_mia-chen`), { on: '2000-01-01' })), 'permission-denied', 'the app can’t write nudges');
  const c = commentData({ logId: logA, text: 'Nice @Leonard Brandt', roster: [LEO] }).data;
  eq(await tryIt(() => setDoc(doc(fdb, `${M}/c-mia`), { ...c, by: MIA, byUid: user.uid, at: Date.now() })), 'ok', 'a comment on a log: fine');
  eq(await tryIt(() => updateDoc(doc(fdb, `${M}/c-mia`), { text: 'Nice work @Leonard Brandt', mentions: [LEO], edited: Date.now() })), 'ok', 'editing her own comment: fine');
  eq(await tryIt(() => updateDoc(doc(fdb, `${M}/${entryMsgId(logB)}`), new FieldPath('reactions', '👏', user.uid), MIA)), 'ok', 'reacting on a log’s reactions message: fine');
  eq(await tryIt(() => updateDoc(doc(fdb, `${M}/${entryMsgId(logB)}`), { text: 'mine now' })), 'permission-denied', 'editing a reactions message: refused');
  eq(await tryIt(() => updateDoc(doc(fdb, `${M}/${entryMsgId(logB)}`), { labLog: logA })), 'permission-denied', 'moving a reactions message to another log: refused');
  eq(await tryIt(() => setDoc(doc(fdb, `${M}/x-fake`), { text: '', by: 'Trotbot', byUid: user.uid, bot: true, labEntry: true, labLog: logA, four: true, at: Date.now() })), 'permission-denied', 'the app posting a reactions message as Trotbot: refused');
} else console.log('(auth emulator not running: rules checks skipped)');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
