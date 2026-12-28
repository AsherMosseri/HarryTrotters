// Hangman: one wrong guess costs one miss, however it was sent (a tap, the
// Solve box, a second send after "That didn't go through. Tap again.", or two
// people at once), and the coins for a right one are the same either way.
// Run: node scripts/test-hangman.mjs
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
const WORD = 'GEAR BOX';
const fresh = () => ({
  pub: { status: 'playing', mask: '|||| |||', guessed: [], found: {}, misses: 0 },
  secret: { word: WORD },
});
// Plays moves in order; returns the game and every answer.
function play(moves) {
  const g = fresh();
  const rs = [];
  for (const [me, move] of moves) {
    const r = A.move('hangman', { pub: g.pub, secret: g.secret, me, move, balance: 0, now: T });
    if (!r.error && r.write !== false) g.pub = r.pub;
    rs.push(r);
  }
  return { g, rs };
}
const misses = (...moves) => play(moves).g.pub.misses;

// The bug: Z in the Solve box, then Z on the keyboard, was two misses for one letter.
eq(misses([ME, 'solve:z']), 1, 'a wrong letter in the Solve box is one miss');
{
  const { g, rs } = play([[ME, 'solve:z'], [YOU, 'z']]);
  eq([g.pub.misses, g.pub.guessed, !!rs[1].error], [1, ['Z'], true], 'the same letter tapped after it isn’t a second miss');
}
eq(misses([ME, 'z'], [YOU, 'solve:Z']), 1, 'and the other way around');
eq(misses([ME, 'z'], [ME, 'z']), 1, 'the same key twice is one miss');
eq(misses([ME, 'z'], [YOU, 'z']), 1, 'two people on the same key is one miss');

// The same wrong word sent again (a retry, or a teammate with the same idea).
{
  const { g, rs } = play([[ME, 'solve:gear bag'], [ME, 'solve:Gear Bag']]);
  eq([g.pub.misses, g.pub.wrongSolves.length, !!rs[1].error], [1, 1, true], 'the same wrong word sent twice is one miss');
}
eq(misses([ME, 'solve:gear bag'], [YOU, 'solve:GEAR BAG']), 1, 'from a teammate too');
eq(misses([ME, 'solve:gear bag'], [ME, 'solve:gear bug']), 2, 'a different wrong word is its own miss');
eq(misses([ME, 'z'], [ME, 'q'], [ME, 'solve:gear bag']), 3, 'different guesses each count');

// A right letter typed in the Solve box is that letter: shown, and worth the same as a tap.
{
  const typed = play([[ME, 'solve:g']]).g.pub;
  const tapped = play([[ME, 'g']]).g.pub;
  eq(typed, tapped, 'a right letter in the Solve box does exactly what the key does');
  eq([typed.misses, typed.found], [0, { [ME]: 1 }], 'no miss, one letter found');
}
// The coins haven't moved: every letter tapped, or solved whole.
{
  const pays = (moves) => play(moves).rs.at(-1).awards;
  const all = [...'GEARBOX'];
  const label = `Hangman: ${WORD}`;
  eq(pays(all.map((l) => [ME, l])), [{ person: ME, amount: 2 * 7 + 5, label }], 'all the letters: 2 each and 5 for the last');
  eq(pays(all.map((l) => [ME, `solve:${l}`])), [{ person: ME, amount: 2 * 7 + 5, label }], 'the same letters in the Solve box pay the same');
  eq(pays([[ME, 'solve:gear box']]), [{ person: ME, amount: 5, label: `Hangman: solved ${WORD}` }], 'solving it whole pays 5');
}
// Six misses still end it.
{
  const { g } = play([...'ZQJKW'].map((l) => [ME, l]).concat([[ME, 'solve:gear bag']]));
  eq([g.pub.status, g.pub.won, g.pub.misses], ['done', false, 6], 'the sixth miss ends the game');
}

// Spaces don't matter in a whole-word answer ("GEARBOX" used to cost a miss).
{
  for (const w of ['GEAR BOX', 'GEARBOX', 'gearbox', 'g earbox', '  GEAR   BOX ']) {
    const { g, rs } = play([[ME, `solve:${w}`]]);
    eq([g.pub.status, g.pub.won, g.pub.misses, g.pub.word], ['done', true, 0, WORD], `"${w}" is ${WORD}`);
    eq(rs[0].awards, [{ person: ME, amount: 5, label: `Hangman: solved ${WORD}` }], 'and pays the same 5');
  }
  for (const w of ['GEARBOXES', 'GEAR', 'BOX GEAR', 'GEAR-BOX', 'GEARBO', 'EGARBOX']) {
    const { g } = play([[ME, `solve:${w}`]]);
    eq([g.pub.status, g.pub.misses], ['playing', 1], `"${w}" is still wrong`);
  }
  eq(misses([ME, 'solve:gear bag'], [YOU, 'solve:gearbag'], [ME, 'solve:gea rbag']), 1, 'the same wrong word with other spaces: one miss');
  eq(misses([ME, 'solve:gear bag'], [ME, 'solve:gearbug']), 2, 'another wrong word: another miss');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
