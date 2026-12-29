// Small Arcade rules fixed before the 4.0 launch: the start sheet remembers
// who you play with, Send invite waits for a name, Dice and Coin flip offer a
// teammate up front, a Trotbot game says what it pays, bets get number keys,
// and a turn clock never shows more than its turn.
import { checks } from './assert.mjs';
import * as A from '../functions/shared/arcadeHome.js';
import * as fun from '../functions/shared/funGames.js';
import { TIMES, turnLeft } from '../functions/shared/arcade.js';

const { eq, ok, done } = checks();
const SAM = 'Sam Lee';
const roster = ['Ada Park', SAM, 'Kai Moon'];
const S = (name, args = '') => A.sheetFor(name, args, roster);

// ---------- it remembers ----------
const afterChess = A.rememberSheet({}, { ...S('chess'), who: 'bot', level: 'hard' });
eq(A.withLast(S('checkers'), afterChess, roster).who, 'bot', 'Trotbot in Chess: Checkers starts on Trotbot');
eq(A.withLast(S('checkers'), afterChess, roster).level, 'hard', 'and on the same level');
eq(A.withLast(S('connect4'), afterChess, roster).level, '', 'a game with no levels gets none');
eq(A.withLast(S('tictactoe'), {}, roster), S('tictactoe'), 'nothing remembered: the sheet as it always was');
const afterSam = A.rememberSheet(afterChess, { ...S('reversi'), who: 'person', person: SAM });
eq([A.withLast(S('chess'), afterSam, roster).who, A.withLast(S('chess'), afterSam, roster).person], ['person', SAM], 'a teammate: the next game offers them again');
eq(A.withLast(S('battle'), afterSam, roster).person, SAM, 'a game only teammates play too');
eq(A.withLast({ ...S('chess') }, afterSam, ['Ada Park']).person, '', 'someone who left the team isn’t offered');
eq(A.withLast(S('chess'), A.rememberSheet(afterSam, { ...S('chess'), who: 'bot', level: 'easy' }), roster).who, 'bot', 'the newest choice wins');
eq(A.withLast(S('tetris'), afterChess, roster).who, 'solo', 'Tetris still starts alone after a board game');
const afterTetris = A.rememberSheet(afterChess, { ...S('tetris'), who: 'bot', level: 'insane' });
eq([A.withLast(S('minesweep'), afterTetris, roster).who, A.withLast(S('minesweep'), afterTetris, roster).level], ['bot', 'insane'], 'Minesweeper remembers from Tetris');
eq(A.withLast(S('chess'), afterTetris, roster).level, 'hard', 'and Chess keeps its own level (it has no Insane)');
eq(A.withLast(S('trivia'), afterChess, roster), S('trivia'), 'Trivia has nobody to pick');
eq(A.withLast(S('chess'), afterSam, roster).bet, '', 'a bet is never remembered');
eq(A.withLast(S('slots'), afterSam, roster), S('slots'), 'nor is anything in the casino');
eq(A.withLast(S('chess'), { who: 7, levels: 'x', person: {} }, roster), S('chess'), 'junk in the browser changes nothing');

// ---------- Send invite ----------
eq(A.needsPick(S('chess')), true, 'nobody picked: Send invite waits');
eq(A.needsPick({ ...S('chess'), person: SAM }), false, 'picked: it’s ready');
eq(A.needsPick({ ...S('chess'), who: 'bot' }), false, 'Trotbot needs no pick');
eq(A.needsPick(S('challenge')), true, 'a challenge needs a teammate');
eq(A.needsPick(S('empire')), true, 'so does Parts Empire with teammates');
eq(A.needsPick({ ...S('empire'), who: 'anyone' }), false, 'but not open to anyone');
eq(A.needsPick(S('tetris')), false, 'nor Tetris alone');
eq(A.needsPick(S('slots')), false, 'nor Slots');
eq(A.sendsInvite(S('chess')), true, 'chess with a teammate: Send invite');
eq(A.sendsInvite({ ...S('chess'), who: 'bot' }), false, 'chess with Trotbot: Start, there’s nobody to invite');
eq(A.sendsInvite(S('challenge')), true, 'a challenge: Send invite');
eq(A.sendsInvite(S('empire')), true, 'Parts Empire with teammates: Send invite');
eq(A.sendsInvite({ ...S('empire'), who: 'anyone' }), false, 'open to anyone: Start, as before');
for (const g of A.GAMES.filter((x) => x.who.includes('bot'))) eq(A.sendsInvite({ ...S(g.id), who: 'bot' }), false, `${g.id} with Trotbot: Start`);
eq(A.sendsInvite(S('slots')), false, 'Slots: Start');

// ---------- Dice and Coin flip with a teammate ----------
const flip = { ...S('coinflip'), bet: '15', call: 'tails' };
const dare = A.playWith(flip, 'person');
eq([dare.game, dare.kind, dare.call, dare.bet, dare.from], ['challenge', 'coinflip', 'tails', '15', 'coinflip'], 'Coin flip with a teammate is the challenge, same call and bet');
eq(A.argsFor({ ...dare, person: SAM }).args, ['@Sam Lee', 'coinflip', 'tails', '15'], 'and runs as the same command');
const back = A.playWith(dare, 'solo');
eq([back.game, back.call, back.bet], ['coinflip', 'tails', '15'], 'back to playing alone keeps both');
eq(A.playWith(S('dice'), 'person').kind, 'dice', 'Dice is a dice challenge');
eq(A.playWithWho(S('dice')), 'solo', 'Dice starts on Just me');
eq(A.playWithWho(dare), 'person', 'and shows A teammate after');
eq(A.playWithWho(S('challenge')), '', 'the Challenge tile has no such choice');
eq(A.playWithWho(S('slots')), '', 'nor has Slots');

// ---------- what beating Trotbot pays ----------
const pays = (s) => A.botPayLine(s);
eq(pays({ game: 'tetris', who: 'bot', level: 'insane' }), 'No bet against Trotbot. Beating it pays 6 coins, unless you’re out of game coins for today.', 'Tetris, Insane');
eq(pays({ game: 'tetris', who: 'bot', level: 'easy' }), 'No bet against Trotbot. Beating it pays 1 coin, unless you’re out of game coins for today.', 'Tetris, Easy');
eq(pays({ game: 'minesweep', who: 'bot', level: 'medium', board: 'expert' }), 'No bet against Trotbot. Beating it pays 7 coins, unless you’re out of game coins for today.', 'Minesweeper counts the board');
eq(pays({ game: 'minesweep', who: 'bot', level: 'easy', board: 'beginner' }), 'No bet against Trotbot, and no coins on this board and level.', 'and says when it’s nothing');
eq(pays({ game: 'battleship', who: 'bot' }), 'No bet against Trotbot. Sinking its whole fleet pays 2 coins, unless you’re out of game coins for today.', 'Battleship pays for sinking Trotbot’s fleet (arcade.js BATTLESHIP_PRIZE)');
eq(pays({ game: 'chess', who: 'bot', level: 'hard' }), 'Games with Trotbot are just for fun: no bet.', 'a board game pays nothing, as before');
for (const level of fun.BOT_LEVELS || Object.keys(fun.BOT_LEVEL)) {
  const s = { game: 'tetris', mode: 'bot', botLevel: level };
  ok(pays({ game: 'tetris', who: 'bot', level }).includes(` ${fun.coinsFor(s, {}, true)} coin`), `${level}: the words match what the server pays`);
  for (const board of ['beginner', 'intermediate', 'expert']) {
    const n = fun.coinsFor({ game: 'minesweep', mode: 'bot', botLevel: level, level: board, opts: { level: board } }, {}, true);
    const line = pays({ game: 'minesweep', who: 'bot', level, board });
    ok(n ? line.includes(` ${n} coin`) : line.includes('no coins'), `Minesweeper ${board}, ${level}: the same`);
  }
}

// ---------- the bet box's keyboard ----------
eq(A.betKeys(''), 'numeric', 'an empty bet box: number keys');
eq(A.betKeys('25'), 'numeric', 'a number: number keys');
eq(A.betKeys('half'), 'text', 'a typed "half" keeps letters to fix it with');
eq(A.betKeys('2k'), 'text', 'and so does 2k');

// ---------- the turn clock ----------
eq(turnLeft(1000, TIMES.turn, 1000), TIMES.turn, 'a move just made: the whole turn');
eq(turnLeft(1400, TIMES.turn, 1000), TIMES.turn, 'the server a little ahead of this device: never 3:01');
eq(turnLeft(1000, TIMES.chessTurn, 61000), TIMES.chessTurn - 60000, 'a minute in');
ok(turnLeft(1000, TIMES.turn, 1000 + TIMES.turn + 5) < 0, 'and past the end it says so');
done();
