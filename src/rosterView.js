// What the Roster (TeamView.jsx) shows, and to whom.
import { ORG_GROUPS, sameName } from './config.js';

// How many tasks someone has overdue: only they and team management see it.
export const seesOverdue = ({ me, isManager }, name) => isManager || (!!me && sameName(me, name));

// Responsibilities, minus any that only repeat a subteam they're in (the
// subteams are already shown beside the name).
export function ownDuties(responsibilities = [], subteams = []) {
  const has = new Set(subteams.map((s) => s.toLowerCase()));
  return responsibilities.filter((r) => !has.has(r.trim().toLowerCase()));
}

// The Subteams tab on a phone: one card each, in the chart's order.
export function subteamCards(people) {
  const cards = ORG_GROUPS.map((name) => ({ name, members: people.filter((p) => p.subteams.includes(name)) }));
  const none = people.filter((p) => !p.subteams.length);
  return none.length ? [...cards, { name: 'No subteam yet', members: none }] : cards;
}
