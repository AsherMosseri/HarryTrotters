import { useState } from 'react';
import { BOT, TIMES, sideOf, turnLeft } from '../../../functions/shared/arcade.js';
import { BOARDS, BOARD_ICON, BOARD_LABEL } from '../../../functions/shared/boards.js';
import { Icon } from '../shell/icons.jsx';
import { confirmDialog } from '../Dialogs.jsx';
import { Invite, Versus } from './Arcade.jsx';
import { openGameView } from './liveGames.js';
import { CoinNum } from '../CoinNum.jsx';
import { coinStyled, withExact } from '../../coinFormat.js';
import { BOARD_ART } from './boards/art.jsx';

// The board games that came after chess (3.15): checkers, reversi, dots and
// boxes, mancala, five in a row, backgammon and Nine Men's Morris. One card
// and one game view for all of them, like chess: in the chat, a small board,
// whose move it is and a Play or Watch button; the game itself is played in
// the game view (GameView.jsx), big, over the chat. Each game draws its own
// board (boards/*.jsx) and the rules come from functions/shared/<game>.js,
// the same code the server checks every move with.

const first = (n) => (n === BOT ? 'Trotbot' : String(n || '').split(' ')[0]);
const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
};
export const secondOf = (g) => (g.first === g.a ? g.b : g.a);
const LEVEL_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
// How a game ended, in words.
const WIN_HOW = {
  line: 'five in a row',
  count: 'on the count',
  blocked: 'the other side had no moves left',
  taken: 'every piece taken',
  fewer: 'the other side was down to two pieces',
  off: 'bore off all fifteen',
  resigned: 'the other player resigned',
  timeout: 'the other player ran out of time',
};
const DRAW_HOW = {
  quiet: (game) => (game === 'checkers' ? '40 moves each with nothing taken and only kings moving: a draw' : '50 moves each with nothing taken: a draw'),
  long: () => 'A very long game: a draw',
  full: () => 'The board is full: a draw',
  count: () => 'The same count: a draw',
  agreed: () => 'Draw agreed',
};

// The two sides' marks (a small disc or stone in the side's color).
export function SideMark({ game, side, size = 16 }) {
  return <span className={`bg-mark bg-${game} s${side}`} style={{ width: size, height: size }} aria-hidden="true" />;
}

function BoardVs({ g, game, Name }) {
  return (
    <div className="chess-vs">
      <Versus g={{ ...g, a: g.first, b: secondOf(g) }} Name={Name} marks={[<SideMark key="0" game={game} side={0} />, <SideMark key="1" game={game} side={1} />]} />
    </div>
  );
}

// One line on how the game stands (fixed height: nothing moves under a finger).
function BoardStatus({ g, me, now, game }) {
  if (g.status !== 'playing') return null;
  const player = me === g.a || me === g.b;
  const mine = g.turn === me;
  const left = turnLeft(g.lastAt, TIMES.boardTurn, now);
  const who = mine ? 'Your move' : `${first(g.turn)}’s move`;
  const art = BOARD_ART[game];
  const extra = art.status?.(g, me) || '';
  return (
    <div className={`chess-status${mine ? ' mine' : ''}`} role="status">
      <b>{extra && mine && art.urgent?.(g) ? extra : who}</b>
      {g.turn !== BOT && (
        <span className="muted small mono">{left > 0 ? clock(left) : player && !mine ? 'time’s up: you can claim the win' : 'time’s up'}</span>
      )}
      {(g.a === BOT || g.b === BOT) && g.level && <span className="chess-level">Trotbot · {LEVEL_NAME[g.level] || g.level}</span>}
      {g.tourney && <span className="chess-level">🏆 {g.tourney.label || 'Tournament'}</span>}
    </div>
  );
}

// The score or count under the status, per game (discs, boxes, seeds, pieces).
function BoardScore({ g, game, me }) {
  const s = BOARD_ART[game].score?.(g, me);
  return s ? <div className="bg-score small">{s}</div> : null;
}

function BoardResult({ g, game, Name }) {
  if (g.status !== 'done') return null;
  const plain = { declined: `${first(g.b)} declined.`, cancelled: 'Canceled.', expired: 'Nobody accepted in time.' }[g.how];
  if (plain) return <div className="muted small arc-result">{plain}</div>;
  if (!g.winner)
    return (
      <div className="arc-result push">
        🤝 {(DRAW_HOW[g.how] || (() => 'A draw'))(game)}
        {g.bet ? ': bets back' : ''}
      </div>
    );
  return (
    <div className="arc-result win">
      🏆 {g.winner === BOT ? <b className="arc-bot">🤖 Trotbot</b> : <Name name={g.winner} />} wins
      {g.bet ? (
        <>
          {' '}
          · <CoinNum n={g.bet * 2} />
        </>
      ) : null}
      <span className="muted small"> ({WIN_HOW[g.how] || g.how})</span>
    </div>
  );
}

// Play again: the same people and bet, the other side first.
function Rematch({ g, me, game, onRematch }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const other = me === g.a ? g.b : g.a;
  const go = async () => {
    setBusy(true);
    setNote('');
    const side = sideOf(g, me) === 0 ? 'second' : 'first';
    const r = await onRematch([other === BOT ? 'Trotbot' : `@${other}`, side, ...(other === BOT && g.level ? [g.level] : []), ...(g.bet ? [String(g.bet)] : [])]);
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
      {game === 'fiveinrow' && <span className="muted tiny">The rematch swaps who goes first.</span>}
    </div>
  );
}

// ---------- the card in the chat ----------
export function BoardCard({ game, g, me, act, Name, now, mv, conv, m, onRematch }) {
  const player = me === g.a || me === g.b;
  const open = () => openGameView({ conv, m });
  const live = g.status === 'playing';
  const late = live && now - g.lastAt > TIMES.boardTurn;
  const art = BOARD_ART[game];
  const label = live ? (player ? (g.turn === me ? 'Play' : 'Open') : 'Watch') : 'See the board';
  return (
    <div className={`arc-chess bg-card bg-card-${game}`}>
      <BoardVs g={g} game={game} Name={Name} />
      {g.status === 'open' && <Invite g={g} me={me} act={act} game={game} now={now} mv={mv} />}
      {g.status !== 'open' && (
        <div className="chess-card-row">
          <button type="button" className={`chess-mini bg-mini bg-mini-${game}`} onClick={open} aria-label={player && live ? 'Open the board' : 'See the board'}>
            <art.Board st={g.st} side={player ? sideOf(g, me) : 0} small g={g} />
          </button>
          <div className="chess-card-side">
            <BoardStatus g={g} me={me} now={now} game={game} />
            <BoardScore g={g} game={game} me={me} />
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
      <BoardResult g={g} game={game} Name={Name} />
      {g.status === 'done' && player && onRematch && !g.tourney && !['declined', 'cancelled', 'expired'].includes(g.how) && (
        <Rematch g={g} me={me} game={game} onRematch={onRematch} />
      )}
    </div>
  );
}

// ---------- the game view ----------
export function BoardView({ game, g, me, act, Name, now, mv }) {
  const player = me === g.a || me === g.b;
  const other = me === g.a ? g.b : g.a;
  const mod = BOARDS[game];
  const art = BOARD_ART[game];
  const side = player ? sideOf(g, me) : 0;
  const myTurn = g.status === 'playing' && g.turn === me;
  const late = g.status === 'playing' && now - g.lastAt > TIMES.boardTurn;
  const pending = /^m:/.test(mv.pending || '') ? mv.pending.slice(2) : null;
  const play = myTurn && !mv.pending ? (move) => mv.send(`m:${move}`) : null;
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
      <div className="chess-view bg-view">
        <BoardVs g={g} game={game} Name={Name} />
        <Invite g={g} me={me} act={act} game={game} now={now} mv={mv} />
      </div>
    );
  const offer = g.status === 'playing' && g.drawOffer;
  return (
    <div className={`chess-view bg-view bg-view-${game}`}>
      <BoardVs g={g} game={game} Name={Name} />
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
          <BoardStatus g={g} me={me} now={now} game={game} />
        ) : (
          <BoardResult g={g} game={game} Name={Name} />
        )}
      </div>
      <div className="bg-under">
        <BoardScore g={g} game={game} me={me} />
        {art.note && <span className="muted tiny">{art.note(g, me)}</span>}
      </div>
      <div className={`chess-board-wrap bg-board-wrap${myTurn ? ' my-turn' : ''}`}>
        <art.Board st={g.st} side={side} play={play} pending={pending} g={g} me={me} />
      </div>
      <div className="chess-actions">
        {mv.error ? <div className="casino-error small">{mv.error}</div> : <span className="muted tiny bg-rules">{art.rules}</span>}
        {player && g.status === 'playing' && (
          <span className="chess-btns">
            {late && g.turn !== me && (
              <button type="button" className="btn small primary" onClick={() => act('claim')}>
                Claim the win
              </button>
            )}
            {mod.DRAWS && !(offer && offer !== me) && (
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

export const boardTitle = (game) => `${BOARD_ICON[game]} ${BOARD_LABEL[game]}`;
