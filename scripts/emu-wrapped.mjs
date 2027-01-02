// Emulator check for Season Wrapped's server calls (4.0, functions/wrapped.js),
// against the Firestore emulator with the real callable handler and a
// stand-in for notify. Made-up people and numbers only.
// - without 4.0: "Coming soon." for every call, and nothing written
// - preview / open / close: team management only
// - preview: everyone's numbers, worked out fresh, nothing stored; DMs and
//   deleted messages never count; a private channel counts only your own
// - open: a double tap and two managers at once open it once: one lock,
//   stored numbers (one doc per person, one for the team), one Trotbot post
//   in #general and one notification each (4.0 people only)
// - a lock someone holds: "Opening now."; a stale lock (a try that died) is taken over
// - closed and opened again: the same numbers, no second post or notification
// - time: minutes with the app open, per device, only your own, and never in
//   a manager's preview
// - mine: your own numbers and the team's, under an old name too; watched once
// - share: one card per place per person (double tap, two phones at once),
//   only #general or a DM you're in, built from the stored numbers
// - the rules: the app can read settings/wrapped but not write it, and can't
//   read or write the stored numbers
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-wrapped "node scripts/emu-wrapped.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, setDoc, updateDoc, getFirestore } from 'firebase/firestore';
import { wrappedFunctions } from '../functions/wrapped.js';
import { v4Functions } from '../functions/v4.js';
import { teamDay } from '../functions/shared/coins.js';
import { addDay } from '../functions/shared/streaks.js';
import { OPEN_LOCK_MS, WRAPPED_POST, shareMsgId } from '../functions/shared/wrapped.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-wrapped';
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
const OLD_MIA = 'Mia Chan'; // her old spelling
const LEO = 'Leonard Brandt';
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const rename = Object.assign((n) => (n === OLD_MIA ? MIA : n), { aliases: (n) => (n === MIA ? [MIA, OLD_MIA] : [n]) });
const HOUR = 3600000;
let now = Date.parse('2027-04-20T20:00:00-04:00');
const v4 = v4Functions({ db, owner: OWNER, clock: { now: () => now } });
const sent = [];
const notify = async (list) => {
  for (const n of list) sent.push(n);
};
let tokens = 0;
const { wrapped } = wrappedFunctions({ db, renamer: async () => rename, personId, v4For: v4.v4For, notify, clock: () => now, token: () => `t${++tokens}` });
const call = (uid, data) => wrapped.run({ auth: { uid }, data });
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

// ---------- the team and a made-up season ----------
for (const [uid, name, admin] of [
  ['u-owner', OWNER, true],
  ['u-owner-ipad', OWNER, true],
  ['u-dan', DAN, true],
  ['u-mia', MIA, false],
  ['u-mia-ipad', MIA, false],
  ['u-leo', LEO, false],
])
  await db.doc(`members/${uid}`).set({ name, via: 'password', ...(admin && { admin: true }) });
await db.doc('settings/managers').set({ names: [OWNER, DAN] });
for (const n of [MIA, LEO]) await db.doc(`roles/${personId(n)}`).set({ name: n, title: '', grade: 10, subteams: [] });
const today = teamDay(now);
const at = (day, h) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00-05:00`);
const START = '2026-09-12';
const days = [];
for (let d = START; d < today; d = addDay(d, 7)) days.push(d);
let n = 0;
for (const d of days) {
  await db.doc(`shifts/s${n++}`).set({ person: OLD_MIA, start: at(d, 16), end: at(d, 19), area: 'coding' }); // under her old name
  await db.doc(`shifts/s${n++}`).set({ person: LEO, start: at(d, 17), end: at(d, 19), area: 'build' });
  await db.doc(`shifts/s${n++}`).set({ person: OWNER, start: at(d, 15), end: at(d, 18) });
}
await db.doc('tasks/t1').set({ title: 'Intake', status: 'done', assignees: [MIA], doneAt: at(days[3], 18), completedAt: at(days[3], 18) });
await db.doc('labLogs/l1').set({ person: MIA, day: days[2], at: at(days[2], 19), areas: ['coding'], note: 'Auto', workedWith: [LEO], photos: [{ url: 'https://photos.test/auto.jpg', thumbUrl: 'https://photos.test/auto-small.jpg' }, { url: 'javascript:alert(1)' }] });
await db.doc('labLogs/l2').set({ person: LEO, day: days[3], at: at(days[3], 19), areas: ['build'], note: 'Drive base', photos: [{ url: 'https://photos.test/base.jpg' }] });
await db.doc('settings/team').set({ competitions: [{ name: 'Emu Qualifier', start: days[3], code: 'EMUQ1' }], pastResults: { EMUQ1: { rank: { rank: 3, of: 18, wins: 4, losses: 1, ties: 0 } } } });
await db.doc('channels/general').set({ name: 'general' });
await db.doc('privateChannels/pit').set({ name: 'pit', members: [MIA, LEO] });
const msg = (conv, id, by, text, extra = {}) => db.doc(`channels/${conv}/messages/${id}`).set({ by, at: at(days[4], 18), text, ...extra });
await msg('general', 'm1', MIA, 'Robot works 🎉🎉');
await msg('general', 'm2', OLD_MIA, 'Auto done 🎉');
await msg('general', 'm3', MIA, 'oops wrong chat', { deleted: true });
await msg('pit', 'p1', MIA, 'pit time 🔧');
await msg('pit', 'p2', LEO, 'on my way 🔧🔧🔧');
await db.doc('dms/d1').set({ people: [MIA, LEO] });
await db.doc('dms/d1/messages/x1').set({ by: MIA, at: at(days[4], 18), text: 'secret 😈😈😈😈😈' });
await db.doc('dms/d2').set({ people: [OWNER, LEO] });
await setControls({ v4Live: false });

const stored = async () => (await db.collection('wrapped').get()).docs.map((d) => d.id);
const posts = async () => (await db.collection('channels/general/messages').get()).docs.filter((d) => d.id === WRAPPED_POST('2026')).length;

// ---------- without 4.0 ----------
for (const action of ['mine', 'watched', 'share', 'time', 'preview', 'open', 'close']) eq(title(await attempt('u-mia', { action, start: START })), 'Coming soon.', `no 4.0: ${action} says Coming soon.`);
eq(title(await attempt('u-dan', { action: 'open', start: START })), 'Coming soon.', 'a manager without 4.0: Coming soon.');
eq(await stored(), [], 'no 4.0: nothing written');
eq(title(await attempt('nobody', { action: 'mine' })), 'threw permission-denied', 'not on the team');
await setControls({ v4Live: true });

// ---------- managers only ----------
eq(title(await attempt('u-mia', { action: 'preview' })), 'Only team management can do that.', 'preview: team management only');
eq(title(await attempt('u-mia', { action: 'open', start: START })), 'Only team management can do that.', 'open: team management only');
eq(title(await attempt('u-mia', { action: 'close' })), 'Only team management can do that.', 'close: team management only');
eq(title(await attempt('u-mia', { action: 'mine' })), 'Not yet.', 'before it opens: nothing to watch');
eq(title(await attempt('u-mia', { action: 'share', conv: 'general' })), 'Not yet.', 'before it opens: nothing to share');

// ---------- time with the app open ----------
const appTimes = async () => Object.fromEntries((await db.collection('appTime').get()).docs.map((d) => [d.id, d.data()]));
eq(await appTimes(), {}, 'time: nothing saved without 4.0');
const dayA = teamDay(now);
const dayB = addDay(dayA, -1);
eq(title(await attempt('u-mia', { action: 'time', dev: 'aaaaaaaa', days: { [dayA]: 30 } })), 'ok', 'time: saved');
await call('u-mia', { action: 'time', dev: 'aaaaaaaa', days: { [dayA]: 30 } });
await call('u-mia', { action: 'time', dev: 'aaaaaaaa', days: { [dayA]: 5 } });
await Promise.all([call('u-mia', { action: 'time', dev: 'bbbbbbbb', days: { [dayA]: 15, [dayB]: 60 } }), call('u-mia', { action: 'time', dev: 'aaaaaaaa', days: { [dayA]: 45 } })]);
eq((await appTimes())[personId(MIA)], { name: MIA, days: { [dayA]: { aaaaaaaa: 45, bbbbbbbb: 15 }, [dayB]: { bbbbbbbb: 60 } } }, 'time: each device’s total, never twice, two at once');
await call('u-mia', { action: 'time', dev: '../people', days: { [dayA]: 99 } });
await call('u-mia', { action: 'time', dev: 'cccccccc', days: { [addDay(dayA, -90)]: 99, [addDay(dayA, 5)]: 99, x: 1 } });
await call('u-leo', { action: 'time', dev: 'dddddddd', days: { [dayA]: 20 }, name: MIA, person: MIA });
const afterTime = await appTimes();
eq([Object.keys(afterTime).sort(), Object.keys(afterTime[personId(MIA)].days).length], [[personId(LEO), personId(MIA)].sort(), 2], 'time: bad devices and days are ignored, and you can’t add to someone else’s');
await db.doc(`appTime/${personId(OLD_MIA)}`).set({ name: OLD_MIA, days: { [dayA]: { aaaaaaaa: 10 } } });

// ---------- preview ----------
const pv = await call('u-dan', { action: 'preview' });
eq([pv.ok, pv.start, pv.open], [true, START, false], 'preview: the default start is the first shift of the season');
const pm = pv.people[MIA];
eq(pm.lab.ms, days.length * 3 * HOUR, 'preview: her hours, under her old name too');
eq(Object.keys(pv.people).filter((n) => 'app' in pv.people[n]), [DAN], 'preview: only the manager’s own time with the app open');
eq(pm.fun.messages, 3, 'preview: her messages (2 in #general, 1 in a private channel; the deleted one and the DM never count)');
eq(pm.fun.topEmoji, { e: '🎉', n: 3 }, 'preview: her emoji, never from the DM');
eq(pv.people[LEO].fun.messages, 1, 'preview: private channel messages count only as their authors’ own');
eq(pv.team.messages, 2, 'preview: the team’s messages are the public channels’');
eq(pv.team.topEmoji, { e: '🎉', n: 3 }, 'preview: the team’s emoji is from public channels (the private 🔧 never counts)');
eq(pv.team.emoji.some((x) => x.e === '🔧' || x.e === '😈'), false, 'preview: no private channel or DM emoji in the team’s');
eq(title(await attempt('u-dan', { action: 'preview', start: '2099-01-01' })), 'The start can’t be in the future.', 'preview: a start in the future');
eq(await stored(), [], 'preview: nothing stored');

// ---------- what can't be opened ----------
eq(/today/.test(title(await attempt('u-dan', { action: 'open', start: today }))), true, 'open: a season that starts today is refused');
eq(/Nothing happened/.test(title(await attempt('u-dan', { action: 'open', start: addDay(today, -2) }))), true, 'open: a season with nothing in it is refused');
const shut = (await db.doc('settings/wrapped').get()).data() || {};
eq([await stored(), await posts(), shut.open === true, shut.lock || ''], [[], 0, false, ''], 'and nothing is stored, posted or open, and the lock is let go');

// Someone puts a plain message under the post's id and Leo's card's id first.
await db.doc(`channels/general/messages/${WRAPPED_POST('2026')}`).set({ by: LEO, at: 1, text: 'first!' });
await db.doc(`channels/general/messages/${shareMsgId('2026', personId(LEO))}`).set({ by: MIA, at: 1, text: 'not his' });

// ---------- open: double taps and two managers at once ----------
sent.length = 0;
const opens = await Promise.all([call('u-dan', { action: 'open', start: START }), call('u-dan', { action: 'open', start: START }), call('u-owner', { action: 'open', start: START }), call('u-owner-ipad', { action: 'open', start: START })]);
eq(opens.every((r) => r.ok), true, 'four taps at once: all fine');
eq(opens.filter((r) => !r.already).length, 1, 'only one of them opened it');
const s1 = (await db.doc('settings/wrapped').get()).data();
eq([s1.open, s1.sid, s1.from, s1.lock], [true, '2026', START, ''], 'settings/wrapped: open, the season, its start, the lock let go');
eq(await stored(), ['2026'], 'one season doc');
const peopleDocs = (await db.collection('wrapped/2026/people').get()).docs.map((d) => d.id).sort();
eq(peopleDocs, [OWNER, DAN, LEO, MIA].map(personId).sort(), 'one doc per person');
eq(await posts(), 1, 'one Trotbot post in #general');
const post = (await db.doc(`channels/general/messages/${WRAPPED_POST('2026')}`).get()).data();
eq([post.by, post.bot, post.four, post.cmd.name, post.cmd.kind, post.cmd.open], ['Trotbot', true, true, 'share', 'wrapped', 'wrapped'], 'the post (put back over a squatter): Trotbot’s, 4.0 only, a Wrapped card that opens the story');
eq(sent.map((x) => x.to).sort(), [OWNER, DAN, LEO, MIA].sort(), 'one notification each');
eq(sent.every((x) => x.open === 'wrapped' && x.type === 'announcement'), true, 'the notifications open the story');
eq(title(await attempt('u-owner', { action: 'open', start: START })), 'already', 'another tap later: already open');
// The team doc: the crew (names, titles and emoji only), the photos, the events.
const team = (await db.doc('wrapped/2026').get()).get('team');
eq(team.crew.map((c) => c.name).sort(), [OWNER, LEO, MIA].sort(), 'team doc: everyone with a Wrapped in the crew');
eq(team.crew.every((c) => Object.keys(c).sort().join() === 'emoji,name,title'), true, 'team doc: the crew has only name, title and emoji');
eq(team.photoUrls, ['https://photos.test/base.jpg', 'https://photos.test/auto-small.jpg'], 'team doc: lab log photos, newest first, only links that work');
eq(team.events.map((e) => [e.name, e.result?.rank, e.result?.of]), [['Emu Qualifier', 3, 18]], 'team doc: the event with our result');
eq(team.topEmoji?.e, '🎉', 'team doc: the team emoji from public channels');
eq([team.firstDay, typeof team.tasksByDay, typeof team.matchesByDay], [START, 'object', 'object'], 'team doc: what Drive the season needs');
eq(sent.length, 4, 'and nobody is told twice');

// ---------- mine, watched ----------
const mine = await call('u-mia', { action: 'mine' });
eq([mine.ok, mine.me.name, mine.me.lab.ms, mine.watched, !!mine.team, mine.win.sid], [true, MIA, days.length * 3 * HOUR, false, true, '2026'], 'mine: her own numbers and the team’s');
eq(mine.me.app.ms, 130 * 60000, 'mine: her own time with the app open, both devices and her old name');
eq(Object.keys(mine).includes('people'), false, 'mine: nobody else’s numbers');
await Promise.all([call('u-mia', { action: 'watched' }), call('u-mia-ipad', { action: 'watched' })]);
const w1 = (await db.doc(`wrapped/2026/people/${personId(MIA)}`).get()).get('watchedAt');
await call('u-mia', { action: 'watched' });
eq([!!w1, (await db.doc(`wrapped/2026/people/${personId(MIA)}`).get()).get('watchedAt')], [true, w1], 'watched: once, kept from the first time');
eq((await call('u-mia', { action: 'mine' })).watched, true, 'mine: watched');

// ---------- share ----------
const shares = await Promise.all([call('u-mia', { action: 'share', conv: 'general' }), call('u-mia', { action: 'share', conv: 'general' }), call('u-mia-ipad', { action: 'share', conv: 'general' })]);
eq(shares.every((r) => r.ok), true, 'a double tap and two phones: all fine');
const cards = (await db.collection('channels/general/messages').get()).docs.filter((d) => d.id === shareMsgId('2026', personId(MIA)));
eq(cards.length, 1, 'one card in #general');
const card = cards[0].data();
eq([card.by, card.four, card.cmd.kind, card.cmd.stats[0].value], [MIA, true, 'wrapped', String(days.length * 3)], 'the card: hers, 4.0 only, from the stored numbers');
eq(title(await attempt('u-mia', { action: 'share', conv: 'general' })), 'already', 'again later: already shared there');
eq(title(await attempt('u-leo', { action: 'share', conv: 'general' })), 'ok', 'a message squatting his card’s id: his card goes there');
const leoCard = (await db.doc(`channels/general/messages/${shareMsgId('2026', personId(LEO))}`).get()).data();
eq([leoCard.by, leoCard.text.includes('not his')], [LEO, false], 'and the squatter’s words are gone');
eq(title(await attempt('u-mia', { action: 'share', conv: 'dm:d1' })), 'ok', 'in a DM she’s in: fine (another place)');
eq((await db.doc('dms/d1').get()).get('lastBy'), MIA, 'the DM shows it as the last message');
eq(title(await attempt('u-mia', { action: 'share', conv: 'dm:d2' })), 'Not here.', 'a DM she isn’t in: refused');
eq(title(await attempt('u-mia', { action: 'share', conv: 'pit' })), 'threw invalid-argument', 'another channel: refused');
eq(title(await attempt('u-mia', { action: 'share', conv: '../../members/u-mia' })), 'threw invalid-argument', 'a made-up place: refused');

// ---------- the lock ----------
await call('u-dan', { action: 'close' });
eq((await db.doc('settings/wrapped').get()).get('open'), false, 'closed');
eq(title(await attempt('u-mia', { action: 'mine' })), 'Not yet.', 'closed: nothing to watch');
await db.doc('settings/wrapped').update({ lock: 'someone', lockAt: now - 60000 });
const busy = await call('u-owner', { action: 'open', start: START });
eq([busy.busy, busy.note?.title], [true, 'Opening now.'], 'someone else holds the lock: Opening now.');
await db.doc('settings/wrapped').update({ lock: 'someone', lockAt: now - OPEN_LOCK_MS - 1000 });
sent.length = 0;
await db.doc(`shifts/s-late`).set({ person: LEO, start: at(today, 9), end: at(today, 12) });
const again = await call('u-owner', { action: 'open', start: START });
eq([again.ok, !!again.already], [true, false], 'a stale lock (a try that died): taken over, opened again');
eq((await call('u-leo', { action: 'mine' })).me.lab.ms, pv.people[LEO].lab.ms, 'opened again: the same numbers as the first time');
eq([await posts(), sent.length], [1, 0], 'opened again: no second post, nobody told again');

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
  eq(await tryIt(() => getDoc(doc(fdb, 'settings/wrapped'))), 'ok', 'the app can read settings/wrapped (is it open?)');
  eq(await tryIt(() => setDoc(doc(fdb, 'settings/wrapped'), { open: true, sid: '2026' })), 'permission-denied', 'the app can’t write settings/wrapped');
  eq(await tryIt(() => getDoc(doc(fdb, 'wrapped/2026'))), 'permission-denied', 'the app can’t read the team’s stored numbers');
  eq(await tryIt(() => getDoc(doc(fdb, `wrapped/2026/people/${personId(LEO)}`))), 'permission-denied', 'the app can’t read anyone’s stored numbers');
  eq(await tryIt(() => setDoc(doc(fdb, `wrapped/2026/people/${personId(MIA)}`), { lab: { ms: 1e12 } })), 'permission-denied', 'the app can’t write its own numbers');
  eq(await tryIt(() => getDoc(doc(fdb, `appTime/${personId(MIA)}`))), 'permission-denied', 'the app can’t read anyone’s time with the app open');
  eq(await tryIt(() => setDoc(doc(fdb, `appTime/${personId(MIA)}`), { days: {} })), 'permission-denied', 'and can’t write it');
  eq(await tryIt(() => setDoc(doc(fdb, `channels/general/messages/${shareMsgId('2027', personId(MIA))}`), { by: MIA, byUid: user.uid, at: Date.now(), text: 'x', cmd: { name: 'share', kind: 'wrapped' } })), 'permission-denied', 'the app can’t post a Wrapped card itself');
  eq(await tryIt(() => updateDoc(doc(fdb, `channels/general/messages/${WRAPPED_POST('2026')}`), { text: 'edited' })), 'permission-denied', 'the app can’t edit Trotbot’s post');
} else console.log('(auth emulator not running: rules checks skipped)');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
