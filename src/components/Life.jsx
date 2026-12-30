import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, CloseIcon, DisplayName, Overlay } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { alertDialog, confirmDialog } from './Dialogs.jsx';
import { isTouch, useEscape, useLocalStorage } from '../util.js';
import { animOn, celebrate } from '../motion.js';
import { isOnline } from '../connection.js';
import './you.css';
import { useV4 } from '../controls.js';
import { BINGO_ICONS, bingoShows } from '../bingoLook.js';
import { FULL_COINS, LINE_COINS, SIZE, bingoWeek } from '../../functions/shared/bingo.js';
import { streakShout } from '../../functions/shared/recap.js';
import { EXACT_COINS, MAX_SCORE, MIN_GUESSERS, WIN_COINS, guessNow, matchRoundId, winnerLine } from '../../functions/shared/predict.js';
import { CoinNum } from './CoinNum.jsx';
import { Tile, TodayRow } from './shell/TodayRow.jsx';
import { bingoFact } from '../../functions/shared/today.js';

// Team life on screen (3.0): the weekly recap card (#general), lab bingo
// (Today), and score guesses (Match log and the pit screen). The server
// decides everything that pays (functions/life.js); these only show it.

const firstName = (n = '') => n.split(' ')[0];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- the weekly recap ----------

// Trotbot's recap card (a 'recap' command card in chat, and the preview).
export function RecapBody({ c, onPerson }) {
  const maxArea = Math.max(1, ...(c.areas || []).map((a) => a.hours));
  const name = (n) => (
    <DisplayName as="button" name={n} className="name-btn cmd-name" onClick={onPerson ? (e) => onPerson(n, e) : undefined} />
  );
  const more = (c.finishedCount || 0) - (c.finished || []).length;
  return (
    <div className="recap">
      <div className="recap-head">
        <span className="recap-kicker">The week at the lab</span>
        <span className="recap-week mono">{c.label}</span>
      </div>
      {c.intro && <p className="recap-intro">{c.intro}</p>}

      {c.top && (
        <div className="recap-top">
          <button className="avatar-btn" onClick={(e) => onPerson?.(c.top.name, e)} aria-label={c.top.name}>
            <Avatar name={c.top.name} size={44} />
          </button>
          <div className="recap-top-text">
            <span className="recap-label">Top contributor</span>
            {name(c.top.name)}
            <span className="muted small">{c.top.why}</span>
          </div>
        </div>
      )}

      {c.areas?.length > 0 && (
        <section className="recap-sec">
          <h3 className="recap-label">Where the hours went</h3>
          <ul className="recap-areas">
            {c.areas.map((a) => (
              <li key={a.id} className={a.id === 'unlogged' ? 'unlogged' : ''}>
                <span className="recap-area-name">{a.label}</span>
                <span className="recap-bar" aria-hidden="true">
                  <span style={{ width: `${Math.max(4, (a.hours / maxArea) * 100)}%` }} />
                </span>
                <span className="mono recap-area-h">{a.hours.toFixed(1)} h</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {c.finished?.length > 0 && (
        <section className="recap-sec">
          <h3 className="recap-label">Finished</h3>
          <ul className="recap-done">
            {c.finished.map((t) => (
              <li key={t.id || t.title}>
                <Icon name="check" size={15} />
                <span>
                  {t.title}
                  {t.who?.length > 0 && <span className="muted"> · {t.who.map(firstName).join(', ')}</span>}
                </span>
              </li>
            ))}
          </ul>
          {more > 0 && <p className="muted small recap-more">and {plural(more, 'more task')}</p>}
        </section>
      )}

      {c.runs?.count > 0 && (
        <section className="recap-sec">
          <h3 className="recap-label">Practice runs</h3>
          <p className="recap-line">
            <span className="mono">{c.runs.count}</span> {c.runs.count === 1 ? 'run' : 'runs'}
            {c.runs.scored === 0 ? (
              <>, no points entered</>
            ) : (
              <>
                , best <span className="mono">{c.runs.best}</span>, average <span className="mono">{c.runs.avg}</span>
                {c.runs.last > 0 && c.runs.scoredLast !== 0 && (
                  <span className="muted">
                    {' '}
                    ({c.vsLabel || 'last week'} <span className="mono">{c.runs.avgLast}</span>)
                  </span>
                )}
              </>
            )}
          </p>
        </section>
      )}

      {c.highlights?.length > 0 && (
        <section className="recap-sec">
          <h3 className="recap-label">From the lab log</h3>
          {c.highlights.map((h) => (
            <figure key={h.person + h.day} className="recap-quote">
              <blockquote>{h.text}</blockquote>
              <figcaption>{name(h.person)}</figcaption>
            </figure>
          ))}
        </section>
      )}

      {c.streaks?.length > 0 && (
        <section className="recap-sec">
          <h3 className="recap-label">Streaks</h3>
          <ul className="recap-streaks">
            {c.streaks.map((s) => (
              <li key={s.name}>
                <Icon name="flame" size={15} /> {streakShout(s)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {c.vs?.length > 0 && (
        <section className="recap-sec">
          {/* After a break: against the last week with school (shared/recap.js compareWeek). */}
          <h3 className="recap-label">This week vs {c.vsLabel || 'last week'}</h3>
          <table className="recap-vs">
            <tbody>
              {c.vs.map((v) => {
                const d = Math.round((v.now - v.last) * 10) / 10;
                return (
                  <tr key={v.id}>
                    <th scope="row">{v.label}</th>
                    <td className="mono">{v.unit === 'h' ? v.now.toFixed(1) : v.now}</td>
                    <td className={`mono recap-diff ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`}>
                      {d === 0 ? 'same' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {c.outro && <p className="recap-outro">{c.outro}</p>}
      {c.top && <p className="muted tiny">Top contributor: hours, tasks finished and lab logs count the same.</p>}
    </div>
  );
}

// Team management on Today: what Sunday's recap will say, and posting it
// early or skipping the week.
// row: one line ("Recap · Sunday 6 PM in #general"). tile: 4.0's Today, a box.
export function RecapRow({ api, row = false, tile = false }) {
  const [open, setOpen] = useState(false);
  if (tile)
    return (
      <>
        <Tile label="Weekly recap" className="tt-recap" sub="Sunday 6 PM in #general" ariaLabel="Weekly recap: Sunday 6 PM in #general. Preview it" onClick={() => setOpen(true)}>
          <Icon name="news" size={28} />
        </Tile>
        {open && <RecapDialog api={api} onClose={() => setOpen(false)} />}
      </>
    );
  if (row)
    return (
      <>
        <TodayRow label="Recap" fact="Sunday 6 PM in #general" onClick={() => setOpen(true)} />
        {open && <RecapDialog api={api} onClose={() => setOpen(false)} />}
      </>
    );
  return (
    <section className="today-sec">
      <div className="sec-head">
        <h2>Weekly recap</h2>
        <button className="text-btn" onClick={() => setOpen(true)}>
          Preview
        </button>
      </div>
      <button className="ms-row" onClick={() => setOpen(true)}>
        <span className="ms-title">Trotbot posts it Sunday at 6 PM</span>
        <span className="ms-sub">In #general. Preview it, post it early or skip a week.</span>
      </button>
      {open && <RecapDialog api={api} onClose={() => setOpen(false)} />}
    </section>
  );
}

function RecapDialog({ api, onClose }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEscape(onClose);
  const load = () =>
    api
      .recap({ action: 'preview' })
      .then((r) => setData(r))
      .catch((e) => setErr(e.message || 'Couldn’t load the recap.'));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const act = async (action) => {
    if (action === 'post') {
      const ok = await confirmDialog({
        title: 'Post the recap now?',
        body: 'Trotbot posts it in #general for everyone, and there’s no post on Sunday this week.',
        okLabel: 'Post now',
      });
      if (!ok) return;
    }
    setBusy(true);
    setErr('');
    try {
      await api.recap({ action });
      await load();
    } catch (e) {
      setErr(e.message || 'That didn’t work.');
    }
    setBusy(false);
  };
  const status = data?.state?.status;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div
          className="dialog recap-dialog"
          role="dialog"
          aria-modal="true"
          aria-label="This week’s recap"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="panel-head">
            <h2>This week’s recap</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className={`recap-status ${status || 'waiting'}`}>
            {status === 'posted'
              ? 'Posted in #general this week.'
              : status === 'skipped'
                ? `Skipped this week${data.state.by ? ` by ${firstName(data.state.by)}` : ''}. Nothing posts on Sunday.`
                : data?.quiet
                  ? 'A break or exam week, and nothing happened, so nothing posts on Sunday. You can still post it.'
                  : 'Trotbot posts this in #general on Sunday at 6 PM. It updates until then.'}
          </p>
          <div className="recap-preview">
            {data ? <RecapBody c={data.recap} /> : err ? null : <p className="muted">Putting it together…</p>}
          </div>
          {err && <p className="form-error">{err}</p>}
          {data && status !== 'posted' && (
            <div className="ask-actions recap-actions">
              {status === 'skipped' ? (
                <button className="btn" disabled={busy} onClick={() => act('unskip')}>
                  Undo skip
                </button>
              ) : (
                <button className="btn" disabled={busy} onClick={() => act('skip')}>
                  Skip this week
                </button>
              )}
              {status !== 'skipped' && (
                <button className="btn primary" disabled={busy} onClick={() => act('post')}>
                  Post now
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}

// ---------- lab bingo ----------

const coinsOf = (card) =>
  card ? Object.entries(card.paid || {}).reduce((t, [line, ok]) => t + (ok ? (line === 'full' ? FULL_COINS : LINE_COINS) : 0), 0) : 0;
const lineCells = (card) => new Set((card?.lines || []).filter((l) => l.done).flatMap((l) => l.cells));

// Today's small bingo card; tapping it opens the full one. The server works
// out the squares and pays finished lines (claimBingo); `sig` changes when
// something that could fill a square happens, so it asks again.
// row: 4.0's Today, one line ("Bingo · 5 of 25 squares") that opens the full card.
// tile: 4.0 Today's tile (a mini board; "Start a card" when it couldn't load).
export function BingoCard({ actor, api, sig, row = false, tile = false }) {
  const [saved, setSaved] = useLocalStorage('bingo-card', null);
  const card = saved && saved.name === actor.name ? saved.card : null;
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState(false);
  const ask = () =>
    api
      .claimBingo({})
      .then((c) => {
        if (c?.squares) setSaved({ name: actor.name, card: c });
        setErr(false);
      })
      .catch(() => setErr(true));
  useEffect(() => {
    ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, actor.name]);
  const lit = lineCells(card);
  const lines = (card?.lines || []).filter((l) => l.done).length;
  const coins = coinsOf(card);
  // A break has no card (it still asked the server above, so it shows as soon as a square fills).
  if (tile && !bingoShows(card, bingoWeek().week)) return null;
  if (tile)
    return (
      <>
        <Tile
          label="Bingo"
          className="tt-bingo"
          num={card ? `${card.filled}/${SIZE * SIZE}` : null}
          sub={card ? (card.full ? 'Full card!' : lines ? plural(lines, 'line') : `A line pays ${LINE_COINS}`) : err ? 'Start a card' : 'Getting this week’s card…'}
          ariaLabel={card ? `Lab bingo: ${card.filled} of ${SIZE * SIZE} squares. Open the card` : 'Lab bingo: start this week’s card'}
          onClick={() => (card ? setOpen(true) : ask())}
        >
          <span className="tt-bingo-grid" style={{ gridTemplateColumns: `repeat(${SIZE}, 9px)` }}>
            {(card?.squares || Array.from({ length: SIZE * SIZE }, (_, i) => ({ id: i }))).map((s, i) => (
              <i key={s.id} className={`${s.done ? 'on' : ''}${lit.has(i) ? ' line' : ''}`} />
            ))}
          </span>
        </Tile>
        {open && card && <BingoDialog card={card} onClose={() => setOpen(false)} onOpen={ask} />}
      </>
    );
  if (row)
    return (
      <>
        <TodayRow
          label="Bingo"
          fact={bingoFact(card, SIZE * SIZE) || (err ? 'Couldn’t load this week’s card' : 'Getting this week’s card…')}
          onClick={() => (card ? setOpen(true) : ask())}
        />
        {open && card && <BingoDialog card={card} onClose={() => setOpen(false)} onOpen={ask} />}
      </>
    );
  return (
    <section className="today-sec bingo-sec">
      <div className="sec-head">
        <h2>Lab bingo</h2>
        <button className="text-btn" onClick={() => setOpen(true)} disabled={!card}>
          Full card
        </button>
      </div>
      {card ? (
        <button
          className="bingo-mini"
          onClick={() => setOpen(true)}
          aria-label={`Lab bingo: ${card.filled} of ${SIZE * SIZE} squares. Open the full card`}
        >
          <span className="bingo-mini-grid" aria-hidden="true">
            {card.squares.map((s, i) => (
              <i key={s.id} className={`${s.done ? 'on' : ''}${lit.has(i) ? ' line' : ''}`} />
            ))}
          </span>
          <span className="bingo-mini-text">
            <span>
              <b className="mono">{card.filled}</b> of <span className="mono">{SIZE * SIZE}</span> squares
            </span>
            <span className="muted small">
              {card.full
                ? 'Full card!'
                : lines
                  ? `${plural(lines, 'line')} done`
                  : `A full row, column or diagonal pays ${LINE_COINS} coins`}
              {coins > 0 && (
                <>
                  {' · '}
                  <CoinNum n={coins} signed className="mono" /> coins
                </>
              )}
            </span>
          </span>
        </button>
      ) : (
        <p className="today-empty">{err ? (isOnline() ? 'Couldn’t load this week’s card.' : 'Needs a connection to load this week’s card.') : 'Getting this week’s card…'}</p>
      )}
      {open && card && <BingoDialog card={card} onClose={() => setOpen(false)} onOpen={ask} />}
    </section>
  );
}

function BingoDialog({ card, onClose, onOpen }) {
  useEscape(onClose);
  const four = useV4();
  const [rules, setRules] = useState(false); // 4.0: the rules are behind the i
  const box = useRef(null);
  useEffect(() => {
    onOpen?.();
    // A full card gets a burst when you look at it.
    if (card.full && animOn('celebrate')) setTimeout(() => box.current && celebrate({ el: box.current, count: 24 }), 200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lit = lineCells(card);
  const weekOf = new Date(`${card.week}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const lines = card.lines.filter((l) => l.done);
  const coins = coinsOf(card);
  const waiting = lines.some((l) => !card.paid?.[l.id]) || (card.full && !card.paid?.full);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className={`dialog bingo-dialog${four ? ' b4' : ''}`} role="dialog" aria-modal="true" aria-label="Lab bingo" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Lab bingo</h2>
            <span className="muted small">
              week of <span className="mono">{weekOf}</span>
            </span>
            <span className="spacer" />
            {four && (
              <button type="button" className="icon-btn" aria-label="How bingo works" aria-expanded={rules} onClick={() => setRules(!rules)}>
                <Icon name="info" size={18} />
              </button>
            )}
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {four && rules && (
            <ul className="guess-more bingo-rules">
              <li>Squares fill in by themselves from your shifts, lab logs, tasks and the match log.</li>
              <li>Lab logs count on days you had a shift.</li>
              <li>
                A full row, column or diagonal pays <CoinNum n={LINE_COINS} className="mono" /> coins, and the whole card{' '}
                <CoinNum n={FULL_COINS} className="mono" /> more.
              </li>
              <li>Everyone gets the same card, and there’s a new one every Monday.</li>
            </ul>
          )}
          <div className="bingo-grid" ref={box} role="grid" aria-label="This week’s card">
            {card.squares.map((s, i) => (
              <div
                key={s.id}
                role="gridcell"
                className={`bingo-sq t${s.tier}${s.done ? ' on' : ''}${lit.has(i) ? ' line' : ''}${four ? ' b4' : ''}`}
                aria-label={`${s.label}${s.done ? ', done' : ''}`}
              >
                {s.done && (
                  <span className="bingo-check" aria-hidden="true">
                    <Icon name="check" size={16} />
                  </span>
                )}
                {four && BINGO_ICONS[s.id] && (
                  <span className="bingo-icon" aria-hidden="true">
                    <Icon name={BINGO_ICONS[s.id]} size={24} />
                  </span>
                )}
                <span className="bingo-sq-label">{s.label}</span>
                {s.sub && <span className="bingo-sq-sub">{s.sub}</span>}
              </div>
            ))}
          </div>
          <p className="bingo-sum">
            <b className="mono">{card.filled}</b> of <span className="mono">{SIZE * SIZE}</span> squares
            {lines.length > 0 && <> · {plural(lines.length, 'line')}</>}
            {coins > 0 && (
              <>
                {' · '}
                <CoinNum n={coins} signed className="mono" /> coins this week
              </>
            )}
          </p>
          {waiting && <p className="muted small">Some lines will pay tomorrow: bingo pays up to 25 coins a day.</p>}
          {!four && (
            <p className="muted small bingo-how">
              Squares fill in by themselves from your shifts, lab logs, tasks and the match log (lab logs count on days you had a
              shift). A full row, column or diagonal pays{' '}
              <CoinNum n={LINE_COINS} className="mono" /> coins, and the whole card <CoinNum n={FULL_COINS} className="mono" /> more. Same card
              for everyone; a new one every Monday.
            </p>
          )}
        </div>
      </div>
    </Overlay>
  );
}

// ---------- score guesses ----------

// Your own guesses, remembered on this device (the server keeps them hidden
// until the round locks, even from you).
function useMyGuesses() {
  const [mine, setMine] = useLocalStorage('my-guesses', {});
  return [mine || {}, (id, score) => setMine((m) => Object.fromEntries([...Object.entries(m || {}), [id, score]].slice(-30)))];
}

function GuessForm({ onGuess }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const n = Number(v);
    if (v === '' || !Number.isInteger(n) || n < 0 || n > MAX_SCORE) return setErr('A whole number of points.');
    setBusy(true);
    const r = await onGuess(n);
    setBusy(false);
    if (r?.error) setErr(r.error);
    else setV('');
  };
  return (
    <form className="guess-form" onSubmit={submit}>
      <input
        className="input mono"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        placeholder="Points"
        aria-label="Your guess, in points"
        value={v}
        onChange={(e) => {
          setV(e.target.value.replace(/\D/g, ''));
          setErr('');
        }}
      />
      <button className="btn primary" disabled={busy || v === ''}>
        Guess
      </button>
      {err && <span className="form-error small">{err}</span>}
    </form>
  );
}

// Who guessed what (once it's locked or over), the winners first.
function Guesses({ round }) {
  const shown = round.guesses ? Object.entries(round.guesses) : (round.guessers || []).map((n) => [n, null]);
  if (!shown.length) return null;
  const off = (g) => (round.score == null || g == null ? 0 : Math.abs(g - round.score));
  shown.sort((a, b) => off(a[1]) - off(b[1]) || a[0].localeCompare(b[0]));
  return (
    <ul className="guess-list">
      {shown.map(([n, g]) => (
        <li key={n} className={(round.winners || []).includes(n) ? 'won' : ''}>
          <Avatar name={n} size={22} />
          <span className="guess-name">{firstName(n)}</span>
          {g != null && <b className="mono">{g}</b>}
          {(round.loggedBy || []).includes(n) && <span className="muted tiny">logged the run</span>}
          {round.paid?.[n] > 0 && <CoinNum n={round.paid[n]} signed className="guess-coins mono" />}
        </li>
      ))}
    </ul>
  );
}

// The rules in full, under a box to guess in (3.12 and the pit screen).
const FullRules = () => (
  <p className="muted small">
    Closest guess wins <CoinNum n={WIN_COINS} className="mono" /> coins (spot on, double). One guess each, hidden until it starts.
    Whoever logs the score can’t win it.
  </p>
);

// 4.0: the rules in one line; the rest of them behind the i.
function GuessRules() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="guess-rules">
        <span>
          Closest guess wins <CoinNum n={WIN_COINS} className="mono" /> coins, exact wins <CoinNum n={EXACT_COINS} className="mono" />.
        </span>
        <button type="button" className="icon-btn" aria-label="How guessing works" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="info" size={18} />
        </button>
      </p>
      {open && (
        <ul className="guess-more">
          <li>One guess each. Guesses stay hidden until the run starts.</li>
          <li>
            It takes at least <span className="mono">{MIN_GUESSERS}</span> guesses for anyone to win.
          </li>
          <li>Whoever logs the score can’t win it.</li>
        </ul>
      )}
    </>
  );
}

// One round: open (guess, or see who has), locked, or over. box: its name for useKeepFocus.
function RoundBox({ round, title, actor, api, mine, remember, onGuess, canLock, rules = null, box }) {
  const myGuess = round ? (round.guesses?.[actor.name] ?? mine[round.id]) : null;
  const guessed = round && (round.guessers || []).includes(actor.name);
  const status = round?.status || 'open';
  const n = round?.guessers?.length || 0;
  const act = async (action) => {
    const r = await api.predict({ action, id: round.id });
    if (r?.error) await alertDialog({ title: r.error });
  };
  const cancel = async () => {
    if (await confirmDialog({ title: 'Cancel this round?', body: n ? 'The guesses go away and nobody wins coins.' : 'Nobody has guessed yet.', okLabel: 'Cancel round', cancelLabel: 'Keep it', danger: true })) await act('cancel');
  };
  return (
    <div className={`guess-round ${status}`} data-box={box} tabIndex={box && -1}>
      <div className="guess-head">
        <Icon name="target" size={18} />
        <b>{title}</b>
        <span className="muted small">
          {status === 'open' ? (
            n ? (
              `${plural(n, 'guess', 'guesses')} so far`
            ) : (
              'No guesses yet'
            )
          ) : status === 'locked' ? (
            'Guesses locked'
          ) : status === 'done' ? (
            <>
              Scored <span className="mono">{round.score}</span>
            </>
          ) : (
            'Canceled'
          )}
        </span>
      </div>
      {status === 'open' &&
        (guessed ? (
          <p className="small">
            Your guess: <b className="mono">{myGuess ?? 'saved'}</b>. Everyone’s guess shows when the run starts.
          </p>
        ) : (
          <>
            <GuessForm
              onGuess={async (score) => {
                const r = await onGuess(score);
                if (!r?.error) remember(round?.id || '', score);
                return r;
              }}
            />
            {rules}
          </>
        ))}
      {status === 'done' && <p className="small guess-result">{winnerLine(round) || 'Nobody was close.'}</p>}
      {round && <Guesses round={round} />}
      {status === 'open' && round && (canLock || round.openedBy === actor.name || actor.admin) && (
        <div className="guess-actions">
          {canLock && n > 0 && (
            <button className="btn small-btn" onClick={() => act('lock')}>
              Run’s starting: lock guesses
            </button>
          )}
          {(round.openedBy === actor.name || actor.admin) && round.kind === 'run' && (
            <button className="text-btn" onClick={cancel}>
              Cancel round
            </button>
          )}
        </div>
      )}
      {status === 'locked' && <p className="muted small">Log the run and the closest guess wins.</p>}
    </div>
  );
}

const matchTitle = (m) => `${m.label} at ${new Date(m.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
const lastDone = (predictions) => predictions.filter((p) => p.status === 'done').sort((a, b) => (b.settledAt || 0) - (a.settledAt || 0))[0];

// Start a round for the next practice run: [busy, start].
function useStartRound(api) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    const r = await api.predict({ action: 'open' });
    setBusy(false);
    if (r?.error) await alertDialog({ title: r.error });
  };
  return [busy, start];
}

// The Match log's guessing card: the next practice run, the next match (if
// one is coming up), and how the last one went. 4.0 has GuessCard4.
export function GuessCard({ predictions = [], matches = [], actor, api }) {
  const [mine, remember] = useMyGuesses();
  const [busy, start] = useStartRound(api);
  const { run: live, match: nextMatch, round: matchRound } = guessNow(predictions, matches, Date.now());
  const last = lastDone(predictions);
  return (
    <section className="chart-card guess-card">
      <h2>Guess the score</h2>
      {live ? (
        <RoundBox
          round={live}
          title="Next practice run"
          actor={actor}
          api={api}
          mine={mine}
          remember={remember}
          canLock
          rules={<FullRules />}
          onGuess={(score) => api.predict({ action: 'guess', id: live.id, score })}
        />
      ) : (
        <div className="guess-start">
          <p className="small">
            About to do a practice run? Start a round and everyone can guess the total. Closest wins{' '}
            <CoinNum n={WIN_COINS} className="mono" /> coins (at least <span className="mono">{MIN_GUESSERS}</span> guesses).
          </p>
          <button className="btn" disabled={busy} onClick={start}>
            <Icon name="target" size={16} /> Start guessing
          </button>
        </div>
      )}
      {nextMatch && (
        <RoundBox
          round={matchRound}
          title={matchTitle(nextMatch)}
          actor={actor}
          api={api}
          mine={mine}
          remember={(id, s) => remember(matchRoundId(nextMatch.id), s)}
          // Once is enough: not here too while the round above shows them.
          rules={(!live || live.status !== 'open' || (live.guessers || []).includes(actor.name)) && <FullRules />}
          onGuess={(score) => api.predict({ action: 'guess', matchId: nextMatch.id, score })}
        />
      )}
      {last && (
        <div className="guess-last">
          <span className="recap-label">Last one</span>
          <RoundBox round={last} title={last.kind === 'match' ? last.label : 'Practice run'} actor={actor} api={api} mine={mine} remember={remember} />
        </div>
      )}
    </section>
  );
}

// What had the focus in the card is gone because of what it did (Start
// guessing, Guess): the focus goes to the box that took its place, not back to
// the top of the page. On a touch screen the box itself, not what you type in:
// that would bring up the keyboard.
function useKeepFocus() {
  const card = useRef(null);
  const at = useRef(null); // { el, box }
  useEffect(() => {
    const was = at.current;
    if (!was || was.el.isConnected) return;
    at.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const box = card.current?.querySelector(`[data-box="${was.box}"]`);
    ((!isTouch && box?.querySelector('input, button')) || box)?.focus({ preventScroll: true });
  });
  return {
    ref: card,
    onFocus: (e) => (at.current = { el: e.target, box: e.target.closest('[data-box]')?.dataset.box }),
    onBlur: (e) => e.target.isConnected && !e.target.disabled && (at.current = null),
  };
}

// 4.0's: the same in fewer words. Nothing in it goes away or moves out of the
// card while someone is using it, whatever their teammates do meanwhile.
export function GuessCard4({ predictions = [], matches = [], actor, api }) {
  const [mine, remember] = useMyGuesses();
  const [busy, start] = useStartRound(api);
  const [both, setBoth] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  const focus = useKeepFocus();
  const { run: live, match: nextMatch, round: matchRound } = guessNow(predictions, matches, Date.now());
  const last = lastDone(predictions);
  // One round at a time keeps the card small: opened while a practice round is
  // going, the next match waits behind its name. Once its box has shown it
  // stays: a round a teammate starts can't take the number being typed in it.
  if (nextMatch && (!live || matchRound) && !both) setBoth(true);
  const lastLine = last && (
    <span>
      Last time: {last.kind === 'match' ? last.label : 'the practice run'} scored <b className="mono">{last.score}</b>.{' '}
      {(winnerLine(last) || 'Nobody was close').replace(/\.?$/, '.')}
    </span>
  );
  return (
    <section className="chart-card guess-card guess4" {...focus}>
      <h2>Guess the score</h2>
      <GuessRules />
      {live ? (
        <RoundBox
          key={live.id}
          box="run"
          round={live}
          title="Next practice run"
          actor={actor}
          api={api}
          mine={mine}
          remember={remember}
          canLock
          onGuess={(score) => api.predict({ action: 'guess', id: live.id, score })}
        />
      ) : (
        <div className="guess-start" data-box="run" tabIndex={-1}>
          <button className="btn" disabled={busy} onClick={start}>
            <Icon name="target" size={16} /> Start guessing
          </button>
          <span className="muted small">for the next practice run</span>
        </div>
      )}
      {nextMatch && !both && (
        <button className="text-btn guess-too" onClick={() => setBoth(true)}>
          Guess {nextMatch.label} too
        </button>
      )}
      {nextMatch && both && (
        <RoundBox
          key={nextMatch.id}
          box="match"
          round={matchRound}
          title={matchTitle(nextMatch)}
          actor={actor}
          api={api}
          mine={mine}
          remember={(id, s) => remember(matchRoundId(nextMatch.id), s)}
          onGuess={(score) => api.predict({ action: 'guess', matchId: nextMatch.id, score })}
        />
      )}
      {last &&
        (last.guessers?.length > 0 ? (
          <div className="guess-last4">
            <button type="button" className="guess-last-line muted small" aria-expanded={lastOpen} onClick={() => setLastOpen(!lastOpen)}>
              {lastLine}
              <Icon name={lastOpen ? 'chevronUp' : 'chevronDown'} size={16} />
            </button>
            {lastOpen && <Guesses round={last} />}
          </div>
        ) : (
          <p className="guess-last-line muted small">{lastLine}</p>
        ))}
    </section>
  );
}

// The pit screen: guess the next match's score (cheap and small).
export function PitGuess({ predictions = [], next, actor, api, now }) {
  const [mine, remember] = useMyGuesses();
  const round = next ? predictions.find((p) => p.id === matchRoundId(next.id)) || null : null;
  const last = useMemo(
    () => predictions.filter((p) => p.kind === 'match' && p.status === 'done').sort((a, b) => (b.settledAt || 0) - (a.settledAt || 0))[0],
    [predictions],
  );
  if (!next && !last) return null;
  const started = next && next.time && now >= next.time;
  return (
    <section className="today-sec pit-sec">
      <div className="sec-head">
        <h2>Guess our score</h2>
      </div>
      {next && !(started && !round) && (
        <RoundBox
          round={round && started && round.status === 'open' ? { ...round, status: 'locked' } : round}
          title={next.label}
          actor={actor}
          api={api}
          mine={mine}
          remember={(id, s) => remember(matchRoundId(next.id), s)}
          rules={<FullRules />}
          onGuess={(score) => api.predict({ action: 'guess', matchId: next.id, score })}
        />
      )}
      {last && (!round || last.id !== round.id) && (
        <p className="small guess-result">
          {last.label}: scored <b className="mono">{last.score}</b>. {winnerLine(last)}
        </p>
      )}
    </section>
  );
}
