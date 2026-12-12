// Each board game's board and the words around it (Boards.jsx draws the rest).
// { Board, score(g, me), status(g, me), urgent(g), note(g, me), rules }.
import { checkers } from './checkers.jsx';
import { reversi } from './reversi.jsx';
import { dots } from './dots.jsx';
import { mancala } from './mancala.jsx';
import { fiveinrow } from './five.jsx';
import { backgammon } from './backgammon.jsx';
import { morris } from './morris.jsx';

export const BOARD_ART = { checkers, reversi, dots, mancala, fiveinrow, backgammon, morris };
