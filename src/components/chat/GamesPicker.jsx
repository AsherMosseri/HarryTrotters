import { useEffect, useState } from 'react';
import { CloseIcon, Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { BOT } from '../../../functions/shared/arcade.js';

// The board games picker (3.15): /games, the Board games button at the top
// of #arcade, and Pet City's Arcade chat door. Every board game in one list; pick one
// to play Trotbot (easy, medium or hard: just for fun, no bet) or to
// challenge a teammate (a bet is optional). The game starts on the server,
// like typing the command.

// [command, icon, name, one line, Trotbot levels?, players]
export const BOARD_LIST = [
  ['chess', '♟️', 'Chess', 'The classic. Checkmate the king.', true],
  ['checkers', '⚫', 'Checkers', 'Jump their pieces. Jumps are a must; reach the far row for a king.', true],
  ['reversi', '⚪', 'Reversi', 'Trap their discs between yours to turn them over. Most discs wins.', true],
  ['dots', '🔲', 'Dots and boxes', 'Draw lines; close a box to keep it and go again.', true],
  ['mancala', '🫘', 'Mancala', 'Sow seeds around the board and fill your store.', true],
  ['fiveinrow', '✋', 'Five in a row', 'Get five in a line on a big 15×15 board.', true],
  ['backgammon', '🎲', 'Backgammon', 'Race your checkers home with the dice. Hit their lone ones.', true],
  ['morris', '🔵', 'Nine Men’s Morris', 'Make three in a line to take a piece.', true],
  ['connect4', '🔴', 'Connect four', 'Drop discs; four in a row wins.', false],
  ['tictactoe', '⭕', 'Tic-tac-toe', 'Three in a row on a 3×3 grid.', false],
  ['empire', '🏭', 'Parts Empire', 'Buy lab spaces, collect rent, trade. 2–4 players, about 15–20 minutes.', true, '2–4'],
];
const LEVELS = [
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
];

// openGames({ game, tab }): game opens that game's row. Asked for before
// the chat is there (Pet City's Arcade chat door goes to #arcade first), it waits for it.
const listeners = new Set();
let waiting = null;
export const openGames = (o = {}) => {
  if (!listeners.size) waiting = o;
  listeners.forEach((fn) => fn(o));
};
// Closes the picker (the What's new tour, moving on from it).
export const closeGames = () => {
  waiting = null;
  listeners.forEach((fn) => fn({ close: true }));
};
export function onOpenGames(fn) {
  listeners.add(fn);
  if (waiting) {
    const o = waiting;
    waiting = null;
    setTimeout(() => fn(o), 0);
  }
  return () => listeners.delete(fn);
}

// The picker over the chat. run(game, args) starts a game (api.play 'run').
export function GamesPicker({ me, roster = [], run, onClose, coinsOn = true, extra = null, extraGames = [], start = null }) {
  const [open, setOpen] = useState(start);
  const [who, setWho] = useState('');
  const [bet, setBet] = useState('');
  const [crew, setCrew] = useState([]);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('.ask-backdrop') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Opened on one game (the Pet City door, /games checkers): bring it into view.
  useEffect(() => {
    if (start) document.querySelector('.gp-row.open')?.scrollIntoView?.({ block: 'nearest' });
  }, [start]);
  const people =roster.filter((n) => n && n !== me && n !== BOT).sort();
  const go = async (game, args, key) => {
    setBusy(key);
    setNote('');
    const r = await run(game, args);
    setBusy('');
    if (r?.note && !r.ok) return setNote(r.note.title || 'That didn’t go through.');
    onClose();
  };
  const list = [...BOARD_LIST, ...extraGames];
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog games-picker" role="dialog" aria-label="Board games" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Board games</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">Play Trotbot just for fun, or challenge a teammate (a bet is optional). Games are played in #arcade.</p>
          {extra}
          <ul className="gp-list">
            {list.map(([game, icon, name, line, levels, players]) => {
              const on = open === game;
              return (
                <li key={game} className={`gp-row${on ? ' open' : ''}`} data-tour={`game-${game}`}>
                  <button
                    type="button"
                    className="gp-head"
                    aria-expanded={on}
                    onClick={() => {
                      setOpen(on ? null : game);
                      setNote('');
                    }}
                  >
                    <span className="gp-icon" aria-hidden="true">
                      {icon}
                    </span>
                    <span className="gp-text">
                      <b>{name}</b>
                      <span className="muted small">{line}</span>
                    </span>
                    {players && <span className="muted tiny nowrap" aria-label={`${players} players`}>{players}</span>}
                    <span className="gp-chev">
                      <Icon name="down" size={16} />
                    </span>
                  </button>
                  {on && (
                    <div className="gp-body">
                      <div className="gp-line">
                        <span className="fun-cap">Trotbot</span>
                        <div className="gp-bots" role="group" aria-label={`${name} with Trotbot`}>
                          {(levels ? LEVELS : [['', 'Play']]).map(([lv, label]) => (
                            <button key={lv || 'play'} type="button" className="btn small" disabled={!!busy} onClick={() => go(game, [game === 'empire' ? 'bot' : '@Trotbot', ...(lv ? [lv] : [])], `bot${lv}`)}>
                              {busy === `bot${lv}` ? 'Starting…' : label}
                            </button>
                          ))}
                        </div>
                      </div>
                      {game === 'empire' && (
                        <div className="gp-line">
                          <span className="fun-cap">Teammates (up to 3)</span>
                          <div className="gp-crew">
                            {people.map((n) => (
                              <label key={n} className={`gp-crew-name${crew.includes(n) ? ' on' : ''}`}>
                                <input
                                  type="checkbox"
                                  checked={crew.includes(n)}
                                  disabled={!crew.includes(n) && crew.length >= 3}
                                  onChange={() => setCrew(crew.includes(n) ? crew.filter((x) => x !== n) : [...crew, n])}
                                />{' '}
                                {n}
                              </label>
                            ))}
                          </div>
                          <div className="gp-person">
                            {coinsOn && (
                              <input className="input gp-bet" inputMode="numeric" placeholder="Bet (optional)" value={bet} onChange={(e) => setBet(e.target.value.replace(/[^\d,kK.]/g, '').slice(0, 9))} aria-label="Bet" />
                            )}
                            <button type="button" className="btn small primary" disabled={!crew.length || !!busy} onClick={() => go(game, [...crew.map((n) => `@${n}`), ...(bet.trim() && coinsOn ? [bet.trim()] : [])], 'person')}>
                              {busy === 'person' ? 'Sending…' : 'Invite'}
                            </button>
                          </div>
                          <span className="muted tiny">Anyone can join until it starts. You start it when everyone’s in; you can add Trotbot seats from the card (no bet with Trotbot).</span>
                        </div>
                      )}
                      {game !== 'empire' && (
                      <div className="gp-line">
                        <span className="fun-cap">A teammate</span>
                        <div className="gp-person">
                          <select className="input" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who to challenge">
                            <option value="">Pick someone…</option>
                            {people.map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                          {coinsOn && (
                            <input className="input gp-bet" inputMode="numeric" placeholder="Bet (optional)" value={bet} onChange={(e) => setBet(e.target.value.replace(/[^\d,kK.]/g, '').slice(0, 9))} aria-label="Bet" />
                          )}
                          <button type="button" className="btn small primary" disabled={!who || !!busy} onClick={() => go(game, [`@${who}`, ...(bet.trim() && coinsOn ? [bet.trim()] : [])], 'person')}>
                            {busy === 'person' ? 'Sending…' : 'Challenge'}
                          </button>
                        </div>
                      </div>
                      )}
                      {note && <div className="casino-error small">{note}</div>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Overlay>
  );
}
