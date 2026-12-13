// Demo mode's team (?demo): made-up people, never the real roster (that
// lives only in Firestore: functions/shared/roster.js). The owner is the one
// real name (OWNER in functions/shared/team.js: the rules need it anyway).
// Shaped like a seeded Firestore: roles docs with grade and org chart,
// settings/managers' names, settings/names' renames.
import { OWNER } from '../../functions/shared/team.js';

// Team management besides the owner (settings/managers).
export const DEMO_MANAGERS = ['Daniel Reyes'];
// An old spelling still on some demo data (settings/names).
export const DEMO_RENAMED = { 'Lucas Harte': 'Lucas Hart' };

// The roles docs: { name, grade?, title, subteams, responsibilities }.
const ROLES = [
  [OWNER, 0, ['Team Management', 'Programming', 'Secretary'], ['Programming', 'Secretary', 'Team management']],
  ['Daniel Reyes', 0, ['Team Management', 'Assembly'], ['Team management', 'Logistics', 'Assembly']],
  ['Owen Parker', 0, ['Assembly', 'Electrical'], ['Assembly', 'Electrical']],
  ['Leonard Brandt', 8, ['Assembly'], ['Assembly']],
  ['Nicholas Fischer', 0, ['Programming', 'CAD'], ['Programming', 'Design (CAD)']],
  ['Lucas Hart', 8, ['CAD'], ['Design (CAD)']],
  ['Emma Novak', 0, ['Programming'], ['Programming']],
  ['Grace Molina', 0, ['Mechanical', 'Assembly', 'Electrical'], ['Fabrication', 'Assembly', 'Logistics', 'Electrical']],
  ['Arjun Mehta', 0, ['CAD'], ['Design (CAD)']],
  ['Priya Mehta', 0, ['Assembly'], ['Assembly']],
];
const idOf = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const DEMO_ROSTER = ROLES.map(([name]) => name);
export const demoRoles = () =>
  ROLES.map(([name, grade, subteams, responsibilities]) => ({ id: idOf(name), name, ...(grade && { grade }), title: '', subteams, responsibilities }));
// A demo person's grade (the roles docs'), for code that only has a name.
export const DEMO_GRADES = Object.fromEntries(ROLES.filter(([, g]) => g).map(([name, g]) => [name, g]));
