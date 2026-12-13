// Team management: these people are managers (they sign in with their own
// password; the server marks them as managers). The list lives in Firestore:
// the owner (OWNER below) and settings/managers' names (shared/roster.js
// managersFrom). This copy is only the fallback until that doc exists.
export const MANAGER_NAMES = ['Asher Mosseri', 'Sebastian Tolbert'];
// managers: the current list (shared/roster.js managersFrom).
export const isManagerName = (name, managers = MANAGER_NAMES) =>
  managers.some((n) => n.toLowerCase() === String(name || '').trim().toLowerCase());
// Passwords: at least this long.
export const PASSWORD_MIN = 6;

// Names: two names are the same person if they match ignoring capitals,
// spaces, and punctuation ("cooper  mlezcko." is Cooper Mlezcko), the same
// way personId (src/data/diff.js) makes ids. Nobody can join, sign in, or be
// added under a name that matches someone else's.
export const nameKey = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const cleanName = (name) =>
  String(name || '')
    .trim()
    .replace(/\s+/g, ' ');
export const sameName = (a, b) => !!nameKey(a) && nameKey(a) === nameKey(b);
// The spelling already on the team for this name, or the cleaned-up name.
export const knownName = (name, names) => names.find((n) => sameName(n, name)) || cleanName(name);

// The starting roster. The roster lives in Firestore now (roles/{personId},
// seeded from this list by scripts/seed-roster.mjs); this copy only counts
// for someone with no roles doc, until the seed has run.
export const ROSTER = [
  'Asher Mosseri',
  'Sebastian Tolbert',
  'Jackson Lucks',
  'Cooper Mlezcko',
  'Michael Meidan',
  'Matthew Kuehl',
  'Katarina Jurasic',
  'Sophia Bermudez',
  'Shrey Kumar',
  'Ira Kumar',
];
// Old spellings mapped to the right name. Renames live in settings/names
// (seeded with these); the app and the server merge this copy until then.
export const RENAMED = { 'Matthew Kuhle': 'Matthew Kuehl' };

// Is this name already someone on the team? Team management (managers),
// people on the Roster (roles), anyone who has signed in before (people) and
// roster (the code's starting list, only until the seed has run), all under
// current names (rename follows renames, so an old name counts too), minus
// people team management removed. A name that isn't waits for team
// management before it can do anything.
export function onTeam(name, { rename = (n) => n, roles = [], people = [], roster = [], managers = MANAGER_NAMES } = {}) {
  const me = rename(cleanName(name));
  if (!nameKey(me)) return false;
  if (isManagerName(me, managers)) return true;
  const is = (n) => !!n && sameName(rename(n), me);
  if (roles.some((r) => r?.removed && is(r.name))) return false;
  return [...roster, ...roles.filter((r) => r && !r.removed).map((r) => r.name), ...people.map((p) => p?.name)].some(is);
}

// A device that can use the app: signed in with a password, and (for a name
// new to the team) let in by team management. members docs from before
// approvals have no pending field, so they count as let in.
export const memberOk = (m) => !!m && m.via === 'password' && m.pending !== true;

// The owner (Asher): REQUESTS_TO in src/config.js. One check everywhere on
// the server: a device of team management (members admin) whose name, with
// renames, is the owner's name now. Firestore's isOwner is the same rule.
// Nobody can be renamed onto a manager's name, and managers' names are never
// renamed (renameCheck below), so the name alone stays his.
export const OWNER = 'Asher Mosseri';
// m: the members doc's data; rename: the renamer (settings/names).
export const isOwner = (m, rename = (n) => n) => !!m && m.admin === true && !!m.name && rename(m.name) === rename(OWNER);
// A name (already under renames) that is the owner's: for exemptions that
// only know the person's name (Controls switches, 4.0).
export const isOwnerName = (name, rename = (n) => n) => !!name && (name === OWNER || name === rename(OWNER));

// Renames on the Roster (the renamePerson function; demo mode runs it too).
// Team management renames a teammate. Refused: a manager (their names are
// fixed), a new name that is a manager's (Asher's included), or the name of
// anyone else on the team, now or before a rename (that would merge two
// people's coins and sign-ins). The person's own old names are fine.
// names: everyone's current names on the team; renames: settings/names;
// managers: team management now (shared/roster.js managersFrom).
// Gives back { error } or { from, to, renames } (the whole new map).
export function renameCheck({ from, to, names = [], renames = {}, rename = (n) => n, managers = MANAGER_NAMES }) {
  const old = cleanName(from);
  const name = cleanName(to).slice(0, 60);
  if (!old || !names.includes(old)) return { error: 'Who?' };
  if (rename(old) !== old) return { error: `${old} has a newer name now.` };
  if (!nameKey(name)) return { error: 'Type a name.' };
  if (isManagerName(old, managers)) return { error: 'Team management’s names can’t be changed.' };
  if (isManagerName(name, managers) || sameName(name, OWNER)) return { error: 'That name belongs to team management.' };
  if (name === old) return { error: 'That’s already their name.' };
  // Everyone else's names, now and before (every key and value in renames that isn't this person).
  const mine = (n) => sameName(rename(n), old);
  const others = [...names, ...Object.keys(renames), ...Object.values(renames)].filter((n) => n && !mine(n));
  const taken = others.find((n) => sameName(n, name));
  if (taken) return { error: `${rename(taken)} already has that name.` };
  // Earlier names for this person point at the new one too; a name that
  // points at itself is dropped.
  const next = {};
  for (const [k, v] of Object.entries(renames)) next[k] = v === old ? name : v;
  next[old] = name;
  for (const [k, v] of Object.entries(next)) if (k === v) delete next[k];
  return { from: old, to: name, renames: next };
}

// Grade levels: each person's roles doc has their grade (saved on the Team
// tab; the seed copied GRADE_DEFAULTS there); anyone without one is DEFAULT_GRADE. 8th grade and below eat middle school lunch,
// which the lab check-in shows separately and auto shifts follow
// (shared/autoshift.js).
export const DEFAULT_GRADE = 9;
export const GRADE_DEFAULTS = { 'Matthew Kuehl': 8, 'Cooper Mlezcko': 8 };

// The subteams: @Subteam in chat, and groups in commands (shared/groups.js).
export const SUBTEAMS = ['Team Management', 'CAD', 'Mechanical', 'Assembly', 'Electrical', 'Programming'];

// Starting org chart: the fallback for someone with no roles doc, until the
// seed (scripts/seed-roster.mjs) has copied it into roles/{personId}. Anything
// edited on the Team tab is saved there too; the server reads both to tell
// who's in a subteam (shared/groups.js).
export const ORG_DEFAULTS = {
  'Asher Mosseri': {
    title: '',
    subteams: ['Team Management', 'Programming', 'Secretary'],
    responsibilities: ['Programming', 'Secretary', 'Team management'],
  },
  'Sebastian Tolbert': {
    title: '',
    subteams: ['Team Management', 'Assembly'],
    responsibilities: ['Team management', 'Logistics', 'Assembly'],
  },
  'Katarina Jurasic': { title: '', subteams: ['Programming'], responsibilities: ['Programming'] },
  'Sophia Bermudez': {
    title: '',
    subteams: ['Mechanical', 'Assembly', 'Electrical'],
    responsibilities: ['Fabrication', 'Assembly', 'Logistics', 'Electrical'],
  },
  'Shrey Kumar': { title: '', subteams: ['CAD'], responsibilities: ['Design (CAD)'] },
  'Jackson Lucks': { title: '', subteams: ['Assembly', 'Electrical'], responsibilities: ['Assembly', 'Electrical'] },
  'Matthew Kuehl': { title: '', subteams: ['CAD'], responsibilities: ['Design (CAD)'] },
  'Cooper Mlezcko': { title: '', subteams: ['Assembly'], responsibilities: ['Assembly'] },
  'Ira Kumar': { title: '', subteams: ['Assembly'], responsibilities: ['Assembly'] },
  'Michael Meidan': { title: '', subteams: ['Programming', 'CAD'], responsibilities: ['Programming', 'Design (CAD)'] },
};

