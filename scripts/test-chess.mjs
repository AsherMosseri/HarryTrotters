// Chess (3.11): the rules in functions/shared/chess.js and the #arcade card
// (functions/shared/arcade.js).
// - The move generator: perft counts for the start position (depth 4),
//   "Kiwipete" (3), and the other standard test positions match the known
//   numbers, so castling, en passant, promotion and pins are right.
// - Checkmate, stalemate, too little material, threefold repetition, the
//   50-move rule; notation (SAN) with disambiguation, checks and mates.
// - Illegal moves are refused: into check, through check castling, a pinned
//   piece, a promotion with no piece, junk.
// - Trotbot: always legal, takes a free queen at every level, finds mate in
//   one at medium and hard, answers quickly, and hard beats easy.
// - The card: challenge, accept, moves, turn order, promotion, check, mate,
//   resign, draw offers, timeouts, bets (winner takes both, a draw gives them
//   back), no bet against Trotbot, nobody else can move, a finished game
//   takes no more moves.
// Run: node scripts/test-chess.mjs   (VERBOSE=1 prints every check)
import * as C from '../functions/shared/chess.js';
import * as A from '../functions/shared/arcade.js';
import { rng } from '../src/petgames/hop.js';

let passes = 0;
let failures = 0;
function ok(cond, label) {
  if (cond) {
    passes++;
    if (process.env.VERBOSE) console.log('ok  ', label);
  } else {
    failures++;
    console.log('FAIL', label);
  }
}
const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), `${label} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

// ---------- perft ----------
const PERFT = [
  ['start', C.START_FEN, [20, 400, 8902, 197281]],
  ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['position 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['position 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['position 4 mirrored', 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467]],
  ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['position 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
];
const t0 = Date.now();
for (const [name, fen, counts] of PERFT) {
  const s = C.parseFen(fen);
  ok(!!s, `${name} parses`);
  eq(C.toFen(s), fen, `${name} writes back the same`);
  counts.forEach((n, i) => eq(C.perft(s, i + 1), n, `perft ${name} depth ${i + 1}`));
}
if (process.env.VERBOSE) console.log(`perft in ${Date.now() - t0} ms`);

// ---------- helpers ----------
const S = (fen) => C.parseFen(fen);
const after = (moves, fen) => C.replay(moves, fen);
const legal = (fen) => C.legalMoves(S(fen)).map(C.uciOf).sort();

// ---------- the end of a game ----------
{
  // Fool's mate.
  const g = after(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  eq([g.result.over, g.result.how, g.result.winner], [true, 'mate', 'b'], 'fool’s mate: Black wins by checkmate');
  eq(g.sans, ['f3', 'e5', 'g4', 'Qh4#'], 'its moves written short, with # for mate');
  ok(C.play(['f2f3', 'e7e5', 'g2g4', 'd8h4'], 'e2e4').error, 'no moves after mate');
  // Scholar's mate.
  const sc = after(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
  eq([sc.result.how, sc.result.winner, sc.sans[6]], ['mate', 'w', 'Qxf7#'], 'scholar’s mate: White wins');
  // Stalemate: Black to move, no moves, not in check.
  const st = C.outcome(S('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'));
  eq([st.over, st.how, st.winner], [true, 'stalemate', ''], 'stalemate is a draw');
  // Back-rank mate vs. a check with a way out.
  eq(C.outcome(S('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')).over, false, 'not over before the rook move');
  eq(C.replay(['a1a8'], '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1').result.how, 'mate', 'back-rank mate');
  eq(C.replay(['a1a8'], '6k1/5pp1/8/8/8/8/8/R5K1 w - - 0 1').result.over, false, 'with an escape square it’s only check');
  ok(C.replay(['a1a8'], '6k1/5pp1/8/8/8/8/8/R5K1 w - - 0 1').result.check, 'and it says check');
  // Too little material.
  for (const [fen, want, label] of [
    ['8/8/4k3/8/8/3K4/8/8 w - - 0 1', true, 'kings alone'],
    ['8/8/4k3/8/8/3KB3/8/8 w - - 0 1', true, 'king and bishop'],
    ['8/8/4k3/8/8/3KN3/8/8 w - - 0 1', true, 'king and knight'],
    ['8/8/4kb2/8/8/3KB3/8/8 w - - 0 1', true, 'bishops on the same color'],
    ['8/8/4k1b1/8/8/3KB3/8/8 w - - 0 1', false, 'bishops on different colors'],
    ['8/8/4kn2/8/8/3KN3/8/8 w - - 0 1', false, 'a knight each'],
    ['8/8/4k3/8/8/3KNN2/8/8 w - - 0 1', false, 'two knights'],
    ['8/8/4k3/8/8/3KP3/8/8 w - - 0 1', false, 'a pawn'],
    ['8/8/4k3/8/8/3KR3/8/8 w - - 0 1', false, 'a rook'],
  ])
    eq(C.insufficient(S(fen)), want, `too little material: ${label}`);
  eq(C.outcome(S('8/8/4k3/8/8/3KB3/8/8 b - - 0 1')).how, 'material', 'king and bishop vs king ends it');
  // A capture that leaves too little ends the game.
  eq(C.replay(['e3f4'], '8/8/8/4n3/3K4/4B3/8/7k w - - 0 1').result.over, false, 'still a knight on the board');
  eq(C.replay(['d4e5'], '8/8/8/4n3/3K4/4B3/8/7k w - - 0 1').result.how, 'material', 'taking the last knight: a draw');
  // Threefold repetition: knights out and back, twice.
  const rep = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'];
  eq(after(rep).result.over, false, 'two repetitions: not yet');
  eq(after([...rep, 'f6g8']).result.how, 'repetition', 'the start position a third time: a draw');
  // The 50-move rule: 99 half moves, then one more quiet move.
  eq(C.outcome(S('8/8/4k3/8/8/3KR3/8/8 w - - 99 80')).over, false, '99 half moves: not yet');
  eq(C.replay(['e3e1'], '8/8/4k3/8/8/3KR3/8/8 w - - 99 80').result.how, 'fifty', 'the 100th: a draw');
  eq(C.replay(['e3e1'], '8/8/4k3/8/8/3KR3/8/8 w - - 98 80').result.over, false, 'the 99th: not yet');
  // A pawn move resets the count.
  eq(C.replay(['e2e4'], '8/8/4k3/8/8/3K4/4P3/7R w - - 99 80').result.over, false, 'a pawn move resets it');
  // Mate on the 100th half move is mate.
  eq(C.replay(['a1a8'], '6k1/5ppp/8/8/8/8/8/R5K1 w - - 99 80').result.how, 'mate', 'mate beats the 50-move rule');
}

// ---------- special moves ----------
{
  // Castling both ways, and the rights.
  const c = S('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const ms = C.legalMoves(c).map(C.uciOf);
  ok(ms.includes('e1g1') && ms.includes('e1c1'), 'White can castle both ways');
  const ks = C.replay(['e1g1'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').state;
  eq([ks.b[C.sqIndex('g1')], ks.b[C.sqIndex('f1')], ks.b[C.sqIndex('h1')], ks.castle], ['K', 'R', null, 'kq'], 'O-O moves the rook, and White can’t castle again');
  const qs = C.replay(['e1c1'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  eq([qs.state.b[C.sqIndex('c1')], qs.state.b[C.sqIndex('d1')], qs.state.b[C.sqIndex('a1')], qs.sans[0]], ['K', 'R', null, 'O-O-O'], 'O-O-O moves the rook');
  // Through check, out of check, into check.
  ok(!legal('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1').includes('e1g1'), 'no castling through an attacked square');
  ok(!legal('r3k2r/8/8/8/8/8/8/R3K1rR w KQkq - 0 1').includes('e1g1'), 'no castling with a piece in the way');
  ok(!legal('r3k2r/8/8/8/4r3/8/8/R3K2R w KQkq - 0 1').includes('e1g1'), 'no castling out of check');
  ok(!legal('r3k2r/8/8/8/8/8/6r1/R3K2R w KQkq - 0 1').includes('e1g1'), 'no castling into check');
  ok(legal('r3k2r/8/8/8/8/8/1r6/R3K2R w KQkq - 0 1').includes('e1c1'), 'queen side is fine with only b1 attacked');
  // A rook that moved (or was taken) loses its castle.
  eq(C.replay(['h1h2'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').state.castle, 'Qkq', 'a rook move drops its side');
  eq(C.replay(['a1a8'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').state.castle, 'Kk', 'taking a rook drops both rooks’ sides');
  // En passant: right away only.
  const ep = after(['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  ok(C.legalMoves(ep.state).map(C.uciOf).includes('e5d6'), 'en passant right after the double step');
  const took = C.play(['e2e4', 'a7a6', 'e4e5', 'd7d5'], 'e5d6');
  eq([took.san, took.state.b[C.sqIndex('d5')], took.state.b[C.sqIndex('d6')]], ['exd6', null, 'P'], 'en passant takes the pawn beside it');
  const late = after(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'h2h3', 'h7h6']);
  ok(!C.legalMoves(late.state).map(C.uciOf).includes('e5d6'), 'not a move later');
  // En passant that would open the king's rank is illegal.
  ok(!legal('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1').includes('e5d6'), 'en passant can’t expose the king');
  // Promotion: all four pieces, the piece has to be named.
  const pr = S('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  eq(C.legalMoves(pr).map(C.uciOf).filter((u) => u.startsWith('e7e8')).sort(), ['e7e8b', 'e7e8n', 'e7e8q', 'e7e8r'], 'four promotions');
  ok(!C.findMove(pr, 'e7e8'), 'a promotion with no piece is refused');
  const pq = C.play([], 'e7e8n', '8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  eq([pq.san, pq.state.b[C.sqIndex('e8')]], ['e8=N', 'N'], 'underpromotion to a knight');
  eq(C.play([], 'e7e8q', 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1').san, 'e8=Q+', 'promotion with check');
  // Disambiguation.
  eq(C.play([], 'b1d2', '4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1').san, 'Nbd2', 'two knights: the file');
  eq(C.play([], 'a1a3', '4k3/8/8/8/R7/8/8/R3K3 w - - 0 1').san, 'R1a3', 'two rooks on a file: the rank');
}

// ---------- refused ----------
{
  ok(!C.findMove(S(C.START_FEN), 'e2e5'), 'a pawn can’t go three');
  ok(!C.findMove(S(C.START_FEN), 'e7e5'), 'not Black’s turn');
  ok(!C.findMove(S(C.START_FEN), 'zz'), 'junk');
  ok(!C.findMove(S(C.START_FEN), 'g1g3'), 'a knight moves like a knight');
  ok(!C.findMove(S('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1'), 'e1e2') === false, 'the king can take an undefended rook');
  ok(!C.findMove(S('4k3/8/8/8/8/8/3r4/4K3 w - - 0 1'), 'e1e2'), 'no stepping into check');
  ok(!C.findMove(S('4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1'), 'e2d3'), 'a pinned bishop can’t move off the pin');
  ok(!!C.findMove(S('4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 1'), 'e2e5'), 'a pinned rook can slide along the pin');
  ok(C.play(['e2e4'], 'e2e4').error, 'the same move twice is refused');
  ok(C.replay(['e2e4', 'e2e4']).error, 'a bad history is refused');
}

// ---------- Trotbot ----------
{
  const r = rng(7);
  // A free queen.
  for (const lv of C.BOT_LEVELS) {
    let took = 0;
    for (let i = 0; i < 10; i++) if (C.botMove(S('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1'), lv, r) === 'd2d5') took++;
    ok(took >= (lv === 'easy' ? 6 : 10), `${lv} takes a free queen (${took}/10)`);
  }
  // Mate in one.
  for (const lv of ['medium', 'hard']) eq(C.botMove(S('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'), lv, r), 'a1a8', `${lv} finds mate in one`);
  // Always a legal move, and quickly.
  let worst = 0;
  let bad = 0;
  for (const lv of C.BOT_LEVELS) {
    let moves = [];
    for (let ply = 0; ply < 40; ply++) {
      const g = C.replay(moves);
      if (g.result.over) break;
      const t = Date.now();
      const u = C.botMove(g.state, lv, r);
      worst = Math.max(worst, Date.now() - t);
      if (!C.findMove(g.state, u)) bad++;
      moves = [...moves, u];
    }
  }
  eq(bad, 0, 'Trotbot only plays legal moves');
  ok(worst < 2500, `Trotbot answers quickly (slowest ${worst} ms)`);
  // Hard beats easy most of the time.
  let hardWins = 0;
  for (let game = 0; game < 4; game++) {
    let moves = [];
    const hardIs = game % 2 ? 'b' : 'w';
    let g = C.replay(moves);
    while (!g.result.over && moves.length < 200) {
      moves = [...moves, C.botMove(g.state, g.state.turn === hardIs ? 'hard' : 'easy', r)];
      g = C.replay(moves);
    }
    if (g.result.over && g.result.winner === hardIs) hardWins++;
    else if (!g.result.over) {
      // Unfinished: count material.
      const lead = C.capturedOf(g.state).lead;
      if ((hardIs === 'w' ? lead : -lead) > 3) hardWins++;
    }
  }
  ok(hardWins >= 3, `hard beats easy (${hardWins}/4)`);
  ok(C.botTakesDraw(S('4k3/8/8/8/8/8/8/q3K3 w - - 0 1'), 'w'), 'Trotbot takes a draw when it’s behind');
  ok(!C.botTakesDraw(S('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1'), 'w'), 'but not when it’s ahead');
}

// ---------- the card ----------
{
  const roster = ['Asher Mosseri', 'Leonard Brandt', 'Grace Molina'];
  const a = 'Asher Mosseri';
  const b = 'Leonard Brandt';
  let now = 1_000_000;
  const fixed = () => 0.1; // White for the challenger (random picks it otherwise)
  const start = (words, me = a, balance = 500) => A.start('chess', { me, words, roster, balance, now, rng: fixed });
  const mv = (pub, me, move, extra = {}) => A.move('chess', { pub, secret: {}, me, move, balance: 500, now, rng: fixed, ...extra });

  ok(A.MULTI.includes('chess') && A.CHALLENGES.includes('chess'), 'chess is an arcade challenge');
  ok(start([]).error, 'chess needs someone');
  ok(start(['@Asher']).error, 'not yourself');
  ok(start(['@Trotbot', '10']).error, 'no bet against Trotbot');
  ok(/just for fun/i.test(start(['@Trotbot', '10']).error), 'and it says why');
  ok(start(['@Leonard', '900']).error, 'not more than you have');
  const s1 = start(['@Leonard', '20']);
  eq([s1.pub.status, s1.pub.a, s1.pub.b, s1.pub.bet, s1.pub.white, s1.pub.turn], ['open', a, b, 20, a, a], 'a challenge with a bet');
  eq(s1.money, [{ name: a, delta: -20, entry: null }], 'the bet is held');
  eq(s1.mentions, [b], 'Leonard is mentioned');
  eq(start(['@Leonard', 'black']).pub.white, b, 'the challenger can pick Black');
  eq(A.start('chess', { me: a, words: ['@Leonard'], roster, balance: 0, now, rng: () => 0.9 }).pub.white, b, 'otherwise colors are random');
  // Accept.
  let p = s1.pub;
  ok(mv(p, a, 'm:e2e4').error, 'no moves before Leonard accepts');
  const acc = mv(p, b, 'accept');
  eq([acc.pub.status, acc.money], ['playing', [{ name: b, delta: -20, entry: null }]], 'Leonard accepts and his bet is held');
  p = acc.pub;
  ok(mv(p, b, 'm:e7e5').error, 'White moves first');
  ok(mv(p, 'Grace Molina', 'm:e2e4').error, 'nobody else can move');
  ok(mv(p, a, 'm:e2e5').error, 'an illegal move is refused');
  ok(mv(p, a, 'e2e4').error, 'a move needs its m:');
  // Fool's mate the other way: Asher (White) gets mated.
  for (const [who, u] of [
    [a, 'f2f3'],
    [b, 'e7e5'],
    [a, 'g2g4'],
  ]) {
    const r = mv(p, who, `m:${u}`);
    ok(!r.error, `${who.split(' ')[0]} plays ${u}`);
    p = r.pub;
  }
  eq([p.moves.length, p.turn, p.last], [3, b, { from: 'g2', to: 'g4' }], 'the card keeps the moves, whose turn and the last move');
  const mate = mv(p, b, 'm:d8h4');
  eq([mate.pub.status, mate.pub.winner, mate.pub.how, mate.pub.check], ['done', b, 'mate', true], 'checkmate ends it');
  eq(
    mate.money,
    [
      { name: b, delta: 40, entry: { game: 'chess', icon: A.ICON.chess, label: `Chess: beat ${a} (won 20)`, shown: 20 } },
      { name: a, delta: 0, entry: { game: 'chess', icon: A.ICON.chess, label: `Chess: lost to ${b} (lost 20)`, shown: -20 } },
    ],
    'the winner takes both bets',
  );
  eq(mate.awards || [], [], 'no prize on top: coins only move between the two players');
  eq(mv(mate.pub, a, 'm:e2e4').write, false, 'a finished game takes no more moves');
  eq(mv(mate.pub, a, 'resign').write, false, 'or a resignation');

  // Draw offers.
  let d = mv(start(['@Leonard', '20']).pub, b, 'accept').pub;
  const off = mv(d, a, 'draw');
  eq(off.pub.drawOffer, a, 'Asher offers a draw');
  ok(mv(off.pub, a, 'draw').error || mv(off.pub, a, 'draw').write === false, 'he can’t accept his own offer');
  const agreed = mv(off.pub, b, 'draw');
  eq([agreed.pub.status, agreed.pub.how, agreed.pub.winner], ['done', 'agreed', ''], 'Leonard agrees');
  eq(agreed.money.map((x) => [x.name, x.delta]), [
    [a, 20],
    [b, 20],
  ], 'a draw gives the bets back');
  const no = mv(off.pub, b, 'nodraw');
  eq([no.pub.status, no.pub.drawOffer || null], ['playing', null], 'or turns it down');
  // Your own offer stands when you move; the other player moving turns it down.
  const offA = mv(mv(d, a, 'draw').pub, a, 'm:e2e4').pub;
  eq(offA.drawOffer, a, 'Asher offers and moves: his offer stands');
  eq(mv(offA, b, 'm:e7e5').pub.drawOffer || null, null, 'Leonard plays on: the offer is gone');

  // Resign.
  const res = mv(d, b, 'resign');
  eq([res.pub.status, res.pub.winner, res.pub.how], ['done', a, 'resigned'], 'resigning hands the win over');
  // Timeouts.
  d = mv(start(['@Leonard', '20']).pub, b, 'accept').pub;
  ok(mv(d, b, 'claim').error, 'no claiming early');
  ok(mv(d, a, 'claim').error, 'no claiming on your own turn');
  now += A.TIMES.chessTurn + 1000;
  const cl = mv(d, b, 'claim');
  eq([cl.pub.winner, cl.pub.how], [b, 'timeout'], 'after the move timer, the other player can claim the win');
  eq(mv(d, b, 'peek').write, false, 'a peek before the game is abandoned does nothing');
  now += A.TIMES.abandoned;
  const ab = mv(d, '', 'peek');
  eq([ab.pub.status, ab.pub.winner, ab.pub.how], ['done', b, 'timeout'], 'left for good: whoever’s turn it was loses');
  now = 1_000_000;

  // Promotion on the card needs the piece.
  const promo = { ...d, moves: [], fen: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1', start: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1' };
  ok(mv(promo, a, 'm:e7e8').error, 'a promotion needs its piece');
  eq(mv(promo, a, 'm:e7e8q').pub.fen.split(' ')[0], '4Q3/8/8/8/8/8/k7/4K3', 'promoted to a queen');

  // Trotbot.
  const bot = start(['@Trotbot', 'easy']);
  eq([bot.pub.status, bot.pub.b, bot.pub.level, bot.pub.bet, bot.money], ['playing', A.BOT, 'easy', 0, []], 'a game against Trotbot starts right away, no bet');
  let bp = bot.pub;
  const r1 = mv(bp, a, 'm:e2e4');
  eq([r1.pub.moves.length, r1.pub.turn], [2, a], 'Trotbot answers right away');
  const botBlack = A.start('chess', { me: a, words: ['@Trotbot', 'black'], roster, balance: 0, now, rng: fixed });
  eq([botBlack.pub.white, botBlack.pub.moves.length, botBlack.pub.turn], [A.BOT, 1, a], 'with Trotbot as White, it moves first');
  eq(A.start('chess', { me: a, words: ['@Trotbot'], roster, balance: 0, now, rng: fixed }).pub.level, 'medium', 'medium unless you say');
  // Play to the end against easy with the hard bot's moves: never a coin.
  bp = mv(A.start('chess', { me: a, words: ['@Trotbot', 'easy', 'white'], roster, balance: 0, now, rng: rng(3) }).pub, a, 'm:e2e4', { rng: rng(3) }).pub;
  let guard = 0;
  const r = rng(11);
  while (bp.status === 'playing' && guard++ < 150) {
    const g = C.replay(bp.moves, bp.start || C.START_FEN);
    const out = mv(bp, a, `m:${C.botMove(g.state, 'hard', r)}`, { rng: r });
    ok(!out.error, 'a move against Trotbot');
    if (out.error) break;
    eq(out.money, [], 'no coins in a Trotbot game');
    bp = out.pub;
  }
  ok(bp.status === 'done' || bp.moves.length > 100, `the game against Trotbot ends (${bp.how || 'still going'} ${bp.winner || ''})`);
  // Trotbot and draws.
  const bd = mv(bot.pub, a, 'draw');
  ok(bd.pub.status === 'playing' && !bd.pub.drawOffer, 'Trotbot turns down a draw at the start');
}

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
