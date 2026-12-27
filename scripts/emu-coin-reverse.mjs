// Emulator check: the owner's refunds never pay a line or a card twice, with
// the real functions (ownerRefund in functions/disputes.js) and rules.
// - Reverse on a history line: once, also when tapped on two devices at the
//   same moment, and also after the person was renamed; the amount comes from
//   the server's own history; held bets, card lines and lines that are still
//   growing are refused; so is a refund past the ceiling
// - a game card's refund: once, also after a rename
// - a gift: its card's Undo and its history lines don't both move the coins
// - a line reversed by the app from before (a grant with `reverses` and
//   nothing else) counts too: for the gift's Undo, and for a card or report
//   whose old line has since dropped out of the history
// - nobody can block a reversal, or lose a line, by taking a ledger id first
// - only the owner, and the app can't write a reversal itself
// All names are made up. Run (needs a dummy functions/.secret.local):
//   npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixc3 "node scripts/emu-coin-reverse.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { createHash } from 'node:crypto';
import { historyKey } from '../functions/shared/coins.js';
import { nameKey } from '../functions/shared/team.js';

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A device: its own app, signed in, as this member.
let devices = 0;
async function device(name, more = {}) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, appId: `1:1:web:${++devices}` }, `d${devices}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const fdb = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(fdb, host, Number(port));
  const fns = getFunctions(app, 'us-central1');
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const { user } = await signInAnonymously(auth);
  await db.doc(`members/${user.uid}`).set({ name, via: 'password', ...more });
  return {
    fix: async (data) => {
      const r = await httpsCallable(fns, 'ownerRefund')(data).then((x) => x.data, (e) => ({ error: e.message }));
      return r.ok ? 'ok' : r.note?.title || r.error;
    },
    decide: (id) => httpsCallable(fns, 'disputeDecide')({ id, decision: 'refund' }).then((x) => (x.data.ok ? 'ok' : x.data.note?.title), (e) => e.message),
    write: (id, data) => setDoc(doc(fdb, 'coins', id), data).then(() => 'let in', (e) => e.code),
  };
}
const OWNER = 'Asher Mosseri';
const phone = await device(OWNER, { admin: true });
const laptop = await device(OWNER, { admin: true });
const mate = await device('Bo Li');

const NOW = Date.now();
const D = 86400000;
const at = NOW - 2 * D;
const line = (kind, when, amount, label) => historyKey({ kind, at: when, amount, label });
// How many coins the ledger gives a person (every name they've had).
const ledger = async (...names) =>
  (await db.collection('coins').get()).docs
    .map((x) => x.data())
    .reduce((n, x) => n + (names.includes(x.to) ? x.amount : names.includes(x.from) ? -x.amount : names.includes(x.person) ? (x.type === 'spend' ? -x.amount : x.amount) : 0), 0);
const reversals = async (key) => (await db.collection('coins').where('reverses', '==', key).get()).size;

// ---------- Reverse on a line ----------
await db.doc('coins/buy1').set({ type: 'spend', what: 'market', item: 'x', label: 'Hat', person: 'Bo Li', amount: 40, at });
await db.doc('coins/prize1').set({ type: 'prize', what: 'game', label: 'Trivia', person: 'Bo Li', amount: 25, at: at + 1 });
const hat = line('spend', at, -40, 'Hat');
eq(await mate.fix({ person: 'Bo Li', mode: 'line', line: hat }) !== 'ok' && (await reversals(hat)), 0, 'a teammate can’t');
const both = await Promise.all([phone, laptop, phone, laptop].map((x) => x.fix({ person: 'Bo Li', mode: 'line', line: hat })));
eq(both.filter((x) => x === 'ok').length, 1, `four taps on two devices at the same moment: one goes through (${both.join(' / ')})`);
eq([await reversals(hat), await ledger('Bo Li')], [1, 25], 'and the 40 came back once');
eq(await laptop.fix({ person: 'Bo Li', mode: 'line', line: hat }), 'That line was already reversed.', 'later, too');
eq(await phone.fix({ person: 'Bo Li', mode: 'line', line: line('spend', at, -4000, 'Hat') }), 'That line isn’t in their history any more.', 'an amount that isn’t the line’s');
eq(await phone.fix({ person: 'Bo Li', mode: 'line', line: line('prize', at + 1, 25, 'Trivia') }), 'ok', 'a gain is taken away');
eq(await ledger('Bo Li'), 0, 'the same 25');

// Lines from the bank: held, with its card, many in one.
await db.doc('bank/bo-li').set({
  name: 'Bo Li',
  net: -100,
  since: at - 9 * D,
  recent: [
    { at: NOW - 5000, amount: -20, icon: '🎰', label: 'Mines 20 (playing)', hold: 'm9' },
    { at: NOW - 6000, amount: -30, icon: '🎰', label: 'Slots: lost 30', card: 'arcade/m8' },
  ],
});
const { history } = await (async () => {
  const { bankItems } = await import('../functions/shared/coins.js');
  return { history: bankItems('Bo Li', { 'Bo Li': (await db.doc('bank/bo-li').get()).data() }) };
})();
const tries = {};
for (const x of history) tries[x.held ? 'held' : x.card ? 'card' : 'older'] = await phone.fix({ person: 'Bo Li', mode: 'line', line: historyKey(x) });
eq(tries, { held: 'That bet is still held.', card: 'That goes through the game’s card.', older: 'That line is many results in one.' }, 'none of these is reversed as a line');

// The ceiling.
await db.doc('coins/rich').set({ type: 'grant', to: 'Ana Ruiz', amount: 1e100, note: 'x', by: OWNER, at });
await db.doc('coins/rich2').set({ type: 'spend', what: 'market', item: 'x', label: 'Moon', person: 'Ana Ruiz', amount: 9e99, at: at + 2 });
await db.doc('coins/rich3').set({ type: 'grant', to: 'Ana Ruiz', amount: 9e99, note: 'y', by: OWNER, at: at + 3 });
eq((await phone.fix({ person: 'Ana Ruiz', mode: 'line', line: line('spend', at + 2, -9e99, 'Moon') })) !== 'ok' && (await reversals(line('spend', at + 2, -9e99, 'Moon'))), 0, 'a refund past the ceiling is refused');

// ---------- a gift: its lines or its card, not both ----------
const gift = (batch, when) => ({
  coin: db.doc(`coins/gift-${batch}-bo-li`).set({ type: 'gift', from: 'Rosa Vega', to: 'Bo Li', amount: 7, note: '', at: when, batch }),
  card: db.doc(`channels/arcade/messages/${batch}`).set({ by: 'Rosa Vega', at: when, cmd: { name: 'give', to: 'Bo Li', amount: 7, batch } }),
});
await Promise.all([...Object.values(gift('batchnumber1', at + 10)), ...Object.values(gift('batchnumber2', at + 20))]);
const inLine = (when) => ({ person: 'Bo Li', mode: 'line', line: line('gift-in', when, 7, 'From Rosa Vega') });
eq(await phone.fix(inLine(at + 10)), 'ok', 'a gift’s line is taken back');
eq(await phone.fix({ conv: 'arcade', msgId: 'batchnumber1', person: 'Rosa Vega', mode: 'undogift' }), 'Part of that gift was already reversed.', 'then its card can’t take it again');
eq(await phone.fix({ conv: 'arcade', msgId: 'batchnumber2', person: 'Rosa Vega', mode: 'undogift' }), 'ok', 'another gift’s card is undone');
eq(await phone.fix(inLine(at + 20)), 'That gift was already undone.', 'then its line can’t be reversed');

// Reversed by the app from before this version: only the grant says so.
const oldGrant = (id, to, amount, reverses) => db.doc(`coins/${id}`).set({ type: 'grant', to, amount, note: 'Reversed', by: OWNER, at: Date.now(), reverses });
await Promise.all([...Object.values(gift('batchnumber3', at + 30)), ...Object.values(gift('batchnumber4', at + 40)), ...Object.values(gift('batchnumber5', at + 50))]);
await oldGrant('old1', 'Bo Li', -7, line('gift-in', at + 30, 7, 'From Rosa Vega'));
await oldGrant('old2', 'Rosa Vega', 7, line('gift-out', at + 40, -7, 'To Bo Li'));
const undo = (msgId) => phone.fix({ conv: 'arcade', msgId, person: 'Rosa Vega', mode: 'undogift' });
eq(await undo('batchnumber3'), 'Part of that gift was already reversed.', 'the receiver’s line, reversed by the old app: no Undo');
eq(await undo('batchnumber4'), 'Part of that gift was already reversed.', 'the giver’s line: no Undo either');
const race = await Promise.all([phone.fix(inLine(at + 50)), laptop.fix({ conv: 'arcade', msgId: 'batchnumber5', person: 'Rosa Vega', mode: 'undogift' })]);
eq(race.filter((x) => x === 'ok').length, 1, `the line and Undo at the same moment: one of them (${race.join(' / ')})`);

// ---------- an old casino line, reversed, that then drops out of the history ----------
const recent = (person, list) => db.doc(`bank/${nameKey(person)}`).set({ name: person, net: -500, since: at, recent: list });
const mines = (id, person, when) => db.doc(`channels/arcade/messages/${id}`).set({ by: person, at: when, cmd: { name: 'mines', net: -50, game: { bet: 50 }, status: 'done' } });
const lost = (when) => ({ at: when, amount: -50, icon: '💣', label: 'Mines: lost 50' });
const later = { at: NOW - 1000, amount: -10, icon: '🎰', label: 'Slots: lost 10', card: 'arcade/zz' };
const lostKey = (when) => line('casino', when, -50, 'Mines: lost 50');
const cardOf = (msgId, person) => ({ conv: 'arcade', msgId, person, mode: 'refund' });
const report = (msgId, person) => db.doc(`disputes/${msgId}_${nameKey(person)}`).set({ conv: 'arcade', msgId, cmd: 'mines', by: person, at: at + 9000, day: '2026-12-25', reason: 'other', note: '', status: 'open', snapshot: { game: 'mines', final: true, loss: 50, cardAt: at } });
for (const [person, how] of [['Leo Park', 'new'], ['Sam Oak', 'old']]) {
  const id = `gone${nameKey(person)}`;
  await mines(id, person, at);
  await report(id, person);
  await recent(person, [lost(at + 5000)]);
  if (how === 'new') eq(await phone.fix({ person, mode: 'line', line: lostKey(at + 5000) }), 'ok', 'an old Mines line is reversed');
  else await oldGrant('old3', person, 50, lostKey(at + 5000));
  await recent(person, [later]);
  const had = await ledger(person);
  const ways = [() => phone.fix(cardOf(id, person)), () => phone.decide(`${id}_${nameKey(person)}`)];
  if (how === 'old') ways.reverse();
  const said = [await ways[0](), await ways[1]()];
  eq([...said, (await ledger(person)) - had], ['A result like this one was already reversed.', 'A result like this one was already reversed.', 0], `then gone from the history (${how} app): not paid again from its card or a report`);
}
// It doesn't get in the way of other refunds.
await mines('other1', 'Leo Park', at + 5 * 3600000);
await recent('Leo Park', [later, lost(at + 5 * 3600000 + 4000)]);
eq(await phone.fix(cardOf('other1', 'Leo Park')), 'ok', 'another Mines loss of 50, still in the history, is refunded');
await mines('other2', 'Leo Park', at - 5 * D);
eq(await phone.fix(cardOf('other2', 'Leo Park')), 'ok', 'and one from another week with no line left');
await mines('other3', 'Mia Fox', at);
eq(await phone.fix(cardOf('other3', 'Mia Fox')), 'ok', 'and somebody else’s');

// ---------- nobody can get in the way by taking an id ----------
await db.doc('coins/prize2').set({ type: 'prize', what: 'game', label: 'Trivia', person: 'Bo Li', amount: 500, at: at + 60 });
const big = line('prize', at + 60, 500, 'Trivia');
const taken = `reverse-${createHash('sha256').update(`${nameKey('Bo Li')}|${big}`).digest('hex').slice(0, 40)}`;
await mines('mine9', 'Bo Li', at + 3600000);
const skip = () => ({ type: 'spend', person: 'Bo Li', amount: 1, what: 'skip', label: 'Skip', at: Date.now() });
const squats = [taken, 'card-mine9-bo-li', `line-${taken.slice(8)}`];
for (const id of squats) eq(await mate.write(id, skip()), 'let in', 'a spend at an id of their choosing');
eq(await phone.fix({ person: 'Bo Li', mode: 'line', line: big }), 'ok', 'the owner still reverses the line');
eq(await phone.fix(cardOf('mine9', 'Bo Li')), 'ok', 'and refunds the card');
eq((await Promise.all(squats.map((id) => db.doc(`coins/${id}`).get()))).map((x) => x.get('amount')), [1, 1, 1], 'and what they spent is still there');

// ---------- tasks finished together ----------
const both2 = db.batch();
const done = new Date(at + 70);
for (const [id, title] of [['t1', 'Alpha'], ['t2', 'Beta']]) both2.set(db.doc(`tasks/${id}`), { title, status: 'done', assignees: ['Kai Bell'], createdBy: OWNER, createdAt: done, completedAt: done });
await both2.commit();
const task = (id, title) => ({ person: 'Kai Bell', mode: 'line', line: historyKey({ kind: 'task', id, at: at + 70, amount: 15, label: title }) });
eq(await phone.fix(task('t1', 'Alpha')), 'ok', 'one of two tasks finished in the same moment');
await db.doc('tasks/t1').update({ title: 'Alpha 2' });
eq(await phone.fix(task('t1', 'Alpha 2')), 'That line was already reversed.', 'with a new title it’s the same task');
eq(await phone.fix(task('t2', 'Beta')), 'ok', 'the other one still can be');

// ---------- the rules ----------
const grant = { type: 'grant', to: 'Bo Li', amount: 5, note: 'Nice', by: OWNER, at: Date.now() };
eq(await phone.write('g1', grant), 'let in', 'the owner’s Add still goes in from the app');
eq(await phone.write('g2', { ...grant, at: Date.now(), reverses: hat }), 'permission-denied', 'a reversal doesn’t: the server writes those');
eq(await mate.write('g3', { ...grant, at: Date.now() }), 'permission-denied', 'nobody else’s grant');

// ---------- a rename between two refunds ----------
await db.doc('coins/buy2').set({ type: 'spend', what: 'market', item: 'x', label: 'Cape', person: 'Kimmy Oda', amount: 60, at });
await db.doc('channels/arcade/messages/c1').set({ by: 'Kimmy Oda', at, cmd: { name: 'mines', net: -50, game: { bet: 50 }, status: 'done' } });
// c2's line is long gone from the history, so only the key can tell.
await db.doc('channels/arcade/messages/c2').set({ by: 'Kimmy Oda', at: at - 1000, cmd: { name: 'mines', net: -8, game: { bet: 8 }, status: 'done' } });
await db.doc('bank/kimmy-oda').set({ name: 'Kimmy Oda', net: -50, since: at, recent: [{ at: at + 5, amount: -50, icon: '💣', label: 'Mines: lost 50', card: 'arcade/c1' }] });
const cape = line('spend', at, -60, 'Cape');
const card = (person, msgId = 'c1') => ({ conv: 'arcade', msgId, person, mode: 'refund' });
const cards = await Promise.all([phone, laptop].map((x) => x.fix(card('Kimmy Oda'))));
eq(cards.filter((x) => x === 'ok').length, 1, `a card refunded on two devices at once: once (${cards.join(' / ')})`);
eq(await phone.fix(card('Kimmy Oda', 'c2')), 'ok', 'an old card with no line left');
eq(await phone.fix({ person: 'Kimmy Oda', mode: 'line', line: cape }), 'ok', 'a line');
const before = await ledger('Kimmy Oda', 'Kim Oda');
await db.doc('settings/names').set({ renames: { 'Kimmy Oda': 'Kim Oda' } });
// The tag on the card is only for show: the key decides.
for (const id of ['c1', 'c2']) await db.doc(`channels/arcade/messages/${id}`).update({ 'cmd.adjust': {} });
await sleep(21000); // the functions keep names for 20 seconds
eq(await laptop.fix(card('Kim Oda')) === 'ok', false, 'the card isn’t refunded again under the new name');
eq(await laptop.fix(card('Kim Oda', 'c2')) === 'ok', false, 'nor the old one');
eq(await laptop.fix({ person: 'Kim Oda', mode: 'line', line: cape }), 'That line was already reversed.', 'nor the line');
eq([before, await ledger('Kimmy Oda', 'Kim Oda')], [58, 58], 'their coins didn’t move');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
