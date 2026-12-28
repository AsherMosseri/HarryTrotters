// The duel's draw time is secret (functions/shared/arcade.js): the card only
// says the window (drawFrom..drawBy). A phone that shoots on a guess before
// DRAW is shown loses; the first look after the secret time shows DRAW, and
// shots count from then. Cards from before this (drawAt from the start) still
// play as they did. Against Trotbot (never a bet) the card says the time from
// the start and the phone times your shot itself, so a slow connection can't
// hide DRAW or shoot for you.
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

// Against Trotbot: the card has the draw time from the start (nothing is ever
// bet on it), the phone shows DRAW on its own clock and says how fast you were.
{
  const st = A.start('duel', { me: ME, words: ['@Trotbot'], roster: [ME], balance: 100, now: T, rng });
  const g = { pub: st.pub, secret: st.secret };
  const at = g.pub.drawAt;
  const bot = g.secret.botMs;
  eq([g.pub.status, g.pub.timed, g.pub.bet], ['playing', true, 0], 'Trotbot: on, timed on the phone, and no bet');
  eq(at >= T + A.DRAW_FROM && at <= T + A.DRAW_BY, true, 'the draw is in the same window');
  eq(bot >= 350 && bot <= 750, true, 'Trotbot takes 350 to 750 ms, as before');
  eq(JSON.stringify(g.pub).includes(String(bot)), false, 'its time isn’t on the card');
  // The bug: asks (peeks) from a slow phone ended the game before DRAW was ever seen.
  for (const ms of [0, 100, 800, 2500, 6000]) eq(mv(g, ME, 'peek', at + ms).write, false, `a look ${ms} ms after DRAW never shoots for Trotbot`);
  const fast = mv(g, ME, 'shoot:200', at + 3000);
  eq([fast.pub.how, fast.pub.winner, fast.pub.ms], ['shot', ME, 200], 'a fast shot wins, however late it arrives');
  const slow = mv(g, ME, 'shoot:900', at + 1000);
  eq([slow.pub.how, slow.pub.winner, slow.pub.ms], ['shot', A.BOT, bot], 'a slow shot loses to Trotbot’s time');
  const none = mv(g, ME, 'slow', at + 1000);
  eq([none.pub.how, none.pub.winner, none.pub.ms], ['shot', A.BOT, bot], 'no shot: Trotbot wins');
  const early = mv(g, ME, 'shoot:early', at - 1500);
  eq([early.pub.how, early.pub.winner], ['early', A.BOT], 'a tap before DRAW loses');
  eq(mv(g, ME, 'shoot:200', T + 100).pub.how, 'early', 'a “fast shot” long before DRAW is early');
  eq(mv(g, ME, 'slow', T + 100).write, false, 'Trotbot can’t shoot before DRAW either');
  eq(!!mv(g, 'Sam Lee', 'shoot:200', at + 200).error, true, 'only the player can shoot');
  eq(!!mv(g, ME, 'shoot:abc', at + 200).error, true, 'a shot without a time is refused');
  eq([fast, slow, none, early].every((r) => !r.money.length && !(r.awards || []).length), true, 'nobody is paid or charged');
  // An app from before this sends plain shots: timed when they arrive, as before.
  eq(mv(g, ME, 'shoot', at + 200).pub.winner, ME, 'an older app’s fast shot still wins');
  eq(mv(g, ME, 'shoot', at + 800).pub.winner, A.BOT, 'and its slow shot still loses');
  eq(mv(g, ME, 'shoot', at - 1).pub.how, 'early', 'and its early shot is early');
  // Left for good: Trotbot shoots, so the game never stays open.
  const left = mv(g, '', 'peek', at + A.TIMES.duelGone);
  eq([left.pub.status, left.pub.winner], ['done', A.BOT], 'nobody there: Trotbot wins in the end');
}

// With a person the time stays secret, and nobody can send their own time.
{
  const g = duel();
  eq(g.pub.timed, undefined, 'a duel with a person isn’t timed on the phone');
  const seen = mv(g, YOU, 'peek', g.secret.drawAt + 30);
  const g2 = { pub: seen.pub, secret: seen.secret };
  eq(!!mv(g2, ME, 'shoot:1', g.secret.drawAt + 500).error, true, 'with a person a made-up time is refused');
  eq(!!mv(g2, ME, 'slow', g.secret.drawAt + 500).error, true, 'and so is “slow”');
}

// A Trotbot game started before this update (secret draw, Trotbot's time set by the first look).
{
  const pub = { a: ME, b: A.BOT, bet: 0, status: 'playing', drawFrom: T + 2500, drawBy: T + 6000, lastAt: T };
  const g = { pub, secret: { drawAt: T + 3000 } };
  const seen = mv(g, ME, 'peek', T + 3100);
  const ms = seen.secret.botAt - seen.pub.drawAt;
  eq([seen.pub.drawAt, ms >= 350 && ms <= 750], [T + 3100, true], 'a game from before the update still plays the old way');
  eq(mv({ pub: seen.pub, secret: seen.secret }, ME, 'peek', seen.secret.botAt).pub.winner, A.BOT, 'and Trotbot still shoots in it');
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
