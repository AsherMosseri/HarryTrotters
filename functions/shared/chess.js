// Chess (3.11): the full rules, for the #arcade chess card. No Firebase in
// here: the play function runs it (arcade.js) and decides every move and
// every result; demo mode runs the same code, and the app uses it only to
// show which moves are legal and to write the move list.
//
// The board is 0x88: square i is rank (i >> 4) and file (i & 7), a1 = 0,
// h1 = 7, a8 = 112; a square is on the board when (i & 0x88) === 0.
// Pieces are letters: PNBRQK for White, pnbrqk for Black, null for empty.
// A position: { b: [128], turn: 'w' | 'b', castle: 'KQkq' (or part of it,
// or ''), ep: the square a pawn can capture en passant on (-1: none),
// half: moves since the last capture or pawn move, full: the move number,
// k: { w, b } where the kings are }.
//
// Moves are written the long way (UCI): e2e4, e7e8q (a promotion names its
// piece). The card keeps every move of the game; anything that depends on
// the history (threefold repetition) replays it from the start.
//
// A game ends by checkmate, stalemate, too little material to mate, the same
// position three times (the same side to move, the same castling and en
// passant chances), or 50 moves each without a capture or a pawn move.
// Those draws end the game on their own (nobody has to claim them).
// A resignation, an agreed draw or a timeout are the card's (arcade.js).

import { secureRandom } from './rng.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
const N = 16;
const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14];
const KING = [16, -16, 1, -1, 17, 15, -17, -15];
const DIAG = [17, 15, -17, -15];
const LINE = [16, -16, 1, -1];
export const PROMOS = ['q', 'r', 'b', 'n'];
// The longest game the card keeps (the 50-move rule ends real games long before).
export const MAX_PLIES = 1200;

export const onBoard = (i) => i >= 0 && (i & 0x88) === 0;
export const sqName = (i) => FILES[i & 7] + ((i >> 4) + 1);
export const sqIndex = (s) => (/^[a-h][1-8]$/.test(String(s)) ? (s.charCodeAt(1) - 49) * N + (s.charCodeAt(0) - 97) : -1);
export const colorOf = (p) => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
const other = (c) => (c === 'w' ? 'b' : 'w');
const isWhite = (p) => p === p.toUpperCase();

// ---------- positions ----------

export function parseFen(fen = START_FEN) {
  const parts = String(fen).trim().split(/\s+/);
  if (parts.length < 4) return null;
  const rows = parts[0].split('/');
  if (rows.length !== 8) return null;
  const b = new Array(128).fill(null);
  const k = { w: -1, b: -1 };
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/[1-8]/.test(ch)) f += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) {
        if (f > 7) return null;
        const i = (7 - r) * N + f;
        b[i] = ch;
        if (ch === 'K') k.w = i;
        if (ch === 'k') k.b = i;
        f++;
      } else return null;
    }
    if (f !== 8) return null;
  }
  if (k.w < 0 || k.b < 0) return null;
  const turn = parts[1] === 'b' ? 'b' : parts[1] === 'w' ? 'w' : null;
  if (!turn) return null;
  const castle = parts[2] === '-' ? '' : parts[2].replace(/[^KQkq]/g, '');
  const ep = parts[3] === '-' ? -1 : sqIndex(parts[3]);
  return { b, turn, castle, ep, half: Number(parts[4]) || 0, full: Number(parts[5]) || 1, k };
}

function boardFen(b) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const p = b[r * N + f];
      if (!p) gap++;
      else {
        if (gap) row += gap;
        gap = 0;
        row += p;
      }
    }
    if (gap) row += gap;
    rows.push(row);
  }
  return rows.join('/');
}

export function toFen(s) {
  return `${boardFen(s.b)} ${s.turn} ${s.castle || '-'} ${s.ep >= 0 ? sqName(s.ep) : '-'} ${s.half} ${s.full}`;
}

// The same position for the repetition rule: the board, whose turn, the
// castling rights, and an en passant square only when a capture there is
// really possible.
export function positionKey(s) {
  const ep = s.ep >= 0 && legalMoves(s).some((m) => m.flag === 'e') ? sqName(s.ep) : '-';
  return `${boardFen(s.b)} ${s.turn} ${s.castle || '-'} ${ep}`;
}

// ---------- attacks ----------

// Is square sq attacked by side `by`?
export function attacked(b, sq, by) {
  const white = by === 'w';
  // Pawns: a white pawn on x attacks x + 15 and x + 17.
  const pawn = white ? 'P' : 'p';
  const pd = white ? [-15, -17] : [15, 17];
  for (const d of pd) {
    const i = sq + d;
    if (onBoard(i) && b[i] === pawn) return true;
  }
  const knight = white ? 'N' : 'n';
  for (const d of KNIGHT) {
    const i = sq + d;
    if (onBoard(i) && b[i] === knight) return true;
  }
  const king = white ? 'K' : 'k';
  for (const d of KING) {
    const i = sq + d;
    if (onBoard(i) && b[i] === king) return true;
  }
  const bish = white ? 'B' : 'b';
  const rook = white ? 'R' : 'r';
  const queen = white ? 'Q' : 'q';
  for (const d of DIAG) {
    for (let i = sq + d; onBoard(i); i += d) {
      const p = b[i];
      if (!p) continue;
      if (p === bish || p === queen) return true;
      break;
    }
  }
  for (const d of LINE) {
    for (let i = sq + d; onBoard(i); i += d) {
      const p = b[i];
      if (!p) continue;
      if (p === rook || p === queen) return true;
      break;
    }
  }
  return false;
}

export const inCheck = (s) => attacked(s.b, s.k[s.turn], other(s.turn));

// ---------- moves ----------

// A move: { from, to, piece, captured, promo, flag } where flag is
// 'n' (quiet), 'c' (capture), 'b' (a pawn's double step), 'e' (en passant),
// 'k' or 'q' (castling king or queen side).
function pseudoMoves(s) {
  const out = [];
  const { b, turn } = s;
  const white = turn === 'w';
  const add = (from, to, piece, captured, flag, promoting) => {
    if (promoting) for (const pr of PROMOS) out.push({ from, to, piece, captured, promo: white ? pr.toUpperCase() : pr, flag });
    else out.push({ from, to, piece, captured, promo: null, flag });
  };
  for (let from = 0; from < 128; from++) {
    if (from & 0x88) {
      from += 7;
      continue;
    }
    const p = b[from];
    if (!p || isWhite(p) !== white) continue;
    const t = p.toLowerCase();
    if (t === 'p') {
      const dir = white ? N : -N;
      const startRank = white ? 1 : 6;
      const lastRank = white ? 7 : 0;
      const one = from + dir;
      if (onBoard(one) && !b[one]) {
        add(from, one, p, null, 'n', one >> 4 === lastRank);
        const two = one + dir;
        if (from >> 4 === startRank && !b[two]) add(from, two, p, null, 'b', false);
      }
      for (const side of [-1, 1]) {
        const to = from + dir + side;
        if (!onBoard(to)) continue;
        const q = b[to];
        if (q && isWhite(q) !== white) add(from, to, p, q, 'c', to >> 4 === lastRank);
        else if (!q && to === s.ep) add(from, to, p, white ? 'p' : 'P', 'e', false);
      }
      continue;
    }
    if (t === 'n' || t === 'k') {
      for (const d of t === 'n' ? KNIGHT : KING) {
        const to = from + d;
        if (!onBoard(to)) continue;
        const q = b[to];
        if (!q) add(from, to, p, null, 'n');
        else if (isWhite(q) !== white) add(from, to, p, q, 'c');
      }
      continue;
    }
    const dirs = t === 'b' ? DIAG : t === 'r' ? LINE : KING;
    for (const d of dirs) {
      for (let to = from + d; onBoard(to); to += d) {
        const q = b[to];
        if (!q) add(from, to, p, null, 'n');
        else {
          if (isWhite(q) !== white) add(from, to, p, q, 'c');
          break;
        }
      }
    }
  }
  // Castling: the king and rook haven't moved (the rights say so), the squares
  // between are empty, and the king isn't in check, doesn't pass through or
  // land on an attacked square.
  const opp = other(turn);
  const home = white ? 0 : 112;
  const K = white ? 'K' : 'k';
  const R = white ? 'R' : 'r';
  if (b[home + 4] === K && !attacked(b, home + 4, opp)) {
    if (s.castle.includes(white ? 'K' : 'k') && b[home + 7] === R && !b[home + 5] && !b[home + 6] && !attacked(b, home + 5, opp) && !attacked(b, home + 6, opp))
      add(home + 4, home + 6, K, null, 'k');
    if (s.castle.includes(white ? 'Q' : 'q') && b[home] === R && !b[home + 1] && !b[home + 2] && !b[home + 3] && !attacked(b, home + 3, opp) && !attacked(b, home + 2, opp))
      add(home + 4, home + 2, K, null, 'q');
  }
  return out;
}

const dropRights = (castle, sq) => {
  if (sq === 0) return castle.replace('Q', '');
  if (sq === 7) return castle.replace('K', '');
  if (sq === 112) return castle.replace('q', '');
  if (sq === 119) return castle.replace('k', '');
  return castle;
};

// The position after a move (a new object; the old one is unchanged).
export function makeMove(s, m) {
  const b = s.b.slice();
  const white = s.turn === 'w';
  const k = { ...s.k };
  b[m.from] = null;
  b[m.to] = m.promo || m.piece;
  if (m.flag === 'e') b[m.to + (white ? -N : N)] = null;
  if (m.flag === 'k') {
    b[m.to + 1] = null;
    b[m.to - 1] = white ? 'R' : 'r';
  } else if (m.flag === 'q') {
    b[m.to - 2] = null;
    b[m.to + 1] = white ? 'R' : 'r';
  }
  let castle = s.castle;
  if (m.piece === 'K') {
    castle = castle.replace('K', '').replace('Q', '');
    k.w = m.to;
  } else if (m.piece === 'k') {
    castle = castle.replace('k', '').replace('q', '');
    k.b = m.to;
  }
  castle = dropRights(dropRights(castle, m.from), m.to);
  const pawn = m.piece === 'P' || m.piece === 'p';
  return {
    b,
    turn: other(s.turn),
    castle,
    ep: m.flag === 'b' ? m.from + (white ? N : -N) : -1,
    half: pawn || m.captured ? 0 : s.half + 1,
    full: s.full + (white ? 0 : 1),
    k,
  };
}

// Every legal move for the side to move.
export function legalMoves(s) {
  const out = [];
  const me = s.turn;
  for (const m of pseudoMoves(s)) {
    const n = makeMove(s, m);
    if (!attacked(n.b, n.k[me], other(me))) out.push(m);
  }
  return out;
}

// Positions reached after `depth` moves (to check the move generator).
export function perft(s, depth) {
  if (depth === 0) return 1;
  const moves = legalMoves(s);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(makeMove(s, m), depth - 1);
  return n;
}

export const uciOf = (m) => sqName(m.from) + sqName(m.to) + (m.promo ? m.promo.toLowerCase() : '');

// A move written the long way (e2e4, e7e8q), if it's legal here; null if not.
// A promotion has to say its piece.
export function findMove(s, uci) {
  const t = String(uci || '').trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t)) return null;
  return legalMoves(s).find((m) => uciOf(m) === t) || null;
}

// ---------- the end ----------

// Too little to checkmate with, for either side: kings alone, a king and one
// knight or bishop, or only bishops that all stand on the same color.
export function insufficient(s) {
  const minors = [];
  for (let i = 0; i < 128; i++) {
    if (i & 0x88) {
      i += 7;
      continue;
    }
    const p = s.b[i];
    if (!p) continue;
    const t = p.toLowerCase();
    if (t === 'p' || t === 'r' || t === 'q') return false;
    if (t === 'n' || t === 'b') minors.push({ t, light: ((i >> 4) + (i & 7)) % 2 === 1 });
  }
  if (minors.length <= 1) return true;
  return minors.every((x) => x.t === 'b') && minors.every((x) => x.light === minors[0].light);
}

// How the game stands: { over: false, check } or { over: true, how, winner }
// where winner is 'w', 'b' or '' (a draw) and how is mate, stalemate,
// material, repetition or fifty. counts: how many times each position
// (positionKey) has come up in the game so far, this one included.
export function outcome(s, counts = null) {
  const check = inCheck(s);
  const moves = legalMoves(s);
  if (!moves.length) return check ? { over: true, how: 'mate', winner: other(s.turn), check } : { over: true, how: 'stalemate', winner: '', check };
  if (insufficient(s)) return { over: true, how: 'material', winner: '', check };
  if (counts && (counts.get(positionKey(s)) || 0) >= 3) return { over: true, how: 'repetition', winner: '', check };
  if (s.half >= 100) return { over: true, how: 'fifty', winner: '', check };
  return { over: false, check };
}

// ---------- notation ----------

// The usual short way to write a move (Nf3, exd5, O-O, e8=Q+, Qh7#).
export function sanOf(s, m, legal = legalMoves(s)) {
  let san;
  if (m.flag === 'k') san = 'O-O';
  else if (m.flag === 'q') san = 'O-O-O';
  else {
    const t = m.piece.toUpperCase();
    const cap = m.captured ? 'x' : '';
    if (t === 'P') san = (cap ? FILES[m.from & 7] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    else {
      const rivals = legal.filter((x) => x !== m && x.piece === m.piece && x.to === m.to && x.from !== m.from);
      let dis = '';
      if (rivals.length) {
        const sameFile = rivals.some((x) => (x.from & 7) === (m.from & 7));
        const sameRank = rivals.some((x) => x.from >> 4 === m.from >> 4);
        dis = !sameFile ? FILES[m.from & 7] : !sameRank ? String((m.from >> 4) + 1) : sqName(m.from);
      }
      san = t + dis + cap + sqName(m.to);
    }
  }
  const n = makeMove(s, m);
  if (inCheck(n)) san += legalMoves(n).length ? '+' : '#';
  return san;
}

// ---------- a whole game ----------

// A game from its moves (long form), from the start: the position now, the
// count of each position (for repetition), each move's short form, the last
// move and how it stands. { error } if a move isn't legal.
export function replay(moves = [], fen = START_FEN) {
  let s = parseFen(fen);
  if (!s) return { error: 'That position isn’t a chess position.' };
  const counts = new Map([[positionKey(s), 1]]);
  const sans = [];
  let last = null;
  for (const u of moves) {
    const m = findMove(s, u);
    if (!m) return { error: `${u} isn’t a legal move there.` };
    sans.push(sanOf(s, m));
    s = makeMove(s, m);
    const key = positionKey(s);
    counts.set(key, (counts.get(key) || 0) + 1);
    last = m;
  }
  return { state: s, counts, sans, last, result: outcome(s, counts) };
}

// One more move on a game: { error } or { state, move, san, uci, result, moves }.
export function play(moves = [], uci, fen = START_FEN) {
  const g = replay(moves, fen);
  if (g.error) return g;
  if (g.result.over) return { error: 'The game is over.' };
  if (moves.length >= MAX_PLIES) return { error: 'That game is long enough.' };
  const m = findMove(g.state, uci);
  if (!m) return { error: 'That move isn’t legal.' };
  const san = sanOf(g.state, m);
  const state = makeMove(g.state, m);
  const key = positionKey(state);
  g.counts.set(key, (g.counts.get(key) || 0) + 1);
  return { state, move: m, san, uci: uciOf(m), moves: [...moves, uciOf(m)], result: outcome(state, g.counts) };
}

// ---------- Trotbot ----------
// A small engine: a few moves deep (alpha-beta, captures first), counting
// material and where the pieces stand. Three levels: easy looks one move
// ahead and often slips; medium two moves and a short look at captures;
// hard three moves with a longer look at captures. It stops early if a
// position takes too long, so a move never keeps the server waiting.

export const BOT_LEVELS = ['easy', 'medium', 'hard'];
export const BOT_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const LEVEL = {
  easy: { depth: 1, quiet: 0, noise: 160, blunder: 0.22, nodes: 6000 },
  medium: { depth: 2, quiet: 3, noise: 30, blunder: 0.04, nodes: 30000 },
  hard: { depth: 3, quiet: 5, noise: 6, blunder: 0, nodes: 90000 },
};
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;
// Where each piece likes to stand (White's view, a1 first; Black mirrors).
const CENTER = [0, 1, 2, 3, 3, 2, 1, 0];
const pst = (t, i, white) => {
  const f = i & 7;
  const r = white ? i >> 4 : 7 - (i >> 4);
  if (t === 'p') return r * 8 + (f >= 2 && f <= 5 ? r * 3 : 0) - (r === 1 && (f === 3 || f === 4) ? 10 : 0);
  if (t === 'n') return (CENTER[f] + CENTER[r]) * 8 - 20;
  if (t === 'b') return (CENTER[f] + CENTER[r]) * 4 - (r === 0 ? 10 : 0);
  if (t === 'r') return r === 6 ? 15 : 0;
  if (t === 'q') return (CENTER[f] + CENTER[r]) * 2;
  if (t === 'k') return r === 0 ? (f <= 2 || f >= 6 ? 20 : 0) : -10 * r;
  return 0;
};
// The position from the side to move's point of view (centipawns).
export function evaluate(s) {
  let score = 0;
  for (let i = 0; i < 128; i++) {
    if (i & 0x88) {
      i += 7;
      continue;
    }
    const p = s.b[i];
    if (!p) continue;
    const white = isWhite(p);
    const t = p.toLowerCase();
    const v = VALUE[t] + pst(t, i, white);
    score += white ? v : -v;
  }
  return s.turn === 'w' ? score : -score;
}
const order = (moves) =>
  moves.sort((a, b) => (b.captured ? VALUE[b.captured.toLowerCase()] * 10 - VALUE[b.piece.toLowerCase()] : 0) + (b.promo ? 800 : 0) - ((a.captured ? VALUE[a.captured.toLowerCase()] * 10 - VALUE[a.piece.toLowerCase()] : 0) + (a.promo ? 800 : 0)));

function search(s, depth, alpha, beta, ply, ctx) {
  if (++ctx.nodes > ctx.max) ctx.out = true;
  if (ctx.out) return 0;
  const moves = legalMoves(s);
  if (!moves.length) return inCheck(s) ? -MATE + ply : 0;
  if (s.half >= 100 || insufficient(s)) return 0;
  if (depth <= 0) return quiet(s, alpha, beta, ctx.quiet, ctx, moves);
  order(moves);
  for (const m of moves) {
    const v = -search(makeMove(s, m), depth - 1, -beta, -alpha, ply + 1, ctx);
    if (ctx.out) return 0;
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}
// Captures only, a few deep, so the bot doesn't stop looking in the middle of a trade.
function quiet(s, alpha, beta, left, ctx, moves = null) {
  const stand = evaluate(s);
  if (left <= 0) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const caps = order((moves || legalMoves(s)).filter((m) => m.captured || m.promo));
  for (const m of caps) {
    if (++ctx.nodes > ctx.max) ctx.out = true;
    if (ctx.out) return 0;
    const n = makeMove(s, m);
    const v = -quiet(n, -beta, -alpha, left - 1, ctx);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

// Trotbot's move here (long form), at a level; rng for its slips and to pick
// between moves that look about the same. null if it has none.
export function botMove(s, level = 'medium', rng = secureRandom) {
  const L = LEVEL[level] || LEVEL.medium;
  const moves = legalMoves(s);
  if (!moves.length) return null;
  if (moves.length === 1) return uciOf(moves[0]);
  if (L.blunder && rng() < L.blunder) return uciOf(moves[Math.floor(rng() * moves.length)]);
  order(moves);
  let best = null;
  // Deeper and deeper, keeping the last search that finished in time.
  for (let depth = 1; depth <= L.depth; depth++) {
    const ctx = { nodes: 0, max: L.nodes, out: false, quiet: L.quiet };
    const scored = [];
    // Moves within the noise of the best so far get exact scores; the rest
    // only need to be shown worse.
    let top = -MATE - 1;
    for (const m of moves) {
      const floor = Math.max(-MATE - 1, top - 2 * L.noise - 1);
      const v = -search(makeMove(s, m), depth - 1, -MATE - 1, -floor, 1, ctx);
      if (ctx.out) break;
      if (v > top) top = v;
      scored.push({ m, v: v + (L.noise ? (rng() * 2 - 1) * L.noise : 0) });
    }
    if (ctx.out && best) break;
    if (scored.length) {
      scored.sort((a, b) => b.v - a.v);
      best = scored[0].m;
      // Search the best one first next time.
      moves.splice(moves.indexOf(best), 1);
      moves.unshift(best);
    }
    if (ctx.out) break;
  }
  return uciOf(best || moves[0]);
}
// Does Trotbot take a draw here? Only when it's behind.
export function botTakesDraw(s, botColor) {
  const v = evaluate(s);
  const mine = s.turn === botColor ? v : -v;
  return mine <= -150;
}

// ---------- for the board on screen ----------

// The pieces as { [square name]: letter }.
export function piecesOf(s) {
  const out = {};
  for (let i = 0; i < 128; i++) {
    if (i & 0x88) {
      i += 7;
      continue;
    }
    if (s.b[i]) out[sqName(i)] = s.b[i];
  }
  return out;
}
// Each piece's legal moves, for tapping: { e2: [{ to: 'e4', uci, promo }] }.
export function movesBySquare(s) {
  const out = {};
  for (const m of legalMoves(s)) {
    const from = sqName(m.from);
    (out[from] ||= []).push({ to: sqName(m.to), uci: uciOf(m), promo: m.promo ? m.promo.toLowerCase() : null });
  }
  return out;
}
// What's been taken from each side so far (for under the board): { w: 'pp n', b: … }.
export function capturedOf(s) {
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const have = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const p of s.b) {
    if (!p) continue;
    const t = p.toLowerCase();
    if (t === 'k') continue;
    have[isWhite(p) ? 'w' : 'b'][t]++;
  }
  const lost = (c) =>
    ['q', 'r', 'b', 'n', 'p'].flatMap((t) => Array(Math.max(0, start[t] - have[c][t])).fill(c === 'w' ? t.toUpperCase() : t));
  // Material ahead, from White's view (promoted pieces count as they are).
  const mat = (c) => Object.entries(have[c]).reduce((n, [t, k]) => n + VALUE[t] * k, 0);
  return { w: lost('w'), b: lost('b'), lead: Math.round((mat('w') - mat('b')) / 100) };
}
