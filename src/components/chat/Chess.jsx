import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { BOT, TIMES, turnLeft } from '../../../functions/shared/arcade.js';
import * as ch from '../../../functions/shared/chess.js';
import { Icon } from '../shell/icons.jsx';
import { confirmDialog } from '../Dialogs.jsx';
import { Invite, Versus } from './Arcade.jsx';
import { openGameView } from './liveGames.js';
import { CoinNum } from '../CoinNum.jsx';
import { coinStyled, withExact } from '../../coinFormat.js';

// Chess in #arcade (3.11). In the chat, a card with a small board, whose
// move it is and a big Play or Watch button; the game is played in the game
// view (GameView.jsx), big, over the chat. Tap one of your pieces to see
// where it can go, then tap a square. A pawn that reaches the last rank asks
// which piece it becomes. The board turns around for whoever plays Black.
//
// The app only shows the legal moves (functions/shared/chess.js, the same
// rules the server runs); every move is checked by the play function, which
// also decides checkmate, draws and the result.

const first = (n) => (n === BOT ? 'Trotbot' : String(n || '').split(' ')[0]);
const FILES = 'abcdefgh';
const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
};
export const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const HOW = {
  mate: 'Checkmate',
  stalemate: 'Stalemate: a draw',
  material: 'Not enough pieces left to checkmate: a draw',
  repetition: 'The same position three times: a draw',
  fifty: '50 moves each with no capture or pawn move: a draw',
  agreed: 'Draw agreed',
};

// The game as the app sees it: the position, the moves written short,
// each piece's legal moves, what's been taken. From the card's own moves.
function useGame(g) {
  const key = (g.moves || []).join(' ');
  return useMemo(() => {
    const r = ch.replay(g.moves || []);
    if (r.error) {
      const s = ch.parseFen(g.fen || ch.START_FEN) || ch.parseFen(ch.START_FEN);
      return { state: s, sans: [], legal: {}, taken: ch.capturedOf(s) };
    }
    return { state: r.state, sans: r.sans, legal: r.result.over ? {} : ch.movesBySquare(r.state), taken: ch.capturedOf(r.state) };
  }, [key, g.fen]); // eslint-disable-line react-hooks/exhaustive-deps
}
const colorOf = (g, who) => (who === g.white ? 'w' : 'b');
const blackOf = (g) => (g.white === g.a ? g.b : g.a);

// ---------- the pieces ----------
// Simple shapes of our own: a base, a body and a top.
const BODY = {
  p: (
    <>
      <circle cx="20" cy="13" r="5" />
      <path d="M14 31 Q15 22 18 18 L22 18 Q25 22 26 31 Z" />
    </>
  ),
  r: (
    <>
      <path d="M12 31 L13.5 16 L26.5 16 L28 31 Z" />
      <path d="M11 9 H15 V12 H18 V9 H22 V12 H25 V9 H29 V16 H11 Z" />
    </>
  ),
  n: (
    <>
      <path d="M12 31 C12 24 16 21 18 18 C15 18 12 19 10 17 C9 15 12 11 15 10 L16 6 L19 9 C26 9 30 15 29 31 Z" />
      <circle className="cp-eye" cx="16.5" cy="12.5" r="1.1" />
    </>
  ),
  b: (
    <>
      <circle cx="20" cy="6" r="2.2" />
      <path d="M14 31 C13 26 15 23 17 21 C13 19 13 13 20 8.5 C27 13 27 19 23 21 C25 23 27 26 26 31 Z" />
      <path className="cp-line" d="M21.5 12 L18.5 16.5" />
    </>
  ),
  q: (
    <>
      <path d="M11 31 L9 14 L15 21 L17 11 L20 20 L23 11 L25 21 L31 14 L29 31 Z" />
      <circle cx="9" cy="12.5" r="2" />
      <circle cx="17" cy="9.5" r="2" />
      <circle cx="23" cy="9.5" r="2" />
      <circle cx="31" cy="12.5" r="2" />
    </>
  ),
  k: (
    <>
      <path d="M12 31 C11 24 12 19 15 17 L25 17 C28 19 29 24 28 31 Z" />
      <path d="M15 17 C14 11.5 26 11.5 25 17 Z" />
      <path className="cp-line" d="M20 3.5 V11 M16.8 6.5 H23.2" />
    </>
  ),
};
export function ChessPiece({ p, size }) {
  const t = p.toLowerCase();
  const white = p !== t;
  return (
    <svg className={`cp ${white ? 'cp-w' : 'cp-b'}`} viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <rect x="9" y="31" width="22" height="5" rx="1.6" />
      {BODY[t]}
    </svg>
  );
}

// ---------- the board ----------
// pieces: { e2: 'P' }; flip: Black at the bottom; marks: squares to light up.
// onTap(square) makes it a board you can play on.
const Board = memo(function Board({ pieces, flip, last, check, sel, targets, pending, onTap, small = false, label }) {
  const ranks = flip ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flip ? [...FILES].reverse() : [...FILES];
  const cells = [];
  for (const r of ranks)
    for (const f of files) {
      const sq = `${f}${r}`;
      const dark = (FILES.indexOf(f) + r) % 2 === 1;
      const p = pieces[sq];
      const tgt = targets?.[sq];
      const cls = [
        'cb-sq',
        dark ? 'dark' : 'light',
        last && (last.from === sq || last.to === sq) ? 'last' : '',
        sel === sq ? 'sel' : '',
        tgt ? (p ? 'tgt cap' : 'tgt') : '',
        check === sq ? 'check' : '',
        pending && (pending.from === sq || pending.to === sq) ? 'pending' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const name = p ? `${p === p.toUpperCase() ? 'White' : 'Black'} ${PIECE_NAMES[p.toLowerCase()]} on ${sq}` : sq;
      const inner = (
        <>
          {p && <ChessPiece p={p} />}
          {!small && f === files[0] && <span className="cb-rank">{r}</span>}
          {!small && r === ranks[7] && <span className="cb-file">{f}</span>}
        </>
      );
      cells.push(
        onTap ? (
          <button key={sq} type="button" className={cls} data-sq={sq} aria-label={name + (tgt ? ' (you can move here)' : '')} aria-pressed={sel === sq ? 'true' : undefined} onClick={() => onTap(sq)}>
            {inner}
          </button>
        ) : (
          <span key={sq} className={cls} data-sq={sq}>
            {inner}
          </span>
        ),
      );
    }
  return (
    <div className={`cb-board${small ? ' small' : ''}`} role={onTap ? 'grid' : 'img'} aria-label={label}>
      {cells}
    </div>
  );
});

// The king in check, as a square name.
function checkSquare(g, state) {
  if (!g.check || !state) return null;
  const k = state.k[state.turn];
  return ch.sqName(k);
}
function lastOf(g) {
  return g.last && g.last.from ? g.last : null;
}

// ---------- the card in the chat ----------
export function ChessCard({ g, me, act, Name, now, mv, conv, m, onRematch }) {
  const player = me === g.a || me === g.b;
  const game = useGame(g);
  const open = () => openGameView({ conv, m });
  const live = g.status === 'playing';
  const late = live && now - g.lastAt > TIMES.chessTurn;
  const flip = player && colorOf(g, me) === 'b';
  const label = live ? (player ? (g.turn === me ? 'Play: your move' : 'Open') : 'Watch') : 'See the board';
  return (
    <div className="arc-chess chess-card">
      <ChessVs g={g} Name={Name} />
      {g.status === 'open' && <Invite g={g} me={me} act={act} game="chess" now={now} mv={mv} />}
      {g.status !== 'open' && (
        <div className="chess-card-row">
          <button type="button" className="chess-mini" onClick={open} aria-label={player && live ? 'Open the board' : 'See the board'}>
            <Board pieces={ch.piecesOf(game.state)} flip={flip} last={lastOf(g)} check={checkSquare(g, game.state)} small label="The board" />
          </button>
          <div className="chess-card-side">
            <ChessStatus g={g} me={me} now={now} game={game} />
            <button type="button" className={`btn game-open${player && live ? ' primary' : ''}`} onClick={open}>
              <Icon name={player || !live ? 'expand' : 'eye'} /> {label}
            </button>
            {late && player && g.turn !== me && (
              <button type="button" className="btn small" onClick={() => act('claim')}>
                Claim the win
              </button>
            )}
          </div>
        </div>
      )}
      <ChessResult g={g} Name={Name} />
      {g.status === 'done' && player && onRematch && g.how !== 'declined' && <Rematch g={g} me={me} onRematch={onRematch} />}
    </div>
  );
}

function ChessVs({ g, Name }) {
  const black = blackOf(g);
  return (
    <div className="chess-vs">
      <Versus g={{ ...g, a: g.white, b: black }} Name={Name} marks={[<ChessPiece key="w" p="K" size={18} />, <ChessPiece key="b" p="k" size={18} />]} />
    </div>
  );
}

// One line on how the game stands (fixed height: nothing moves under a finger).
function ChessStatus({ g, me, now, game, view = false }) {
  if (g.status !== 'playing') return null;
  const player = me === g.a || me === g.b;
  const mine = g.turn === me;
  const left = turnLeft(g.lastAt, TIMES.chessTurn, now);
  const who = mine ? 'Your move' : `${first(g.turn)}’s move`;
  return (
    <div className={`chess-status${g.check ? ' check' : ''}${mine ? ' mine' : ''}`} role="status">
      <b>{g.check ? `Check! ${who}` : who}</b>
      {g.turn !== BOT && (
        <span className="muted small mono">
          {left > 0 ? clock(left) : player && !mine ? 'time’s up: you can claim the win' : 'time’s up'}
        </span>
      )}
      {view && game?.sans?.length > 0 && <span className="muted small">move {Math.floor(game.sans.length / 2) + 1}</span>}
      {(g.a === BOT || g.b === BOT) && g.level && <span className="chess-level">Trotbot · {ch.BOT_NAMES[g.level] || g.level}</span>}
    </div>
  );
}

function ChessResult({ g, Name }) {
  if (g.status !== 'done') return null;
  const pot = g.bet ? (
    <>
      {' '}
      · <CoinNum n={g.bet * 2} />
    </>
  ) : null;
  const plain = { declined: `${first(g.b)} declined.`, cancelled: 'Canceled.', expired: 'Nobody accepted in time.' }[g.how];
  if (plain) return <div className="muted small arc-result">{plain}</div>;
  if (!g.winner)
    return (
      <div className="arc-result push">
        🤝 {HOW[g.how] || 'A draw'}
        {g.bet ? ': bets back' : ''}
      </div>
    );
  return (
    <div className="arc-result win">
      🏆 <WhoName name={g.winner} Name={Name} /> wins{pot}
      <span className="muted small">
        {' '}
        ({g.how === 'mate' ? 'checkmate' : g.how === 'resigned' ? 'the other player resigned' : g.how === 'timeout' ? 'the other player ran out of time' : g.how})
      </span>
    </div>
  );
}
const WhoName = ({ name, Name }) => (name === BOT ? <b className="arc-bot">🤖 Trotbot</b> : <Name name={name} />);

// Play again: the same people and bet, colors swapped.
function Rematch({ g, me, onRematch }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const other = me === g.a ? g.b : g.a;
  const go = async () => {
    setBusy(true);
    setNote('');
    const color = colorOf(g, me) === 'w' ? 'black' : 'white';
    const r = await onRematch([other === BOT ? 'Trotbot' : `@${other}`, color, ...(other === BOT && g.level ? [g.level] : []), ...(g.bet ? [String(g.bet)] : [])]);
    setBusy(false);
    if (r?.note) setNote(r.note.title || 'That didn’t go through.');
  };
  return (
    <div className="chess-rematch">
      <button type="button" className="btn" disabled={busy} aria-busy={busy ? 'true' : undefined} onClick={go}>
        <Icon name="repeat" /> {busy ? 'Sending…' : `Rematch ${first(other)}`}
        {g.bet ? (
          <span className="muted small">
            {' '}
            · <CoinNum n={g.bet} /> each
          </span>
        ) : null}
      </button>
      {note && <div className="casino-error small">{note}</div>}
    </div>
  );
}

// ---------- the game view ----------
export function ChessView({ g, me, act, Name, now, mv }) {
  const player = me === g.a || me === g.b;
  const other = me === g.a ? g.b : g.a;
  const game = useGame(g);
  const myColor = player ? colorOf(g, me) : 'w';
  const flip = myColor === 'b';
  const myTurn = g.status === 'playing' && g.turn === me;
  const [sel, setSel] = useState(null);
  const [promo, setPromo] = useState(null); // { from, to, list }
  const late = g.status === 'playing' && now - g.lastAt > TIMES.chessTurn;
  const pendingMove = /^m:[a-h][1-8][a-h][1-8]/.test(mv.pending || '') ? { from: mv.pending.slice(2, 4), to: mv.pending.slice(4, 6) } : null;
  // A new position: nothing picked.
  const key = (g.moves || []).length;
  useEffect(() => {
    setSel(null);
    setPromo(null);
  }, [key, g.status]);
  const pieces = useMemo(() => {
    const p = ch.piecesOf(game.state);
    // The move on its way shows at once.
    if (pendingMove && p[pendingMove.from]) {
      p[pendingMove.to] = p[pendingMove.from];
      delete p[pendingMove.from];
    }
    return p;
  }, [game.state, pendingMove?.from, pendingMove?.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const targets = useMemo(() => {
    if (!sel || !myTurn) return null;
    return Object.fromEntries((game.legal[sel] || []).map((x) => [x.to, true]));
  }, [sel, myTurn, game.legal]);

  const tap = (sq) => {
    if (!myTurn || mv.pending) return;
    const p = game.state && ch.piecesOf(game.state)[sq];
    const mineHere = p && (p === p.toUpperCase() ? 'w' : 'b') === myColor;
    if (sel && targets?.[sq]) {
      const list = (game.legal[sel] || []).filter((x) => x.to === sq);
      if (list.length > 1) return setPromo({ from: sel, to: sq, list });
      setSel(null);
      return mv.send(`m:${list[0].uci}`);
    }
    if (mineHere && game.legal[sq]?.length) return setSel(sel === sq ? null : sq);
    if (mineHere) return setSel(null);
    setSel(null);
  };
  const resign = async () => {
    const ok = await confirmDialog({
      title: 'Resign this game?',
      body: withExact(`${first(other)} wins${g.bet ? ` both bets (${coinStyled(g.bet * 2)} coins)` : ''}.`, g.bet ? g.bet * 2 : 0),
      okLabel: 'Resign',
      danger: true,
    });
    if (ok) act('resign');
  };

  if (g.status === 'open')
    return (
      <div className="chess-view">
        <ChessVs g={g} Name={Name} />
        <Invite g={g} me={me} act={act} game="chess" now={now} mv={mv} />
      </div>
    );

  const offer = g.status === 'playing' && g.drawOffer;
  return (
    <div className="chess-view">
      <ChessVs g={g} Name={Name} />
      <div className="chess-line">
        {offer && player && offer !== me ? (
          <div className="chess-offer" role="status">
            <b>{first(offer)} offers a draw.</b>
            <button type="button" className="btn small primary" disabled={!!mv.pending} onClick={() => mv.send('draw')}>
              Accept draw
            </button>
            <button type="button" className="btn small" disabled={!!mv.pending} onClick={() => mv.send('nodraw')}>
              No thanks
            </button>
          </div>
        ) : g.status === 'playing' ? (
          <ChessStatus g={g} me={me} now={now} game={game} view />
        ) : (
          <ChessResult g={g} Name={Name} />
        )}
      </div>
      <Taken at="top" list={flip ? game.taken.w : game.taken.b} lead={flip ? game.taken.lead : -game.taken.lead} />
      <div className={`chess-board-wrap${myTurn ? ' my-turn' : ''}`}>
        <Board
          pieces={pieces}
          flip={flip}
          last={pendingMove || lastOf(g)}
          check={pendingMove ? null : checkSquare(g, game.state)}
          sel={sel}
          targets={targets}
          pending={pendingMove}
          onTap={player && g.status === 'playing' ? tap : null}
          label={`Chess board, ${flip ? 'Black' : 'White'} at the bottom`}
        />
        {promo && (
          <div className="chess-promo" role="dialog" aria-label="Pick a piece">
            <span className="small">Your pawn becomes a…</span>
            <div className="chess-promo-row">
              {['q', 'r', 'b', 'n'].map((t) => {
                const x = promo.list.find((y) => y.promo === t);
                if (!x) return null;
                return (
                  <button
                    key={t}
                    type="button"
                    className="chess-promo-btn"
                    aria-label={PIECE_NAMES[t]}
                    onClick={() => {
                      setPromo(null);
                      setSel(null);
                      mv.send(`m:${x.uci}`);
                    }}
                  >
                    <ChessPiece p={myColor === 'w' ? t.toUpperCase() : t} />
                    <span>{PIECE_NAMES[t]}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" className="link-btn small" onClick={() => setPromo(null)}>
              Cancel
            </button>
          </div>
        )}
      </div>
      <Taken at="bottom" list={flip ? game.taken.b : game.taken.w} lead={flip ? -game.taken.lead : game.taken.lead} />
      <MoveList sans={game.sans} />
      <div className="chess-actions">
        {mv.error ? <div className="casino-error small">{mv.error}</div> : <span />}
        {player && g.status === 'playing' && (
          <span className="chess-btns">
            {late && g.turn !== me && (
              <button type="button" className="btn small primary" onClick={() => act('claim')}>
                Claim the win
              </button>
            )}
            {!(offer && offer !== me) && (
              <button type="button" className="btn small" disabled={offer === me || !!mv.pending} onClick={() => act('draw')}>
                {offer === me ? 'Draw offered' : 'Offer a draw'}
              </button>
            )}
            <button type="button" className="btn small" onClick={resign}>
              Resign
            </button>
          </span>
        )}
      </div>
      {g.botNo > 0 && g.status === 'playing' && <div className="muted tiny chess-note">Trotbot wants to play on.</div>}
    </div>
  );
}

// The pieces one side has taken, and the material lead.
function Taken({ list, lead, at }) {
  return (
    <div className={`chess-taken ${at}`} aria-label={list.length ? `Taken: ${list.map((p) => PIECE_NAMES[p.toLowerCase()]).join(', ')}` : 'Nothing taken'}>
      {list.map((p, i) => (
        <ChessPiece key={i} p={p} size={16} />
      ))}
      {lead > 0 && <span className="muted tiny mono">+{lead}</span>}
    </div>
  );
}

// 1. e4 e5 2. Nf3 …, kept scrolled to the newest move.
function MoveList({ sans }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [sans.length]);
  if (!sans.length) return <div className="chess-moves muted small">White moves first.</div>;
  const pairs = [];
  for (let i = 0; i < sans.length; i += 2) pairs.push([sans[i], sans[i + 1]]);
  return (
    <ol className="chess-moves" ref={ref} aria-label="Moves">
      {pairs.map(([w, b], i) => (
        <li key={i}>
          <span className="muted">{i + 1}.</span> {w} {b || ''}
        </li>
      ))}
    </ol>
  );
}
