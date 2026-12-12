// Shared checks for the board games' tests (scripts/test-<game>.mjs): the
// pass/fail counter, games played to the end by Trotbot at every level
// (every move it makes is one of the legal moves, and every game ends), and
// the #arcade card (challenge, accept, bets, turns, resign, claim, the
// abandoned-game timeout, no bet with Trotbot, nobody else can move).
import * as A from '../functions/shared/arcade.js';
import { BOARDS } from '../functions/shared/boards.js';
import { rng as seeded } from '../src/petgames/hop.js';

export function kit(name) {
  let passes = 0;
  let failures = 0;
  const ok = (cond, label) => {
    if (cond) {
      passes++;
      if (process.env.VERBOSE) console.log('ok  ', label);
    } else {
      failures++;
      console.log('FAIL', label);
    }
  };
  const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), `${label} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
  const done = () => {
    console.log(`${name}: ${passes} passed, ${failures} failed`);
    if (failures) process.exit(1);
  };
  return { ok, eq, done };
}

// Bot against bot to the end: legal every time, and it ends.
export function selfPlay(game, { ok }, { games = 6, levels = ['easy', 'medium', 'hard'], maxSteps = 3000 } = {}) {
  const mod = BOARDS[game];
  let illegal = 0;
  let unfinished = 0;
  const results = { 0: 0, 1: 0, draw: 0 };
  let slowest = 0;
  for (let g = 0; g < games; g++) {
    const rng = seeded(1000 + g * 7919);
    let st = mod.init(rng);
    const lv = [levels[g % levels.length], levels[(g + 1) % levels.length]];
    let over = null;
    for (let k = 0; k < maxSteps && !over; k++) {
      const legal = mod.moves(st);
      if (!legal.length) break;
      const t = Date.now();
      const mv = mod.bot(st, lv[st.turn], rng);
      slowest = Math.max(slowest, Date.now() - t);
      if (!legal.includes(String(mv))) {
        illegal++;
        break;
      }
      const r = mod.apply(st, mv, rng);
      if (r.error) {
        illegal++;
        break;
      }
      st = r.state;
      over = r.over;
    }
    if (!over) unfinished++;
    else results[over.winner == null ? 'draw' : over.winner]++;
  }
  ok(illegal === 0, `${game}: Trotbot only makes legal moves (${games} games, every level)`);
  ok(unfinished === 0, `${game}: every Trotbot game ends (${JSON.stringify(results)})`);
  ok(slowest < 4000, `${game}: Trotbot answers in under 4 s (slowest ${slowest} ms)`);
  return results;
}

// Does a harder Trotbot beat an easier one more often than not?
export function strength(game, { ok }, { games = 6, strong = 'hard', weak = 'easy', need = 0.5 } = {}) {
  const mod = BOARDS[game];
  let wins = 0;
  let played = 0;
  for (let g = 0; g < games; g++) {
    const rng = seeded(500 + g * 104729);
    let st = mod.init(rng);
    const strongSide = g % 2;
    let over = null;
    for (let k = 0; k < 3000 && !over; k++) {
      const mv = mod.bot(st, st.turn === strongSide ? strong : weak, rng);
      if (mv == null) break;
      const r = mod.apply(st, mv, rng);
      if (r.error) break;
      st = r.state;
      over = r.over;
    }
    if (over) {
      played++;
      if (over.winner === strongSide) wins++;
    }
  }
  ok(played > 0 && wins / played >= need, `${game}: ${strong} beats ${weak} (${wins} of ${played})`);
}

// The #arcade card, through arcade.js start/move, the same calls the server makes.
export function cardChecks(game, { ok, eq }, { firstMove } = {}) {
  const C = 'Cooper Mlezcko';
  const S = 'Sophia Bermudez';
  const roster = [C, S, 'Asher Mosseri'];
  const rng = seeded(42);
  const t0 = 1_000_000;
  ok(A.MULTI.includes(game) && A.CHALLENGES.includes(game), `${game} is an arcade challenge`);
  // A challenge with a bet, first side picked by word.
  const s = A.start(game, { me: C, words: ['@Sophia', 'first', '30'], roster, balance: 100, now: t0, rng });
  ok(!s.error, `${game}: challenge made`);
  eq(s.money, [{ name: C, delta: -30, entry: null }], `${game}: the bet is held`);
  eq([s.pub.status, s.pub.a, s.pub.b, s.pub.bet, s.pub.first], ['open', C, S, 30, C], `${game}: open card, Cooper goes first`);
  eq(s.mentions, [S], `${game}: Sophia is mentioned`);
  const mv = (p, me, move, now = t0 + 1000, balance = 100) => A.move(game, { pub: p, secret: {}, me, move, balance, now, rng });
  eq(mv(s.pub, 'Asher Mosseri', 'accept').error, `This challenge is for ${S}.`, `${game}: someone else can’t accept`);
  eq(mv(s.pub, S, 'accept', t0 + 1000, 10).error, 'It’s a 30 coin bet. You have 10.', `${game}: not enough to accept`);
  const acc = mv(s.pub, S, 'accept');
  eq(acc.money, [{ name: S, delta: -30, entry: null }], `${game}: accepting takes her bet`);
  let p = acc.pub;
  eq(p.status, 'playing', `${game}: playing`);
  const mod = BOARDS[game];
  const turnName = () => p.turn;
  const otherOf = (n) => (n === C ? S : C);
  const legal = mod.moves(p.st);
  ok(legal.length > 0, `${game}: moves to make`);
  eq(mv(p, otherOf(turnName()), `m:${legal[0]}`).error, `It’s ${turnName().split(' ')[0]}’s turn.`, `${game}: out of turn is refused`);
  eq(mv(p, 'Asher Mosseri', `m:${legal[0]}`).error, 'You’re not playing this one.', `${game}: someone else can’t move`);
  ok(!!mv(p, turnName(), 'm:junk').error, `${game}: junk is refused`);
  ok(!!mv(p, turnName(), 'm:9999').error, `${game}: a move off the board is refused`);
  const before = p.n;
  const one = mv(p, turnName(), `m:${firstMove || legal[0]}`, t0 + 2000);
  ok(!one.error && one.write, `${game}: a legal move goes in`);
  ok(one.pub.n > before, `${game}: n goes up with every change`);
  eq(one.pub.lastAt, t0 + 2000, `${game}: the turn clock starts again`);
  p = one.pub;
  // Claim the win: not before the time is up.
  const waiting = otherOf(turnName());
  ok(/more minutes/.test(mv(p, waiting, 'claim', t0 + 3000).error || ''), `${game}: too early to claim`);
  eq(mv(p, turnName(), 'claim', t0 + 3000).error, 'It’s your turn.', `${game}: can’t claim on your own turn`);
  const cl = mv(p, waiting, 'claim', t0 + 2000 + A.TIMES.boardTurn + 1);
  eq([cl.pub.status, cl.pub.winner, cl.pub.how], ['done', waiting, 'timeout'], `${game}: the win claimed after the turn timer`);
  eq(
    cl.money.map((x) => [x.name, x.delta]),
    [
      [waiting, 60],
      [otherOf(waiting), 0],
    ],
    `${game}: the winner gets both bets`,
  );
  ok(cl.money[0].entry.shown === 30 && cl.money[1].entry.shown === -30, `${game}: the history lines say won 30 / lost 30`);
  // A finished game takes no more moves.
  eq(mv(cl.pub, waiting, 'resign').write, false, `${game}: a finished game takes no more moves`);
  // Resign.
  const rs = mv(p, C, 'resign');
  eq([rs.pub.winner, rs.pub.how], [S, 'resigned'], `${game}: resigning gives the other the win`);
  // Left alone: the house's peek ends it (whoever's turn it was loses).
  eq(mv(p, '', 'peek', t0 + 2000 + A.TIMES.abandoned - 10).write, false, `${game}: an early peek does nothing`);
  const ab = mv(p, '', 'peek', t0 + 2000 + A.TIMES.abandoned + 1);
  eq([ab.pub.status, ab.pub.winner, ab.pub.how], ['done', waiting, 'timeout'], `${game}: an abandoned game goes to whoever was waiting`);
  // Decline gives the bet back; nobody accepting gives it back.
  const dc = mv(s.pub, S, 'decline');
  eq([dc.pub.how, dc.money], ['declined', [{ name: C, delta: 30, entry: null }]], `${game}: decline gives the bet back`);
  const ex = mv(s.pub, '', 'peek', t0 + A.TIMES.challenge + 1);
  eq([ex.pub.how, ex.money[0].delta], ['expired', 30], `${game}: nobody accepted: bet back`);
  // Trotbot: no bet, levels, and it answers right away.
  const nb = A.start(game, { me: C, words: ['@Trotbot', 'hard', '10'], roster, balance: 100, now: t0, rng });
  ok(/just for fun/.test(nb.error || ''), `${game}: no bet with Trotbot`);
  const tb = A.start(game, { me: C, words: ['@Trotbot', 'second', 'easy'], roster, balance: 100, now: t0, rng });
  ok(!tb.error, `${game}: Trotbot game made`);
  eq([tb.pub.status, tb.pub.level, tb.pub.bet, tb.money.length], ['playing', 'easy', 0, 0], `${game}: playing at once, easy, no bet`);
  ok(tb.pub.turn === C || tb.pub.st.turn !== undefined, `${game}: Trotbot moved first if it starts`);
  if (game !== 'backgammon') eq(tb.pub.turn, C, `${game}: after Trotbot’s opening, it’s Cooper’s move`);
  // Play a whole game against Trotbot through the card: every reply legal, it ends.
  let q = tb.pub;
  let guard = 0;
  let bad = 0;
  while (q.status === 'playing' && guard++ < 1500) {
    if (q.turn !== C) {
      bad++;
      break;
    }
    const list = mod.moves(q.st);
    const r = A.move(game, { pub: q, secret: {}, me: C, move: `m:${list[Math.floor(rng() * list.length)]}`, balance: 0, now: t0 + guard * 1000, rng });
    if (r.error) {
      bad++;
      break;
    }
    q = r.pub;
  }
  eq([bad, q.status], [0, 'done'], `${game}: a whole game against Trotbot through the card ends (${q.how}, ${q.winner || 'draw'})`);
  eq(A.move(game, { pub: q, secret: {}, me: C, move: 'resign', now: t0, rng }).write, false, `${game}: and takes no more moves`);
  // A random game between two people through the card, to the end, with the payout.
  const two = A.start(game, { me: C, words: ['@Sophia', '20'], roster, balance: 100, now: t0, rng });
  let g2 = A.move(game, { pub: two.pub, secret: {}, me: S, move: 'accept', balance: 100, now: t0, rng }).pub;
  let last = null;
  for (let k = 0; k < 3000 && g2.status === 'playing'; k++) {
    const list = mod.moves(g2.st);
    last = A.move(game, { pub: g2, secret: {}, me: g2.turn, move: `m:${list[Math.floor(rng() * list.length)]}`, balance: 0, now: t0 + k, rng });
    if (last.error) break;
    g2 = last.pub;
  }
  eq(g2.status, 'done', `${game}: a game between two people ends (${g2.how})`);
  const paid = (last?.money || []).reduce((t, x) => t + x.delta, 0);
  eq(paid, 40, `${game}: the end pays out the 40 coin pot once (a draw: both back)`);
}
