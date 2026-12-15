// Sample game cards for the Arcade's card tests (test-arcade-cards.mjs):
// one or more of every game card #arcade shows, made by the same shared game
// code the server runs, with a seeded random and a fixed clock, so the same
// cards come out every time.
import * as arcade from '../functions/shared/arcade.js';
import * as casino from '../functions/shared/casino.js';
import * as tourney from '../functions/shared/tournament.js';

export const NOW = Date.UTC(2026, 11, 14, 18, 0);
export const ME = 'Lucas Hart';
export const ROSTER = ['Owen Parker', 'Grace Molina', 'Lucas Hart', 'Priya Mehta', 'Emma Novak'];
const OTHER = 'Owen Parker';

// A small seeded random (mulberry32).
export function seeded(seed = 7) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let n = 0;
const msg = (name, cmd, { by = ME, text = `/${name}`, at = NOW - 4000 } = {}) => ({
  id: `card${++n}`,
  text,
  by,
  byUid: by,
  at,
  cmd: { ...cmd, name },
  mentions: [],
  taskIds: [],
  replyTo: null,
  reactions: {},
});

// A casino game: started (and moved) by casino.js. moves: the moves after the start.
function casinoCard(game, bet, args = [], moves = [], seed = 3) {
  const rng = seeded(seed);
  const s = casino.startGame(game, bet, args, rng, NOW - 5000);
  let pub = s.pub;
  let secret = s.secret;
  let done = s.done;
  let payout = s.payout;
  for (const step of moves) {
    if (done) break;
    const mv = typeof step === 'function' ? step(pub) : step;
    const r = casino.moveGame(game, pub, secret, mv, bet, NOW - 3000, rng);
    if (r.error) throw new Error(`${game} ${mv}: ${r.error}`);
    ({ pub, secret, done, payout } = { ...r, pub: r.pub, secret: r.secret ?? secret });
  }
  const { status = done ? 'done' : 'playing', ...game2 } = pub;
  return msg(game, { game: game2, status, bet, ...(done && { net: (payout || 0) - bet }) });
}

// A multiplayer game: started by arcade.js, then moved. me: who starts.
function multiCard(game, words, moves = [], { me = ME, seed = 5, content = {}, extra = {} } = {}) {
  const rng = seeded(seed);
  const r = arcade.start(game, { me, words, roster: ROSTER, balance: 500, bank: {}, now: NOW - 60000, rng, content, ...extra });
  if (r.error) throw new Error(`${game}: ${r.error}`);
  let pub = r.pub;
  let secret = r.secret;
  for (const [who, mv] of moves) {
    const x = arcade.move(game, { pub: { ...pub }, secret, me: who, move: mv, balance: 500, now: NOW - 30000, rng });
    if (x.error) throw new Error(`${game} ${who} ${mv}: ${x.error}`);
    pub = x.pub;
    secret = x.secret ?? secret;
  }
  const { status, ...g } = pub;
  return msg(game, { game: g, status, bet: g.bet || 0 }, { by: me });
}

const TRIVIA = [['What does CAD stand for?', 'Computer-aided design', 'Custom assembly drawing', 'Calibrated axis drive', 'Coded arm design']];
const WORDS = [['ENCODER', 'It counts how far a shaft turned']];
const cat = (name, born) => ({ species: 'cat', name, adoptedAt: born, gear: {} });

export function sampleCards() {
  n = 0;
  const out = [];
  // ---------- casino ----------
  out.push(casinoCard('slots', 10));
  out.push(casinoCard('slots', 10, [], [], 11));
  out.push(casinoCard('dice', 10));
  out.push(casinoCard('coinflip', 10, ['heads']));
  out.push(casinoCard('roulette', 10, ['red']));
  out.push(casinoCard('roulette', 10, ['17'], [], 9));
  out.push(casinoCard('blackjack', 20));
  out.push(casinoCard('blackjack', 20, [], ['stand']));
  out.push(casinoCard('crash', 10));
  out.push(casinoCard('mines', 10, ['3']));
  out.push(casinoCard('mines', 10, ['3'], ['0', '1']));
  out.push(casinoCard('highlow', 10));
  const guess = (p) => (p.card < 7 ? 'higher' : 'lower');
  out.push(casinoCard('highlow', 10, [], [guess, guess], 4));
  out.push(msg('crash', { game: { at: 2.4, point: 3.1, startedAt: NOW - 20000 }, status: 'cashed', bet: 10, net: 14 }));
  out.push(msg('crash', { game: { at: 1.32, point: 1.32, startedAt: NOW - 20000 }, status: 'crashed', bet: 10, net: -10 }));
  out.push(msg('lottery', { pot: 85, people: 4, mine: 2, drawAt: NOW + 3600000, closed: true, winner: 'Grace Molina' }));
  out.push(msg('lottery', { draw: { winner: 'Grace Molina', pot: 85, tickets: 3, of: 17, people: 4 } }));
  out.push(msg('jackpot', { day: '2026-12-13', pot: 60, people: 5, closed: true, winner: 'Owen Parker' }));
  out.push(msg('jackpot', { day: '2026-12-13', draw: { kind: 'win', winner: 'Owen Parker', pot: 60, won: 60, tickets: 4, of: 12, people: 5 } }));
  // ---------- coin commands ----------
  out.push(msg('daily', { amount: 7, streak: 3 }));
  out.push(msg('rob', { ok: false, to: OTHER, amount: 12 }));
  out.push(msg('leaderboard', { top: ROSTER.map((name, i) => ({ name, coins: 900 - i * 120 })) }));
  // ---------- board games ----------
  out.push(multiCard('chess', ['@Trotbot', 'white', 'easy']));
  out.push(multiCard('chess', [`@${OTHER}`, 'black', '10']));
  out.push(multiCard('connect4', ['@Trotbot']));
  out.push(multiCard('connect4', ['@Trotbot'], [[ME, '3'], [ME, '3']], { seed: 6 }));
  out.push(multiCard('tictactoe', ['@Trotbot'], [[ME, '4']]));
  for (const b of ['checkers', 'reversi', 'dots', 'mancala', 'fiveinrow', 'backgammon', 'morris']) out.push(multiCard(b, ['@Trotbot', 'easy']));
  out.push(multiCard('battleship', ['@Trotbot']));
  out.push(multiCard('battleship', [`@${OTHER}`, '10']));
  out.push(multiCard('empire', ['bot', 'easy']));
  out.push(multiCard('empire', [`@${OTHER}`, `@Grace`]));
  // ---------- party ----------
  out.push(multiCard('rps', ['@Trotbot']));
  out.push(multiCard('rps', ['@Trotbot', '5'], [[ME, 'rock']]));
  out.push(multiCard('rps', [`@${OTHER}`, '5']));
  out.push(multiCard('duel', ['@Trotbot']));
  out.push(multiCard('duel', [`@${OTHER}`]));
  out.push(multiCard('trivia', [], [], { content: { trivia: TRIVIA } }));
  out.push(multiCard('trivia', [], [[OTHER, '0'], [ME, '1']], { content: { trivia: TRIVIA } }));
  out.push(multiCard('hangman', [], [[ME, 'E'], [OTHER, 'Z']], { content: { words: WORDS } }));
  out.push(multiCard('typerace', []));
  out.push(msg('typerace', { game: { startAt: NOW - 90000, endsAt: NOW - 20000, results: [{ name: OTHER, wpm: 71, ms: 9100 }, { name: ME, wpm: 58, ms: 11200 }], winner: OTHER, prize: 5, text: 'Measure twice, cut once.' }, status: 'done', bet: 0 }));
  out.push(multiCard('heist', ['20']));
  out.push(multiCard('heist', ['20'], [[OTHER, 'join'], ['Grace Molina', 'join']]));
  out.push(msg('heist', { game: { bet: 20, crew: [ME, OTHER, 'Grace Molina'], ok: true, each: 31, odds: 55, story: 'The crew slipped past the gate with the drill press.' }, status: 'done', bet: 20 }));
  out.push(multiCard('challenge', [`@${OTHER}`, 'coinflip', '10', 'heads'], [], { extra: { peer: { name: OTHER, active: true, balance: 400 } } }));
  out.push(multiCard('challenge', [`@${OTHER}`, 'dice', '10'], [[OTHER, 'accept']], { extra: { peer: { name: OTHER, active: true, balance: 400 } } }));
  // ---------- solo races ----------
  out.push(multiCard('tetris', [`@${OTHER}`, '5']));
  out.push(multiCard('minesweep', [`@${OTHER}`, 'beginner']));
  out.push(msg('tetris', { share: true, score: 4200, lines: 31, level: 4 }));
  // ---------- pets ----------
  const pets = { me: [{ pet: cat('Mochi', 1700000000000), level: 6 }], them: [{ pet: cat('Biscuit', 1700000500000), level: 4 }] };
  out.push(
    multiCard('battle', [`@${OTHER}`], [[OTHER, 'accept']], {
      extra: { myPets: pets.me, peer: { name: OTHER, active: true, balance: 400, pets: pets.them } },
    }),
  );
  out.push(multiCard('battle', [`@${OTHER}`, '10'], [], { extra: { myPets: pets.me, peer: { name: OTHER, active: true, balance: 400, pets: pets.them } } }));
  // ---------- tournaments ----------
  const rng = seeded(21);
  let cup = tourney.create({ game: 'battle', name: 'Cat Cup', signupEnds: NOW + 3600000, fee: 0 }, { by: 'Grace Molina', now: NOW - 7200000, id: 'cup1' });
  const signup = { ...cup };
  ROSTER.forEach((who, i) => (cup = tourney.join(cup, who, { now: NOW - 3600000, cat: cat(`Cat ${i + 1}`, 1700000000000 + i) }).t));
  const cupOn = tourney.start({ ...cup }, rng).t;
  out.push(msg('tourney', { game: { ...signup, entrants: ROSTER.slice(0, 2), pets: {} } }, { by: 'Trotbot' }));
  out.push(msg('tourney', { game: cupOn }, { by: 'Trotbot' }));
  let chessT = tourney.create({ game: 'chess', name: 'Winter Chess', signupEnds: NOW + 3600000, fee: 10, split: 'split' }, { by: 'Grace Molina', now: NOW - 7200000, id: 't2' });
  ROSTER.slice(0, 4).forEach((who) => (chessT = tourney.join(chessT, who, { now: NOW - 3600000, balance: 100 }).t));
  out.push(msg('tourney', { game: tourney.start({ ...chessT }, seeded(4)).t }, { by: 'Trotbot' }));
  return out;
}
