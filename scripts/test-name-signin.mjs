// Signing in with name and password, no team code (functions/shared/signin.js
// rosterMatch and nameTry; the account function's signInName uses them):
//   - a typed name is the one person on the team it matches (any capitals,
//     spaces, punctuation; old names through the renamer), never a first
//     name, a near miss, someone removed or waiting, or an ambiguous match
//   - every failure is the same message, and counts the same
//   - this device: 6 wrong, then 10 minutes; everyone: 20 wrong in an hour
//     pauses this way in for an hour (the right password waits too)
// Made-up names only.
// Run: node scripts/test-name-signin.mjs
import {
  NAME_FAIL,
  NAME_PAUSED,
  NAME_TEAM_LOCK_MS,
  NAME_TEAM_TRIES,
  NAME_TEAM_WINDOW_MS,
  PW_LOCK_MS,
  PW_TRIES,
  nameTry,
  rosterMatch,
  waitText,
} from '../functions/shared/signin.js';
import { signInList } from '../functions/shared/roster.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- names ----------
const renames = { 'Ana Ruis': 'Ana Ruiz', 'Sam Ortiz': 'Sammy Ortiz' };
const rename = (n) => renames[n] || n;
const aliasesOf = (n) => [n, ...Object.keys(renames).filter((k) => rename(k) === n)];
const team = signInList({
  people: [{ name: 'kim oda' }, { name: 'Sam Ortiz' }, { name: 'Zed Moon' }],
  roles: [
    { name: 'Kim Oda' },
    { name: 'Ana Ruiz' },
    { name: 'Lee Park', removed: true },
    { name: 'Sammy Ortiz' },
  ],
  rename,
  managers: ['Pat Boss', 'Rosa Vega'],
});
eq(team.includes('Lee Park'), false, 'the list has nobody removed');
const m = (typed) => rosterMatch(typed, team, aliasesOf);
eq(m('Kim Oda'), 'Kim Oda', 'the full name');
eq(m('  kIM   oDA '), 'Kim Oda', 'any capitals and spaces');
eq(m('kim.oda'), 'Kim Oda', 'punctuation');
eq(m('ana ruis'), 'Ana Ruiz', 'an old name is the person under the new one');
eq(m('sam ortiz'), 'Sammy Ortiz', 'another old name (people doc under the old spelling)');
eq(m('pat boss'), 'Pat Boss', 'a manager (from settings/managers)');
eq(m('Kim'), '', 'a first name alone: no');
eq(m('Kim Od'), '', 'a near miss: no');
eq(m('Kim Odas'), '', 'a longer name: no');
eq(m('Lee Park'), '', 'someone removed: no');
eq(m('New Person'), '', 'someone not on the team: no');
eq(m(''), '', 'nothing typed');
eq(m('   '), '', 'only spaces');
eq(m('🙂'), '', 'no letters');
eq(m('x'.repeat(500)), '', 'very long');
eq(rosterMatch('Kim Oda', ['Kim Oda', 'Kim-Oda'], (n) => [n]), 'Kim Oda', 'the same name twice is one person');
eq(rosterMatch('Ana Ruis', ['Ana Ruiz', 'Ana Ruis'], (n) => (n === 'Ana Ruiz' ? [n, 'Ana Ruis'] : [n])), '', 'two different people match: no (ambiguous)');
eq(rosterMatch(null, team, aliasesOf), '', 'null');
eq(rosterMatch('Kim Oda', [null, 7, '', 'Kim Oda'], aliasesOf), 'Kim Oda', 'junk in the list is skipped');

// ---------- one try ----------
const now = 1_700_000_000_000;
eq(nameTry({ right: true }, now), { ok: true }, 'the right password, no limits hit: in');
const w = nameTry({}, now);
eq(w.error, NAME_FAIL, 'wrong: the one message');
eq(w.device, { fails: 1, lockedUntil: 0, at: now, via: 'name' }, 'wrong: this device counts 1');
eq(w.gate, { fails: 1, since: now, lockedUntil: 0 }, 'wrong: everyone’s count starts');
// Every kind of failure is decided the same way: nameTry only sees right/not right.
eq(nameTry({ right: false }, now), w, 'unknown name, no password, removed, wrong password: the same answer and counts');

// The device lock.
let device = null;
let gate = null;
let r;
for (let i = 1; i <= PW_TRIES; i++) {
  r = nameTry({ device, gate }, now + i);
  device = r.device;
  gate = r.gate;
}
eq(r.error, waitText(PW_LOCK_MS), `${PW_TRIES} wrong on one device: “Too many tries. Try again in 10 min.”`);
eq(device.lockedUntil, now + PW_TRIES + PW_LOCK_MS, 'locked for 10 minutes');
r = nameTry({ device, gate, right: true }, now + 60000);
eq([r.ok, r.error, r.device], [undefined, waitText(PW_LOCK_MS - 60000 + PW_TRIES), undefined], 'locked: even the right password waits, and nothing is counted');
r = nameTry({ device, gate, right: true }, now + PW_TRIES + PW_LOCK_MS);
eq(r.ok, true, 'after 10 minutes: in again');

// Everyone's limit: fresh devices (free to make) still add up.
gate = null;
for (let i = 1; i < NAME_TEAM_TRIES; i++) {
  r = nameTry({ device: null, gate }, now + i * 1000);
  gate = r.gate;
}
eq([r.error, gate.fails, !!r.paused], [NAME_FAIL, NAME_TEAM_TRIES - 1, false], `${NAME_TEAM_TRIES - 1} wrong from new devices: not paused yet`);
r = nameTry({ device: null, gate }, now + NAME_TEAM_TRIES * 1000);
eq([r.error, r.paused, r.gate.lockedUntil], [NAME_PAUSED, true, now + NAME_TEAM_TRIES * 1000 + NAME_TEAM_LOCK_MS], `the ${NAME_TEAM_TRIES}th: paused for everyone for an hour`);
gate = r.gate;
r = nameTry({ device: null, gate, right: true }, now + 30 * 60000);
eq([r.ok, r.error, r.paused, r.gate], [undefined, NAME_PAUSED, true, undefined], 'paused: the right password waits too (no way to test passwords), nothing counted');
eq(/team code/.test(NAME_PAUSED), true, 'the pause says to use the team code');
r = nameTry({ device: null, gate, right: true }, gate.lockedUntil);
eq(r.ok, true, 'after the hour: in again');
// The hour starts over.
const old = { fails: NAME_TEAM_TRIES - 1, since: now, lockedUntil: 0 };
r = nameTry({ gate: old }, now + NAME_TEAM_WINDOW_MS);
eq([r.error, r.gate.fails, r.gate.since], [NAME_FAIL, 1, now + NAME_TEAM_WINDOW_MS], 'an hour later the count starts over');
r = nameTry({ gate: old }, now + NAME_TEAM_WINDOW_MS - 1);
eq(r.paused, true, 'still inside the hour: the 20th pauses it');
// The pause comes first: no hint about this device or the password.
r = nameTry({ device: { lockedUntil: now + 5 * 60000 }, gate: { lockedUntil: now + 60000 } }, now);
eq(r.error, NAME_PAUSED, 'paused and locked: says paused');
// Odd docs.
r = nameTry({ device: { fails: 'x', lockedUntil: 'soon' }, gate: { fails: null, since: 'y' } }, now);
eq([r.error, r.device.fails, r.gate.fails], [NAME_FAIL, 1, 1], 'junk in the docs counts as zero');
eq(/name and password don’t match/.test(NAME_FAIL) && /team code/.test(NAME_FAIL), true, 'the message names both and points to the team code');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
