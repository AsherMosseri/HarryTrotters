// Parts Empire (functions/shared/empire.js and its #arcade card in
// arcade.js): the board, rolling and moving, buying, rent, groups and
// upgrades, Robot Inspection, cards, paying when short, trades, the end by
// rounds or by one left, ties, illegal moves refused, Trotbot playing whole
// games without an illegal move, the board names team management can
// change, and the card: lobby, bets, Trotbot seats with no bet, claim, the
// payout once.
import * as E from '../functions/shared/empire.js';
import * as A from '../functions/shared/arcade.js';
import { rng as seeded } from '../src/petgames/hop.js';
import { kit } from './board-kit.mjs';

const { ok, eq, done } = kit('empire');
// Dice that come up as asked: each pair of numbers is one roll; then cards.
const dice = (...faces) => {
  const q = [...faces];
  return () => {
    const f = q.length ? q.shift() : 1;
    return (f - 1) / 6 + 0.01;
  };
};
const two = () => E.init([{ name: 'Ava' }, { name: 'Ben' }], { rng: seeded(1) });
const go = (st, who, mv, rng = seeded(2)) => {
  const r = E.apply(st, who, mv, { rng });
  if (r.error) throw new Error(`${mv}: ${r.error}`);
  return r.state;
};

// ---- the board ----
eq(E.SPACES.length, 36, '36 spaces');
eq([E.SPACES[0].k, E.SPACES[9].k, E.SPACES[18].k, E.SPACES[27].k], ['go', 'jail', 'free', 'tojail'], 'the corners');
const kinds = (k) => E.SPACES.filter((s) => s.k === k).length;
eq([kinds('prop'), kinds('supplier'), kinds('service'), kinds('fee')], [23, 2, 2, 2], '23 workshop spaces, 2 suppliers, 2 services, 2 fees');
eq(kinds('tip') + kinds('fault'), 3, 'three card spaces (36 in all)');
const groups = E.GROUP_KEYS.map((g) => E.groupSpaces(g).length);
eq(groups, [2, 3, 3, 3, 3, 3, 3, 3], 'group sizes');
const prices = E.GROUP_KEYS.map((g) => Math.min(...E.groupSpaces(g).map((i) => E.SPACES[i].price)));
ok(prices.every((x, i) => !i || x > prices[i - 1]), 'groups go up in price around the loop');
ok(E.GROUP_KEYS.every((g) => { const sp = E.groupSpaces(g); return sp[sp.length - 1] - sp[0] <= 5; }), 'each group sits together');
eq([E.TIP_CARDS.length, E.FAULT_CARDS.length], [16, 16], '16 cards in each deck');
ok(E.TIP_CARDS.filter((c) => (c.t === 'cash' && c.n > 0) || c.t === 'pass' || c.t === 'to' || c.t === 'each' && c.n > 0).length >= 12, 'Mentor Tips are mostly good');
ok(E.FAULT_CARDS.filter((c) => (c.t === 'cash' && c.n < 0) || c.t === 'jail' || c.t === 'repairs' || (c.t === 'each' && c.n < 0) || c.t === 'by').length >= 10, 'Field Faults are mostly bad');

// ---- rolling, buying, rent ----
let st = two();
eq([st.players[0].cash, st.players[0].pos, st.turn, st.phase, st.round], [1500, 0, 0, 'roll', 1], 'a fresh game');
ok(E.apply(st, 1, 'roll').error, 'not your turn');
ok(E.apply(st, 0, 'end').error, 'roll before ending');
ok(E.apply(st, 0, 'buy').error, 'nothing to buy yet');
ok(E.apply(st, 0, 'junk').error, 'junk is refused');
ok(E.apply(st, 0, 'up:1').error, 'can’t upgrade what you don’t own');
st = go(st, 0, 'roll', dice(1, 2)); // 3: Bolt Box
eq([st.players[0].pos, st.phase, st.dice], [3, 'buy', [1, 2]], 'rolled 3, landed on Bolt Box, may buy');
ok(E.apply(st, 0, 'roll').error, 'can’t roll while deciding');
ok(E.apply(st, 0, 'end').error, 'can’t end while deciding');
st = go(st, 0, 'buy');
eq([st.own[3], st.players[0].cash, st.phase], [0, 1440, 'end'], 'bought for 60');
st = go(st, 0, 'end');
eq([st.turn, st.phase], [1, 'roll'], 'Ben’s turn');
st = go(st, 1, 'roll', dice(1, 2));
eq([st.players[1].cash, st.players[0].cash], [1494, 1446], 'Ben pays Ava 6 rent');
st = go(st, 1, 'end');
eq(st.round, 2, 'round two');
// The whole group doubles rent, then upgrades.
st = { ...st, own: st.own.map((o, i) => (i === 1 ? 0 : o)) };
eq(E.rentOf(st, 3), 12, 'whole group: rent doubled');
ok(E.canBuild(st, 0, 3), 'Ava can upgrade');
st = go(st, 0, 'up:3');
eq([st.lvl[3], st.players[0].cash], [1, 1396], 'an upgrade for 50');
ok(E.apply(st, 0, 'up:3').error, 'evenly: the other one first');
st = go(st, 0, 'up:1');
eq(E.rentOf(st, 3), 30, 'one upgrade: 5× rent');
ok(E.apply(st, 0, 'sell:1').error === undefined, 'selling an upgrade back is allowed');
const sold = go(st, 0, 'sell:1');
eq([sold.lvl[1], sold.players[0].cash], [0, st.players[0].cash + 25], 'half back for an upgrade');
ok(E.apply(sold, 0, 'sell:3').error === undefined, 'sell the most built first');
// Suppliers and services.
let s2 = { ...two(), own: E.SPACES.map((_, i) => (i === 5 ? 1 : -1)) };
eq(E.rentOf(s2, 5), 25, 'one supplier: 25');
s2.own[23] = 1;
eq(E.rentOf(s2, 5), 50, 'two suppliers: 50');
s2.own[11] = 1;
eq(E.rentOf(s2, 11, 8), 32, 'one service: 4× the dice');
s2.own[30] = 1;
eq(E.rentOf(s2, 11, 8), 80, 'both: 10× the dice');

// ---- passing Kickoff, fees, doubles, inspection ----
st = two();
st.players[0].pos = 33;
st = go(st, 0, 'roll', dice(2, 3)); // 38 → 2: Mentor Tip
ok(st.players[0].cash >= 1500 + E.SPONSOR - 100, 'passing Kickoff pays the sponsor check');
st = two();
st = go(st, 0, 'roll', dice(2, 2)); // doubles to 4: Registration Fee
eq([st.players[0].cash, st.phase], [1400, 'roll'], 'the fee is paid, doubles: roll again');
st = go(st, 0, 'roll', dice(3, 3)); // 10: Drill Press
st = go(st, 0, 'skip');
eq(st.phase, 'roll', 'second doubles: again');
st = go(st, 0, 'roll', dice(4, 4)); // third doubles
eq([st.players[0].pos, st.players[0].jail, st.phase], [9, 1, 'end'], 'third doubles: Robot Inspection');
st = go(st, 0, 'end');
st = go(st, 1, 'roll', dice(1, 2));
st = go(st, 1, 'skip');
st = go(st, 1, 'end');
st = go(st, 0, 'roll', dice(1, 2));
eq([st.players[0].pos, st.players[0].jail, st.phase], [9, 2, 'end'], 'no doubles: still in inspection');
st = go(st, 0, 'end');
st = go(go(go(st, 1, 'roll', dice(1, 3)), 1, 'skip'), 1, 'end');
const paid = go(st, 0, 'pay');
eq([paid.players[0].jail, paid.players[0].cash, paid.phase], [0, st.players[0].cash - 50, 'roll'], 'pay 50 to leave, then roll');
ok(E.apply(st, 0, 'pass').error, 'no pass to use');
st = go(st, 0, 'roll', dice(2, 2));
eq([st.players[0].jail, st.players[0].pos], [0, 13], 'doubles: out, and move');
eq(st.phase === 'buy' || st.phase === 'end', true, 'no extra roll after leaving on doubles');
// Disqualified!
st = two();
st.players[0].pos = 22;
st = go(st, 0, 'roll', dice(2, 3));
eq([st.players[0].pos, st.players[0].jail], [9, 1], 'Disqualified! sends you to Robot Inspection');

// ---- paying when short: sell, then out ----
st = two();
st.own[35] = 1;
st.own[33] = 1;
st.own[34] = 1;
st.lvl[35] = 4;
st.lvl[33] = 4;
st.lvl[34] = 4;
st.players[0].cash = 100;
st.own[1] = 0;
st.players[0].pos = 30;
st = go(st, 0, 'roll', dice(2, 3)); // 35: Worlds Stage, 50×45 rent
eq([st.players[0].out, st.phase], [true, 'over'], 'can’t pay: out, and with one left it’s over');
eq(st.over.winner, 1, 'Ben wins');
eq(st.own[1], -1, 'Ava’s spaces go back to the bank');

// ---- trades ----
st = two();
st.own[1] = 0;
st.own[3] = 1;
ok(E.apply(st, 0, 'offer:1:1:3:50').error === undefined, 'a fair offer');
st = go(st, 0, 'offer:1:1:3:50');
ok(st.trade, 'the trade waits');
ok(E.apply(st, 0, 'accept').error, 'you can’t accept your own trade');
ok(E.apply(st, 0, 'offer:1:1:3:0').error, 'one trade at a time');
st = go(st, 1, 'accept');
eq([st.own[1], st.own[3], st.players[0].cash, st.players[1].cash], [1, 0, 1450, 1550], 'swapped, 50 paid');
ok(E.apply(st, 0, 'offer:1:3:5:0').error, 'can’t ask for what they don’t own');
ok(E.apply(st, 0, 'offer:1:::0').error, 'a trade needs a space');
ok(E.apply(st, 0, 'offer:0:3::0').error, 'not with yourself');
ok(E.apply(st, 0, 'offer:1:3::99999').error, 'not more bucks than you have');
st = go(st, 0, 'offer:1:3::0');
st = go(st, 1, 'decline');
eq([st.trade, st.own[3]], [null, 0], 'a no changes nothing');
st.own[1] = 0;
st = go(st, 0, 'up:1');
ok(E.apply(st, 0, 'offer:1:3::0').error, 'no trading a group with upgrades');

// ---- the end: rounds, ties ----
st = E.init([{ name: 'Ava' }, { name: 'Ben' }], { rounds: 1, rng: seeded(3) });
st = go(go(st, 0, 'roll', dice(1, 3)), 0, 'end'); // Registration Fee −100
st = go(st, 1, 'roll', dice(1, 3));
st = go(st, 1, 'end');
eq([st.phase, st.over.how, st.over.winner], ['over', 'rounds', -1], 'same net worth after the last round: a tie');
st = E.init([{ name: 'Ava' }, { name: 'Ben' }], { rounds: 1, rng: seeded(3) });
st = go(go(go(st, 0, 'roll', dice(1, 2)), 0, 'buy'), 0, 'end');
st = go(go(st, 1, 'roll', dice(1, 3)), 1, 'end');
eq([st.over.how, st.over.winner], ['rounds', 0], 'more net worth wins (a space counts at its price)');
ok(E.apply(st, 0, 'roll').error, 'nothing after the end');
// Resign.
st = go(two(), 1, 'resign');
eq([st.phase, st.over.winner], ['over', 0], 'resigning with two players ends it');

// ---- Trotbot plays whole games, never an illegal move ----
let illegal = 0;
let ended = 0;
let maxMoves = 0;
const results = [];
for (let g = 0; g < 24; g++) {
  const n = 2 + (g % 3);
  const rng = seeded(500 + g * 31);
  const seats = Array.from({ length: n }, (_, i) => ({ name: `P${i}`, level: E.LEVELS[(g + i) % 3] }));
  let s = E.init(seats, { rng });
  let k = 0;
  for (; k < 5000 && s.phase !== 'over'; k++) {
    const who = s.turn;
    const mv = E.bot(s, who, seats[who].level, rng);
    const r = E.apply(s, who, mv, { rng });
    if (r.error) {
      illegal++;
      console.log('illegal', mv, r.error, s.phase);
      break;
    }
    s = r.state;
    for (const pl of s.players) if (pl.cash < 0) illegal++;
  }
  maxMoves = Math.max(maxMoves, k);
  if (s.phase === 'over') ended++;
  results.push(s.over?.winner);
  // Firestore-safe: no nested arrays, no undefined.
  const bad = JSON.stringify(s, (key, v) => (v === undefined ? '__undef__' : Array.isArray(v) && v.some(Array.isArray) ? '__nested__' : v));
  if (/__undef__|__nested__/.test(bad)) illegal++;
}
eq(illegal, 0, 'Trotbot never makes an illegal move, nobody goes below 0, the state stays Firestore-safe');
eq(ended, 24, `every game ends (longest ${maxMoves} moves)`);
ok(new Set(results).size > 1, 'different seats win');
// Trotbot answers trades sensibly.
st = two();
st.own[1] = 1;
st.own[3] = 0;
ok(!E.botTakes(st, { from: 0, to: 1, give: [], get: [1], cash: 0 }, 'medium'), 'Trotbot won’t give a space away');
ok(E.botTakes(st, { from: 0, to: 1, give: [3], get: [], cash: 0 }, 'medium'), 'Trotbot takes a gift');
ok(!E.botTakes(st, { from: 0, to: 1, give: [], get: [1], cash: 60 }, 'hard'), 'hard Trotbot won’t complete your group for its price');

// ---- the board’s names ----
const b0 = JSON.parse(JSON.stringify(E.DEFAULT_BOARD));
ok(E.cleanBoard(b0).board, 'the default board is valid');
const b1 = JSON.parse(JSON.stringify(b0));
b1.spaces[1] = '  Zip Tie Jungle 🌴 ';
b1.groups.bin = 'Bits & Bobs';
b1.tip[0] = 'Free donuts! Collect 100.';
const c1 = E.cleanBoard(b1);
eq([c1.board.spaces[1], c1.board.groups.bin, c1.board.tip[0]], ['Zip Tie Jungle 🌴', 'Bits & Bobs', 'Free donuts! Collect 100.'], 'renames are kept (emoji fine, spaces tidied)');
ok(E.cleanBoard({ ...b0, spaces: b0.spaces.map((x, i) => (i === 4 ? '   ' : x)) }).error, 'no empty names');
ok(E.cleanBoard({ ...b0, spaces: b0.spaces.map((x, i) => (i === 4 ? 'x'.repeat(31) : x)) }).error, 'names up to 30');
ok(E.cleanBoard({ ...b0, tip: b0.tip.map((x, i) => (i === 2 ? 'y'.repeat(161) : x)) }).error, 'cards up to 160');
ok(E.cleanBoard({ ...b0, spaces: b0.spaces.slice(1) }).error, 'all 36 spaces');
ok(E.cleanBoard({ ...b0, groups: { ...b0.groups, comp: '' } }).error, 'groups need names');
ok(E.cleanBoard(null).error && E.cleanBoard('x').error, 'junk is refused');
eq(E.cleanBoard({ ...b0, spaces: b0.spaces.map((x, i) => (i === 1 ? 'A\u0000B‮C' : x)) }).board.spaces[1], 'A B C', 'control characters are taken out');
eq(E.boardOf({ junk: 1 }), E.DEFAULT_BOARD, 'a bad saved board falls back to the default');
// A game keeps the names it started with.
const named = E.init([{ name: 'Ava' }, { name: 'Ben' }], { names: c1.board, rng: seeded(4) });
eq(E.nameOf(named, 1), 'Zip Tie Jungle 🌴', 'a game uses the names it started with');
const moved = go(named, 0, 'roll', dice(1, 2));
ok(moved.log.some((l) => l.includes(E.nameOf(named, 3))), 'and its log says them');
// A card's text: the game's own words.
const texts = { tip: c1.board.tip, fault: c1.board.fault };
let cs = two();
const r0 = E.apply(cs, 0, 'roll', { rng: dice(1, 1, 1), texts }); // 2: Mentor Tip, card 0
ok(r0.state.log.some((l) => l.includes('Free donuts!')), 'a drawn card shows the edited words');

// ---- the #arcade card ----
const roster = ['Ava Stone', 'Ben Hale', 'Cal Ruiz', 'Dee Park', 'Eli Moss'];
const now = 1_800_000_000_000;
const start = (me, words, balance = 1000) => A.start('empire', { me, words, roster, balance, now, rng: seeded(7) });
const mv = (r, me, move, extra = {}) => A.move('empire', { pub: { ...r.pub, status: r.pub.status }, secret: r.secret, me, move, balance: 1000, now: now + 1000, rng: seeded(8), ...extra });
eq(start('Ava Stone', ['@Trotbot', '20']).error, 'Parts Empire with Trotbot is just for fun: no bet. Try: /empire bot hard', 'no bet with Trotbot');
ok(start('Ava Stone', ['@Ben', '@Cal', '@Dee', '@Eli']).error, '4 seats at most');
ok(start('Ava Stone', ['@Zed']).error, 'only teammates');
let c = start('Ava Stone', ['bot', 'hard']);
eq([c.pub.status, c.pub.st.players.length, c.pub.st.players[1].name, c.pub.st.players[1].level], ['playing', 2, 'Trotbot', 'hard'], 'you and Trotbot: it starts right away');
eq(c.money, [], 'no coins');
c = start('Ava Stone', ['@Ben', '@Cal', '20']);
eq([c.pub.status, c.pub.invited, c.pub.bet, c.money[0].delta], ['open', ['Ben Hale', 'Cal Ruiz'], 20, -20], 'a lobby with a 20 bet, the host’s held');
eq([...c.mentions], ['Ben Hale', 'Cal Ruiz'], 'invited people are told');
ok(mv(c, 'Ben Hale', 'start').error, 'only the host starts');
ok(mv(c, 'Ava Stone', 'start').error, 'not alone');
ok(mv(c, 'Ava Stone', 'bot:hard').error, 'no Trotbot with a bet');
let j = mv(c, 'Ben Hale', 'join');
eq(j.money, [{ name: 'Ben Hale', delta: -20, entry: null }], 'Ben joins, his bet held');
c = { pub: j.pub, secret: j.secret };
ok(mv(c, 'Ben Hale', 'join').error, 'not twice');
ok(mv(c, 'Cal Ruiz', 'join', { balance: 5 }).error, 'not without the coins');
j = mv(c, 'Cal Ruiz', 'join');
c = { pub: j.pub, secret: j.secret };
j = mv(c, 'Cal Ruiz', 'leave');
eq(j.money, [{ name: 'Cal Ruiz', delta: 20, entry: null }], 'leaving gives the bet back');
j = mv(c, 'Ava Stone', 'start');
c = { pub: j.pub, secret: j.secret };
eq([c.pub.status, c.pub.st.players.map((x) => x.name), c.pub.turn], ['playing', ['Ava Stone', 'Ben Hale', 'Cal Ruiz'], 'Ava Stone'], 'started with three');
ok(mv(c, 'Ben Hale', 'm:roll').error, 'out of turn');
ok(mv(c, 'Eli Moss', 'm:roll').error, 'not a player');
ok(mv(c, 'Ava Stone', 'roll').error, 'moves are m:…');
ok(mv(c, 'Ben Hale', 'claim').error, 'no claim before the time is up');
const late = A.move('empire', { pub: c.pub, secret: c.secret, me: 'Ben Hale', move: 'claim', now: now + A.TIMES.boardTurn + 5000, rng: seeded(9) });
ok(!late.error && late.pub.turn !== 'Ava Stone', 'after the turn time, someone else plays it for her');
eq(late.pub.st.players[0].idle, 1, 'and she’s marked idle once');
// Play it out with everyone making Trotbot’s moves for them.
let g = { pub: c.pub, secret: c.secret };
let t = now + 2000;
let money = [];
for (let k = 0; k < 4000 && g.pub.status === 'playing'; k++) {
  const who = g.pub.turn;
  const seat = g.pub.st.players.findIndex((x) => x.name === who);
  const m = E.bot(g.pub.st, seat, 'medium', seeded(k));
  const r = A.move('empire', { pub: g.pub, secret: g.secret, me: who, move: `m:${m}`, now: (t += 1000), rng: seeded(100 + k) });
  if (r.error) {
    console.log('card move refused', m, r.error);
    break;
  }
  g = { pub: r.pub, secret: r.secret };
  money = money.concat(r.money);
}
eq(g.pub.status, 'done', `the game ends (${g.pub.how})`);
const net = money.reduce((a, x) => a + x.delta, 0);
eq(net, 60, 'the 60 pot (or the three bets back) is paid out exactly');
ok(money.every((x) => x.entry && x.entry.game === 'empire'), 'every result line is a game line');
if (g.pub.winner) eq(money.find((x) => x.name === g.pub.winner).entry.shown, 40, 'the winner is up 40');
const after = A.move('empire', { pub: g.pub, secret: g.secret, me: 'Ben Hale', move: 'm:roll', now: t + 1 });
eq(after.write, false, 'nothing after the end');
// Abandoned: it ends by net worth.
const left = A.move('empire', { pub: c.pub, secret: c.secret, me: '', move: 'peek', now: now + A.TIMES.abandoned + 5000 });
eq([left.pub.status, left.pub.how], ['done', 'timeout'], 'left alone: ends by net worth');
eq(left.money.reduce((a, x) => a + x.delta, 0), 60, 'and pays the pot once');
// Lobby expiry and cancel give every bet back.
const lob = start('Ava Stone', ['@Ben', '10']);
const ex = A.move('empire', { pub: lob.pub, secret: lob.secret, me: '', move: 'peek', now: now + A.TIMES.challenge + 1000 });
eq([ex.pub.how, ex.money], ['expired', [{ name: 'Ava Stone', delta: 10, entry: null }]], 'nobody joined in time: the bet comes back');
ok(mv(lob, 'Ben Hale', 'cancel').error, 'only the host calls it off');
// Trotbot seats added in the lobby play on their own; a trade offered to Trotbot is answered.
let fb = start('Ava Stone', ['@Ben']);
fb = mv(fb, 'Ava Stone', 'bot:easy');
fb = { pub: fb.pub, secret: fb.secret };
fb = mv(fb, 'Ava Stone', 'start');
eq([fb.pub.st.players.length, fb.pub.turn], [2, 'Ava Stone'], 'Ben never joined: Ava and Trotbot play');
const gone = A.move('empire', { pub: fb.pub, secret: fb.secret, me: 'Ava Stone', move: 'resign', now: now + 5000, rng: seeded(11) });
eq([gone.pub.status, gone.pub.winner], ['done', 'Trotbot'], 'resigning against Trotbot ends it');
let tb = start('Ava Stone', ['bot', 'bot']);
tb = A.move('empire', { pub: tb.pub, secret: tb.secret, me: 'Ava Stone', move: 'resign', now: now + 5000, rng: seeded(12) });
eq([tb.pub.status, tb.pub.how], ['done', 'bots'], 'only Trotbots left: it ends by net worth');
done();
