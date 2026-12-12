import { useMemo } from 'react';
import * as M from '../../../../functions/shared/morris.js';
import { firstName, useSelect } from './common.js';

// Nine Men's Morris: while placing, tap an empty point; then tap one of
// your pieces and where it goes. After a mill, tap one of their pieces
// (they're outlined) to take it.
const STEP = 14;
const PAD = 8;
const at = (i) => [PAD + M.XY[i][0] * STEP, PAD + M.XY[i][1] * STEP];
const SIZE = PAD * 2 + STEP * 6;
const LINES = [
  [0, 2], [3, 5], [6, 8], [9, 11], [12, 14], [15, 17], [18, 20], [21, 23],
  [0, 21], [3, 18], [6, 15], [1, 7], [16, 22], [8, 17], [5, 20], [2, 23],
];

export function MorrisBoard({ st, play, pending, small }) {
  const [sel, setSel] = useSelect(st);
  const legal = useMemo(() => (play ? M.moves(st) : []), [st, play]);
  const placing = play && !st.remove && st.hand[st.turn] > 0;
  const removable = new Set(st.remove ? legal.map((m) => +m.slice(1)) : []);
  const from = new Set(!st.remove && !placing ? legal.map((m) => +m.split('-')[0]) : []);
  const to = new Set(sel != null ? legal.filter((m) => m.startsWith(`${sel}-`)).map((m) => +m.split('-')[1]) : placing ? legal.map(Number) : []);
  const pend = pending || '';
  const tap = (i) => {
    if (!play) return;
    if (st.remove) return removable.has(i) && play(`x${i}`);
    if (placing) return to.has(i) && play(String(i));
    if (sel != null && to.has(i)) {
      setSel(null);
      return play(`${sel}-${i}`);
    }
    setSel(from.has(i) ? (sel === i ? null : i) : null);
  };
  const last = st.last || [];
  return (
    <div className={`mr-wrap${small ? ' small' : ''}`}>
      {!small && <Hand n={st.hand[1]} side={1} />}
      <svg className={`mr-board${small ? ' small' : ''}`} viewBox={`0 0 ${SIZE} ${SIZE}`} role={play ? 'group' : 'img'} aria-label="Nine Men’s Morris board">
        {LINES.map(([a, b]) => {
          const [x1, y1] = at(a);
          const [x2, y2] = at(b);
          return <line key={`${a}-${b}`} x1={x1} y1={y1} x2={x2} y2={y2} className="mr-line" />;
        })}
        {M.XY.map((_, i) => {
          const [x, y] = at(i);
          let ch = st.b[i];
          if (pend.startsWith('x') && +pend.slice(1) === i) ch = '.';
          else if (pend.includes('-')) {
            const [f, t] = pend.split('-').map(Number);
            if (f === i) ch = '.';
            if (t === i) ch = st.turn === 0 ? 'x' : 'o';
          } else if (pend && +pend === i) ch = st.turn === 0 ? 'x' : 'o';
          const can = (st.remove && removable.has(i)) || (!st.remove && !placing && from.has(i) && sel == null);
          const tgt = to.has(i) && (placing || sel != null);
          const cls = ['mr-pt', ch !== '.' ? `s${ch === 'x' ? 0 : 1}` : 'empty', sel === i ? 'sel' : '', can ? 'can' : '', st.remove && removable.has(i) ? 'take' : '', tgt ? 'tgt' : '', last.includes(i) ? 'last' : '', st.took === i ? 'took' : ''].filter(Boolean).join(' ');
          const clickable = play && (can || tgt || from.has(i));
          return (
            <g key={i} className={cls} data-pt={i} {...(clickable && { role: 'button', tabIndex: 0, 'aria-label': `Point ${i}`, onClick: () => tap(i), onKeyDown: (e) => (e.key === 'Enter' || e.key === ' ') && tap(i) })}>
              <circle cx={x} cy={y} r={clickable ? 7 : 0} className="mr-hit" />
              {ch !== '.' ? <circle cx={x} cy={y} r="5" className="mr-piece" /> : <circle cx={x} cy={y} r={tgt ? 2.6 : 1.7} className="mr-dot" />}
            </g>
          );
        })}
      </svg>
      {!small && <Hand n={st.hand[0]} side={0} />}
    </div>
  );
}
function Hand({ n, side }) {
  if (!n) return <div className="mr-hand" />;
  return (
    <div className="mr-hand" aria-label={`${n} left to place`}>
      {Array.from({ length: n }, (_, k) => (
        <span key={k} className={`bg-mark bg-morris s${side}`} />
      ))}
    </div>
  );
}
const nameOf = (g, side) => (side === 0 ? g.first : g.first === g.a ? g.b : g.a);
export const morris = {
  Board: MorrisBoard,
  score: (g) => {
    const st = g.st;
    const n = (s) => M.countOf(st.b, s) + st.hand[s];
    return `Red ${n(0)} · Blue ${n(1)} pieces${st.hand[0] || st.hand[1] ? ` (still to place: Red ${st.hand[0]}, Blue ${st.hand[1]})` : ''}`;
  },
  status: (g) => (g.st.remove ? 'A mill! Take one of their pieces' : ''),
  urgent: (g) => !!g.st.remove,
  note: (g) => (g.status === 'playing' && g.st.remove ? `${firstName(nameOf(g, g.st.turn))} made a mill and takes a piece.` : ''),
  rules: 'Three in a line takes a piece. Down to two pieces, or no moves, loses. At three, your pieces can fly.',
};
