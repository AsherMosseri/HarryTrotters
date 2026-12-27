// Emulator check: the owner's refunds never pay a line or a card twice, with
// the real functions (ownerRefund in functions/disputes.js) and rules.
// - Reverse on a history line: once, also when tapped on two devices at the
//   same moment, and also after the person was renamed; the amount comes from
//   the server's own history; held bets, card lines and lines that are still
//   growing are refused; so is a refund past the ceiling
// - a game card's refund: once, also after a rename
// - a gift: its card's Undo and its history lines don't both move the coins
// - only the owner, and the app can't write a reversal itself
// All names are made up. Run (needs a dummy functions/.secret.local):
//   npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixc3 "node scripts/emu-coin-reverse.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { historyKey } from '../functions/shared/coins.js';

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
