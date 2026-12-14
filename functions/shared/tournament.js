// Tournaments (3.15): monthly team events in #arcade. Team management starts
// one for a two-player board game with a name, a sign-up window, an optional
// prize (words: "a bag of candy from the Candy shop") and an optional entry
// fee in Jackson coins that goes into a pot. When sign-up closes, everyone
// who signed up is seeded at random into a single-elimination bracket (byes
// for the top seeds when the count isn't a power of two). Each match is a
// normal game card in #arcade, made by the server, with no bet; the winner
// moves on when it ends (a win, a resignation or a timeout). A draw is played
// again; after two draws the higher seed moves on. The pot goes to the
// winner, or 70% to 1st and 30% to 2nd. Trotbot never plays in tournaments.
//
// Pure functions, no Firebase: the play function (functions/index.js) runs
// them in transactions, demo mode runs the same code. Every change returns a
// new tournament object; reporting the same result twice changes nothing.
//
// t: { id, name, game, by, at, signupEnds, prize, fee, split ('winner' or
// 'split'), status ('signup', 'playing', 'done', 'cancelled'), entrants
// [names, in sign-up order], seeds [names, seed 1 first], size (bracket
// size), matches [{ r, k, a, b, winner, how, card, draws }] (round r from 0,
// k its place in the round; a/b '' while waiting; how: 'bye', 'win',
// 'seed'), pot, winner, second, paid, n (goes up with every change) }.

import { BOARD_GAMES, BOARD_ICON, BOARD_LABEL } from './boards.js';
import { MAX_BALANCE } from './coins.js';
import * as arcade from './arcade.js';
import { cupBattle } from './battles.js';

export const TOURNEY_GAMES = ['chess', ...BOARD_GAMES, 'connect4', 'tictactoe'];
// The Cat Cup (4.0): a tournament whose matches are pet battles, for cats
// only. game 'battle', cats: true; each person signs up one of their cats
// (pets: { name: { born, name } }). It's free (no fee, no pot: pet games
// never pay coins); the winning cat and the runner-up get pet XP instead
// (CUP_XP), once, when it ends (cupXp, paid by the server through the pet
// XP on the pet itself, in the same transaction that marks it paid). A match
// is a normal pet battle card the server makes already going, with no bet; a
// cat that left its owner (it died, was given away or released) gives its
// match away (a walkover).
export const CAT_CUP = 'battle';
export const CUP_SPECIES = 'cat';
export const CUP_XP = { first: 40, second: 20 };
export const CUP_PRIZE = `${CUP_XP.first} XP for the winning cat, ${CUP_XP.second} XP for second`;
export const isCup = (t) => t?.game === CAT_CUP && t?.cats === true;
export const GAME_NAMES = { chess: 'Chess', connect4: 'Connect four', tictactoe: 'Tic-tac-toe', ...BOARD_LABEL, [CAT_CUP]: 'Pet battle' };
export const GAME_ICONS = { chess: '♟️', connect4: '🔴', tictactoe: '⭕', ...BOARD_ICON, [CAT_CUP]: '⚔️' };
export const LIMITS = { name: 40, prize: 120, fee: 1000, minMinutes: 5, maxDays: 31, maxEntrants: 64 };
export const SPLITS = { winner: 'Winner takes the pot', split: '70% to 1st, 30% to 2nd' };
export const BOT = 'Trotbot';
const MINUTE = 60000;
export const ICON = '🏆';
const clean = (s, n) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

// A new tournament from what team management typed: { error } or the tournament.
export function create(input, { by, now, id }) {
  const game = String(input?.game || '');
  const name = clean(input?.name, LIMITS.name) || (game === CAT_CUP ? 'Cat Cup' : '');
  if (!name) return { error: 'Give it a name.' };
  if (game === CAT_CUP) return createCup(input, { name, by, now, id });
  if (!TOURNEY_GAMES.includes(game)) return { error: 'Pick a two-player board game.' };
  const ends = Number(input?.signupEnds);
  if (!Number.isFinite(ends) || ends < now + LIMITS.minMinutes * MINUTE - 1000) return { error: `Sign-up needs to stay open at least ${LIMITS.minMinutes} minutes.` };
  if (ends > now + LIMITS.maxDays * 86400000) return { error: `Sign-up can be open ${LIMITS.maxDays} days at most.` };
  const fee = Number(input?.fee ?? 0);
  if (!Number.isInteger(fee) || fee < 0) return { error: 'The entry fee is a whole number of coins (0 for none).' };
  if (fee > LIMITS.fee) return { error: `The entry fee can be ${LIMITS.fee.toLocaleString('en-US')} coins at most.` };
  const split = input?.split === 'split' ? 'split' : 'winner';
  const prize = clean(input?.prize, LIMITS.prize);
  return {
    id: String(id),
    name,
    game,
    by,
    at: now,
    signupEnds: Math.round(ends),
    prize,
    fee,
    split,
    status: 'signup',
    entrants: [],
    seeds: [],
    size: 0,
    matches: [],
    pot: 0,
    winner: '',
    second: '',
    paid: false,
    n: 0,
  };
}

// The Cat Cup: the same sign-up window, no fee and no prize words (its prize
// is the XP). A fee is refused rather than dropped, so nobody thinks they set one.
function createCup(input, { name, by, now, id }) {
  const ends = Number(input?.signupEnds);
  if (!Number.isFinite(ends) || ends < now + LIMITS.minMinutes * MINUTE - 1000) return { error: `Sign-up needs to stay open at least ${LIMITS.minMinutes} minutes.` };
  if (ends > now + LIMITS.maxDays * 86400000) return { error: `Sign-up can be open ${LIMITS.maxDays} days at most.` };
  const fee = Number(input?.fee ?? 0);
  if (fee !== 0) return { error: 'The Cat Cup is free to enter.', body: 'Pet games never cost or pay coins. The prize is XP.' };
  return {
    id: String(id),
    name,
    game: CAT_CUP,
    cats: true,
    by,
    at: now,
    signupEnds: Math.round(ends),
    prize: CUP_PRIZE,
    fee: 0,
    split: 'winner',
    status: 'signup',
    entrants: [],
    pets: {},
    seeds: [],
    size: 0,
    matches: [],
    pot: 0,
    winner: '',
    second: '',
    paid: false,
    n: 0,
  };
}

const bump = (t) => ({ ...t, n: (t.n || 0) + 1 });
// A fee given back: the line that replaces "held" in their coin history (not a
// game result, so it doesn't count on the weekly board).
const feeBack = (t, name, why) => ({ name, delta: t.fee, entry: { icon: ICON, label: `Tournament ${t.name}: ${why}`, shown: 0 } });

// Signing up (the fee goes into the pot): { error } or { t, money }.
// rename: names now (someone who signed up and was renamed is still in).
// cat (the Cat Cup): the pet they sign up, as the server found it in their
// pets ({ adoptedAt, name, species }, or null): it has to be a cat.
export function join(t, me, { balance = 0, now, rename = (n) => n, cat = null }) {
  if (t.status !== 'signup') return { error: 'Sign-up is closed.' };
  if (now >= t.signupEnds) return { error: 'Sign-up is closed.' };
  if (!me || me === BOT) return { error: 'Trotbot doesn’t play in tournaments.' };
  if (t.entrants.some((n) => n === me || rename(n) === me)) return { error: 'You’re already signed up.' };
  if (t.entrants.length >= LIMITS.maxEntrants) return { error: 'It’s full.' };
  if (isCup(t)) {
    if (!cat || cat.species !== CUP_SPECIES || !Number(cat.adoptedAt)) return { error: 'Only cats can enter the Cat Cup.' };
    const pet = { born: Number(cat.adoptedAt), name: String(cat.name || 'Cat').slice(0, 24) };
    return { t: bump({ ...t, entrants: [...t.entrants, me], pets: { ...(t.pets || {}), [me]: pet } }), money: [] };
  }
  if (t.fee > balance) return { error: `It costs ${t.fee} coins to enter. You have ${balance}.` };
  const next = bump({ ...t, entrants: [...t.entrants, me], pot: t.pot + t.fee });
  return { t: next, money: t.fee ? [{ name: me, delta: -t.fee, entry: null }] : [] };
}
// Leaving before it starts: the fee comes back.
export function leave(t, me) {
  if (t.status !== 'signup') return { error: 'It’s already started.' };
  if (!t.entrants.includes(me)) return { error: 'You’re not signed up.' };
  const next = bump({ ...t, entrants: t.entrants.filter((n) => n !== me), pot: t.pot - t.fee });
  if (isCup(t)) {
    const { [me]: _gone, ...pets } = t.pets || {};
    next.pets = pets;
  }
  return { t: next, money: t.fee ? [feeBack(t, me, 'left, fee back')] : [] };
}
// Called off by team management (or nobody came): every fee back.
export function cancel(t, how = 'cancelled') {
  if (t.status === 'done' || t.status === 'cancelled') return { error: 'It’s already over.' };
  const back = t.fee && !t.paid ? t.entrants.map((name) => feeBack(t, name, how === 'few' ? 'not enough people, fee back' : 'called off, fee back')) : [];
  return { t: bump({ ...t, status: 'cancelled', how, pot: 0 }), money: back };
}

// The bracket: size the next power of two; seed s meets seed size+1−s in
// round one, placed so seeds 1 and 2 can only meet in the final.
export const bracketSize = (n) => {
  let s = 2;
  while (s < n) s *= 2;
  return s;
};
export function seedOrder(size) {
  let order = [1, 2];
  while (order.length < size) {
    const m = order.length * 2 + 1;
    order = order.flatMap((s) => [s, m - s]);
  }
  return order;
}
const shuffle = (list, rng) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const seedOf = (t, name) => t.seeds.indexOf(name) + 1;

// Sign-up is over: seed it and make round one. Fewer than two: called off.
// Returns { t, ready: [match indexes that need a game card now], money } (money: refunds when called off).
export function start(t, rng) {
  if (t.status !== 'signup') return { error: 'It’s already started.' };
  if (t.entrants.length < 2) {
    const c = cancel(t, 'few');
    return { t: c.t, ready: [], money: c.money };
  }
  const seeds = shuffle(t.entrants, rng);
  const size = bracketSize(seeds.length);
  const order = seedOrder(size);
  const matches = [];
  for (let r = 0, n = size / 2; n >= 1; r++, n /= 2) for (let i = 0; i < n; i++) matches.push({ r, k: i, a: '', b: '', winner: '', how: '', card: '', draws: 0 });
  for (let i = 0; i < size / 2; i++) {
    const m = matches[i];
    m.a = seeds[order[2 * i] - 1] || '';
    m.b = seeds[order[2 * i + 1] - 1] || '';
  }
  let next = bump({ ...t, status: 'playing', seeds, size, matches });
  // Byes: the seed with nobody to play goes straight on.
  for (let i = 0; i < size / 2; i++) {
    const m = next.matches[i];
    if (!m.a || !m.b) next = advance(next, i, m.a || m.b, 'bye');
  }
  return { t: next, ready: readyOf(next), money: [] };
}

// The match index for round r, place k.
export const indexOf = (t, r, k) => t.matches.findIndex((m) => m.r === r && m.k === k);
export const rounds = (t) => (t.size ? Math.log2(t.size) : 0);
// Matches with both players and no game card yet.
export const readyOf = (t) => (t.status !== 'playing' ? [] : t.matches.map((m, i) => (m.a && m.b && !m.winner && !m.card ? i : -1)).filter((i) => i >= 0));

// Someone won match i: they move on (or it's over).
function advance(t, i, winner, how) {
  const matches = t.matches.map((m) => ({ ...m }));
  const m = matches[i];
  m.winner = winner;
  m.how = how;
  const last = m.r === rounds(t) - 1;
  if (last) return { ...t, matches, status: 'done', winner, second: m.a === winner ? m.b : m.a };
  const j = matches.findIndex((x) => x.r === m.r + 1 && x.k === Math.floor(m.k / 2));
  matches[j][m.k % 2 === 0 ? 'a' : 'b'] = winner;
  return { ...t, matches };
}

// A tournament game ended (from the game card: winner '' is a draw).
// Returns { t, ready, replay: match index to play again or -1, done } or
// { same: true } when there's nothing to do (already counted, not this card).
export function report(t, i, card, winner) {
  const m = t.matches?.[i];
  if (t.status !== 'playing' || !m || m.card !== card || m.winner) return { same: true };
  if (winner && winner !== m.a && winner !== m.b) return { same: true };
  if (!winner) {
    const draws = (m.draws || 0) + 1;
    if (draws >= 2) {
      // Two draws: the higher seed (the smaller number) goes on.
      const up = seedOf(t, m.a) < seedOf(t, m.b) ? m.a : m.b;
      const next = bump(advance(withMatch(t, i, { draws }), i, up, 'seed'));
      return { t: next, ready: readyOf(next), replay: -1, done: next.status === 'done' };
    }
    const next = bump(withMatch(t, i, { draws, card: '' }));
    return { t: next, ready: readyOf(next), replay: i, done: false };
  }
  const next = bump(advance(t, i, winner, 'win'));
  return { t: next, ready: readyOf(next), replay: -1, done: next.status === 'done' };
}
const withMatch = (t, i, patch) => ({ ...t, matches: t.matches.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
// A game card made for match i.
export const setCard = (t, i, card) => withMatch(t, i, { card });

// The Cat Cup's prize: XP for the winner's cat and the runner-up's (the cats
// they signed up), never coins. [{ name, born, pet, xp }], or [] for any other
// tournament or before it's over. The server pays it once: only on the step
// that marks the tournament paid, in that same transaction.
export function cupXp(t) {
  if (!isCup(t) || t.status !== 'done') return [];
  return [
    [t.winner, CUP_XP.first],
    [t.second, CUP_XP.second],
  ]
    .filter(([name]) => name && t.pets?.[name])
    .map(([name, xp]) => ({ name, born: t.pets[name].born, pet: t.pets[name].name, xp }));
}

// The Cat Cup's line in #arcade when it ends.
export function cupResult(t) {
  const cat = (n) => t.pets?.[n]?.name || 'cat';
  const second = t.second ? ` ${t.second}’s ${cat(t.second)} came second (+${CUP_XP.second} XP).` : '';
  return `🏆 ${t.winner}’s ${cat(t.winner)} won ${t.name}! +${CUP_XP.first} XP.${second}`;
}

// The pot at the end: { t (paid), money } (each entrant's held fee settles:
// the winners' lines say what they won, the rest what they put in).
export function payouts(t) {
  if (t.status !== 'done' || t.paid) return { t, money: [] };
  const paidT = bump({ ...t, paid: true });
  if (!t.fee) return { t: paidT, money: [] };
  const pot = Math.min(t.pot, MAX_BALANCE);
  const second = t.split === 'split' && t.second ? Math.floor((pot * 30) / 100) : 0;
  const firstPrize = pot - second;
  const label = (what) => `Tournament ${t.name}: ${what}`;
  const money = t.entrants.map((name) => {
    const got = name === t.winner ? firstPrize : name === t.second ? second : 0;
    const net = got - t.fee;
    return {
      name,
      delta: got,
      entry: { game: 'tourney', icon: '🏆', label: label(got ? `${name === t.winner ? '1st' : '2nd'}, won ${got}` : `entry ${t.fee}`), shown: net },
    };
  });
  return { t: paidT, money };
}

// A match's game card as the server makes it: the pub for arcade.start's
// shape, already playing (nobody has to accept), no bet. Side 0 / the first
// move alternates by match (a replay swaps it).
export function matchPlayers(t, i) {
  const m = t.matches[i];
  const swap = ((m.draws || 0) + m.k + m.r) % 2 === 1;
  return swap ? [m.b, m.a] : [m.a, m.b];
}
export const roundName = (t, r) => {
  const left = rounds(t) - r;
  return left === 1 ? 'Final' : left === 2 ? 'Semifinals' : left === 3 ? 'Quarterfinals' : `Round ${r + 1}`;
};

// The game card for match i: a normal challenge card for its game, already
// accepted (the server makes it; nobody has to say yes), with no bet.
// Returns { pub (with status), secret, mentions } or { error }.
// The Cat Cup: cats { name: { pet, level } or null } (each player's cat as
// the server found it now, null when it isn't with them anymore). Returns
// { pub, secret, mentions }, or { walkover: name } when a cat is gone (the
// other player goes on; both gone, the higher seed).
export function matchCard(t, i, now, rng, cats = null) {
  const [first, second] = matchPlayers(t, i);
  if (isCup(t)) {
    const a = cats?.[first] || null;
    const b = cats?.[second] || null;
    if (!a || !b) return { walkover: a ? first : b ? second : seedOf(t, first) < seedOf(t, second) ? first : second };
    const m = t.matches[i];
    const label = `${t.name} · ${roundName(t, m.r)}${m.draws ? ' (replay)' : ''}`;
    const pub = cupBattle({ a: first, b: second, pa: a, pb: b, now, tourney: { id: t.id, match: i, label } });
    return { pub, secret: { picks: {} }, mentions: [first, second] };
  }
  const words = [`@${second}`, ...(t.game === 'chess' ? ['white'] : BOARD_GAMES.includes(t.game) ? ['first'] : [])];
  const s = arcade.start(t.game, { me: first, words, roster: [second], balance: 0, now, rng });
  if (s.error) return s;
  const a = arcade.move(t.game, { pub: { ...s.pub }, secret: s.secret, me: second, move: 'accept', balance: 0, now, rng });
  if (a.error) return a;
  const m = t.matches[i];
  const label = `${t.name} · ${roundName(t, m.r)}${m.draws ? ' (replay)' : ''}`;
  return { pub: { ...a.pub, bet: 0, tourney: { id: t.id, match: i, label } }, secret: a.secret || {}, mentions: [first, second] };
}

// The Cat Cup: a match given away because a cat left its owner. { t, xp }
// (xp: cupXp when that ended it). Nothing to do: { same: true }.
export function walkover(t, i, winner) {
  const m = t.matches?.[i];
  if (t.status !== 'playing' || !m || m.winner || (winner !== m.a && winner !== m.b)) return { same: true };
  let next = bump(advance({ ...t, matches: t.matches.map((x, k) => (k === i ? { ...x, card: '' } : x)) }, i, winner, 'walkover'));
  let xp = [];
  if (next.status === 'done' && !next.paid) {
    xp = cupXp(next);
    next = payouts(next).t;
  }
  return { t: next, xp };
}

// Everything that's due, in one go (the server runs it in a transaction
// whenever a tournament game ends, and every few minutes; demo mode the
// same): sign-up over → seed and start; finished games → winners move on
// (ended: { match index: { status, winner } } read from the game cards).
// Returns { t, ready: match indexes that need a card now, money: refunds or
// the pot, changed, xp: the Cat Cup's XP (cupXp) on the step that ends it }.
// Running it again with nothing new changes nothing.
export function step(t, ended = {}, now, rng) {
  let next = t;
  let money = [];
  let changed = false;
  if (next.status === 'signup' && now >= next.signupEnds) {
    const r = start(next, rng);
    next = r.t;
    money = money.concat(r.money);
    changed = true;
  }
  if (next.status === 'playing') {
    for (const [k, c] of Object.entries(ended)) {
      const i = Number(k);
      if (!c || arcade.isLive(c.status)) continue;
      const r = report(next, i, next.matches[i]?.card, c.winner || '');
      if (r.same) continue;
      next = r.t;
      changed = true;
    }
  }
  let xp = [];
  if (next.status === 'done' && !next.paid) {
    xp = cupXp(next);
    const p = payouts(next);
    next = p.t;
    money = money.concat(p.money);
    changed = true;
  }
  return { t: next, ready: readyOf(next), money, changed, xp };
}

// Where someone is: their next match (or the one they're playing), for the card.
export function matchOf(t, me) {
  const i = t.matches.findIndex((m) => !m.winner && (m.a === me || m.b === me));
  return i < 0 ? null : { i, ...t.matches[i] };
}
