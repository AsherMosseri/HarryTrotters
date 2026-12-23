// Emulator check for signing in with name and password, no team code (the
// account function's signInName; functions/shared/signin.js):
//   - the right password: in (members doc, team management for a manager),
//     old names and any capitals work
//   - wrong password, a name not on the team, a name with no password yet,
//     someone removed, someone waiting to be let in, a first name: the same
//     answer, and nothing else in it
//   - this device's limit, and everyone's hourly limit (then even the right
//     password waits, and the team code way still works)
//   - status and signIn tell a device without the team code nothing about a
//     name (and signIn there follows the same rules), and work as before with it
//   - create says nothing about a removed name without the team code
//   - the team code way still works end to end (code, names, ticket, first
//     password, then signing in on another device)
// Made-up people only. The rules' team code is replaced in the emulator only.
// Run (functions/.secret.local needs dummy FTC_API_USER and FTC_API_KEY):
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-signin "node scripts/emu-name-signin.mjs"
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { OWNER } from '../functions/shared/team.js';
import { NAME_FAIL, NAME_PAUSED, NAME_TEAM_TRIES, PW_TRIES } from '../functions/shared/signin.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-signin';
const adb = adminDb(adminApp({ projectId: PROJECT }, 'admin'));
const [FN_IP, FN_PORT] = (process.env.FN_HOST || '127.0.0.1:5001').replace(/^http:\/\//, '').split(':');
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const [FS_IP, FS_PORT] = FS_HOST.split(':');
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const CODE = 'emu-code-name';

let pass = 0;
let fail = 0;
const ok = (cond, msg, extra = '') => {
  if (cond) pass++;
  else fail++;
  console.log(cond ? 'PASS' : 'FAIL', msg, cond ? '' : extra);
};
const show = (x) => JSON.stringify(x);

// The rules with a made-up team code, in the emulator only (the file keeps CHANGE-ME).
const rules = readFileSync('firestore.rules', 'utf8').replace("return 'CHANGE-ME';", `return '${CODE}';`);
const put = await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}:securityRules`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rules }] } }),
});
ok(put.ok, 'the emulator took the rules with the test code', await put.text());
// The server checks the code against the deploy's hash (the emulator has no published rules).
const salt = randomBytes(16).toString('hex');
await adb.doc('signInGate/code').set({ salt, hash: scryptSync(CODE, salt, 32).toString('hex'), setAt: Date.now() });

// ---------- a made-up team ----------
await adb.doc('settings/managers').set({ names: ['Rosa Vega'] });
await adb.doc('settings/names').set({ renames: { 'Ana Ruis': 'Ana Ruiz' } });
await adb.doc('roles/kim-oda').set({ name: 'Kim Oda' });
await adb.doc('roles/ana-ruiz').set({ name: 'Ana Ruiz' });
await adb.doc('roles/bo-li').set({ name: 'Bo Li' });
await adb.doc('roles/lee-park').set({ name: 'Lee Park', removed: true });
await adb.doc('roles/rosa-vega').set({ name: 'Rosa Vega' });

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
    account: (data) => call('account', data).catch((e) => ({ refused: e.code })),
    names: (code) => call('signInNames', { code }),
    ticket: (name, code) =>
      setDoc(doc(db, 'setupTickets', user.uid), { name, code, at: Date.now() }).then(
        () => true,
        () => false,
      ),
  };
}
// The team code way, all of it: code, names, ticket, first password.
async function setUp(name, password) {
  const d = await device();
  const got = await d.names(CODE);
  const ticket = await d.ticket(name, CODE);
  const st = await d.account({ action: 'status', name });
  const r = await d.account({ action: 'create', name, password });
  return { d, got, ticket, st, r };
}
const member = async (d) => (await adb.doc(`members/${d.uid}`).get()).data() || null;
const byName = (d, name, password) => d.account({ action: 'signInName', name, password });
const gate = () => adb.doc('signInGate/nameTries');

// ---------- the team code way, end to end (as before) ----------
const kim = await setUp('Kim Oda', 'kim-pass-1');
ok(Array.isArray(kim.got.names) && kim.got.names.includes('Kim Oda') && !kim.got.names.includes('Lee Park'), 'team code: the names (nobody removed)', show(kim.got));
ok(kim.ticket === true, 'team code: the rules take the ticket');
ok(kim.st.hasPassword === false && kim.st.thisDevice === false && !kim.st.hidden, 'team code: status tells this device the name has no password yet', show(kim.st));
ok(kim.r.ok === true && kim.r.member?.name === 'Kim Oda' && kim.r.member.pending !== true, 'team code: first password made, signed in', show(kim.r));
const ana = await setUp('Ana Ruiz', 'ana-pass-1');
ok(ana.r.ok === true, 'Ana set up', show(ana.r));
const rosa = await setUp('Rosa Vega', 'rosa-pass-1');
ok(rosa.r.ok === true && rosa.r.member.admin === true, 'a manager set up', show(rosa.r));
const owner = await setUp(OWNER, 'owner-pass-1');
ok(owner.r.ok === true && owner.r.member.admin === true, 'the owner set up', show(owner.r));
// A new name, waiting to be let in (has a password, isn't on the team).
const zed = await setUp('Zed Moon', 'zed-pass-1');
ok(zed.r.ok === true && zed.r.member.pending === true, 'a new name waits to be let in', show(zed.r));
// Someone removed who already asked to come back (has a password, waiting).
const lee = await setUp('Lee Park', 'lee-pass-1');
ok(lee.r.ok === true && lee.r.member.pending === true, 'someone removed waits to be let back in', show(lee.r));
// The code way on another device with the password (status, then signIn).
const kim2 = await device();
await kim2.names(CODE);
let r = await kim2.account({ action: 'status', name: 'kim oda' });
ok(r.hasPassword === true && r.thisDevice === false && !r.hidden, 'team code, second device: status says the name has a password', show(r));
r = await kim2.account({ action: 'signIn', name: 'Kim Oda', password: 'wrong-one' });
ok(r.error === 'That password isn’t right.', 'team code: a wrong password says so, as before', show(r));
r = await kim2.account({ action: 'signIn', name: 'Kim Oda', password: 'kim-pass-1' });
ok(r.ok === true && (await member(kim2))?.name === 'Kim Oda', 'team code: signs in with the password, as before', show(r));
r = await (await device().then(async (d) => (await d.names(CODE), d))).account({ action: 'status', name: 'Lee Park' });
ok(r.removed === true, 'team code: status still says someone was removed', show(r));
r = await (await device().then(async (d) => (await d.names(CODE), d))).account({ action: 'status', name: 'Bo Li' });
ok(r.hasPassword === false, 'team code: and who has no password yet', show(r));

// ---------- name and password, no team code ----------
const a = await device();
r = await byName(a, 'Kim Oda', 'kim-pass-1');
ok(r.ok === true && r.member?.name === 'Kim Oda' && r.member.admin === false && !r.member.pending, 'the right password: in', show(r));
const m = await member(a);
ok(m?.name === 'Kim Oda' && m.via === 'password' && m.pending !== true, 'members doc written (via password, not waiting)', show(m));
ok((await adb.doc(`people/${a.uid}`).get()).get('name') === 'Kim Oda', 'people doc written');
ok(!(await adb.doc(`codeOk/${a.uid}`).get()).exists, 'no codeOk left');
r = await byName(await device(), '  ana   RUIS ', 'ana-pass-1');
ok(r.ok === true && r.member?.name === 'Ana Ruiz', 'an old name in any capitals and spaces: the person under the new name', show(r));
r = await byName(await device(), 'rosa vega', 'rosa-pass-1');
ok(r.ok === true && r.member?.admin === true, 'a manager: team management', show(r));

// Every failure: the same answer, nothing else.
const tries = [
  ['wrong password', 'Kim Oda', 'not-it'],
  ['a name not on the team', 'Nobody Here', 'kim-pass-1'],
  ['on the team, no password yet', 'Bo Li', 'anything-1'],
  ['someone removed (with a password)', 'Lee Park', 'lee-pass-1'],
  ['waiting to be let in (with a password)', 'Zed Moon', 'zed-pass-1'],
  ['a first name alone', 'Kim', 'kim-pass-1'],
  ['a near miss', 'Kim Odd', 'kim-pass-1'],
];
const answers = [];
for (const [what, name, pw] of tries) {
  r = await byName(await device(), name, pw);
  answers.push(r);
  ok(show(r) === show({ error: NAME_FAIL }), `${what}: “${NAME_FAIL}”`, show(r));
}
ok(answers.every((x) => show(x) === show(answers[0])), 'all of them exactly the same');
const leeDevice = await device();
await byName(leeDevice, 'Lee Park', 'lee-pass-1');
ok(!(await member(leeDevice)), 'someone removed doesn’t get in this way (no members doc)');
ok((await adb.doc('accounts/bo-li').get()).exists === false, 'no password made for a name without one');
ok((await adb.doc('accounts/nobody-here').get()).exists === false, 'nothing saved under a name not on the team');
ok(((await adb.doc('accounts/kim-oda').get()).get('fails') || 0) >= 1, 'the name’s own count went up (Asher’s list)');
r = await byName(await device(), '', 'x');
ok(r.error === 'Type your name.', 'no name typed: asks for it (not counted)', show(r));
r = await byName(await device(), 'Kim Oda', '');
ok(r.error === 'Type your password.', 'no password typed: asks for it (not counted)', show(r));
r = await byName(await device(), 'Kim Oda', 'kim-pass-1');
ok(r.ok === true, 'Kim still signs in after the wrong tries (the name never locks)', show(r));

// This device's limit (the same count as after the team code).
const lk = await device();
for (let i = 1; i < PW_TRIES; i++) r = await byName(lk, i % 2 ? 'Kim Oda' : 'Nobody Here', `wrong-${i}`);
ok(r.error === NAME_FAIL, `${PW_TRIES - 1} wrong on one device: still the same answer`, show(r));
r = await byName(lk, 'Nobody Else', 'wrong-last');
ok(/Too many tries/.test(r.error || ''), `the ${PW_TRIES}th (any names): this device waits`, show(r));
r = await byName(lk, 'Kim Oda', 'kim-pass-1');
ok(/Too many tries/.test(r.error || '') && !(await member(lk)), 'then even the right password waits', show(r));

// ---------- signIn and status without the team code ----------
await gate().delete();
const nc = await device();
r = await nc.account({ action: 'status', name: 'Kim Oda' });
const hidden = show(r);
ok(r.hidden === true && r.hasPassword === true && r.thisDevice === false && !('removed' in r), 'status without the team code: the same answer (asks for the password)', hidden);
for (const n of ['Bo Li', 'Lee Park', 'Nobody Here', 'Zed Moon', OWNER]) {
  r = await nc.account({ action: 'status', name: n });
  ok(show(r) === hidden, `status without the team code, ${n === OWNER ? 'the owner' : n}: the same answer`, show(r));
}
r = await kim.d.account({ action: 'status', name: 'Kim Oda' });
ok(r.hasPassword === true && r.thisDevice === true && !r.hidden, 'status on a device signed in as that person: the real answer', show(r));
r = await nc.account({ action: 'signIn', name: 'Bo Li', password: 'whatever-1' });
ok(r.error === NAME_FAIL, 'signIn without the team code, no password yet: the same answer (not “no password yet”)', show(r));
r = await nc.account({ action: 'signIn', name: 'Kim Oda', password: 'wrong' });
ok(r.error === NAME_FAIL, 'signIn without the team code, wrong password: the same answer', show(r));
r = await nc.account({ action: 'signIn', name: 'Lee Park', password: 'lee-pass-1' });
ok(r.error === NAME_FAIL && !(await member(nc)), 'signIn without the team code, someone removed: the same answer, not in', show(r));
r = await nc.account({ action: 'signIn', name: 'Kim Oda', password: 'kim-pass-1' });
ok(r.ok === true && r.member?.name === 'Kim Oda', 'signIn without the team code, right password: in (a device that remembers a name)', show(r));
r = await (await device()).account({ action: 'create', name: 'Lee Park', password: 'new-pass-1' });
ok(r.error === 'Enter the team code to set up this name on a new device.', 'create without the team code, someone removed: the same answer as anyone', show(r));
r = await (await device()).account({ action: 'create', name: 'Bo Li', password: 'new-pass-1' });
ok(r.error === 'Enter the team code to set up this name on a new device.' && !(await adb.doc('accounts/bo-li').get()).exists, 'create without the team code: no password made', show(r));

// ---------- everyone's hourly limit ----------
await gate().delete();
let sent = 0;
let last;
while (sent < NAME_TEAM_TRIES - 1) {
  const d = await device();
  for (let i = 0; i < 3 && sent < NAME_TEAM_TRIES - 1; i++, sent++) last = await byName(d, 'Kim Oda', `team-wrong-${sent}`);
}
ok(last.error === NAME_FAIL, `${NAME_TEAM_TRIES - 1} wrong from new devices: not paused yet`, show(last));
r = await byName(await device(), 'Nobody Here', 'team-wrong-last');
ok(r.error === NAME_PAUSED, `the ${NAME_TEAM_TRIES}th: paused for everyone, says to use the team code`, show(r));
ok((await gate().get()).get('lockedUntil') > Date.now() + 50 * 60000, 'paused for an hour');
const fresh = await device();
r = await byName(fresh, 'Kim Oda', 'kim-pass-1');
ok(r.error === NAME_PAUSED && !(await member(fresh)), 'paused: even the right password waits', show(r));
r = await fresh.account({ action: 'signIn', name: 'Kim Oda', password: 'kim-pass-1' });
ok(r.error === NAME_PAUSED && !(await member(fresh)), 'paused: signIn without the team code too', show(r));
// The team code way still works while it's paused.
await fresh.names(CODE);
r = await fresh.account({ action: 'status', name: 'Kim Oda' });
ok(r.hasPassword === true && !r.hidden, 'paused: with the team code, status answers', show(r));
r = await fresh.account({ action: 'signIn', name: 'Kim Oda', password: 'kim-pass-1' });
ok(r.ok === true && (await member(fresh))?.name === 'Kim Oda', 'paused: the team code way still signs in', show(r));
const newbie = await setUp('Bo Li', 'bo-pass-1');
ok(newbie.r.ok === true && newbie.r.member.pending !== true, 'paused: a first password with the team code still works', show(newbie.r));
// After the hour (moved back here): open again.
await gate().set({ fails: 0, since: Date.now() - 2 * 3600000, lockedUntil: Date.now() - 1000 });
r = await byName(await device(), 'Bo Li', 'bo-pass-1');
ok(r.ok === true && r.member?.name === 'Bo Li', 'after the pause: Bo signs in with name and password', show(r));

// Many wrong tries at once from new devices: no more than the limit get checked.
await gate().delete();
const burst = await Promise.all(Array.from({ length: NAME_TEAM_TRIES + 6 }, async (_, i) => byName(await device(), 'Kim Oda', `burst-${i}`)));
const checked = burst.filter((x) => x.error === NAME_FAIL).length;
ok(checked <= NAME_TEAM_TRIES - 1 && burst.every((x) => !x.ok), `${NAME_TEAM_TRIES + 6} wrong at once: only ${checked} checked before the pause`, show(burst));
await gate().delete();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
