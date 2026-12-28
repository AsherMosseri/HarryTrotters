// The newest copy of a game card (src/components/chat/liveGames.js): a move's
// answer can be ahead of the chat's copy, and everything that reads the card
// (the game, its end panel, the Arcade's lists) must see the same one. The
// Arcade's end panel used to read the older copy, so a finished game showed no
// end screen until the chat caught up.
// Run: node scripts/test-live-games.mjs
import { freshMsg, noteCard } from '../src/components/chat/liveGames.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ME = 'Mia Chen';
const card = (id, cmd) => ({ id, by: ME, at: 1, cmd });

{
  const m = card('d1', { name: 'duel', status: 'playing', bet: 0, game: { a: ME, b: 'Trotbot' } });
  eq(freshMsg(m) === m, true, 'nothing newer: the very same message');
  noteCard('d1', { status: 'done', game: { a: ME, b: 'Trotbot', winner: ME, how: 'shot', ms: 210 } });
  const f = freshMsg(m);
  eq([f.cmd.status, f.cmd.game.winner, f.cmd.name, f.by], ['done', ME, 'duel', ME], 'a finished duel’s answer is on the message right away');
  const late = card('d1', { name: 'duel', status: 'done', game: { a: ME, b: 'Trotbot', winner: ME, how: 'shot', ms: 210, paid: {} } });
  eq(freshMsg(late) === late, true, 'once the chat has the end too, the chat’s copy is used');
}
{
  // A casino game: its end has a net, and its status is "won", "lost" or "push".
  const m = card('b1', { name: 'blackjack', status: 'playing', bet: 10, game: { player: ['A'] } });
  noteCard('b1', { status: 'won', bet: 10, payout: 20, net: 10, game: { player: ['A', 'K'] } });
  const f = freshMsg(m);
  eq([f.cmd.status, f.cmd.net, f.cmd.payout], ['won', 10, 20], 'a finished hand’s answer counts as newer than the hand in play');
  noteCard('b1', { status: 'playing', bet: 10, game: { player: ['A'] } });
  eq(freshMsg(m).cmd.status, 'won', 'an older answer never takes a finished hand back');
}
{
  const m = card('b2', { name: 'blackjack', status: 'won', net: 10, payout: 20, bet: 10, game: {} });
  noteCard('b2', { status: 'playing', bet: 10, game: {} });
  eq(freshMsg(m) === m, true, 'the chat’s finished copy beats an older answer');
}
{
  // Battleship and chess count their changes: the higher count wins.
  const m = card('c1', { name: 'chess', status: 'playing', game: { n: 4 } });
  noteCard('c1', { status: 'playing', game: { n: 5 } });
  eq(freshMsg(m).cmd.game.n, 5, 'a later move wins');
  eq(freshMsg(card('c1', { name: 'chess', status: 'playing', game: { n: 6 } })).cmd.game.n, 6, 'and the chat’s wins when it’s ahead');
}
eq(freshMsg({ id: 'x', text: 'hi' }), { id: 'x', text: 'hi' }, 'a message that isn’t a game is left alone');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
