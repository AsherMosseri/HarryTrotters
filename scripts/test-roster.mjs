// The roster in Firestore (functions/shared/roster.js): managersFrom (the
// owner plus settings/managers, the code's list until that doc exists),
// signInList (the names signInNames gives once the team code is right),
// the team code checks (shared/signin.js: limits on wrong codes) and seedPlan (what scripts/seed-roster.mjs writes: never a field that's there,
// never someone who was removed, renames applied). All names here are made up.
// Run: node scripts/test-roster.mjs
import { checks } from './assert.mjs';
import { OWNER, isManagerName, nameKey, onTeam, renameCheck } from '../functions/shared/team.js';
import { managerChange, managersFrom, modeRefusal, seedPlan, signInList } from '../functions/shared/roster.js';
import { activityOf } from '../functions/shared/activity.js';
import { DEVICE_LOCK_MS, DEVICE_TRIES, TEAM_LOCK_MS, TEAM_TRIES, TEAM_WINDOW_MS, afterWrong, cleanCode, codeFromRules, waitLeft, waitText } from '../functions/shared/signin.js';

const { eq, ok, done } = checks();
const renamerOf = (renames) => (n) => {
  let x = n;
  for (let i = 0; i < 10 && renames[x] && renames[x] !== x; i++) x = renames[x];
  return x;
};

// ---------- managersFrom ----------
eq(managersFrom({ names: ['Rosa Vega'] }), [OWNER, 'Rosa Vega'], 'the owner, then settings/managers');
eq(managersFrom({ names: [] }), [OWNER], 'an empty list: only the owner');
eq(managersFrom({ names: ['  rosa   vega ', 'Rosa Vega', OWNER.toLowerCase(), 7, ''] }), [OWNER, 'rosa vega'], 'cleaned, no repeats, no junk');
eq(managersFrom(null, [OWNER, 'Tom Fall']), [OWNER, 'Tom Fall'], 'no doc yet: the code’s list');
eq(managersFrom({}, [OWNER, 'Tom Fall']), [OWNER, 'Tom Fall'], 'a doc with no names yet: the code’s list');
eq(managersFrom({ names: ['Rosa Vega'] }, [OWNER, 'Tom Fall']), [OWNER, 'Rosa Vega'], 'the doc wins over the code');
const bosses = managersFrom({ names: ['Rosa Vega'] });
ok(isManagerName('rosa vega', bosses) && isManagerName(OWNER, bosses) && !isManagerName('Tom Fall', bosses), 'isManagerName reads the list it is given');

// ---------- onTeam with a list from Firestore ----------
const roles = [
  { id: 'kim-oda', name: 'Kim Oda' },
  { id: 'lee-park', name: 'Lee Park', removed: true },
];
const people = [{ name: 'Ana Ruiz' }, { name: 'lee park' }];
const team = { rename: (n) => n, roles, people, managers: bosses };
ok(onTeam('Rosa Vega', team), 'a manager from settings/managers is on the team');
ok(onTeam('kim oda', team) && onTeam('Ana Ruiz', team), 'roles and people count');
ok(!onTeam('Lee Park', team), 'removed stays removed even with a people doc');
ok(!onTeam('Zed Moon', team), 'a new name is not on the team');
ok(onTeam('Zed Moon', { ...team, roster: ['Zed Moon'] }), 'the code’s roster counts while it is passed (before the seed)');
ok(!onTeam('Lee Park', { ...team, roster: ['Lee Park'] }), 'the code’s roster never brings back someone removed');

// renameCheck and the inactive rule follow the list too.
ok(!!renameCheck({ from: 'Rosa Vega', to: 'Rosa V', names: ['Rosa Vega'], managers: bosses }).error, 'a manager from Firestore can’t be renamed');
ok(!!renameCheck({ from: 'Kim Oda', to: 'Rosa Vega', names: ['Kim Oda', 'Rosa Vega'], managers: bosses }).error, 'nobody can take her name');
eq(renameCheck({ from: 'Kim Oda', to: 'Kim Odaa', names: ['Kim Oda'], managers: bosses }).to, 'Kim Odaa', 'a teammate can be renamed');
const now = Date.UTC(2026, 11, 13, 17);
eq(activityOf('Rosa Vega', { now, managers: bosses }).inactive, false, 'a manager is never inactive');
eq(activityOf('Kim Oda', { now, managers: bosses }).inactive, true, 'a teammate with no lab time is');

// ---------- signInList ----------
const renames = { 'Ana Ruis': 'Ana Ruiz' };
const list = signInList({
  people: [{ name: 'Ana Ruis' }, { name: 'Kim Oda' }, { name: 'Trotbot' }, { name: 'Lee Park' }],
  roles: [...roles, { id: 'mo-li', name: 'Mo Li' }],
  rename: renamerOf(renames),
  managers: bosses,
});
eq(list, [OWNER, 'Ana Ruiz', 'Kim Oda', 'Mo Li', 'Rosa Vega'].sort((a, b) => a.localeCompare(b)), 'current names, A to Z, no repeats, no Trotbot, nobody removed');
ok(list.every((n) => typeof n === 'string'), 'names only');
eq(signInList({ roster: ['Zed Moon'], managers: [OWNER] }), [OWNER, 'Zed Moon'].sort((a, b) => a.localeCompare(b)), 'the code’s roster while it is passed');

// ---------- seedPlan ----------
const code = {
  roster: [OWNER, 'Tom Fall', 'Kim Oda', 'Lee Park', 'Ana Ruis', 'Jo Bell'],
  managers: [OWNER, 'Tom Fall'],
  renames: { 'Ana Ruis': 'Ana Ruiz' },
  grades: { 'Jo Bell': 8, 'Kim Oda': 7 },
  org: {
    [OWNER]: { title: '', subteams: ['Programming'], responsibilities: ['Programming'] },
    'Jo Bell': { title: 'Builder', subteams: ['Assembly'], responsibilities: ['Assembly'] },
    'Ana Ruis': { title: '', subteams: ['CAD'], responsibilities: ['Design (CAD)'] },
  },
};
const empty = seedPlan({ code, roles: [], names: null, managersDoc: null });
eq(empty.counts, { created: 6, gradesAdded: 0, alreadyThere: 0, skippedRemoved: 0, renamesAdded: 1, managersSaved: 1 }, 'an empty database: everyone, the rename, the other manager');
eq(empty.create.find((c) => c.id === 'jo-bell').data, { name: 'Jo Bell', grade: 8, title: 'Builder', subteams: ['Assembly'], responsibilities: ['Assembly'] }, 'grade and org chart from the code');
eq(empty.create.find((c) => c.id === 'tom-fall').data, { name: 'Tom Fall', title: '', subteams: [], responsibilities: [] }, 'no grade in the code: none written (the default applies, as before)');
ok(!empty.create.some((c) => c.id === 'ana-ruis'), 'never under an old spelling');
eq(empty.create.find((c) => c.id === 'ana-ruiz').data.subteams, ['CAD'], 'under the current spelling, with the org chart saved under the old one');
eq(empty.managers, ['Tom Fall'], 'settings/managers gets the managers besides the owner');
eq(empty.renames, { 'Ana Ruis': 'Ana Ruiz' }, 'the code’s rename');
ok(!JSON.stringify(empty.create).includes('addedAt'), 'no addedAt (it would count as joining today)');

// Already partly there.
const later = seedPlan({
  code,
  roles: [
    { id: 'kim-oda', name: 'Kim Oda', subteams: ['CAD'] }, // edited on the Team tab, no grade
    { id: 'jo-bell', name: 'Jo Bell', grade: 10 }, // has a grade: kept
    { id: 'lee-park', name: 'Lee Park', removed: true }, // removed: stays removed
    { id: 'tom-fall-old', name: 'Tom Fal', removed: true }, // removed under an old name
  ],
  names: { renames: { 'Ana Ruis': 'Ana Ruiz', 'Tom Fal': 'Tom Fall' } },
  managersDoc: { names: [] },
});
eq(later.grade, [{ id: 'kim-oda', grade: 7 }], 'grade added only where the doc has none');
ok(!later.create.some((c) => ['kim-oda', 'jo-bell', 'lee-park'].includes(c.id)), 'no doc rewritten');
ok(!later.create.some((c) => c.id === 'tom-fall'), 'removed under an old name: not added back');
eq(later.counts.skippedRemoved, 1, 'counted as skipped');
eq(later.renames, {}, 'a rename already there is left alone');
eq(later.managers, null, 'settings/managers with names already: left alone (even empty)');
eq(later.create.map((c) => c.id).sort(), ['ana-ruiz', 'asher-mosseri'].sort(), 'only the missing ones');
ok(
  seedPlan({ code, roles: [], names: { renames: { 'Ana Ruis': 'Ana Root' } } }).create.some((c) => c.id === 'ana-root') &&
    Object.keys(seedPlan({ code, roles: [], names: { renames: { 'Ana Ruis': 'Ana Root' } } }).renames).length === 0,
  'a newer rename in Firestore wins: the doc goes under that name, the code’s rename is not written',
);

// Run again after seeding: nothing to do.
const seeded = empty.create.map((c) => ({ id: c.id, ...c.data }));
const again = seedPlan({ code, roles: seeded, names: { renames: empty.renames }, managersDoc: { names: empty.managers } });
eq([again.create.length, again.grade.length, Object.keys(again.renames).length, again.managers], [0, 0, 0, null], 'a second run writes nothing');

// After step C: nothing in the code.
const gone = seedPlan({ code: { managers: [OWNER] }, roles: seeded, names: null, managersDoc: null });
eq([gone.empty, gone.create.length, gone.managers], [true, 0, null], 'no lists in the code: nothing to write, settings/managers untouched');
eq(seedPlan({ code: {}, roles: [] }).empty, true, 'nothing at all: empty');
ok(seedPlan({ code, roles: [] }).create.every((c) => c.id === nameKey(c.data.name)), 'each doc id is the person’s id');

// ---------- the team code (shared/signin.js) ----------
eq(codeFromRules("function teamCode() { return 'blue-otter'; }"), 'blue-otter', 'the code from the rules');
eq(codeFromRules("    function teamCode() { return 'CHANGE-ME'; }"), '', 'the placeholder is no code');
eq(codeFromRules('rules with no team code'), '', 'none at all');
eq(cleanCode('  Blue-Otter '), 'blue-otter', 'trimmed and lowercase, like the app and the rules');
eq(cleanCode(null), '', 'nothing typed');

const T0 = Date.UTC(2026, 11, 13, 18);
let state = { device: null, team: null };
for (let i = 1; i < DEVICE_TRIES; i++) {
  state = afterWrong(state, T0 + i);
  eq(waitLeft(state, T0 + i), 0, `wrong code ${i}: can try again`);
}
state = afterWrong(state, T0 + DEVICE_TRIES);
eq(waitLeft(state, T0 + DEVICE_TRIES), DEVICE_LOCK_MS, `wrong code ${DEVICE_TRIES}: this device waits`);
eq(waitLeft({ device: state.device }, T0 + DEVICE_TRIES + DEVICE_LOCK_MS), 0, 'and can try again after the wait');
eq(state.device.fails, 0, 'its count starts over after the wait');
eq(waitLeft({ device: null, team: state.team }, T0 + DEVICE_TRIES), 0, 'another device is not locked by this one alone');

// Many devices (anyone can make new ones): the team's hourly limit.
let teamTries = null;
for (let i = 1; i < TEAM_TRIES; i++) teamTries = afterWrong({ device: null, team: teamTries }, T0 + i * 1000).team;
eq(waitLeft({ team: teamTries }, T0 + TEAM_TRIES * 1000), 0, `${TEAM_TRIES - 1} wrong codes in an hour from new devices: still open`);
teamTries = afterWrong({ device: null, team: teamTries }, T0 + TEAM_TRIES * 1000).team;
eq(waitLeft({ team: teamTries }, T0 + TEAM_TRIES * 1000), TEAM_LOCK_MS, `${TEAM_TRIES} in an hour: new-device sign-in waits for everyone`);
let spread = null;
for (let i = 0; i < TEAM_TRIES * 2; i++) spread = afterWrong({ team: spread }, T0 + i * (TEAM_WINDOW_MS / (TEAM_TRIES / 2))).team;
eq(waitLeft({ team: spread }, T0 + TEAM_TRIES * 2 * (TEAM_WINDOW_MS / (TEAM_TRIES / 2))), 0, 'spread out over hours: the count starts over each hour');
eq(waitText(61000), 'Too many tries. Try again in 2 min.', 'says how long');
eq(waitLeft({ device: { lockedUntil: 'x' }, team: { lockedUntil: null } }, T0), 0, 'junk in the docs is no lock');

// ---------- team management on/off (functions/managers.js setManager) ----------
eq(managerChange({ list: ['Rosa Vega'], name: 'Kim Oda', on: true }), { names: ['Rosa Vega', 'Kim Oda'] }, 'on: added');
eq(managerChange({ list: ['Rosa Vega', 'Kim Oda'], name: 'kim  oda', on: false }), { names: ['Rosa Vega'] }, 'off: removed, any spelling');
eq(managerChange({ list: ['Rosa Vega'], name: 'Rosa Vega', on: true }), { names: ['Rosa Vega'] }, 'on twice: still once');
eq(managerChange({ list: ['Rosa Vega'], name: 'Kim Oda', on: false }), { names: ['Rosa Vega'] }, 'off for someone who isn’t: nothing changes');
eq(managerChange({ list: ['Rosa Vega'], name: OWNER, on: false }), { error: 'The owner is always team management.' }, 'the owner can’t be removed');
eq(managerChange({ list: [OWNER, 'Rosa Vega'], name: 'Kim Oda', on: true }).names, ['Rosa Vega', 'Kim Oda'], 'the owner is never stored in the list');
eq(managerChange({ list: [], name: '  ', on: true }).error, 'Who?', 'no name');

// ---------- whose status may be set (functions/managers.js activeMode) ----------
const ask = (o) => modeRefusal({ admin: true, owner: false, targetManager: false, targetOwner: false, mode: 'inactive', ...o });
eq(ask({}), '', 'a manager marks a member inactive');
eq(ask({ mode: 'active' }), '', 'a manager keeps a member active');
eq(ask({ admin: false }), 'Only team management can do that.', 'a member can’t set anyone’s');
eq(ask({ admin: false, mode: '' }), 'Only team management can do that.', 'a member can’t even clear one');
eq(ask({ targetManager: true }), 'Only the owner can change team management’s status.', 'a manager can’t set another manager’s');
eq(ask({ owner: true, targetManager: true }), '', 'the owner marks a manager inactive');
eq(ask({ owner: true, targetManager: true, mode: '' }), '', 'the owner sets a manager back to Automatic');
eq(ask({ owner: true, targetManager: true, mode: 'active' }), 'Team management are never inactive on their own.', 'keep active makes no sense for a manager');
eq(ask({ owner: true, targetManager: true, targetOwner: true }), 'The owner’s status doesn’t change.', 'the owner’s own status never changes');
eq(ask({ mode: 'gone' }), 'Unknown status.', 'an unknown status');

done();
