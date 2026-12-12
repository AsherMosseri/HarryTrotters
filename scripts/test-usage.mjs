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

const empty = U.buildUsage([], { now: NOW, people: [] });
eq([empty.days.every((d) => d.active === 0), empty.people.length], [true, 0], 'no data: all zeros');

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
