import { useCallback, useEffect, useMemo, useState } from 'react';
import { BARELY, USAGE_FEATURES, barPct, teamShare } from '../../functions/shared/usage.js';
import { useEscape } from '../util.js';
import { Avatar, CloseIcon, Overlay, PlainName } from './common.jsx';

// The owner's Usage page: who uses the app and what for, over the last 10
// weeks, from data the app already keeps (functions/usage.js; the demo runs
// the same summary). Counts only, never what anyone wrote. The server keeps
// the summary for 10 minutes.

const LABEL = Object.fromEntries(USAGE_FEATURES);
const shortDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekday = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
function lastText(day, today) {
  if (!day) return 'Not in the last 10 weeks';
  const n = Math.round((new Date(`${today}T12:00:00Z`) - new Date(`${day}T12:00:00Z`)) / 86400000);
  return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? `${n} days ago` : shortDay(day);
}

// commandsOff: settings/team.commands.off now (the Commands page's list);
// setCommandOff(name, off): turns one command off or on, as that page does.
export default function UsagePage({ load, onClose, commandsOff = [], setCommandOff = null }) {
  useEscape(onClose);
  const [res, setRes] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  const fetch = useCallback(
    async (refresh = false) => {
      setBusy(true);
      setError('');
      try {
        const r = await load({ refresh });
        if (r?.ok) setRes(r);
        else setError('That didn’t load.');
      } catch (e) {
        setError(e?.message || 'That didn’t load.');
      }
      setBusy(false);
    },
    [load],
  );
  useEffect(() => {
    fetch(false);
  }, [fetch]);
  const u = res?.usage;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog ads-settings usage-page" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Usage">
          <div className="panel-head">
            <h2>Usage</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="ads-body usage-body">
            <p className="muted small">
              Who uses the app and what for, from what it already keeps: messages sent, tasks opened, shifts, lab logs, Market buys, scouting, Learn
              answers and Pet City visits. Counts only; nothing anyone wrote is read.
            </p>
            {error && <p className="danger small">{error}</p>}
            {!u ? (
              !error && <p className="muted">Loading…</p>
            ) : (
              <>
                <Headline u={u} />
                <DailyChart u={u} />
                <WeeklyActive u={u} />
                <Features u={u} />
                <People u={u} filter={filter} setFilter={setFilter} />
                {u.games && <BarelyUsed games={u.games} off={commandsOff} setOff={setCommandOff} />}
                <p className="muted tiny usage-foot">
                  Updated {new Date(res.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  {res.cached ? ' (kept for 10 minutes; Refresh reads it all again)' : ''}.{' '}
                  <button className="link-btn tiny" disabled={busy} onClick={() => fetch(true)}>
                    {busy ? 'Refreshing…' : 'Refresh'}
                  </button>
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}

function Headline({ u }) {
  const today = u.days[u.days.length - 1]?.active || 0;
  const w = u.weeks;
  const thisWeek = w[w.length - 1]?.active || 0;
  const lastWeek = w[w.length - 2]?.active || 0;
  const quiet = u.people.filter((p) => p.quiet).length;
  return (
    <div className="usage-tiles">
      <Tile n={today} label="Active today" />
      <Tile n={thisWeek} label="This week" sub={`${lastWeek} last week`} />
      <Tile n={`${teamShare(thisWeek, u.people.length)}%`} label="Of the team this week" sub={`${thisWeek} of ${u.people.length}`} />
      <Tile n={quiet} label="Went quiet" sub="Last 2 weeks vs the 2 before" />
    </div>
  );
}
const Tile = ({ n, label, sub }) => (
  <div className="usage-tile">
    <b className="usage-tile-n">{n}</b>
    <span className="small">{label}</span>
    {sub && <span className="muted tiny">{sub}</span>}
  </div>
);

// The month over the day ("Oct" / "26"): side by side, two of them ran together on a phone.
const WeekOf = ({ day }) => {
  const [m, d] = shortDay(day).split(' ');
  return (
    <>
      {m} <br />
      {d}
    </>
  );
};
// People active each day: one bar a day, weeks marked under it.
function DailyChart({ u }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...u.days.map((d) => d.active));
  const W = 700;
  const H = 140;
  const n = u.days.length;
  const step = W / n;
  const bw = Math.max(2, step - 2);
  const top = Math.ceil(max / 5) * 5 || 5;
  const y = (v) => H - (v / top) * H;
  const h = hover == null ? null : u.days[hover];
  return (
    <section className="usage-sec">
      <div className="usage-sec-head">
        <h4>Active people each day</h4>
        <span className="muted tiny">{h ? `${weekday(h.day)}: ${h.active} ${h.active === 1 ? 'person' : 'people'}` : 'Tap or hover a day'}</span>
      </div>
      <svg className="usage-chart" viewBox={`0 0 ${W + 34} ${H + 22}`} role="img" aria-label="Active people each day, last 10 weeks" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1="0" x2={W} y1={y(top * f)} y2={y(top * f)} className="usage-grid" />
            {/* In its own strip at the right: over the plot it sat on the newest bars. */}
            <text x={W + 8} y={y(top * f) + (f === 1 ? 14 : f ? 5 : 0)} className="usage-axis">
              {Math.round(top * f)}
            </text>
          </g>
        ))}
        {u.days.map((d, i) => {
          const bh = Math.max(d.active ? 3 : 0, H - y(d.active));
          return (
            <g key={d.day}>
              <rect x={i * step} y="0" width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
              {bh > 0 && <rect x={i * step + (step - bw) / 2} y={H - bh} width={bw} height={bh} rx={Math.min(2, bw / 2)} className={`usage-bar${hover === i ? ' on' : ''}`} pointerEvents="none" />}
            </g>
          );
        })}
        {u.weeks.map((w, i) => (
          <text key={w.mon} x={i * 7 * step + 1} y={H + 15} className="usage-axis">
            {i % 2 === 0 ? shortDay(w.mon) : ''}
          </text>
        ))}
      </svg>
    </section>
  );
}

function WeeklyActive({ u }) {
  const max = Math.max(1, ...u.weeks.map((w) => w.active));
  return (
    <section className="usage-sec">
      <div className="usage-sec-head">
        <h4>Active people each week</h4>
        <span className="muted tiny">Monday to Sunday</span>
      </div>
      <ol className="usage-weeks">
        {u.weeks.map((w, i) => (
          <li key={w.mon} title={`Week of ${shortDay(w.mon)}: ${w.active}`}>
            {/* The bar's own box: its height is a share of this, never squeezed by the words under it. */}
            <span className="usage-week-track">
              <span className="usage-week-bar" style={{ height: `${barPct(w.active, max)}%` }} />
            </span>
            <b className="tiny">{w.active}</b>
            <span className="muted tiny">{i === u.weeks.length - 1 ? 'Now' : i > 0 && w.mon.slice(5, 7) === u.weeks[i - 1].mon.slice(5, 7) ? String(Number(w.mon.slice(8))) : <WeekOf day={w.mon} />}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// Each feature: how much it was used each week (people, and times).
function Features({ u }) {
  const rows = useMemo(() => [...u.features].sort((a, b) => b.weeks.reduce((t, x) => t + x, 0) - a.weeks.reduce((t, x) => t + x, 0)), [u]);
  const last = u.weeks.length - 1;
  return (
    <section className="usage-sec">
      <div className="usage-sec-head">
        <h4>By feature</h4>
        <span className="muted tiny">This week, and the 10 weeks</span>
      </div>
      <ul className="usage-features">
        {rows.map((f) => {
          const max = Math.max(1, ...f.weeks);
          return (
            <li key={f.id}>
              <span className="usage-f-name">
                <b>{f.label}</b>
                <span className="muted tiny">
                  {f.people[last]} {f.people[last] === 1 ? 'person' : 'people'} · {f.weeks[last].toLocaleString('en-US')} this week
                </span>
              </span>
              <span className="usage-spark" aria-label={`${f.label} each week: ${f.weeks.join(', ')}`}>
                {f.weeks.map((n, i) => (
                  <span key={i} title={`Week of ${shortDay(u.weeks[i].mon)}: ${n} (${f.people[i]} ${f.people[i] === 1 ? 'person' : 'people'})`} style={{ height: `${Math.max(n ? 8 : 2, (n / max) * 100)}%` }} className={n ? '' : 'zero'} />
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <details className="usage-table-wrap">
        <summary className="small">Show as a table</summary>
        <div className="usage-table-scroll">
          <table className="usage-table">
            <thead>
              <tr>
                <th>Week of</th>
                {rows.map((f) => (
                  <th key={f.id}>{f.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {u.weeks.map((w, i) => (
                <tr key={w.mon}>
                  <td>{shortDay(w.mon)}</td>
                  {rows.map((f) => (
                    <td key={f.id}>{f.weeks[i]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function People({ u, filter, setFilter }) {
  const shown = filter === 'quiet' ? u.people.filter((p) => p.quiet) : filter === 'none' ? u.people.filter((p) => !p.recent) : u.people;
  return (
    <section className="usage-sec">
      <div className="usage-sec-head">
        <h4>People</h4>
        <div className="segmented usage-filter" role="radiogroup" aria-label="Show">
          {[
            ['all', 'Everyone'],
            ['quiet', 'Went quiet'],
            ['none', 'Not in 2 weeks'],
          ].map(([id, label]) => (
            <button key={id} role="radio" aria-checked={filter === id} className={`plain-seg${filter === id ? ' on' : ''}`} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="muted tiny">Days active in the last 2 weeks, and the 2 weeks before. Went quiet: 3 or more days before, a third of that or fewer since.</p>
      {shown.length ? (
        <ul className="usage-people">
          {shown.map((p) => (
            <li key={p.name}>
              <Avatar name={p.name} size={28} />
              <span className="usage-p-name">
                <PlainName name={p.name} />
                <span className="muted tiny">
                  {lastText(p.last, u.today)}
                  {p.top.length > 0 && ` · mostly ${p.top.map((id) => LABEL[id]).join(', ').toLowerCase()}`}
                </span>
              </span>
              {p.quiet && <span className="usage-quiet">Went quiet</span>}
              <span className="usage-p-days mono" title="Days active: last 2 weeks, then the 2 before">
                {p.recent} <span className="muted">/ {p.prior}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Nobody here.</p>
      )}
      {u.others?.length > 0 && (
        <p className="muted tiny">
          Not counted, because they signed in but have no role saved on the Roster yet: {u.others.join(', ')}. To count someone, open the Roster, tap Edit next to their name, and save a role.
        </p>
      )}
    </section>
  );
}

// Every casino, arcade and board game: plays in the last 30 days and when it
// was last played, least played first. Fewer than 5 plays (or none) is barely
// used, with Turn off next to it (the same as the Commands page's switch).
const agoText = (ms) => {
  if (!ms) return 'Not in 30 days';
  const n = Math.floor((Date.now() - ms) / 86400000);
  return n <= 0 ? 'Played today' : n === 1 ? 'Played yesterday' : `Played ${n} days ago`;
};
function BarelyUsed({ games, off, setOff }) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState('');
  const flagged = games.filter((g) => g.barely);
  const shown = all ? games : games.filter((g) => g.barely || off.includes(g.id));
  const toggle = async (id, turnOff) => {
    if (!setOff) return;
    setBusy(id);
    try {
      await setOff(id, turnOff);
    } finally {
      setBusy('');
    }
  };
  return (
    <section className="usage-sec usage-barely">
      <div className="usage-sec-head">
        <h4>Barely used</h4>
        <div className="segmented usage-filter" role="radiogroup" aria-label="Show">
          {[
            [false, `Barely used (${flagged.length})`],
            [true, 'All games'],
          ].map(([v, label]) => (
            <button key={label} role="radio" aria-checked={all === v} className={`plain-seg${all === v ? ' on' : ''}`} onClick={() => setAll(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="muted tiny">
        Plays in the last {BARELY.days} days, and all time: game cards in #arcade (not the ones declined, canceled or run out), and the people in each lottery and jackpot draw. Fewer than {BARELY.plays} is barely used. Turn off works like the Commands page.
      </p>
      {shown.length ? (
        <ul className="usage-games">
          {shown.map((g) => {
            const isOff = off.includes(g.id);
            return (
              <li key={g.id} className={isOff ? 'off' : ''}>
                <span className="usage-g-icon" aria-hidden="true">
                  {g.icon}
                </span>
                <span className="usage-g-name">
                  <b>
                    {g.label} <code className="muted tiny">/{g.id}</code>
                  </b>
                  <span className="muted tiny">
                    {g.plays} {g.plays === 1 ? 'play' : 'plays'} · {agoText(g.last)}
                    {g.total > 0 && ` · ${g.total.toLocaleString('en-US')} all time`}
                  </span>
                  {/* The chip only in All games: the Barely used list is nothing but these. */}
                  {isOff ? <span className="usage-off">Off</span> : g.barely && all ? <span className="usage-quiet">Barely used</span> : null}
                </span>
                {setOff && (isOff || g.barely) && (
                  <button className="btn small" disabled={busy === g.id} onClick={() => toggle(g.id, !isOff)}>
                    {isOff ? 'Turn on' : 'Turn off'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted small">Every game had {BARELY.plays} or more plays in the last {BARELY.days} days.</p>
      )}
    </section>
  );
}
