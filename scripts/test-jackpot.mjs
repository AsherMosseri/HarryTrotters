// The daily jackpot (4.0, functions/shared/jackpot.js): the settings, the
// day a ticket is for, buying within the limits, the weighted draw, the
// refund rule, the coins the draw moves (through capMoney / bankAfter, like
// the server's payOut), and the texts.
// Run: node scripts/test-jackpot.mjs
import * as J from '../functions/shared/jackpot.js';
import * as C from '../functions/shared/coins.js';
import { CASINO, bankAfter, holdEntry, shiftLocked } from '../functions/shared/casino.js';
import { capMoney, moneyLine } from '../functions/shared/arcade.js';
import { LOCKED_GAMES } from '../functions/shared/buddy.js';
import { COIN_COMMANDS, serverGroup } from '../functions/shared/commandRules.js';
import { V4_COMMANDS, V4_GAMES } from '../functions/shared/v4.js';
import { zonedMs } from '../functions/shared/matches.js';

let passes = 0;
let failures = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- settings ----------
eq(C.coinSettings({}).jackpot, { price: 5, perDay: 5 }, 'defaults: 5 coins, 5 a day');
eq(C.coinSettings({ jackpot: { price: 0, perDay: 500 } }).jackpot, { price: 1, perDay: 100 }, 'price at least 1, up to 100 a day');
eq(C.coinSettings({ jackpot: { price: 250, perDay: -3 } }).jackpot, { price: 100, perDay: 1 }, 'price up to 100, at least 1 a day');
eq(C.coinSettings({ jackpot: { price: 7.9, perDay: 'x' } }).jackpot, { price: 7, perDay: 5 }, 'whole numbers; junk is the default');
eq(J.jackpotSettings(null), { price: 5, perDay: 5 }, 'nothing saved: the defaults');

// ---------- which game it is ----------
eq(CASINO.includes('jackpot'), true, 'a casino command (coins off, the loan lock, the shift switch)');
eq(shiftLocked('jackpot'), true, 'Casino during shifts off covers it');
eq(LOCKED_GAMES.includes('jackpot'), true, 'a gambling buddy’s lock covers it');
eq(COIN_COMMANDS.includes('jackpot') && serverGroup('jackpot'), 'casino', 'a coin command, in the casino group (#arcade only)');
eq(V4_COMMANDS.includes('jackpot'), true, 'hidden in the app without 4.0');
eq(V4_GAMES.includes('jackpot'), false, 'not a board game');

// ---------- the day a ticket is for ----------
const at = (s) => zonedMs(s); // team time
eq(J.drawAtOf('2026-12-12'), at('2026-12-12T18:00'), 'the draw is 6 PM team time');
eq(new Date(J.drawAtOf('2026-12-12')).toISOString(), '2026-12-12T23:00:00.000Z', '6 PM in New York in December is 23:00 UTC');
eq(new Date(J.drawAtOf('2026-07-04')).toISOString(), '2026-07-04T22:00:00.000Z', 'and 22:00 UTC in summer');
eq(J.jackpotDay(at('2026-12-12T09:00')), '2026-12-12', 'morning: today’s');
eq(J.jackpotDay(at('2026-12-12T17:59')), '2026-12-12', 'a minute before: today’s');
eq(J.jackpotDay(at('2026-12-12T18:00')), '2026-12-13', 'at the draw: tomorrow’s');
eq(J.jackpotDay(at('2026-12-12T23:30')), '2026-12-13', 'late evening: tomorrow’s');
eq(J.jackpotDay(at('2026-12-31T19:00')), '2027-01-01', 'New Year’s Eve evening: next year’s');
eq(J.jackpotDay(at('2026-03-07T20:00')), '2026-03-08', 'the evening before clocks change');
eq(J.dayBefore('2026-03-01'), '2026-02-28', 'the day before');
eq(J.holdId('2026-12-12'), 'jackpot-2026-12-12', 'one held id a day (idempotent day id)');
eq(J.emptyPot('2026-12-12'), { day: '2026-12-12', drawAt: J.drawAtOf('2026-12-12'), pot: 0, tickets: {}, paid: {}, buys: 0 }, 'an empty pot');

// ---------- buying ----------
const cfg = { price: 5, perDay: 5 };
const day = '2026-12-12';
let pot = J.emptyPot(day);
let r = J.buy(pot, { me: 'Leonard', word: '2', cfg, balance: 100, now: 1 });
eq([r.n, r.cost, r.pot.pot, r.pot.tickets, r.pot.paid, r.pot.buys], [2, 10, 10, { Leonard: 2 }, { Leonard: 10 }, 1], 'two tickets: 10 coins in');
pot = r.pot;
r = J.buy(pot, { me: 'Leonard', word: '3', cfg, balance: 90 });
eq([r.n, r.pot.tickets.Leonard, r.pot.pot], [3, 5, 25], 'three more: five, the limit');
pot = r.pot;
r = J.buy(pot, { me: 'Leonard', word: '1', cfg, balance: 75 });
eq(r.error?.[0], 'You have all your tickets for today.', 'a sixth is refused');
r = J.buy(pot, { me: 'Leonard', word: 'max', cfg, balance: 75 });
eq(r.error?.[0], 'You have all your tickets for today.', 'max with none left is refused');
r = J.buy(pot, { me: 'Mia', word: '6', cfg, balance: 100 });
eq(r.error?.[0], 'You can buy 5 more today.', 'more than the limit at once is refused');
r = J.buy(J.buy(pot, { me: 'Mia', word: '3', cfg, balance: 100 }).pot, { me: 'Mia', word: '3', cfg, balance: 85 });
eq(r.error?.[0], 'You can buy 2 more today.', 'the limit counts what you already have');
r = J.buy(pot, { me: 'Mia', word: 'max', cfg, balance: 12 });
eq([r.n, r.cost], [2, 10], 'max: as many as you can afford');
r = J.buy(pot, { me: 'Mia', word: 'max', cfg, balance: 3 });
eq(r.error?.[0], 'That’s 5 coins. You have 3.', 'max with too few coins says so');
r = J.buy(pot, { me: 'Mia', word: '2', cfg, balance: 9 });
eq(r.error?.[0], 'That’s 10 coins. You have 9.', 'not enough coins');
for (const w of ['0', '-1', '1.5', 'abc', '2e400', 'NaN', 'Infinity'])
  eq(J.buy(pot, { me: 'Mia', word: w, cfg, balance: 1e6 }).error?.[0], 'How many tickets?', `“${w}” is not a ticket count`);
r = J.buy(pot, { me: 'Mia', word: '1', cfg: { price: 100, perDay: 100 }, balance: 1e6 });
eq([r.cost, r.pot.pot], [100, 125], 'the price team management set');
r = J.buy(pot, { me: 'Mia', word: '1', cfg: { price: 1e9, perDay: 1e9 }, balance: 1e100 });
eq(r.cost, 100, 'settings past the limits are cut to them');
r = J.buy(pot, { me: 'Mia', word: '', cfg, balance: 100 });
eq(r.error?.[0], 'How many tickets?', 'no number is not a purchase');
// A doc with junk in it: bad counts are none.
const junk = { ...J.emptyPot(day), pot: 10, tickets: { Leonard: 2, Eve: -4, Sam: 1.5, Bob: 'x', '': 3 }, paid: { Leonard: 10 } };
eq(J.entriesOf(junk), [['Leonard', 2]], 'only whole, positive ticket counts');
eq(J.buy(junk, { me: 'Eve', word: '5', cfg, balance: 100 }).pot.tickets.Eve, 5, 'a bad count starts again at 0');

// Renamed during the day: one entry under the current name.
const renamed = J.renamePot({ ...J.emptyPot(day), pot: 20, tickets: { 'Lucas Harte': 2, 'Lucas Hart': 1, Mia: 1 }, paid: { 'Lucas Harte': 10, 'Lucas Hart': 5, Mia: 5 } }, (n) => (n === 'Lucas Harte' ? 'Lucas Hart' : n));
eq([renamed.tickets, renamed.paid], [{ 'Lucas Hart': 3, Mia: 1 }, { 'Lucas Hart': 15, Mia: 5 }], 'a rename merges into the current name');
eq(J.buy(renamed, { me: 'Lucas Hart', word: '3', cfg, balance: 100 }).error?.[0], 'You can buy 2 more today.', 'and the limit counts both names');

// ---------- the draw ----------
eq(J.drawResult(J.emptyPot(day), () => 0.5), { kind: 'none' }, 'nobody entered: nothing');
eq(J.drawResult(null, () => 0.5), { kind: 'none' }, 'no doc: nothing');
const solo = J.buy(J.emptyPot(day), { me: 'Leonard', word: '3', cfg, balance: 100 }).pot;
eq(J.drawResult(solo, () => 0.99), { kind: 'refund', name: 'Leonard', refund: 15 }, 'one person: a refund, no winner');
eq(J.drawMoney(solo, J.drawResult(solo, () => 0)), [{ name: 'Leonard', delta: 15, entry: { game: 'jackpot', icon: '🎰', label: 'Jackpot: tickets back (nobody else entered)', shown: 0 } }], 'the refund gives the coins back at 0');
// Three people: Leonard 1, Mia 3, Sam 1 (sorted: Leonard, Mia, Sam).
let three = J.emptyPot(day);
three = J.buy(three, { me: 'Mia', word: '3', cfg, balance: 100 }).pot;
three = J.buy(three, { me: 'Sam', word: '1', cfg, balance: 100 }).pot;
three = J.buy(three, { me: 'Leonard', word: '1', cfg, balance: 100 }).pot;
eq(J.entriesOf(three), [['Leonard', 1], ['Mia', 3], ['Sam', 1]], 'sorted by name');
eq(J.drawResult(three, () => 0).winner, 'Leonard', 'the first ticket is Leonard’s');
eq(J.drawResult(three, () => 0.2).winner, 'Mia', 'the second is Mia’s');
eq(J.drawResult(three, () => 0.79).winner, 'Mia', 'so is the fourth');
eq(J.drawResult(three, () => 0.8).winner, 'Sam', 'the fifth is Sam’s');
eq(J.drawResult(three, () => 0.9999999).winner, 'Sam', 'the very end is the last ticket');
eq(J.pickWeighted([['A', 1], ['B', 1]], 1), 'B', 'u = 1 stays in range');
eq(J.pickWeighted([['A', 1], ['B', 1]], -1), 'A', 'a negative u stays in range');
eq(J.drawResult(three, () => 0.5), { kind: 'win', winner: 'Mia', tickets: 3, of: 5, people: 3, pot: 25 }, 'the whole result');
// Weighted by tickets: Mia (3 of 5) wins about 60% of 50,000 draws.
let seed = 12345;
const lcg = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const wins = { Leonard: 0, Mia: 0, Sam: 0 };
for (let i = 0; i < 50000; i++) wins[J.drawResult(three, lcg).winner]++;
eq(Math.abs(wins.Mia / 50000 - 0.6) < 0.02 && Math.abs(wins.Leonard / 50000 - 0.2) < 0.02 && Math.abs(wins.Sam / 50000 - 0.2) < 0.02, true, `weighted by tickets (${JSON.stringify(wins)})`);

// The coins the draw moves.
const money = J.drawMoney(three, J.drawResult(three, () => 0.5));
eq(money, [
  { name: 'Leonard', delta: 0, entry: { game: 'jackpot', icon: '🎰', label: 'Jackpot: lost 5', shown: -5 } },
  { name: 'Mia', delta: 25, entry: { game: 'jackpot', icon: '🎰', label: 'Jackpot: won 10', shown: 10 } },
  { name: 'Sam', delta: 0, entry: { game: 'jackpot', icon: '🎰', label: 'Jackpot: lost 5', shown: -5 } },
], 'the winner gets the pot; everyone else’s tickets are lost');
eq(money.reduce((t, x) => t + x.delta, 0), three.pot, 'exactly the pot is paid out');
eq(J.drawMoney(three, { kind: 'none' }), [], 'nothing to pay for nobody');

// Through the payout path: held lines replaced, stats and the week once each.
const NOW = at('2026-12-12T18:00');
const id = J.holdId(day);
let mia = bankAfter({}, 'Mia', -15, holdEntry('🎰', 'Jackpot', 15, id), {}, NOW - 3600000);
eq([mia.net, mia.recent[0].label, mia.recent[0].hold, mia.stats.played || 0], [-15, 'Bet held: Jackpot 15 (playing)', id, 0], 'tickets are a held bet');
const paid = capMoney(money, { Mia: mia.net + 1000 }, () => C.RULES_V4).money;
const miaLine = moneyLine(paid[1], 'jackpot', id, '');
mia = bankAfter(mia, 'Mia', paid[1].delta, miaLine, {}, NOW);
eq([mia.net, mia.recent.length, mia.recent[0].label, mia.recent[0].amount], [10, 1, 'Jackpot: won 10', 10], 'the draw replaces the held line with the result');
eq([mia.stats.played, mia.stats.won, mia.stats.games.jackpot], [1, 10, { played: 1, won: 10 }], 'one play, counted once, per game');
eq(mia.week.net, 10, 'on the weekly casino board: the net');
let sam = bankAfter({}, 'Sam', -5, holdEntry('🎰', 'Jackpot', 5, id), {}, NOW - 60000);
sam = bankAfter(sam, 'Sam', 0, moneyLine(money[2], 'jackpot', id, ''), {}, NOW);
eq([sam.net, sam.recent.length, sam.recent[0].label, sam.recent[0].amount, sam.stats.lost, sam.week.net], [-5, 1, 'Jackpot: lost 5', -5, 5, -5], 'a loser’s line shows the loss');
let leo = bankAfter({}, 'Leonard', -15, holdEntry('🎰', 'Jackpot', 15, id), {}, NOW - 60000);
leo = bankAfter(leo, 'Leonard', 15, moneyLine(J.drawMoney(solo, J.drawResult(solo, () => 0))[0], 'jackpot', id, ''), {}, NOW);
eq([leo.net, leo.recent.length, leo.recent[0].amount, leo.stats.won || 0, leo.week.net], [0, 1, 0, 0, 0], 'a refund ends at 0');
// The ceiling cuts the win (like every casino win); the held tickets still come back.
const near = capMoney(money, { Mia: C.RULES_V4.max - 19 }, () => C.RULES_V4);
eq([near.money[1].delta, near.money[1].entry.shown, near.capped], [19, 4, { Mia: 4 }], '4 under the ceiling before buying: tickets back, the win cut to fit');
eq(near.money[1].entry.label, `Jackpot: won 4${C.cappedText(C.RULES_V4)}`, 'and the line says so');

// ---------- due days ----------
eq(J.isDue({ drawAt: NOW, drawn: false }, NOW), true, 'due at 6 PM');
eq(J.isDue({ drawAt: NOW }, NOW - 60000), true, 'a minute early still counts (the scheduler)');
eq(J.isDue({ drawAt: NOW }, NOW - 10 * 60000), false, 'not 10 minutes early');
eq(J.isDue({ drawAt: NOW, drawn: true }, NOW + 1), false, 'drawn already: never again');
eq(J.isDue(null, NOW), false, 'no doc');

// ---------- texts ----------
const win = { kind: 'win', winner: 'Leonard Brandt', tickets: 1, of: 5, people: 3, pot: 85 };
eq(J.drawText(day, win, { now: NOW }), '🎰 Leonard Brandt won today’s jackpot: 85 coins!', 'the post');
eq(J.drawText(day, win, { now: NOW + 86400000 }), '🎰 Leonard Brandt won Saturday’s jackpot: 85 coins!', 'drawn late: the day’s name');
eq(J.drawText(day, win, { now: NOW, won: 80, cut: ' (capped)' }), '🎰 Leonard Brandt won today’s jackpot: 80 coins! (capped)', 'cut at the ceiling');
eq(J.drawText(day, { kind: 'refund', name: 'Mia Chen', refund: 15 }, { now: NOW }), '🎰 Only Mia Chen entered today’s jackpot, so their 15 coins went back.', 'the refund post');
eq(J.drawText(day, { kind: 'none' }, { now: NOW }), '', 'no post for nobody');
eq(J.lookNote(three, 'Mia', cfg).title, '🎰 Today’s jackpot: 25 coins', 'a look: the pot');
eq(J.lookNote(three, 'Mia', cfg).body, '3 people in. You have 3 of 5 tickets. Tickets are 5 coins; the draw is at 6 PM. Try: /jackpot 1', 'and your tickets');
eq(J.ticketOf({ n: 2, pot: { tickets: { Mia: 3 }, drawAt: 99 } }, 'Mia', cfg), { n: 2, mine: 3, drawAt: 99, left: 2 }, 'the answer: what you have, and how many more today');
eq(J.boughtNote(2, 3, 25, 'arcade', 'arcade').title, '🎰 Bought 2 tickets', 'bought note');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
