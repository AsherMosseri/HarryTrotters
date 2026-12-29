import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, CloseIcon, Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useEscape } from '../../util.js';
import { GAME_BY_ID, argsFor, betKeys, botPayLine, funLaunch, needsPick, playWith, playWithWho, sheetRuns } from '../../../functions/shared/arcadeHome.js';
import { parseBet, ticketLines } from '../../../functions/shared/casino.js';
import { coinsText } from '../../../functions/shared/coinText.js';
import { GameArt } from './art.jsx';

const WHO_LABEL = { person: 'A teammate', people: 'Teammates', bot: 'Trotbot', anyone: 'Anyone', solo: 'Just me' };
const first = (n) => String(n || '').split(' ')[0];

// Pick a teammate (or up to `max`): a search box, then the list. The list is
// part of the sheet, not a box that scrolls inside it (a swipe moved the wrong
// one), and it folds to the pick once there is one, so the bet is right there.
function Teammates({ names, value, onChange, max = 1 }) {
  const [q, setQ] = useState('');
  const full = value.length >= max;
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return names.filter((n) => !k || n.toLowerCase().includes(k)).slice(0, 40);
  }, [names, q]);
  const pick = (n) => {
    setQ('');
    if (max === 1) return onChange(value[0] === n ? [] : [n]);
    onChange(value.includes(n) ? value.filter((x) => x !== n) : value.length >= max ? value : [...value, n]);
  };
  return (
    <div className="arc-people">
      {value.length > 0 && (
        <div className="arc-picked chip-scroll" aria-label="Picked">
          {value.map((n) => (
            <span key={n} className="arc-picked-chip">
              <Avatar name={n} size={20} />
              {first(n)}
              <button type="button" className="hit44" onClick={() => pick(n)} aria-label={`Remove ${n}`}>
                <CloseIcon />
              </button>
            </span>
          ))}
        </div>
      )}
      {!full && (
        <>
          <input
            className="input arc-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'start' })}
            placeholder="Search the team"
            aria-label="Search the team"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck="false"
          />
          <div className="arc-people-list" role="group" aria-label="Teammates">
            {shown.map((n) => {
              const on = value.includes(n);
              return (
                <button type="button" key={n} className={`arc-person${on ? ' on' : ''}`} role={max === 1 ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => pick(n)}>
                  <Avatar name={n} size={28} />
                  <span className="grow">{n}</span>
                  {on && <Icon name="check" size={18} />}
                </button>
              );
            })}
            {!shown.length && <p className="arc-quiet">Nobody matches “{q}”.</p>}
          </div>
        </>
      )}
      {max > 1 && (
        <p className="arc-quiet">
          {value.length} of {max} picked
        </p>
      )}
    </div>
  );
}

function Chips({ label, value, choices, onChange }) {
  return (
    <div className="arc-field" role="radiogroup" aria-label={label}>
      <span className="arc-label">{label}</span>
      <div className="arc-chips">
        {choices.map(([v, text]) => (
          <button type="button" key={v || 'none'} role="radio" aria-checked={value === v} className={`arc-chip${value === v ? ' on' : ''}`} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

// A game's start sheet (4.0 Arcade): who, the bet (with your limit and
// coins), and the game's own options, every one the command takes. Start
// runs the same play call as typing the command; nothing here decides a
// payout or a limit (the server does, as before).
//   init: shared/arcadeHome.js sheetFor() (from a tile, a typed command, a rematch)
//   onStart(sheet, args) → { id } | { note } | { opened } | { bought } (tickets: the server's { n, mine, drawAt, left })
export default function StartSheet({ init, me, roster, balance, limit, coinsOn = true, pets = [], onStart, onClose }) {
  const [s, setS] = useState(init);
  // Dice and Coin flip with a teammate are the challenge: the sheet follows.
  const game = GAME_BY_ID[s.game];
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null); // { title, body }
  const [betTyped, setBetTyped] = useState(false);
  const [bought, setBought] = useState(null); // tickets just bought: the sheet says so, with Done
  const ref = useRef(null);
  useEscape(onClose);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  if (!game) return null;
  const set = (patch) => {
    setProblem(null);
    setS((x) => ({ ...x, ...patch }));
  };
  const playAs = (who) => {
    setProblem(null);
    setS((x) => playWith(x, who));
  };
  const others = roster.filter((n) => n !== me);
  const alone = playWithWho(s);
  const unpicked = needsPick(s);
  const vsBot = s.who === 'bot';
  // The bet: casino games always; two-player games with a person (Trotbot is
  // just for fun, except rock-paper-scissors); tickets for the lottery and jackpot.
  const betShown = coinsOn && game.bet !== 'none' && !(vsBot && game.id !== 'rps') && !(game.shelf === 'solo' && s.who !== 'person') && !(game.id === 'empire' && vsBot);
  const tickets = game.bet === 'tickets';
  // A bet the game needs starts filled in (1 ticket, 10 coins), so Start works
  // as it is; a typed one (a command, a rematch) or anything you type wins.
  // The server still checks every bet, as before.
  const betDefault = tickets ? '1' : game.bet === 'required' ? '10' : '';
  const bet = betShown && !betTyped && !String(s.bet || '').trim() ? betDefault : s.bet;
  const stake = tickets ? null : parseBet(String(bet || '').trim(), balance);
  const over = !tickets && stake != null && Number.isFinite(limit) && stake > limit;
  const shownOpts = game.opts.filter((o) => !(o.key === 'kind' && s.from) && (!o.when || Object.entries(o.when).every(([k, v]) => s[k] === v)) && (!o.whoIs || o.whoIs === s.who));
  const start = async () => {
    const a = argsFor({ ...s, bet });
    if (a.error) return setProblem({ title: a.error });
    if (over) return setProblem({ title: `The most you can bet is ${coinsText(limit)}.` });
    setBusy(true);
    try {
      const r = await onStart({ ...s, bet }, a.args, sheetRuns(s) ? null : funLaunch(s));
      if (r?.bought) setBought(r.bought);
      else if (r?.note) setProblem(r.note);
    } finally {
      setBusy(false);
    }
  };
  // One more: back to the sheet, set to 1 ticket (nothing is bought by this tap).
  const another = () => {
    setBought(null);
    setBetTyped(false);
    set({ bet: '' });
  };
  const got = bought && ticketLines(bought);
  return (
    <Overlay>
      <div className="panel-backdrop center arc-backdrop" onClick={onClose}>
        <div
          ref={ref}
          tabIndex={-1}
          className="arc arc-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="arc-sheet-title"
          onClick={(e) => e.stopPropagation()}
          data-tour="arcade-sheet"
        >
          <div className="arc-sheet-head">
            <span className={`arc-tile-art shelf-${game.shelf}`}>
              <GameArt id={game.id} size={44} />
            </span>
            <span className="grow">
              <h2 id="arc-sheet-title">{game.name}</h2>
              <p className="arc-sheet-line">{game.line}</p>
            </span>
            <button type="button" className="icon-btn arc-icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="arc-sheet-body">
            {alone && coinsOn && (
              <Chips label="Play with" value={alone} choices={['solo', 'person'].map((w) => [w, WHO_LABEL[w]])} onChange={playAs} />
            )}
            {game.who.length > 1 && (
              <Chips label="Play with" value={s.who} choices={game.who.map((w) => [w, WHO_LABEL[w]])} onChange={(who) => set({ who, ...(who === 'bot' && game.levels && !s.level && { level: 'medium' }) })} />
            )}
            {(s.who === 'person' || (game.who.length === 1 && game.who[0] === 'person')) && (
              <div className="arc-field">
                <span className="arc-label">Who</span>
                <Teammates names={others} value={s.person ? [s.person] : []} onChange={(v) => set({ person: v[0] || '' })} />
              </div>
            )}
            {s.who === 'people' && (
              <div className="arc-field">
                <span className="arc-label">Who (up to 3)</span>
                <Teammates names={others} value={s.people || []} onChange={(people) => set({ people })} max={3} />
              </div>
            )}
            {s.who === 'anyone' && game.id === 'empire' && <p className="arc-quiet">Anyone can join until it starts.</p>}
            {vsBot && game.levels && <Chips label="Trotbot’s level" value={s.level || 'medium'} choices={game.levels} onChange={(level) => set({ level })} />}
            {shownOpts.map((o) =>
              o.pets ? (
                pets.length > 1 && (
                  <Chips key={o.key} label={o.label} value={s[o.key] || ''} choices={[['', 'My first pet'], ...pets.map((p) => [String(p.born), p.name])]} onChange={(v) => set({ [o.key]: v })} />
                )
              ) : o.choices ? (
                <Chips key={o.key} label={o.label} value={s[o.key] ?? o.choices[0][0]} choices={o.choices} onChange={(v) => set({ [o.key]: v })} />
              ) : (
                <label key={o.key} className="arc-field">
                  <span className="arc-label">{o.label}</span>
                  <input
                    className="input arc-input arc-num"
                    type="number"
                    inputMode="numeric"
                    min={o.number[0]}
                    max={o.number[1]}
                    value={s[o.key] ?? ''}
                    onChange={(e) => set({ [o.key]: e.target.value })}
                  />
                </label>
              ),
            )}
            {betShown && !got && (
              <label className="arc-field">
                <span className="arc-label">{tickets ? 'Tickets' : game.bet === 'optional' ? 'Bet (optional)' : 'Bet'}</span>
                <input
                  className="input arc-input arc-num"
                  inputMode={tickets ? 'numeric' : betKeys(bet)}
                  value={bet}
                  placeholder={tickets ? 'How many' : game.bet === 'optional' ? 'No bet' : 'How much'}
                  onChange={(e) => {
                    setBetTyped(true);
                    set({ bet: e.target.value });
                  }}
                  aria-describedby="arc-bet-note"
                />
                <span id="arc-bet-note" className={`arc-bet-note${over ? ' bad' : ''}`}>
                  {tickets ? (
                    <>You have {coinsText(balance)}.</>
                  ) : (
                    <>
                      {Number.isFinite(limit) ? <>Your limit: {coinsText(limit)} · </> : null}You have <span className="arc-coin-text">{coinsText(balance)}</span>
                      {stake != null && stake > 0 && String(bet).trim() !== String(stake) ? ` · That’s ${coinsText(stake)}` : ''}
                    </>
                  )}
                </span>
              </label>
            )}
            {vsBot && game.id !== 'rps' && game.bet !== 'none' && <p className="arc-quiet">{botPayLine(s)}</p>}
            {got && (
              <div className="arc-good-news" role="status">
                <Icon name="check" size={22} />
                <span>
                  <b>{got.title}</b>
                  {got.body && <span>{got.body}</span>}
                </span>
              </div>
            )}
            {problem && (
              <div className="arc-problem" role="alert">
                <b>{problem.title}</b>
                {problem.body && <span>{problem.body}</span>}
              </div>
            )}
          </div>
          <div className="arc-sheet-foot">
            {!got ? (
              <button type="button" className="btn arc-btn-quiet" onClick={onClose}>
                Cancel
              </button>
            ) : (
              bought.left !== 0 && (
                <button type="button" className="btn arc-btn-quiet small arc-another" onClick={another}>
                  Buy another
                </button>
              )
            )}
            <button type="button" className="btn primary arc-btn-go" onClick={got ? onClose : start} disabled={busy || (!got && unpicked)}>
              {got ? 'Done' : busy ? (tickets ? 'Buying…' : 'Starting…') : tickets ? 'Buy tickets' : s.who === 'person' || s.who === 'people' || game.who[0] === 'person' ? 'Send invite' : 'Start'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
