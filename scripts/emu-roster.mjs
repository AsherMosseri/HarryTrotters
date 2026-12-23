// Emulator check for the roster in Firestore and new-device sign-in
// (functions/shared/roster.js, functions/signin.js, the account function,
// scripts/seed-roster.mjs, the setupTickets rule):
//   - the seed: counts only (no name in its output), a second run writes
//     nothing, someone removed stays removed, renames and grades go in
//   - signInNames: a wrong team code, the limit on wrong codes, names only
//     (current names, nobody removed or waiting)
//   - the rules: a setup ticket needs the right code AND signInNames first
//   - the account function for the owner, a manager, a member, a new name
//     (pending, then let in), a renamed person and a removed one
//   - team management on/off (setManager, the owner only) and status
//     (activeMode: a manager's only the owner sets; settings/team.inactive
//     is the server's)
// Works before and after step C (the code's lists deleted): with the lists
// still in the code it also checks the fallback before the seed has run.
// The people it adds are made up; the code's own names are only used by
// position and never printed.
// After step C, OLD_SEED=<a checkout of the commit that ends push 1 (at
// least scripts/seed-roster.mjs and functions/shared)> also checks the move
// itself: Firestore as push 1's seed leaves it, read by this code (the
// code's people by position, never printed).
// Run (functions, firestore and auth emulators; the rules file's team code is
// emu-code-7, functions/.secret.local needs dummy FTC_API_USER and FTC_API_KEY):
//   npx firebase-tools emulators:exec --only functions,firestore,auth --project demo-roster "FN_HOST=127.0.0.1:5001 node scripts/emu-roster.mjs"
import { execFileSync } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import * as team from '../functions/shared/team.js';
import { DEVICE_TRIES } from '../functions/shared/signin.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-roster';
const adb = adminDb(adminApp({ projectId: PROJECT }, 'admin'));
const [FN_IP, FN_PORT] = (process.env.FN_HOST || '127.0.0.1:5001').replace(/^http:\/\//, '').split(':');
const [FS_IP, FS_PORT] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const CODE = 'emu-code-7';
const { OWNER, nameKey } = team;
const STEP_C = !Array.isArray(team.ROSTER);

let pass = 0;
let fail = 0;
const ok = (cond, msg, extra = '') => {
  if (cond) pass++;
  else fail++;
  console.log(cond ? 'PASS' : 'FAIL', msg, cond ? '' : extra);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A new device: its own app, signed in anonymously.
let devices = 0;
async function device() {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, appId: `1:1:web:${++devices}` }, `device-${devices}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, FS_IP, Number(FS_PORT));
  const fns = getFunctions(app, 'us-central1');
  connectFunctionsEmulator(fns, FN_IP, Number(FN_PORT));
  const { user } = await signInAnonymously(auth);
  const call = async (name, data) => (await httpsCallable(fns, name)(data)).data;
  return {
    uid: user.uid,
    account: (data) => call('account', data),
    names: (code) => call('signInNames', { code }),
    call: (name, data) => call(name, data).catch((e) => ({ refused: e.code })),
    write: (path, data) =>
      setDoc(doc(db, ...path.split('/')), data, { merge: true }).then(
        () => true,
        () => false,
      ),
    ticket: (name, code) =>
      setDoc(doc(db, 'setupTickets', user.uid), { name, code, at: Date.now() }).then(
        () => true,
        () => false,
      ),
  };
}
// A first password on a new device: team code, names, ticket, create.
async function setUp(name, password = 'secret-pass') {
  const d = await device();
  const got = await d.names(CODE);
  const ticket = await d.ticket(name, CODE);
  const r = await d.account({ action: 'create', name, password });
  return { d, got, ticket, r };
}
const seed = () => {
  const out = execFileSync(process.execPath, ['scripts/seed-roster.mjs'], {
    env: { ...process.env, RULES_FILE: process.env.RULES_FILE || 'firestore.rules' },
    encoding: 'utf8',
  });
  return out;
};
const noCodeNames = (text) => !(team.ROSTER || []).filter((n) => n !== OWNER).some((n) => text.includes(n) || text.includes(n.split(' ')[1]));

// ---------- before the seed (only while the code still has its lists) ----------
if (!STEP_C) {
  // The deploy saves the code's hash; here, as the seed would (a fresh salt).
  const salt = randomBytes(16).toString('hex');
  await adb.doc('signInGate/code').set({ salt, hash: scryptSync(CODE, salt, 32).toString('hex'), setAt: Date.now() });
  const someone = team.ROSTER.find((n) => !team.isManagerName(n));
  const otherManager = team.MANAGER_NAMES.find((n) => n !== OWNER);
  const d0 = await device();
  const r0 = await d0.names(CODE);
  ok(Array.isArray(r0.names) && team.ROSTER.every((n) => r0.names.includes(team.RENAMED[n] || n)), 'before the seed: the names come from the code’s list (fallback)');
  const m = await setUp(someone);
  ok(m.r.ok === true && m.r.member.pending !== true && m.r.member.admin === false, 'before the seed: someone on the code’s list signs up as a member', JSON.stringify(m.r));
  const b = await setUp(otherManager);
  ok(b.r.ok === true && b.r.member.admin === true, 'before the seed: the code’s other manager is team management', JSON.stringify(b.r));
  // One of them removed before the seed: stays removed.
  const gone = team.ROSTER.filter((n) => !team.isManagerName(n) && n !== someone).pop();
  await adb.doc(`roles/${nameKey(gone)}`).set({ name: gone, removed: true });

  // ---------- the seed ----------
  const out1 = seed();
  ok(noCodeNames(out1), 'the seed prints no names');
  ok(/Team code: unchanged\./.test(out1) || /Team code: saved/.test(out1), 'the seed handles the team code', out1);
  const want = team.ROSTER.length - 1;
  ok(new RegExp(`Roster seeded: ${want} roles docs created`).test(out1), `the seed creates the ${want} missing roles docs`, out1.replace(/[A-Z][a-z]+ [A-Z][a-z]+/g, '…'));
  const out2 = seed();
  ok(/Roster unchanged/.test(out2) && noCodeNames(out2), 'a second run writes nothing', out2.replace(/[A-Z][a-z]+ [A-Z][a-z]+/g, '…'));
  ok((await adb.doc(`roles/${nameKey(gone)}`).get()).get('removed') === true, 'someone removed stays removed');
  const mgrs = await adb.doc('settings/managers').get();
  ok(JSON.stringify(mgrs.get('names')) === JSON.stringify(team.MANAGER_NAMES.filter((n) => n !== OWNER)), 'settings/managers has the other managers');
  const renames = (await adb.doc('settings/names').get()).get('renames') || {};
  ok(Object.entries(team.RENAMED).every(([k, v]) => renames[k] === v), 'settings/names has the code’s renames');
  const graded = await Promise.all(Object.entries(team.GRADE_DEFAULTS).map(async ([n, g]) => (await adb.doc(`roles/${nameKey(team.RENAMED[n] || n)}`).get()).get('grade') === g));
  ok(graded.every(Boolean), 'grades went into the roles docs');
  const org = await adb.doc(`roles/${nameKey(someone)}`).get();
  ok(JSON.stringify(org.get('subteams') || []) === JSON.stringify(team.ORG_DEFAULTS[someone]?.subteams || []), 'the org chart went into the roles docs');
  // The fallback cache (30 s) in the functions: wait it out.
  await sleep(31000);
} else {
  if (process.env.OLD_SEED) await afterPush1(process.env.OLD_SEED);
  const out = seed();
  ok(/Roster: nothing in the code, left as it is/.test(out), 'after step C the seed leaves Firestore as it is', out);
}

// Firestore as push 1's seed left it (someone removed before it ran), then
// this code with no lists: everyone keeps who they are. Nothing printed but
// counts and pass/fail.
async function afterPush1(dir) {
  const old = await import(pathToFileURL(`${dir}/functions/shared/team.js`).href);
  ok(Array.isArray(old.ROSTER) && old.ROSTER.length > 3, 'OLD_SEED has the code’s lists');
  const hide = (s) => old.ROSTER.reduce((x, n) => x.split(n).join('…').split(n.split(' ')[1]).join('…'), String(s));
  const someone = old.ROSTER.find((n) => !old.isManagerName(n) && !(n in old.RENAMED) && !Object.values(old.RENAMED).includes(n));
  const otherManager = old.MANAGER_NAMES.find((n) => n !== OWNER);
  const gone = old.ROSTER.filter((n) => !old.isManagerName(n) && n !== someone && !Object.values(old.RENAMED).includes(n)).pop();
  await adb.doc(`roles/${nameKey(gone)}`).set({ name: gone, removed: true });
  const out = execFileSync(process.execPath, [`${dir}/scripts/seed-roster.mjs`], {
    env: { ...process.env, RULES_FILE: process.env.RULES_FILE || 'firestore.rules' },
    encoding: 'utf8',
  });
  const noNames = !old.ROSTER.filter((n) => n !== OWNER).some((n) => out.includes(n) || out.includes(n.split(' ')[1]));
  ok(noNames && /Roster seeded:/.test(out), 'push 1’s seed ran (counts only)', hide(out));
  const current = (n) => old.RENAMED[n] || n;
  const r = await (await device()).names(CODE);
  const want = old.ROSTER.filter((n) => n !== gone).map(current);
  ok(Array.isArray(r.names) && want.every((n) => r.names.includes(n)) && !r.names.includes(gone), `step C: the sign-in names are the ${want.length} seeded people (nobody removed)`, `${r.names?.length} names`);
  const m = await setUp(someone);
  ok(m.r.ok === true && m.r.member.pending !== true && m.r.member.admin === false && m.r.member.name === someone, 'step C: a seeded member signs up as a member, same name', hide(JSON.stringify(m.r)));
  const b = await setUp(otherManager);
  ok(b.r.ok === true && b.r.member.admin === true && b.r.member.name === otherManager, 'step C: the other manager is still team management (settings/managers)', hide(JSON.stringify(b.r)));
  const [oldSpelling, newName] = Object.entries(old.RENAMED)[0] || [];
  if (oldSpelling) {
    const rn = await setUp(oldSpelling.toLowerCase());
    ok(rn.r.ok === true && rn.r.member.name === newName && rn.r.member.pending !== true, 'step C: an old spelling is the renamed person (settings/names)', hide(JSON.stringify(rn.r)));
  }
  const rm = await setUp(gone);
  ok(rm.r.ok === true && rm.r.member.pending === true, 'step C: someone removed before the seed still waits to be let back in', hide(JSON.stringify(rm.r)));
  const graded = await Promise.all(Object.entries(old.GRADE_DEFAULTS).map(async ([n, g]) => (await adb.doc(`roles/${nameKey(current(n))}`).get()).get('grade') === g));
  ok(graded.length > 0 && graded.every(Boolean), 'step C: grades are in the roles docs');
  const org = await adb.doc(`roles/${nameKey(someone)}`).get();
  ok(JSON.stringify(org.get('subteams') || []) === JSON.stringify(old.ORG_DEFAULTS[someone]?.subteams || []), 'step C: the org chart is in the roles docs');
  // Take these accounts out again so the made-up team below starts the same way.
  for (const d of [m.d, b.d]) await adb.doc(`members/${d.uid}`).delete();
}

// ---------- a made-up team in Firestore (the same both ways) ----------
const managers = (await adb.doc('settings/managers').get()).get('names') || [];
await adb.doc('settings/managers').set({ names: [...managers, 'Rosa Vega'] });
await adb.doc('settings/names').set({ renames: { 'Ana Ruis': 'Ana Ruiz' } }, { merge: true });
await adb.doc('roles/kim-oda').set({ name: 'Kim Oda', grade: 7, subteams: ['CAD'] });
await adb.doc('roles/ana-ruiz').set({ name: 'Ana Ruiz', subteams: ['Programming'] });
await adb.doc('roles/lee-park').set({ name: 'Lee Park', removed: true });
await adb.doc('roles/rosa-vega').set({ name: 'Rosa Vega', subteams: ['Team Management'] });
if (STEP_C) {
  const salt = randomBytes(16).toString('hex');
  await adb.doc('signInGate/code').set({ salt, hash: scryptSync(CODE, salt, 32).toString('hex'), setAt: Date.now() });
}

// ---------- wrong code, limits, the rules ----------
const w = await device();
let r = await w.names('not-the-code');
ok(/isn’t right/.test(r.error || '') && !r.names, 'a wrong team code: no names', JSON.stringify(r));
ok(!(await w.ticket('Kim Oda', 'not-the-code')), 'the rules refuse a ticket with a wrong code');
ok(!(await w.ticket('Kim Oda', CODE)), 'and one with the right code from a device that skipped signInNames (no guessing through the rules)');
for (let i = 1; i < DEVICE_TRIES; i++) r = await w.names(`wrong-${i}`);
ok(/Too many tries/.test(r.error || ''), `${DEVICE_TRIES} wrong codes: this device has to wait`, JSON.stringify(r));
r = await w.names(CODE);
ok(/Too many tries/.test(r.error || '') && !r.names, 'even the right code waits', JSON.stringify(r));
ok((await adb.doc(`codeTries/${w.uid}`).get()).get('lockedUntil') > Date.now(), 'the count is on the server');
r = await (await device()).names('');
ok(r.error === 'Enter the team code.', 'no code typed');
// Many wrong codes sent at once from one device: no more than the limit get checked.
const burst = await device();
const all = await Promise.all(Array.from({ length: 12 }, (_, i) => burst.call('signInNames', { code: `burst-${i}` })));
const checked = all.filter((x) => /isn’t right/.test(x.error || '')).length;
ok(checked <= DEVICE_TRIES - 1 && all.every((x) => !x.names), `12 wrong codes at once: only ${checked} checked before the wait (limit ${DEVICE_TRIES})`, JSON.stringify(all));

// ---------- the right code: names only ----------
const g = await device();
r = await g.names(`  ${CODE.toUpperCase()} `);
ok(Array.isArray(r.names) && Object.keys(r).join() === 'names', 'the right code (any capitals, spaces): names, nothing else', JSON.stringify(Object.keys(r)));
ok(r.names.every((n) => typeof n === 'string'), 'just strings');
ok(['Kim Oda', 'Ana Ruiz', 'Rosa Vega', OWNER].every((n) => r.names.includes(n)), 'the team, under current names');
ok(!r.names.includes('Lee Park') && !r.names.includes('Ana Ruis'), 'nobody removed, no old names');
ok(JSON.stringify(r.names) === JSON.stringify([...r.names].sort((a, b) => a.localeCompare(b))), 'A to Z');
ok((await adb.doc(`codeOk/${g.uid}`).get()).exists, 'codeOk left for the ticket');
ok(await g.ticket('Kim Oda', CODE), 'then the rules take the ticket');

// ---------- the account function ----------
// The owner: team management, and the owner's tools.
const o = await setUp(OWNER);
ok(o.r.ok === true && o.r.member.admin === true && o.r.member.name === OWNER, 'owner: signs up as team management', JSON.stringify(o.r));
const listed = await o.d.account({ action: 'list' });
ok(Array.isArray(listed.accounts), 'owner: the accounts list works');
// A manager from settings/managers (not in the code).
const mg = await setUp('rosa vega');
ok(mg.r.ok === true && mg.r.member.admin === true && mg.r.member.name === 'Rosa Vega', 'manager from settings/managers: team management (typed in lowercase)', JSON.stringify(mg.r));
let denied = '';
await mg.d.account({ action: 'list' }).catch((e) => (denied = e.code));
ok(denied === 'functions/permission-denied', 'manager: not the owner’s tools');
ok((await adb.doc(`members/${mg.d.uid}`).get()).get('admin') === true, 'manager: the members doc says team management');
// A member.
const mb = await setUp('Kim Oda');
ok(mb.r.ok === true && mb.r.member.admin === false && mb.r.member.pending !== true, 'member: in, not team management', JSON.stringify(mb.r));
ok((await adb.doc(`people/${mb.d.uid}`).get()).get('name') === 'Kim Oda', 'member: people doc written');
// The same member on another device, with the password (no code needed for that).
const mb2 = await device();
r = await mb2.account({ action: 'status', name: 'kim oda' });
ok(r.hasPassword === true && r.thisDevice === false, 'member: status on a new device (no team code: asks for the password)');
r = await mb2.account({ action: 'signIn', name: 'Kim Oda', password: 'secret-pass' });
ok(r.ok === true && r.member.admin === false, 'member: signs in on another device with the password');
r = await mb2.account({ action: 'status' });
ok(r.member?.name === 'Kim Oda', 'a signed-in device keeps working with no extra step');
// A new name: waits for team management, then is let in.
const nw = await setUp('Zed Moon');
ok(nw.r.ok === true && nw.r.member.pending === true && nw.r.member.admin === false, 'new name: waits to be let in', JSON.stringify(nw.r));
ok((await adb.doc('joinRequests/zed-moon').get()).exists, 'new name: listed for team management');
r = await (await device()).names(CODE);
ok(!r.names.includes('Zed Moon'), 'someone waiting isn’t in the sign-in names');
r = await mg.d.account({ action: 'approve', name: 'Zed Moon' });
ok(r.ok === true && (await adb.doc(`members/${nw.d.uid}`).get()).get('pending') === undefined, 'the manager lets them in');
r = await (await device()).names(CODE);
ok(r.names.includes('Zed Moon'), 'then they’re in the sign-in names');
// Renamed: typing the old name is the person under the new one.
const rn = await setUp('ana ruis');
ok(rn.r.ok === true && rn.r.member.name === 'Ana Ruiz' && rn.r.member.pending !== true, 'renamed: the old name signs up as the new one', JSON.stringify(rn.r));
ok((await adb.doc('accounts/ana-ruiz').get()).exists && !(await adb.doc('accounts/ana-ruis').get()).exists, 'renamed: the password is under the new name');
// Removed: waits for team management again.
const rm0 = await device();
r = await rm0.account({ action: 'status', name: 'Lee Park' });
ok(r.hidden === true && !('removed' in r), 'removed: status without the team code says nothing about it', JSON.stringify(r));
await rm0.names(CODE);
r = await rm0.account({ action: 'status', name: 'Lee Park' });
ok(r.removed === true, 'removed: status with the team code says so');
const rm = await setUp('Lee Park');
ok(rm.r.ok === true && rm.r.member.pending === true && rm.r.member.admin === false, 'removed: has to be let back in', JSON.stringify(rm.r));
// A manager can't be someone else's way in.
const fake = await setUp('Rosa  Vega.');
ok(!!fake.r.error, 'a manager’s name with a password already: no second password', JSON.stringify(fake.r));

// ---------- team management on/off (functions/managers.js setManager) ----------
const listNow = async () => (await adb.doc('settings/managers').get()).get('names') || [];
const adminOf = async (d) => (await adb.doc(`members/${d.uid}`).get()).get('admin');
ok(!(await mb.d.write('settings/team', { emuNote: 1 })), 'a member can’t write team settings');
r = await o.d.call('setManager', { name: 'kim oda', on: true });
ok(r.ok === true && r.devices === 2, 'the owner makes Kim team management (both her devices)', JSON.stringify(r));
ok((await listNow()).includes('Kim Oda') && (await listNow()).includes('Rosa Vega'), 'settings/managers: Kim added, Rosa kept');
ok((await adminOf(mb.d)) === true && (await adminOf(mb2)) === true, 'Kim’s devices are team management now');
const mb3 = await device();
r = await mb3.account({ action: 'signIn', name: 'Kim Oda', password: 'secret-pass' });
ok(r.ok === true && r.member.admin === true, 'a new device right after: team management at once (no stale list)', JSON.stringify(r));
ok(await mb.d.write('settings/team', { emuNote: 2 }), 'Kim can now write team settings');
ok((await adb.doc(`members/${mb.d.uid}`).get()).get('name') === 'Kim Oda' && (await adb.doc(`people/${mb.d.uid}`).get()).get('name') === 'Kim Oda', 'Kim’s name is the same');
const withCode = await device();
await withCode.names(CODE);
r = await withCode.account({ action: 'status', name: 'Kim Oda' });
ok(r.hasPassword === true && !r.hidden, 'her password is still under her name');
r = await o.d.call('setManager', { name: 'Kim Oda', on: false });
ok(r.ok === true && !(await listNow()).includes('Kim Oda') && (await listNow()).includes('Rosa Vega'), 'the owner turns it off again: Kim out, Rosa kept', JSON.stringify(r));
ok((await adminOf(mb.d)) === false && (await adminOf(mb2)) === false && (await adminOf(mb3)) === false, 'Kim’s devices lose the powers');
const mb4 = await device();
r = await mb4.account({ action: 'signIn', name: 'Kim Oda', password: 'secret-pass' });
ok(r.ok === true && r.member.admin === false, 'a new device right after: not team management (no stale list)', JSON.stringify(r));
ok(!(await mb.d.write('settings/team', { emuNote: 3 })), 'Kim can’t write team settings any more');
r = await mg.d.call('setManager', { name: 'Kim Oda', on: true });
ok(r.refused === 'functions/permission-denied', 'a manager can’t change who’s team management', JSON.stringify(r));
r = await mb.d.call('setManager', { name: 'Kim Oda', on: true });
ok(r.refused === 'functions/permission-denied', 'a member can’t either', JSON.stringify(r));
ok(!(await listNow()).includes('Kim Oda'), 'and nothing changed');
r = await o.d.call('setManager', { name: OWNER, on: false });
ok(r.error === 'The owner is always team management.' && (await adminOf(o.d)) === true, 'removing the owner: refused', JSON.stringify(r));
r = await o.d.call('setManager', { name: 'Lee Park', on: true });
ok(!!r.error && !(await listNow()).includes('Lee Park'), 'someone removed can’t be made team management', JSON.stringify(r));
ok(!(await mg.d.write('settings/managers', { names: ['Rosa Vega', 'Kim Oda'] })), 'a manager can’t write the list directly');

// ---------- status (functions/managers.js activeMode) ----------
const inactiveOf = async (id) => (await adb.doc('settings/team').get()).get('inactive')?.[id];
r = await mg.d.call('activeMode', { name: 'Kim Oda', mode: 'inactive' });
ok(r.ok === true && (await inactiveOf('kim-oda'))?.mode === 'inactive', 'a manager marks a member inactive', JSON.stringify(r));
r = await mg.d.call('activeMode', { name: 'Kim Oda', mode: '' });
ok(r.ok === true && !(await inactiveOf('kim-oda')), 'and back to Automatic', JSON.stringify(r));
r = await mb.d.call('activeMode', { name: 'Zed Moon', mode: 'inactive' });
ok(r.refused === 'functions/permission-denied' && !(await inactiveOf('zed-moon')), 'a member can’t set anyone’s status', JSON.stringify(r));
await o.d.call('setManager', { name: 'Kim Oda', on: true });
r = await mg.d.call('activeMode', { name: 'Kim Oda', mode: 'inactive' });
ok(r.error === 'Only the owner can change team management’s status.' && !(await inactiveOf('kim-oda')), 'a manager can’t set another manager’s', JSON.stringify(r));
r = await mg.d.call('activeMode', { name: OWNER, mode: 'inactive' });
ok(!!r.error, 'nor the owner’s', JSON.stringify(r));
r = await o.d.call('activeMode', { name: 'rosa vega', mode: 'inactive' });
ok(r.ok === true && (await inactiveOf('rosa-vega'))?.mode === 'inactive', 'the owner marks a manager inactive', JSON.stringify(r));
ok((await adminOf(mg.d)) === true && (await mg.d.write('settings/team', { emuNote: 4 })), 'a manager marked inactive keeps the powers');
r = await mg.d.account({ action: 'approve', name: 'Nobody Here' });
ok(!r?.refused, 'and still reaches team management’s server tools', JSON.stringify(r));
r = await o.d.call('activeMode', { name: 'Rosa Vega', mode: 'active' });
ok(!!r.error && (await inactiveOf('rosa-vega'))?.mode === 'inactive', 'keep active on a manager: refused', JSON.stringify(r));
r = await o.d.call('activeMode', { name: 'Rosa Vega', mode: '' });
ok(r.ok === true && !(await inactiveOf('rosa-vega')), 'the owner sets the manager back to Automatic', JSON.stringify(r));
r = await o.d.call('activeMode', { name: OWNER, mode: 'inactive' });
ok(!!r.error && !(await inactiveOf(OWNER.toLowerCase().replace(/[^a-z0-9]+/g, '-'))), 'the owner’s own status never changes', JSON.stringify(r));
// The rules: settings/team.inactive is the server's, the rest is team management's.
ok(!(await mg.d.write('settings/team', { inactive: { 'kim-oda': { name: 'Kim Oda', mode: 'inactive', at: 1 } } })), 'a manager can’t write the status list directly');
ok(await mg.d.write('settings/team', { emuNote: 5 }), 'other team settings still save');
await adb.doc('settings/team').delete();
ok(!(await mg.d.write('settings/team', { inactive: { 'kim-oda': { mode: 'inactive' } } })), 'not even by creating the doc');
ok(await mg.d.write('settings/team', { emuNote: 6 }), 'creating it without the list is fine');
await o.d.call('setManager', { name: 'Kim Oda', on: false });

// After step C, the code's other manager is no longer team management by the code.
if (STEP_C) ok(team.MANAGER_NAMES.length === 1 && team.MANAGER_NAMES[0] === OWNER, 'after step C the code names only the owner');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
