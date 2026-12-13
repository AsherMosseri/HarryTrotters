// Bet limits (the coin reset): a bet is at most pct% of your balance, at
// least `min`, never more than `max` (50%, 10, 1,000 by default; team
// management can change them). The server (functions/index.js play) and demo
// mode check every bet the same way: the casino's bet, lottery tickets, and
// whatever an arcade game takes to start, accept or join (stakeOf), chess and
// pet battles included. Free games take nothing, so they're never limited.
// Run: node scripts/test-bet-limits.mjs
import * as C from '../functions/shared/coins.js';
import * as arcade from '../functions/shared/arcade.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const cfg = C.coinSettings({});
const NOW = Date.UTC(2026, 11, 10, 17);

// The limit itself.
eq(cfg.bets, { pct: 50, min: 10, max: 1000 }, 'defaults: 50%, at least 10, at most 1,000');
eq(C.maxBet(100, cfg), 50, '100 coins: 50');
eq(C.maxBet(15, cfg), 10, 'a small balance: at least 10');
eq(C.maxBet(0, cfg), 10, 'nothing: still 10 (the balance check refuses it anyway)');
eq(C.maxBet(-500, cfg), 10, 'below zero: 10');
eq(C.maxBet(5000, cfg), 1000, '5,000: never more than 1,000');
eq(C.maxBet(1e100, cfg), 1000, 'an old googol: 1,000');
eq(C.maxBet(101, cfg), 50, 'rounded down');
eq(C.betTooBig(50, 100, cfg), null, '50 of 100 is fine');
eq(C.betTooBig(51, 100, cfg)?.[0], 'The most you can bet is 50.', '51 of 100 is refused');
eq(C.betTooBig(51, 100, cfg)?.[1], 'Bets are up to 50% of your coins (at least 10, never more than 1,000).', 'the note says why');
eq(C.betTooBig(1001, 1e6, cfg)?.[0], 'The most you can bet is 1,000.', 'over 1,000 is refused');
eq(C.betTooBig(0, 0, cfg), null, 'no bet (a free game): fine');

// Team management's settings, cleaned.
const own = C.coinSettings({ bets: { pct: 25, min: 5, max: 200 } });
eq(C.maxBet(1000, own), 200, 'their max');
eq(C.maxBet(400, own), 100, 'their percent');
eq(C.maxBet(4, own), 5, 'their min');
eq(C.coinSettings({ bets: { pct: 500, min: -3, max: 'x' } }).bets, { pct: 100, min: 1, max: 1000 }, 'nonsense is clamped');
eq(C.coinSettings({ bets: { min: 50, max: 20 } }).bets.max, 50, 'max is never below min');

// What a game takes to start (stakeOf on arcade.start's money).
const roster = ['Mia Chen', 'Leonard Brandt'];
const startStake = (game, words, balance, more = {}) => {
  const r = arcade.start(game, { me: 'Mia Chen', words, roster, balance, now: NOW, ...more });
  return r.error ? r.error : C.stakeOf(r.money, 'Mia Chen');
};
eq(startStake('rps', ['@Leonard', '200'], 300), 200, 'rps with a bet: the bet is the stake');
eq(C.betTooBig(startStake('rps', ['@Leonard', '200'], 300), 300, cfg)?.[0], 'The most you can bet is 150.', 'rps: 200 of 300 is over the limit');
eq(startStake('rps', ['@Leonard'], 300), 0, 'rps with no bet: nothing taken (free)');
eq(startStake('chess', ['@Leonard', '900'], 5000), 900, 'chess with a bet: the bet is the stake');
eq(C.betTooBig(startStake('chess', ['@Leonard', '1200'], 5000), 5000, cfg)?.[0], 'The most you can bet is 1,000.', 'chess: 1,200 is over the limit');
eq(startStake('heist', ['80'], 100), 80, 'heist: the bet');
eq(C.betTooBig(80, 100, cfg) !== null, true, 'heist: 80 of 100 is over');
eq(startStake('trivia', [], 100, { content: { trivia: [['Q?', 'A', 'B', 'C', 'D']] } }), 0, 'trivia is free');
const peer = { name: 'Leonard Brandt', active: true, balance: 5000 };
eq(startStake('challenge', ['@Leonard', 'coinflip', '400'], 700, { peer }), 400, 'challenge: the bet');
eq(C.betTooBig(400, 700, cfg)?.[0], 'The most you can bet is 350.', 'challenge: 400 of 700 is over');

// Accepting puts the same bet in, checked against the accepter's balance.
const open = arcade.start('rps', { me: 'Leonard Brandt', words: ['@Mia', '100'], roster, balance: 5000, now: NOW });
const acc = arcade.move('rps', { pub: { ...open.pub }, secret: open.secret, me: 'Mia Chen', move: 'accept', balance: 150, now: NOW + 1000 });
eq(C.stakeOf(acc.money || [], 'Mia Chen'), 100, 'accepting a 100 bet: 100 from the accepter');
eq(C.betTooBig(100, 150, cfg)?.[0], 'The most you can bet is 75.', 'with 150 coins that’s over their limit');
eq(C.betTooBig(100, 300, cfg), null, 'with 300 it’s fine');
eq(C.stakeOf([{ name: 'Mia Chen', delta: 200 }, { name: 'Mia Chen', delta: -50 }, { name: 'X', delta: -999 }], 'Mia Chen'), 50, 'stakeOf: only what’s taken from that person');

console.log(failures ? `${failures} FAILED, ${passes} passed` : `${passes} passed, 0 failed`);
process.exit(failures ? 1 : 0);
