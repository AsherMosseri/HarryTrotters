// Renames and the owner check (functions/shared/team.js): renameCheck (the
// renamePerson function and demo mode) refuses managers, managers' names,
// Asher, and anyone else's name now or before; isOwner needs team management
// and Asher's name now.
// Run: node scripts/test-renames.mjs
import { OWNER, isOwner, isOwnerName, renameCheck } from '../functions/shared/team.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const renamerOf = (renames) => (n) => {
  let x = n;
  for (let i = 0; i < 10 && renames[x] && renames[x] !== x; i++) x = renames[x];
  return x;
};

const renames = { 'Sam Ortiz': 'Sammy Ortiz' };
const rename = renamerOf(renames);
const names = ['Asher Mosseri', 'Sebastian Tolbert', 'Cooper Mlezcko', 'Sammy Ortiz', 'Ira Kumar'];
const check = (from, to, r = renames) => renameCheck({ from, to, names: names.map(renamerOf(r)), renames: r, rename: renamerOf(r) });

eq(check('Cooper Mlezcko', 'Cooper M').renames, { 'Sam Ortiz': 'Sammy Ortiz', 'Cooper Mlezcko': 'Cooper M' }, 'a plain rename');
eq(!!check('Sebastian Tolbert', 'Seb T').error, true, 'a manager can’t be renamed');
eq(!!check('Asher Mosseri', 'Asher M').error, true, 'Asher can’t be renamed');
eq(!!check('Cooper Mlezcko', 'Asher Mosseri').error, true, 'nobody is renamed onto Asher');
eq(!!check('Cooper Mlezcko', 'asher  mosseri.').error, true, 'in any capitals or spacing');
eq(!!check('Cooper Mlezcko', 'Sebastian Tolbert').error, true, 'or onto another manager');
eq(!!check('Cooper Mlezcko', 'Ira Kumar').error, true, 'or onto someone on the team');
eq(!!check('Cooper Mlezcko', 'IRA KUMAR').error, true, 'in any capitals');
eq(!!check('Cooper Mlezcko', 'Sam Ortiz').error, true, 'or onto someone’s old name (it would merge them)');
eq(!!check('Nobody Here', 'Someone').error, true, 'only someone on the team');
eq(!!check('Sam Ortiz', 'Samuel Ortiz').error, true, 'an old name isn’t renamed (the name now is)');
eq(!!check('Cooper Mlezcko', '   ').error, true, 'a name is needed');
eq(check('Sammy Ortiz', 'Sam Ortiz').renames, { 'Sammy Ortiz': 'Sam Ortiz' }, 'back to their own old name (no loop left)');
eq(check('Sammy Ortiz', 'Samuel Ortiz').renames, { 'Sam Ortiz': 'Samuel Ortiz', 'Sammy Ortiz': 'Samuel Ortiz' }, 'earlier names follow to the newest');
eq(check('Cooper Mlezcko', 'cooper mlezcko').renames['Cooper Mlezcko'], 'cooper mlezcko', 'only the capitals change: fine');
eq(check('Ira Kumar', 'Ira Kumar').error, 'That’s already their name.', 'no change');
// A chain made before the fix that maps someone onto a manager stays refused for new names.
eq(!!check('Ira Kumar', 'Sebastian Tolbert', { ...renames, X: 'Y' }).error, true, 'still refused with other renames around');

// isOwner: team management and Asher's name now.
const r0 = renamerOf({});
eq(isOwner({ name: OWNER, admin: true, via: 'password' }, r0), true, 'Asher (team management) is the owner');
eq(isOwner({ name: OWNER, admin: false }, r0), false, 'a device named Asher without team management isn’t');
eq(isOwner({ name: 'Sebastian Tolbert', admin: true }, renamerOf({ 'Sebastian Tolbert': OWNER })), true, 'a manager mapped onto Asher (old data) would be: hence renames can’t do it now');
eq(isOwner({ name: 'Ira Kumar', admin: false }, renamerOf({ 'Ira Kumar': OWNER })), false, 'a member mapped onto Asher’s name is not');
eq(isOwner({ name: OWNER, admin: true }, renamerOf({ [OWNER]: 'Asher M' })), true, 'Asher renamed is still the owner');
eq(isOwner(null, r0), false, 'no member doc: no');
eq(isOwnerName('Asher M', renamerOf({ [OWNER]: 'Asher M' })), true, 'Asher’s name now counts');
eq(isOwnerName('Ira Kumar', r0), false, 'someone else’s doesn’t');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
