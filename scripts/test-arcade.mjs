// The Arcade (4.0, functions/shared/arcadeHome.js): a game command typed
// anywhere → its start sheet (every game), the sheet → the same command words
// back, the Lounge's filter, the home's lists, the share checks (the server's
// and demo mode's), old links into the Arcade, and the header's numbers.
// Run: node scripts/test-arcade.mjs
import * as casino from '../functions/shared/casino.js';
import { checks } from './assert.mjs';
import * as A from '../functions/shared/arcadeHome.js';
import { AWARD_CAPS } from '../functions/shared/coins.js';
import { CASINO, ECONOMY } from '../functions/shared/casino.js';
import { MULTI } from '../functions/shared/arcade.js';

const { eq, ok, done } = checks();
const R = ['Owen Parker', 'Grace Molina', 'Lucas Hart', 'Priya Mehta'];
const ME = 'Lucas Hart';
const NOW = Date.UTC(2026, 11, 14, 18, 0);

// ---------- the catalog ----------
eq(new Set(A.GAMES.map((x) => x.id)).size, A.GAMES.length, 'no game is listed twice');
const shelves = A.SHELVES.map(([k]) => k);
ok(
  A.GAMES.every((x) => shelves.includes(x.shelf)),
  'every game is on a shelf',
);
ok(
  A.GAMES.every((x) => x.name && x.line && x.line.length <= 70),
  'every game has a name and a short line',
);
eq(A.SHEET_COMMANDS, A.GAMES.map((x) => x.id), 'every game is a start-sheet command');
ok(
  CASINO.every((c) => A.SHEET_COMMANDS.includes(c)),
  'every casino game has a sheet',
);
ok(
  MULTI.filter((c) => !['tourney'].includes(c)).every((c) => A.SHEET_COMMANDS.includes(c)),
  'every game card kind has a sheet',
);
ok(!A.SHEET_COMMANDS.some((c) => ECONOMY.includes(c)), 'coin commands are not games');
eq(A.GAME_BY_ID.battleship.shelf, 'board', 'Battleship is on the Board games shelf');
eq(A.GAME_BY_ID.battle.feature, 'petBattles', 'pet battles follow their switch');

// ---------- a typed command → the Arcade ----------
for (const name of A.SHEET_COMMANDS) {
  const r = A.arcadeCommand(name, '', R);
  eq(r?.sheet?.game, name, `/${name} opens its start sheet`);
  const back = A.argsFor(r.sheet);
  ok(!!back.args !== !!back.error, `/${name} with nothing typed: either words or one thing to fill in`);
  if (back.args) ok(back.args.length <= 6, `/${name}: at most 6 words (play reads 6)`);
}
eq(A.arcadeCommand('games', '', R), { route: { tab: 'home' } }, '/games opens the Arcade');
eq(A.arcadeCommand('tournament', '', R), { route: { tab: 'home', tourneys: true } }, '/tournament opens the Arcade at the tournaments');
eq(A.arcadeCommand('tetris', 'tournament abc123', R), null, 'the market’s /tetris tournament still opens the game');
eq(A.arcadeCommand('minesweep', 'tournament abc123', R), null, 'and /minesweep tournament');
for (const c of ECONOMY) eq(A.arcadeCommand(c, '', R), { economy: c }, `/${c} runs, and its result shows in the Arcade`);
for (const c of ['give', 'balance', 'leaderboard', 'loan', 'poll', 'remind', 'shrug', 'nope']) eq(A.arcadeCommand(c, 'x', R), null, `/${c} runs as before`);

// What was typed fills the sheet in.
const sheet = (n, a) => A.sheetFor(n, a, R);
const pick = (s, keys) => Object.fromEntries(keys.map((k) => [k, s[k]]));
eq(pick(sheet('slots', '20'), ['bet']), { bet: '20' }, '/slots 20');
eq(pick(sheet('slots', 'half'), ['bet']), { bet: 'half' }, '/slots half keeps the word');
eq(pick(sheet('coinflip', '10 tails'), ['bet', 'call']), { bet: '10', call: 'tails' }, '/coinflip 10 tails');
eq(pick(sheet('roulette', '5 17'), ['spot', 'number']), { spot: 'number', number: '17' }, '/roulette 5 17');
eq(pick(sheet('roulette', '5 green'), ['spot', 'number']), { spot: 'number', number: '0' }, '/roulette 5 green is 0');
eq(pick(sheet('roulette', '5 odd'), ['spot']), { spot: 'odd' }, '/roulette 5 odd');
eq(pick(sheet('mines', '10 5'), ['bombs']), { bombs: '5' }, '/mines 10 5');
eq(pick(sheet('mines', '10 99'), ['bombs']), { bombs: '20' }, '/mines 10 99 is at most 20 bombs');
eq(pick(sheet('lottery', '3'), ['bet']), { bet: '3' }, '/lottery 3 tickets');
eq(pick(sheet('jackpot', 'lots'), ['bet']), { bet: '' }, '/jackpot lots: the sheet asks');
eq(pick(sheet('chess', '@Owen black 20'), ['who', 'person', 'color', 'bet']), { who: 'person', person: 'Owen Parker', color: 'black', bet: '20' }, '/chess @Owen black 20');
eq(pick(sheet('chess', 'bot hard'), ['who', 'level']), { who: 'bot', level: 'hard' }, '/chess bot hard');
eq(pick(sheet('chess', 'bot'), ['who', 'level']), { who: 'bot', level: 'medium' }, '/chess bot: Medium');
eq(pick(sheet('checkers', '@Grace red 5'), ['person', 'side', 'bet']), { person: 'Grace Molina', side: '0', bet: '5' }, '/checkers @Grace red 5');
eq(pick(sheet('backgammon', '@Owen white'), ['person', 'side']), { person: 'Owen Parker', side: '0' }, '/backgammon @Owen white');
eq(pick(sheet('morris', 'bot hard'), ['who', 'level']), { who: 'bot', level: 'hard' }, '/morris bot hard');
eq(pick(sheet('battleship', '@Grace hitagain 10'), ['person', 'mode', 'bet']), { person: 'Grace Molina', mode: 'hitagain', bet: '10' }, '/battleship @Grace hitagain 10');
eq(pick(sheet('tetris', '@Owen 15'), ['who', 'person', 'bet']), { who: 'person', person: 'Owen Parker', bet: '15' }, '/tetris @Owen 15 is a race');
eq(pick(sheet('tetris', 'bot insane'), ['who', 'level']), { who: 'bot', level: 'insane' }, '/tetris bot insane');
eq(pick(sheet('tetris', 'sprint'), ['who', 'mode']), { who: 'solo', mode: 'sprint' }, '/tetris sprint, alone');
eq(pick(sheet('minesweep', 'expert'), ['who', 'board']), { who: 'solo', board: 'expert' }, '/minesweep expert, alone');
eq(pick(sheet('minesweep', 'bot hard expert'), ['who', 'level', 'board']), { who: 'bot', level: 'hard', board: 'expert' }, '/minesweep bot hard expert');
eq(pick(sheet('empire', '@Owen @Grace 10'), ['who', 'people', 'bet']), { who: 'people', people: ['Owen Parker', 'Grace Molina'], bet: '10' }, '/empire @Owen @Grace 10');
eq(pick(sheet('empire', 'bot easy'), ['who', 'level']), { who: 'bot', level: 'easy' }, '/empire bot easy');
eq(pick(sheet('challenge', '@Owen dice 10'), ['person', 'kind', 'bet']), { person: 'Owen Parker', kind: 'dice', bet: '10' }, '/challenge @Owen dice 10');
eq(pick(sheet('challenge', '@Owen coinflip tails 10'), ['kind', 'call']), { kind: 'coinflip', call: 'tails' }, '/challenge @Owen coinflip tails 10');
eq(pick(sheet('heist', '25'), ['who', 'bet']), { who: 'anyone', bet: '25' }, '/heist 25');
eq(pick(sheet('battle', '@Owen'), ['person']), { person: 'Owen Parker' }, '/battle @Owen');
eq(pick(sheet('connect4', '@Priya 3'), ['person', 'bet']), { person: 'Priya Mehta', bet: '3' }, '/connect4 @Priya 3');
eq(pick(sheet('duel', '@Nobody Here'), ['who', 'person']), { who: 'person', person: '' }, 'someone not on the team: the sheet asks who');
eq(sheet('nope', '1'), null, 'not a game: no sheet');

// The sheet gives back the words someone would type.
const args = (n, a) => A.argsFor(sheet(n, a));
eq(args('chess', '@Owen black 20'), { args: ['@Owen Parker', 'black', '20'] }, 'chess: the person, the color, the bet');
eq(args('chess', 'bot hard'), { args: ['@Trotbot', 'hard'] }, 'chess against Trotbot');
eq(args('checkers', '@Grace red 5'), { args: ['@Grace Molina', 'dark', '5'] }, 'checkers: the side as its word');
eq(args('tetris', 'bot insane'), { args: ['bot', 'insane'] }, 'tetris against Trotbot');
eq(args('minesweep', '@Grace intermediate 5'), { args: ['@Grace Molina', 'intermediate', '5'] }, 'a minesweeper race');
eq(args('empire', '@Owen @Grace 10'), { args: ['@Owen Parker', '@Grace Molina', '10'] }, 'empire with two teammates');
eq(args('challenge', '@Owen coinflip tails 10'), { args: ['@Owen Parker', 'coinflip', 'tails', '10'] }, 'a challenge');
eq(args('roulette', '5 green'), { args: ['5', '0'] }, 'roulette on 0');
eq(args('trivia', ''), { args: [] }, 'trivia needs nothing');
eq(A.argsFor({ ...sheet('chess', 'bot'), bet: '10' }), { error: 'Games with Trotbot are just for fun: no bet.' }, 'no bet against Trotbot');
eq(A.argsFor({ ...sheet('rps', 'bot'), bet: '5' }), { args: ['@Trotbot', '5'] }, 'except rock paper scissors, as before');
eq(A.argsFor(sheet('chess', '')).error, 'Pick a teammate, or play Trotbot.', 'a two-player game needs someone');
eq(A.argsFor(sheet('challenge', '10')).error, 'Pick a teammate.', 'a challenge needs a teammate');
eq(A.argsFor(sheet('slots', '')).error, 'How much do you want to bet?', 'slots needs a bet');
eq(A.argsFor({ ...sheet('roulette', '5'), spot: 'number', number: '40' }).error, 'Pick a number from 0 to 36.', 'roulette number 0 to 36');
eq(A.argsFor({ game: 'nope' }).error, 'Which game?', 'not a game');
// Round trip: what was typed → sheet → words → sheet is the same sheet.
const typed = [
  ['slots', '20'],
  ['dice', '5'],
  ['coinflip', '10 tails'],
  ['roulette', '5 17'],
  ['roulette', '5 odd'],
  ['blackjack', '50'],
  ['crash', '10'],
  ['mines', '10 5'],
  ['highlow', '8'],
  ['lottery', '3'],
  ['jackpot', '2'],
  ['chess', '@Owen black 20'],
  ['chess', 'bot hard'],
  ['checkers', '@Grace red 5'],
  ['reversi', '@Owen'],
  ['dots', 'bot easy'],
  ['mancala', '@Priya 4'],
  ['fiveinrow', 'bot'],
  ['backgammon', '@Owen white'],
  ['morris', 'bot hard'],
  ['connect4', '@Priya 3'],
  ['tictactoe', 'bot'],
  ['battleship', '@Grace hitagain 10'],
  ['empire', '@Owen @Grace 10'],
  ['empire', 'bot easy'],
  ['rps', '@Owen 2'],
  ['duel', '@Lucas'],
  ['trivia', ''],
  ['hangman', ''],
  ['typerace', ''],
  ['heist', '25'],
  ['challenge', '@Owen dice 10'],
  ['tetris', '@Owen 15'],
  ['tetris', 'bot insane'],
  ['tetris', 'sprint'],
  ['minesweep', 'expert'],
  ['minesweep', 'bot hard expert'],
  ['minesweep', '@Grace intermediate 5'],
  ['battle', '@Owen 5'],
];
eq(new Set(typed.map(([n]) => n)), new Set(A.SHEET_COMMANDS), 'the round trip covers every game');
for (const [n, a] of typed) {
  const s = sheet(n, a);
  const w = A.argsFor(s);
  ok(!!w.args, `/${n} ${a}: the sheet starts it`);
  if (!w.args) continue;
  const again = A.sheetFor(n, w.args.join(' '), R);
  eq(again, s, `/${n} ${a}: the sheet’s words read back the same`);
}
// Tetris and Minesweeper alone or against Trotbot open the game screen.
eq(A.sheetRuns(sheet('tetris', 'sprint')), false, 'Tetris alone opens the game');
eq(A.sheetRuns(sheet('tetris', '@Owen')), true, 'a Tetris race is a card');
eq(A.funLaunch(sheet('tetris', 'bot insane')), { game: 'tetris', mode: 'bot', botLevel: 'insane' }, 'Tetris against Trotbot');
eq(A.funLaunch(sheet('minesweep', 'expert')), { game: 'minesweep', mode: 'solo', level: 'expert' }, 'Minesweeper alone');

// ---------- the Lounge ----------
const say = (text, extra = {}) => ({ id: `m${Math.random()}`, by: 'Owen Parker', text, at: NOW, ...extra });
const card = (name, cmd = {}, extra = {}) => say('', { bot: true, cmd: { name, ...cmd }, ...extra });
// A win at the coin limit pays nothing over the bet: still a win, not a push.
{
  const won = (more) => ({ id: 'w1', by: 'Ada', at: 1, cmd: { name: 'dice', status: 'done', bet: 10, payout: 10, net: 0, game: { you: [6, 5], house: [1, 2] }, ...more } });
  eq(A.resultOf(won({ capped: true }), 'Ada').line, 'won on Dice, but hit the coin limit', 'a win at the coin limit says so');
  eq(A.resultOf(won({ capped: true }), 'Ada').win, false, 'its look and what counts as a win stay as they were (words only)');
  eq(A.resultOf(won({}), 'Ada').line, 'got the bet back on Dice', 'a real tie still gives the bet back');
  eq(A.resultOf(won({ capped: true, net: 4 }), 'Ada').line, 'won 4 on Dice', 'a win the limit only cut shows what it paid');
  eq([casino.limitWin({ net: 0, capped: true }), casino.limitWin({ net: 0 }), casino.limitWin({ net: 4, capped: true }), casino.limitWin({ net: -4 })], [true, false, false, false], 'which cards say it');
  eq([casino.limitWinText(true), casino.limitWinText(false)], ['You won, but you’re at the coin limit', 'Won, but they’re at the coin limit'], 'the card’s words, for you and for people watching');
}
// Bought tickets (the Arcade's Lottery and Jackpot sheets): good news, in words that make sense outside chat.
{
  // Team time (Eastern), whatever this device's clock says. December 2026: the 25th is a Friday.
  const at = (d, h, m = 0) => Date.UTC(2026, 11, d, h + 5, m);
  const T = casino.ticketLines;
  eq(T({ mine: 2, drawAt: at(25, 18) }, at(22, 12)), { title: 'You have 2 tickets', body: 'Draw is Friday.' }, 'the lottery: how many, and when');
  eq(T({ mine: 1, drawAt: at(25, 18) }, at(22, 12)).title, 'You have 1 ticket', 'just one');
  eq(T({ mine: 3, drawAt: at(25, 18) }, at(25, 9)).body, 'Draw is today at 6 PM.', 'on the day: the time');
  eq(T({ mine: 3, drawAt: at(25, 18, 30) }, at(24, 23)).body, 'Draw is tomorrow at 6:30 PM.', 'the day before');
  eq(T({ mine: 3, drawAt: at(25, 18) }, at(18, 19)).body, 'Draw is next Friday.', 'bought just after a draw: the next one');
  eq(T({}, at(18, 19)), { title: 'Your tickets are in', body: '' }, 'an answer without the numbers still says it worked');
}
// Games can push the talk out of #arcade's newest page: the Lounge goes back
// for it by itself, and says what it's doing (it used to be blank).
{
  const L = (o) => A.loungeState({ loaded: true, shown: 0, more: true, pages: 0, failed: false, ...o });
  eq(L({ loaded: false }), 'loading', 'nothing here yet: loading, not empty');
  eq(L({}), 'fetch', 'a page of only games: get the page before it');
  eq(L({ shown: A.LOUNGE_FEW - 1 }), 'fetch', 'one or two messages: a bit more');
  eq(L({ shown: A.LOUNGE_FEW }), 'shown', 'enough to read: stop');
  eq(L({ more: false }), 'empty', 'the very beginning and no messages: empty');
  eq(L({ more: false, shown: 1 }), 'shown', 'the very beginning with one message: that’s all of them');
  eq(L({ pages: A.LOUNGE_PAGES }), 'quiet', 'a long way back and nothing: stop reading, and say so');
  eq(L({ pages: A.LOUNGE_PAGES, shown: 1 }), 'shown', 'a long way back with one: show it');
  eq(L({ failed: true }), 'failed', 'a page that wouldn’t load: say so (the button tries again)');
  eq(L({ failed: true, shown: 2 }), 'shown', 'and never over messages that did load');
}
eq(A.loungeShows(say('who’s up for checkers?')), true, 'people talking: in the Lounge');
eq(A.loungeShows(say('', { photo: { url: 'x' } })), true, 'a photo: in the Lounge');
eq(A.loungeShows(card('share', { key: 'result-x' })), true, 'a shared win: in the Lounge');
eq(A.loungeShows(card('jackpot', { draw: true })), true, 'the jackpot draw: in the Lounge');
for (const n of [...CASINO, ...ECONOMY, ...MULTI, 'tourney']) {
  if (n === 'share') continue;
  eq(A.loungeShows(card(n, { status: 'done' })), false, `a raw /${n} card: not in the Lounge (it's in the Arcade's lists)`);
}
eq(A.loungeShows(card('poll', { q: 'x' })), true, 'other cards (a poll): in the Lounge');
eq([A.loungeShows(null), A.loungeShows('x'), A.loungeShows(undefined)], [false, false, false], 'not a message: not shown');
eq(A.loungeShows({ text: 'x', cmd: 'slots' }), true, 'a cmd that isn’t a card is just a message');

// ---------- the home's lists ----------
const chessTurn = card('chess', { status: 'playing', game: { a: ME, b: 'Owen Parker', turn: ME, lastAt: NOW - 5000 } }, { id: 'c1', at: NOW - 60000 });
const chessTheirs = card('chess', { status: 'playing', game: { a: ME, b: 'Owen Parker', turn: 'Owen Parker', lastAt: NOW - 1000 } }, { id: 'c2', at: NOW - 60000 });
const invite = card('connect4', { status: 'open', game: { a: 'Grace Molina', b: ME, bet: 10, expiresAt: NOW + 60000 } }, { id: 'c3', at: NOW - 2000 });
const bj = say('', { id: 'c4', by: ME, cmd: { name: 'blackjack', status: 'playing', bet: 10 }, at: NOW - 3000 });
const trivia = card('trivia', { status: 'open', game: {} }, { id: 'c5', at: NOW - 4000 });
const othersGame = card('reversi', { status: 'playing', game: { a: 'Owen Parker', b: 'Grace Molina', turn: 'Owen Parker' } }, { id: 'c6', at: NOW - 7000 });
const slotsWin = say('', { id: 'c7', by: ME, cmd: { name: 'slots', status: 'done', bet: 10, net: 240 }, at: NOW - 8000 });
const tourney = card('tourney', { status: 'signup', game: { name: 'Friday Chess', status: 'signup' } }, { id: 't1', at: NOW - 9000 });
const gone = { ...chessTurn, id: 'c8', deleted: true };
const all = [chessTurn, chessTheirs, invite, bj, trivia, othersGame, slotsWin, tourney, gone];
eq(
  A.waitingOn(all, ME).map((w) => [w.m.id, w.why]),
  [
    ['c3', 'invite'],
    ['c4', 'finish'],
    ['c1', 'turn'],
  ],
  'Waiting on you: an invite, a blackjack hand to finish, my move (newest first; deleted left out)',
);
eq(A.waitingOn(all, ME)[0].until, NOW + 60000, 'an invite says when it runs out');
eq(
  A.liveNow(all, ME).map((l) => [l.m.id, l.kind]),
  [
    ['c2', 'mine'],
    ['c5', 'join'],
    ['c6', 'watch'],
  ],
  'Live now: my game on their move, trivia to join, others’ games to watch',
);
// The waiting pile: only games with a teammate count in the red number; games
// against Trotbot and your own casino games are one Continue row, one a game.
{
  const bot = (name, id, at, game = {}) => card(name, { status: 'playing', game: { a: ME, b: 'Trotbot', turn: ME, lastAt: at, ...game } }, { id, at });
  const pile = [
    bot('chess', 'b1', NOW - 1000),
    bot('chess', 'b2', NOW - 9000),
    bot('checkers', 'b3', NOW - 500),
    bot('duel', 'b4', NOW - 400),
    card('empire', { status: 'playing', game: { seats: [{ name: ME }, { name: 'Trotbot' }, { name: 'Trotbot 2', bot: true }], turn: ME, lastAt: NOW - 300 } }, { id: 'b5', at: NOW - 300 }),
    card('empire', { status: 'playing', game: { seats: [{ name: ME }, { name: 'Trotbot' }, { name: 'Owen Parker' }], turn: ME, lastAt: NOW - 200 } }, { id: 'e1', at: NOW - 200 }),
    ...all,
  ];
  const { team, solo } = A.splitWaiting(A.waitingOn(pile, ME), ME);
  eq(team.map((w) => w.m.id), ['e1', 'c3', 'c1'], 'teammates’ games: the red number counts these three, newest first');
  eq(
    solo.map((w) => [w.game, w.m.id, w.n]),
    [
      ['empire', 'b5', 1],
      ['duel', 'b4', 1],
      ['checkers', 'b3', 1],
      ['chess', 'b1', 2],
      ['blackjack', 'c4', 1],
    ],
    'Continue: Trotbot’s games and an unfinished hand, one a game (the newest), with how many',
  );
  eq(A.splitWaiting(A.waitingOn(pile.slice(0, 5), ME), ME).team.length, 0, 'only Trotbot games: nothing counts');
  eq(A.splitWaiting([], ME), { team: [], solo: [] }, 'nothing waiting');
}
// Play again on a finished game: its players, and anyone for the free games the
// whole team plays (their cards don't list players, so nobody ever got it).
{
  const over = (name, game) => card(name, { status: 'done', game }, { id: `o-${name}`, at: NOW, by: 'Owen Parker' });
  for (const [name, game] of [['hangman', { word: 'GEAR', misses: 6 }], ['trivia', { q: '?', tried: { [ME]: 1 }, answer: 2 }], ['typerace', { results: [{ name: 'Owen Parker', ms: 9000 }] }]]) {
    eq(A.canReplay(over(name, game), ME), true, `${name}: Play again, whoever started it`);
    eq(A.isPlayer(over(name, game), ME), false, `${name}: still not on the card as a player (sharing and the lists don’t change)`);
  }
  eq(A.canReplay(over('chess', { a: ME, b: 'Trotbot' }), ME), true, 'chess: a player gets it');
  eq(A.canReplay(over('chess', { a: 'Owen Parker', b: 'Trotbot' }), ME), false, 'chess: someone watching doesn’t');
  eq(A.canReplay(over('heist', { crew: ['Owen Parker'], bet: 10 }), ME), false, 'a heist takes a bet: only its crew');
}
eq(A.waitingOn(all, 'Grace Molina').length, 0, 'Grace’s own invite isn’t waiting on her');
eq(A.tourneysOf(all).map((m) => m.id), ['t1'], 'tournaments');
eq(
  A.recentOf(all, ME).map((r) => r.m.id),
  ['c7'],
  'Recent: finished games only',
);
eq(A.resultOf(slotsWin, ME).line, 'won 240 on Slots', 'a result in one line');
eq(A.resultOf(bj, ME), null, 'a hand still going has no result');
const beat = card('chess', { status: 'done', game: { a: ME, b: 'Owen Parker', winner: 'Owen Parker', bet: 20 } }, { id: 'c9' });
eq(A.resultOf(beat, ME).line, 'lost to Owen at Chess', 'my loss, from my side');
eq(A.resultOf(beat, 'Owen Parker').line, 'beat Lucas at Chess and won 40', 'his win, from his');
eq(A.resultOf(beat, 'Grace Molina').who, 'Owen Parker', 'someone watching sees the winner');
const declined = card('chess', { status: 'done', game: { a: ME, b: 'Owen Parker', how: 'declined' } });
eq(A.resultOf(declined, ME), null, 'a declined game has nothing to say');

// ---------- sharing (the server's checks) ----------
const share = (kind, src, me = ME) => A.shareFrom(kind, src, me);
const mine = share('result', { m: slotsWin });
eq(mine.key, 'result-c7', 'a result: one per game');
eq(mine.card.line, 'Lucas won 240 on Slots', 'said plainly, by first name');
eq([mine.card.button, mine.card.open], ['Play', 'arcade:play/slots'], 'its button opens the game’s sheet');
eq(share('result', { m: bj }).error, 'That game isn’t over yet.', 'not a game still going');
eq(share('result', { m: slotsWin }, 'Owen Parker').error, 'Only the people who played can share it.', 'not someone else’s result');
eq(share('result', { m: beat }, ME).card.line, 'Lucas lost to Owen at Chess', 'a loss can be shared too');
eq(share('result', { m: beat }, 'Grace Molina').error, 'Only the people who played can share it.', 'not a game I watched');
eq(share('result', { m: null }).error, 'That game is gone.', 'a game that is gone');
eq(share('result', { m: declined }).error, 'That one has nothing to share.', 'a declined game');
const myInvite = card('chess', { status: 'open', game: { a: ME, b: 'Owen Parker', bet: 10 } }, { id: 'i1' });
eq(share('invite', { m: myInvite }).card.open, 'arcade:game/i1', 'my invite opens the game');
eq(share('invite', { m: myInvite }, 'Owen Parker').error, 'Share your own invites.', 'not someone else’s invite');
eq(share('invite', { m: chessTurn }).error, 'That game already started.', 'not a game that started');
eq(share('invite', { m: slotsWin }).error, 'That game is gone.', 'a casino card is not an invite');
const t = share('tourney', { m: tourney });
eq([t.key, t.card.line, t.card.button], ['tourney-t1-signup', 'Friday Chess: sign up now', 'Sign up'], 'a tournament signing up');
const tDone = card('tourney', { status: 'done', game: { name: 'Friday Chess', status: 'done', winner: 'Grace Molina', second: 'Owen Parker' } }, { id: 't1' });
eq(share('tourney', { m: tDone }).card.line, 'Friday Chess: Grace won, Owen second', 'and when it’s done (a new key: one share per stage)');
eq(share('tourney', { m: say('x') }).error, 'That tournament is gone.', 'not a tournament');
const sess = { person: ME, game: 'tetris', done: true, mode: 'marathon' };
eq(share('fun', { s: sess, id: 'f1', line: '12,400 points' }).card.line, 'Lucas: Tetris, 12,400 points', 'a Tetris game');
eq(share('fun', { s: { ...sess, person: 'Owen Parker' }, id: 'f1' }).error, 'Share your own games.', 'not someone else’s');
eq(share('fun', { s: { ...sess, done: false }, id: 'f1' }).error, 'That game can’t be shared.', 'not one still going');
eq(share('fun', { s: { ...sess, problem: 'paste' }, id: 'f1' }).error, 'That game can’t be shared.', 'not one with a problem');
eq(share('fun', { s: { ...sess, mode: 'race' }, id: 'f1' }).error, 'That one’s already on its card.', 'a race is on its card');
const best = A.petBestOf({ stack: { hard: { best: 31 } } }, 'stack', 'hard');
eq(best, { game: 'stack', mode: 'hard', value: 31, name: 'Pet Stack', text: '31 high' }, 'a Pet Stack best');
eq(share('pet', { best }).card.line, 'Lucas’s best in Pet Stack (hard): 31 high', 'a pet best');
eq(share('pet', { best: { ...best, value: 0 } }).error, 'No best score there yet.', 'no best yet');
const week = { mon: '2026-12-14', rows: [{ name: 'Owen Parker', net: 180 }, { name: ME, net: -40 }] };
eq(share('week', { week }).error, 'You need to be up this week to have a place.', 'down 40: no place to share');
const upWeek = { ...week, rows: week.rows.map((r) => (r.net < 0 ? { ...r, net: 40 } : r)) };
eq(share('week', { week: upWeek }).card.line, 'Lucas is #2 on this week’s casino board (+40)', 'my place this week');
eq(share('week', { week: upWeek }).key, 'week-2026-12-14-2', 'one share per place per week');
eq(share('week', { week }, 'Priya Mehta').error, 'You aren’t on this week’s board yet.', 'not on the board');
eq(share('nope', { m: slotsWin }).error, 'That can’t be shared.', 'not a kind of share');
eq(share('result', { m: slotsWin }, '').error, 'That can’t be shared.', 'nobody signed in');

// The card: it says what happened and moves no coins.
const msg = A.shareMessage({ card: mine.card, key: mine.key, me: ME, uid: 'u1', at: NOW, note: '  who’s   next?  ' });
eq([msg.cmd.name, msg.cmd.key, msg.four, msg.text, msg.cmd.note], ['share', 'result-c7', true, 'who’s next?', 'who’s next?'], 'a 4.0 card with the note');
ok(!('bet' in msg.cmd) && !('game' in msg.cmd && typeof msg.cmd.game === 'object') && !('status' in msg.cmd), 'no game state and no bet on the card');
eq(A.shareMessage({ card: mine.card, key: mine.key, me: ME, at: NOW }).text, 'Lucas won 240 on Slots', 'no note: the line');
eq(A.shareMessage({ card: mine.card, key: mine.key, me: ME, at: NOW, note: 'x'.repeat(500) }).cmd.note.length, A.SHARE_TEXT_MAX, 'a note is at most 160 characters');
eq(A.resultOf(msg, ME), null, 'a share card is not a result itself');
eq(A.loungeShows(msg), true, 'the Lounge shows it');
eq(A.recentOf([msg], ME).map((r) => r.kind), ['share'], 'Recent shows it as a share');

// Where it can go, and its id (the same thing, the same place: the same message).
eq(A.sharePlace('arcade'), { channel: 'arcade', col: 'channels/arcade/messages' }, 'the Lounge');
eq(A.sharePlace('general').col, 'channels/general/messages', 'another channel');
eq(A.sharePlace('dm:abc-def'), { dm: 'abc-def', col: 'dms/abc-def/messages' }, 'a DM');
eq([A.sharePlace('announcements'), A.sharePlace('lab-log')], [null, null], 'not #announcements or #lab-log');
eq([A.sharePlace('../x'), A.sharePlace('a/b'), A.sharePlace(''), A.sharePlace(7), A.sharePlace('dm:'), A.sharePlace('dm:a/b')], [null, null, null, null, null, null], 'nothing that isn’t a place');
eq(A.shareMsgId('result-c7', 'u1'), 'share-result-c7-u1', 'the id');
eq(A.shareMsgId('result-c7', 'u1'), A.shareMsgId('result-c7', 'u1'), 'the same every time (a second tap finds it)');
ok(A.shareMsgId('x'.repeat(300), 'u1').length <= 140, 'never too long');
eq(A.shareKeyOf('result', 'a/b..c d'), 'result-abcd', 'a key has no path characters');

// ---------- old links ----------
eq(A.arcadeRoute('games'), { tab: 'home', notify: false }, 'the games page → the Arcade');
eq(A.arcadeRoute('chat:arcade'), { tab: 'home', notify: true }, '#arcade (a notification) → the Arcade, at what’s waiting');
eq(A.arcadeRoute('view:games'), { tab: 'home', notify: false }, 'view:games');
eq(A.arcadeRoute('arcade:lounge'), { tab: 'lounge' }, 'the Lounge');
eq(A.arcadeRoute('arcade:game/c1'), { tab: 'home', game: 'c1' }, 'a game');
eq(A.arcadeRoute('arcade:play/chess'), { tab: 'home', sheet: 'chess' }, 'a game’s start sheet');
eq(A.arcadeRoute('arcade:play/nope'), { tab: 'home' }, 'not a game: just the Arcade');
eq(A.arcadeRoute('arcade:pet/hop'), { tab: 'home', pet: 'hop' }, 'a pet game');
eq(A.arcadeRoute('arcade:week'), { tab: 'home', week: true }, 'this week’s board');
eq(A.arcadeRoute('arcade:tourney/t1'), { tab: 'home', tourney: 't1' }, 'a tournament');
eq([A.arcadeRoute('chat:general'), A.arcadeRoute('tasks'), A.arcadeRoute(null), A.arcadeRoute('arcade:game/../x')], [null, null, null, null], 'other links go where they always went');
eq([A.arcadeRoute('games', false), A.arcadeRoute('chat:arcade', false), A.arcadeRoute('arcade:lounge', false)], [null, null, null], 'without 4.0: nothing changes');

// ---------- the header ----------
const day = '2026-12-14';
const ledger = [
  { type: 'award', source: 'game', day, person: ME, amount: 8 },
  { type: 'award', source: 'game', day, person: ME, amount: 30, base: 5 },
  { type: 'award', source: 'game', day: '2026-12-13', person: ME, amount: 10 },
  { type: 'award', source: 'game', day, person: 'Owen Parker', amount: 10 },
  { type: 'award', source: 'task', day, person: ME, amount: 10 },
  null,
];
eq(A.gameLimitLeft(ledger, ME, day), AWARD_CAPS.game - 13, 'today’s game limit left: my game awards today (their base)');
eq(A.gameLimitLeft([{ type: 'award', source: 'game', day, person: ME, amount: 9999 }], ME, day), 0, 'never below 0');
const cd = { work: 3600000, beg: 600000, rob: 7200000 };
const b = A.coinButtons({ daily: { day: '2026-12-13', streak: 4 }, cooldowns: { beg: NOW - 60000 } }, { day, yesterday: '2026-12-13', now: NOW, onShift: false, cooldown: cd });
eq([b.daily.ready, b.daily.streak], [true, 5], 'Daily: ready, the streak goes on');
eq([b.work.ready, b.work.onShift], [false, false], 'Work: only on shift');
eq([b.beg.ready, b.beg.wait], [false, 540000], 'Beg: 9 minutes left');
eq(b.rob.ready, true, 'Rob: ready');
const b2 = A.coinButtons({ daily: { day, streak: 2 } }, { day, yesterday: '2026-12-13', now: NOW, onShift: true, cooldown: cd });
eq([b2.daily.ready, b2.daily.done, b2.daily.streak, b2.work.ready], [false, true, 2, true], 'Daily done today; Work ready on shift');
eq(A.coinButtons({ daily: { day: '2026-12-01', streak: 9 } }, { day, yesterday: '2026-12-13', now: NOW, cooldown: cd }).daily.streak, 1, 'a missed day starts the streak over');
eq(A.ROB_ODDS.chance, 35, 'Rob’s odds, said before you try');

// ---------- pet bests ----------
const pd = { hop: 42, hopBy: { hard: { best: 17 } }, catch: { normal: { best: 12400 } }, inf: { stack: { best: 60 } }, stack: { normal: { best: 0 } } };
eq(A.petBestOf(pd, 'hop'), { game: 'hop', mode: 'normal', value: 42, name: 'Pet Hop', text: '42' }, 'Pet Hop');
eq(A.petBestOf(pd, 'hop', 'hard').value, 17, 'Pet Hop on hard');
eq(A.petBestOf(pd, 'catch').text, '12,400', 'Pet Catch');
eq(A.petBestOf(pd, 'stack', 'infinite').value, 60, 'Infinite');
eq([A.petBestOf(pd, 'stack'), A.petBestOf(pd, 'jam'), A.petBestOf(pd, 'hop', 'weird'), A.petBestOf(null, 'hop')], [null, null, null, null], 'no best, a game without one, or no doc');
eq(A.petBests(pd).map((x) => `${x.game}/${x.mode}`), ['hop/normal', 'hop/hard', 'stack/infinite', 'catch/normal'], 'every best to share');
eq(A.petBestOf({ hop: Infinity }, 'hop'), null, 'not a real number: nothing');

done();
