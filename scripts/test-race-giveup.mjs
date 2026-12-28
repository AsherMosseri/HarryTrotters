// "Give up this race?": what it says about the bets is what the rules do.
// Each case is asked the way the card asks it, then played out with the real
// rules (functions/shared/arcade.js).
// Run: node scripts/test-race-giveup.mjs
import { checks } from './assert.mjs';
import { move } from '../functions/shared/arcade.js';
import { raceGiveUp } from '../functions/shared/funGames.js';

const { eq, done } = checks();
const A = 'Mia Chen';
const B = 'Priya Mehta';
const T = 1_800_000_000_000;
const RESULT = {
  tetris: { finished: { finished: true, won: true, lines: 40, frames: 900 }, some: { finished: false, won: false, lines: 3, frames: 900 }, none: { finished: false, won: false, lines: 0, frames: 90 } },
  minesweep: { finished: { won: true, cells: 71, ms: 9000 }, some: { won: false, cells: 12, ms: 900 }, none: { won: false, cells: 0, ms: 90 } },
};
for (const game of ['tetris', 'minesweep']) {
  const race = () => {
    let pub = { status: 'playing', a: A, b: B, bet: 20, results: {}, startAt: T - 1000, endsAt: T + 60000 };
    let last = null;
    return {
      pub: () => pub,
      go(me, mv, verified) {
        last = move(game, { pub, secret: {}, me, move: mv, verified, now: T });
        if (last.pub) pub = last.pub;
        return last;
      },
      ends: () => [pub.winner, Object.fromEntries((last.money || []).map((m) => [m.name, m.delta]))],
    };
  };
  const LOSE = [B, { [A]: 0, [B]: 40 }];
  const TIE = ['', { [A]: 20, [B]: 20 }];
  // They're still playing: they win both bets if they finish.
  let r = race();
  eq(raceGiveUp(game, r.pub().results[B]), 'open', `${game}: they’re still playing: it depends on them`);
  r.go(A, 'resign');
  r.go(B, 'finish', RESULT[game].finished);
  eq(r.ends(), LOSE, `${game}: they finish: they get both bets`);
  // They're in already.
  for (const [how, says, ends] of [['finished', 'lose', LOSE], ['some', 'lose', LOSE], ['none', 'tie', TIE]]) {
    r = race();
    r.go(B, 'finish', RESULT[game][how]);
    eq(raceGiveUp(game, r.pub().results[B]), says, `${game}: their result is in (${how}): ${says}`);
    r.go(A, 'resign');
    eq(r.ends(), ends, `${game}: and that is what happens`);
  }
  r = race();
  r.go(B, 'resign');
  eq(raceGiveUp(game, r.pub().results[B]), 'tie', `${game}: they gave up too: bets back`);
  r.go(A, 'resign');
  eq(r.ends(), TIE, `${game}: and that is what happens`);
}
done();
