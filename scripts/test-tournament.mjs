// Tournaments (functions/shared/tournament.js): making one, signing up and
// leaving (fees in and back), the bracket (sizes, seeds, byes), winners
// moving on, draws played again and the higher seed after two, the pot
// (winner takes it, or 70/30), calling it off, and that reporting the same
// game twice changes nothing. The match cards are real challenge cards.
import * as T from '../functions/shared/tournament.js';
import * as A from '../functions/shared/arcade.js';
import { rng as seeded } from '../src/petgames/hop.js';
import { kit } from './board-kit.mjs';

const { ok, eq, done } = kit('tournament');
const now = 1_800_000_000_000;
const H = 3600000;
const base = { name: 'December Checkers Cup', game: 'checkers', signupEnds: now + 2 * H, fee: 10, prize: 'Pizza for the winner' };
const make = (over = {}) => T.create({ ...base, ...over }, { by: 'Asher Mosseri', now, id: 't1' });

// ---- making one ----
const t0 = make();
ok(!t0.error, 'a good one is made');
eq([t0.status, t0.fee, t0.split, t0.pot, t0.game], ['signup', 10, 'winner', 0, 'checkers'], 'starts in sign-up with no pot');
eq(make({ name: '   ' }).error, 'Give it a name.', 'needs a name');
ok(make({ name: 'x'.repeat(99) }).name.length === T.LIMITS.name, 'a long name is cut');
ok(make({ name: 'Cup 🏆' }).name === 'Cup 🏆', 'emoji are fine');
ok(make({ game: 'blackjack' }).error, 'only two-player board games');
ok(make({ game: 'rps' }).error, 'not rock paper scissors');
for (const g of ['chess', 'checkers', 'reversi', 'dots', 'mancala', 'fiveinrow', 'backgammon', 'morris', 'connect4', 'tictactoe'])
  ok(!make({ game: g }).error, `${g} can be a tournament`);
ok(make({ signupEnds: now + 60000 }).error, 'sign-up open at least a few minutes');
ok(make({ signupEnds: now + 40 * 86400000 }).error, 'sign-up open a month at most');
ok(make({ signupEnds: 'soon' }).error, 'sign-up end must be a time');
ok(make({ fee: -5 }).error, 'no negative fee');
ok(make({ fee: 2.5 }).error, 'no fractional fee');
ok(make({ fee: 1e9 }).error, 'no huge fee');
ok(make({ fee: '20' }).fee === 20, 'a fee typed as text is read');
ok(!make({ fee: 0 }).error && make({ fee: 0 }).fee === 0, 'no fee is fine');
eq(make({ split: 'split' }).split, 'split', '70/30 split');
eq(make({ split: 'junk' }).split, 'winner', 'anything else: winner takes it');
ok(make({ prize: 'a'.repeat(500) }).prize.length === T.LIMITS.prize, 'prize text is cut');

// ---- signing up ----
let t = t0;
let r = T.join(t, 'Leonard', { balance: 50, now });
ok(!r.error, 'Leonard signs up');
eq(r.money, [{ name: 'Leonard', delta: -10, entry: null }], 'the fee is taken');
t = r.t;
eq(t.pot, 10, 'the pot has it');
ok(T.join(t, 'Leonard', { balance: 50, now }).error, 'no signing up twice');
ok(T.join(t, 'Trotbot', { balance: 50, now }).error, 'Trotbot never plays');
ok(T.join(t, 'Maya', { balance: 5, now }).error, 'not enough coins for the fee');
ok(T.join(t, 'Maya', { balance: 50, now: now + 3 * H }).error, 'not after sign-up closes');
r = T.leave(t, 'Leonard');
eq(r.money.map((x) => [x.name, x.delta, x.entry.shown]), [['Leonard', 10, 0]], 'leaving gives the fee back');
eq([r.t.pot, r.t.entrants.length], [0, 0], 'and takes them off');
ok(T.leave(r.t, 'Leonard').error, 'can’t leave twice');
const free = make({ fee: 0 });
eq(T.join(free, 'Leonard', { balance: 0, now }).money, [], 'no fee: no coins move');

// ---- the bracket ----
eq([T.bracketSize(2), T.bracketSize(3), T.bracketSize(5), T.bracketSize(8), T.bracketSize(9)], [2, 4, 8, 8, 16], 'bracket sizes');
eq(T.seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6], 'standard seed order for 8');
eq(T.seedOrder(4), [1, 4, 2, 3], 'seed order for 4');

const people = ['Ava', 'Ben', 'Cal', 'Dee', 'Eli'];
let t5 = make();
for (const p of people) t5 = T.join(t5, p, { balance: 100, now }).t;
eq(t5.pot, 50, '5 people, 50 in the pot');
ok(T.start(t0, seeded(1)).t.status === 'cancelled', 'nobody signed up: called off');
const one = T.join(t0, 'Ava', { balance: 100, now }).t;
const few = T.start(one, seeded(1));
eq([few.t.status, few.money.map((x) => [x.name, x.delta])], ['cancelled', [['Ava', 10]]], 'one person: called off, fee back');

// step before sign-up ends does nothing
eq(T.step(t5, {}, now + H, seeded(2)).changed, false, 'nothing before sign-up ends');
let s = T.step(t5, {}, now + 2 * H, seeded(2));
ok(s.changed, 'sign-up over: it starts');
t = s.t;
eq([t.status, t.size, t.matches.length, t.seeds.length], ['playing', 8, 7, 5], 'an 8 bracket with 7 matches');
eq([...t.seeds].sort(), people, 'everyone is seeded once');
const byes = t.matches.filter((m) => m.how === 'bye');
eq(byes.length, 3, '3 byes for 5 people');
ok(byes.every((m) => [1, 2, 3].includes(T.seedOf(t, m.winner))), 'byes go to the top seeds');
eq(s.ready.map((i) => t.matches[i].r), [0, 1], 'seeds 4 and 5 play now, and seeds 2 and 3 (both byes) already meet');
const m0 = t.matches[s.ready[0]];
eq([T.seedOf(t, m0.a), T.seedOf(t, m0.b)].sort(), [4, 5], 'seeds 4 and 5 play');
// Seeding is random: different rng, different seeds.
const other = T.step(t5, {}, now + 2 * H, seeded(99)).t;
ok(JSON.stringify(other.seeds) !== JSON.stringify(t.seeds), 'seeding is random');

// ---- a real match card ----
const i0 = s.ready[0];
const card = T.matchCard(t, i0, now, seeded(3));
ok(!card.error, 'the match card is made');
eq([card.pub.status, card.pub.bet, card.pub.tourney.id, card.pub.tourney.match], ['playing', 0, 't1', i0], 'already playing, no bet, knows its match');
ok(card.pub.st && card.pub.first, 'a checkers board is on it');
eq([...card.mentions].sort(), [m0.a, m0.b].sort(), 'both players are told');
ok(card.pub.tourney.label.includes('December Checkers Cup'), 'the label names the tournament');
for (const g of T.TOURNEY_GAMES) {
  const tg = { ...t, game: g };
  const c = T.matchCard(tg, i0, now, seeded(4));
  ok(!c.error && c.pub.status === 'playing' && c.pub.bet === 0, `${g}: a match card is a playing game with no bet`);
  const firstMover = c.pub.turn || c.pub.white;
  ok([m0.a, m0.b].includes(firstMover), `${g}: one of the two players moves first`);
}
// A resignation ends it like any game.
const res = A.move('checkers', { pub: { ...card.pub }, secret: card.secret, me: card.pub.a, move: 'resign', now: now + 1000 });
eq([res.pub.status, res.pub.winner, res.money], ['done', card.pub.b, []], 'a resignation ends the match, no coins');

// ---- winners move on ----
t = T.setCard(t, i0, 'card1');
eq(T.readyOf(t).includes(i0), false, 'a match with a card isn’t ready again');
ok(T.report(t, i0, 'wrong-card', m0.a).same, 'another card’s result doesn’t count');
ok(T.report(t, i0, 'card1', 'Zed').same, 'a winner who isn’t in the match doesn’t count');
s = T.step(t, { [i0]: { status: 'playing' } }, now + 3 * H, seeded(5));
eq(s.changed, false, 'a game still going changes nothing');
s = T.step(t, { [i0]: { status: 'done', winner: m0.a } }, now + 3 * H, seeded(5));
ok(s.changed, 'a finished game counts');
t = s.t;
eq(t.matches[i0].winner, m0.a, 'the winner is marked');
const again = T.step(t, { [i0]: { status: 'done', winner: m0.b } }, now + 3 * H, seeded(5));
eq(again.changed, false, 'the same game reported again changes nothing');
eq(s.ready.length, 2, 'round two has both matches ready');
// play to the end: the first player listed always wins, a draw on one match first
let guard = 0;
let drew = false;
while (t.status === 'playing' && guard++ < 20) {
  const ready = T.readyOf(t);
  for (const i of ready) t = T.setCard(t, i, `c${guard}-${i}`);
  const ended = {};
  for (const i of ready) {
    const m = t.matches[i];
    if (!drew) {
      ended[i] = { status: 'done', winner: '' };
      drew = true;
    } else ended[i] = { status: 'done', winner: m.a };
  }
  s = T.step(t, ended, now + 4 * H, seeded(6));
  t = s.t;
  if (s.money.length) break;
}
eq(t.status, 'done', 'it finishes');
ok(t.winner && t.second && t.winner !== t.second, 'a winner and a second');
ok(t.matches.some((m) => m.draws === 1), 'a drawn match was played again');
eq(t.paid, true, 'the pot is marked paid');
const pot = s.money;
eq(pot.length, 5, 'every entrant gets their result line');
eq(pot.find((x) => x.name === t.winner).delta, 50, 'the winner takes the 50 pot');
eq(pot.find((x) => x.name === t.winner).entry.shown, 40, 'shown as a 40 win (50 back, 10 in)');
ok(pot.filter((x) => x.name !== t.winner).every((x) => x.delta === 0 && x.entry.shown === -10), 'everyone else is down their fee');
eq(pot.reduce((a, x) => a + x.delta, 0), 50, 'the pot pays exactly what came in');
ok(pot.every((x) => x.entry.game === 'tourney'), 'the lines count as game results');
eq(T.step(t, {}, now + 5 * H, seeded(7)).money, [], 'paid once: never again');
eq(T.payouts(t).money, [], 'payouts again: nothing');

// ---- two draws: the higher seed moves on ----
{
  let u = make({ fee: 0 });
  for (const p of ['Ava', 'Ben']) u = T.join(u, p, { balance: 0, now }).t;
  u = T.start(u, seeded(8)).t;
  eq(T.readyOf(u), [0], 'two people: the final right away');
  u = T.setCard(u, 0, 'k1');
  let x = T.report(u, 0, 'k1', '');
  eq([x.replay, x.t.matches[0].draws, x.t.matches[0].card], [0, 1, ''], 'a draw: played again');
  const firstA = T.matchPlayers(u, 0)[0];
  ok(T.matchPlayers(x.t, 0)[0] !== firstA, 'the replay swaps who goes first');
  u = T.setCard(x.t, 0, 'k2');
  x = T.report(u, 0, 'k2', '');
  eq(x.t.status, 'done', 'two draws: decided');
  eq(x.t.winner, x.t.seeds[0], 'the higher seed wins');
  eq(x.t.matches[0].how, 'seed', 'and it says why');
  eq(T.payouts(x.t).money, [], 'no fee: no coins at the end');
}

// ---- the 70/30 split ----
{
  let u = make({ split: 'split', fee: 7 });
  for (const p of ['Ava', 'Ben', 'Cal']) u = T.join(u, p, { balance: 100, now }).t;
  u = T.start(u, seeded(9)).t;
  for (let g = 0; g < 5 && u.status === 'playing'; g++) {
    for (const i of T.readyOf(u)) {
      u = T.setCard(u, i, `s${g}${i}`);
      u = T.report(u, i, `s${g}${i}`, u.matches[i].b).t;
    }
  }
  const p = T.payouts(u).money;
  eq([p.find((x) => x.name === u.winner).delta, p.find((x) => x.name === u.second).delta], [15, 6], '21 pot: 15 to 1st, 6 to 2nd');
  eq(p.reduce((a, x) => a + x.delta, 0), 21, 'all of it, no more');
}

// ---- calling it off ----
{
  let u = make();
  for (const p of ['Ava', 'Ben', 'Cal']) u = T.join(u, p, { balance: 100, now }).t;
  const c = T.cancel(u);
  eq([c.t.status, c.money.length, c.money.every((x) => x.delta === 10)], ['cancelled', 3, true], 'called off: every fee back');
  ok(T.cancel(c.t).error, 'not twice');
  ok(T.join(c.t, 'Dee', { balance: 100, now }).error, 'no signing up after');
}

// ---- bigger brackets ----
for (const n of [2, 3, 4, 6, 7, 8, 9, 16, 17, 33]) {
  let u = make({ fee: 0 });
  for (let k = 0; k < n; k++) u = T.join(u, `P${k}`, { balance: 0, now }).t;
  u = T.start(u, seeded(n)).t;
  let games = 0;
  for (let g = 0; g < 10 && u.status === 'playing'; g++)
    for (const i of T.readyOf(u)) {
      u = T.setCard(u, i, `n${g}${i}`);
      u = T.report(u, i, `n${g}${i}`, u.matches[i].a).t;
      games++;
    }
  eq([u.status, games], ['done', n - 1], `${n} people: ${n - 1} games to a winner`);
}
eq(T.roundName({ size: 8 }, 2), 'Final', 'round names');
eq(T.roundName({ size: 8 }, 1), 'Semifinals', 'semifinals');
done();
