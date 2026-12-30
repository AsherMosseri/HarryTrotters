import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, CloseIcon } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import CountUp from '../CountUp.jsx';
import { CoinNum, useCoinFormat } from '../CoinNum.jsx';
import { coinStyled } from '../../coinFormat.js';
import { celebrate } from '../../motion.js';
import { useCantWait } from '../../cover.js';
import { useEscape } from '../../util.js';
import { useV4 } from '../../controls.js';
import * as fun from '../../../functions/shared/funGames.js';
import * as M from '../../../functions/shared/minesweeper.js';
import TetrisPlay, { boardText } from './TetrisPlay.jsx';
import MinesPlay, { minesText } from './MinesPlay.jsx';

// The Tetris and Minesweeper screen (GameHost.jsx opens it). It starts each
// game on the server (funGame: the seed), plays it here, and sends the moves
// back; what it shows at the end is what the server checked, including any
// coins. A Minesweeper tournament is played on the server tap by tap
// (funGame 'sweep'), so its result is already in when the board ends.

const LEVEL_KEYS = Object.keys(M.LEVELS);
// The old speed closest to a level, for a server from before 3.1.1 (it
// reads only `speed`; a newer one plays and pays `botLevel`).
const OLD_SPEED = { beginner: 'easy', easy: 'easy', medium: 'medium', hard: 'hard', insane: 'hard' };
const coinText = (n) => (n > 0 ? `${coinStyled(n)} coin${n === 1 ? '' : 's'}` : 'No coins');

export default function FunGame({ start, api, actor, roster, isOn, onClose }) {
  const [game, setGame] = useState(start.game || 'tetris');
  // What's being played: { mode, level, botLevel, race, tournament } (null: the picker).
  const [pick, setPick] = useState(
    start.mode
      ? {
          mode: start.mode,
          level: start.level,
          botLevel: fun.BOT_LEVELS.includes(start.botLevel) ? start.botLevel : 'medium',
          race: start.race,
          tournament: start.tournament,
        }
      : null,
  );
  const [phase, setPhase] = useState(start.mode ? 'count' : 'pick');
  const [session, setSession] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  // 4.0: after a mine goes off the board stays, with every mine showing, until
  // you go on. The game is sent in right away all the same.
  const v4 = useV4();
  const [boom, setBoom] = useState(false);
  const playing = phase === 'play' || boom;
  useEscape(() => !playing && onClose());
  // Against someone, or for the board: from the countdown on, it goes on without you.
  useCantWait((phase === 'count' || phase === 'play') && fun.COMPETITIVE.includes(pick?.mode));

  const begin = (p) => {
    setPick(p);
    setError('');
    setResult(null);
    setSession(null);
    setBoom(false);
    setPhase('count');
    setRound((n) => n + 1);
  };
  const toPicker = () => {
    setPhase('pick');
    setPick(null);
    setSession(null);
    setResult(null);
  };

  // After the countdown: ask the server for the game (its seed).
  const launch = async () => {
    const r = await api.funGame({
      action: 'start',
      game,
      mode: pick.mode,
      level: pick.level,
      ...(pick.mode === 'bot' && { botLevel: pick.botLevel, speed: OLD_SPEED[pick.botLevel] }),
      race: pick.race,
      tournament: pick.tournament,
    });
    if (!r?.ok) {
      setError(r?.note ? `${r.note.title}${r.note.body ? ` ${r.note.body}` : ''}` : 'That didn’t start. Try again.');
      setPhase(start.mode && round <= 1 && !pick.tournament ? 'error' : 'pick');
      return;
    }
    setSession({ ...r, game, mode: pick.mode });
    setPhase('play');
  };

  const finish = async ({ moves, summary, server }) => {
    if (v4 && game === 'minesweep' && (server ? server.lost : summary.lost)) setBoom(true);
    if (server) {
      setResult({ ...server, local: summary });
      setPhase('done');
      if (server.won) celebrate();
      return;
    }
    setPhase('sending');
    const req = { id: session.id, moves };
    const r =
      session.mode === 'tournament'
        ? await api.submitTournamentScore({ id: pick.tournament, moves, session: session.id })
        : await api.funGame({ action: 'finish', ...req });
    setResult({ ...r, local: summary });
    setPhase('done');
    if (r?.won || (r?.ok && summary.won) || (r?.ok && summary.finished && session.mode === 'sprint')) celebrate();
  };

  const title = fun.GAME_LABEL[game];
  return (
    <div className={`panel-backdrop center fun-backdrop${start.look || ''}${playing ? ' playing' : ''}`}>
      <div className={`dialog fun-dialog fun-${game}${playing ? ' playing' : ''}`} role="dialog" aria-label={title}>
        <div className="panel-head fun-head">
          <span className="fun-title">
            <Icon name={game === 'tetris' ? 'blocks' : 'mine'} /> <b>{title}</b>
            {pick && <span className="muted small"> · {modeLabel(game, pick)}</span>}
          </span>
          <span className="spacer" />
          {!playing && (
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          )}
        </div>
        {phase === 'pick' && (
          <Picker
            game={game}
            setGame={setGame}
            api={api}
            actor={actor}
            roster={roster}
            isOn={isOn}
            onPlay={begin}
            error={error}
            onClose={onClose}
            conv={start.conv}
          />
        )}
        {phase === 'error' && (
          <div className="fun-msg">
            <b>{error}</b>
            <button className="btn" onClick={toPicker}>
              Back to games
            </button>
          </div>
        )}
        {phase === 'count' && <Countdown key={round} until={pick.race?.startAt} onDone={launch} />}
        {playing && session && <Play game={game} session={session} pick={pick} api={api} actor={actor} onEnd={finish} />}
        {boom && (
          <div className="fun-boom" role="status">
            <span>You hit a mine. Here’s where they all were; a crossed-out flag wasn’t one.</span>
            <button className="btn primary" onClick={() => setBoom(false)}>
              See how it went
            </button>
          </div>
        )}
        {phase === 'sending' && !boom && (
          <div className="fun-msg">
            <b>Checking your game…</b>
            <span className="muted small">The server replays every move.</span>
          </div>
        )}
        {phase === 'done' && !boom && (
          <Result
            game={game}
            session={session}
            pick={pick}
            result={result}
            conv={start.conv}
            api={api}
            onAgain={() => begin({ ...pick, race: null })}
            onPicker={toPicker}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}

const modeLabel = (game, p) =>
  [
    // "Race Insane Trotbot (40 lines)", "Race Beginner Trotbot · Expert"
    p.mode === 'bot' ? fun.MODES[game].bot.replace('Trotbot', `${fun.botLabel({ botLevel: p.botLevel })} Trotbot`) : fun.MODES[game][p.mode],
    game === 'minesweep' && p.level ? M.LEVELS[p.level]?.label : '',
  ]
    .filter(Boolean)
    .join(' · ');

function Countdown({ until, onDone }) {
  const end = useRef(Math.max(Date.now() + 2400, until || 0));
  const [left, setLeft] = useState(3);
  const fired = useRef(false);
  useEffect(() => {
    const t = setInterval(() => {
      const ms = end.current - Date.now();
      setLeft(Math.max(0, Math.ceil(ms / 800)));
      if (ms <= 0 && !fired.current) {
        fired.current = true;
        clearInterval(t);
        onDone();
      }
    }, 100);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fun-count" aria-live="polite">
      <span key={left} className="fun-count-n mono">
        {left || 'Go'}
      </span>
    </div>
  );
}

function Picker({ game, setGame, api, actor, roster, isOn, onPlay, error, onClose, conv }) {
  const [level, setLevel] = useState('beginner');
  const [botLevel, setBotLevel] = useState('medium');
  const [startLevel, setStartLevel] = useState(1);
  const [rival, setRival] = useState('');
  const [sent, setSent] = useState('');
  const [tournaments, setTournaments] = useState([]);
  useEffect(() => api.subscribeTournaments?.(setTournaments), [api]);
  const mine = tournaments.filter((t) => t.game === fun.tourGame(game) && t.status === 'open' && t.endsAt > Date.now());
  const others = roster.filter((n) => n !== actor.name);
  const challenge = async () => {
    const args = [`@${rival}`, ...(game === 'minesweep' ? [level] : [])];
    const r = await api.play({ action: 'run', game, args, conv: 'arcade' });
    setSent(r?.note ? r.note.title : `Challenge sent to ${rival.split(' ')[0]} in #arcade.`);
  };
  const coinsOn = isOn('coins');
  const modes =
    game === 'tetris'
      ? [
          ['marathon', 'Marathon', 'Play until you top out. Faster every 10 lines.', coinsOn && 'Up to 4 coins'],
          ['sprint', 'Sprint', 'Clear 40 lines as fast as you can.', coinsOn && '2 coins'],
          ['ultra', 'Ultra', 'Most points in 2 minutes.', coinsOn && 'Up to 3 coins'],
        ]
      : [
          [
            'solo',
            'Solo',
            'Your first tap is always safe.',
            coinsOn && (level === 'beginner' ? 'Practice' : `${level === 'expert' ? 5 : 2} coins for a win`),
          ],
        ];
  return (
    <div className="fun-pick">
      <div className="segmented fun-games" role="tablist">
        {fun.GAMES.map((g) => (
          <button
            key={g}
            role="tab"
            aria-selected={game === g}
            className={`plain-seg${game === g ? ' on' : ''}`}
            onClick={() => setGame(g)}
          >
            <Icon name={g === 'tetris' ? 'blocks' : 'mine'} /> {fun.GAME_LABEL[g]}
          </button>
        ))}
      </div>
      {error && <div className="casino-error">{error}</div>}
      {game === 'minesweep' && (
        <div className="fun-row">
          <span className="fun-cap">Board</span>
          <div className="chips">
            {LEVEL_KEYS.map((k) => (
              <button key={k} className={`chip${level === k ? ' on' : ''}`} onClick={() => setLevel(k)}>
                {M.LEVELS[k].label}{' '}
                <span className="muted mono">
                  {M.LEVELS[k].w}×{M.LEVELS[k].h}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <section className="fun-sec">
        <h3 className="fun-cap">Play alone</h3>
        <div className="fun-modes">
          {modes.map(([mode, label, desc, pay]) => (
            <button key={mode} className="fun-mode" onClick={() => onPlay({ mode, level: game === 'tetris' ? startLevel : level })}>
              <b>{label}</b>
              <span className="muted small">{desc}</span>
              {pay && <span className="fun-pay small">{pay}</span>}
            </button>
          ))}
        </div>
        {game === 'tetris' && (
          <div className="fun-row">
            <span className="fun-cap">Marathon starts at level</span>
            <div className="chips">
              {[1, 5, 10].map((n) => (
                <button key={n} className={`chip mono${startLevel === n ? ' on' : ''}`} onClick={() => setStartLevel(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      <section className="fun-sec">
        <h3 className="fun-cap">Race Trotbot</h3>
        <p className="muted small">
          {game === 'tetris' ? 'Same pieces, first to 40 lines.' : 'Same board, first to clear it.'} Trotbot’s board shows next to yours.
        </p>
        <div className="fun-bot-levels" role="radiogroup" aria-label="Trotbot’s level">
          {fun.BOT_LEVELS.map((k, i) => {
            const L = fun.BOT_LEVEL[k];
            const coins = game === 'tetris' ? L.coins : fun.msBotCoins(level, L.coins);
            return (
              <button
                key={k}
                role="radio"
                aria-checked={botLevel === k}
                className={`chip fun-bot-level${botLevel === k ? ' on' : ''}`}
                onClick={() => setBotLevel(k)}
              >
                <span className="fun-bot-pips" aria-hidden="true">
                  {fun.BOT_LEVELS.map((x, j) => (
                    <i key={x} className={j <= i ? 'lit' : ''} />
                  ))}
                </span>
                <b>{L.label}</b>
                <span className="fun-bot-desc">{L.desc}</span>
                {coinsOn && <span className="fun-pay small">{coinText(coins)}</span>}
              </button>
            );
          })}
        </div>
        <div className="fun-row">
          <button className="btn primary" onClick={() => onPlay({ mode: 'bot', botLevel, level })}>
            <Icon name="play" /> Race {fun.BOT_LEVEL[botLevel].label} Trotbot
          </button>
        </div>
      </section>
      <section className="fun-sec">
        <h3 className="fun-cap">Race a teammate</h3>
        <p className="muted small">
          You both get the same {game === 'tetris' ? 'pieces' : 'board'} and see each other’s progress live. The winner gets 3 coins.
        </p>
        <div className="fun-people">
          {others.map((n) => (
            <button key={n} className={`fun-person${rival === n ? ' on' : ''}`} onClick={() => setRival(n)} aria-pressed={rival === n}>
              <Avatar name={n} size={28} />
              <span className="small">{n.split(' ')[0]}</span>
            </button>
          ))}
        </div>
        <div className="fun-row">
          <button className="btn" disabled={!rival} onClick={challenge}>
            Challenge {rival ? rival.split(' ')[0] : ''}
          </button>
          {sent && <span className="small muted">{sent}</span>}
        </div>
      </section>
      <section className="fun-sec">
        <h3 className="fun-cap">Tournaments</h3>
        {mine.length ? (
          mine.map((t) => (
            <TournamentRow
              key={t.id}
              t={t}
              me={actor.name}
              onPlay={() => onPlay({ mode: 'tournament', tournament: t.id, level: t.level })}
            />
          ))
        ) : (
          <p className="muted small">No {fun.GAME_LABEL[game]} tournament right now. Team management starts them in the market.</p>
        )}
      </section>
      {conv && conv !== 'arcade' && <p className="muted tiny">Results you post go to #{conv}.</p>}
      <div className="fun-row end">
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function TournamentRow({ t, me, onPlay }) {
  const game = fun.gameOfTour(t);
  const low = fun.betterOf(t) === 'low';
  const ranked = Object.entries(t.players || {})
    .filter(([, p]) => p.best != null && !p.voided)
    .sort((a, b) => (low ? a[1].best - b[1].best : b[1].best - a[1].best) || (a[1].at || 0) - (b[1].at || 0));
  const joined = !!t.players?.[me];
  const myBest = t.players?.[me]?.best;
  const hours = Math.max(0, Math.round((t.endsAt - Date.now()) / 3600000));
  return (
    <div className="fun-tourney">
      <div className="grow">
        <b>{t.title}</b>
        <div className="muted small">
          Pot <CoinNum n={t.pot || 0} className="mono" /> coins · ends in{' '}
          <span className="mono">{hours >= 48 ? `${Math.round(hours / 24)} days` : `${hours} h`}</span>
          {joined && !t.players[me].voided && (
            <>
              {' '}
              · your best <span className="mono">{fun.tournamentText(game, myBest)}</span>
            </>
          )}
          {joined && t.players[me].voided && ' · your result was voided'}
        </div>
        {ranked.length > 0 && (
          <ol className="fun-ranks small">
            {ranked.slice(0, 3).map(([name, p]) => (
              <li key={name}>
                <Avatar name={name} size={18} /> {name.split(' ')[0]} <span className="mono muted">{fun.tournamentText(game, p.best)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {joined && t.players[me].voided ? null : joined ? (
        <button className="btn primary" onClick={onPlay}>
          <Icon name="play" /> Play
        </button>
      ) : (
        <span className="muted small">Join in the market</span>
      )}
    </div>
  );
}

// One game on the board, with the other player's (or Trotbot's) picture.
function Play({ game, session, pick, api, actor, onEnd }) {
  const opts = useMemo(() => fun.gameOpts({ ...session, game }), [session, game]);
  // Trotbot's live picture: the same game the server replays at the end
  // (fun.botFor, from the session the server started).
  const bot = useMemo(() => (session.mode === 'bot' ? fun.botFor({ ...session, game }) : null), [session, game]);
  const race = pick.race?.msgId;
  const [other, setOther] = useState(null);
  useEffect(() => {
    if (!race) return;
    return api.subscribeRaceLive(race, (list) => setOther(list.find((x) => x.name !== actor.name) || null));
  }, [race, api, actor.name]);
  // Your picture for the other player: at most twice a second.
  const sentAt = useRef(0);
  const pending = useRef(null);
  const send = (data, force) => {
    if (!race) return;
    pending.current = data;
    const go = () => {
      sentAt.current = Date.now();
      api.setRaceLive(race, pending.current);
      pending.current = null;
    };
    if (force || Date.now() - sentAt.current > 500) go();
    else setTimeout(() => pending.current && go(), 520);
  };
  const end = (r) => {
    if (race) {
      const s = r.summary;
      send(
        game === 'tetris'
          ? { game, board: '', score: s.score, lines: s.lines, cells: 0, over: s.over, done: true }
          : { game, board: '', score: 0, lines: 0, cells: s.cells, over: s.lost, done: true },
        true,
      );
    }
    onEnd(r);
  };
  const competitive = fun.COMPETITIVE.includes(session.mode);
  if (game === 'tetris')
    return (
      <TetrisPlay
        opts={opts}
        bot={bot}
        other={other}
        canPause={!competitive}
        race={pick.race}
        onLock={(g) => send({ game, board: boardText(g.board), score: g.score, lines: g.lines, cells: 0, over: g.over, done: false })}
        onEnd={end}
      />
    );
  const server = useMemo(
    () => (session.server ? { send: (from, acts) => api.funGame({ action: 'sweep', id: session.id, from, acts }) } : null),
    [session, api],
  );
  return (
    <MinesPlay
      opts={opts}
      server={server}
      canPause={!competitive}
      bot={bot}
      other={other}
      onChange={(g) => send({ game, board: minesText(g), score: 0, lines: 0, cells: g.opened, over: g.lost, done: false })}
      onEnd={end}
    />
  );
}

function Result({ game, session, pick, result, conv, api, onAgain, onPicker, onClose }) {
  const coins = useCoinFormat();
  const [posted, setPosted] = useState('');
  const r = result || {};
  const s = r.result || r.local || {};
  const mode = session?.mode;
  if (r.note && !r.done)
    return (
      <div className="fun-msg">
        <b>{r.note.title}</b>
        {r.note.body && <span className="muted small">{r.note.body}</span>}
        <div className="fun-row">
          <button className="btn primary" onClick={onAgain}>
            Play again
          </button>
          <button className="btn" onClick={onPicker}>
            All games
          </button>
        </div>
      </div>
    );
  const won = mode === 'bot' ? r.won : game === 'minesweep' ? s.won : mode === 'sprint' || mode === 'race' ? s.finished : null;
  // Which Trotbot it was: the level the server started this game at.
  const botName = mode === 'bot' ? `${fun.botLabel(session)} Trotbot` : '';
  const headline =
    mode === 'bot'
      ? r.won
        ? `You beat ${botName}!`
        : `${botName} wins this one`
      : mode === 'race'
        ? 'Sent in'
        : mode === 'tournament'
          ? r.held
            ? 'Waiting for a check'
            : r.improved
              ? 'New best!'
              : r.score == null
                ? 'No time this round'
                : 'Not your best'
          : game === 'minesweep'
            ? s.won
              ? 'Cleared!'
              : 'Boom.'
            : s.reason === 'topout'
              ? 'Topped out'
              : 'Game over';
  const share = conv && (mode === 'solo' || mode === 'marathon' || mode === 'sprint' || mode === 'ultra' || mode === 'bot');
  const post = async () => {
    // Game cards go in #arcade (3.2), wherever the game was opened.
    const out = await api.funGame({ action: 'share', id: session.id, conv: 'arcade' });
    setPosted(out?.note ? out.note.title : 'Posted to #arcade');
  };
  return (
    <div className="fun-result">
      <div className={`fun-headline${won ? ' won' : ''}`}>{r.note ? r.note.title : headline}</div>
      {r.note?.body && <div className="muted small">{r.note.body}</div>}
      <div className="fun-line">{fun.resultLine(game, mode === 'tournament' ? (game === 'tetris' ? 'ultra' : 'solo') : mode, s)}</div>
      {game === 'tetris' && (mode === 'marathon' || mode === 'ultra' || mode === 'tournament') && (
        <div className="fun-big mono">
          <CountUp value={s.score || 0} format={(n) => Math.round(n).toLocaleString('en-US')} />
        </div>
      )}
      {r.bot && (
        <div className="fun-vs small">
          <span>
            You: <b className="mono">{fun.resultLine(game, 'bot', s)}</b>
          </span>
          <span>
            {botName}: <b className="mono">{fun.resultLine(game, 'bot', r.bot)}</b>
          </span>
        </div>
      )}
      {mode === 'tournament' && r.ok && r.held && (
        <div className="small muted fun-held">
          This run was faster than a person can play, so team management checks it before it counts.
        </div>
      )}
      {mode === 'tournament' && r.ok && (
        <div className="small">
          {r.score == null && 'Only a cleared board gets a time. '}
          Your best: <b className="mono">{r.bestText}</b>
        </div>
      )}
      {mode === 'race' && <div className="small muted">The race card in #arcade shows who won once you’re both done.</div>}
      {r.paid > 0 && (
        <div className="fun-coins">
          +<CountUp value={r.paid} format={coins.n} /> coins
        </div>
      )}
      {r.coins > 0 && !r.paid && <div className="muted small">That’s all the game coins for today.</div>}
      <div className="fun-row">
        {mode !== 'race' && (
          <button className="btn primary" onClick={onAgain}>
            <Icon name="repeat" /> Play again
          </button>
        )}
        {share && !posted && (
          <button className="btn" onClick={post}>
            Post to #arcade
          </button>
        )}
        {posted && <span className="small muted">{posted}</span>}
        <button className="btn" onClick={onPicker}>
          All games
        </button>
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
