import { useMemo } from 'react';
import * as K from '../../../../functions/shared/checkers.js';
import { useSelect } from './common.js';

// Checkers: tap one of your pieces (the ones that can move are outlined),
// then a highlighted square. A jump that can go on keeps that piece picked.
// Light's board is turned around so your pieces are at the bottom.
export function CheckersBoard({ st, side = 0, play, pending, small }) {
  const [sel, setSel] = useSelect(st);
  const legal = useMemo(() => (play ? K.movesBySquare(st) : {}), [st, play]);
  const pick = st.chain >= 0 && play ? st.chain : sel;
  const targets = new Set(pick != null ? legal[pick] || [] : []);
  const flip = side === 1;
  const [pf, pt] = pending ? pending.split('-').map(Number) : [-1, -1];
  const last = new Set(st.last || []);
  const took = new Set(st.took || []);
  const tap = (i) => {
    if (!play) return;
    if (pick != null && targets.has(i)) {
      setSel(null);
      return play(`${pick}-${i}`);
    }
    if (st.chain >= 0) return;
    setSel(legal[i] ? (sel === i ? null : i) : null);
  };
  const cells = [];
  for (let k = 0; k < 64; k++) {
    const i = flip ? 63 - k : k;
    let p = st.b[i];
    if (i === pf) p = '.';
    if (i === pt) p = st.b[pf];
    const dark = K.isDark(i);
    const cls = ['ck-sq', dark ? 'dark' : 'light', last.has(i) ? 'last' : '', pick === i ? 'sel' : '', targets.has(i) ? 'tgt' : '', play && legal[i] && pick == null ? 'can' : ''].filter(Boolean).join(' ');
    const piece = p !== '.' && (
      <span className={`ck-piece s${p === 'x' || p === 'X' ? 0 : 1}${p === 'X' || p === 'O' ? ' king' : ''}${i === pt ? ' pending' : ''}`}>{(p === 'X' || p === 'O') && <span className="ck-crown">♛</span>}</span>
    );
    const ghost = !small && took.has(i) && p === '.' && <span className="ck-took" />;
    const name = p === '.' ? `square ${i}` : `${p === 'x' || p === 'X' ? 'Dark' : 'Light'} ${p === 'X' || p === 'O' ? 'king' : 'piece'}`;
    cells.push(
      play && dark ? (
        <button key={i} type="button" className={cls} data-sq={i} aria-label={name + (targets.has(i) ? ' (you can move here)' : '')} onClick={() => tap(i)}>
          {piece}
          {ghost}
        </button>
      ) : (
        <span key={i} className={cls} data-sq={i}>
          {piece}
          {ghost}
        </span>
      ),
    );
  }
  return (
    <div className={`ck-board${small ? ' small' : ''}`} role={play ? 'grid' : 'img'} aria-label="Checkers board">
      {cells}
    </div>
  );
}

export const checkers = {
  Board: CheckersBoard,
  score: (g) => {
    const [d, l] = K.counts(g.st.b);
    return `Dark ${d[0] + d[1]}${d[1] ? ` (${d[1]} king${d[1] > 1 ? 's' : ''})` : ''} · Light ${l[0] + l[1]}${l[1] ? ` (${l[1]} king${l[1] > 1 ? 's' : ''})` : ''}`;
  },
  status: (g) => (g.st.chain >= 0 ? 'Keep jumping' : ''),
  urgent: (g) => g.st.chain >= 0,
  note: (g) => (g.st.quiet >= 40 ? `${Math.ceil((K.QUIET_LIMIT - g.st.quiet) / 2)} more moves each with nothing taken is a draw` : ''),
  rules: 'Jumps are a must. A piece on the far row becomes a king.',
};
