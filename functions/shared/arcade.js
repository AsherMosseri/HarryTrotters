// Multiplayer games in #arcade: challenges (rock paper scissors, tic-tac-toe,
// connect four, duel), and games for whoever's around (trivia, hangman, type
// race, heist). Same shape as casino.js: no Firebase in here, the server's play
// function runs it (and keeps answers, words, and picks where phones can't
// read them); demo mode runs the same code locally.
//
// start(game, ctx) and move(game, ctx) return { error } or
//   { pub, secret, money, mentions }
// pub goes on the chat message (pub.status 'done' ends the game), secret is
// kept hidden, and money is [{ name, delta, entry, extra }]: coins in or out of
// someone's bank (casino.bankAfter). Bets are taken when you join and paid
// out at the end. Trotbot can be challenged too: the house plays (and pays).

import { MINUTE, parseBet } from './casino.js';
import * as bs from './battleship.js';
import { GAVE_UP, RACE_COUNTDOWN, RACE_PRIZE, rank, raceLimit } from './funGames.js';
import { LEVELS } from './minesweeper.js';
import * as challenge from './challenge.js';
import * as battles from './battles.js';
import * as chess from './chess.js';
import { BOARDS, BOARD_GAMES, BOARD_ICON, BOARD_LABEL, LEVELS as BOARD_LEVELS } from './boards.js';
import { secureRandom } from './rng.js';
import * as empire from './empire.js';
import { holdEntry } from './casino.js';
import { RULES_V4, capWin, cappedText } from './coins.js';
import { coinsText } from './coinText.js';

export const MULTI = ['rps', 'tictactoe', 'connect4', 'duel', 'trivia', 'hangman', 'typerace', 'heist', 'battleship', 'tetris', 'minesweep', 'challenge', 'battle', 'chess', ...BOARD_GAMES, 'empire'];
export const CHALLENGES = ['rps', 'tictactoe', 'connect4', 'duel', 'battleship', 'tetris', 'minesweep', 'chess', ...BOARD_GAMES];
export { BOARD_GAMES };
// Tetris and Minesweeper races: both play the same pieces or board on their
// own screens; the card keeps score (funGame sends in each verified result).
export const RACES = ['tetris', 'minesweep'];
export const BOT = 'Trotbot';
export const ICON = {
  rps: '✊',
  tictactoe: '⭕',
  connect4: '🔴',
  duel: '🤠',
  trivia: '🧠',
  hangman: '🪢',
  typerace: '⌨️',
  heist: '💰',
  battleship: '🚢',
  tetris: '🧱',
  minesweep: '💣',
  challenge: '🎲',
  battle: battles.ICON,
  chess: '♟️',
  ...BOARD_ICON,
  empire: '🏭',
  tourney: '🏆',
};
export const LABEL = {
  rps: 'Rock paper scissors',
  tictactoe: 'Tic-tac-toe',
  connect4: 'Connect four',
  duel: 'Duel',
  trivia: 'Trivia',
  hangman: 'Hangman',
  typerace: 'Type race',
  heist: 'Heist',
  battleship: 'Battleship',
  tetris: 'Tetris race',
  minesweep: 'Minesweeper race',
  challenge: 'Challenge',
  battle: battles.LABEL,
  chess: 'Chess',
  ...BOARD_LABEL,
  empire: 'Parts Empire',
  tourney: 'Tournament',
};
// Coins for winning Battleship (the 'game' award, capped per day).
export const BATTLESHIP_PRIZE = { bot: 2, person: 3 };
export const TIMES = {
  challenge: 10 * MINUTE, // to accept
  turn: 3 * MINUTE, // before the other player can claim the win
  trivia: 30000,
  heist: 60000,
  countdown: 5000, // before a type race starts
  race: 90000,
  afterFirst: 15000, // a type race ends this long after someone finishes
  duelIdle: 30000, // nobody shot: bets back
  duelGone: 15000, // against Trotbot, no shot ever came: it wins (long enough for one still on its way)
  cooldown: MINUTE, // between starting trivia / hangman / type races
  abandoned: 30 * MINUTE, // a board game nobody touches ends: whoever's turn it was loses
  placing: 5 * MINUTE, // to place your Battleship fleet
  chessTurn: 10 * MINUTE, // a chess move: then the other player can claim the win
  boardTurn: 10 * MINUTE, // the same for the other board games (checkers, reversi…)
};
export const TRIVIA_PRIZE = 8;
// Trivia, hangman, and type races are free to play. What they pay are
// awards (source 'game'), so they share the 20-a-day game limit with the
// other games and /daily (AWARD_CAPS in coins.js).

const rint = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
const pickOf = (rng, list) => list[Math.floor(rng() * list.length)];
const shuffle = (rng, list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// How long is left of a turn, for the clock on the card. Never more than the
// whole turn: the move's time is the server's, a little ahead of a device
// that hasn't matched its clock yet, and the card said 3:01.
export const turnLeft = (lastAt, span, now) => Math.min(span, (lastAt || 0) + span - now);
export const isLive = (status) => status && status !== 'done';

// "@Leonard Brandt 20", "leonard 20", "trotbot" → { them, betWord }
export function parseChallenge(words, roster) {
  const list = [...words];
  const betWord = list.length && parseBet(list[list.length - 1], 1) != null ? list.pop() : '';
  const text = list.join(' ').replace(/@/g, '').trim().toLowerCase();
  if (!text) return { them: null, betWord };
  if (text === 'trotbot' || text === 'bot') return { them: BOT, betWord };
  const them =
    [...roster].sort((a, b) => b.length - a.length).find((n) => text.includes(n.toLowerCase())) ||
    roster.find((n) => n.toLowerCase().split(' ')[0] === text.split(' ')[0]) ||
    roster.find((n) => n.toLowerCase().startsWith(text)) ||
    null;
  return { them, betWord };
}

// Battleship's two rule sets, picked by whoever challenges (and fixed for the
// game): classic, one shot each in turn; or hit again, where a hit (or a
// sink) keeps your turn and a miss passes it.
export const BS_MODES = {
  classic: { label: 'Classic', rules: 'One shot each, turn by turn' },
  hitagain: { label: 'Hit again', rules: 'A hit keeps your turn; a miss passes it' },
};
// The rule words in a challenge ("hitagain", "hit-again", "hit again",
// "classic"), and the words left for the person and the bet.
export function battleshipMode(words) {
  const low = words.map((w) => String(w).toLowerCase());
  const rest = [];
  let mode = 'classic';
  for (let k = 0; k < words.length; k++) {
    const w = low[k].replace(/[^a-z]/g, '');
    if (w === 'hitagain' || w === 'again' || w === 'extra') mode = 'hitagain';
    else if (w === 'hit' && low[k + 1]?.replace(/[^a-z]/g, '') === 'again') {
      mode = 'hitagain';
      k++;
    } else if (w === 'classic') mode = 'classic';
    else rest.push(words[k]);
  }
  return { mode, rest };
}

// ---------- money ----------

const entry = (game, label, shown) => ({ game, icon: ICON[game], label: `${LABEL[game]}: ${label}`, shown });
const take = (name, amount) => (amount && name !== BOT ? [{ name, delta: -amount, entry: null }] : []);
const refund = (name, amount) => (amount && name !== BOT ? [{ name, delta: amount, entry: null }] : []);

// The history line for one of a game's coin moves (casino.bankAfter): a bet
// taken is held under the game's card id until the game's end replaces it
// with the result; a bet given back (declined, cancelled, nobody came) ends
// it at 0. A move with no coins (a cooldown) has no line. conv: the result's
// line names its card ('conv/id'), for the owner's Reverse in coin history.
export function moneyLine(x, game, id, conv = '') {
  const card = conv ? { card: `${conv}/${id}` } : {};
  if (x.entry) return { ...x.entry, settles: id, ...card };
  if (x.delta < 0) return holdEntry(ICON[game] || '🎲', LABEL[game] || 'Game', -x.delta, id);
  if (x.delta > 0) return { icon: ICON[game] || '🎲', label: `${LABEL[game] || 'Game'}: bet back`, shown: 0, settles: id, ...card };
  return null;
}

// Wins near the ceiling (coins.js MAX_BALANCE). Each payout in `money` that
// would put its person over a googol is cut so they end there: their
// balance before the game is what they have now plus the stake coming back
// to them (delta − shown: a bet that was held). What's cut isn't paid to
// anyone, so a pot can lose coins here but never make them. balances:
// { name: balance now, before this money }, for everyone with a win in it
// (anyone left out isn't checked). Money for the same person later in the
// list counts what came before it. Returns { money, capped: { name: net } }.
// rulesOf(name): each person's coin rules (their own ceiling).
export function capMoney(money = [], balances = {}, rulesOf = () => RULES_V4) {
  const have = { ...balances };
  const capped = {};
  const out = money.map((x) => {
    let y = x;
    const shown = x.entry?.shown;
    if (shown > 0 && x.delta > 0 && typeof have[x.name] === 'number') {
      const held = x.delta - shown;
      const rules = rulesOf(x.name) || RULES_V4;
      const net = capWin(shown, have[x.name] + held, rules);
      if (net < shown) {
        const prefix = String(x.entry.label || '').split(':')[0] || 'Game';
        y = { ...x, delta: held + net, entry: { ...x.entry, shown: net, label: `${prefix}: won ${net}${cappedText(rules)}` } };
        capped[x.name] = net;
      }
    }
    if (typeof have[x.name] === 'number') have[x.name] += y.delta;
    return y;
  });
  return { money: out, capped };
}

// A challenge's bets: the winner gets both; a tie gives both back.
function settle(game, p, winner) {
  const bet = p.bet || 0;
  if (!bet) return [];
  const other = (n) => (n === p.a ? p.b : p.a);
  if (!winner)
    return [p.a, p.b].filter((n) => n !== BOT).map((n) => ({ name: n, delta: bet, entry: entry(game, `tie with ${other(n)}`, 0) }));
  const loser = other(winner);
  return [
    ...(winner === BOT ? [] : [{ name: winner, delta: 2 * bet, entry: entry(game, `beat ${loser} (won ${bet})`, bet) }]),
    ...(loser === BOT ? [] : [{ name: loser, delta: 0, entry: entry(game, `lost to ${winner} (lost ${bet})`, -bet) }]),
  ];
}

// ---------- the boards ----------

const TTT_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
export function tttWinner(board) {
  for (const l of TTT_LINES) if (board[l[0]] !== '.' && l.every((i) => board[i] === board[l[0]])) return { mark: board[l[0]], line: l };
  return null;
}
const put = (board, i, mark) => board.slice(0, i) + mark + board.slice(i + 1);

// Trotbot at tic-tac-toe: wins if it can, blocks if it must, and slips up
// now and then (so it can be beaten).
function tttBot(board, rng) {
  const free = [...board].map((c, i) => (c === '.' ? i : -1)).filter((i) => i >= 0);
  const winsWith = (mark) => free.find((i) => tttWinner(put(board, i, mark)));
  if (rng() < 0.2) return pickOf(rng, free);
  const w = winsWith('O');
  if (w != null) return w;
  const b = winsWith('X');
  if (b != null) return b;
  if (board[4] === '.') return 4;
  const corners = [0, 2, 6, 8].filter((i) => board[i] === '.');
  return corners.length ? pickOf(rng, corners) : pickOf(rng, free);
}

export const C4_COLS = 7;
export const C4_ROWS = 6;
// The row a piece dropped in column col lands on (-1 if it's full).
export const c4Drop = (board, col) => {
  for (let r = C4_ROWS - 1; r >= 0; r--) if (board[r * C4_COLS + col] === '.') return r;
  return -1;
};
export function c4Winner(board) {
  const at = (r, c) => (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS ? board[r * C4_COLS + c] : '');
  for (let r = 0; r < C4_ROWS; r++)
    for (let c = 0; c < C4_COLS; c++) {
      const m = at(r, c);
      if (m === '.') continue;
      for (const [dr, dc] of [
        [0, 1],
        [1, 0],
        [1, 1],
        [1, -1],
      ]) {
        const line = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]);
        if (line.every(([y, x]) => at(y, x) === m)) return { mark: m, line: line.map(([y, x]) => y * C4_COLS + x) };
      }
    }
  return null;
}
const c4Put = (board, col, mark) => {
  const r = c4Drop(board, col);
  return r < 0 ? null : put(board, r * C4_COLS + col, mark);
};
function c4Bot(board, rng) {
  const cols = [...Array(C4_COLS).keys()].filter((c) => c4Drop(board, c) >= 0);
  const winsWith = (b, mark) => cols.find((c) => c4Drop(b, c) >= 0 && c4Winner(c4Put(b, c, mark)));
  if (rng() < 0.15) return pickOf(rng, cols);
  const w = winsWith(board, 'Y');
  if (w != null) return w;
  const b = winsWith(board, 'R');
  if (b != null) return b;
  // Don't set up their win; lean toward the middle.
  const safe = cols.filter((c) => {
    const after = c4Put(board, c, 'Y');
    return !cols.some((d) => c4Drop(after, d) >= 0 && c4Winner(c4Put(after, d, 'R')));
  });
  const from = safe.length ? safe : cols;
  const weight = (c) => 4 - Math.abs(3 - c);
  const total = from.reduce((t, c) => t + weight(c), 0);
  let r = rng() * total;
  return from.find((c) => (r -= weight(c)) < 0) ?? from[0];
}

export const RPS = { rock: '🪨', paper: '📄', scissors: '✂️' };
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

// ---------- content ----------

// Trivia questions and hangman words come in with start()'s `content`: the
// server's come from Firestore's quizBanks (functions/bankStore.js; never in
// the app), demo mode's from src/data/demoStore.js.

export const SENTENCES = [
  'The robot fits in the sizing box if everyone breathes in at the same time.',
  'Charge the batteries before the match, not during the match.',
  'Measure twice, cut once, and then measure again because someone moved the ruler.',
  'Our autonomous worked perfectly every time until the judges were watching.',
  'Zip ties are temporary until the end of the season, which makes them permanent.',
  'Gracious professionalism means helping the team that just beat you fix their arm.',
  'The intake picked up three game pieces and one very confused volunteer.',
  'Somebody please label the wires before we forget which motor is which.',
  'If the code compiles on the first try, something is definitely wrong.',
  'We had a great match until the battery fell out in the last ten seconds.',
  'Strafing sideways looks cool, but driving straight is also an option.',
  'The drive coach yelled left so the driver turned right with full confidence.',
  'Every screw on this robot is either too long, too short, or missing.',
  'The engineering portfolio is due tomorrow and we have one page and a cover.',
  'Never trust an encoder that has not been reset since last Tuesday.',
  'Hot glue is not a structural material, no matter what the freshman says.',
  'Our robot has seven motors, four servos, and one very tired Control Hub.',
  'The field reset crew deserves a medal and possibly a nap.',
  'Please stop calling the linear slide the robot noodle during inspection.',
  'The best way to fix a bug is to explain it to a rubber duck out loud.',
  'We are not lost, we are taking a scenic route through the pit.',
  'Robot inspection passed on the first try and nobody knows how.',
  'The gear ratio is wrong, but at least it is consistently wrong.',
  'Bring snacks to the queue because the queue is longer than the match.',
  'The robot is ready, the code is ready, and the driver is in the bathroom.',
  'Tighten the set screws now so you do not have to tighten them in the pit.',
  'A good alliance partner shares batteries, snacks, and moral support.',
  'Our mascot is a horse wearing safety glasses, and we are proud of it.',
  'The Harry Trotters do not walk to the field, they trot with purpose.',
  'Practice driving every day so the match feels like just another practice.',
];

const HEIST_WIN = [
  'The crew slipped into the parts room, grabbed the good motors, and walked out whistling.',
  'Someone distracted the mentor with a question about gear ratios. It worked.',
  'They cracked the snack cabinet in under a minute. Legendary.',
  'The vault was just a toolbox. They took the whole thing.',
  'Nobody noticed. Nobody ever checks the bottom drawer.',
];
const HEIST_LOSE = [
  'The alarm went off. It was the robot. It always beeps at the worst time.',
  'Someone tripped over the extension cord. Everyone heard it.',
  'The mentor was waiting inside the parts room. With a clipboard.',
  'The getaway robot drove straight into the wall. Auto was not tuned.',
  'They took a selfie during the heist. The flash gave them away.',
];

const normalize = (s) =>
  String(s || '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
// A whole-word answer with its spaces left out: PITCREW is PIT CREW.
const unspaced = (s) => s.replace(/ /g, '');
const maskOf = (word, guessed) => [...word].map((ch) => (ch === ' ' || guessed.includes(ch) ? ch : '')).join('|');
const cooldownLeft = (bank, game, now) => Math.max(0, (bank.cooldowns?.[game] || 0) + TIMES.cooldown - now);

// ---------- starting ----------

// ctx: { me, words, roster, balance, bank, now, rng, content }. content:
// { trivia, words }, the questions and hangman words to pick from.
export function start(
  game,
  { me, words = [], roster = [], balance = 0, bank = {}, now = Date.now(), rng = secureRandom, content = {}, peer = null, hasOpen = false, myPets = [], coinsOff = false },
) {
  // A coin flip or dice roll for the same bet, head to head (challenge.js).
  if (game === 'challenge') return challenge.start({ me, words, roster, balance, bank, now, peer, hasOpen });
  // A pet battle (battles.js): peer and myPets carry the pets, as the server found them.
  if (game === 'battle') return battles.start({ me, words, roster, balance, bank, now, peer, myPets, hasOpen, coinsOff });
  if (CHALLENGES.includes(game)) {
    // A Minesweeper race's board size: "/minesweep @Leonard expert 10".
    const level = game === 'minesweep' ? words.map((w) => w.toLowerCase()).find((w) => LEVELS[w]) || 'beginner' : '';
    // Battleship's rules, picked by the challenger: "/battleship @Leonard 10 hitagain".
    const bsRules = game === 'battleship' ? battleshipMode(words) : null;
    // Chess: a color and Trotbot's level: "/chess @Leonard black 10", "/chess @Trotbot hard".
    const chOpts = game === 'chess' ? chessWords(words) : BOARDS[game] ? boardWords(game, words) : null;
    const rest = level ? words.filter((w) => w.toLowerCase() !== level) : bsRules ? bsRules.rest : chOpts ? chOpts.rest : words;
    const { them, betWord } = parseChallenge(rest, roster);
    if (!them) return { error: `Challenge who? Try: /${game} @name 20${RACES.includes(game) ? '' : ' (or @Trotbot)'}` };
    if (them === me) return { error: 'You can’t challenge yourself.' };
    if (them === BOT && RACES.includes(game)) return { error: `Race Trotbot from the game screen: type /${game} and pick Trotbot.` };
    const bet = betWord ? parseBet(betWord, balance) : 0;
    if (bet == null || bet < 0) return { error: 'That’s not a bet.' };
    // Games against Trotbot are just for fun: no coins either way. Only rock
    // paper scissors (Trotbot's pick is made at the start, pure chance) takes a
    // bet; a game of skill or timing against Trotbot could be won every time.
    if (game === 'chess' && them === BOT && bet > 0) return { error: 'Chess with Trotbot is just for fun: no bet. Try: /chess @Trotbot hard' };
    if (BOARDS[game] && them === BOT && bet > 0) return { error: `${LABEL[game]} with Trotbot is just for fun: no bet. Try: /${game} @Trotbot hard` };
    if (them === BOT && bet > 0 && game !== 'rps') return { error: `${LABEL[game] || 'This game'} with Trotbot is just for fun: no bet. Try: /${game} @Trotbot` };
    if (bet > balance) return { error: `You only have ${coinsText(balance)} coins.` };
    const bot = them === BOT;
    const p = { a: me, b: them, bet, at: now, expiresAt: now + TIMES.challenge, status: bot ? 'playing' : 'open', lastAt: now };
    const secret = {};
    if (game === 'rps') {
      p.picked = bot ? [BOT] : [];
      secret.picks = bot ? { [BOT]: pickOf(rng, Object.keys(RPS)) } : {};
    }
    if (game === 'tictactoe') Object.assign(p, { board: '.........', turn: me });
    if (game === 'connect4') Object.assign(p, { board: '.'.repeat(C4_COLS * C4_ROWS), turn: me });
    if (game === 'duel' && bot) startDuel(p, secret, now, rng);
    if (game === 'battleship') {
      // Fixed from here on: no move changes it.
      Object.assign(p, { placed: [], mode: bsRules.mode, n: 0 });
      if (bot) startPlacing(p, secret, now, rng);
    }
    if (RACES.includes(game)) Object.assign(p, { results: {}, ...(level && { level }) });
    if (game === 'chess') {
      const white = chOpts.color === 'white' ? me : chOpts.color === 'black' ? them : rng() < 0.5 ? me : them;
      Object.assign(p, { white, fen: chess.START_FEN, moves: [], turn: white, n: 0, ...(bot && { level: chOpts.level }) });
      // Trotbot as White moves first.
      if (bot && white === BOT) chessBotReply(p, rng);
    }
    if (BOARDS[game]) {
      // Side 0 moves first (backgammon: the opening roll decides).
      const first = chOpts.side === 0 ? me : chOpts.side === 1 ? them : rng() < 0.5 ? me : them;
      const st = BOARDS[game].init(rng);
      Object.assign(p, { first, st, turn: st.turn === 0 ? first : first === me ? them : me, n: 0, ...(bot && { level: chOpts.level }) });
      if (bot) boardBotTurns(game, p, rng);
    }
    return { pub: p, secret, money: take(me, bet), mentions: bot ? [] : [them] };
  }

  if (game === 'empire') return empireStart({ me, words, roster, balance, now, rng, content });
  if (game === 'heist') {
    const bet = parseBet(words[0], balance);
    if (!bet || bet < 1) return { error: `/heist needs a bet. Try: /heist 20. You have ${coinsText(balance)} coins.` };
    if (bet > balance) return { error: `You only have ${coinsText(balance)} coins.` };
    return { pub: { status: 'open', bet, crew: [me], endsAt: now + TIMES.heist }, secret: {}, money: take(me, bet), mentions: [] };
  }

  // Trivia, hangman, type race: free to play, small prizes. A minute between starts.
  const left = cooldownLeft(bank, game, now);
  if (left) return { error: `Give it a minute: you can start another in ${Math.ceil(left / 1000)} seconds.` };
  const cool = [{ name: me, delta: 0, entry: null, extra: { cooldowns: { ...bank.cooldowns, [game]: now } } }];
  if (game === 'trivia') {
    if (!content.trivia?.length) return { error: 'No trivia questions here.' };
    const [q, right, ...wrong] = pickOf(rng, content.trivia);
    const choices = shuffle(rng, [right, ...wrong]);
    return {
      pub: { status: 'playing', q, choices, tried: {}, endsAt: now + TIMES.trivia, prize: TRIVIA_PRIZE },
      secret: { answer: choices.indexOf(right) },
      money: cool,
      mentions: [],
    };
  }
  if (game === 'hangman') {
    if (!content.words?.length) return { error: 'No hangman words here.' };
    const [word, hint] = pickOf(rng, content.words);
    return {
      pub: { status: 'playing', hint, mask: maskOf(word, []), guessed: [], misses: 0, found: {}, length: word.replace(/ /g, '').length },
      secret: { word },
      money: cool,
      mentions: [],
    };
  }
  if (game === 'typerace') {
    return {
      pub: { status: 'open', startAt: now + TIMES.countdown, results: [] },
      secret: { text: pickOf(rng, SENTENCES) },
      money: cool,
      mentions: [],
    };
  }
  return { error: 'Unknown game.' };
}

// Battleship: both place their fleets (Trotbot's goes straight in).
function startPlacing(p, secret, now, rng) {
  Object.assign(p, { status: 'placing', placeBy: now + TIMES.placing, lastAt: now });
  secret.ships = { ...(secret.ships || {}) };
  if (p.b === BOT) {
    secret.ships[BOT] = bs.fleetText(bs.randomFleet(rng));
    p.placed = [BOT];
  }
}
// A race: the seed goes on the card, and it starts a few seconds later for both.
function startRace(game, p, now, rng) {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const seed = Array.from({ length: 12 }, () => abc[Math.floor(rng() * abc.length)]).join('');
  const startAt = now + RACE_COUNTDOWN;
  Object.assign(p, { seed, startAt, endsAt: startAt + raceLimit(game, p.level), results: {} });
}

// The draw's time is secret (a phone that knew it could shoot on the dot):
// the card only says the window (drawFrom..drawBy), and the first peek after
// the secret time shows DRAW (p.drawAt: when it was shown). Trotbot's
// reflexes count from then.
// Against Trotbot (never a bet, never a prize) the card has the time from the
// start and the phone times the shot itself (p.timed): it shows DRAW on its
// own clock and sends how long you took. When the server timed it, Trotbot's
// 350 to 750 ms started at the peek, so on a slow connection it had already
// shot by the time DRAW reached the phone, and nobody ever saw it.
export const DRAW_FROM = 2500;
export const DRAW_BY = 6000;
function startDuel(p, secret, now, rng) {
  p.status = 'playing';
  p.drawFrom = now + DRAW_FROM;
  p.drawBy = now + DRAW_BY;
  const at = now + rint(rng, DRAW_FROM, DRAW_BY);
  if (p.b === BOT) {
    Object.assign(p, { timed: true, drawAt: at });
    secret.botMs = rint(rng, 350, 750);
  } else secret.drawAt = at;
}
// A move against Trotbot in a duel the phone times: 'shoot:<ms>' (how long
// after DRAW you tapped), 'shoot:early', 'slow' (you never tapped), or a plain
// 'shoot' from an older app, timed when it gets here. The phone's word is good
// enough: nothing rides on it (no bet, no prize, no board), and its clock can
// be a second or two off this one's.
function timedDuel(p, s, { me, m, now, end, player, nothing }) {
  const botWins = () => {
    p.ms = s.botMs;
    return end(BOT, 'shot');
  };
  if (m === 'peek') return now >= p.drawAt + TIMES.duelGone ? botWins() : nothing;
  const shot = /^shoot(?::(early|\d{1,6}))?$/.exec(m);
  if (!player || !(shot || m === 'slow')) return { error: 'Only the two of them can shoot.' };
  if (m === 'slow') return botWins();
  const plain = shot[1] == null;
  if (shot[1] === 'early' || (plain && now < p.drawAt)) return end(BOT, 'early');
  const ms = plain ? now - p.drawAt : Number(shot[1]);
  if (ms >= s.botMs) return botWins();
  p.ms = ms;
  return end(me, 'shot');
}

// ---------- moves ----------

// ctx: { pub, secret, me, move, balance, now, rng, verified }. Returns { error }, or
// { pub, secret, money, awards } (write: false when nothing changed, like an
// early peek). awards: coins the server pays through awardCoins ('game').
// verified: a race result the server replayed (funGame); never from the app.
export function move(game, { pub, secret = {}, me, move: mv, balance = 0, now = Date.now(), rng = secureRandom, verified = null, alive }) {
  const p = { ...pub };
  const s = { ...secret };
  const m = String(mv || '').slice(0, 400);
  const nothing = { write: false, pub, secret, money: [] };
  const out = (money = [], awards = []) => ({ write: true, pub: p, secret: s, money, awards });
  if (!isLive(p.status)) return nothing;
  if (game === 'challenge') return challenge.move({ pub, me, move: mv, balance, now, rng });
  if (game === 'empire') return empireMove(p, s, { me, m, balance, now, rng, out, nothing });
  // alive: { a, b }, whether each pet is still with its owner (battles.js).
  if (game === 'battle') return battles.move({ pub, secret, me, move: mv, balance, now, rng, ...(alive && { alive }) });

  if (CHALLENGES.includes(game)) {
    const player = me === p.a || me === p.b;
    const end = (winner, how, money) => {
      Object.assign(p, { status: 'done', winner: winner || '', how });
      return out(money ?? settle(game, p, winner));
    };
    // Waiting for them to accept.
    if (p.status === 'open') {
      if (m === 'peek') return now >= p.expiresAt ? end('', 'expired', refund(p.a, p.bet)) : nothing;
      if (m === 'cancel')
        return me === p.a ? end('', 'cancelled', refund(p.a, p.bet)) : { error: 'Only the person who challenged can cancel.' };
      // The challenger can pick their rock/paper/scissors while they wait.
      if (game === 'rps' && me === p.a && RPS[m]) return rpsPick(p, s, me, m, now);
      if (me !== p.b) return { error: me === p.a ? `Waiting for ${p.b} to accept.` : `This challenge is for ${p.b}.` };
      if (m === 'decline') return end('', 'declined', refund(p.a, p.bet));
      const accepting = m === 'accept' || (game === 'rps' && RPS[m]);
      if (!accepting) return { error: 'Accept the challenge first.' };
      if (p.bet > balance) return { error: `It’s a ${coinsText(p.bet, balance)} coin bet. You have ${coinsText(balance, p.bet)}.` };
      Object.assign(p, { status: 'playing', lastAt: now });
      if (game === 'duel') startDuel(p, s, now, rng);
      if (game === 'battleship') startPlacing(p, s, now, rng);
      if (RACES.includes(game)) startRace(game, p, now, rng);
      if (m === 'accept') return out(take(me, p.bet));
      // RPS: picking accepts.
      const r = rpsPick(p, s, me, m, now);
      return { ...r, money: [...take(me, p.bet), ...r.money] };
    }
    if (game === 'rps') {
      // Nobody picks for a while: whoever picked wins; if nobody did, bets back.
      if (m === 'peek') {
        if (now - p.lastAt < TIMES.turn) return nothing;
        const picked = (p.picked || []).filter((n) => n === p.a || n === p.b);
        return end(picked.length === 1 ? picked[0] : '', picked.length === 1 ? 'timeout' : 'nopick');
      }
      if (!player) return { error: 'You’re not in this one.' };
      if (!RPS[m]) return { error: 'Rock, paper, or scissors?' };
      return rpsPick(p, s, me, m, now);
    }
    if (game === 'duel') {
      if (p.timed) return timedDuel(p, s, { me, m, now, end, player, nothing });
      const other = me === p.a ? p.b : p.a;
      // Not shown yet: the first look after the secret time shows DRAW. A
      // shot before it's shown is too early (nobody could have seen it).
      let shown = false;
      if (!p.drawAt) {
        if (!(s.drawAt && now >= s.drawAt)) {
          if (m === 'peek') return nothing;
          if (!player || m !== 'shoot') return { error: 'Only the two of them can shoot.' };
          return end(other, 'early');
        }
        p.drawAt = now;
        shown = true;
        // Trotbot's reflexes: it shoots this long after DRAW (unless you're faster).
        if (p.b === BOT) s.botAt = now + rint(rng, 350, 750);
        if (m === 'shoot' && player) return end(other, 'early');
      }
      if (p.b === BOT && now >= s.botAt && (m === 'peek' || m === 'shoot')) {
        // Trotbot already shot.
        p.ms = s.botAt - p.drawAt;
        return end(BOT, 'shot');
      }
      if (m === 'peek') return p.b !== BOT && now >= p.drawAt + TIMES.duelIdle ? end('', 'nobody') : shown ? out() : nothing;
      if (!player || m !== 'shoot') return { error: 'Only the two of them can shoot.' };
      if (now < p.drawAt) return end(other, 'early');
      p.ms = now - p.drawAt;
      return end(me, 'shot');
    }
    if (game === 'battleship') return battleshipMove(p, s, { me, m, now, rng, end, out, player, nothing });
    if (game === 'chess') return chessMove(p, { me, m, now, rng, end, out, player, nothing });
    if (BOARDS[game]) return boardMove(game, p, { me, m, now, rng, end, out, player, nothing });
    if (RACES.includes(game)) {
      const other = me === p.a ? p.b : p.a;
      // Ranked by the games' own clocks; whoever didn't send a result lost.
      const settleRace = () => {
        const r = rank(game, p.results[p.a], p.results[p.b]);
        const winner = r > 0 ? p.a : r < 0 ? p.b : '';
        const loser = winner === p.a ? p.b : p.a;
        const res = end(winner, winner && !p.results[loser] ? 'dnf' : 'race');
        res.awards = winner ? [{ person: winner, amount: RACE_PRIZE, label: `${LABEL[game]}: beat ${loser}` }] : [];
        return res;
      };
      if (m === 'peek') return now >= p.endsAt ? settleRace() : nothing;
      if (!player) return { error: 'You’re not in this race.' };
      if (p.results[me]) return { error: 'You already finished.' };
      if (m === 'resign') {
        p.results = { ...p.results, [me]: { ...GAVE_UP } };
        return p.results[other] ? settleRace() : out();
      }
      if (m !== 'finish' || !verified) return { error: 'Play it from the game screen.' };
      if (now > p.endsAt + 30000) return settleRace();
      p.results = { ...p.results, [me]: verified };
      return p.results[other] ? settleRace() : out();
    }
    // Tic-tac-toe and connect four.
    const ttt = game === 'tictactoe';
    const markOf = (n) => (ttt ? (n === p.a ? 'X' : 'O') : n === p.a ? 'R' : 'Y');
    const other = me === p.a ? p.b : p.a;
    // Left for good: whoever's turn it was loses (the other player could have claimed it).
    if (m === 'peek') return now - p.lastAt >= TIMES.abandoned ? end(p.turn === p.a ? p.b : p.a, 'timeout') : nothing;
    if (!player) return { error: 'You’re not playing this one.' };
    if (m === 'resign') return end(other, 'resigned');
    if (m === 'claim') {
      if (p.turn === me) return { error: 'It’s your turn.' };
      if (now - p.lastAt < TIMES.turn) return { error: `${p.turn} has ${Math.ceil((p.lastAt + TIMES.turn - now) / 1000)} more seconds.` };
      return end(me, 'timeout');
    }
    if (p.turn !== me) return { error: `It’s ${p.turn}’s turn.` };
    const place = (who, i) => {
      if (ttt) {
        if (!(i >= 0 && i < 9) || p.board[i] !== '.') return false;
        p.board = put(p.board, i, markOf(who));
      } else {
        if (!(i >= 0 && i < C4_COLS)) return false;
        const b = c4Put(p.board, i, markOf(who));
        if (!b) return false;
        p.board = b;
      }
      p.last = ttt ? i : (c4Drop(p.board, i) + 1) * C4_COLS + i;
      return true;
    };
    const finished = () => {
      const w = ttt ? tttWinner(p.board) : c4Winner(p.board);
      if (w) {
        p.line = w.line;
        return end(w.mark === markOf(p.a) ? p.a : p.b, 'line');
      }
      if (!p.board.includes('.')) return end('', 'full');
      return null;
    };
    const i = +m;
    if (!/^\d+$/.test(m) || !place(me, i)) return { error: ttt ? 'Pick an empty square.' : 'That column is full.' };
    p.turn = other;
    p.lastAt = now;
    const done = finished();
    if (done) return done;
    if (other === BOT) {
      place(BOT, ttt ? tttBot(p.board, rng) : c4Bot(p.board, rng));
      p.turn = me;
      return finished() || out();
    }
    return out();
  }

  if (game === 'heist') {
    const resolve = () => {
      const n = p.crew.length;
      const odds = Math.min(0.85, 0.35 + 0.1 * (n - 1));
      const each = Math.floor((p.bet * 0.95) / odds);
      const ok = rng() < odds;
      Object.assign(p, {
        status: 'done',
        ok,
        odds: Math.round(odds * 100),
        each,
        vault: each * n,
        story: pickOf(rng, ok ? HEIST_WIN : HEIST_LOSE),
      });
      return out(
        p.crew.map((name) =>
          ok
            ? { name, delta: each, entry: { game, icon: ICON.heist, label: `Heist: got away with ${each}`, shown: each - p.bet } }
            : { name, delta: 0, entry: { game, icon: '🚓', label: `Heist: caught (lost ${p.bet})`, shown: -p.bet } },
        ),
      );
    };
    if (m === 'peek') return now >= p.endsAt ? resolve() : nothing;
    if (m === 'go') {
      if (me !== p.crew[0]) return { error: 'Only the person who planned it can start early.' };
      if (p.crew.length < 2) return { error: 'You need a crew. Wait for someone to join.' };
      return resolve();
    }
    if (m !== 'join') return { error: 'Join the crew?' };
    if (now >= p.endsAt) return resolve();
    if (p.crew.includes(me)) return { error: 'You’re already in.' };
    if (p.bet > balance) return { error: `It costs ${coinsText(p.bet, balance)} coins to join. You have ${coinsText(balance, p.bet)}.` };
    p.crew = [...p.crew, me];
    return out(take(me, p.bet));
  }

  if (game === 'trivia') {
    const reveal = (winner) => {
      Object.assign(p, { status: 'done', answer: s.answer, winner: winner || '' });
      return out([], winner ? [{ person: winner, amount: p.prize, label: 'Trivia: right answer' }] : []);
    };
    if (m === 'peek') return now >= p.endsAt ? reveal('') : nothing;
    if (now >= p.endsAt) return reveal('');
    if (me in p.tried) return { error: 'One guess each.' };
    const pick = +m;
    if (!/^[0-3]$/.test(m)) return { error: 'Pick an answer.' };
    p.tried = { ...p.tried, [me]: pick };
    return pick === s.answer ? reveal(me) : out();
  }

  if (game === 'hangman') {
    if (m === 'peek') return nothing;
    // One letter in the Solve box is that letter, the same as tapping its key.
    // It used to be a wrong word that left the key untouched, so trying the
    // key next cost a second miss for the one wrong guess.
    const typed = m.startsWith('solve:') ? normalize(m.slice(6)).toUpperCase() : '';
    const key = /^[A-Z]$/.test(typed) ? typed : m;
    const word = s.word;
    const finish = (won, solver) => {
      const found = p.found;
      const awards = [];
      if (won) {
        for (const [name, n] of Object.entries(found))
          awards.push({ person: name, amount: 2 * n + (name === solver ? 5 : 0), label: `Hangman: ${word}` });
        if (solver && !found[solver]) awards.push({ person: solver, amount: 5, label: `Hangman: solved ${word}` });
      }
      Object.assign(p, { status: 'done', won, word, solver: solver || '' });
      return out([], awards);
    };
    if (key.startsWith('solve:')) {
      const guess = typed;
      if (!guess) return { error: 'Type the whole word.' };
      if (unspaced(guess) === unspaced(word)) {
        p.guessed = [...new Set([...p.guessed, ...unspaced(word)])];
        p.mask = maskOf(word, p.guessed);
        return finish(true, me);
      }
      // The same wrong word again (sent twice because the first answer got
      // lost, or a teammate with the same idea) isn't a second miss.
      if ((p.wrongSolves || []).some((x) => unspaced(x.guess) === unspaced(guess.slice(0, 30)))) return { error: `${guess.slice(0, 30)} was already guessed.` };
      p.misses += 1;
      p.wrongSolves = [...(p.wrongSolves || []), { name: me, guess: guess.slice(0, 30) }];
      return p.misses >= 6 ? finish(false) : out();
    }
    const letter = key.toUpperCase();
    if (!/^[A-Z]$/.test(letter)) return { error: 'Pick a letter.' };
    if (p.guessed.includes(letter)) return { error: `${letter} was already guessed.` };
    p.guessed = [...p.guessed, letter];
    const hits = [...word].filter((ch) => ch === letter).length;
    if (hits) {
      p.found = { ...p.found, [me]: (p.found[me] || 0) + 1 };
      p.mask = maskOf(word, p.guessed);
      if (!p.mask.split('|').includes('')) return finish(true, me);
    } else {
      p.misses += 1;
      if (p.misses >= 6) return finish(false);
    }
    p.lastGuess = { name: me, letter, hit: hits > 0 };
    return out();
  }

  if (game === 'typerace') {
    const end = () => {
      const results = [...p.results].sort((a, b) => a.ms - b.ms);
      const paid = results.length >= 2;
      const prize = 10 + 2 * (results.length - 1);
      Object.assign(p, { status: 'done', results, winner: results[0]?.name || '', prize: paid ? prize : 0 });
      return out([], paid ? [{ person: results[0].name, amount: prize, label: `Type race: 1st of ${results.length}` }] : []);
    };
    if (p.status === 'open') {
      if (now < p.startAt) return m === 'peek' ? nothing : { error: 'Wait for GO.' };
      Object.assign(p, { status: 'playing', text: s.text, endsAt: p.startAt + TIMES.race });
      if (m === 'peek') return out();
    }
    if (now >= p.endsAt) return end();
    if (m === 'peek') return nothing;
    if (!m.startsWith('type:')) return { error: 'Type the sentence.' };
    if (p.results.some((r) => r.name === me)) return { error: 'You already finished.' };
    const typed = normalize(m.slice(5));
    const want = normalize(s.text);
    if (typed !== want) {
      const a = typed.split(' ');
      const b = want.split(' ');
      const at = b.findIndex((w, i) => a[i] !== w);
      return { error: `Not quite. Check “${b[Math.max(0, at)]}” (word ${Math.max(0, at) + 1}).` };
    }
    const ms = now - p.startAt;
    const wpm = Math.round(want.length / 5 / (ms / 60000));
    p.results = [...p.results, { name: me, ms, wpm }];
    if (p.results.length === 1) p.endsAt = Math.min(p.endsAt, now + TIMES.afterFirst);
    return out();
  }
  return { error: 'Unknown game.' };
}

// ---------- Battleship ----------

// pub: placed [names], mode (BS_MODES: 'classic' or 'hitagain', set when the
// challenge is made), turn, shots { name: what's been fired at name's board },
// sunk { name: [{ k, cells }] }, last { by, i, hit, sunk } (the latest shot),
// log (the latest shots in order, so the card can say "Trotbot fired 3 times:
// hit, hit, miss"), and n, which goes up with every change (so the app can
// tell which of two copies of the card is newer). The fleets stay in the
// secret (as fleet text, battleship.fleetText) until the game ends, then they
// go on the card as pub.fleets.
const LOG_MAX = 30;
const sunkCells = (p, name) => (p.sunk?.[name] || []).flatMap((x) => x.cells);
const afloat = (p, name) => {
  const gone = new Set((p.sunk?.[name] || []).map((x) => x.k));
  return bs.FLEET.map(([, len], k) => (gone.has(k) ? 0 : len)).filter(Boolean);
};
function battleshipMove(p, s, { me, m, now, rng, end, player, nothing }) {
  const other = me === p.a ? p.b : p.a;
  const bump = () => (p.n = (p.n || 0) + 1);
  const finish = (winner, how) => {
    if (s.ships) p.fleets = s.ships;
    bump();
    const res = end(winner, how);
    const loser = winner === p.a ? p.b : p.a;
    res.awards =
      winner && winner !== BOT && how === 'sunk'
        ? [{ person: winner, amount: loser === BOT ? BATTLESHIP_PRIZE.bot : BATTLESHIP_PRIZE.person, label: `Battleship: beat ${loser}` }]
        : [];
    return res;
  };
  const out = () => {
    bump();
    return { write: true, pub: p, secret: s, money: [], awards: [] };
  };
  if (p.status === 'placing') {
    if (m === 'peek') {
      if (now < p.placeBy) return nothing;
      const placed = (p.placed || []).filter((n) => n === p.a || n === p.b);
      if (placed.length === 1) return finish(placed[0], 'timeout');
      bump();
      return end('', 'noplace');
    }
    if (!player) return { error: 'You’re not playing this one.' };
    if (m === 'resign') return finish(other, 'resigned');
    if (!m.startsWith('place:')) return { error: 'Place your ships first.' };
    if ((p.placed || []).includes(me)) return { error: 'Your ships are already placed.' };
    const ships = bs.parseFleet(m.slice(6));
    if (!ships) return { error: 'Those ships don’t fit there.' };
    s.ships = { ...(s.ships || {}), [me]: bs.fleetText(ships) };
    p.placed = [...(p.placed || []), me];
    p.lastAt = now;
    if (s.ships[p.a] && s.ships[p.b])
      Object.assign(p, {
        status: 'playing',
        turn: p.a,
        shots: { [p.a]: bs.emptyShots(), [p.b]: bs.emptyShots() },
        sunk: { [p.a]: [], [p.b]: [] },
        log: [],
      });
    return out();
  }
  // Left for good: whoever's turn it was loses (with hit again, that's
  // whoever was still shooting).
  if (m === 'peek') return now - p.lastAt >= TIMES.abandoned ? finish(p.turn === p.a ? p.b : p.a, 'timeout') : nothing;
  if (!player) return { error: 'You’re not playing this one.' };
  if (m === 'resign') return finish(other, 'resigned');
  // The turn clock starts again with every shot, extra turns too.
  if (m === 'claim') {
    if (p.turn === me) return { error: 'It’s your turn.' };
    if (now - p.lastAt < TIMES.turn) return { error: `${p.turn} has ${Math.ceil((p.lastAt + TIMES.turn - now) / 1000)} more seconds.` };
    return finish(me, 'timeout');
  }
  if (p.turn !== me) return { error: `It’s ${p.turn}’s turn.` };
  const shoot = (by, at, i) => {
    const fleet = bs.parseFleet(s.ships[at]);
    const r = bs.fire(p.shots[at], fleet, i);
    p.shots = { ...p.shots, [at]: r.shots };
    if (r.sunk >= 0) p.sunk = { ...p.sunk, [at]: [...(p.sunk[at] || []), { k: r.sunk, cells: fleet[r.sunk] }] };
    p.last = { by, i, hit: r.hit, sunk: r.sunk >= 0 ? bs.FLEET[r.sunk][0] : '' };
    p.log = [...(p.log || []), p.last].slice(-LOG_MAX);
    return r.all;
  };
  if (!/^(fire:)?\d+$/.test(m)) return { error: 'Pick a square to fire at.' };
  const i = +m.replace(/^fire:/, '');
  if (!(i >= 0 && i < bs.N * bs.N)) return { error: 'Pick a square to fire at.' };
  if (p.shots[other][i] !== '.') return { error: 'You already fired there.' };
  const again = p.mode === 'hitagain';
  p.lastAt = now;
  p.mine = null;
  if (shoot(me, other, i)) return finish(me, 'sunk');
  // Hit again: a hit or a sink keeps the turn.
  if (again && p.last.hit) return out();
  p.turn = other;
  if (other === BOT) {
    // Trotbot answers right away (the card shows every shot): once, or with
    // hit again, until it misses.
    p.mine = p.last;
    for (;;) {
      const at = bs.botAim(p.shots[me], sunkCells(p, me), afloat(p, me), rng);
      if (shoot(BOT, me, at)) return finish(BOT, 'sunk');
      if (!again || !p.last.hit) break;
    }
    p.turn = me;
  }
  return out();
}

// ---------- Chess ----------

// pub: white (who plays White), fen (the position now), moves (every move,
// long form: e2e4, e7e8q), turn, last { from, to }, check, drawOffer (who
// offered a draw, until the other answers or moves), level (Trotbot's), n
// (goes up with every change), and at the end winner and how (mate,
// stalemate, material, repetition, fifty, agreed, resigned, timeout).
// Every move is checked here, on the server (shared/chess.js), from the
// card's own moves; the app never decides one or the result.
// start: a test position (never set by a real game).
const CHESS_COLOR = { white: 'white', w: 'white', black: 'black', b: 'black', random: 'random' };
export function chessWords(words) {
  let color = 'random';
  let level = 'medium';
  const rest = [];
  for (const w of words) {
    const k = String(w).toLowerCase().replace(/[^a-z]/g, '');
    if (k.length > 1 && CHESS_COLOR[k]) color = CHESS_COLOR[k];
    else if (chess.BOT_LEVELS.includes(k)) level = k;
    else rest.push(w);
  }
  return { color, level, rest };
}
const colorName = (p, who) => (who === p.white ? 'w' : 'b');
// Trotbot's answer, on the card.
function chessBotReply(p, rng) {
  const g = chess.replay(p.moves, p.start || chess.START_FEN);
  if (g.error || g.result.over) return null;
  const u = chess.botMove(g.state, p.level || 'medium', rng);
  return u ? chessApply(p, u) : null;
}
// One move on the card: { error } or the game's state after it.
function chessApply(p, u) {
  const r = chess.play(p.moves || [], u, p.start || chess.START_FEN);
  if (r.error) return r;
  const other = p.turn === p.a ? p.b : p.a;
  Object.assign(p, { moves: r.moves, fen: chess.toFen(r.state), last: { from: r.uci.slice(0, 2), to: r.uci.slice(2, 4) }, check: r.result.check, turn: other, n: (p.n || 0) + 1 });
  return r;
}
function chessMove(p, { me, m, now, rng, end, out, player, nothing }) {
  const other = me === p.a ? p.b : p.a;
  const winnerOf = (color) => (color ? (color === 'w' ? p.white : p.white === p.a ? p.b : p.a) : '');
  const finish = (winner, how) => {
    p.n = (p.n || 0) + 1;
    delete p.drawOffer;
    return end(winner, how);
  };
  // Left for good: whoever's turn it was loses.
  if (m === 'peek') return now - p.lastAt >= TIMES.abandoned ? finish(p.turn === p.a ? p.b : p.a, 'timeout') : nothing;
  if (!player) return { error: 'You’re not playing this one.' };
  if (m === 'resign') return finish(other, 'resigned');
  if (m === 'claim') {
    if (p.turn === me) return { error: 'It’s your turn.' };
    if (now - p.lastAt < TIMES.chessTurn) return { error: `${p.turn.split(' ')[0]} has ${Math.ceil((p.lastAt + TIMES.chessTurn - now) / 60000)} more minutes.` };
    return finish(me, 'timeout');
  }
  if (m === 'draw') {
    // Their offer stands: this takes it.
    if (p.drawOffer && p.drawOffer !== me) return finish('', 'agreed');
    if (p.drawOffer === me) return { error: 'You already offered a draw.' };
    if (other === BOT) {
      const g = chess.replay(p.moves, p.start || chess.START_FEN);
      if (!g.error && chess.botTakesDraw(g.state, colorName(p, BOT))) return finish('', 'agreed');
      p.n = (p.n || 0) + 1;
      p.botNo = (p.botNo || 0) + 1;
      return out();
    }
    p.drawOffer = me;
    p.n = (p.n || 0) + 1;
    return out();
  }
  if (m === 'nodraw') {
    if (!p.drawOffer || p.drawOffer === me) return { error: 'There’s no draw offer to turn down.' };
    delete p.drawOffer;
    p.n = (p.n || 0) + 1;
    return out();
  }
  if (!m.startsWith('m:')) return { error: 'Pick a move.' };
  if (p.turn !== me) return { error: `It’s ${p.turn === BOT ? 'Trotbot' : p.turn.split(' ')[0]}’s turn.` };
  const r = chessApply(p, m.slice(2));
  if (r.error) return { error: r.error === 'That move isn’t legal.' ? 'That move isn’t allowed.' : r.error };
  p.lastAt = now;
  // Playing on turns down their offer (an offer of your own stands).
  if (p.drawOffer && p.drawOffer !== me) delete p.drawOffer;
  if (r.result.over) return finish(winnerOf(r.result.winner), r.result.how);
  if (other === BOT) {
    const b = chessBotReply(p, rng);
    if (b && !b.error && b.result.over) return finish(winnerOf(b.result.winner), b.result.how);
  }
  return out();
}

// ---------- The other board games (boards.js) ----------

// pub: first (who plays side 0, the side that starts), st (the game's own
// state, from its rules file), turn (whose move: a name), level (Trotbot's),
// n (goes up with every change), drawOffer (games with DRAWS), last
// (Trotbot's moves in a row, so the card can show them), and at the end
// winner and how (each game's own words: line, count, blocked…, or
// resigned, timeout, agreed). Every move is checked here with the game's
// rules; the app only shows what's legal.
export function boardWords(game, words) {
  const mod = BOARDS[game];
  let side = null;
  let level = 'medium';
  const rest = [];
  for (const w of words) {
    const k = String(w).toLowerCase().replace(/[^a-z]/g, '');
    if (k.length > 1 && k in (mod.COLOR_WORDS || {})) side = mod.COLOR_WORDS[k];
    else if (k === 'first') side = 0;
    else if (k === 'second') side = 1;
    else if (BOARD_LEVELS.includes(k)) level = k;
    else rest.push(w);
  }
  return { side, level, rest };
}
// The side someone plays (0 starts), and who plays a side.
export const sideOf = (p, who) => (who === p.first ? 0 : 1);
export const nameOfSide = (p, side) => (side === 0 ? p.first : p.first === p.a ? p.b : p.a);
// Trotbot moves while it's its turn (a jump that goes on, a box that gives
// another turn, a whole backgammon roll). Returns the game's end, if it came.
function boardBotTurns(game, p, rng) {
  const mod = BOARDS[game];
  const did = [];
  for (let k = 0; k < 400 && p.turn === BOT; k++) {
    const mv = mod.bot(p.st, p.level || 'medium', rng);
    if (mv == null) break;
    const r = mod.apply(p.st, mv, rng);
    if (r.error) break;
    p.st = r.state;
    p.turn = nameOfSide(p, r.state.turn);
    did.push(String(mv));
    if (r.over) {
      p.botMoves = did.slice(-60);
      return r.over;
    }
  }
  if (did.length) p.botMoves = did.slice(-60);
  return null;
}
function boardMove(game, p, { me, m, now, rng, end, out, player, nothing }) {
  const mod = BOARDS[game];
  const other = me === p.a ? p.b : p.a;
  const bump = () => (p.n = (p.n || 0) + 1);
  const finish = (winner, how) => {
    bump();
    delete p.drawOffer;
    return end(winner, how);
  };
  const ended = (over) => finish(over.winner == null ? '' : nameOfSide(p, over.winner), over.how);
  const first = (n) => (n === BOT ? 'Trotbot' : String(n).split(' ')[0]);
  // Left for good: whoever's turn it was loses.
  if (m === 'peek') return now - p.lastAt >= TIMES.abandoned ? finish(p.turn === p.a ? p.b : p.a, 'timeout') : nothing;
  if (!player) return { error: 'You’re not playing this one.' };
  if (m === 'resign') return finish(other, 'resigned');
  if (m === 'claim') {
    if (p.turn === me) return { error: 'It’s your turn.' };
    if (now - p.lastAt < TIMES.boardTurn) return { error: `${first(p.turn)} has ${Math.ceil((p.lastAt + TIMES.boardTurn - now) / 60000)} more minutes.` };
    return finish(me, 'timeout');
  }
  if (mod.DRAWS && m === 'draw') {
    if (p.drawOffer && p.drawOffer !== me) return finish('', 'agreed');
    if (p.drawOffer === me) return { error: 'You already offered a draw.' };
    if (other === BOT) {
      if (mod.botTakesDraw?.(p.st, sideOf(p, BOT))) return finish('', 'agreed');
      p.botNo = (p.botNo || 0) + 1;
      bump();
      return out();
    }
    p.drawOffer = me;
    bump();
    return out();
  }
  if (mod.DRAWS && m === 'nodraw') {
    if (!p.drawOffer || p.drawOffer === me) return { error: 'There’s no draw offer to turn down.' };
    delete p.drawOffer;
    bump();
    return out();
  }
  if (!m.startsWith('m:')) return { error: 'Pick a move.' };
  if (p.turn !== me) return { error: `It’s ${first(p.turn)}’s turn.` };
  const r = mod.apply(p.st, m.slice(2), rng);
  if (r.error) return { error: r.error };
  p.st = r.state;
  p.turn = nameOfSide(p, r.state.turn);
  p.lastAt = now;
  delete p.botMoves;
  bump();
  if (p.drawOffer && p.drawOffer !== me) delete p.drawOffer;
  if (r.over) return ended(r.over);
  if (p.turn === BOT) {
    const over = boardBotTurns(game, p, rng);
    if (over) return ended(over);
  }
  return out();
}

// Your own fleet as fleet text, for your screen only (the play function's "mine" move).
export const myFleet = (game, secret, me) => (game === 'battleship' ? secret?.ships?.[me] || null : null);

function rpsPick(p, s, me, pick, now) {
  if (s.picks?.[me]) return { error: 'You already picked.' };
  s.picks = { ...(s.picks || {}), [me]: pick };
  p.picked = [...(p.picked || []), me];
  p.lastAt = now;
  if (!s.picks[p.a] || !s.picks[p.b]) return { write: true, pub: p, secret: s, money: [] };
  const a = s.picks[p.a];
  const b = s.picks[p.b];
  const winner = a === b ? '' : BEATS[a] === b ? p.a : p.b;
  Object.assign(p, { status: 'done', picks: s.picks, winner, how: winner ? 'beat' : 'tie' });
  return { write: true, pub: p, secret: s, money: settle('rps', p, winner) };
}

// ---------- Parts Empire (empire.js) ----------

// The card: first a lobby (status 'open': the host, invited people, anyone
// who joins, Trotbot seats; up to 4), then the game (pub.st, empire.js
// state). pub: a (host), b (''), crew (everyone else, for the live list),
// seats [{ name, level? }], invited, bet, n, turn (whose turn, a name), and
// at the end winner ('' for a tie) and how. The card texts the game started
// with are in the secret (texts). /empire @Leonard @Grace 20, /empire bot hard.
export function empireWords(words, roster) {
  let bet = 0;
  const list = [...words].map(String);
  if (list.length && /^[\d.,]+k?$/i.test(list[list.length - 1])) bet = list.pop();
  const bots = [];
  const people = [];
  let chunk = [];
  const flush = () => {
    if (!chunk.length) return;
    const { them } = parseChallenge(chunk, roster);
    people.push(them === BOT ? null : them || chunk.join(' '));
    chunk = [];
  };
  for (const w of list) {
    const k = w.replace(/^@/, '').toLowerCase();
    if (k === 'bot' || k === 'trotbot') {
      flush();
      bots.push('medium');
    } else if (empire.LEVELS.includes(k) && !chunk.length && bots.length) bots[bots.length - 1] = k;
    else {
      if (w.startsWith('@')) flush();
      chunk.push(w);
    }
  }
  flush();
  return { bet, bots, people };
}
const empireSeats = (p) => p.seats.map((x) => x.name);
const humans = (p) => empireSeats(p).filter((n) => !empire.isBot(n));
function empireStart({ me, words, roster, balance, now, rng, content }) {
  const w = empireWords(words, roster);
  const bet = w.bet ? parseBet(w.bet, balance) : 0;
  if (bet == null || bet < 0) return { error: 'That’s not a bet.' };
  const unknown = w.people.find((n) => typeof n === 'string' && !roster.includes(n));
  if (unknown) return { error: `Who’s ${unknown}? Try: /empire @name` };
  const people = [...new Set(w.people.filter((n) => n && n !== me))];
  if (people.length + w.bots.length > empire.MAX_SEATS - 1) return { error: 'Parts Empire is for 2–4 players.' };
  if (w.bots.length && bet > 0) return { error: 'Parts Empire with Trotbot is just for fun: no bet. Try: /empire bot hard' };
  if (bet > balance) return { error: `You only have ${coinsText(balance)} coins.` };
  const board = empire.boardOf(content?.empire);
  const seats = [{ name: me }, ...w.bots.map((level, i) => ({ name: empire.BOT_NAMES[i], level }))];
  const p = { a: me, b: '', crew: [], seats, invited: people, bet, at: now, expiresAt: now + TIMES.challenge, lastAt: now, status: 'open', n: 0, names: { spaces: board.spaces, groups: board.groups } };
  const secret = { texts: { tip: board.tip, fault: board.fault } };
  // Just you and Trotbot (or Trotbots): it starts now.
  if (!people.length && w.bots.length) empireBegin(p, now, rng);
  return { pub: p, secret, money: take(me, bet), mentions: people };
}
function empireBegin(p, now, rng) {
  p.st = empire.init(p.seats, { names: p.names, rng });
  delete p.names;
  p.status = 'playing';
  p.turn = p.seats[p.st.turn].name;
  p.lastAt = now;
  p.crew = empireSeats(p).filter((n) => n !== p.a && !empire.isBot(n));
  p.n = (p.n || 0) + 1;
}
// Trotbot seats play while it's their turn, and answer a trade offered to them.
function empireBots(p, s, rng) {
  for (let k = 0; k < 300 && p.st.phase !== 'over'; k++) {
    const t = p.st.trade;
    if (t && empire.isBot(p.st.players[t.to].name)) {
      const yes = empire.botTakes(p.st, t, p.st.players[t.to].level);
      const r = empire.apply(p.st, t.to, yes ? 'accept' : 'decline', { rng, texts: s.texts });
      if (!r.error) p.st = r.state;
      else p.st = { ...p.st, trade: null };
      continue;
    }
    const cur = p.st.players[p.st.turn];
    if (!empire.isBot(cur.name)) break;
    const mv = empire.bot(p.st, p.st.turn, cur.level || 'medium', rng);
    const r = empire.apply(p.st, p.st.turn, mv, { rng, texts: s.texts });
    if (r.error) {
      // Never stuck: a bot that can't make its move ends its turn.
      const e = empire.apply(p.st, p.st.turn, p.st.phase === 'buy' ? 'skip' : p.st.phase === 'roll' ? 'roll' : 'end', { rng, texts: s.texts });
      if (e.error) break;
      p.st = e.state;
    } else p.st = r.state;
  }
}
function empireSettle(p) {
  const bet = p.bet || 0;
  const people = humans(p);
  if (!bet) return [];
  const entry = (label, shown) => ({ game: 'empire', icon: ICON.empire, label: `Parts Empire: ${label}`, shown });
  if (!p.winner) return people.map((n) => ({ name: n, delta: bet, entry: entry('a tie, bet back', 0) }));
  const pot = bet * people.length;
  return people.map((n) =>
    n === p.winner ? { name: n, delta: pot, entry: entry(`won (${pot - bet})`, pot - bet) } : { name: n, delta: 0, entry: entry(`lost to ${p.winner} (lost ${bet})`, -bet) },
  );
}
function empireMove(p, s, { me, m, balance, now, rng, out, nothing }) {
  const bump = () => (p.n = (p.n || 0) + 1);
  const seated = empireSeats(p).includes(me);
  const finish = (how) => {
    const over = p.st?.over;
    p.status = 'done';
    p.winner = over && over.winner >= 0 ? p.st.players[over.winner].name : '';
    p.how = how || over?.how || 'rounds';
    bump();
    return out(empireSettle(p));
  };
  if (p.status === 'open') {
    const refundAll = () => humans(p).flatMap((n) => refund(n, p.bet));
    if (m === 'peek') {
      if (now < p.expiresAt) return nothing;
      Object.assign(p, { status: 'done', winner: '', how: 'expired' });
      return out(refundAll());
    }
    if (m === 'cancel') {
      if (me !== p.a) return { error: 'Only the person who started it can call it off.' };
      Object.assign(p, { status: 'done', winner: '', how: 'cancelled' });
      return out(refundAll());
    }
    if (m === 'join') {
      if (seated) return { error: 'You’re already in.' };
      if (p.seats.length >= empire.MAX_SEATS) return { error: 'All 4 seats are taken.' };
      if (p.bet > balance) return { error: `It’s a ${coinsText(p.bet, balance)} coin bet. You have ${coinsText(balance, p.bet)}.` };
      p.seats = [...p.seats, { name: me }];
      p.crew = humans(p).filter((n) => n !== p.a);
      p.lastAt = now;
      bump();
      return out(take(me, p.bet));
    }
    if (m === 'leave') {
      if (!seated || me === p.a) return { error: me === p.a ? 'Call it off instead.' : 'You’re not in.' };
      p.seats = p.seats.filter((x) => x.name !== me);
      p.crew = humans(p).filter((n) => n !== p.a);
      bump();
      return out(refund(me, p.bet));
    }
    if (m === 'decline') {
      if (!p.invited.includes(me) || seated) return { error: 'There’s nothing to say no to.' };
      p.invited = p.invited.filter((n) => n !== me);
      bump();
      return out();
    }
    if (m.startsWith('bot:')) {
      if (me !== p.a) return { error: 'Only the person who started it adds Trotbot.' };
      if (p.bet > 0) return { error: 'Parts Empire with Trotbot is just for fun: no bet.' };
      if (p.seats.length >= empire.MAX_SEATS) return { error: 'All 4 seats are taken.' };
      const level = empire.LEVELS.includes(m.slice(4)) ? m.slice(4) : 'medium';
      const name = empire.BOT_NAMES.find((n) => !empireSeats(p).includes(n));
      p.seats = [...p.seats, { name, level }];
      bump();
      return out();
    }
    if (m === 'start') {
      if (me !== p.a) return { error: 'Only the person who started it can start the game.' };
      if (p.seats.length < 2) return { error: 'It needs at least 2 players.' };
      empireBegin(p, now, rng);
      empireBots(p, s, rng);
      if (p.st.phase === 'over') return finish();
      p.turn = p.st.players[p.st.turn].name;
      return out();
    }
    return { error: p.a === me ? 'Start the game when everyone is in.' : 'Join the game first.' };
  }
  // Playing.
  const st = p.st;
  const seat = st.players.findIndex((x) => x.name === me);
  // Left alone for good: it ends now, most net worth wins.
  if (m === 'peek') {
    if (now - p.lastAt < TIMES.abandoned) return nothing;
    p.st = { ...st, over: endNow(st, 'timeout'), phase: 'over' };
    return finish('timeout');
  }
  if (seat < 0 || st.players[seat].out) return { error: 'You’re not playing this one.' };
  let r;
  if (m === 'claim') {
    // A turn left too long: anyone else plays it for them (roll, buy nothing,
    // end). Two of those in a row and they're out.
    const late = st.turn;
    if (late === seat) return { error: 'It’s your turn.' };
    if (now - p.lastAt < TIMES.boardTurn) return { error: `${String(st.players[late].name).split(' ')[0]} has ${Math.ceil((p.lastAt + TIMES.boardTurn - now) / 60000)} more minutes.` };
    let x = { ...st, trade: null };
    const idle = (st.players[late].idle || 0) + 1;
    if (idle >= 2) {
      const q = empire.apply(x, late, 'resign', { rng, texts: s.texts });
      x = q.state;
    } else
      for (let k = 0; k < 6 && x.turn === late && x.phase !== 'over'; k++) {
        const mv = x.phase === 'buy' ? 'skip' : x.phase === 'roll' ? 'roll' : 'end';
        const q = empire.apply(x, late, mv, { rng, texts: s.texts });
        if (q.error) break;
        x = q.state;
      }
    x = { ...x, players: x.players.map((pl, i) => (i === late ? { ...pl, idle } : pl)) };
    r = { state: x };
  } else {
    if (!m.startsWith('m:') && m !== 'resign') return { error: 'Pick a move.' };
    r = empire.apply(st, seat, m === 'resign' ? 'resign' : m.slice(2), { rng, texts: s.texts });
    if (r.error) return { error: r.error };
    // Your own move: you're not idle.
    if (st.turn === seat) r.state = { ...r.state, players: r.state.players.map((pl, i) => (i === seat ? { ...pl, idle: 0 } : pl)) };
  }
  p.st = r.state;
  p.lastAt = now;
  // Only Trotbot seats left: it ends now, by net worth.
  if (p.st.phase !== 'over' && !p.st.players.some((pl) => !pl.out && !empire.isBot(pl.name))) p.st = { ...p.st, over: endNow(p.st, 'bots'), phase: 'over' };
  empireBots(p, s, rng);
  if (p.st.phase !== 'over' && !p.st.players.some((pl) => !pl.out && !empire.isBot(pl.name))) p.st = { ...p.st, over: endNow(p.st, 'bots'), phase: 'over' };
  bump();
  if (p.st.phase === 'over') return finish();
  p.turn = p.st.players[p.st.turn].name;
  return out();
}
// The end right now (a game left alone): most net worth wins.
function endNow(st, how) {
  const scores = st.players.map((pl, i) => (pl.out ? -1 : empire.worth(st, i)));
  const best = Math.max(...scores);
  const top = scores.map((v, i) => (v === best && !st.players[i].out ? i : -1)).filter((i) => i >= 0);
  return { how, winner: top.length === 1 ? top[0] : -1, worth: scores };
}
