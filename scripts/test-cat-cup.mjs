// The Cat Cup (4.0, functions/shared/tournament.js): a pet battle tournament
// for cats only. Making one (free, never a fee), signing up (cats only, the
// cat is kept on the tournament), leaving, the match cards (normal pet
// battles with no bet), a cat that left its owner (a walkover), and the
// prize: XP for the winner's and the runner-up's cats, never coins, given
// once (only on the step that marks it paid).
import * as T from '../functions/shared/tournament.js';
import * as B from '../functions/shared/battles.js';
import { rng as seeded } from '../src/petgames/hop.js';
import { kit } from './board-kit.mjs';

const { ok, eq, done } = kit('cat cup');
const now = 1_800_000_000_000;
const H = 3600000;
const make = (over = {}) => T.create({ game: 'battle', signupEnds: now + 2 * H, ...over }, { by: 'Ava Lin', now, id: 'cup1' });
const cat = (name, born) => ({ species: 'cat', name, adoptedAt: born, gear: {} });
const dog = { species: 'dog', name: 'Rex', adoptedAt: 5 };

// ---- making one ----
const t0 = make();
ok(!t0.error, 'a Cat Cup is made');
eq([t0.name, t0.game, t0.cats, t0.fee, t0.pot, t0.status], ['Cat Cup', 'battle', true, 0, 0, 'signup'], 'named Cat Cup by default, free, cats only');
ok(T.isCup(t0), 'isCup knows it');
ok(!T.isCup(T.create({ game: 'chess', name: 'C', signupEnds: now + 2 * H }, { by: 'x', now, id: 'c' })), 'a chess tournament is not a cup');
eq(make({ name: 'Winter Whiskers' }).name, 'Winter Whiskers', 'a name of its own');
eq(make({ fee: 10 }).error, 'The Cat Cup is free to enter.', 'no entry fee');
ok(make({ fee: -1 }).error && make({ fee: 0.5 }).error && make({ fee: '5' }).error, 'no fee of any kind');
ok(make({ signupEnds: now + 60000 }).error, 'sign-up open at least a few minutes');
ok(make({ signupEnds: now + 40 * 86400000 }).error, 'sign-up open a month at most');
ok(/XP/.test(t0.prize) && !/coin/i.test(t0.prize), 'the prize says XP, not coins');
ok(!T.TOURNEY_GAMES.includes('battle'), 'pet battles stay out of the board game list');

// ---- signing up ----
const j = (t, me, c) => T.join(t, me, { balance: 999, now: now + 1000, cat: c });
eq(j(t0, 'Ava Lin', dog).error, 'Only cats can enter the Cat Cup.', 'a dog can’t enter');
eq(j(t0, 'Ava Lin', null).error, 'Only cats can enter the Cat Cup.', 'no pet: can’t enter');
eq(j(t0, 'Ava Lin', { species: 'cat', name: 'Ghost' }).error, 'Only cats can enter the Cat Cup.', 'a cat with no birthday is refused');
let r = j(t0, 'Ava Lin', cat('Mochi', 101));
ok(!r.error, 'a cat can enter');
eq(r.money, [], 'signing up moves no coins');
eq(r.t.pets['Ava Lin'], { born: 101, name: 'Mochi' }, 'the cat is kept on the tournament');
eq(r.t.pot, 0, 'no pot');
let t = r.t;
eq(j(t, 'Ava Lin', cat('Pixel', 102)).error, 'You’re already signed up.', 'one cat per person');
const l = T.leave(t, 'Ava Lin');
ok(!l.error && !l.t.pets['Ava Lin'] && !l.t.entrants.length, 'leaving takes the cat off');
eq(l.money || [], [], 'leaving moves no coins');
for (const [n, c, b] of [
  ['Ben Ito', 'Socks', 201],
  ['Cy Park', 'Juniper', 301],
  ['Dee Rao', 'Tofu', 401],
  ['Eli Fox', 'Pebble', 501],
])
  t = j(t, n, cat(c, b)).t;
eq(t.entrants.length, 5, 'five cats in');
const broke = T.join(t0, 'Zed Moe', { balance: 0, now: now + 1000, cat: cat('Nib', 9) });
ok(!broke.error, 'no coins needed to enter');

// ---- the matches ----
const rng = seeded(7);
let s = T.step(t, {}, now + 3 * H, rng);
t = s.t;
eq([t.status, s.money, s.xp], ['playing', [], []], 'sign-up over: it starts, no coins, no XP yet');
ok(s.ready.length >= 1, 'first matches are ready');
const level = (name) => ({ pet: cat(t.pets[name].name, t.pets[name].born), level: 4 });
const catsFor = (i) => {
  const m = t.matches[i];
  return { [m.a]: level(m.a), [m.b]: level(m.b) };
};
const i0 = s.ready[0];
const mc = T.matchCard(t, i0, now + 3 * H, rng, catsFor(i0));
ok(!mc.error && !mc.walkover, 'a match card is made');
eq([mc.pub.status, mc.pub.bet, mc.pub.round], ['playing', 0, 1], 'a pet battle already playing, with no bet');
eq(mc.pub.pa.species + mc.pub.pb.species, 'catcat', 'both sides are cats');
eq(mc.pub.roundEnds, now + 3 * H + B.CUP_START_MS, 'the first round waits a while for both players');
ok(mc.pub.tourney.id === 'cup1' && mc.pub.tourney.match === i0, 'the card knows its tournament');
ok(mc.mentions.includes(t.matches[i0].a) && mc.mentions.includes(t.matches[i0].b), 'both players are told');
const mv = B.move({ pub: mc.pub, secret: mc.secret, me: t.matches[i0].a, move: 'resign', now: now + 3 * H + 1000 });
eq([mv.pub.status, mv.money], ['done', []], 'a match ends like a normal battle, no coins');

// A cat gone (died or given away): the other cat goes through.
const m0 = t.matches[i0];
const gone = T.matchCard(t, i0, now, rng, { [m0.a]: level(m0.a), [m0.b]: null });
eq(gone.walkover, m0.a, 'the cat still here goes through');
const both = T.matchCard(t, i0, now, rng, {});
ok(both.walkover === m0.a || both.walkover === m0.b, 'both gone: the higher seed goes through');
const w = T.walkover(t, i0, m0.a);
ok(!w.same && w.t.matches[i0].winner === m0.a && w.t.matches[i0].how === 'walkover', 'a walkover is marked');
ok(T.walkover(w.t, i0, m0.a).same, 'a second walkover of the same match does nothing');
ok(T.walkover(t, i0, 'Nobody').same, 'only a player can get a walkover');

// Play it to the end: the first player of each match wins.
let paidXp = [];
let guard = 0;
while (t.status === 'playing' && guard++ < 20) {
  const ready = T.readyOf(t);
  for (const i of ready) {
    if (!t.matches[i].card) t = T.setCard(t, i, `card-${i}-${guard}`);
  }
  const ended = Object.fromEntries(ready.map((i) => [i, { status: 'done', winner: t.matches[i].a }]));
  const st = T.step(t, ended, now + 4 * H, rng);
  eq(st.money, [], `round ${guard}: no coins`);
  paidXp = paidXp.concat(st.xp);
  t = st.t;
}
eq(t.status, 'done', 'it ends');
ok(t.paid, 'marked paid');
eq(paidXp.length, 2, 'XP for two cats');
eq(paidXp.map((x) => x.xp), [T.CUP_XP.first, T.CUP_XP.second], 'first and second get their XP');
eq(paidXp[0], { name: t.winner, born: t.pets[t.winner].born, pet: t.pets[t.winner].name, xp: T.CUP_XP.first }, 'the winner’s signed-up cat gets it');
eq(paidXp[1].name, t.second, 'the runner-up’s cat gets the rest');
const again = T.step(t, {}, now + 5 * H, rng);
eq([again.xp, again.money, again.changed], [[], [], false], 'stepping again gives nothing');
eq(T.payouts(t).money, [], 'the pot is nothing');
ok(T.cupResult(t).includes(t.pets[t.winner].name) && T.cupResult(t).includes('XP') && !/coin/i.test(T.cupResult(t)), 'the #arcade line names the cat and the XP');
eq(T.cupXp({ ...t, cats: false }), [], 'no XP for other tournaments');
eq(T.cupXp({ ...t, status: 'playing' }), [], 'no XP before it’s over');
ok(T.CUP_XP.first > 0 && T.CUP_XP.second > 0 && T.CUP_XP.first <= 100, 'XP amounts are sensible');

// A cup that ends on a walkover pays the XP from walkover, once.
let t2 = make();
t2 = j(t2, 'Ava Lin', cat('Mochi', 101)).t;
t2 = j(t2, 'Ben Ito', cat('Socks', 201)).t;
t2 = T.step(t2, {}, now + 3 * H, rng).t;
const fin = T.walkover(t2, 0, t2.matches[0].a);
ok(fin.t.status === 'done' && fin.t.paid, 'a walkover in the final ends it');
eq(fin.xp.length, 2, 'and gives the XP right there');
eq(T.step(fin.t, {}, now + 4 * H, rng).xp, [], 'and never again');

done();
