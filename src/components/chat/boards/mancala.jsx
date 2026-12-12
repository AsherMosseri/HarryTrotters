import * as M from '../../../../functions/shared/mancala.js';
import { firstName } from './common.js';

// Mancala: your six pits along the bottom (sowing goes right, then up into
// your store on the right); theirs along the top. Tap one of your pits.
function Seeds({ n }) {
  const shown = Math.min(n, 12);
  return (
    <span className="mc-seeds" aria-hidden="true">
      {Array.from({ length: shown }, (_, k) => (
        <i key={k} style={{ '--k': k }} />
      ))}
    </span>
  );
}
export function MancalaBoard({ st, side = 0, play, pending, small }) {
  const me = side;
  const them = 1 - side;
  const legal = new Set(play ? M.moves(st).map(Number) : []);
  const pend = pending != null ? +pending : -1;
  const pit = (s, k) => {
    const i = M.pitOf(s, k);
    const n = st.pits[i];
    const can = s === st.turn && legal.has(k);
    const cls = ['mc-pit', st.last === i ? 'last' : '', st.from === i ? 'from' : '', st.took === i ? 'took' : '', can ? 'can' : '', s === st.turn && k === pend ? 'pending' : ''].filter(Boolean).join(' ');
    const inner = (
      <>
        <Seeds n={n} />
        <b className="mc-n">{n}</b>
      </>
    );
    return can && play ? (
      <button key={i} type="button" className={cls} data-pit={k} aria-label={`Your pit ${k + 1}: ${n} seeds`} onClick={() => play(String(k))}>
        {inner}
      </button>
    ) : (
      <span key={i} className={cls} data-pit={s === me ? k : undefined} aria-label={`${n} seeds`}>
        {inner}
      </span>
    );
  };
  const store = (s) => (
    <span className={`mc-store s${s}${st.last === M.store(s) ? ' last' : ''}`} aria-label={`${s === me ? 'Your' : 'Their'} store: ${st.pits[M.store(s)]}`}>
      <Seeds n={st.pits[M.store(s)]} />
      <b className="mc-n">{st.pits[M.store(s)]}</b>
    </span>
  );
  return (
    <div className={`mc-board${small ? ' small' : ''}`} role={play ? 'group' : 'img'} aria-label="Mancala board">
      {store(them)}
      <div className="mc-row top">{[5, 4, 3, 2, 1, 0].map((k) => pit(them, k))}</div>
      <div className="mc-row bottom">{[0, 1, 2, 3, 4, 5].map((k) => pit(me, k))}</div>
      {store(me)}
    </div>
  );
}
const nameOf = (g, side) => (side === 0 ? g.first : g.first === g.a ? g.b : g.a);
export const mancala = {
  Board: MancalaBoard,
  score: (g, me) => {
    const p = g.st.pits;
    const mine = me === g.a || me === g.b ? (me === g.first ? 0 : 1) : 0;
    return `Stores: ${firstName(nameOf(g, mine))} ${p[M.store(mine)]} · ${firstName(nameOf(g, 1 - mine))} ${p[M.store(1 - mine)]}`;
  },
  status: (g) => (g.st.again && g.status === 'playing' ? 'Go again' : ''),
  urgent: (g) => !!g.st.again,
  note: (g) => (g.st.again && g.status === 'playing' ? `${firstName(nameOf(g, g.st.turn))}’s last seed landed in their store: another turn.` : g.st.took >= 0 && g.status === 'playing' ? 'A capture!' : ''),
  rules: 'Sow the seeds of one of your pits to the right. Last seed in your store: go again. In an empty pit of yours: take what’s across.',
};
