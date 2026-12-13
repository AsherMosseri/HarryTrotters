// The coin audit's smaller fixes, through the shared functions the server and
// demo mode both use:
// - a bet held under an old name closes when the game settles under the new one (casino.holdMoved)
// - /daily and the /work, /beg, /rob cooldowns count old names' bank docs (casino.withOldCooldowns)
// - a pet in a battle going on can't be released or given away (battles.petBusy)
// - ad prizes only while those ads are on, under a clamped daily limit, and up to the ceiling (coins.js)
// - cancelled candy and cleared perks don't count against limits or stock (market.buyCheck)
// - a renamed person can't sign up for a tournament twice (tournament.join)
// - doubling down is held to the same bet limit as any bet (coins.betTooBig)
// Run: node scripts/test-coin-fixes.mjs
import * as casino from '../functions/shared/casino.js';
import { petBusy } from '../functions/shared/battles.js';
import { RULES_V4, adPrizeOff, betTooBig, coinRules, gameCapOf, prizeEntry } from '../functions/shared/coins.js';
import { buyCheck } from '../functions/shared/market.js';
import * as tourney from '../functions/shared/tournament.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ME = 'Mia Chen';
const OLD = 'Mia Chenn';
const rename = (n) => (n === OLD ? ME : n);
const NOW = Date.UTC(2026, 11, 10, 17);

// A held bet in the old name's bank doc.
{
  const held = { ...casino.holdEntry('🏁', 'Chess', 50, 'g1'), at: NOW - 1000, amount: -50 };
  const other = { at: NOW - 2000, amount: 5, icon: '📅', label: 'Daily' };
  const old = { name: OLD, net: -50, recent: [held, other] };
  const after = casino.holdMoved(old, 'g1');
  eq(after.net, -50, 'held under an old name: no coins move there');
  eq(after.recent[0], { at: NOW - 1000, amount: -50, icon: '🏁', label: 'Chess: bet 50, settled under the new name' }, 'held under an old name: the line closes');
  eq(after.recent[1], other, 'held under an old name: other lines stay');
  eq(casino.holdMoved(old, 'other').recent, old.recent, 'held under an old name: another game’s line stays held');
  // The new name's doc gets the result as a plain line (nothing held there).
  const now = casino.bankAfter({ name: ME, net: 0, recent: [] }, ME, 100, { game: 'chess', icon: '🏁', label: 'Chess: beat Priya (won 50)', shown: 50, settles: 'g1' }, {}, NOW);
  eq([now.net, now.recent[0].amount], [100, 50], 'the result pays under the name now');
}

// Cooldowns and /daily across a rename.
{
  const day = '2026-12-10';
  const old = { name: OLD, daily: { day, streak: 4 }, cooldowns: { work: NOW - 60000, rob: NOW - 1000 } };
  const cur = { name: ME, cooldowns: { beg: NOW - 5000 } };
  const merged = casino.withOldCooldowns(cur, [old]);
  eq(merged.daily, { day, streak: 4 }, 'daily: the old name’s day counts');
  eq(!!casino.daily(merged, day, '2026-12-09').error, true, '/daily twice on the rename day is refused');
  eq(casino.daily(merged, '2026-12-11', day).bank.daily.streak, 5, 'the streak goes on under the new name');
  eq(merged.cooldowns, { beg: NOW - 5000, work: NOW - 60000, rob: NOW - 1000 }, 'cooldowns: each one’s latest');
  eq(!!casino.work(merged, NOW, () => 0.5, {}).error, true, '/work right after a rename is still cooling down');
  eq(!!casino.rob(merged, 100, 100, NOW).error, true, '/rob right after a rename is still cooling down');
  eq(casino.withOldCooldowns(cur, []), cur, 'no old docs: the same doc');
  const newer = casino.withOldCooldowns({ name: ME, daily: { day: '2026-12-11', streak: 1 } }, [old]);
  eq(newer.daily.day, '2026-12-11', 'daily: the latest day wins');
}

// Pets in battle.
{
  const card = (status, a, born, b = 'Priya Mehta', bornB = 9) => ({ name: 'battle', status, game: { a, b, pa: { born }, pb: { born: bornB } } });
  eq(petBusy([card('playing', ME, 123)], { me: ME, born: 123 }), true, 'a pet in a battle going on is busy');
  eq(petBusy([card('open', ME, 123)], { me: ME, born: 123 }), true, 'a pet in a challenge not accepted yet is busy');
  eq(petBusy([card('done', ME, 123)], { me: ME, born: 123 }), false, 'a battle that ended frees it');
  eq(petBusy([card('playing', ME, 456)], { me: ME, born: 123 }), false, 'another pet of theirs is free');
  eq(petBusy([card('playing', 'Priya Mehta', 7, ME, 123)], { me: ME, born: 123 }), true, 'on the accepting side too');
  eq(petBusy([card('playing', OLD, 123)], { me: ME, born: 123, rename }), true, 'a battle started under an old name counts');
  eq(petBusy([{ name: 'duel', status: 'playing', game: { a: ME } }], { me: ME, born: 123 }), false, 'other games don’t count');
  eq(petBusy([card('playing', ME, 123)], { me: 'Priya Mehta', born: 123 }), false, 'someone else’s pet with the same birth time is theirs');
}

// Ad prizes.
{
  const ads = { everyone: true, except: [], games: { on: true, cap: 10 }, wheel: { on: true } };
  eq(adPrizeOff(ads, 'game', ME), null, 'ads on for everyone: prizes allowed');
  eq(adPrizeOff({ ...ads, paused: true }, 'game', ME) !== null, true, 'ads paused: no prizes');
  eq(adPrizeOff({ ...ads, games: { on: false } }, 'game', ME) !== null, true, 'mini-game ads off: no game prizes');
  eq(adPrizeOff({ ...ads, games: { on: false } }, 'wheel', ME), null, 'mini-game ads off: the wheel still works');
  eq(adPrizeOff({ ...ads, wheel: { on: false } }, 'wheel', ME) !== null, true, 'wheel off: no spins');
  eq(adPrizeOff({ ...ads, except: [ME] }, 'game', ME) !== null, true, 'left out of ads: no prizes');
  eq(adPrizeOff({ people: [OLD] }, 'game', ME, { rename }), null, 'on the list under an old name: allowed');
  eq(adPrizeOff({ people: [] }, 'game', ME) !== null, true, 'not on the list: no prizes');
  eq(adPrizeOff({ people: [] }, 'game', ME, { admin: true }), null, 'team management (previewing ads): allowed');
  eq(adPrizeOff(null, 'game', ME) !== null, true, 'no ad settings: no prizes');
  eq([gameCapOf(undefined), gameCapOf(5), gameCapOf(1e9), gameCapOf(-3), gameCapOf('x')], [10, 5, 20, 0, 0], 'the daily game prize limit is 0 to 20');
  const big = prizeEntry(ME, { what: 'game', amount: 20 }, { ledger: [], gameCap: 1e9, now: NOW });
  eq(big.amount, 20, 'a huge limit in the settings pays 20 at most');
  const second = prizeEntry(ME, { what: 'game', amount: 20 }, { ledger: [{ ...big, id: 'p1' }], gameCap: 1e9, now: NOW + 1 });
  eq(!!second.error, true, '…and nothing more that day');
  const rules = coinRules(true);
  const near = prizeEntry(ME, { what: 'game', amount: 3 }, { ledger: [], gameCap: 10, now: NOW, balance: rules.max - 1, rules });
  eq(near.amount, 1, 'a game prize pays up to the ceiling');
  const full = prizeEntry(ME, { what: 'game', amount: 3 }, { ledger: [], gameCap: 10, now: NOW, balance: rules.max, rules });
  eq(full.error, 'You’re at the most anyone can hold.', 'at the ceiling: no game prize');
  const spin = prizeEntry(ME, { what: 'wheel' }, { ledger: [], now: NOW, rng: () => 0.01, balance: rules.max, rules });
  eq([spin.amount, spin.label], [0, 'Prize wheel: nothing'], 'at the ceiling: the wheel pays nothing');
  const old = prizeEntry(ME, { what: 'game', amount: 3 }, { ledger: [], gameCap: 10, now: NOW });
  eq(old.amount, 3, 'no balance given: as before');
}

// Purchases that don't count.
{
  const perk = { name: 'Snack', price: 10, limit: 1, per: 'ever', candy: false };
  const ctx = (purchases) => ({ me: ME, balance: 100, now: NOW, perk, purchases, owner: 'Asher' });
  eq(buyCheck('perk:snack', ctx([{ person: ME, status: 'approved', at: NOW - 1 }])).error, 'That’s your limit.', 'a bought perk counts against the limit');
  eq(buyCheck('perk:snack', ctx([{ person: ME, status: 'cancelled', at: NOW - 1 }])).error, undefined, 'a cancelled (refunded) one doesn’t');
  eq(buyCheck('perk:snack', ctx([{ person: ME, status: 'cleared', at: NOW - 1 }])).error, undefined, 'one cleared by a coin reset doesn’t');
  eq(buyCheck('perk:snack', ctx([{ person: ME, status: 'declined', at: NOW - 1 }])).error, undefined, 'a declined one doesn’t (as before)');
  const stocked = { ...perk, limit: null, stock: 1 };
  eq(buyCheck('perk:snack', { ...ctx([{ person: 'Priya Mehta', status: 'cleared', at: 1 }]), perk: stocked }).error, undefined, 'a cleared one is back in stock');
}

// A tournament sign-up under an old name.
{
  const t = { status: 'signup', signupEnds: NOW + 60000, entrants: [OLD], pot: 20, fee: 20, n: 0 };
  eq(tourney.join(t, ME, { balance: 100, now: NOW, rename }).error, 'You’re already signed up.', 'signed up under an old name: not again');
  eq(!!tourney.join(t, 'Priya Mehta', { balance: 100, now: NOW, rename }).t, true, 'someone else can');
  eq(tourney.join(t, ME, { balance: 100, now: NOW }).error, undefined, 'without names now (an old caller): as before');
}

// Doubling down: twice the bet against what they had before the game.
{
  const cfg = { bets: { pct: 50, min: 10, max: 1000 } };
  eq(betTooBig(2 * 300, 900 + 300, cfg, RULES_V4), null, 'double 300 with 1,200 before the game: allowed (half is 600)');
  eq(!!betTooBig(2 * 400, 400 + 400, cfg, RULES_V4), true, 'double 400 with 800 before the game: over half, refused');
  eq(!!betTooBig(2 * 600, 1e6, cfg, RULES_V4), true, 'never more than the most a bet can be');
  eq(betTooBig(2 * 600, 1e6, cfg, coinRules(false)), null, 'rules from before 4.0: no limit');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
