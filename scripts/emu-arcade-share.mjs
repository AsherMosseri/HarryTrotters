// Emulator check for the Arcade's Share (4.0, functions/arcadeShare.js,
// shared/arcadeHome.js shareFrom), against the Firestore emulator with the
// real callable handler:
// - without 4.0: "Coming soon.", nothing written
// - a finished result, an open invite, a pet best and this week's place:
//   one card, in the place picked, and nothing else changes (no coins, no
//   bank doc, no game card)
// - the same share again, a double tap, and two phones at once: one card
// - not over yet, someone else's result, a made-up game: refused, nothing written
// - places: not #announcements or #lab-log, not a private channel or DM
//   you're not in, not a channel that isn't there; a DM you're in gets its
//   list line
// - the app can't post a share card itself, take a share- id (channel or DM),
//   or change a share card's cmd; it can still react to one
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-arcadeshare "node scripts/emu-arcade-share.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { FieldPath, connectFirestoreEmulator, doc, getFirestore, setDoc, updateDoc } from 'firebase/firestore';
import { arcadeShareFunctions } from '../functions/arcadeShare.js';
import { v4Functions } from '../functions/v4.js';
import { teamWeek } from '../functions/shared/coins.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-arcadeshare';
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
const MIA = 'Mia Chen';
const LEO = 'Leonard Brandt';
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const rename = Object.assign((n) => n, { aliases: (n) => [n] });
const NOW = Date.now();
const v4 = v4Functions({ db, owner: OWNER });
const { arcadeShare } = arcadeShareFunctions({ db, renamer: async () => rename, personId, v4For: v4.v4For, clock: () => NOW });
const call = (uid, data) => arcadeShare.run({ auth: { uid }, data });
// A refusal thrown as an error (bad input) as its code.
const attempt = async (uid, data) => {
  try {
    return await call(uid, data);
  } catch (e) {
    return { threw: e.code || String(e) };
  }
};

async function dump() {
  const out = {};
  for (const c of ['members', 'coins', 'bank', 'dms', 'privateChannels', 'petGames', 'settings']) for (const d of (await db.collection(c).get()).docs) out[`${c}/${d.id}`] = JSON.stringify(d.data());
  for (const d of (await db.collectionGroup('messages').get()).docs) out[d.ref.path] = JSON.stringify(d.data());
  return out;
}
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
const shares = async (col) => (await db.collection(col).get()).docs.filter((d) => d.id.startsWith('share-'));

// ---------- the team ----------
await db.doc('members/u-owner').set({ name: OWNER, via: 'password', admin: true });
await db.doc('members/u-owner-ipad').set({ name: OWNER, via: 'password', admin: true });
await db.doc('members/u-mia').set({ name: MIA, via: 'password' });
await db.doc('members/u-leo').set({ name: LEO, via: 'password' });
await db.doc('settings/controls').set({ v4Live: false });
await db.doc('bank/asher-mosseri').set({ name: OWNER, coins: 500, week: { mon: teamWeek(NOW), net: 180, played: 9 } });
await db.doc('bank/mia-chen').set({ name: MIA, coins: 80, week: { mon: teamWeek(NOW), net: 260, played: 4 } });
await db.doc('coins/c1').set({ type: 'award', person: OWNER, amount: 10, at: NOW - 1000 });
const A = 'channels/arcade/messages';
await db.doc(`${A}/g1`).set({ by: OWNER, byUid: 'u-owner', text: '', at: NOW - 60000, cmd: { name: 'slots', status: 'done', bet: 10, net: 240 } });
await db.doc(`${A}/g2`).set({ by: OWNER, byUid: 'u-owner', text: '', at: NOW - 50000, cmd: { name: 'blackjack', status: 'playing', bet: 20 } });
await db.doc(`${A}/g3`).set({ by: 'Trotbot', bot: true, text: '', at: NOW - 40000, cmd: { name: 'chess', status: 'open', game: { a: OWNER, b: MIA, bet: 10 } } });
await db.doc(`${A}/g4`).set({ by: MIA, byUid: 'u-mia', text: '', at: NOW - 30000, cmd: { name: 'dice', status: 'done', bet: 5, net: 5 } });
await db.doc(`${A}/g5`).set({ by: 'Trotbot', bot: true, text: '', at: NOW - 20000, cmd: { name: 'chess', status: 'done', game: { a: OWNER, b: MIA, winner: MIA, bet: 20 } } });
await db.doc('privateChannels/secret').set({ name: 'secret', members: [MIA, LEO] });
await db.doc('dms/asher-mosseri--mia-chen').set({ people: [OWNER, MIA] });
await db.doc('dms/leonard-brandt--mia-chen').set({ people: [LEO, MIA] });
await db.doc('petGames/asher-mosseri').set({ person: OWNER, stack: { hard: { best: 31 } } });

// ---------- without 4.0 ----------
let before = await dump();
let r = await call('u-mia', { kind: 'result', id: 'g4', conv: 'arcade' });
eq(r, { note: { title: 'Coming soon.', body: '' } }, 'without 4.0: Coming soon.');
eq(changed(before, await dump()), [], 'without 4.0: nothing written');

// ---------- a result, to the Lounge ----------
before = await dump();
r = await call('u-owner', { kind: 'result', id: 'g1', conv: 'arcade', note: '  who’s   next?  ' });
eq(r, { ok: true, id: 'share-result-g1-asher-mosseri', conv: 'arcade' }, 'a result: shared to the Lounge');
eq(changed(before, await dump()), [`${A}/share-result-g1-asher-mosseri`], 'only the card is written: no coins, no bank doc, no game card');
const card = (await db.doc(`${A}/share-result-g1-asher-mosseri`).get()).data();
eq([card.by, card.byUid, card.four, card.text, card.cmd.name, card.cmd.key, card.cmd.line, card.cmd.open], [OWNER, 'u-owner', true, 'who’s next?', 'share', 'result-g1', 'Asher won 240 on Slots', 'arcade:play/slots'], 'the card: by the sharer, 4.0, the note, what happened, its button');
eq(['bot' in card, typeof card.cmd.game, 'status' in card.cmd, 'bet' in card.cmd], [false, 'string', false, false], 'no game state on it (just which game)');

// The same share again, from the same phone: no second card.
before = await dump();
r = await call('u-owner', { kind: 'result', id: 'g1', conv: 'arcade' });
eq(r, { ok: true, already: true, id: 'share-result-g1-asher-mosseri', conv: 'arcade' }, 'the same share again: already there');
eq(changed(before, await dump()), [], 'nothing written the second time');

// A double tap to #general: one card.
before = await dump();
const two = await Promise.all([call('u-owner', { kind: 'result', id: 'g1', conv: 'general' }), call('u-owner', { kind: 'result', id: 'g1', conv: 'general' })]);
eq(two.every((x) => x.ok), true, 'a double tap: both answered ok');
eq(two.filter((x) => x.already).length, 1, 'one posted it, the other found it');
eq((await shares('channels/general/messages')).length, 1, 'one card in #general');
eq(changed(before, await dump()), ['channels/general/messages/share-result-g1-asher-mosseri'], 'and nothing else');

// Two phones at once (the phone and the iPad, five taps): one card.
before = await dump();
const many = await Promise.all(Array.from({ length: 6 }, (_, i) => call(i % 2 ? 'u-owner-ipad' : 'u-owner', { kind: 'result', id: 'g1', conv: 'parts' })));
eq(many.every((x) => x.ok && x.id === 'share-result-g1-asher-mosseri'), true, 'two phones at once: all ok, the same card');
eq(many.filter((x) => !x.already).length, 1, 'only one of them posted it');
eq((await shares('channels/parts/messages')).length, 1, 'one card in #parts');
eq(changed(before, await dump()).length, 1, 'one write in all');

// ---------- refused ----------
const refused = async (uid, data, want, label) => {
  const b = await dump();
  const got = await attempt(uid, data);
  eq(got.note?.title || got.threw || got, want, label);
  eq(changed(b, await dump()), [], `${label}: nothing written`);
};
await refused('u-owner', { kind: 'result', id: 'g2' }, 'That game isn’t over yet.', 'a hand still going');
await refused('u-owner', { kind: 'result', id: 'g4' }, 'Only the people who played can share it.', 'someone else’s result');
await refused('u-owner', { kind: 'result', id: 'nope' }, 'That game is gone.', 'a game that isn’t there');
await refused('u-owner', { kind: 'result', id: '../g1' }, 'invalid-argument', 'a path for an id');
await refused('u-owner', { kind: 'coins', id: 'g1' }, 'invalid-argument', 'not a kind of share');
await refused('u-owner', { kind: 'invite', id: 'g1' }, 'That game is gone.', 'a casino card is not an invite');
await refused('u-mia', { kind: 'invite', id: 'g3' }, 'Coming soon.', 'without 4.0, an invite');
await refused('u-owner', { kind: 'pet', game: 'stack', mode: 'easy' }, 'No best score there yet.', 'a pet game with no best');
await refused('u-owner', { kind: 'result', id: 'g1', conv: 'announcements' }, 'invalid-argument', 'not #announcements');
await refused('u-owner', { kind: 'result', id: 'g1', conv: 'lab-log' }, 'invalid-argument', 'not #lab-log');
await refused('u-owner', { kind: 'result', id: 'g1', conv: 'a/b' }, 'invalid-argument', 'not a path');
await refused('u-owner', { kind: 'result', id: 'g1', conv: 'secret' }, 'Not here.', 'not a private channel I’m not in');
await refused('u-owner', { kind: 'result', id: 'g1', conv: 'dm:leonard-brandt--mia-chen' }, 'Not here.', 'not a DM I’m not in');
await refused('u-owner', { kind: 'result', id: 'g1', conv: 'made-up' }, 'Not here.', 'not a channel that isn’t there');
eq(await attempt(null, { kind: 'result', id: 'g1' }), { threw: 'unauthenticated' }, 'signed out: refused');

// ---------- the other kinds ----------
r = await call('u-owner', { kind: 'invite', id: 'g3', conv: 'dm:asher-mosseri--mia-chen' });
eq([r.ok, r.id], [true, 'share-invite-g3-asher-mosseri'], 'my invite, to a DM I’m in');
const inv = (await db.doc('dms/asher-mosseri--mia-chen/messages/share-invite-g3-asher-mosseri').get()).data();
eq([inv.cmd.line, inv.cmd.open, inv.cmd.button], ['Asher wants to play Chess', 'arcade:game/g3', 'Join'], 'the invite card opens the game');
const dmDoc = (await db.doc('dms/asher-mosseri--mia-chen').get()).data();
eq([dmDoc.lastBy, dmDoc.lastText, dmDoc.lastAt], [OWNER, 'Asher wants to play Chess', NOW], 'the DM’s list line');
r = await call('u-owner', { kind: 'result', id: 'g5' });
eq([r.ok, r.conv], [true, 'arcade'], 'a loss, to the Lounge (the default place)');
r = await call('u-owner', { kind: 'pet', game: 'stack', mode: 'hard' });
eq([r.ok, (await db.doc(`${A}/${r.id}`).get()).get('cmd.line')], [true, 'Asher’s best in Pet Stack (hard): 31 high'], 'a pet best (read from the server’s petGames doc)');
r = await call('u-owner', { kind: 'week' });
eq([r.ok, (await db.doc(`${A}/${r.id}`).get()).get('cmd.line')], [true, 'Asher is #2 on this week’s casino board (+180)'], 'my place this week (read from the bank docs)');
eq((await db.doc('bank/asher-mosseri').get()).get('coins'), 500, 'still 500 coins: sharing moves none');
eq((await db.collection('coins').get()).size, 1, 'and no coin lines');

// ---------- after the launch ----------
await db.doc('settings/controls').set({ v4Live: true });
v4.clear();
r = await call('u-mia', { kind: 'result', id: 'g4' });
eq([r.ok, r.id], [true, 'share-result-g4-mia-chen'], 'after launch: Mia shares her own win');
await refused('u-mia', { kind: 'result', id: 'g4', conv: 'team-management' }, 'Not here.', 'not team management’s channel');
r = await call('u-mia', { kind: 'result', id: 'g5', conv: 'secret' });
eq(r.ok, true, 'a private channel she’s in: fine');
await db.doc('settings/controls').set({ v4Live: true, channelsOff: ['parts'], off: ['dms'] });
await refused('u-mia', { kind: 'result', id: 'g4', conv: 'parts' }, 'Not here.', 'a channel switched off');
await refused('u-mia', { kind: 'result', id: 'g4', conv: 'dm:asher-mosseri--mia-chen' }, 'Not here.', 'DMs switched off');
await db.doc('settings/controls').set({ v4Live: true });

// ---------- the rules: only the server makes share cards ----------
if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT }, 'mia-phone');
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const fdb = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(fdb, host, Number(port));
  const { user } = await signInAnonymously(auth);
  await db.doc(`members/${user.uid}`).set({ name: MIA, via: 'password' });
  const tryWrite = async (fn) => {
    try {
      await fn();
      return 'ok';
    } catch (e) {
      return e.code || String(e);
    }
  };
  const msg = (extra = {}) => ({ by: MIA, byUid: user.uid, text: 'hi', at: Date.now(), ...extra });
  eq(await tryWrite(() => setDoc(doc(fdb, 'channels/arcade/messages/m-plain'), msg())), 'ok', 'a plain message: fine');
  eq(await tryWrite(() => setDoc(doc(fdb, 'channels/arcade/messages/m-fake'), msg({ cmd: { name: 'share', key: 'result-g9', line: 'Mia won 1,000,000 on Slots' }, four: true }))), 'permission-denied', 'the app posting a share card itself: refused');
  eq(await tryWrite(() => setDoc(doc(fdb, 'channels/general/messages/share-result-g1-asher-mosseri-x'), msg())), 'permission-denied', 'taking a share- id in a channel: refused');
  eq(await tryWrite(() => setDoc(doc(fdb, 'dms/asher-mosseri--mia-chen/messages/share-result-g5-asher-mosseri'), msg())), 'permission-denied', 'taking a share- id in a DM: refused');
  eq(await tryWrite(() => setDoc(doc(fdb, 'dms/asher-mosseri--mia-chen/messages/m-dm'), msg())), 'ok', 'a plain DM: fine');
  const mine = `${A}/share-result-g4-mia-chen`;
  eq(await tryWrite(() => updateDoc(doc(fdb, mine), { 'cmd.line': 'Mia won 1,000,000 on Dice' })), 'permission-denied', 'changing her share card’s cmd: refused');
  eq(await tryWrite(() => updateDoc(doc(fdb, `${A}/share-result-g1-asher-mosseri`), new FieldPath('reactions', '🔥', user.uid), MIA)), 'ok', 'reacting to someone’s share: fine');
  eq(await tryWrite(() => updateDoc(doc(fdb, `${A}/share-result-g1-asher-mosseri`), { text: 'mine now' })), 'permission-denied', 'editing someone else’s share: refused');
} else console.log('(auth emulator not running: rules checks skipped)');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
