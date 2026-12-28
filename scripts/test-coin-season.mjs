// Coin seasons (the owner's reset): every way a balance is worked out counts
// only what came after the season's start, plus the start (100). Each path is
// checked on its own, so one that ignored the season would fail here:
// wallet (the app), coinInput (the app's and server's documents → input),
// freshWallet (the server's freshCoins), bankItems, leaderboard, coinsByName
// (old names' bank docs), and the reset and undo themselves.
// Run: node scripts/test-coin-season.mjs
import * as C from '../functions/shared/coins.js';
import * as S from '../functions/shared/coinSeason.js';
import { bankAfter, holdEntry } from '../functions/shared/casino.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const ME = 'Mia Chen';
const OLD = 'Mia Chenn'; // an old spelling, with its own bank doc
const H = 3600000;
const T0 = Date.UTC(2026, 10, 10, 15); // before the reset
const RESET = Date.UTC(2026, 11, 1, 15);
const T1 = RESET + 2 * H; // after
const NOW = RESET + 48 * H;
const rename = (n) => (n === OLD ? ME : n);
const season = { n: 2, from: RESET, start: 100 };
const cfgOf = (s) => C.coinSettings({ start: '2026-08-28', ratesFrom: '2026-01-01' }, s);

// Before the reset: a fortune (a grant of a googol, a huge casino net, tasks,
// lab time). After: a few small things.
const tasks = [
  { id: 'a', title: 'Old task', status: 'done', assignees: [ME], createdBy: 'Leonard Brandt', completedAt: T0 },
  { id: 'b', title: 'New task', status: 'done', assignees: [ME], createdBy: 'Leonard Brandt', completedAt: T1 },
];
const shifts = [
  { person: ME, start: T0, end: T0 + 2 * H },
  { person: ME, start: T1, end: T1 + H },
];
const ledger = [
  { id: 'g1', type: 'grant', to: ME, amount: 1e100, note: 'old googol', at: T0 },
  { id: 'g2', type: 'grant', to: ME, amount: 20, note: 'new bonus', at: T1 + 10 },
  { id: 's1', type: 'spend', person: ME, amount: 5, what: 'skip', at: T1 + 20 },
];
// Bank docs as they are after the reset (bankAtReset moved the old nets aside).
let bank = { name: ME, net: 3e45, since: T0, recent: [{ at: T0 + 5, amount: 3e45, icon: '🎰', label: 'Slots: won a lot', game: 'slots' }] };
let oldBank = { name: OLD, net: -2e30, since: T0, recent: [{ at: T0 + 6, amount: -2e30, icon: '🎰', label: 'Dice: lost' }] };
bank = S.bankAtReset(bank, 2);
oldBank = S.bankAtReset(oldBank, 2);
eq(bank.net, 0, 'reset: the bank net is moved aside');
eq(bank.pastNet['2'], 3e45, 'reset: what was moved is kept (pastNet)');
eq(S.bankAtReset(bank, 2), null, 'reset twice for the same season: nothing more');
// A small win after the reset (the old net would swallow it in the rounding).
bank = bankAfter(bank, ME, 7, { game: 'slots', icon: '🎰', label: 'Slots: won 7', shown: 7 }, {}, T1 + 30);
eq(bank.net, 7, 'a win of 7 after the reset counts exactly');

// In season: 15 (new task) + 4 (1 h lab) + 20 (bonus) − 5 (skip) + 7 (slots) + 100 (start) = 141.
const WANT = 141;
const cfg = cfgOf(season);
const input = C.coinInput({ tasks, shifts, ledger, bank: [{ ...bank, id: 'mia-chen' }, { ...oldBank, id: 'mia-chenn' }], rename, cfg, names: [ME], now: NOW });
eq(C.wallet(ME, input).balance, WANT, 'wallet (the app): only this season, plus 100');
const fresh = C.freshWallet(ME, { tasks, shifts, rename, cfg }, { ledger, banks: [{ ...bank, id: 'mia-chen', name: ME }, { ...oldBank, id: 'mia-chenn' }], now: NOW });
eq(fresh.balance, WANT, 'freshWallet (the server): the same');
eq(C.wallet(ME, input).history.some((x) => x.kind === 'season' && x.amount === 100), true, 'the history starts with the season line');
eq(C.wallet(ME, input).history.every((x) => x.at >= RESET || x.held), true, 'nothing from before the reset in the history');
eq(C.wallet(ME, input).earned, 19, 'earned: only this season’s task and lab time');

// Each path on its own.
eq(C.bankItems(ME, { [ME]: bank }, season).reduce((t, x) => t + x.amount, 0), 7, 'bankItems: only this season’s casino');
eq(C.bankItems(ME, { [ME]: { name: ME, net: 3e45, since: T0, recent: [] } }, season).length, 0, 'bankItems: a doc the reset missed counts nothing from before');
eq(C.bankItems(ME, { [ME]: { name: ME, net: 9, since: T1, recent: [{ at: T1, amount: 9 }] } }, season)[0].amount, 9, 'bankItems: a doc made after the reset counts whole');
const lb = C.leaderboard([ME], { tasks, shifts, ledger, bank: {}, cfg, now: NOW });
eq(lb[0].coins, 15 + 4 + 20, 'leaderboard: earned this season only (grants count, the old googol doesn’t)');
const merged = C.coinsByName({ bank: [{ ...bank, id: 'mia-chen' }, { ...oldBank, id: 'mia-chenn' }].map((b) => C.seasonBank(b, season)) }, rename, [ME]).bank[ME];
eq(merged.net, 7, 'coinsByName: old names’ bank docs counted for this season only');
eq(C.seasonBank(C.seasonBank(bank, season), season), C.seasonBank(bank, season), 'seasonBank twice changes nothing');

// Without a season everything counts, the old way (the old googol dominates).
const all = C.coinInput({ tasks, shifts, ledger, bank: [{ ...S.bankAtUndo(bank, 2), id: 'mia-chen' }], rename, cfg: cfgOf(null), names: [ME], now: NOW });
eq(C.wallet(ME, all).balance >= 1e100, true, 'no season (undone): the old balance is back');

// Bets held across the reset: the game ends with no payout (endAtReset), the
// stake goes back to the season that ended, and the new season starts clean.
let held = bankAfter({ name: ME, net: 500, recent: [] }, ME, -50, holdEntry('🃏', 'Blackjack', 50, 'm1'), {}, RESET - 1000);
held = S.bankAtReset(held, 2);
eq(held.net, 0, 'a held bet doesn’t follow into the new season');
eq(held.pastNet['2'], 500, 'it goes back to the season that ended (nothing lost)');
eq(held.recent.some((x) => x.hold), false, 'its held line is closed');
eq(held.recent[0].label, 'Blackjack: ended by the coin reset, 50 back last season', 'and says so');
eq(C.bankItems(ME, { [ME]: held }, season).reduce((t, x) => t + x.amount, 0), 0, 'the new season has nothing from it');
eq(S.bankAtUndo(held, 2).net, 500, 'undo puts it all back');

// Undo puts everything back exactly as it was before.
const back = S.bankAtUndo(S.bankAtReset({ name: ME, net: 1234, recent: [] }, 3), 3);
eq(back.net, 1234, 'undo: the net is back');
eq(back.pastNet, {}, 'undo: nothing left aside');
eq(S.bankAtUndo({ name: ME, net: 5 }, 3), null, 'undo of a doc the reset never touched: nothing');

// The season docs.
const first = S.nextSeason(null, { now: RESET, by: 'Asher Mosseri' });
eq([first.ending, first.doc.n, first.doc.start, first.doc.prev], [1, 2, 100, null], 'the first reset ends Season 1 and starts Season 2');
const second = S.nextSeason(first.doc, { now: RESET + 1000, by: 'Asher Mosseri' });
eq([second.ending, second.doc.n, second.doc.prev.n], [2, 3, 2], 'the next one ends Season 2');
eq(S.previousSeason(second.doc).n, 2, 'undo of Season 3 goes back to Season 2');
eq(S.previousSeason(first.doc).n, 0, 'undo of Season 2 goes back to no season');
eq(C.cleanSeason(S.previousSeason(first.doc)), null, 'no season after undoing the first reset');
eq(C.cleanSeason({ n: 2, from: 'x' }), null, 'a broken season doc counts as none');
eq(C.cleanSeason({ n: 2, from: RESET, start: -5 }).start, 100, 'a bad start is 100');

// The reset's options and confirm word.
eq(S.resetOptions({ confirm: 'RESET' }), { confirmed: true, cancelLoans: true, clearExtras: false }, 'defaults: cancel loans on, clear extras off');
eq(S.resetOptions({ confirm: 'reset' }).confirmed, false, 'the word has to be RESET');
eq(S.resetOptions({ confirm: 'RESET', cancelLoans: false, clearExtras: true }), { confirmed: true, cancelLoans: false, clearExtras: true }, 'options as ticked');

// The hall of fame.
const snap = S.seasonSnapshot(
  [
    { name: 'A', balance: 1e100, earned: 10, casino: 1e100, played: 4, best: 500 },
    { name: 'B', balance: -1e100, earned: 99, casino: -1e100, played: 40, best: 9 },
    { name: 'C', balance: 100.4e63, earned: 0, played: 0 },
  ],
  { n: 1, to: RESET, by: 'Asher Mosseri' },
);
eq(snap.people.map((r) => [r.name, r.rank]), [['A', 1], ['C', 2], ['B', 3]], 'ranked by final balance');
eq(snap.stats.richest.name, 'A', 'richest');
eq(snap.stats.topEarner.name, 'B', 'earned the most');
eq(snap.stats.mostPlayed.played, 40, 'most games');

// The week's casino board starts again at the reset, and comes back on undo.
{
  const wk = { name: ME, net: 5e90, recent: [], week: { mon: '2026-12-07', net: 5e90, played: 9 } };
  const r = S.bankAtReset(wk, 4);
  eq(r.week, null, 'reset: this week’s board starts empty');
  const later = { ...r, week: { mon: '2026-12-07', net: 40, played: 2 } };
  eq(S.bankAtUndo(later, 4).week, { mon: '2026-12-07', net: 5e90 + 40, played: 11 }, 'undo: the week comes back, added to games since');
  eq(S.bankAtUndo(r, 4).week, wk.week, 'undo with no games since: the week as it was');
  eq(S.bankAtUndo(later, 4).pastWeek, {}, 'undo: nothing left aside');
}

// Everything going on at the reset ends with no payout (endAtReset): a live
// game's old-season bet can't pay out in the new season.
{
  const live = { name: 'duel', status: 'playing', game: { a: ME, b: 'Priya Mehta', bet: 40, status: 'playing' } };
  eq(S.endAtReset(live, 4), { 'cmd.status': 'done', 'cmd.game.status': 'done', 'cmd.game.how': 'cancelled', 'cmd.game.winner': '', 'cmd.game.season': 4 }, 'reset: a live arcade game is cancelled, no winner');
  eq(S.endAtReset({ ...live, status: 'done' }, 4), null, 'reset: a game already over is left alone');
  eq(S.endAtReset({ name: 'mines', status: 'playing', bet: 50, game: {} }, 4), { 'cmd.status': 'done', 'cmd.payout': 50, 'cmd.net': 0, 'cmd.season': 4 }, 'reset: a live Mines game shows its bet back');
  const tn = { name: 'tourney', status: 'playing', game: { status: 'playing', pot: 300, fee: 50 } };
  eq(S.endAtReset(tn, 4), { 'cmd.status': 'cancelled', 'cmd.game.status': 'cancelled', 'cmd.game.how': 'season', 'cmd.game.pot': 0, 'cmd.game.season': 4, pinned: false }, 'reset: an open tournament is called off, pot gone');
  eq(S.endAtReset({ ...tn, game: { status: 'done', paid: true } }, 4), null, 'reset: a paid tournament is left alone');
  eq(S.endAtReset(null, 4), null, 'reset: no card, nothing');
  // The Friday lottery's pot was bought with old coins: it starts over (same draw time).
  const lot = { pot: 900, tickets: { [ME]: 9 }, drawAt: NOW + H, round: 7, last: { winner: 'Priya Mehta' }, open: { conv: 'c', id: 'm' } };
  eq(S.lotteryAtReset(lot, 4), { pot: 0, tickets: {}, drawAt: NOW + H, round: 7, last: { winner: 'Priya Mehta' }, open: null, resetSeason: 4 }, 'reset: the lottery pot and tickets start over');
  eq(S.lotteryAtReset(null, 4), null, 'reset: no lottery, nothing');
  // A held bet and the game it's for, together: the bet is back in the old
  // season, the game can't pay, so the new season has exactly the start.
  const held = { ...holdEntry('💣', 'Mines', 60, 'g1'), at: T0, amount: -60 };
  const after = S.bankAtReset({ name: ME, net: 180, recent: [held] }, 4);
  eq(after.net, 0, 'reset with a held bet: new season starts clean');
  eq(after.pastNet['4'], 240, 'reset with a held bet: the bet is back in the old season');
  eq(after.recent.some((x) => x.hold), false, 'reset with a held bet: nothing held any more');
  eq(after.recent[0].label, 'Mines: ended by the coin reset, 60 back last season', 'reset with a held bet: the line says so');
}

// The app's season line in the history and the demo's settings read the same season.
eq(C.coinSettings({ season: { n: 9, from: 1 } }).season, null, 'a season can’t come from the coin settings team management saves');
eq(C.coinSettings({}, season).season, season, 'only from the server’s season doc');

// Launch 4.0 when the first answer got lost: say which season is on, never that none started.
eq(S.alreadyOn(2).note, { title: '4.0 is already on for everyone.', body: 'This press changed nothing. Coin season 2 is on.' }, 'launch again: names the season');
eq(S.alreadyOn(undefined).note.body, 'This press changed nothing.', 'launch again with no season yet');
{
  const now = 100 * 86400000;
  eq([S.freshSeason(null, now), S.freshSeason({ n: 1, from: now }, now)], [false, false], 'no reset yet: the new-season box is ticked');
  eq(S.freshSeason({ n: 2, from: now - 60000 }, now), true, 'a season that just started: not offered again by default');
  eq(S.freshSeason({ n: 2, from: now - 8 * 86400000 }, now), false, 'an older season: offered again');
}

console.log(failures ? `${failures} FAILED, ${passes} passed` : `${passes} passed, 0 failed`);
process.exit(failures ? 1 : 0);
