import * as F from '../../../../functions/shared/fiveinrow.js';

// Five in a row: tap any empty point.
const N = F.SIZE;
export function FiveBoard({ st, play, pending, small }) {
  const pend = pending != null ? +pending : -1;
  const line = new Set(st.line || []);
  const cells = [];
  for (let i = 0; i < N * N; i++) {
    const ch = i === pend ? (st.turn === 0 ? 'x' : 'o') : st.b[i];
    const r = Math.floor(i / N);
    const c = i % N;
    const cls = ['fv-pt', r === 0 ? 'top' : '', r === N - 1 ? 'bottom' : '', c === 0 ? 'left' : '', c === N - 1 ? 'right' : '', st.last === i ? 'last' : '', line.has(i) ? 'win' : ''].filter(Boolean).join(' ');
    const stone = ch !== '.' && <span className={`fv-stone s${ch === 'x' ? 0 : 1}${i === pend ? ' pending' : ''}`} />;
    cells.push(
      play && ch === '.' ? (
        <button key={i} type="button" className={cls} data-pt={i} aria-label={`Row ${r + 1}, column ${c + 1}`} onClick={() => play(String(i))}>
          {stone}
        </button>
      ) : (
        <span key={i} className={cls} data-pt={i}>
          {stone}
        </span>
      ),
    );
  }
  return (
    <div className={`fv-board${small ? ' small' : ''}`} role={play ? 'grid' : 'img'} aria-label="Five in a row board">
      {cells}
    </div>
  );
}
export const fiveinrow = {
  Board: FiveBoard,
  note: (g) => (g.status === 'playing' && (g.st.ply || 0) < 2 ? 'Black moves first, which is a small head start.' : ''),
  rules: 'Five or more in a row (across, down or diagonal) wins.',
};
