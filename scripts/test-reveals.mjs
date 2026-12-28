// When a casino result may show (src/reveals.js): not before its animation
// has had its time, and always after it: with Reduce Motion, for someone who
// leaves in the middle, for a card that's never drawn, and for an animation
// that never says it ended (nothing waits for the browser to say so). Only
// what's on the screen waits: the server has already decided and paid.
// Run: node scripts/test-reveals.mjs
import { checks } from './assert.mjs';
import { COINS_WAIT, SEND_WAIT, SHOW_MS, createReveals, revealOf } from '../src/reveals.js';

const { eq, ok, done } = checks();
const T = 1_800_000_000_000;

// A clock and timers the test moves by hand.
function world({ moving = true } = {}) {
  const w = { t: 0, timers: [], moving };
  w.r = createReveals({
    now: () => w.t,
    serverNow: () => T + w.t,
    moving: () => w.moving,
    later: (fn, ms) => w.timers.push({ at: w.t + ms, fn }),
  });
  w.to = (t) => {
    for (;;) {
      const next = w.timers.filter((x) => x.at <= t).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      w.timers.splice(w.timers.indexOf(next), 1);
      w.t = Math.max(w.t, next.at);
      next.fn();
    }
    w.t = t;
  };
  return w;
}
const slots = (id = 's1', at = T) => ({ id, at, cmd: { name: 'slots', status: 'done', bet: 10, net: -10, game: { reels: ['a', 'b', 'c'] } } });
const hand = (you, dealer, status = 'playing', id = 'b1', at = T) => ({ id, at, cmd: { name: 'blackjack', status, bet: 10, ...(status === 'playing' ? {} : { net: 10 }), game: { you, dealer } } });

const answer = () => {
  let go;
  const p = new Promise((res) => (go = res));
  return { p, go };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---- the one-spin games ----
for (const [name, game] of [['slots', {}], ['dice', {}], ['coinflip', {}], ['roulette', {}]]) {
  const w = world();
  const m = { id: name, at: T, cmd: { name, status: 'done', net: 5, bet: 5, game } };
  eq(w.r.look(m), true, `${name}: held when it's just been played`);
  let told = 0;
  w.r.watch(name, () => told++);
  w.to(SHOW_MS[name] - 1);
  eq(w.r.look(m), true, `${name}: still held a moment before the animation ends`);
  w.to(SHOW_MS[name]);
  eq([w.r.look(m), told > 0], [false, true], `${name}: shown when its time is up, on a timer`);
}
// The times cover the animations in shell.css (the last reel, the fourth die, the coin, the ball).
eq([SHOW_MS.slots >= 1000, SHOW_MS.dice >= 620 + 3 * 70, SHOW_MS.coinflip >= 1000, SHOW_MS.roulette >= 1100], [true, true, true, true], 'each hold is at least as long as its animation');
ok(Math.max(...Object.values(SHOW_MS)) <= 1300, 'and nobody waits much longer than that');

{
  const w = world({ moving: false });
  eq(w.r.look(slots()), false, 'Reduce Motion (or animations off): the result shows at once');
}
{
  const w = world();
  eq(w.r.look(slots('old', T - 60000)), false, 'an old card: shown at once');
}
{
  // Two parts of the screen ask about the same card (the card, the end panel): one answer.
  const w = world();
  w.r.look(slots());
  w.to(500);
  eq(w.r.look(slots()), true, 'asked again halfway: the same hold, not a new one');
  w.to(SHOW_MS.slots);
  eq(w.r.look(slots()), false, 'and it ends when the first one does');
}
{
  // Leaving in the middle.
  const w = world();
  w.r.look(slots());
  const off = w.r.watch('s1', () => {});
  w.to(300);
  off();
  w.to(301);
  eq(w.r.look(slots()), false, 'left halfway and came back: the result is there');
}
{
  // React's dev mode takes a card away and puts it right back: that isn't leaving.
  const w = world();
  w.r.look(slots());
  w.r.watch('s1', () => {})();
  w.r.watch('s1', () => {});
  w.to(50);
  eq(w.r.look(slots()), true, 'taken off and put back at once: still held');
}

// ---- blackjack ----
{
  const w = world();
  const deal = hand(['A♠', '5♥'], ['9♣']);
  eq(w.r.look(deal), true, 'the deal: totals wait for the cards');
  w.r.watch('b1', () => {});
  w.to(SHOW_MS.deal);
  eq(w.r.look(deal), false, 'then they show');
  const hit = hand(['A♠', '5♥', '4♦'], ['9♣']);
  eq(w.r.look(hit), true, 'a hit: the new total waits for the card');
  w.to(w.t + SHOW_MS.card);
  eq(w.r.look(hit), false, 'then it shows');
  const end = hand(['A♠', '5♥', '4♦'], ['9♣', 'K♠'], 'won');
  eq(w.r.look(end), true, 'the end: the result waits for the dealer’s cards');
  w.to(w.t + SHOW_MS.card);
  eq(w.r.look(end), false, 'then it shows');
}
eq(world().r.look(hand(['A♠', '5♥', '4♦'], ['9♣'])), false, 'a hand opened halfway through: no wait');
{
  const w = world();
  w.r.look(hand(['A♠', '5♥'], ['9♣']));
  w.r.watch('b1', () => {})();
  w.to(5000);
  eq(w.r.look(hand(['A♠', '5♥'], ['9♣', 'K♠'], 'won')), false, 'a hand that ended while nobody watched: shown at once');
}
{
  // The screen around the card can be a step behind it (the move's answer
  // came before the chat's copy): an older look never starts the wait over.
  const w = world();
  const old = hand(['A♠', '5♥'], ['9♣']);
  const end = hand(['A♠', '5♥'], ['9♣', 'K♠'], 'won');
  w.r.look(old);
  w.r.watch('b1', () => {});
  w.to(3000);
  w.r.look(end);
  w.r.look(old);
  w.to(3000 + SHOW_MS.card - 1);
  eq(w.r.look(end), true, 'an older copy looked at in between: the same wait');
  w.r.look(old);
  w.to(3000 + SHOW_MS.card);
  eq([w.r.look(old), w.r.look(end)], [false, false], 'and it ends on time');
}
{
  // The clock starts when the card is really on the screen (a slow phone).
  const w = world();
  w.r.look(slots());
  w.to(400);
  w.r.began('s1');
  w.to(SHOW_MS.slots + 100);
  eq(w.r.look(slots()), true, 'drawn 400 ms late: held that much longer');
  w.r.began('s1');
  w.to(400 + SHOW_MS.slots);
  eq(w.r.look(slots()), false, 'but only once');
}
{
  // Coming back to a card: its animation doesn't play again over a result that's showing.
  const w = world();
  eq(w.r.left('s1'), false, 'a new card plays');
  w.r.look(slots());
  w.r.watch('s1', () => {})();
  w.to(10);
  eq(w.r.left('s1'), true, 'one you left doesn’t play again');
}
// ---- the lists around a card (Recent) ----
{
  const w = world();
  eq(w.r.waits(slots()), false, 'Recent: someone else’s new spin isn’t held (nothing is playing here)');
  const a = answer();
  w.r.holdCoins('slots', a.p);
  eq(w.r.waits(slots()), true, 'Recent: your bet is out, its card isn’t drawn yet: held');
  a.go({ ok: true, id: 's1' });
  await tick();
  eq([w.r.waits(slots()), w.r.waits(slots('other'))], [true, false], 'answered: only that card');
  w.r.look(slots());
  w.to(SHOW_MS.slots);
  eq(w.r.waits(slots()), false, 'shown when the card shows it');
}
// ---- a coin flip or dice dare ----
{
  const dare = (status, how) => ({ id: 'c1', at: T, cmd: { name: 'challenge', status, game: { kind: 'dice', how } } });
  const w = world();
  eq(w.r.look(dare('open')), false, 'a dare that’s waiting: nothing to hide');
  w.r.watch('c1', () => {});
  eq(w.r.look(dare('done', 'rolled')), true, 'rolled while you watch: the winner waits for the dice');
  eq(world().r.look(dare('done', 'rolled')), false, 'opened after: shown');
  const d = world();
  d.r.look(dare('open'));
  d.r.watch('c1', () => {});
  eq(d.r.look(dare('done', 'declined')), false, 'declined: nothing to wait for');
  // Your own coins wait too, even when the other person's tap rolled it.
  const y = world();
  y.r.look(dare('open'));
  y.r.watch('c1', () => {});
  y.r.look(dare('done', 'rolled'));
  y.r.began('c1', true);
  eq(y.r.coinsHeld(), true, 'your dare was accepted by someone else: your coins wait for the dice');
  y.to(SHOW_MS.dice);
  eq(y.r.coinsHeld(), false, 'and show with the winner');
}
eq([revealOf({ name: 'crash', status: 'crashed', net: -5, game: {} }), revealOf({ name: 'chess', status: 'done', game: {} }), revealOf(null)], [null, null, null], 'other games have no hold');

// ---- the coins on screen ----
{
  const w = world();
  const a = answer();
  w.r.holdCoins('slots', a.p);
  eq(w.r.coinsHeld(), true, 'the bet is sent: the coins on screen stop changing');
  w.to(400);
  a.go({ ok: true, id: 's1' });
  await tick();
  eq(w.r.coinsHeld(), true, 'answered, the card isn’t up yet: still');
  w.r.look(slots('s1', T + 400));
  w.r.watch('s1', () => {});
  w.to(400 + SHOW_MS.slots - 1);
  eq(w.r.coinsHeld(), true, 'and while it spins');
  w.to(400 + SHOW_MS.slots);
  eq(w.r.coinsHeld(), false, 'the result shows: the coins do too');
}
{
  const w = world();
  const a = answer();
  w.r.holdCoins('slots', a.p);
  a.go({ note: { title: 'You only have 5 coins.' } });
  await tick();
  eq(w.r.coinsHeld(), false, 'a refused bet lets go at once');
}
{
  const w = world();
  const a = answer();
  w.r.holdCoins('slots', a.p);
  a.go({ ok: true, id: 'never-drawn' });
  await tick();
  w.to(COINS_WAIT);
  eq(w.r.coinsHeld(), false, 'a card that never shows: let go anyway');
}
{
  const w = world();
  w.r.holdCoins('slots', answer().p);
  w.to(SEND_WAIT);
  eq(w.r.coinsHeld(), false, 'no answer at all: let go anyway');
}
{
  const w = world();
  w.r.holdCoins('chess', answer().p);
  w.r.holdCoins('challenge', answer().p);
  w.r.holdCoins('', answer().p, 'some-chess-game');
  eq(w.r.coinsHeld(), false, 'a game without a spin holds nothing');
  const still = world({ moving: false });
  still.r.holdCoins('slots', answer().p);
  eq(still.r.coinsHeld(), false, 'Reduce Motion: the coins never wait');
}
{
  // A blackjack move: the card is up already, with its old cards.
  const w = world();
  w.r.look(hand(['A♠', '5♥'], ['9♣']));
  const off = w.r.watch('b1', () => {});
  w.to(3000);
  const a = answer();
  w.r.holdCoins('', a.p, 'b1');
  a.go({ ok: true, card: { status: 'won', net: 10, game: {} } });
  await tick();
  eq(w.r.coinsHeld(), true, 'Stand: held until the card shows the end');
  w.r.look(hand(['A♠', '5♥'], ['9♣', 'K♠'], 'won'));
  w.to(3000 + SHOW_MS.card - 1);
  eq(w.r.coinsHeld(), true, 'and while the dealer’s cards land');
  w.to(3000 + SHOW_MS.card);
  eq(w.r.coinsHeld(), false, 'then they show');
  w.r.holdCoins('', answer().p, 'b1');
  off();
  w.to(w.t + 1);
  eq(w.r.coinsHeld(), false, 'left the game: the coins are right again');
}
done();
