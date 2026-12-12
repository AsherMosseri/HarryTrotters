import { useMemo } from 'react';
import * as G from '../../../../functions/shared/backgammon.js';
import { Die } from '../Die.jsx';
import { firstName, useSelect } from './common.js';

// Backgammon: the dice the server rolled are above the board. Tap one of
// your checkers that can move (they're outlined), then where it goes (a
// point, or the tray on the right to bear off). White's home is the bottom
// right; for Black the board is drawn the other way up, so your home is
// always bottom right.
const TOP = [13, 14, 15, 16, 17, 18, 0, 19, 20, 21, 22, 23, 24]; // 0: the bar
const BOTTOM = [12, 11, 10, 9, 8, 7, 0, 6, 5, 4, 3, 2, 1];
const SHOW = 5;

function Stack({ n, side, top, tgt, pending }) {
  const count = Math.abs(n);
  const shown = Math.min(count, SHOW);
  return (
    <span className={`bk-stack${top ? ' top' : ''}`}>
      {Array.from({ length: shown }, (_, k) => (
        <span key={k} className={`bk-chk s${side}${pending && k === shown - 1 ? ' pending' : ''}`}>
          {k === shown - 1 && count > SHOW ? <b>{count}</b> : null}
        </span>
      ))}
      {tgt && <span className="bk-dot" />}
    </span>
  );
}

export function BackgammonBoard({ st, side = 0, play, pending, small }) {
  const [sel, setSel] = useSelect(st);
  const legal = useMemo(() => (play ? G.movesBySquare(st) : {}), [st, play]);
  const targets = sel ? legal[sel] || [] : [];
  const tgtSet = new Set(targets.map((t) => String(t.to)));
  const flip = side === 1;
  const rows = flip ? [BOTTOM, TOP] : [TOP, BOTTOM];
  const me = side;
  const [pf] = pending ? pending.split(':') : [null];
  const last = useMemo(() => {
    // The points the last moves (this turn's, or else the turn before) went from and to.
    const list = st.steps?.length ? st.steps : st.prev || [];
    const who = st.steps?.length ? st.turn : st.prevSide;
    const out = new Set();
    for (const s of list) {
      const [a, b] = G.stepText(s, who).replace('*', '').split('/');
      out.add(a);
      out.add(b);
    }
    return out;
  }, [st]);
  const tap = (key) => {
    if (!play) return;
    if (sel && tgtSet.has(key)) {
      const pickOne = targets.filter((t) => String(t.to) === key).sort((a, b) => a.d - b.d)[0];
      setSel(null);
      return play(pickOne.move);
    }
    setSel(legal[key] ? (sel === key ? null : key) : null);
  };
  const cell = (pt, r, c) => {
    const isTop = r === 0;
    if (pt === 0) {
      // The bar: theirs on top, yours below.
      const s = isTop ? 1 - me : me;
      const n = st.bar[s];
      const can = play && s === st.turn && legal.bar;
      const cls = `bk-bar${sel === 'bar' && s === me ? ' sel' : ''}${can ? ' can' : ''}`;
      const inner = n ? <Stack n={n} side={s} top={isTop} pending={pf === 'bar' && s === st.turn} /> : null;
      return can ? (
        <button key={`bar${r}`} type="button" className={cls} style={{ gridRow: r + 1, gridColumn: c + 1 }} aria-label={`Your checkers on the bar: ${n}`} onClick={() => tap('bar')}>
          {inner}
        </button>
      ) : (
        <span key={`bar${r}`} className={cls} style={{ gridRow: r + 1, gridColumn: c + 1 }}>
          {inner}
        </span>
      );
    }
    const n = st.pts[pt - 1];
    const owner = n > 0 ? 0 : n < 0 ? 1 : -1;
    const key = String(pt);
    const can = play && !!legal[key];
    const tgt = tgtSet.has(key);
    const cls = ['bk-pt', isTop ? 'top' : 'bottom', (pt + (isTop ? 1 : 0)) % 2 ? 'odd' : 'even', sel === key ? 'sel' : '', can ? 'can' : '', tgt ? 'tgt' : '', last.has(key) ? 'last' : ''].filter(Boolean).join(' ');
    const inner = (
      <>
        {n !== 0 && <Stack n={n} side={owner} top={isTop} pending={pf === key} />}
        {n === 0 && tgt && <Stack n={0} side={0} top={isTop} tgt />}
        {!small && <span className="bk-num">{pt}</span>}
      </>
    );
    return play && (can || tgt) ? (
      <button key={pt} type="button" className={cls} data-pt={pt} style={{ gridRow: r + 1, gridColumn: c + 1 }} aria-label={`Point ${pt}: ${Math.abs(n)} ${owner === 0 ? 'white' : owner === 1 ? 'black' : ''}${tgt ? ' (move here)' : ''}`} onClick={() => tap(key)}>
        {inner}
      </button>
    ) : (
      <span key={pt} className={cls} data-pt={pt} style={{ gridRow: r + 1, gridColumn: c + 1 }}>
        {inner}
      </span>
    );
  };
  const offTgt = tgtSet.has('off');
  const tray = (r) => {
    const s = r === 0 ? 1 - me : me;
    const cls = `bk-tray${r === 1 && offTgt ? ' tgt' : ''}`;
    const inner = (
      <>
        <span className={`bk-off s${s}`} style={{ '--n': st.off[s] }} />
        <b className="bk-offn">{st.off[s]}</b>
      </>
    );
    return r === 1 && offTgt && play ? (
      <button key="tray" type="button" className={cls} style={{ gridRow: 2, gridColumn: 14 }} aria-label="Bear off" onClick={() => tap('off')}>
        {inner}
      </button>
    ) : (
      <span key={`tray${r}`} className={cls} style={{ gridRow: r + 1, gridColumn: 14 }} aria-label={`${s === me ? 'Your' : 'Their'} checkers off: ${st.off[s]}`}>
        {inner}
      </span>
    );
  };
  const used = [...(st.roll || [])];
  const dice = st.roll?.[0] === st.roll?.[1] ? [st.roll[0], st.roll[0], st.roll[0], st.roll[0]] : used;
  const left = [...(st.dice || [])];
  const shownDice = dice.map((d) => {
    const k = left.indexOf(d);
    if (k >= 0) {
      left.splice(k, 1);
      return { d, used: false };
    }
    return { d, used: true };
  });
  return (
    <div className={`bk-wrap${small ? ' small' : ''}`}>
      {!small && (
        <div className={`bk-dice s${st.turn}`} aria-label={`Dice: ${(st.dice || []).join(' and ') || 'used'}`}>
          <span className={`bg-mark bg-backgammon s${st.turn}`} />
          {shownDice.map((x, k) => (
            <span key={k} className={x.used ? 'used' : ''}>
              <Die n={x.d} i={k} />
            </span>
          ))}
        </div>
      )}
      <div className="bk-board" role={play ? 'grid' : 'img'} aria-label="Backgammon board">
        {rows.map((row, r) => row.map((pt, c) => cell(pt, r, c)))}
        {tray(0)}
        {tray(1)}
      </div>
    </div>
  );
}

const nameOf = (g, side) => (side === 0 ? g.first : g.first === g.a ? g.b : g.a);
export const backgammon = {
  Board: BackgammonBoard,
  score: (g) => {
    const [w, b] = G.pips(g.st);
    return `To go (pips): White ${w} · Black ${b}`;
  },
  note: (g) => {
    const st = g.st;
    if (g.status !== 'playing') return '';
    if (st.passed >= 0) return `${firstName(nameOf(g, st.passed))} rolled and couldn’t move.`;
    if (st.prev?.length && !st.steps?.length) return `${firstName(nameOf(g, st.prevSide))} played ${st.prev.map((s) => G.stepText(s, st.prevSide)).join(', ')}.`;
    if ((st.ply || 0) === 0) return `Opening roll: White ${st.first[0]}, Black ${st.first[1]}.`;
    return '';
  },
  rules: 'Use as many dice as you can. Two or more checkers make a point they can’t land on; one alone can be hit.',
};
