import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../common.jsx';
import { BOT, C4_COLS, C4_ROWS, RACES, RPS, TIMES, isLive, turnLeft } from '../../../functions/shared/arcade.js';
import { AWARD_CAPS } from '../../../functions/shared/coins.js';
import { serverNow } from '../../serverTime.js';
import { ONE_ROUND, useCantWait } from '../../cover.js';
import { FunShare, RaceCard } from './FunCards.jsx';
import { BattleshipCard, BattleshipView } from './Battleship.jsx';
import { useHeld } from './useReveals.js';
import { VIEW_GAMES, noteCard, openGameView, useFreshCmd } from './liveGames.js';
import { Icon } from '../shell/icons.jsx';
import { Die } from './Die.jsx';
import { ActBtn, Amt } from './Casino.jsx';
import { useCoinFormat } from '../CoinNum.jsx';
import { useControls } from '../../controls.js';
import { exactCoins } from '../../coinFormat.js';
import { FlipCoin, ensureCasinoDefs } from './casinoArt.jsx';
import { useMove } from './useMove.js';
import { askResign } from './resign.js';
import { KINDS } from '../../../functions/shared/challenge.js';
import { GRACE_MS } from '../../../functions/shared/battles.js';
import { PetBattleCard } from './PetBattleCard.jsx';
import { ChessCard, ChessView } from './Chess.jsx';
import { BoardCard, BoardView } from './Boards.jsx';
import { EmpireCard, EmpireView } from './Empire.jsx';
import { BOARD_GAMES } from '../../../functions/shared/boards.js';
import { useArcade } from '../arcade/arcadeMode.js';
import { Coin } from '../Coin.jsx';

// Multiplayer game cards in #arcade (the play function runs the games; see
// functions/shared/arcade.js). Buttons send moves; timers ask the server to
// move things along ("peek") when a countdown runs out.

export const ARCADE_CARDS = ['rps', 'tictactoe', 'connect4', 'duel', 'trivia', 'hangman', 'typerace', 'heist', 'battleship', 'tetris', 'minesweep', 'challenge', 'battle', 'chess', ...BOARD_GAMES, 'empire'];
const coins = (n) => <Amt n={n} />;

// Prizes the daily game limit cut short (the server puts what it paid in g.paid).
function LimitLine({ g, me }) {
  const f = useCoinFormat();
  const cut = Object.entries(g.paid || {});
  if (!cut.length) return null;
  const who = cut.map(([n, k]) => `${n === me ? 'you' : n.split(' ')[0]} got ${f.n(k)}`).join(' · ');
  return (
    <div className="muted tiny">
      Daily limit reached ({who}): game prizes and /daily pay up to {f.n(AWARD_CAPS.game)} coins a day.
    </div>
  );
}
// Wins the ceiling cut (the server puts what it paid in g.capped): nobody
// holds more than their ceiling (the viewer's coin rules: 1,000,000, or a
// googol before 4.0).
function CapLine({ g, me }) {
  const f = useCoinFormat();
  const { rules } = useControls();
  const cut = Object.entries(g.capped || {});
  if (!cut.length) return null;
  const who = cut.map(([n, k]) => `${n === me ? 'you' : n.split(' ')[0]} won ${f.n(k)}`).join(' · ');
  return <div className="muted tiny">Capped ({who}): nobody can hold more than {rules.maxText} coins.</div>;
}
const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
const clock = (ms) => {
  const s = secs(ms);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
};

// The server's clock, ticking every `every` ms while on.
function useNow(on, every = 250) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    if (!on) return;
    setNow(serverNow());
    const t = setInterval(() => setNow(serverNow()), every);
    return () => clearInterval(t);
  }, [on, every]);
  return now;
}

// Ask the server to settle things once `at` has passed (a little jitter so
// everyone watching doesn't ask at the same instant).
function usePeekAt(at, live, act) {
  useEffect(() => {
    if (!live || !at) return;
    const t = setTimeout(() => act('peek', true), Math.max(0, at - serverNow()) + 150 + Math.random() * 350);
    return () => clearTimeout(t);
  }, [at, live]); // eslint-disable-line react-hooks/exhaustive-deps
}

export const Who = ({ name, Name }) =>
  name === BOT ? (
    <b className="arc-bot">🤖 Trotbot</b>
  ) : (
    <span className="arc-who">
      <Avatar name={name} size={20} />
      <Name name={name} />
    </span>
  );

// ---------- challenges ----------

// The bet, for everyone to see (players and anyone watching): what each one
// put in, and what the winner takes. A game with no bet says so.
export function BetPill({ each, pot, people = 'each' }) {
  if (!(each > 0))
    return (
      <span className="cz-betpill arc-betpill none">
        <span className="cz-betpill-k">No bet</span>
      </span>
    );
  return (
    <span className="cz-betpill arc-betpill" title={`${exactCoins(each)} Jackson coins ${people}, ${exactCoins(pot)} in the pot`}>
      <span className="cz-betpill-k">Bet</span> <Amt n={each} /> {people} <span className="cz-betpill-k">· pot</span> <Amt n={pot} />
    </span>
  );
}

export function Versus({ g, Name, marks }) {
  return (
    <div className="arc-vs">
      <span className={g.turn === g.a && isLive(g.status) ? 'turn' : ''}>
        {marks?.[0]} <Who name={g.a} Name={Name} />
      </span>
      <span className="muted">vs</span>
      <span className={g.turn === g.b && isLive(g.status) ? 'turn' : ''}>
        {marks?.[1]} <Who name={g.b} Name={Name} />
      </span>
      <BetPill each={g.bet} pot={2 * g.bet} />
    </div>
  );
}

// Waiting for the other person: accept / decline / cancel.
export function Invite({ g, me, act, game, now, mv: given }) {
  const left = Math.min(TIMES.challenge, g.expiresAt - now);
  const mv = given || { pending: null, send: act };
  if (me === g.b && game !== 'rps')
    return (
      <div className="cz-actions">
        <ActBtn mv={mv} move="accept" primary>
          Accept
          {g.bet ? (
            <span className="cz-sub">
              <Amt n={g.bet} />
            </span>
          ) : null}
        </ActBtn>
        <ActBtn mv={mv} move="decline">
          Decline
        </ActBtn>
      </div>
    );
  return (
    <div className="arc-wait">
      <span className="muted small">
        {me === g.b ? 'Pick to accept' : `Waiting for ${g.b.split(' ')[0]} to accept`} · {clock(left)} left
      </span>
      {me === g.a && <LinkAct mv={mv} move="cancel" label="Cancel" busy="Canceling…" />}
      {me === g.b && <LinkAct mv={mv} move="decline" label="Decline" busy="Declining…" />}
    </div>
  );
}

// A small text button that shows its move is on the way.
function LinkAct({ mv, move, label, busy }) {
  const on = mv.pending === move;
  return (
    <button
      type="button"
      className={`link-btn small${on ? ' is-pending' : ''}`}
      aria-busy={on ? 'true' : undefined}
      disabled={mv.pending != null && !on}
      onClick={() => mv.send(move)}
    >
      {on ? busy : label}
    </button>
  );
}

export function Result({ g, Name }) {
  if (isLive(g.status)) return null;
  const pot = g.bet ? (
    <>
      {' '}
      · <Amt n={g.bet * 2} />
    </>
  ) : null;
  const text = {
    declined: `${g.b.split(' ')[0]} declined.`,
    cancelled: 'Canceled.',
    expired: 'Nobody accepted in time.',
    nobody: 'Nobody shot. Bets back.',
    nopick: 'Nobody picked in time. Bets back.',
  }[g.how];
  if (text) return <div className="muted small arc-result">{text}</div>;
  if (!g.winner) return <div className="arc-result push">🤝 Tie{g.bet ? ': bets back' : ''}</div>;
  return (
    <div className="arc-result win">
      🏆 <Who name={g.winner} Name={Name} /> wins{pot}
      {g.how === 'resigned' && <span className="muted small"> (the other player resigned)</span>}
      {g.how === 'timeout' && <span className="muted small"> (the other player ran out of time)</span>}
    </div>
  );
}

// /challenge: the same coin flip or dice roll for the same bet, head to head.
// The server rolls both when the other person accepts.
function Challenge({ g, me, act, Name, now, mv, m, c }) {
  const arcade = useArcade();
  const kind = KINDS[g.kind] || KINDS.coinflip;
  // The roll animates only if it happened while the card was on screen.
  const [wasLive] = useState(() => isLive(g.status));
  const total = (d) => (d || []).reduce((t, x) => t + x, 0);
  const rolled = g.status === 'done' && g.how === 'rolled';
  const clash = rolled && wasLive;
  // Who won waits for the coin or the dice to land (src/reveals.js).
  const held = useHeld(c === m.cmd ? m : { ...m, cmd: c }, me === g.a || me === g.b);
  const out = rolled && !held;
  const side = (n, k) => {
    const d = rolled && g.kind === 'dice' ? g.rolls[k ? 'b' : 'a'] : null;
    const calls = g.kind === 'coinflip' ? (k ? (g.call === 'heads' ? 'tails' : 'heads') : g.call) : null;
    return (
      <div key={n} className={`ch-side ${k ? 'b' : 'a'}${out && g.winner === n ? ' ch-won' : ''}${out && g.winner && g.winner !== n ? ' ch-lost' : ''}`}>
        <Avatar name={n} size={40} decoration="" />
        <span className="ch-name">{n === BOT ? 'Trotbot' : n.split(' ')[0]}</span>
        {calls && <span className="cz-label">{calls}</span>}
        {d && (
          <span className="dice-row">
            <Die n={d[0]} i={k * 2} roll={wasLive} held={held} />
            <Die n={d[1]} i={k * 2 + 1} roll={wasLive} held={held} />
            <b className={`cz-total mono${held ? ' cz-wait' : ''}`}>{total(d)}</b>
          </span>
        )}
      </div>
    );
  };
  return (
    <div className="arc-challenge">
      <div className={`cz-table ch-table${g.kind === 'dice' ? ' ch-dice' : ''}${g.bet >= 1000 ? ' ch-big' : ''}${clash ? ' clash' : ''}${arcade ? ' arcm-split' : ''}`}>
        {side(g.a, 0)}
        <span className="ch-vs">
          <span className="cz-vs-badge">vs</span>
          {g.bet > 0 && (
            <span className="cz-chip">
              <Amt n={g.bet} /> each · pot <Amt n={2 * g.bet} />
            </span>
          )}
          {rolled && g.kind === 'coinflip' && <FlipCoin side={g.flip} spin={wasLive} held={held} />}
        </span>
        {side(g.b, 1)}
      </div>
      <div className="muted small">
        {kind.label} ·{' '}
        {g.kind === 'coinflip'
          ? `${g.a.split(' ')[0]} calls ${g.call}, ${g.b.split(' ')[0]} gets ${g.call === 'heads' ? 'tails' : 'heads'}`
          : 'higher roll wins, ties roll again'}
        {rolled &&
          g.kind === 'coinflip' &&
          (held ? (
            <span className="cz-wait"> · It’s {g.flip}.</span>
          ) : (
            <>
              {' '}
              · It’s <b>{g.flip}</b>.
            </>
          ))}
      </div>
      {isLive(g.status) && <Invite g={g} me={me} act={act} game="challenge" now={now} mv={mv} />}
      {rolled && g.rerolls > 0 && <div className={`muted tiny${held ? ' cz-wait' : ''}`}>Tied {g.rerolls === 1 ? 'once' : `${g.rerolls} times`}, so they rolled again.</div>}
      {held ? (
        <div className="cz-wait">
          <Result g={g} Name={Name} />
        </div>
      ) : (
        <Result g={g} Name={Name} />
      )}
    </div>
  );
}

function Rps({ g, me, act, Name, now }) {
  const player = me === g.a || me === g.b;
  const picked = (g.picked || []).includes(me);
  const canPick = isLive(g.status) && player && !picked;
  // Picks close TIMES.turn after the last one (the server settles it then).
  const closesAt = g.status === 'playing' ? (g.lastAt || 0) + TIMES.turn : 0;
  const arcade = useArcade();
  return (
    <div className="arc-rps">
      <Versus g={g} Name={Name} />
      {g.status === 'done' && g.picks ? (
        <div className={`rps-reveal${arcade ? ' arcm-reveal' : ''}`}>
          <span className={g.winner === g.a ? 'won' : ''}>{RPS[g.picks[g.a]]}</span>
          <span className="muted">vs</span>
          <span className={g.winner === g.b ? 'won' : ''}>{RPS[g.picks[g.b]]}</span>
        </div>
      ) : (
        isLive(g.status) && (
          <div className="arc-status small">
            {[g.a, g.b].map((n) => (
              <span key={n}>
                {(g.picked || []).includes(n) ? '✅' : '🤔'} {n === me ? 'You' : n.split(' ')[0]}
              </span>
            ))}
          </div>
        )
      )}
      {canPick && (
        <div className={`casino-buttons rps-picks${arcade ? ' arcm-hands' : ''}`}>
          {Object.entries(RPS).map(([k, e]) => (
            <button key={k} className="btn" onClick={() => act(k)} aria-label={k}>
              <span className="rps-emoji">{e}</span> {k[0].toUpperCase() + k.slice(1)}
            </button>
          ))}
        </div>
      )}
      {picked && isLive(g.status) && <div className="muted small">You picked. Waiting… (picks close in {clock(Math.min(TIMES.turn, closesAt - now))})</div>}
      {g.status === 'open' && <Invite g={g} me={me} act={act} game="rps" now={now} />}
      <Result g={g} Name={Name} />
    </div>
  );
}

export function TurnBar({ g, me, act, now, onOpen }) {
  const arcade = useArcade();
  if (g.status !== 'playing') return null;
  const player = me === g.a || me === g.b;
  const late = now - g.lastAt > TIMES.turn;
  return (
    <div className={`arc-wait${arcade ? ` arcm-turn${g.turn === me ? ' mine' : ''}` : ''}`}>
      {onOpen && (
        <button type="button" className="btn small game-open" onClick={onOpen}>
          <Icon name={player ? 'expand' : 'eye'} size={16} /> {player ? 'Open' : 'Watch'}
        </button>
      )}
      <span className="small">
        {g.turn === me ? <b>Your turn</b> : `${g.turn === BOT ? 'Trotbot' : g.turn.split(' ')[0]}’s turn`}
        {!late && <span className="muted"> · {clock(turnLeft(g.lastAt, TIMES.turn, now))}</span>}
      </span>
      {player && g.turn !== me && late && (
        <button className="btn small" onClick={() => act('claim')}>
          Claim the win
        </button>
      )}
      {player && (
        <button className="link-btn small" onClick={() => askResign(g, me).then((ok) => ok && act('resign'))}>
          Resign
        </button>
      )}
    </div>
  );
}

// X and O: the emoji are the same red, so the Arcade draws its own (pink and
// aqua, play.css).
function TttMark({ c }) {
  const arcade = useArcade();
  if (!arcade) return c === 'X' ? '❌' : c === 'O' ? '⭕' : '';
  if (c === '.') return null;
  return (
    <svg className={`arcm-ttt ${c === 'X' ? 'x' : 'o'}`} viewBox="0 0 24 24" aria-hidden="true">
      {c === 'X' ? <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" /> : <circle cx="12" cy="12" r="7.5" />}
    </svg>
  );
}

function TicTacToe({ g, me, act, Name, now, view, onOpen }) {
  const myTurn = g.status === 'playing' && g.turn === me;
  return (
    <div className={`arc-ttt${view ? ' in-view' : ''}`}>
      <Versus g={g} Name={Name} marks={[<TttMark key="x" c="X" />, <TttMark key="o" c="O" />]} />
      <div className="ttt-grid">
        {[...g.board].map((c, i) => (
          <button
            key={i}
            className={`ttt-cell${g.line?.includes(i) ? ' line' : ''}${g.last === i ? ' last' : ''}`}
            disabled={!myTurn || c !== '.'}
            onClick={() => act(String(i))}
            aria-label={c === '.' ? `Square ${i + 1}` : c}
          >
            <TttMark c={c} />
          </button>
        ))}
      </div>
      {g.status === 'open' && <Invite g={g} me={me} act={act} game="tictactoe" now={now} />}
      <TurnBar g={g} me={me} act={act} now={now} onOpen={view ? null : onOpen} />
      <Result g={g} Name={Name} />
    </div>
  );
}

function ConnectFour({ g, me, act, Name, now, view, onOpen }) {
  const myTurn = g.status === 'playing' && g.turn === me;
  return (
    <div className={`arc-c4${view ? ' in-view' : ''}`}>
      <Versus g={g} Name={Name} marks={['🔴', '🟡']} />
      <div className="c4-grid" style={{ '--cols': C4_COLS }}>
        {Array.from({ length: C4_COLS }, (_, col) => (
          <button
            key={col}
            className="c4-col"
            disabled={!myTurn || g.board[col] !== '.'}
            onClick={() => act(String(col))}
            aria-label={`Column ${col + 1}`}
          >
            {Array.from({ length: C4_ROWS }, (_, row) => {
              const i = row * C4_COLS + col;
              const c = g.board[i];
              return (
                <span
                  key={row}
                  className={`c4-cell${c === 'R' ? ' red' : c === 'Y' ? ' yellow' : ''}${g.line?.includes(i) ? ' line' : ''}${g.last === i ? ' last' : ''}`}
                  style={{ '--row': row }}
                />
              );
            })}
          </button>
        ))}
      </div>
      {g.status === 'open' && <Invite g={g} me={me} act={act} game="connect4" now={now} />}
      <TurnBar g={g} me={me} act={act} now={now} onOpen={view ? null : onOpen} />
      <Result g={g} Name={Name} />
    </div>
  );
}

// How long DRAW! waits for your tap against Trotbot before the phone says you
// never shot (Trotbot always shoots within 750 ms).
const SLOW_AFTER = 800;

function Duel({ g, me, act, Name, now }) {
  const player = me === g.a || me === g.b;
  const arcade = useArcade();
  const on = g.status === 'playing';
  useCantWait(on && player, ONE_ROUND);
  // Against Trotbot the card says when DRAW is (g.timed): this phone shows it
  // on its own clock and times your tap from the moment it's on the screen,
  // so a slow connection can neither hide DRAW nor cost you the shot.
  const timed = !!g.timed && player;
  const shownAt = useRef(0);
  const [shot, setShot] = useState(''); // the move this phone sent
  // DRAW! shows the instant it happens (not on the card's next tick). With a
  // person its time is secret: from drawFrom the players' phones keep asking,
  // and the first ask after it puts drawAt on the card.
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!on || !g.drawAt || serverNow() >= g.drawAt) return;
    const t = setTimeout(() => redraw((n) => n + 1), g.drawAt - serverNow());
    return () => clearTimeout(t);
  }, [on, g.drawAt]);
  const drawn = on && !!g.drawAt && Math.max(now, serverNow()) >= g.drawAt;
  const send = (move) => {
    setShot(move);
    act(move);
  };
  const shoot = () => {
    if (!timed) return act('shoot');
    if (shot) return undefined;
    return send(drawn ? `shoot:${shownAt.current ? Math.round(performance.now() - shownAt.current) : 0}` : 'shoot:early');
  };
  // Timed from the frame that shows it (a phone in the background shows no
  // frames, so DRAW waits there for you).
  useEffect(() => {
    if (!timed || !drawn) return undefined;
    const f = requestAnimationFrame(() => {
      shownAt.current = performance.now();
    });
    return () => cancelAnimationFrame(f);
  }, [timed, drawn]);
  useEffect(() => {
    if (!timed || !drawn) return undefined;
    let t = 0;
    if (!shot) {
      const wait = () => {
        const left = shownAt.current ? shownAt.current + SLOW_AFTER - performance.now() : SLOW_AFTER;
        t = setTimeout(() => (shownAt.current && performance.now() - shownAt.current >= SLOW_AFTER ? send('slow') : wait()), Math.max(20, left));
      };
      wait();
    }
    return () => clearTimeout(t);
  }, [timed, drawn, shot]); // eslint-disable-line react-hooks/exhaustive-deps
  // The shot got lost on the way: it goes again by itself, with the same time.
  useEffect(() => {
    if (!timed || !on || !shot) return undefined;
    const t = setInterval(() => act(shot), 3000);
    return () => clearInterval(t);
  }, [timed, on, shot]); // eslint-disable-line react-hooks/exhaustive-deps
  // One ask at a time: on a slow connection they'd pile up, and DRAW would
  // come later and later.
  const asked = useRef(0);
  const ask = () => {
    if (asked.current && performance.now() - asked.current < 2500) return;
    const mine = (asked.current = performance.now());
    act('peek', true).then(() => {
      if (asked.current === mine) asked.current = 0;
    });
  };
  useEffect(() => {
    if (!on || g.drawAt || !g.drawFrom || !player) return;
    const t = setInterval(() => serverNow() >= g.drawFrom && ask(), 200);
    return () => clearInterval(t);
  }, [on, g.drawAt, g.drawFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  // A Trotbot game from before the phone timed it: keep asking once it's DRAW
  // (Trotbot shoots on the server's time).
  useEffect(() => {
    if (!on || g.b !== BOT || g.timed || !player || !g.drawAt) return;
    const t = setInterval(() => serverNow() >= g.drawAt && ask(), 400);
    return () => clearInterval(t);
  }, [on, g.drawAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const took = /^shoot:(\d+)$/.exec(shot)?.[1];
  return (
    <div className="arc-duel">
      <Versus g={g} Name={Name} />
      {g.status === 'playing' && (
        <div className={`duel-sky${drawn ? ' draw' : ''}${arcade ? ' arcm-duel' : ''}`}>
          <span aria-hidden="true">🤠</span>
          <b>{drawn ? 'DRAW!' : 'Steady…'}</b>
          <span aria-hidden="true" className="flip">
            🤠
          </span>
        </div>
      )}
      {g.status === 'playing' && player && (
        <button className={`btn big-btn duel-shoot${drawn && !shot ? ' primary' : ''}${arcade ? ' arcm-shoot' : ''}`} onClick={shoot} disabled={!!shot}>
          {took ? `You took ${took} ms…` : shot === 'slow' ? 'Too slow…' : shot ? 'Too early…' : drawn ? '🔫 SHOOT!' : 'Wait for it… (shooting early loses)'}
        </button>
      )}
      {/* In the Arcade, DRAW! takes the whole screen and a tap anywhere shoots. */}
      {arcade && drawn && player && !shot && (
        <button type="button" className="arcm-draw-screen" onClick={shoot} aria-label="Draw! Tap to shoot">
          <b>DRAW!</b>
          <span>Tap anywhere to shoot</span>
        </button>
      )}
      {g.status === 'open' && <Invite g={g} me={me} act={act} game="duel" now={now} />}
      {g.status === 'done' && g.how === 'early' && (
        <div className="small">💥 {(g.winner === g.a ? g.b : g.a).split(' ')[0]} shot too early!</div>
      )}
      {g.status === 'done' && g.how === 'shot' && (
        <div className="small">
          💨 {g.winner === me ? 'You' : g.winner === BOT ? 'Trotbot' : g.winner.split(' ')[0]} shot first, <b>{g.ms} ms</b> after DRAW!
        </div>
      )}
      <Result g={g} Name={Name} />
    </div>
  );
}

// ---------- games for everyone ----------

function Trivia({ g, me, act, Name, now }) {
  const live = g.status === 'playing';
  const arcade = useArcade();
  const mine = g.tried?.[me];
  const wrongBy = (i) =>
    Object.entries(g.tried || {})
      .filter(([n, k]) => k === i && n !== g.winner)
      .map(([n]) => n.split(' ')[0]);
  return (
    <div className={`arc-trivia${arcade ? ' arcm-quiz' : ''}`}>
      {arcade && (
        <div className="arcm-quiz-sign" aria-hidden="true">
          <span>Quiz time</span>
          <b>{coins(g.prize)}</b>
        </div>
      )}
      <div className="trivia-q">{g.q}</div>
      {/* Its space stays when time's up, so the answers don't move up under a finger. */}
      <div className={`arc-timer${live ? '' : ' over'}`}>
        <span style={{ width: live ? `${Math.min(100, ((g.endsAt - now) / TIMES.trivia) * 100)}%` : 0 }} />
      </div>
      <div className="trivia-choices">
        {g.choices.map((c, i) => {
          const right = !live && g.answer === i;
          return (
            <button
              key={i}
              className={`btn trivia-choice${right ? ' right' : ''}${mine === i && !right ? ' wrong' : ''}`}
              disabled={!live || mine != null}
              onClick={() => act(String(i))}
            >
              <b>{'ABCD'[i]}</b> {c}
              {wrongBy(i).length > 0 && <span className="muted tiny"> ❌ {wrongBy(i).join(', ')}</span>}
            </button>
          );
        })}
      </div>
      {live && (
        <div className="muted small">
          {arcade && mine != null ? `Not that one. The answer shows in ${secs(g.endsAt - now)}s, or when someone gets it.` : <>First right answer wins {coins(g.prize)} · one guess each · {secs(g.endsAt - now)}s</>}
        </div>
      )}
      {!live &&
        (g.winner ? (
          <div className="arc-result win">
            🧠 <Who name={g.winner} Name={Name} /> got it! +{coins(g.paid?.[g.winner] ?? g.prize)}
          </div>
        ) : (
          <div className="arc-result">⏰ Time’s up. It was {'ABCD'[g.answer]}.</div>
        ))}
      {!live && <LimitLine g={g} me={me} />}
    </div>
  );
}

function Gallows({ misses }) {
  const parts = [
    <circle key="h" cx="70" cy="34" r="9" />,
    <line key="b" x1="70" y1="43" x2="70" y2="70" />,
    <line key="la" x1="70" y1="50" x2="58" y2="62" />,
    <line key="ra" x1="70" y1="50" x2="82" y2="62" />,
    <line key="ll" x1="70" y1="70" x2="60" y2="86" />,
    <line key="rl" x1="70" y1="70" x2="80" y2="86" />,
  ];
  return (
    <svg className="hang-svg" viewBox="0 0 100 100" aria-label={`${misses} of 6 misses`}>
      <path d="M10 95 H60 M25 95 V8 H70 V25" />
      {parts.slice(0, misses)}
    </svg>
  );
}

const KEY_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

function Hangman({ g, me, act, Name }) {
  const live = g.status === 'playing';
  const arcade = useArcade();
  const [solve, setSolve] = useState('');
  const letters = g.mask.split('|');
  const word = g.word || '';
  const key = (L) => {
    const used = g.guessed.includes(L);
    const hit = used && letters.includes(L);
    return (
      <button key={L} className={`hang-key${used ? (hit ? ' hit' : ' miss') : ''}`} disabled={used} onClick={() => act(L)}>
        {L}
      </button>
    );
  };
  return (
    <div className="arc-hang">
      <div className="hang-top">
        <Gallows misses={g.misses} />
        <div className="grow">
          <div className="muted tiny">
            Hint: {g.hint} · {6 - g.misses} misses left
          </div>
          <div className="hang-word">
            {letters.map((ch, i) =>
              ch === ' ' ? (
                <span key={i} className="hang-gap" />
              ) : (
                <span key={i} className={`hang-letter${!ch && word ? ' missed' : ''}`}>
                  {ch || (word ? word[i] : '')}
                </span>
              ),
            )}
          </div>
          {/* Its line is there from the start, so the first guess doesn't push the keys down. */}
          {live && (
            <div className="muted tiny">
              {g.lastGuess ? (
                <>
                  {g.lastGuess.name.split(' ')[0]} guessed {g.lastGuess.letter} {g.lastGuess.hit ? '✅' : '❌'}
                </>
              ) : (
                '\u00a0'
              )}
            </div>
          )}
        </div>
      </div>
      {live && (
        <>
          {arcade ? (
            // In the Arcade the letters sit like a keyboard.
            <div className="hang-keys arcm-keys">
              {KEY_ROWS.map((row) => (
                <div key={row} className="arcm-keyrow">
                  {row.split('').map(key)}
                </div>
              ))}
            </div>
          ) : (
            <div className="hang-keys">{'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(key)}</div>
          )}
          <form
            className="hang-solve"
            onSubmit={(e) => {
              e.preventDefault();
              if (solve.trim()) act(`solve:${solve}`).then(() => setSolve(''));
            }}
          >
            <input className="input" value={solve} onChange={(e) => setSolve(e.target.value)} placeholder="Solve it (wrong = a miss)" />
            <button className="btn" disabled={!solve.trim()}>
              Solve
            </button>
          </form>
        </>
      )}
      {!live &&
        (g.won ? (
          <div className="arc-result win">
            🎉 Solved
            {g.solver ? (
              <>
                {' '}
                by <Who name={g.solver} Name={Name} />
              </>
            ) : null}
            ! 2 <Coin size={14} /> per letter found, +5 for the last one.
          </div>
        ) : (
          <div className="arc-result">💀 Out of guesses. It was {word}.</div>
        ))}
      {!live && <LimitLine g={g} me={me} />}
      {Object.keys(g.found || {}).length > 0 && (
        <div className="muted tiny">
          Found:{' '}
          {Object.entries(g.found)
            .map(([n, k]) => `${n === me ? 'you' : n.split(' ')[0]} ${k}`)
            .join(' · ')}
        </div>
      )}
    </div>
  );
}

// Type race in the Arcade: a lane per racer. Finished racers wait at the
// line (at the end, the faster ones further ahead); you move as you type.
const MEDALS = ['🥇', '🥈', '🥉'];
function RaceLanes({ g, me, Name, progress }) {
  const results = g.results || [];
  const done = g.status === 'done';
  const best = Math.max(1, ...results.map((r) => r.wpm));
  const rows = results.map((r, i) => ({ name: r.name, at: done ? r.wpm / best : 1, r, i }));
  if (!done && !results.some((r) => r.name === me)) rows.push({ name: me, at: progress, you: true });
  if (!rows.length) return null;
  return (
    <ol className="arcm-lanes" aria-label="Race lanes">
      {rows.map(({ name, at, r, i, you }) => (
        <li key={name} className={`arcm-lane${you ? ' you' : ''}${r && i === 0 ? ' first' : ''}`}>
          <span className="arcm-lane-who">{you ? 'You' : <Who name={name} Name={Name} />}</span>
          <span className="arcm-lane-track" aria-hidden="true">
            <span className="arcm-lane-car" style={{ '--at': Math.max(0, Math.min(1, at)) }}>
              <Avatar name={name} size={26} decoration="" />
            </span>
          </span>
          <span className="arcm-lane-end">
            {r ? (
              <>
                <span className="cmd-medal">{MEDALS[i] || `${i + 1}.`}</span> <b>{r.wpm} WPM</b> <span className="muted small">{(r.ms / 1000).toFixed(1)}s</span>
              </>
            ) : (
              <span className="muted small">{Math.round(at * 100)}%</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

function TypeRace({ g, me, act, Name, now }) {
  const arcade = useArcade();
  const [typed, setTyped] = useState('');
  const [sent, setSent] = useState(false);
  const input = useRef(null);
  const going = g.status === 'playing';
  const done = (g.results || []).some((r) => r.name === me);
  useCantWait(going && !done && typed !== '');
  const text = g.text || '';
  const norm = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  let good = 0;
  while (good < typed.length && norm(typed[good]) === norm(text[good] || '')) good++;
  const submit = async (value) => {
    if (sent) return;
    setSent(true);
    const r = await act(`type:${value}`);
    if (r?.note) setSent(false);
  };
  useEffect(() => {
    if (going && !done) input.current?.focus({ preventScroll: true });
  }, [going, done]);
  return (
    <div className="arc-race">
      {g.status === 'open' && <div className="race-count">Starting in {secs(g.startAt - now)}…</div>}
      {going && (
        <>
          <div className="race-text" aria-label={text}>
            <span className="ok">{text.slice(0, good)}</span>
            <span className={typed.length > good ? 'bad' : ''}>{text.slice(good, Math.max(good, typed.length))}</span>
            <span>{text.slice(Math.max(good, typed.length))}</span>
          </div>
          {!done ? (
            <textarea
              ref={input}
              className="input race-input"
              rows={arcade ? 3 : 2}
              value={typed}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Type it here. No pasting!"
              onPaste={(e) => e.preventDefault()}
              onDrop={(e) => e.preventDefault()}
              onChange={(e) => {
                const v = e.target.value.replace(/\n/g, '');
                setTyped(v);
                if (norm(v.trim()) === norm(text)) submit(v);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit(typed);
                }
              }}
            />
          ) : (
            <div className="small">{arcade ? `✅ Done! The race stays open for anyone still typing.` : '✅ Done! Waiting for the others…'}</div>
          )}
          <div className="muted small">Ends in {secs(g.endsAt - now)}s</div>
        </>
      )}
      {arcade && <RaceLanes g={g} me={me} Name={Name} progress={going && text ? good / text.length : 0} />}
      {!arcade && (g.results || []).length > 0 && (
        <ol className="cmd-leaders">
          {g.results.map((r, i) => (
            <li key={r.name}>
              <span className="cmd-medal">{['🥇', '🥈', '🥉'][i] || `${i + 1}.`}</span>
              <Who name={r.name} Name={Name} />
              <span className="grow" />
              <b>{r.wpm} WPM</b>
              <span className="muted small">{(r.ms / 1000).toFixed(1)}s</span>
            </li>
          ))}
        </ol>
      )}
      {g.status === 'done' &&
        (g.prize ? (
          <div className="arc-result win">
            🏁 <Who name={g.winner} Name={Name} /> wins {coins(g.paid?.[g.winner] ?? g.prize)}
          </div>
        ) : (
          <div className="muted small">
            {g.results.length ? 'Only one racer, so no prize. Race someone next time!' : 'Nobody finished.'}
          </div>
        ))}
      {g.status === 'done' && <LimitLine g={g} me={me} />}
    </div>
  );
}

// Heist in the Arcade: the vault (the odds, then how it went) and the crew's
// seats. Six seats, since the odds stop going up at six.
const HEIST_SEATS = 6;
function HeistRoom({ g, n, odds, live, Name }) {
  const seats = live ? Math.max(HEIST_SEATS, n) : n;
  const pct = Math.round(odds * 100);
  const state = live ? '' : g.ok ? ' open' : ' shut';
  return (
    <div className="arcm-heist">
      <div className={`arcm-vault${state}`} role="img" aria-label={live ? `The vault: ${pct}% chance` : g.ok ? 'The vault is open' : 'The vault stayed shut'}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <rect className="frame" x="4" y="4" width="112" height="112" rx="16" />
          <g className="door">
            <circle className="plate" cx="60" cy="60" r="44" />
            <circle className="ring" cx="60" cy="60" r="34" />
            {[0, 60, 120].map((a) => (
              <line key={a} className="spoke" x1="60" y1="36" x2="60" y2="84" transform={`rotate(${a} 60 60)`} />
            ))}
            <circle className="hub" cx="60" cy="60" r="9" />
            {[0, 90, 180, 270].map((a) => (
              <circle key={a} className="bolt" cx="60" cy="10" r="3.2" transform={`rotate(${a + 45} 60 60)`} />
            ))}
          </g>
        </svg>
        <b className="arcm-vault-k">{live ? `${pct}%` : g.ok ? <Amt n={g.vault ?? g.each * n} /> : 'Shut'}</b>
      </div>
      <ul className="arcm-seats" aria-label={live ? `Crew: ${n} of ${seats} seats` : `Crew of ${n}`}>
        {Array.from({ length: seats }, (_, i) =>
          g.crew[i] ? (
            <li key={g.crew[i]} className="taken">
              <Avatar name={g.crew[i]} size={40} />
              <Name name={g.crew[i]} />
            </li>
          ) : (
            <li key={`seat${i}`} className="empty">
              <span className="arcm-seat" aria-hidden="true" />
              <span className="muted small">Open seat</span>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

function Heist({ g, me, act, Name, now }) {
  const arcade = useArcade();
  const live = g.status === 'open';
  const n = g.crew.length;
  const odds = Math.min(0.85, 0.35 + 0.1 * (n - 1));
  const each = Math.floor((g.bet * 0.95) / odds);
  return (
    <div className="arc-heist">
      <div className="arc-betrow">
        <BetPill each={g.bet} pot={g.bet * n} people="each" />
      </div>
      {arcade ? (
        <HeistRoom g={g} n={n} odds={odds} live={live} Name={Name} />
      ) : (
        <div className="heist-crew">
          {g.crew.map((c) => (
            <span key={c} className="arc-who">
              <Avatar name={c} size={28} />
              <Name name={c} />
            </span>
          ))}
        </div>
      )}
      {live ? (
        <>
          <div className="small">
            Crew of <b>{n}</b> · <b>{Math.round(odds * 100)}%</b> chance · each gets <b>{coins(each)}</b> if it works
          </div>
          <div className="muted tiny">More crew = better odds (up to 85%). Everyone puts in {coins(g.bet)}.</div>
          <div className="casino-buttons">
            {!g.crew.includes(me) && (
              <button className="btn primary" onClick={() => act('join')}>
                Join the crew ({coins(g.bet)})
              </button>
            )}
            {g.crew[0] === me && n > 1 && (
              <button className="btn" onClick={() => act('go')}>
                Go now
              </button>
            )}
            <span className="muted small">Leaving in {secs(g.endsAt - now)}s</span>
          </div>
        </>
      ) : (
        <>
          <div className="small">{g.story}</div>
          <div className={`arc-result ${g.ok ? 'win' : 'lose'}`}>
            {g.ok ? <>💰 Got away! Everyone gets {coins(g.each)}</> : <>🚓 Caught. Everyone lost {coins(g.bet)}</>}
            <span className="muted small"> · {g.odds}% odds</span>
          </div>
        </>
      )}
    </div>
  );
}

// view: shown in the game view (GameView.jsx), big; otherwise it's the card in the chat.
export function ArcadeBody({ m, me, Name, onMove, conv, view: asked = false, onRun }) {
  // The newest copy of the game: the chat's, or a move's answer if that's ahead (liveGames.js).
  const c = useFreshCmd(m.id, m.cmd);
  // In the Arcade (4.0) the board games are played right on its game screen,
  // full size: the game view, not the chat's small card.
  const arcade = useArcade();
  const view = asked || (arcade && VIEW_GAMES.includes(c.name));
  const g = { ...c.game, status: c.status };
  const live = isLive(c.status);
  // Board games tick once a second (their clocks show seconds); the fast games need more.
  const now = useNow(live, VIEW_GAMES.includes(c.name) ? 1000 : 250);
  useEffect(ensureCasinoDefs, []);
  // Every answer that brings the card back keeps it (a stale chat still shows the move).
  const send = (move) =>
    Promise.resolve(onMove(move)).then((r) => {
      if (r?.card) noteCard(m.id, r.card);
      return r;
    });
  // One move at a time, shown at once; the card takes the next tap as soon as
  // its new state arrives (useMove). Timers' quiet asks never block a tap.
  const mv = useMove(send, `${c.status}|${JSON.stringify(c.game)}`);
  const act = (move, quiet) => (quiet ? mv.peek(move) : mv.send(move));
  // Back from the background (or the connection), the chat's copy of a live
  // board game can be behind: ask for the card as it is now.
  const board = VIEW_GAMES.includes(c.name) && live && (view || me === g.a || me === g.b);
  useEffect(() => {
    if (!board) return undefined;
    const sync = () => document.visibilityState === 'visible' && mv.peek('sync');
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('online', sync);
    if (view) sync();
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('online', sync);
    };
  }, [board, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const error = mv.error;
  // Timers that need the server to move things along.
  const at = {
    open: c.name === 'typerace' ? g.startAt : c.name === 'heist' ? g.endsAt : g.expiresAt,
    playing:
      // A pet battle's round: the server waits a moment past the time for a late pick.
      c.name === 'battle'
        ? (g.roundEnds || 0) + GRACE_MS + 150
        : c.name === 'typerace' || c.name === 'trivia' || RACES.includes(c.name)
        ? g.endsAt
        : c.name === 'duel' && g.b !== BOT
          ? (g.drawAt || g.drawBy || 0) + TIMES.duelIdle
          : c.name === 'rps'
            ? (g.lastAt || 0) + TIMES.turn
            : c.name === 'chess' || BOARD_GAMES.includes(c.name) || c.name === 'empire'
              ? (g.lastAt || 0) + TIMES.abandoned
              : 0,
    placing: g.placeBy,
  }[c.status];
  usePeekAt(at, live, act);
  const onOpen = () => openGameView({ conv, m });
  const props = { g, me, act, Name, now, mv, view, onOpen, msgId: m.id, conv, m, c };
  // A Tetris or Minesweeper result someone posted (not a race).
  if (c.share) return <FunShare c={c} by={m.by} Name={Name} />;
  const body = {
    rps: <Rps {...props} />,
    tictactoe: <TicTacToe {...props} />,
    connect4: <ConnectFour {...props} />,
    duel: <Duel {...props} />,
    trivia: <Trivia {...props} />,
    hangman: <Hangman {...props} />,
    typerace: <TypeRace {...props} />,
    heist: <Heist {...props} />,
    battleship: view ? (
      <BattleshipView {...props} />
    ) : (
      <BattleshipCard {...props} onRematch={onRun ? (args) => onRun('battleship', args) : null} />
    ),
    tetris: <RaceCard {...props} name="tetris" conv={conv} msgId={m.id} />,
    minesweep: <RaceCard {...props} name="minesweep" conv={conv} msgId={m.id} />,
    challenge: <Challenge {...props} />,
    battle: <PetBattleCard {...props} />,
    chess: view ? <ChessView {...props} /> : <ChessCard {...props} onRematch={onRun ? (args) => onRun('chess', args) : null} />,
    empire: view ? <EmpireView {...props} /> : <EmpireCard {...props} />,
  }[c.name] ||
    (BOARD_GAMES.includes(c.name) &&
      (view ? <BoardView {...props} game={c.name} /> : <BoardCard {...props} game={c.name} onRematch={onRun ? (args) => onRun(c.name, args) : null} />));
  return (
    <>
      {body}
      {!live && <CapLine g={g} me={me} />}
      {/* The Battleship game view says it in its status line (no line appearing under the board). */}
      {error && c.name !== 'empire' && !(view && (c.name === 'battleship' || c.name === 'chess' || BOARD_GAMES.includes(c.name))) && <div className="casino-error">{error}</div>}
    </>
  );
}
