// Barely used games on the owner's Usage page (functions/shared/usage.js):
// which #arcade messages count as plays, the 30-day counts, the last time
// played, the order (least played first) and the "barely used" flag.
// Run: node scripts/test-barely-used.mjs
import { BARELY, USAGE_GAMES, gameTotals, gameUsage, playOf } from '../functions/shared/usage.js';
import { CASINO } from '../functions/shared/casino.js';
import { MULTI } from '../functions/shared/arcade.js';
import { COMMANDS } from '../src/commands.js';

let passes = 0;
let failures = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 12, 20);

// ---------- the list ----------
const ids = USAGE_GAMES.map((g) => g.id);
eq(new Set(ids).size, ids.length, 'each game once');
eq([...CASINO, ...MULTI].every((g) => ids.includes(g)), true, 'every casino and arcade game (board games too)');
eq(['checkers', 'empire', 'jackpot', 'lottery', 'chess', 'battle'].every((g) => ids.includes(g)), true, 'board games, Parts Empire, the jackpot, the lottery');
eq(ids.every((g) => COMMANDS.some((c) => c.name === g)), true, 'each one is a command (so Turn off works)');
eq(USAGE_GAMES.find((g) => g.id === 'challenge').group, 'casino', '/challenge is a casino command');
eq(USAGE_GAMES.find((g) => g.id === 'jackpot').label, 'Daily jackpot', 'labels');

// ---------- which messages are plays ----------
eq(playOf({ by: 'Mia', at: 5, cmd: { name: 'slots' } }), { game: 'slots', at: 5, n: 1 }, 'a game card is a play');
eq(playOf({ by: 'Trotbot', bot: true, at: 5, cmd: { name: 'slots' } }), null, 'Trotbot’s posts aren’t');
eq(playOf({ by: 'Mia', at: 5, text: '/slots 10' }), null, 'a message without a card isn’t');
eq(playOf({ by: 'Mia', at: 5, cmd: { name: 'poll' } }), null, 'a command that isn’t a game isn’t');
eq(playOf({ by: 'Mia', at: 5, cmd: { name: 'lottery', pot: 10 } }), null, 'a lottery card isn’t (its draw counts the people)');
eq(playOf({ by: 'Trotbot', bot: true, at: 9, cmd: { name: 'lottery', draw: { people: 4 } } }), { game: 'lottery', at: 9, n: 4 }, 'a lottery draw: its people');
eq(playOf({ by: 'Trotbot', bot: true, at: 9, cmd: { name: 'jackpot', draw: { people: 1 } } }), { game: 'jackpot', at: 9, n: 1 }, 'a jackpot draw (a refund too)');
eq(playOf({ by: 'Trotbot', bot: true, at: 9, cmd: { name: 'jackpot', draw: {} } }), null, 'a draw with nobody');
eq(playOf(null), null, 'nothing');

// ---------- counts, last played, order, flag ----------
const plays = [
  ...Array.from({ length: 12 }, (_, i) => ({ game: 'slots', at: NOW - i * DAY })),
  ...Array.from({ length: 4 }, (_, i) => ({ game: 'chess', at: NOW - (i + 1) * DAY })),
  { game: 'jackpot', at: NOW - 2 * DAY, n: 3 },
  { game: 'jackpot', at: NOW - 3 * DAY, n: 2 },
  { game: 'mines', at: NOW - 31 * DAY }, // too old
  { game: 'mines', at: NOW + 5 * DAY }, // in the future
  { game: 'dice', at: NOW - 29 * DAY },
  { game: 'nope', at: NOW },
  { game: 'crash', at: NaN },
  { game: 'crash', at: NOW, n: -4 },
];
const rows = gameUsage(plays, { now: NOW, totals: { slots: 500, chess: 9 } });
const row = (id) => rows.find((r) => r.id === id);
eq(rows.length, USAGE_GAMES.length, 'every game has a row');
eq([row('slots').plays, row('slots').last, row('slots').total, row('slots').barely], [12, NOW, 500, false], 'slots: 12 plays, today, well used');
eq([row('chess').plays, row('chess').last, row('chess').barely], [4, NOW - DAY, true], 'chess: 4 plays is barely used');
eq([row('jackpot').plays, row('jackpot').last, row('jackpot').barely], [5, NOW - 2 * DAY, false], 'jackpot: people in the draws (5 is enough)');
eq([row('mines').plays, row('mines').last, row('mines').barely], [0, null, true], 'mines: older than 30 days and the future don’t count: never');
eq([row('dice').plays, row('dice').last], [1, NOW - 29 * DAY], 'dice: 29 days ago counts');
eq(row('crash').plays, 0, 'bad times and counts don’t count');
eq(rows.findIndex((r) => r.id === 'slots'), rows.length - 1, 'the most played is last');
eq(rows.slice(0, 5).every((r) => r.plays === 0 && r.last === null), true, 'never played comes first');
const dice = rows.findIndex((r) => r.id === 'dice');
eq(rows[dice - 1].plays === 0 && rows[dice + 1].plays >= 1, true, 'least played first');
eq(rows.filter((r) => r.plays === 0).map((r) => r.label), rows.filter((r) => r.plays === 0).map((r) => r.label).sort((a, b) => a.localeCompare(b)), 'ties by name');
eq(rows.filter((r) => r.barely).length, rows.filter((r) => r.plays < BARELY.plays).length, 'barely used: fewer than 5 in 30 days');
eq(gameUsage([], { now: NOW }).every((r) => r.barely && r.plays === 0), true, 'nothing played: all barely used');
// Older ties: the longer ago comes first.
const two = gameUsage([{ game: 'rps', at: NOW - 5 * DAY }, { game: 'duel', at: NOW - DAY }], { now: NOW });
eq(two.findIndex((r) => r.id === 'rps') < two.findIndex((r) => r.id === 'duel'), true, 'same plays: longer ago first');

// ---------- all-time totals ----------
eq(gameTotals([{ stats: { games: { slots: { played: 3 }, dice: { played: 1 } } } }, { stats: { games: { slots: { played: 2.5 } } } }, {}, null]), { slots: 5, dice: 1 }, 'all-time plays from the bank docs');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
