import { useMemo } from 'react';
import * as R from '../../../../functions/shared/reversi.js';
import { firstName } from './common.js';

// Reversi: the squares you can play on show a small dot; tap one.
export function ReversiBoard({ st, play, pending, small }) {
  const legal = useMemo(() => new Set(play ? R.moves(st).map(Number) : []), [st, play]);
  const flipped = new Set(st.flipped || []);
  const pend = pending != null ? +pending : -1;
  const cells = [];
  for (let i = 0; i < 64; i++) {
    const ch = i === pend ? (st.turn === 0 ? 'x' : 'o') : st.b[i];
    const cls = ['rv-sq', st.last === i ? 'last' : '', legal.has(i) ? 'tgt' : ''].filter(Boolean).join(' ');
    const disc = ch !== '.' && <span className={`rv-disc s${ch === 'x' ? 0 : 1}${flipped.has(i) && !small ? ' flipped' : ''}${i === pend ? ' pending' : ''}`} />;
    cells.push(
      play && legal.has(i) ? (
        <button key={i} type="button" className={cls} data-sq={i} aria-label={`Play square ${i}`} onClick={() => play(String(i))}>
          {disc}
        </button>
      ) : (
        <span key={i} className={cls} data-sq={i}>
          {disc}
        </span>
      ),
    );
  }
  return (
    <div className={`rv-board${small ? ' small' : ''}`} role={play ? 'grid' : 'img'} aria-label="Reversi board">
      {cells}
    </div>
  );
}

const nameOf = (g, side) => (side === 0 ? g.first : g.first === g.a ? g.b : g.a);
export const reversi = {
  Board: ReversiBoard,
  score: (g) => {
    const [x, o] = R.count(g.st.b);
    return `Dark ${x} · Light ${o}`;
  },
  note: (g) => (g.st.passed >= 0 && g.status === 'playing' ? `${firstName(nameOf(g, g.st.passed))} had no move, so it’s ${firstName(nameOf(g, 1 - g.st.passed))}’s turn again.` : ''),
  rules: 'Close a line of their discs between two of yours to turn them over. Most discs at the end wins.',
};
