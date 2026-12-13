// Where the team's roster lives (Firestore, never the public code):
//   roles/{personId}     { name, grade, title, subteams, responsibilities, removed }
//                        (the Roster and the org chart; the Team tab edits them)
//   settings/managers    { names } team management besides the owner (OWNER in
//                        shared/team.js); only the server writes it
//   settings/names       { renames } old name → new name
// scripts/seed-roster.mjs copies the code's starting lists there once
// (seedPlan below); until it has, the server and the app fall back to them.
// Pure functions, shared by the server, the seed and the tests.
import { MANAGER_NAMES, OWNER, cleanName, nameKey, onTeam, sameName } from './team.js';

// Team management: the owner, then settings/managers' names. doc: that doc's
// data (null when it doesn't exist yet: then the code's list).
export function managersFrom(doc, fallback = MANAGER_NAMES) {
  const saved = Array.isArray(doc?.names) ? doc.names.filter((n) => typeof n === 'string' && nameKey(n)).map(cleanName) : null;
  const list = [OWNER, ...(saved ?? fallback)];
  return list.filter((n, i) => list.findIndex((m) => sameName(m, n)) === i);
}

// The names the sign-in screen shows once the team code is right
// (signInNames): everyone on the team now, under current names, A to Z.
// Nothing else about them. roster: the code's starting list (only until the
// seed has run).
export function signInList({ people = [], roles = [], rename = (n) => n, managers = MANAGER_NAMES, roster = [] } = {}) {
  const team = { rename, roles, people, roster, managers };
  const all = [...managers, ...roster, ...roles.filter((r) => r && !r.removed).map((r) => r.name), ...people.map((p) => p?.name)]
    .filter((n) => typeof n === 'string' && nameKey(n))
    .map((n) => rename(cleanName(n)));
  const names = [];
  for (const n of all) if (n !== 'Trotbot' && !names.some((m) => sameName(m, n)) && onTeam(n, team)) names.push(n);
  return names.sort((a, b) => a.localeCompare(b));
}

// What the seed writes, from the code's lists and what Firestore has now.
// It never overwrites a field and never adds anyone back:
//   - a roles doc for each starting name (under the current spelling) that
//     has none at its id, with the code's grade and org chart; skipped when
//     any roles doc of theirs (any id, any old name) says removed
//   - grade on an existing roles doc that has none, when the code has one
//     (the app read the code's grade for those people; after step C it can't)
//   - settings/managers.names when that doc has no names yet
//   - renames settings/names doesn't have yet
// code: { roster, managers, renames, grades, org } (the code's lists, any of
// them missing once they're deleted); roles: [{ id, ...data }];
// names: settings/names data; managersDoc: settings/managers data (or null);
// personId: name → doc id.
export function seedPlan({ code = {}, roles = [], names = null, managersDoc = null, personId = nameKey }) {
  const roster = Array.isArray(code.roster) ? code.roster : [];
  const grades = code.grades && typeof code.grades === 'object' ? code.grades : {};
  const org = code.org && typeof code.org === 'object' ? code.org : {};
  const codeRenames = code.renames && typeof code.renames === 'object' ? code.renames : {};
  const others = (Array.isArray(code.managers) ? code.managers : []).filter((n) => !sameName(n, OWNER));
  const empty = !roster.length && !Object.keys(grades).length && !Object.keys(org).length && !Object.keys(codeRenames).length && !others.length;

  // Renames: only the ones Firestore doesn't have.
  const saved = (names && typeof names.renames === 'object' && names.renames) || {};
  const addRenames = Object.fromEntries(Object.entries(codeRenames).filter(([from]) => !(from in saved)));
  const all = { ...codeRenames, ...saved };
  const rename = (n) => {
    let x = n;
    for (let i = 0; i < 10 && all[x] && all[x] !== x; i++) x = all[x];
    return x;
  };

  const byId = new Map(roles.filter((r) => r?.id).map((r) => [r.id, r]));
  // Under current names: the code's defaults are keyed by starting names.
  const people = [...new Set([...roster, ...Object.keys(org), ...Object.keys(grades)])];
  const create = [];
  const grade = [];
  let skippedRemoved = 0;
  let already = 0;
  for (const start of people) {
    const name = rename(cleanName(start));
    if (!nameKey(name)) continue;
    const id = personId(name);
    const removed = roles.some((r) => r?.removed === true && r.name && sameName(rename(cleanName(r.name)), name));
    const g = Number(grades[start]) || 0;
    const doc = byId.get(id);
    if (doc) {
      already++;
      if (g && !doc.grade) grade.push({ id, grade: g });
      continue;
    }
    if (removed) {
      skippedRemoved++;
      continue;
    }
    const o = org[start] || {};
    create.push({
      id,
      data: {
        name,
        ...(g && { grade: g }),
        title: typeof o.title === 'string' ? o.title : '',
        subteams: Array.isArray(o.subteams) ? [...o.subteams] : [],
        responsibilities: Array.isArray(o.responsibilities) ? [...o.responsibilities] : [],
      },
    });
  }
  const managers = !Array.isArray(managersDoc?.names) && others.length ? others.map(cleanName) : null;
  return {
    empty,
    create,
    grade,
    renames: addRenames,
    managers,
    counts: {
      created: create.length,
      gradesAdded: grade.length,
      alreadyThere: already,
      skippedRemoved,
      renamesAdded: Object.keys(addRenames).length,
      managersSaved: managers ? managers.length : 0,
    },
  };
}

// The owner turns team management on or off for someone (setManager).
// list: settings/managers' names now (the owner is never in it). Gives
// { names } (the new list) or { error }. The owner is always team management.
export function managerChange({ list = [], name, on }) {
  const who = cleanName(name);
  if (!nameKey(who)) return { error: 'Who?' };
  if (sameName(who, OWNER)) return { error: 'The owner is always team management.' };
  const rest = list.filter((n) => typeof n === 'string' && nameKey(n) && !sameName(n, who) && !sameName(n, OWNER)).map(cleanName);
  return { names: on ? [...rest, who] : rest };
}

// May this person set someone's status on the Roster (activeMode)? Team
// management sets anyone's; a manager's only the owner, and only Automatic
// ('') or Inactive (the 3-week rule never applies to managers); the owner's
// own never changes. '' when allowed, else why not.
export function modeRefusal({ admin, owner, targetManager, targetOwner, mode }) {
  if (!admin) return 'Only team management can do that.';
  if (!['inactive', 'active', ''].includes(mode)) return 'Unknown status.';
  if (targetOwner) return 'The owner’s status doesn’t change.';
  if (targetManager && !owner) return 'Only the owner can change team management’s status.';
  if (targetManager && mode === 'active') return 'Team management are never inactive on their own.';
  return '';
}
