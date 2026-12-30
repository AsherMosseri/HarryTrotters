// The weekly casino tournament (the coin reset): everyone's bank doc keeps
// this week's casino and arcade net (casino.bankAfter: week), the board is
// the bank docs (coins.js weeklyBoard), and Monday morning the server posts
// last week's winner once (functions/weekly.js, checked in the emulator
// test). Weeks run Monday to Sunday, New York time.
// Run: node scripts/test-weekly-casino.mjs
import * as C from '../functions/shared/coins.js';
import { bankAfter } from '../functions/shared/casino.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const at = (iso) => new Date(iso).getTime();

// Team weeks (New York): Monday to Sunday.
eq(C.teamWeek(at('2026-12-10T17:00:00Z')), '2026-12-07', 'a Thursday: that Monday');
eq(C.teamWeek(at('2026-12-07T05:30:00Z')), '2026-12-07', 'Monday 12:30 AM New York: the new week');
eq(C.teamWeek(at('2026-12-07T04:30:00Z')), '2026-11-30', 'Sunday 11:30 PM New York (Monday in UTC): still last week');
eq(C.teamWeek(at('2026-12-13T23:00:00Z')), '2026-12-07', 'Sunday evening: still this week');
eq(C.weekBefore('2026-12-07'), '2026-11-30', 'the week before');
eq(C.weekBefore('2026-03-09'), '2026-03-02', 'across the clock change');
eq(C.teamWeek(at('2026-03-09T04:30:00Z')), '2026-03-09', 'Monday after the spring clock change (12:30 AM EDT)');

// weekAfter: adds up within a week, starts over on Monday.
const thu = at('2026-12-10T17:00:00Z');
const w1 = C.weekAfter(undefined, 40, thu);
eq(w1, { mon: '2026-12-07', net: 40, played: 1 }, 'first game of the week');
const w2 = C.weekAfter(w1, -15, thu + 3600000);
eq(w2, { mon: '2026-12-07', net: 25, played: 2 }, 'a loss counts against it');
eq(C.weekAfter(w2, 10, at('2026-12-14T15:00:00Z')), { mon: '2026-12-14', net: 10, played: 1 }, 'a new week starts from zero');

// bankAfter keeps the week only for games.
let bank = { name: 'Maya Cohen', net: 0 };
bank = bankAfter(bank, 'Maya Cohen', 30, { game: 'slots', icon: '🎰', label: 'Slots: won 30' }, {}, thu);
eq(bank.week, { mon: '2026-12-07', net: 30, played: 1 }, 'a casino game counts');
bank = bankAfter(bank, 'Maya Cohen', -50, { icon: '🎁', label: 'Gave Sam 50' }, {}, thu + 1000);
eq(bank.week, { mon: '2026-12-07', net: 30, played: 1 }, 'a gift does not');
bank = bankAfter(bank, 'Maya Cohen', -20, { icon: '💣', label: 'Bet held: Mines 20 (playing)', hold: 'g1' }, {}, thu + 2000);
eq(bank.week.played, 1, 'a held bet is not a game yet');
bank = bankAfter(bank, 'Maya Cohen', 0, { game: 'mines', shown: -20, settles: 'g1', icon: '💣', label: 'Mines: lost 20' }, {}, thu + 3000);
eq(bank.week, { mon: '2026-12-07', net: 10, played: 2 }, 'its end counts once, at the overall result');

// The board: this week's players only, best first.
const banks = {
  'Maya Cohen': { name: 'Maya Cohen', week: { mon: '2026-12-07', net: 120, played: 4 } },
  'Sam Lee': { name: 'Sam Lee', week: { mon: '2026-12-07', net: -30, played: 9 } },
  'Ana Ruiz': { name: 'Ana Ruiz', week: { mon: '2026-11-30', net: 900, played: 2 } },
  'Ben Ota': { name: 'Ben Ota' },
  'Dee Park': { name: 'Dee Park', week: { mon: '2026-12-07', net: 120, played: 6 } },
};
const board = C.weeklyBoard(banks, '2026-12-07');
eq(board.map((r) => r.name), ['Dee Park', 'Maya Cohen', 'Sam Lee'], 'best first; a tie goes to more games; last week and nobody left out');
eq(board[2], { name: 'Sam Lee', net: -30, played: 9 }, 'a loss still shows');
eq(C.weeklyBoard({}, '2026-12-07'), [], 'nobody played: empty');

// From raw docs: old names add up under the current one.
const docs = [
  { name: 'Sammy', week: { mon: '2026-12-07', net: 20, played: 1 } },
  { name: 'Sam Lee', week: { mon: '2026-12-07', net: 15, played: 2 } },
  { name: 'Ana Ruiz', week: { mon: '2026-11-30', net: 50, played: 1 } },
  { week: { mon: '2026-12-07', net: 99, played: 1 } },
];
const rename = (n) => (n === 'Sammy' ? 'Sam Lee' : n);
eq(C.weeklyFromDocs(docs, '2026-12-07', rename), [{ name: 'Sam Lee', net: 35, played: 3 }], 'renamed docs add up; a doc with no name is skipped');

// The Monday post.
const post = C.weeklyPost(board, { prize: 'Pick the lab music for a week', paid: 0 });
eq(post.split('\n')[0], '🏆 Last week’s casino board: Dee wins! Prize: Pick the lab music for a week.', 'winner and prize');
eq(post.split('\n').slice(1), ['🥇 Dee Park +120', '🥈 Maya Cohen +120', 'A new week started this morning.'], 'medals for who’s up, never for a loss');
eq(C.weeklyPost(board.slice(2), { prize: 'Cake' }), '', 'a week where everyone lost: nobody wins');
// Places: only somebody who's up has one.
eq(C.weeklyPlaces(board), [1, 2, null], 'a loss has no place');
eq(C.weeklyPlaces([{ name: 'Sam Lee', net: -20, played: 1 }]), [null], 'the only player, down 20: not #1');
eq(C.weeklyPlaces([{ name: 'Ana Ruiz', net: 0, played: 2 }]), [null], 'even isn’t up');
eq(C.weeklyPlaces([]), [], 'nobody');
eq(C.weeklyPost(board.slice(0, 1), { paid: 250 }).split('\n')[0], '🏆 Last week’s casino board: Dee wins! Prize: 250 coins.', 'a coin prize');
eq(C.weeklyPost(board.slice(0, 1), { prize: 'Cake', paid: 1000 }).split('\n')[0], '🏆 Last week’s casino board: Dee wins! Prize: Cake + 1,000 coins.', 'both');
eq(C.weeklyPost(board.slice(0, 1), {}).split('\n')[0], '🏆 Last week’s casino board: Dee wins!', 'no prize set');
eq(C.weeklyPost([], { prize: 'Cake' }), '', 'nobody played: no post');

// Settings: prize text and coins kept in bounds.
eq(C.coinSettings({}).weekly, { prize: '', coins: 0 }, 'default: no prize');
eq(C.coinSettings({ weekly: { prize: 'x'.repeat(200), coins: 5000 } }).weekly, { prize: 'x'.repeat(120), coins: 1000 }, 'prize up to 120 letters, coins up to 1,000');
eq(C.coinSettings({ weekly: { coins: -5 } }).weekly.coins, 0, 'no negative prize');

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
