// What the Roster shows and to whom (src/rosterView.js). Made-up names.
//   node scripts/test-roster-view.mjs
import { checks } from './assert.mjs';
import { ORG_GROUPS } from '../src/config.js';
import { ownDuties, seesOverdue, subteamCards } from '../src/rosterView.js';

const { eq, done } = checks();

// Overdue counts: the person and team management.
eq(seesOverdue({ me: 'Rosa Vega', isManager: false }, 'Rosa Vega'), true, 'your own overdue count');
eq(seesOverdue({ me: 'rosa  vega', isManager: false }, 'Rosa Vega'), true, 'the same name typed another way');
eq(seesOverdue({ me: 'Tom Fall', isManager: false }, 'Rosa Vega'), false, 'not a teammate’s');
eq(seesOverdue({ me: 'Tom Fall', isManager: true }, 'Rosa Vega'), true, 'team management see everyone’s');
eq(seesOverdue({ me: '', isManager: false }, ''), false, 'nobody signed in sees nothing');

// Responsibilities that only repeat the subteams.
eq(ownDuties(['Programming', 'Secretary', 'team management'], ['Programming', 'Secretary', 'Team Management']), [], 'only the subteams again: nothing left to say');
eq(ownDuties(['Assembly', 'Runs the parts drawer'], ['Assembly']), ['Runs the parts drawer'], 'a real one stays');
eq(ownDuties(['CAD'], ['Assembly']), ['CAD'], 'a subteam they’re not in stays: it says something');
eq(ownDuties(undefined, undefined), [], 'nothing saved');

// The Subteams tab on a phone.
const p = (name, ...subteams) => ({ name, subteams });
const cards = subteamCards([p('Rosa Vega', 'CAD', 'Team Management'), p('Tom Fall', 'CAD'), p('Ann Lake')]);
eq(cards.map((c) => c.name), [...ORG_GROUPS, 'No subteam yet'], 'every subteam in the chart’s order, then who has none');
eq(cards.find((c) => c.name === 'CAD').members.map((m) => m.name), ['Rosa Vega', 'Tom Fall'], 'someone in two subteams is on both cards');
eq(cards.at(-1).members.map((m) => m.name), ['Ann Lake'], 'no subteam yet');
eq(subteamCards([p('Tom Fall', 'CAD')]).map((c) => c.name), ORG_GROUPS, 'no “No subteam yet” card when everyone has one');
done();
