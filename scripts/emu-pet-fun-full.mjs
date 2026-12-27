// Emulator check: toys and park trips when the pet's fun is already full
// (functions/market.js buy 'pet:<id>', shared/market.js buyCheck,
// shared/pets.js careAfter), against the Firestore emulator with the real
// callable handler:
// - fun at 100: a New toy or a Trip to the park is refused with the reason,
//   and nothing is written (no spend line, no XP, the pet unchanged)
// - the same with two taps at once
// - fun with room: the toy sells for its usual price, fun goes up
// - food for a full pet (4.0 overfeeding) still sells, as before
// - before 4.0: the old "is full" stays as it was
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixc2 "node scripts/emu-pet-fun-full.mjs"
import { createRequire } from 'node:module';
import { marketFunctions } from '../functions/market.js';
import { v4Functions } from '../functions/v4.js';
import { coinRules } from '../functions/shared/coins.js';

// Only ever against the emulator: without it, firebase-admin would reach for a
// real project. (Imports run first, but none of them write anything.)
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('FIRESTORE_EMULATOR_HOST isn’t set: run this inside emulators:exec (see the top of this file).');
  process.exit(1);
}

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-fixc2';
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

const COLLECTIONS = ['members', 'purchases', 'coins', 'bank', 'pets', 'petXp', 'settings'];
async function dump() {
  const out = {};
  for (const c of COLLECTIONS) for (const d of (await db.collection(c).get()).docs) out[`${c}/${d.id}`] = JSON.stringify(d.data());
  return out;
}
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
const spends = async (name) => (await db.collection('coins').where('person', '==', name).get()).docs.map((d) => d.data()).filter((x) => x.type === 'spend');
const setPet = (name, food, fun) => {
  const now = Date.now();
  return db.doc(`pets/${personId(name)}`).set({ person: name, name: 'Pickles', species: 'cat', adoptedAt: now - 86400000 * 3, food: { v: food, at: now }, fun: { v: fun, at: now } });
};
const petNow = async (name) => (await db.doc(`pets/${personId(name)}`).get()).data();

await db.doc('members/u-owner').set({ name: OWNER, via: 'password', admin: true });
await db.doc('members/u-mia').set({ name: MIA, via: 'password' });
await db.doc('settings/controls').set({ v4Live: true });

// Fun at 100: a toy and a park trip are refused, nothing written.
await setPet(MIA, 50, 100);
for (const [id, key] of [['toy', 'mia-toy-0001'], ['park', 'mia-park-0001']]) {
  const before = await dump();
  const r = await call('u-mia', { item: `pet:${id}`, key });
  eq([r.ok, r.note?.title], [undefined, 'Pickles’s fun is already full.'], `fun at 100, ${id}: refused with the reason`);
  eq(changed(before, await dump()), [], `fun at 100, ${id}: nothing written (no charge, no XP, pet unchanged)`);
}
// Two taps at once (two keys): neither charges.
let before = await dump();
const both = await Promise.all([call('u-mia', { item: 'pet:park', key: 'mia-park-0002' }), call('u-mia', { item: 'pet:park', key: 'mia-park-0003' })]);
eq(both.map((x) => x.note?.title), ['Pickles’s fun is already full.', 'Pickles’s fun is already full.'], 'two taps at once: both refused');
eq(changed(before, await dump()), [], 'two taps at once: nothing written');
eq((await spends(MIA)).length, 0, 'no spend lines at all');
eq((await freshCoins(MIA)).balance, 100, 'still 100 coins');

// Fun with room: the toy sells at its price, fun goes up.
await setPet(MIA, 50, 40);
let r = await call('u-mia', { item: 'pet:toy', key: 'mia-toy-0002' });
eq([r.ok, r.price, r.pet?.fun?.v], [true, 5, 70], 'fun at 40: the toy sells for 5, fun 70');
eq((await spends(MIA)).map((x) => [x.amount, x.item]), [[5, 'pet:toy']], 'one spend line, the usual price');

// Food for a full pet still sells (4.0 overfeeding).
await setPet(MIA, 100, 100);
r = await call('u-mia', { item: 'pet:meal', key: 'mia-meal-0001' });
eq([r.ok, r.price, r.pet?.food?.v > 100], [true, 9, true], 'a full meal for a full pet: sold for 9, food past 100');

// Before 4.0: the old wording.
await db.doc('settings/controls').set({ v4Live: false });
v4.clear();
await setPet(MIA, 50, 100);
before = await dump();
r = await call('u-mia', { item: 'pet:toy', key: 'mia-toy-0003' });
eq(r.note?.title, 'Pickles is full.', 'before 4.0: "is full", as it was');
eq(changed(before, await dump()), [], 'before 4.0: nothing written');
eq((await petNow(MIA)).fun.v, 100, 'the pet is as it was');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
