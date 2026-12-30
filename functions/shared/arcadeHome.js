// The Arcade (4.0): its own place in the app instead of the #arcade channel.
// The games themselves don't change: every game is still a card in
// channels/arcade/messages (its hidden state in gameSecrets), started and
// played through the play function, the same as typing the command. This
// file is the Arcade's own logic, with no Firebase or React in it, so the
// app, demo mode, the server's share check and the tests all use the same:
//
//   GAMES, SHELVES          what the Arcade offers, shelf by shelf
//   sheetFor(name, args)    a game command typed anywhere → its start sheet,
//                           filled in from what was typed (arcadeCommand)
//   argsFor(game, opts)     a start sheet → the command's words, for play
//   loungeShows(m)          the Lounge: #arcade's talk without the raw cards
//   loungeState(...)        whether it's still loading, needs older pages, or is empty
//   waitingOn / liveNow /   the Arcade home's lists, from the same messages
//   recentOf
//   resultOf(m, me)         one line about a finished card ("won 240 on Crash")
//   shareFrom(...)          the server's check that a share is real, and the
//                           card it posts (functions/arcadeShare.js)
//   arcadeRoute(target)     old links (games, chat:arcade, /games) → the Arcade
//   gameLimitLeft(...)      today's game limit left (AWARD_CAPS.game)

import { BOARDS, BOARD_GAMES, BOARD_ICON, BOARD_LABEL, LEVELS as BOARD_LEVELS } from './boards.js';
import { BATTLESHIP_PRIZE, BOT, ICON as GAME_ICON, LABEL as GAME_LABEL, MULTI, battleshipMode, boardWords, chessWords, empireWords, isLive, parseChallenge } from './arcade.js';
import { CASINO, ECONOMY, parseBet, limitWin } from './casino.js';
import * as challenge from './challenge.js';
import * as battles from './battles.js';
import { AWARD_CAPS } from './coins.js';
import { coinsText } from './coinText.js';
import { looksLikeAmount } from './amount.js';
import { isCup } from './tournament.js';
import { isBot as isTrotbot } from './empire.js';
import { BOT_LEVEL, msBotCoins } from './funGames.js';

export const ARCADE_CONV = 'arcade';
// The shared card's command name (a server-only card, like the games').
export const SHARE = 'share';
// The view (Workspace VIEWS) and the old ways in that now lead here.
export const ARCADE_VIEW = 'arcade';

// ---------- the games ----------
// Each game: shelf, its icon and name, one line on how it works, who you
// can play (person: a teammate; bot: Trotbot, with its levels where it has
// them; anyone: an open game anyone joins), the bet (required, optional,
// none, or tickets), and the options its command takes.
const CASINO_LABEL = {
  slots: 'Slots',
  dice: 'Dice',
  coinflip: 'Coin flip',
  roulette: 'Roulette',
  blackjack: 'Blackjack',
  crash: 'Crash',
  mines: 'Mines',
  highlow: 'High-low',
  lottery: 'Lottery',
  jackpot: 'Jackpot',
};
const CASINO_ICON = { slots: '🎰', dice: '🎲', coinflip: '🪙', roulette: '🎡', blackjack: '🃏', crash: '🚀', mines: '💣', highlow: '🔼', lottery: '🎟️', jackpot: '💎' };
export const ECONOMY_LABEL = { daily: 'Daily bonus', work: 'Work', beg: 'Beg', rob: 'Rob' };
export const ECONOMY_ICON = { daily: '📅', work: '🛠️', beg: '🥺', rob: '🦹' };
export const ROULETTE_SPOTS = ['red', 'black', 'even', 'odd', 'low', 'high', 'number'];
const BOT_LEVELS3 = [
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
];
const FUN_LEVELS = [
  ['beginner', 'Beginner'],
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
  ['insane', 'Insane'],
];
const sideOpt = (game) => ({
  key: 'side',
  label: 'Your side',
  choices: [['', 'Random'], ...BOARDS[game].SIDES.map((s, i) => [String(i), s])],
});
const g = (id, shelf, line, more = {}) => ({
  id,
  shelf,
  icon: CASINO_ICON[id] || GAME_ICON[id] || BOARD_ICON[id] || '🎮',
  name: CASINO_LABEL[id] || GAME_LABEL[id] || BOARD_LABEL[id] || id,
  line,
  who: [],
  levels: null,
  bet: 'none',
  opts: [],
  ...more,
});
export const GAMES = [
  // Casino: you against the house, a bet each time.
  g('slots', 'casino', 'Spin three reels. Three of a kind pays up to 500×.', { bet: 'required' }),
  g('dice', 'casino', 'Your two dice against the house’s. Higher wins.', { bet: 'required' }),
  g('coinflip', 'casino', 'Call it. Right doubles your bet.', { bet: 'required', opts: [{ key: 'call', label: 'Your call', choices: [['heads', 'Heads'], ['tails', 'Tails']] }] }),
  g('roulette', 'casino', 'Pick a color, a kind or a number, then spin.', {
    bet: 'required',
    opts: [{ key: 'spot', label: 'Bet on', choices: ROULETTE_SPOTS.map((s) => [s, s === 'number' ? 'A number' : s[0].toUpperCase() + s.slice(1)]) }, { key: 'number', label: 'Number (0–36)', number: [0, 36], when: { spot: 'number' } }],
  }),
  g('blackjack', 'casino', 'Get closer to 21 than the dealer without going over.', { bet: 'required' }),
  g('crash', 'casino', 'The multiplier climbs. Cash out before the rocket crashes.', { bet: 'required' }),
  g('mines', 'casino', 'Open tiles for a bigger payout. Hit a bomb and it’s gone.', { bet: 'required', opts: [{ key: 'bombs', label: 'Bombs', number: [1, 20], def: 3 }] }),
  g('highlow', 'casino', 'Higher or lower than the last card? Keep the streak going.', { bet: 'required' }),
  g('lottery', 'casino', 'Tickets are 5 coins. Friday’s draw takes the whole pot.', { bet: 'tickets' }),
  g('jackpot', 'casino', 'A few tickets a day. At 6 PM one ticket wins the pot.', { bet: 'tickets', v4: true, feature: 'jackpot' }),
  // Board games: a teammate (a bet is optional) or Trotbot (just for fun).
  g('chess', 'board', 'The classic. Checkmate the king.', {
    who: ['person', 'bot'],
    levels: BOT_LEVELS3,
    bet: 'optional',
    opts: [{ key: 'color', label: 'Your color', choices: [['random', 'Random'], ['white', 'White'], ['black', 'Black']] }],
  }),
  ...BOARD_GAMES.map((id) =>
    g(
      id,
      'board',
      {
        checkers: 'Jump their pieces. Reach the far row for a king.',
        reversi: 'Trap their discs between yours to turn them over.',
        dots: 'Draw lines. Close a box to keep it and go again.',
        mancala: 'Sow seeds around the board and fill your store.',
        fiveinrow: 'Five in a line on a big 15×15 board.',
        backgammon: 'Race your checkers home with the dice.',
        morris: 'Make three in a line to take a piece.',
      }[id],
      { who: ['person', 'bot'], levels: BOT_LEVELS3, bet: 'optional', opts: [sideOpt(id)], v4: true },
    ),
  ),
  g('connect4', 'board', 'Drop discs. Four in a row wins.', { who: ['person', 'bot'], bet: 'optional' }),
  g('tictactoe', 'board', 'Three in a row on a 3×3 grid.', { who: ['person', 'bot'], bet: 'optional' }),
  g('battleship', 'board', 'Hide your fleet, then find theirs.', {
    who: ['person', 'bot'],
    bet: 'optional',
    opts: [{ key: 'mode', label: 'Rules', choices: [['classic', 'Classic'], ['hitagain', 'A hit goes again']] }],
  }),
  g('empire', 'board', 'Buy lab spaces, collect rent, trade. 2 to 4 players.', { who: ['people', 'bot', 'anyone'], levels: BOT_LEVELS3, bet: 'optional', v4: true }),
  // Party: quick games with the team.
  g('rps', 'party', 'Rock, paper, scissors. Best pick wins.', { who: ['person', 'bot'], bet: 'optional' }),
  g('duel', 'party', 'Quick draw: the first to tap after DRAW! wins.', { who: ['person', 'bot'], bet: 'optional' }),
  g('trivia', 'party', 'FTC trivia. The first right answer wins 8 coins.', { who: ['anyone'] }),
  g('hangman', 'party', 'Guess the robotics word together.', { who: ['anyone'] }),
  g('typerace', 'party', 'Race to type a sentence. No pasting.', { who: ['anyone'] }),
  g('heist', 'party', 'Start a crew. More people, better odds.', { who: ['anyone'], bet: 'required' }),
  g('challenge', 'party', 'The same flip or roll for the same bet. Winner takes both.', {
    who: ['person'],
    bet: 'required',
    opts: [
      { key: 'kind', label: 'Game', choices: [['coinflip', 'Coin flip'], ['dice', 'Dice']] },
      { key: 'call', label: 'Your call', choices: [['heads', 'Heads'], ['tails', 'Tails']], when: { kind: 'coinflip' } },
    ],
  }),
  // Solo: Tetris and Minesweeper, alone, against Trotbot, or a race.
  g('tetris', 'solo', 'Clear lines. Alone, against Trotbot, or race a teammate.', {
    name: 'Tetris',
    who: ['solo', 'bot', 'person'],
    levels: FUN_LEVELS,
    bet: 'optional',
    opts: [{ key: 'mode', label: 'Mode', choices: [['marathon', 'Marathon'], ['sprint', 'Sprint (40 lines)'], ['ultra', 'Ultra (2 minutes)']], whoIs: 'solo' }],
  }),
  g('minesweep', 'solo', 'Clear the board without a boom. Alone, Trotbot, or a race.', {
    name: 'Minesweeper',
    who: ['solo', 'bot', 'person'],
    levels: FUN_LEVELS,
    bet: 'optional',
    opts: [{ key: 'board', label: 'Board', choices: [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['expert', 'Expert']] }],
  }),
  // Pets.
  g('battle', 'pets', 'Your pet against a teammate’s, move by move.', { who: ['person'], bet: 'optional', feature: 'petBattles', opts: [{ key: 'pet', label: 'Your pet', pets: true }] }),
];
export const GAME_BY_ID = Object.fromEntries(GAMES.map((x) => [x.id, x]));
export const SHELVES = [
  ['casino', 'Casino'],
  ['board', 'Board games'],
  ['party', 'Party'],
  ['solo', 'Solo'],
  ['pets', 'Pets'],
];
// The pet mini-games (PetGames.jsx): they open as they are, and pay XP, never coins.
export const PET_GAMES = ['hop', 'rally', 'jam', 'stack', 'catch', 'putt', 'defense', 'run', 'pads', 'drums'];
// Every command that is a game: typed anywhere, it opens its start sheet.
export const SHEET_COMMANDS = GAMES.map((x) => x.id);
// The coin commands the Arcade's header runs as they are.
export const COIN_BUTTONS = ECONOMY;

// ---------- a typed command → its start sheet ----------
const words = (args) =>
  String(args || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
const lower = (w) => String(w).toLowerCase();
// A bet word as typed ("20", "2k", "half", "25%"), or ''.
const betWordOf = (w) => (w && (looksLikeAmount(w) || /^(all|max|half|\d+(?:\.\d+)?%)$/i.test(w)) ? w : '');
const isBot = (them) => them === BOT;

// sheetFor('chess', '@Sam black 20', roster) → { game: 'chess', who: 'person',
// person: 'Sam Lee', bet: '20', color: 'black' }. Anything it can't read stays
// as the sheet's default (the sheet shows everything, so nothing is lost).
// null: not a game (the command runs as before).
export function sheetFor(name, args = '', roster = []) {
  const game = GAME_BY_ID[name];
  if (!game) return null;
  const w = words(args);
  const out = { game: name, who: game.who[0] || '', person: '', people: [], level: '', bet: '' };
  for (const o of game.opts) if (o.choices) out[o.key] = o.def ?? o.choices[0][0];
  for (const o of game.opts) if (o.number) out[o.key] = o.def != null ? String(o.def) : '';
  const setPerson = (them) => {
    if (!them) return;
    if (isBot(them)) out.who = 'bot';
    else if (roster.includes(them)) {
      out.who = 'person';
      out.person = them;
    }
  };
  if (game.shelf === 'casino') {
    if (name === 'lottery' || name === 'jackpot') {
      out.bet = /^\d+$/.test(w[0] || '') ? w[0] : '';
      return out;
    }
    out.bet = betWordOf(w[0]) || '';
    if (name === 'coinflip' && /^t/i.test(w[1] || '')) out.call = 'tails';
    if (name === 'roulette' && w[1]) {
      const s = lower(w[1]);
      if (/^\d{1,2}$/.test(s) && Number(s) <= 36) Object.assign(out, { spot: 'number', number: s });
      else if (ROULETTE_SPOTS.includes(s)) out.spot = s;
      else if (s === 'green') Object.assign(out, { spot: 'number', number: '0' });
    }
    if (name === 'mines' && /^\d{1,2}$/.test(w[1] || '')) out.bombs = String(Math.min(20, Math.max(1, Number(w[1]))));
    return out;
  }
  if (name === 'challenge') {
    const p = challenge.parseWords(w, roster);
    if (p.known && !isBot(p.them)) out.person = p.them;
    if (p.kind) out.kind = p.kind;
    if (p.call) out.call = p.call;
    out.bet = p.betWord || '';
    return out;
  }
  if (name === 'battle') {
    const p = battles.parseWords(w, roster);
    if (p.known && !isBot(p.them)) out.person = p.them;
    out.bet = p.betWord || '';
    if (p.born != null) out.pet = String(p.born);
    return out;
  }
  if (name === 'heist') {
    out.bet = betWordOf(w[0]) || '';
    return out;
  }
  if (['trivia', 'hangman', 'typerace'].includes(name)) return out;
  if (name === 'empire') {
    const p = empireWords(w, roster);
    out.people = p.people.filter((n) => n && roster.includes(n)).slice(0, 3);
    out.who = p.bots.length && !out.people.length ? 'bot' : out.people.length ? 'people' : 'people';
    if (p.bots.length) out.level = p.bots[0];
    out.bet = p.bet ? String(p.bet) : '';
    return out;
  }
  if (name === 'tetris' || name === 'minesweep') {
    // "/tetris @Sam", "/tetris bot insane", "/tetris sprint", "/minesweep expert".
    const has = (x) => w.some((y) => lower(y).replace(/^@/, '') === x);
    const levels = FUN_LEVELS.map(([v]) => v);
    const named = w.map((y) => lower(y).replace(/^@/, '')).filter((y) => !levels.includes(y) && !['bot', 'trotbot', 'marathon', 'sprint', 'ultra', 'intermediate', 'expert'].includes(y) && !betWordOf(y));
    const them = named.length ? parseChallenge(named, roster).them : null;
    const boardWord = ['intermediate', 'expert'].find(has) || (name === 'minesweep' && has('beginner') && !has('bot') && !has('trotbot') ? 'beginner' : '');
    if (name === 'minesweep' && boardWord) out.board = boardWord;
    if (them && !isBot(them) && roster.includes(them)) {
      out.who = 'person';
      out.person = them;
      out.bet = betWordOf(w[w.length - 1]) || '';
      return out;
    }
    const botLevel = levels.filter((x) => x !== 'beginner').find(has) || ((has('bot') || has('trotbot') || name === 'tetris') && has('beginner') ? 'beginner' : '');
    const alone = name === 'tetris' ? ['marathon', 'sprint', 'ultra'].find(has) : '';
    if (has('bot') || has('trotbot') || (botLevel && !alone)) {
      out.who = 'bot';
      out.level = botLevel || 'medium';
    } else {
      out.who = 'solo';
      if (alone) out.mode = alone;
    }
    return out;
  }
  // Two-player games: a person or Trotbot, a bet, and the game's own words.
  let rest = w;
  if (name === 'chess') {
    const c = chessWords(w);
    out.color = c.color;
    rest = c.rest;
    if (w.some((x) => BOT_LEVELS3.some(([v]) => v === lower(x)))) out.level = c.level;
  } else if (BOARDS[name]) {
    const b = boardWords(name, w);
    out.side = b.side == null ? '' : String(b.side);
    rest = b.rest;
    if (w.some((x) => BOARD_LEVELS.includes(lower(x)))) out.level = b.level;
  } else if (name === 'battleship') {
    const b = battleshipMode(w);
    out.mode = b.mode;
    rest = b.rest;
  }
  const { them, betWord } = parseChallenge(rest, roster);
  setPerson(them);
  out.bet = betWord || '';
  if (out.who === 'bot' && game.levels && !out.level) out.level = 'medium';
  return out;
}

// A command typed anywhere, for someone with the Arcade: { sheet } a game's
// start sheet, { route } the Arcade itself (/games, /tournament), { economy }
// a coin command to run in #arcade, or null (it runs as it always did).
// "/tetris tournament <id>" (the market's Play) still opens the game.
export function arcadeCommand(name, args = '', roster = []) {
  if (name === 'games') return { route: { tab: 'home' } };
  if (name === 'tournament') return { route: { tab: 'home', tourneys: true } };
  if ((name === 'tetris' || name === 'minesweep') && /\btournament\b/i.test(String(args || ''))) return null;
  const sheet = sheetFor(name, args, roster);
  if (sheet) return { sheet };
  if (ECONOMY.includes(name)) return { economy: name };
  return null;
}

// ---------- a start sheet → the command's words ----------
// The same words someone would type, so play runs exactly as the command
// does (every check, limit and payout is the server's, as before).
// Returns { args } or { error } (something the sheet still needs).
export function argsFor(sheet) {
  const game = GAME_BY_ID[sheet?.game];
  if (!game) return { error: 'Which game?' };
  const name = game.id;
  const bet = String(sheet.bet || '').trim();
  const at = (n) => `@${n}`;
  if (game.shelf === 'casino') {
    if (name === 'lottery' || name === 'jackpot') {
      if (!/^\d+$/.test(bet) || Number(bet) < 1) return { error: 'How many tickets?' };
      return { args: [bet] };
    }
    if (!bet) return { error: 'How much do you want to bet?' };
    if (name === 'coinflip') return { args: [bet, sheet.call === 'tails' ? 'tails' : 'heads'] };
    if (name === 'roulette') {
      if (sheet.spot === 'number') {
        const n = Number(sheet.number);
        if (!/^\d{1,2}$/.test(String(sheet.number || '')) || n > 36) return { error: 'Pick a number from 0 to 36.' };
        return { args: [bet, String(n)] };
      }
      return { args: [bet, ROULETTE_SPOTS.includes(sheet.spot) ? sheet.spot : 'red'] };
    }
    if (name === 'mines') {
      const n = Math.min(20, Math.max(1, Math.round(Number(sheet.bombs) || 3)));
      return { args: [bet, String(n)] };
    }
    return { args: [bet] };
  }
  if (name === 'challenge') {
    if (!sheet.person) return { error: 'Pick a teammate.' };
    if (!bet) return { error: 'How much do you want to bet?' };
    const kind = sheet.kind === 'dice' ? 'dice' : 'coinflip';
    return { args: [at(sheet.person), kind, ...(kind === 'coinflip' ? [sheet.call === 'tails' ? 'tails' : 'heads'] : []), bet] };
  }
  if (name === 'heist') return bet ? { args: [bet] } : { error: 'How much does everyone put in?' };
  if (['trivia', 'hangman', 'typerace'].includes(name)) return { args: [] };
  if (name === 'battle') {
    if (!sheet.person) return { error: 'Pick a teammate.' };
    return { args: [at(sheet.person), ...(sheet.pet ? [`mine:${sheet.pet}`] : []), ...(bet ? [bet] : [])] };
  }
  if (name === 'empire') {
    const people = (sheet.people || []).slice(0, 3);
    if (sheet.who === 'bot') return { args: ['bot', ...(sheet.level ? [sheet.level] : [])] };
    if (!people.length && sheet.who !== 'anyone') return { error: 'Pick who to invite.' };
    return { args: [...people.map(at), ...(bet ? [bet] : [])] };
  }
  if (name === 'tetris' || name === 'minesweep') {
    if (sheet.who === 'person') {
      if (!sheet.person) return { error: 'Pick a teammate.' };
      return { args: [at(sheet.person), ...(name === 'minesweep' && sheet.board ? [sheet.board] : []), ...(bet ? [bet] : [])] };
    }
    if (sheet.who === 'bot') return { args: ['bot', sheet.level || 'medium', ...(name === 'minesweep' && sheet.board && sheet.board !== 'beginner' ? [sheet.board] : [])] };
    return { args: name === 'tetris' ? [sheet.mode || 'marathon'] : [sheet.board || 'beginner'] };
  }
  // Two-player games.
  const vsBot = sheet.who === 'bot';
  if (!vsBot && !sheet.person) return { error: 'Pick a teammate, or play Trotbot.' };
  if (vsBot && bet && name !== 'rps') return { error: 'Games with Trotbot are just for fun: no bet.' };
  const extra = [];
  if (name === 'chess' && sheet.color && sheet.color !== 'random') extra.push(sheet.color);
  if (BOARDS[name] && sheet.side !== '' && sheet.side != null) {
    const word = Object.entries(BOARDS[name].COLOR_WORDS).find(([, v]) => String(v) === String(sheet.side))?.[0];
    if (word) extra.push(word);
  }
  if (name === 'battleship' && sheet.mode === 'hitagain') extra.push('hitagain');
  if (vsBot && game.levels && sheet.level) extra.push(sheet.level);
  return { args: [vsBot ? '@Trotbot' : at(sheet.person), ...extra, ...(bet ? [bet] : [])] };
}
// What a Tetris or Minesweeper sheet opens when it isn't a race (GameHost's
// openGame: the same as typing it, games/launch.js gameArgs).
export const funLaunch = (sheet) =>
  sheet.game === 'tetris'
    ? sheet.who === 'bot'
      ? { game: 'tetris', mode: 'bot', botLevel: sheet.level || 'medium' }
      : { game: 'tetris', mode: sheet.mode || 'marathon' }
    : sheet.who === 'bot'
      ? { game: 'minesweep', mode: 'bot', botLevel: sheet.level || 'medium', level: sheet.board || 'beginner' }
      : { game: 'minesweep', mode: 'solo', level: sheet.board || 'beginner' };
// The sheet starts the game in the Arcade (play), or opens the game screen.
export const sheetRuns = (sheet) => !((sheet.game === 'tetris' || sheet.game === 'minesweep') && sheet.who !== 'person');

// ---------- what a start sheet remembers ----------
// Who you last played with and Trotbot's level, so the next game's sheet
// opens on them (every sheet used to go back to "A teammate"). Kept on the
// device: { who, person, level } for games between two players, and the same
// under `solo` for Tetris and Minesweeper, which start alone and have their
// own levels. Never the bet.
const memoryOf = (game) => {
  if (!game?.who.includes('bot') || game.id === 'empire') return game?.who.length === 1 && game.who[0] === 'person' ? 'person' : '';
  return game.shelf === 'solo' ? 'solo' : 'two';
};
export function rememberSheet(last, sheet) {
  const kind = memoryOf(GAME_BY_ID[sheet?.game]);
  const was = last && typeof last === 'object' ? last : {};
  if (!kind) return was;
  const person = sheet.who === 'person' || kind === 'person' ? sheet.person : '';
  if (kind === 'person') return person ? { ...was, person } : was;
  const old = (kind === 'solo' ? was.solo : was) || {};
  const now = { ...old, who: sheet.who, ...(person && { person }), ...(sheet.who === 'bot' && sheet.level && { level: sheet.level }) };
  return kind === 'solo' ? { ...was, solo: now } : now;
}
// A fresh sheet (from a game's tile) with what's remembered filled in. Only
// what this game offers, and only people still on the team.
export function withLast(sheet, last, roster = []) {
  const game = GAME_BY_ID[sheet?.game];
  const kind = memoryOf(game);
  if (!kind || !last || typeof last !== 'object') return sheet;
  const from = (kind === 'solo' ? last.solo : last) || {};
  const person = roster.includes(from.person) ? from.person : roster.includes(last.person) ? last.person : '';
  if (kind === 'person') return person ? { ...sheet, person } : sheet;
  const who = game.who.includes(from.who) ? from.who : '';
  if (!who) return sheet;
  const out = { ...sheet, who };
  if (who === 'person') out.person = person;
  if (who === 'bot' && game.levels) out.level = game.levels.some(([v]) => v === from.level) ? from.level : 'medium';
  return out;
}
// Is a teammate still to be picked? Send invite waits for it.
export function needsPick(sheet) {
  const game = GAME_BY_ID[sheet?.game];
  if (!game) return false;
  if (sheet.who === 'people') return !(sheet.people || []).length;
  return (sheet.who === 'person' || (game.who.length === 1 && game.who[0] === 'person')) && !sheet.person;
}
// Does the button send someone an invite (or just start the game)?
export const sendsInvite = (sheet) => ['person', 'people'].includes(sheet?.who);
// Dice and Coin flip ask "Play with" before you start, like the other games:
// with a teammate they're the challenge (the same flip or roll, winner takes
// both), which only showed up after you'd played alone. The call and the bet
// come along both ways.
const ALONE = ['dice', 'coinflip'];
export const playWithWho = (sheet) => (ALONE.includes(sheet?.game) ? 'solo' : sheet?.game === 'challenge' && ALONE.includes(sheet.from) ? 'person' : '');
export function playWith(sheet, who) {
  const now = playWithWho(sheet);
  if (!now || now === who) return sheet;
  if (who === 'person') return { ...sheetFor('challenge'), kind: sheet.game, call: sheet.call || 'heads', bet: sheet.bet, person: sheet.person || '', from: sheet.game };
  return { ...sheetFor(sheet.from), ...(sheet.from === 'coinflip' && { call: sheet.call }), bet: sheet.bet, person: sheet.person };
}
// What a game against Trotbot pays, in words. Tetris and Minesweeper do pay
// for beating it (funGames.js coinsFor), and Battleship for sinking its fleet
// (arcade.js BATTLESHIP_PRIZE). The rest are for fun.
// The day's limit for game coins counts here too.
const LIMIT = ', unless you’re out of game coins for today';
export function botPayLine(sheet) {
  if (sheet.game === 'battleship') return `No bet against Trotbot. Sinking its whole fleet pays ${BATTLESHIP_PRIZE.bot} coins${LIMIT}.`;
  const fun = sheet.game === 'tetris' || sheet.game === 'minesweep';
  if (!fun) return 'Games with Trotbot are just for fun: no bet.';
  const bonus = (BOT_LEVEL[sheet.level] || BOT_LEVEL.medium).coins;
  const n = sheet.game === 'tetris' ? bonus : msBotCoins(sheet.board || 'beginner', bonus);
  return n > 0 ? `No bet against Trotbot. Beating it pays ${n} coin${n === 1 ? '' : 's'}${LIMIT}.` : 'No bet against Trotbot, and no coins on this board and level.';
}
// Number keys for the bet box, unless it holds a word ("half", "2k") that
// came with a typed command.
export const betKeys = (bet) => (/^\d*$/.test(String(bet ?? '').trim()) ? 'numeric' : 'text');

// ---------- the Lounge ----------
// The cards the Arcade shows in its own lists (a game, a casino or coin
// result, a tournament): the Lounge leaves them out. People's messages,
// shared items, a posted Tetris score and Trotbot's announcements (a
// tournament result, a jackpot winner, a big win) stay.
const CARD_NAMES = new Set([...MULTI, ...CASINO, ...ECONOMY, 'tourney']);
export function loungeShows(m) {
  if (!m || typeof m !== 'object') return false;
  const c = m.cmd;
  if (!c || typeof c !== 'object') return true;
  if (c.name === SHARE || c.share === true) return true;
  // A jackpot draw, posted by Trotbot: an announcement.
  if (c.name === 'jackpot' && c.draw) return true;
  return !CARD_NAMES.has(c.name);
}

// The Lounge reads #arcade's newest page, and a busy day of games fills that
// with cards it leaves out. It goes back a page at a time until there's
// something to read (LOUNGE_FEW messages), but not forever (LOUNGE_PAGES).
// loaded: the newest page is here; more: there are older ones; pages: how many
// were fetched by themselves; failed: the last one didn't load. Gives what the
// Lounge should do or say: loading, fetch, shown, empty, quiet or failed.
export const LOUNGE_FEW = 5;
export const LOUNGE_PAGES = 3;
export function loungeState({ loaded, shown, more, pages, failed }) {
  if (!loaded) return 'loading';
  if (shown >= LOUNGE_FEW) return 'shown';
  if (failed) return shown ? 'shown' : 'failed';
  if (more && pages < LOUNGE_PAGES) return 'fetch';
  if (shown) return 'shown';
  return more ? 'quiet' : 'empty';
}

// From when on the Lounge keeps its older pages live (edits, reactions,
// deletes), or null for not at all. A live copy reads everything since then
// again, so there's none until it's done going back, and then only from the
// oldest message it shows: the game cards before that one aren't on screen.
export const loungeLiveAt = (older, talk) => (talk === 'fetch' ? null : (older.find(loungeShows)?.at ?? null));

// ---------- the home's lists ----------
const CASINO_LIVE = ['blackjack', 'crash', 'mines', 'highlow'];
const OPEN_TO_ALL = ['heist', 'trivia', 'hangman', 'typerace'];
const playersOf = (c) => {
  const p = c?.game || {};
  return [p.a, p.b, ...(Array.isArray(p.crew) ? p.crew : []), ...(Array.isArray(p.seats) ? p.seats.map((s) => s?.name) : [])].filter(Boolean);
};
export const isPlayer = (m, me) => playersOf(m?.cmd).includes(me) || (m?.by === me && CASINO.includes(m?.cmd?.name));
// Who gets Play again on a finished game: its players, and anyone looking at
// one of the free games the whole team plays (nobody is listed on their cards).
export const canReplay = (m, me) => isPlayer(m, me) || ['trivia', 'hangman', 'typerace'].includes(m?.cmd?.name);
// A card that's still going.
export function cardLive(m) {
  const c = m?.cmd;
  if (!c) return false;
  if (CASINO_LIVE.includes(c.name)) return c.status === 'playing';
  if (c.name === 'tourney') return ['signup', 'playing'].includes(c.status);
  return MULTI.includes(c.name) && isLive(c.status);
}
// Whose move it is on a live game card, as a name ('' when nobody's in
// particular: a race, a duel, trivia).
function turnOf(c) {
  const p = c.game || {};
  if (c.status === 'placing') return '';
  return p.turn || '';
}
// Why a live card waits on me, or '' when it doesn't.
export function waitReason(m, me) {
  const c = m?.cmd;
  if (!c || !cardLive(m)) return '';
  const p = c.game || {};
  if (CASINO_LIVE.includes(c.name)) return m.by === me ? 'finish' : '';
  if (c.name === 'tourney') return '';
  if (c.status === 'open') {
    if (p.b === me && p.a !== me) return 'invite';
    if (Array.isArray(p.invited) && p.invited.includes(me) && !playersOf(c).includes(me)) return 'invite';
    return '';
  }
  if (!playersOf(c).includes(me)) return '';
  if (c.status === 'placing') return Array.isArray(p.placed) && p.placed.includes(me) ? '' : 'place';
  if (c.name === 'rps') return Array.isArray(p.picked) && p.picked.includes(me) ? '' : 'pick';
  if (c.name === 'battle') return 'pick';
  if (c.name === 'duel') return 'play';
  if (c.name === 'tetris' || c.name === 'minesweep') return p.results?.[me] ? '' : 'play';
  if (OPEN_TO_ALL.includes(c.name)) return '';
  return turnOf(c) === me ? 'turn' : '';
}
// When a waiting card runs out (ms), or 0 when it doesn't say.
export function leftAt(m) {
  const c = m?.cmd || {};
  const p = c.game || {};
  if (c.status === 'open') return p.expiresAt || p.endsAt || p.startAt || 0;
  if (c.status === 'placing') return p.placeBy || 0;
  return p.endsAt || 0;
}
const recency = (m) => Math.max(m?.at || 0, m?.cmd?.game?.lastAt || 0);
const byNewest = (a, b) => recency(b) - recency(a);
// Waiting on you: invites to you, your move, your unfinished casino game.
export function waitingOn(msgs = [], me) {
  return msgs
    .filter((m) => !m.deleted && waitReason(m, me))
    .sort(byNewest)
    .map((m) => ({ m, why: waitReason(m, me), until: leftAt(m) }));
}
// The waiting list in two: games a teammate is in (these make the red number,
// and come first), and your own: against Trotbot, or a casino game you didn't
// finish. Nobody's waiting on those, and a pile of them buried everything, so
// they're one Continue row, one entry a game: its newest, with how many.
export function splitWaiting(waiting = [], me = '') {
  const team = [];
  const solo = new Map();
  for (const w of waiting) {
    const game = w.m.cmd.name;
    // An invite is always from someone (you aren't in it yet).
    if (w.why === 'invite' || playersOf(w.m.cmd).some((n) => n !== me && !isTrotbot(n))) team.push(w);
    else if (solo.has(game)) solo.get(game).n += 1;
    else solo.set(game, { ...w, game, n: 1 });
  }
  return { team, solo: [...solo.values()] };
}
// Live now: games anyone can join or watch, tournaments signing up or going,
// and your own games waiting on someone else.
export function liveNow(msgs = [], me) {
  return msgs
    .filter((m) => !m.deleted && cardLive(m) && !waitReason(m, me))
    .filter((m) => m.cmd.name !== 'tourney')
    .filter((m) => !CASINO_LIVE.includes(m.cmd.name))
    .sort(byNewest)
    .map((m) => {
      const c = m.cmd;
      const mine = playersOf(c).includes(me) || m.by === me;
      const open = c.status === 'open' && (OPEN_TO_ALL.includes(c.name) || (c.name === 'empire' && !playersOf(c).includes(me)));
      return { m, kind: mine ? 'mine' : open || OPEN_TO_ALL.includes(c.name) ? 'join' : 'watch' };
    });
}
// The tournaments on their cards: signing up, going, or just finished.
export const tourneysOf = (msgs = []) => msgs.filter((m) => !m.deleted && m.cmd?.name === 'tourney' && m.cmd.status !== 'cancelled').sort((a, b) => recency(b) - recency(a));
export const isCatCup = (m) => isCup(m?.cmd?.game);

// ---------- one line about a result ----------
const first = (n) => (n === BOT ? 'Trotbot' : String(n || '').split(' ')[0]);
const nameOf = (id) => CASINO_LABEL[id] || ECONOMY_LABEL[id] || GAME_LABEL[id] || BOARD_LABEL[id] || id;
const iconOf = (id) => CASINO_ICON[id] || ECONOMY_ICON[id] || GAME_ICON[id] || BOARD_ICON[id] || '🎮';
const x = (n) => `${Number(n).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')}×`;
// { game, icon, title, line, net, who, win } for a finished card, from the
// viewpoint of `me` (or its player). null: nothing to say (a card that's
// still going, or one that isn't a game).
export function resultOf(m, me = '') {
  const c = m?.cmd;
  if (!c || m.deleted) return null;
  const name = c.name;
  const by = m.by;
  if (CASINO.includes(name) && name !== 'lottery' && name !== 'jackpot') {
    if (c.status === 'playing' || c.net == null) return null;
    const p = c.game || {};
    const net = Number(c.net) || 0;
    const at = name === 'crash' && c.game?.status === 'cashed' ? ` at ${x(p.at)}` : name === 'mines' && p.status === 'cashed' ? ` at ${x(p.multiplier)}` : '';
    const line = net > 0 ? `won ${coinsText(net)} on ${nameOf(name)}${at}` : net < 0 ? `lost ${coinsText(-net)} on ${nameOf(name)}` : limitWin(c) ? `won on ${nameOf(name)}${at}, but hit the coin limit` : `got the bet back on ${nameOf(name)}`;
    return { game: name, icon: iconOf(name), who: by, line, net, win: net > 0, title: nameOf(name) };
  }
  if (ECONOMY.includes(name)) {
    const a = Number(c.amount) || 0;
    const line =
      name === 'daily'
        ? `got the daily bonus: ${coinsText(a)} (${c.streak || 1}-day streak)`
        : name === 'work'
          ? `worked and earned ${coinsText(a)}`
          : name === 'beg'
            ? a > 0
              ? `begged and got ${coinsText(a)}`
              : 'begged and got nothing'
            : c.ok
              ? `robbed ${first(c.to)} and got away with ${coinsText(a)}`
              : `got caught robbing ${first(c.to)} and paid a ${coinsText(a)} fine`;
    const net = name === 'rob' && !c.ok ? -a : a;
    return { game: name, icon: iconOf(name), who: by, line, net, win: net > 0, title: nameOf(name) };
  }
  if (MULTI.includes(name)) {
    if (cardLive(m) || c.share) return null;
    const p = c.game || {};
    const label = nameOf(name);
    if (['declined', 'cancelled', 'expired', 'nobody', 'nopick'].includes(p.how)) return null;
    if (name === 'heist') {
      const net = p.ok ? (Number(p.each) || 0) - (Number(p.bet) || 0) : -(Number(p.bet) || 0);
      return { game: name, icon: iconOf(name), who: (p.crew || [])[0] || by, line: p.ok ? `pulled off a heist: everyone got ${coinsText(p.each || 0)}` : 'got caught on a heist', net, win: !!p.ok, title: label };
    }
    if (name === 'typerace') {
      const top = (p.results || [])[0];
      return top ? { game: name, icon: iconOf(name), who: top.name, line: `won the type race at ${top.wpm} WPM`, net: 0, win: true, title: label } : null;
    }
    if (name === 'trivia' || name === 'hangman') {
      const w = p.winner || p.solver || '';
      return w ? { game: name, icon: iconOf(name), who: w, line: name === 'hangman' ? `solved the hangman word${p.word ? ` “${p.word}”` : ''}` : 'got the trivia question first', net: 0, win: true, title: label } : null;
    }
    const winner = p.winner || '';
    const pot = (Number(p.bet) || 0) * 2;
    const viewer = me && playersOf(c).includes(me) ? me : winner || p.a || by;
    if (!winner) return { game: name, icon: iconOf(name), who: viewer, line: `tied at ${label}`, net: 0, win: false, title: label };
    const other = playersOf(c).find((n) => n !== winner) || '';
    const line = `beat ${first(other)} at ${label}${pot > 0 ? ` and won ${coinsText(pot)}` : ''}`;
    if (viewer === winner || !playersOf(c).includes(viewer)) return { game: name, icon: iconOf(name), who: winner, line, net: pot > 0 ? pot / 2 : 0, win: true, title: label };
    return { game: name, icon: iconOf(name), who: viewer, line: `lost to ${first(winner)} at ${label}`, net: -(pot / 2), win: false, title: label };
  }
  return null;
}
// Recent: finished games and results, big wins and shared things, newest first.
export function recentOf(msgs = [], me = '', limit = 20) {
  const out = [];
  for (const m of [...msgs].sort((a, b) => (b.at || 0) - (a.at || 0))) {
    if (m.deleted) continue;
    if (m.cmd?.name === SHARE) out.push({ m, kind: 'share' });
    else if (String(m.id || '').startsWith('bigwin-') || (m.bot && m.four === true) || (m.cmd?.name === 'jackpot' && m.cmd.draw)) out.push({ m, kind: 'news' });
    else {
      const r = resultOf(m, me);
      if (r) out.push({ m, kind: 'result', r });
    }
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- sharing ----------
// What can be shared, and the card the server posts. The server reads the
// thing itself (never the app's word) and calls this; demo mode does the
// same. Each kind's `key` names the thing: one share per thing per place.
export const SHARE_KINDS = ['result', 'invite', 'tourney', 'fun', 'pet', 'week'];
export const SHARE_TEXT_MAX = 160;
// Where a share can go: #arcade's Lounge, another channel, or a DM.
export const shareKeyOf = (kind, id) => `${kind}-${String(id).replace(/[^\w-]/g, '').slice(0, 60)}`;
// The message id of a share: the same thing in the same place is the same
// message, so a second tap (or another phone) finds it already there.
export const shareMsgId = (key, personId) => `share-${key}-${personId}`.slice(0, 140);
const cleanKind = (k) => (SHARE_KINDS.includes(k) ? k : '');
// src: what the server read: { m } a game card (result, invite, tourney), { s }
// a funGames session, { best } a pet game's best, { week } this week's board.
// Returns { error } or { card: { kind, game, icon, title, line, button, open, … }, key }.
export function shareFrom(kind, src, me) {
  kind = cleanKind(kind);
  if (!kind || !me) return { error: 'That can’t be shared.' };
  const who = first(me);
  if (kind === 'result') {
    const m = src?.m;
    if (!m?.cmd) return { error: 'That game is gone.' };
    if (cardLive(m)) return { error: 'That game isn’t over yet.' };
    const r = resultOf(m, me);
    if (!r) return { error: 'That one has nothing to share.' };
    const mine = isPlayer(m, me) || r.who === me;
    if (!mine) return { error: 'Only the people who played can share it.' };
    if (r.who !== me) return { error: 'Share your own results.' };
    return {
      key: shareKeyOf('result', m.id),
      card: { kind, game: r.game, icon: r.icon, title: r.title, line: `${who} ${r.line}`, net: r.net, win: r.win, ref: m.id, button: 'Play', open: `arcade:play/${r.game}` },
    };
  }
  if (kind === 'invite') {
    const m = src?.m;
    const c = m?.cmd;
    if (!c || !MULTI.includes(c.name)) return { error: 'That game is gone.' };
    if (c.status !== 'open') return { error: 'That game already started.' };
    const p = c.game || {};
    const canAsk = p.a === me || (c.name === 'heist' && (p.crew || [])[0] === me) || (c.name === 'empire' && playersOf(c)[0] === me) || (c.name === 'typerace' && m.by === me);
    if (!canAsk) return { error: 'Share your own invites.' };
    const label = nameOf(c.name);
    const bet = Number(p.bet) || 0;
    return {
      key: shareKeyOf('invite', m.id),
      card: {
        kind,
        game: c.name,
        icon: iconOf(c.name),
        title: label,
        line: c.name === 'heist' ? `${who} is putting a heist crew together` : `${who} wants to play ${label}`,
        bet,
        until: leftAt(m),
        ref: m.id,
        button: c.name === 'heist' ? 'Join the crew' : 'Join',
        open: `arcade:game/${m.id}`,
      },
    };
  }
  if (kind === 'tourney') {
    const m = src?.m;
    const t = m?.cmd?.name === 'tourney' ? m.cmd.game || {} : null;
    if (!t) return { error: 'That tournament is gone.' };
    if (t.status === 'cancelled') return { error: 'That tournament was called off.' };
    const cup = isCup(t);
    const name = String(t.name || (cup ? 'Cat Cup' : 'Tournament')).slice(0, 40);
    const line =
      t.status === 'signup'
        ? `${name}: sign up now`
        : t.status === 'done'
          ? `${name}: ${first(t.winner)} won${t.second ? `, ${first(t.second)} second` : ''}`
          : `${name}: the bracket is on`;
    return {
      key: shareKeyOf('tourney', `${m.id}-${t.status}`),
      card: { kind, game: 'tourney', icon: cup ? '🐱' : '🏆', title: cup ? 'Cat Cup' : 'Tournament', line, ref: m.id, button: t.status === 'signup' ? 'Sign up' : 'See the bracket', open: `arcade:tourney/${m.id}` },
    };
  }
  if (kind === 'fun') {
    const s = src?.s;
    if (!s || s.person !== me) return { error: 'Share your own games.' };
    if (!s.done || s.problem) return { error: 'That game can’t be shared.' };
    if (s.mode === 'race' || s.mode === 'tournament') return { error: 'That one’s already on its card.' };
    const label = s.game === 'tetris' ? 'Tetris' : 'Minesweeper';
    const line = String(src.line || '').slice(0, 80);
    return {
      key: shareKeyOf('fun', src.id),
      card: { kind, game: s.game, icon: s.game === 'tetris' ? '🧱' : '💣', title: label, line: `${who}: ${label}, ${line}${s.bot ? (s.won ? ', beat Trotbot' : '') : ''}`, ref: src.id, button: 'Play', open: `arcade:play/${s.game}` },
    };
  }
  if (kind === 'pet') {
    const b = src?.best;
    if (!b || !(b.value > 0)) return { error: 'No best score there yet.' };
    return {
      key: shareKeyOf('pet', `${b.game}-${b.mode}-${b.value}`),
      card: { kind, game: b.game, icon: '🐾', title: b.name, line: `${who}’s best in ${b.name}${b.mode && b.mode !== 'normal' ? ` (${b.mode})` : ''}: ${b.text}`, button: 'Play', open: `arcade:pet/${b.game}` },
    };
  }
  if (kind === 'week') {
    const w = src?.week;
    const at = (w?.rows || []).findIndex((r) => r.name === me);
    if (at < 0) return { error: 'You aren’t on this week’s board yet.' };
    const row = w.rows[at];
    if (!(row.net > 0)) return { error: 'You need to be up this week to have a place.' };
    return {
      key: shareKeyOf('week', `${w.mon}-${at + 1}`),
      card: { kind, game: 'week', icon: '🏆', title: 'This week’s casino board', line: `${who} is #${at + 1} on this week’s casino board (+${coinsText(row.net)})`, button: 'See the board', open: 'arcade:week' },
    };
  }
  return { error: 'That can’t be shared.' };
}
// A share card's message (server and demo): it moves no coins and has no
// game state, only what it says and where its button goes.
export function shareMessage({ card, key, me, uid = '', at, note = '' }) {
  const said = String(note || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SHARE_TEXT_MAX);
  return {
    text: said || card.line,
    by: me,
    byUid: uid,
    at,
    cmd: { name: SHARE, key, ...card, ...(said && { note: said }) },
    mentions: [],
    taskIds: [],
    replyTo: null,
    reactions: {},
    photo: null,
    // A 4.0 post: hidden without it (shared/v4.js v4Message), and nobody without it is told.
    four: true,
  };
}
// The places a share can go, checked by the server against the team's
// channels and DMs: a channel id (not #announcements or #lab-log) or 'dm:<id>'.
export function sharePlace(conv) {
  if (typeof conv !== 'string') return null;
  const dm = /^dm:([\w-]{1,120})$/.exec(conv);
  if (dm) return { dm: dm[1], col: `dms/${dm[1]}/messages` };
  if (/^[\w-]{1,40}$/.test(conv) && conv !== 'announcements' && conv !== 'lab-log') return { channel: conv, col: `channels/${conv}/messages` };
  return null;
}

// ---------- links ----------
// Where a link points for someone with the Arcade: the old ways into
// #arcade (the games page, the channel, a notification about a game) open
// the Arcade; a share card's own button opens its place in it. null: not an
// Arcade link (it goes where it always went).
//   'games', 'view:games', 'chat:arcade'   → { tab: 'home' }
//   'arcade', 'arcade:lounge'               → { tab } as named
//   'arcade:game/<id>'                      → { game: id }
//   'arcade:play/<game>'                    → { sheet: game }
//   'arcade:tourney/<id>', 'arcade:week', 'arcade:pet/<game>'
export function arcadeRoute(target, four = true) {
  if (!four || typeof target !== 'string') return null;
  const t = target.trim();
  if (t === 'games' || t === 'view:games' || t === 'chat:arcade' || t === 'view:arcade' || t === ARCADE_VIEW) return { tab: 'home', notify: t === 'chat:arcade' };
  const m = /^arcade:(\w+)(?:\/([\w-]{1,60}))?$/.exec(t);
  if (!m) return null;
  const [, what, id] = m;
  if (what === 'lounge') return { tab: 'lounge' };
  if (what === 'home') return { tab: 'home' };
  if (what === 'game' && id) return { tab: 'home', game: id };
  if (what === 'play' && id && GAME_BY_ID[id]) return { tab: 'home', sheet: id };
  if (what === 'tourney' && id) return { tab: 'home', tourney: id };
  if (what === 'pet' && id && PET_GAMES.includes(id)) return { tab: 'home', pet: id };
  if (what === 'week') return { tab: 'home', week: true };
  return { tab: 'home' };
}

// ---------- the header ----------
// Today's game limit left: game prizes and /daily share AWARD_CAPS.game a
// day (functions/award.js). ledger: the person's coin lines; day: today's
// team day.
export function gameLimitLeft(ledger = [], me, day) {
  const used = ledger
    .filter((e) => e && e.type === 'award' && e.source === 'game' && e.day === day && e.person === me)
    .reduce((t, e) => t + (Number(e.base ?? e.amount) || 0), 0);
  return Math.max(0, AWARD_CAPS.game - used);
}
// The coin buttons' state from the bank doc: /daily done today (and the
// streak), /work and /beg's cooldowns (the same numbers as casino.js).
export function coinButtons(bank = {}, { day, yesterday, now, onShift = false, cooldown }) {
  const left = (k) => Math.max(0, (bank.cooldowns?.[k] || 0) + (cooldown?.[k] || 0) - now);
  const doneToday = bank.daily?.day === day;
  const streak = doneToday ? bank.daily.streak || 1 : bank.daily?.day === yesterday ? (bank.daily.streak || 0) + 1 : 1;
  return {
    daily: { ready: !doneToday, streak, done: doneToday },
    work: { ready: onShift && !left('work'), wait: left('work'), onShift },
    beg: { ready: !left('beg'), wait: left('beg') },
    rob: { ready: !left('rob'), wait: left('rob') },
  };
}
// /rob, said plainly before you try it (casino.js rob).
export const ROB_ODDS = { chance: 35, take: '10–25% of their coins, up to 100', fine: '10–20% of yours, 5 to 60 coins' };
// A plain "is it a bet word" for the sheet's field.
export const betOk = (bet, balance) => {
  const b = parseBet(bet, balance);
  return b != null && b > 0;
};

// ---------- pet game bests ----------
// The pet mini-games whose best is one number to share: Pet Hop, Pet Stack
// and Pet Catch (any difficulty, and Infinite). Read from the person's
// petGames doc, the one the server keeps (functions/petgames.js).
export const PET_SHARE = { hop: 'Pet Hop', stack: 'Pet Stack', catch: 'Pet Catch' };
export const PET_MODES = ['easy', 'normal', 'hard', 'harder', 'wayharder', 'impossible', 'nightmare', 'infinite'];
export function petBestOf(doc, game, mode = 'normal') {
  if (!doc || !PET_SHARE[game] || !PET_MODES.includes(mode)) return null;
  let v = 0;
  if (mode === 'infinite') v = Number(doc.inf?.[game]?.best) || 0;
  else if (game === 'hop') {
    const r = mode === 'normal' ? doc.hop : doc.hopBy?.[mode];
    v = typeof r === 'number' ? r : Number(r?.best) || 0;
  } else v = Number(doc[game]?.[mode]?.best) || 0;
  if (!(v > 0) || !Number.isFinite(v)) return null;
  const text = game === 'stack' ? `${v} high` : game === 'catch' ? v.toLocaleString('en-US') : String(v);
  return { game, mode, value: v, name: PET_SHARE[game], text };
}
// Every best a person has to share, for the Arcade's Pets shelf.
export const petBests = (doc) =>
  Object.keys(PET_SHARE)
    .flatMap((game) => PET_MODES.map((mode) => petBestOf(doc, game, mode)))
    .filter(Boolean);
