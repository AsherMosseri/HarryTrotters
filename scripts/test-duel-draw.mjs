// The duel's draw time is secret (functions/shared/arcade.js): the card only
// says the window (drawFrom..drawBy). A phone that shoots on a guess before
// DRAW is shown loses; the first look after the secret time shows DRAW, and
// shots count from then. Cards from before this (drawAt from the start) still
// play as they did.
// Run: node scripts/test-duel-draw.mjs
import * as A from '../functions/shared/arcade.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const ME = 'Mia Chen';
const YOU = 'Priya Mehta';
const T = 1_800_000_000_000;
let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// A started duel between two people (accepted at T).
function duel(bet = 20) {
  const st = A.start('duel', { me: ME, words: ['@' + YOU, String(bet)], roster: [ME, YOU], balance: 100, now: T - 1000, rng });
  const r = A.move('duel', { pub: st.pub, secret: st.secret, me: YOU, move: 'accept', balance: 100, now: T, rng });
  return { pub: r.pub, secret: r.secret };
}
const mv = (g, me, m, now) => A.move('duel', { pub: g.pub, secret: g.secret, me, move: m, balance: 100, now, rng });

{
  const g = duel();
  eq(g.pub.status, 'playing', 'accepted: the duel is on');
  eq(g.pub.drawAt, undefined, 'the card has no draw time');
  eq([g.pub.drawFrom, g.pub.drawBy], [T + A.DRAW_FROM, T + A.DRAW_BY], 'the card says only the window');
  const at = g.secret.drawAt;
  eq(at >= T + A.DRAW_FROM && at <= T + A.DRAW_BY, true, 'the secret time is in the window');
  // A look before the secret time shows nothing.
  eq(mv(g, ME, 'peek', at - 1).write, false, 'a look before the draw changes nothing');
  // A shot before it is shown is early, even after drawFrom.
  const early = mv(g, ME, 'shoot', Math.max(T + A.DRAW_FROM, at - 1));
  eq([early.pub.status, early.pub.how, early.pub.winner], ['done', 'early', YOU], 'shooting on a guess before DRAW loses');
  // A shot right at the secret time, before anyone saw DRAW, is early too.
  const onDot = mv(g, ME, 'shoot', at);
  eq([onDot.pub.how, onDot.pub.winner], ['early', YOU], 'shooting on the dot (DRAW not shown yet) loses');
  // The first look after it shows DRAW.
  const seen = mv(g, YOU, 'peek', at + 30);
  eq([seen.write, seen.pub.status, seen.pub.drawAt], [true, 'playing', at + 30], 'the first look after shows DRAW');
  const g2 = { pub: seen.pub, secret: seen.secret };
  const shot = mv(g2, ME, 'shoot', at + 30 + 250);
  eq([shot.pub.how, shot.pub.winner, shot.pub.ms], ['shot', ME, 250], 'a shot after DRAW wins, timed from when it showed');
  eq(shot.money.reduce((a, x) => a + x.delta, 0), 40, 'the winner gets the pot');
  // Nobody shoots: bets back, as before.
  const idle = mv(g2, '', 'peek', at + 30 + A.TIMES.duelIdle);
  eq([idle.pub.how, idle.pub.winner], ['nobody', ''], 'nobody shot: bets back');
  // Someone not playing can't shoot.
  eq(!!mv(g2, 'Sam Lee', 'shoot', at + 400).error, true, 'only the two can shoot');
  // The house's sweep (no player) shows it too, then ends it later.
  const house = mv(g, '', 'peek', at + 60000);
  eq(house.pub.drawAt, at + 60000, 'the house sweep shows DRAW when nobody looked');
}

// Against Trotbot: its reflexes count from when DRAW showed.
{
  const st = A.start('duel', { me: ME, words: ['@Trotbot'], roster: [ME], balance: 100, now: T, rng });
  const g = { pub: st.pub, secret: st.secret };
  eq([g.pub.status, g.pub.drawAt, g.secret.botAt], ['playing', undefined, undefined], 'Trotbot: no draw or reflex time yet');
  const at = g.secret.drawAt;
  const seen = mv(g, ME, 'peek', at + 100);
  const bot = seen.secret.botAt - seen.pub.drawAt;
  eq(bot >= 350 && bot <= 750, true, 'Trotbot shoots 350 to 750 ms after DRAW shows');
  const g2 = { pub: seen.pub, secret: seen.secret };
  const late = mv(g2, ME, 'peek', seen.secret.botAt);
  eq([late.pub.how, late.pub.winner], ['shot', A.BOT], 'too slow: Trotbot wins');
  const fast = mv(g2, ME, 'shoot', seen.pub.drawAt + 200);
  eq([fast.pub.how, fast.pub.winner], ['shot', ME], 'faster than Trotbot: you win');
}

// A card from before (drawAt on it from the start, Trotbot's time in the secret).
{
  const pub = { a: ME, b: A.BOT, bet: 0, status: 'playing', drawAt: T + 3000, lastAt: T };
  const secret = { botAt: T + 3500 };
  const g = { pub, secret };
  eq(mv(g, ME, 'shoot', T + 2999).pub.how, 'early', 'old card: early is still early');
  eq(mv(g, ME, 'shoot', T + 3200).pub.winner, ME, 'old card: a shot after the draw wins');
  eq(mv(g, ME, 'peek', T + 3600).pub.winner, A.BOT, 'old card: Trotbot still shoots');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
