// Emulator check for buying cat gear (4.0, functions/market.js buy
// 'gear:<id>', shared/market.js buyCheck), against the Firestore emulator
// with the real callable handler:
// - with 4.0 and enough coins: one spend line in coins (the price, "Market:
//   Cat ears"), the piece in petUnlocks (seen), the bank doc touched, and
//   nothing else changes
// - the same tap sent twice (same key): charged once
// - a double tap with two keys, or two phones at once: one buy, one charge
// - not enough coins: refused, nothing written; a balance can't go negative
// - without 4.0: "Coming soon.", nothing written
// - not cat gear (level, winter or event gear, nonsense): refused
// - the app can't write petUnlocks or a coins line itself (rules)
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-catgear "node scripts/emu-cat-gear.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { addDoc, collection, connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { marketFunctions } from '../functions/market.js';
import { v4Functions } from '../functions/v4.js';
import { coinRules } from '../functions/shared/coins.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-catgear';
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
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const rename = Object.assign((n) => n, { aliases: (n) => [n] });
const coinData = async () => ({ rename, cfg: { dayCap: 10, bets: { max: 1000 } } });
// What someone has: a starting amount, less every spend line, read fresh
// like the real freshCoins (a query outside the transaction; the bank doc
// read inside it is what makes two buys take turns).
const START = { [OWNER]: 100, [MIA]: 100 };
async function freshCoins(name) {
  const spent = (await db.collection('coins').where('person', '==', name).get()).docs.filter((d) => d.get('type') === 'spend').reduce((t, d) => t + d.get('amount'), 0);
  return { balance: (START[name] || 0) - spent };
}
const bankRef = (name) => db.doc(`bank/${personId(name)}`);
const v4 = v4Functions({ db, owner: OWNER });
const { buy } = marketFunctions({
  db,
  coinData,
  freshCoins,
  notify: async () => {},
  bankRef,
  personId,
  owner: OWNER,
  timeZone: 'America/New_York',
  v4For: v4.v4For,
  rulesFor: async (n) => coinRules(await v4.v4For(n)),
});
const call = (uid, data) => buy.run({ auth: { uid }, data });

const COLLECTIONS = ['members', 'purchases', 'coins', 'bank', 'petUnlocks', 'pets', 'petXp', 'settings', 'perks'];
async function dump() {
  const out = {};
  for (const c of COLLECTIONS) for (const d of (await db.collection(c).get()).docs) out[`${c}/${d.id}`] = JSON.stringify(d.data());
  return out;
}
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
const spends = async (name) => (await db.collection('coins').where('person', '==', name).get()).docs.map((d) => d.data()).filter((x) => x.type === 'spend');
const unlocks = async (name) => (await db.doc(`petUnlocks/${personId(name)}`).get()).data() || null;

await db.doc('members/u-owner').set({ name: OWNER, via: 'password', admin: true });
await db.doc('members/u-mia').set({ name: MIA, via: 'password' });
await db.doc('settings/controls').set({ v4Live: false });

// Without 4.0.
let before = await dump();
let r = await call('u-mia', { item: 'gear:cat-ears', key: 'mia-key-0001' });
eq(r, { note: { title: 'Coming soon.', body: '' } }, 'without 4.0: Coming soon.');
eq(changed(before, await dump()), [], 'without 4.0: nothing written');

// The owner has 4.0: a buy.
before = await dump();
r = await call('u-owner', { item: 'gear:cat-ears', key: 'owner-key-0001' });
eq([r.ok, r.price, r.gear, r.balance], [true, 60, 'cat-ears', 40], 'with 4.0: the cat ears for 60, 40 left');
eq(changed(before, await dump()).map((k) => k.replace(/^coins\/.*/, 'coins/<new>')), ['bank/asher-mosseri', 'coins/<new>', 'petUnlocks/asher-mosseri'], 'only the spend line, the bank doc and petUnlocks changed');
let sp = await spends(OWNER);
eq(sp.map((x) => [x.amount, x.what, x.item, x.label]), [[60, 'market', 'gear:cat-ears', 'Market: Cat ears']], 'one spend line, the price');
let u = await unlocks(OWNER);
eq([Object.keys(u.gear), u.gear['cat-ears'].event, !!u.seen['cat-ears'], u.person], [['cat-ears'], 'market', true, OWNER], 'in petUnlocks, seen');

// The same tap sent again (same key): nothing more.
before = await dump();
r = await call('u-owner', { item: 'gear:cat-ears', key: 'owner-key-0001' });
eq([r.ok, r.repeat], [true, true], 'same key again: answered as done');
eq(changed(before, await dump()), [], 'same key again: nothing written, no second charge');

// A second buy with a new key: already yours.
before = await dump();
r = await call('u-owner', { item: 'gear:cat-ears', key: 'owner-key-0002' });
eq(r.note?.title, 'The Cat ears is already yours.', 'a new key: already yours');
eq(changed(before, await dump()), [], 'a new key: nothing written');

// A double tap with two keys, and two phones at once: one buy, one charge.
before = await dump();
const both = await Promise.all([call('u-owner', { item: 'gear:bell-collar', key: 'owner-key-0003' }), call('u-owner', { item: 'gear:bell-collar', key: 'owner-key-0004' })]);
eq(both.filter((x) => x.ok).length, 1, 'two phones at once: one goes through');
eq(both.filter((x) => x.note).map((x) => x.note.title), ['The Bell collar is already yours.'], 'the other: already yours');
sp = await spends(OWNER);
eq(sp.filter((x) => x.item === 'gear:bell-collar').length, 1, 'charged once');
eq((await freshCoins(OWNER)).balance, 0, '100 − 60 − 40 = 0');
// Five at once without keys (an older app): still once.
const five = await Promise.all(Array.from({ length: 5 }, () => call('u-owner', { item: 'gear:bell-collar' })));
eq(five.filter((x) => x.ok).length, 0, 'five more at once, no keys: none go through (already yours)');

// Not enough coins: nothing written, never below zero.
before = await dump();
r = await call('u-owner', { item: 'gear:yarn-charm', key: 'owner-key-0005' });
eq(r.note?.title, 'That’s 25 coins. You have 0.', 'no coins left: refused');
eq(changed(before, await dump()), [], 'no coins left: nothing written');
eq((await freshCoins(OWNER)).balance >= 0, true, 'the balance never goes below zero');

// Two different pieces at once with just enough for one.
await db.doc('settings/controls').set({ v4Live: true });
v4.clear();
START[MIA] = 70;
const race = await Promise.all([call('u-mia', { item: 'gear:cat-ears', key: 'mia-key-0002' }), call('u-mia', { item: 'gear:fishbone-necklace', key: 'mia-key-0003' })]);
eq(race.filter((x) => x.ok).length, 1, '70 coins, 60 and 45 at once: only one goes through');
eq((await freshCoins(MIA)).balance >= 0, true, 'and the balance stays at zero or more');

// Not cat gear.
for (const item of ['gear:crown', 'gear:knit-hat', 'gear:pitcrew-cap', 'gear:', 'gear:../x', 'hat:cat-ears']) {
  before = await dump();
  r = await call('u-owner', { item, key: 'owner-key-0009' });
  eq(!!r.note && !r.ok, true, `“${item}”: refused`);
  eq(changed(before, await dump()), [], `“${item}”: nothing written`);
}

// The app can't write petUnlocks or a coins line itself.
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
  eq(await tryWrite(() => setDoc(doc(fdb, 'petUnlocks', personId(MIA)), { person: MIA, gear: { 'whisker-mask': { event: 'market', title: 'Market', tier: 0, at: 1 } } })), 'permission-denied', 'the app writing petUnlocks itself: refused');
  eq(await tryWrite(() => addDoc(collection(fdb, 'coins'), { type: 'spend', person: MIA, amount: -500, what: 'market', item: 'gear:cat-ears', at: Date.now() })), 'permission-denied', 'the app writing a coins line itself: refused');
} else console.log('(auth emulator not running: rules checks skipped)');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
