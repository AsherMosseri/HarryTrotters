// The two-player board games in #arcade that came after chess (3.15):
// checkers, reversi, dots and boxes, mancala, five in a row, backgammon and
// Nine Men's Morris. Each game's rules are in its own file, with the same
// shape, so one piece of arcade.js runs them all (challenge, accept, moves
// checked on the server, turn timer, resign, draws, bets, Trotbot):
//
//   init(rng)            the start position (st.turn: whose move, 0 or 1)
//   moves(st)            every legal move for the side to move, as strings
//   apply(st, move, rng) { error } or { state, over } (over: null or
//                        { winner: 0 | 1 | null, how })
//   bot(st, level, rng)  Trotbot's move (easy, medium, hard)
//   SIDES                the two sides' names (side 0 moves first)
//   COLOR_WORDS          words that pick your side in a challenge
//   DRAWS                draw offers (games that can go round in circles)
//
// Every state is plain strings, numbers and flat lists, so it goes on the
// game card in Firestore as it is.

import * as checkers from './checkers.js';
import * as reversi from './reversi.js';
import * as dots from './dots.js';
import * as mancala from './mancala.js';
import * as fiveinrow from './fiveinrow.js';
import * as backgammon from './backgammon.js';
import * as morris from './morris.js';

export const BOARDS = { checkers, reversi, dots, mancala, fiveinrow, backgammon, morris };
export const BOARD_GAMES = Object.keys(BOARDS);
export const BOARD_ICON = {
  checkers: '⚫',
  reversi: '⚪',
  dots: '🔲',
  mancala: '🫘',
  fiveinrow: '✋',
  backgammon: '🎲',
  morris: '🔵',
};
export const BOARD_LABEL = {
  checkers: 'Checkers',
  reversi: 'Reversi',
  dots: 'Dots and boxes',
  mancala: 'Mancala',
  fiveinrow: 'Five in a row',
  backgammon: 'Backgammon',
  morris: 'Nine Men’s Morris',
};
export const LEVELS = ['easy', 'medium', 'hard'];
