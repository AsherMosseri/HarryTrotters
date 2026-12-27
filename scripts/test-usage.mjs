// The owner's Usage page (functions/usage.js, shared/usage.js): active
// people per day and week over 10 weeks, each feature per week, and each
// person's last day and whether they went quiet. Only the team's people
// count; old names add up under the current one. The emulator test checks
// the callable is owner only.
// Run: node scripts/test-usage.mjs
import * as U from '../functions/shared/usage.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
// Thursday Dec 10, 2026, noon New York.
const NOW = Date.UTC(2026, 11, 10, 17);
const at = (day, h = 17) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00Z`).getTime();
const people = ['Maya Cohen', 'Sam Lee', 'Ana Ruiz', 'Ben Ota'];

eq(U.usageFrom(NOW), '2026-10-05', '10 weeks: from the Monday 9 weeks before this one');
const events = [
  { name: 'Maya Cohen', feature: 'chat', at: at('2026-12-10') },
  { name: 'Maya Cohen', feature: 'chat', at: at('2026-12-10', 18) },
  { name: 'Maya Cohen', feature: 'tasks', day: '2026-12-09' },
  { name: 'Sammy', feature: 'arcade', at: at('2026-12-08') },
  { name: 'Trotbot', feature: 'chat', at: at('2026-12-10') },
  { name: 'Ana Ruiz', feature: 'shifts', at: at('2026-11-20') },
  { name: 'Ana Ruiz', feature: 'lablogs', day: '2026-11-21' },
  { name: 'Ana Ruiz', feature: 'chat', at: at('2026-11-24') },
  { name: 'Ana Ruiz', feature: 'market', at: at('2026-11-25') },
  { name: 'Ana Ruiz', feature: 'chat', at: at('2026-11-26') },
  { name: 'Ben Ota', feature: 'scouting', at: at('2026-09-01') },
  { name: 'Maya Cohen', feature: 'gossip', at: at('2026-12-10') },
  { name: 'Maya Cohen', feature: 'chat', at: at('2026-12-11', 12) },
];
const rename = (n) => (n === 'Sammy' ? 'Sam Lee' : n);
const u = U.buildUsage(events, { now: NOW, people, rename });
eq(u.today, '2026-12-10', 'today, team time');
eq(u.days.length, 67, 'one row a day from Oct 5 to today');
eq(u.days.at(-1), { day: '2026-12-10', active: 1 }, 'today: Maya (the bot left out)');
eq(u.days.find((d) => d.day === '2026-12-08').active, 1, 'an old name counts under the new one');
eq(u.weeks.length, 10, '10 weeks');
eq(u.weeks.at(-1).mon, '2026-12-07', 'this week');
eq(u.weeks.at(-1).active, 2, 'this week: Maya and Sam');
eq(u.weeks.at(-1).features.chat, 2, 'Maya’s two messages today (tomorrow’s and the bot’s left out)');
eq(u.weeks.at(-3).active, 1, 'the week of Nov 23: Ana');
const chat = u.features.find((f) => f.id === 'chat');
eq([chat.label, chat.weeks.at(-1), chat.people.at(-1), chat.weeks.at(-3)], ['Chat', 2, 1, 2], 'chat per week: times and people');
eq(u.features.map((f) => f.id), U.USAGE_FEATURES.map(([id]) => id), 'every feature, in order; unknown ones ignored');
eq(u.features.find((f) => f.id === 'scouting').weeks.every((n) => n === 0), true, 'before the 10 weeks: not counted');

const by = Object.fromEntries(u.people.map((p) => [p.name, p]));
eq([by['Maya Cohen'].last, by['Maya Cohen'].recent, by['Maya Cohen'].prior], ['2026-12-10', 2, 0], 'Maya: active 2 days lately');
eq(by['Maya Cohen'].top, ['chat', 'tasks'], 'what Maya uses most');
eq([by['Ana Ruiz'].last, by['Ana Ruiz'].recent, by['Ana Ruiz'].prior, by['Ana Ruiz'].quiet], ['2026-11-26', 0, 5, true], 'Ana: 5 days, then none: went quiet');
eq([by['Ben Ota'].last, by['Ben Ota'].quiet], [null, false], 'Ben: nothing in 10 weeks (not quiet: nothing before either)');
eq(u.people[0].name, 'Ana Ruiz', 'quiet people first');
eq(u.people.length, 4, 'everyone on the team, active or not');

// Went quiet.
eq(U.wentQuiet(0, 3), true, '3 days, then none');
eq(U.wentQuiet(1, 3), true, '3, then 1');
eq(U.wentQuiet(2, 6), true, '6, then 2');
eq(U.wentQuiet(3, 6), false, '6, then 3: not quiet');
eq(U.wentQuiet(0, 2), false, 'only 2 days before: too little to say');
eq(U.USAGE_TTL, 600000, 'the server keeps it 10 minutes');

// ---------- who counts as the team ----------
// Signing in once doesn't put you on the team: a test name and a spare account
// must not make 2 of 11 read as 2 of 13.
const team = U.usageTeam({
  people: [{ name: 'Maya Cohen' }, { name: 'maya  cohen' }, { name: 'Sammy' }, { name: 'Test' }, { name: 'Boss Two' }, { name: 'Gone Person' }, { name: '' }, null],
  roles: [{ name: 'Maya Cohen' }, { name: 'Sam Lee', removed: false }, { name: 'Ana Ruiz' }, { name: 'Gone Person', removed: true }, null],
  managers: ['The Boss', 'Maya Cohen'],
  rename,
});
eq(team.team, ['Maya Cohen', 'Sam Lee', 'Ana Ruiz', 'The Boss'], 'the team: the Roster and team management, each once, under current names');
eq(team.others, ['Test', 'Boss Two'], 'signed in but not on the Roster: listed apart (someone removed isn’t listed)');
eq(U.usageTeam({ roles: [{ name: 'The Boss', removed: true }], managers: ['The Boss'] }).team, ['The Boss'], 'team management always counts');
eq(U.usageTeam({ roles: [{ name: 'Ana Ruiz' }, { name: 'Sammy' }, { name: 'Sam Lee', removed: true }], rename }).team, ['Ana Ruiz'], 'taken off the Roster wins over a leftover doc under an old name');
eq(U.teamShare(2, 11), 18, '2 of 11 is 18%');
eq([U.teamShare(0, 0), U.teamShare(3, 0), U.teamShare(1, 3)], [0, 0, 33], 'nobody on the team: 0%, not NaN');
const withOthers = U.buildUsage([{ name: 'Test', feature: 'chat', at: NOW }], { now: NOW, people: team.team, others: team.others });
eq([withOthers.weeks.at(-1).active, withOthers.others], [0, ['Test', 'Boss Two']], 'an account that isn’t on the team doesn’t count as active either');

// ---------- the weekly bars ----------
eq([U.barPct(10, 10), U.barPct(8, 10), U.barPct(7, 10), U.barPct(0, 10)], [100, 80, 70, 0], 'a bar’s height is its share of the tallest');
eq([U.barPct(1, 1000), U.barPct(3, 0)], [4, 100], 'one person still shows a sliver; no tallest: full');

// ---------- the Market: every spend there ----------
eq(
  U.marketEvents([
    { type: 'spend', what: 'market', item: 'pet:treat', person: 'Ana Ruiz', at: 5 },
    { type: 'spend', what: 'market', item: 'perk:p1', person: 'Sammy', at: 6 },
    { type: 'spend', what: 'tournament', person: 'Ana Ruiz', at: 7 },
    { type: 'spend', what: 'other', person: 'Ana Ruiz', at: 8 },
    { type: 'refund', item: 'perk:p1', person: 'Ana Ruiz', at: 9 },
    { type: 'award', person: 'Ana Ruiz', at: 9 },
    null,
  ]),
  [
    { name: 'Ana Ruiz', feature: 'market', at: 5 },
    { name: 'Sammy', feature: 'market', at: 6 },
    { name: 'Ana Ruiz', feature: 'market', at: 7 },
  ],
  'pet food, perks and tournament entries, once each; refunds and awards aren’t buys',
);

// ---------- Learn ----------
const learnt = U.learnEvents({
  rename,
  daily: [{ name: 'Maya Cohen', day: '2026-12-09' }],
  // Paid for two right answers on the 8th.
  ledger: [
    { type: 'award', source: 'quiz', person: 'Sammy', at: at('2026-12-08') },
    { type: 'award', source: 'quiz', person: 'Sam Lee', at: at('2026-12-08', 18) },
    { type: 'award', source: 'daily', person: 'Maya Cohen', at: at('2026-12-09') },
    { type: 'award', source: 'game', person: 'Maya Cohen', at: at('2026-12-09') },
  ],
  states: [
    { name: 'Sam Lee', days: { '2026-12-08': 5, '2026-12-10': 3 }, lastAnswerAt: at('2026-12-10') },
    // The same person's state under an old name: not twice.
    { name: 'Sammy', days: { '2026-12-08': 4 }, lastAnswerAt: at('2026-12-08') },
    // From before the days were kept: only the last one is known.
    { name: 'Ana Ruiz', lastAnswerAt: at('2026-12-01'), auto: { at: at('2026-12-02') } },
    { name: 'Ben Ota', days: 'nope' },
    null,
  ],
});
const learnKey = Object.fromEntries(learnt.map((e) => [`${e.name} ${e.day}`, e.n]).sort());
eq(
  learnKey,
  { 'Ana Ruiz 2026-12-01': 1, 'Ana Ruiz 2026-12-02': 1, 'Maya Cohen 2026-12-09': 1, 'Sam Lee 2026-12-08': 5, 'Sam Lee 2026-12-10': 3 },
  'questions answered a day: the daily one, the kept counts, else what was paid or answered last',
);
eq(learnt.every((e) => e.feature === 'learn'), true, 'as Learn');
eq(U.learnDays({ '2026-08-01': 9, '2026-12-08': 2, '2026-12-10': 1 }, NOW), { '2026-12-08': 2, '2026-12-10': 2 }, 'one more today, and days past the 10 weeks dropped');
eq(U.learnDays(undefined, NOW), { '2026-12-10': 1 }, 'the first one');
const two = U.buildUsage([...learnt, { name: 'Ana Ruiz', feature: 'city', day: '2026-12-10' }], { now: NOW, people, rename });
const feat = (id) => two.features.find((f) => f.id === id);
eq([feat('learn').label, feat('learn').weeks.at(-1), feat('learn').people.at(-1)], ['Learn', 9, 2], 'Learn: 9 questions by 2 people this week');
eq([feat('city').label, feat('city').weeks.at(-1)], ['Pet City', 1], 'Pet City: one visit');

const empty = U.buildUsage([], { now: NOW, people: [] });
eq([empty.days.every((d) => d.active === 0), empty.people.length], [true, 0], 'no data: all zeros');

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
