import { useMemo, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { RESET_WORD } from '../../functions/shared/coinSeason.js';
import { teamWeek, weeklyBoard, weeklyPlaces } from '../coins.js';
import { Avatar, Overlay, PlainName } from './common.jsx';
import { CoinNum } from './CoinNum.jsx';
import { coinStyled } from '../coinFormat.js';
import { useControls } from '../controls.js';
import { isTouch, useEscape } from '../util.js';

const dayText = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const first = (n) => String(n || '').split(' ')[0];

// The latest finished season that wasn't undone (its hall of fame), or null.
export function lastSeason(seasons = []) {
  return [...seasons].filter((s) => !s.undone && Array.isArray(s.people)).sort((a, b) => (b.n || 0) - (a.n || 0))[0] || null;
}

// The owner's coin season tools (Controls, Coins). Never in Help or the update log.
export function CoinSeasonAdmin({ season, seasons = [], call }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [cancelLoans, setCancelLoans] = useState(true);
  const [clearExtras, setClearExtras] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const n = season?.n >= 2 ? season.n : 1;
  const ended = lastSeason(seasons);
  const run = async (req) => {
    setBusy(req.action);
    setMsg('');
    try {
      const r = await call(req);
      if (r?.note) setMsg([r.note.title, r.note.body].filter(Boolean).join(' '));
      else if (r?.ok && req.action === 'reset') {
        setMsg(`Season ${r.n} started. Everyone has ${season?.start ?? 100}.${r.loans ? ` ${r.loans} open loan${r.loans === 1 ? '' : 's'} closed.` : ''}`);
        setOpen(false);
        setWord('');
      } else if (r?.ok) setMsg('The reset was undone.');
    } catch (e) {
      setMsg(e?.message || 'That didn’t go through.');
    }
    setBusy('');
  };
  return (
    <section className="cmd-admin-group cs-season-admin">
      <div className="cmd-admin-head">
        <h4>Coin season</h4>
      </div>
      <p className="muted small">
        Season {n}
        {season?.n >= 2 ? `, since ${dayText(season.from)}. Everyone started at ${coinStyled(season.start)}.` : '. No reset yet.'}
      </p>
      {!open ? (
        <div className="row gap wrap">
          <button className="btn" onClick={() => setOpen(true)}>
            Start a new season…
          </button>
          {season?.n >= 2 && (
            <button
              className="btn"
              disabled={!!busy}
              onClick={() => {
                if (window.confirm(`Undo the reset? Season ${n - 1}’s balances come back. Loans and extras it canceled stay canceled.`)) run({ action: 'undo' });
              }}
            >
              {busy === 'undo' ? 'Undoing…' : 'Undo last reset'}
            </button>
          )}
        </div>
      ) : (
        <div className="cs-reset-box" role="group" aria-label="Start a new season">
          <b>Start Season {n + 1}</b>
          <p className="muted small">
            Everyone goes back to 100 coins. Nothing is deleted: Season {n}’s balances are saved as its hall of fame, and coin
            leaderboards and casino stats start again. Pets, XP, pet game bests, chess and arcade history stay.
          </p>
          <label className="cs-check">
            <input type="checkbox" checked={cancelLoans} onChange={(e) => setCancelLoans(e.target.checked)} /> Cancel all open loans
          </label>
          <label className="cs-check">
            <input type="checkbox" checked={clearExtras} onChange={(e) => setClearExtras(e.target.checked)} /> Clear bought chat extras, shout-outs and perks
          </label>
          <p className="muted small">You can undo it later, but canceled loans and extras stay canceled.</p>
          <p className="muted small">This resets everyone’s coins, even before 4.0 launches.</p>
          <label className="field-label" htmlFor="cs-word">
            Type {RESET_WORD} to confirm
          </label>
          <input id="cs-word" className="input mono" value={word} autoComplete="off" onChange={(e) => setWord(e.target.value)} placeholder={RESET_WORD} />
          <div className="row gap wrap">
            <button className="btn danger" disabled={word.trim() !== RESET_WORD || !!busy} onClick={() => run({ action: 'reset', confirm: word.trim(), cancelLoans, clearExtras })}>
              {busy === 'reset' ? 'Starting…' : 'Reset everyone to 100'}
            </button>
            <button className="btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && <p className="muted small" role="status">{msg}</p>}
      {ended && <p className="muted tiny">Season {ended.n}’s hall of fame is on the coin leaderboard.</p>}
    </section>
  );
}

// The hall of fame of a finished season (the coin leaderboard's Season tab).
export function SeasonHall({ season, me }) {
  const f = season.stats || {};
  return (
    <div className="cs-hall">
      <p className="muted small">
        Season {season.n} ended {dayText(season.to)}. Final balances:
      </p>
      <div className="cs-hall-stats">
        {f.richest?.balance > 0 && <HallStat icon="👑" label="Richest" who={f.richest.name} n={f.richest.balance} />}
        {f.topEarner && <HallStat icon="🛠️" label="Most from tasks and lab hours" who={f.topEarner.name} n={f.topEarner.earned} />}
        {f.bestWin && <HallStat icon="🎰" label="Biggest win" who={f.bestWin.name} n={f.bestWin.best} />}
        {f.mostPlayed && <HallStat icon="🎲" label="Most games" who={f.mostPlayed.name} plain={`${f.mostPlayed.played} games`} />}
      </div>
      <ol className="coins-board">
        {(season.people || []).map((r) => (
          <li key={r.name} className={r.name === me ? 'me' : ''}>
            <span className={`coins-rank${r.rank <= 3 && r.balance > 0 ? ` top top-${r.rank}` : ''}`}>{r.rank}</span>
            <Avatar name={r.name} size={28} />
            <span className="grow">
              <PlainName name={r.name} />
            </span>
            <span className="jcoins">
              <CoinNum n={r.balance} max={9} />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
const HallStat = ({ icon, label, who, n, plain }) => (
  <div className="cs-hall-stat">
    <span aria-hidden="true">{icon}</span>
    <span className="grow">
      <span className="muted tiny">{label}</span>
      <b>{first(who)}</b>
    </span>
    {plain ? <span className="muted small">{plain}</span> : <CoinNum n={n} max={8} className="small" />}
  </div>
);

// This week's casino board (Monday to Sunday, New York): casino and arcade
// net winnings from everyone's bank doc (coins.js weeklyBoard). compact: the
// strip in #arcade (top 3 and you).
export function WeeklyBoard({ bank, cfg, me, compact = false, now = Date.now() }) {
  const mon = teamWeek(now);
  const rows = useMemo(() => weeklyBoard(bank, mon), [bank, mon]);
  // Nobody who's down has a place (coins.js weeklyPlaces).
  const places = weeklyPlaces(rows);
  const mineAt = rows.findIndex((r) => r.name === me);
  const shown = compact ? rows.slice(0, 3) : rows;
  const prize = cfg?.weekly?.prize;
  const coins = cfg?.weekly?.coins || 0;
  return (
    <div className={`cs-week${compact ? ' compact' : ''}`}>
      <div className="cs-week-head">
        <b>🏆 This week’s casino board</b>
        <span className="muted tiny">Since Monday · winner posted Monday morning</span>
      </div>
      {(prize || coins > 0) && (
        <p className="cs-week-prize small">
          Prize: {[prize, coins > 0 ? `${coinStyled(coins)} coins` : ''].filter(Boolean).join(' + ')}
        </p>
      )}
      {shown.length > 0 && !places[0] && <p className="muted small cs-week-none">Nobody’s up this week yet.</p>}
      {shown.length ? (
        <ol className="coins-board">
          {shown.map((r, i) => (
            <li key={r.name} className={r.name === me ? 'me' : ''}>
              <span className={`coins-rank${places[i] && i < 3 ? ` top top-${i + 1}` : ''}`}>{places[i]}</span>
              <Avatar name={r.name} size={compact ? 22 : 28} />
              <span className="grow">
                <PlainName name={r.name} />
                {!compact && <span className="muted tiny"> · {r.played} game{r.played === 1 ? '' : 's'}</span>}
              </span>
              <CoinNum as="b" signed n={r.net} className={r.net > 0 ? 'coins-plus' : r.net < 0 ? 'coins-minus' : 'muted'} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted small"><WhenSure of="?Bank">Nobody has played this week yet.</WhenSure></p>
      )}
      {compact && mineAt >= 3 && (
        <p className="muted tiny">
          You’re {places[mineAt] ? `#${places[mineAt]} (+${coinStyled(rows[mineAt].net)})` : rows[mineAt].net < 0 ? `at −${coinStyled(-rows[mineAt].net)}` : 'even'}.
        </p>
      )}
    </div>
  );
}

// Everyone sees this once after a reset (not the update log).
// The rules lines follow the viewer's coin rules (before 4.0: a googol, no
// bet limit, no weekly board).
export function NewSeasonCard({ season, cfg, onClose }) {
  const b = cfg?.bets || { pct: 50, max: 1000 };
  const { rules } = useControls();
  useEscape(onClose);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog cs-new-season" role="dialog" aria-label="New coin season" onClick={(e) => e.stopPropagation()}>
          <div className="cs-new-ic" aria-hidden="true">
            🌱
          </div>
          <h2>New coin season: everyone starts at {coinStyled(season.start)}</h2>
          <p className="muted">
            Balances went back to {coinStyled(season.start)} for everyone. Nothing else changed: your pets, XP and game bests are all still here.
          </p>
          <ul className="cs-new-list small">
            <li>Most anyone can hold is {rules.maxText} coins.</li>
            {rules.betLimit && (
              <li>
                Bets are up to {b.pct === 50 ? 'half' : `${b.pct}%`} of your coins, and never more than {coinStyled(b.max)}.
              </li>
            )}
            {rules.v4 && <li>A new casino board starts every Monday.</li>}
            <li>Last season’s top balances are on the coin leaderboard.</li>
          </ul>
          <button className="btn primary" onClick={onClose} autoFocus={!isTouch}>
            Got it
          </button>
        </div>
      </div>
    </Overlay>
  );
}


// The weekly board in #arcade: one line under the header (top 3, the
// prize); tap for the whole board (the coin leaderboard's This week).
export function ArcadeWeekStrip({ bank, cfg, me, onOpen, now = Date.now() }) {
  const mon = teamWeek(now);
  const rows = useMemo(() => weeklyBoard(bank, mon), [bank, mon]);
  const up = rows.slice(0, 3).filter((r) => r.net > 0);
  const mine = weeklyPlaces(rows)[rows.findIndex((r) => r.name === me)];
  const prize = cfg?.weekly?.prize;
  return (
    <button className="cs-week-strip" onClick={onOpen} aria-label="This week’s casino board" data-tour="casino-week">
      <span aria-hidden="true">🏆</span>
      <span className="grow cs-week-strip-text">
        <b>This week</b>
        {rows.length && !up.length
          ? ' · nobody’s up yet'
          : rows.length
          ? up.map((r, i) => (
              <span key={r.name} className="cs-week-strip-row">
                {' '}
                {i + 1}. {first(r.name)} <span className="coins-plus">+{coinStyled(r.net)}</span>
              </span>
            ))
          : <WhenSure of="?Bank" wait=" · …"> · nobody yet</WhenSure>}
        {mine > 3 && <span className="muted"> · you #{mine}</span>}
        {prize && <span className="muted cs-week-strip-prize"> · Prize: {prize}</span>}
      </span>
      <span className="muted tiny">Board</span>
    </button>
  );
}
