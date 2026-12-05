import { useEffect, useRef, useState } from 'react';
import { Icon } from './shell/icons.jsx';
import { ftcScoutTeamUrl, pointsOf, recordOf } from '../../functions/shared/teamStats.js';
import { TEAM_NUMBER } from '../../functions/shared/matches.js';
import { Explain, Record } from './Forecast.jsx';

// A team's season from FTCScout (functions/shared/teamStats.js): win share,
// OPR with its world rank, every event (place, record, OPR) and every match
// played (score, result, partners, opponents). Opening it asks for fresh
// stats when the saved ones are old (the server skips a team it fetched in
// the last half hour). Used on the pit screen and the Scout page.
const STALE = 6 * 3600000;
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (ms) => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
const shortDay = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
const pts = (v) => (v == null ? '–' : Number.isInteger(v) ? String(v) : v.toFixed(1));

export default function TeamStats({ number, api, eventCode = '', onHere }) {
  const [stats, setStats] = useState(undefined); // undefined: loading; null: none saved
  const [state, setState] = useState({ busy: false, text: '' });
  const [all, setAll] = useState(false);
  const asked = useRef(false);
  useEffect(() => api.subscribeTeamStats?.(number, setStats), [api, number]);
  const refresh = async (auto = false) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return auto || setState({ busy: false, text: 'You’re offline. The saved stats are below.' });
    setState({ busy: true, text: '' });
    try {
      const r = await api.refreshTeamStats({ teams: [number] });
      setState({ busy: false, text: r?.missing?.includes(number) ? 'FTCScout doesn’t have this team yet.' : r?.failed?.includes(number) ? r.why || 'FTCScout couldn’t answer. Try again in a bit.' : '' });
    } catch (e) {
      setState({ busy: false, text: e?.message || 'Couldn’t reach FTCScout. Try again in a bit.' });
    }
  };
  // Old or missing: ask once when it opens.
  useEffect(() => {
    if (stats === undefined || asked.current || !api.refreshTeamStats) return;
    if (!stats || Date.now() - (stats.syncedAt || 0) > STALE) {
      asked.current = true;
      refresh(true);
    }
  }, [stats]);

  if (stats === undefined) return <p className="muted small">Loading stats…</p>;
  if (!stats)
    return (
      <div className="ts">
        <p className="muted small">{state.busy ? 'Getting their season from FTCScout…' : state.text || 'No stats yet.'}</p>
        {!state.busy && (
          <button className="btn" onClick={() => refresh()}>
            <Icon name="repeat" size={16} /> Get stats from FTCScout
          </button>
        )}
      </div>
    );

  const rec = recordOf(stats);
  const here = eventCode ? recordOf(stats, { event: eventCode }) : null;
  const pt = pointsOf(stats);
  const q = stats.quick || {};
  const played = [...(stats.matches || [])].filter((m) => m.result).reverse();
  const shown = all ? played : played.slice(0, 8);
  return (
    <div className="ts">
      <div className="ts-tiles">
        <div className="ts-tile big">
          <span className="ts-k">Won this season</span>
          <span className="ts-v mono">{rec ? `${rec.pct}%` : '–'}</span>
          <span className="ts-s">
            {rec ? (
              <>
                <Record w={rec.w} l={rec.l} t={rec.t} /> in {rec.played}
              </>
            ) : (
              'No matches yet'
            )}
          </span>
        </div>
        <div className="ts-tile big">
          <span className="ts-k">OPR</span>
          <span className="ts-v mono">{pts(q.tot?.value)}</span>
          <span className="ts-s">{q.tot?.rank ? `#${q.tot.rank} in the world` : 'Not ranked yet'}</span>
        </div>
        <div className="ts-tile">
          <span className="ts-k">Auto</span>
          <span className="ts-v mono">{pts(q.auto?.value)}</span>
          <span className="ts-s mono">{q.auto?.rank ? `#${q.auto.rank}` : ''}</span>
        </div>
        <div className="ts-tile">
          <span className="ts-k">Teleop</span>
          <span className="ts-v mono">{pts(q.dc?.value)}</span>
          <span className="ts-s mono">{q.dc?.rank ? `#${q.dc.rank}` : ''}</span>
        </div>
        <div className="ts-tile">
          <span className="ts-k">Alliance avg</span>
          <span className="ts-v mono">{pt ? pt.for : '–'}</span>
          <span className="ts-s mono">{pt ? `vs ${pt.against} · best ${pt.high}` : ''}</span>
        </div>
        {here && (
          <div className="ts-tile">
            <span className="ts-k">Won here</span>
            <span className="ts-v mono">{here.pct}%</span>
            <span className="ts-s">
              <Record w={here.w} l={here.l} t={here.t} />
            </span>
          </div>
        )}
      </div>
      <p className="muted small">OPR: about how many points they add to an alliance, from their scores. Won: the share of matches their alliance won (a tie counts as half). W-L-T: wins, losses, ties.</p>
      <Explain topics={['won', 'record', 'opr', 'rank', 'updates']} />

      {(stats.events || []).length > 0 && (
        <section className="ts-sec">
          <h3>Events this season</h3>
          <ul className="ts-events">
            {stats.events.map((e) => (
              <li key={e.code} className={e.code === eventCode ? 'here' : ''}>
                <span className="ts-ev-main">
                  <span className="ts-ev-name">{e.name}</span>
                  <span className="muted small">
                    {shortDay(e.start)}
                    {e.code === eventCode ? ' · this event' : ''}
                  </span>
                </span>
                {e.rank ? (
                  <span className="ts-ev-stats mono">
                    <b>#{e.rank}</b> <Record w={e.wins} l={e.losses} t={e.ties} />
                    <span className="muted"> · OPR {pts(e.opr?.tot)}</span>
                  </span>
                ) : (
                  <span className="muted small">Not played yet</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {played.length > 0 && (
        <section className="ts-sec">
          <h3>Past matches</h3>
          <ul className="ts-matches">
            {shown.map((m, i) => (
              <li key={`${m.event}-${m.label}-${i}`}>
                <span className={`ts-res ${m.result}`} title={{ W: 'Won', L: 'Lost', T: 'Tie' }[m.result]}>
                  {m.result}
                </span>
                <span className="ts-m-main">
                  <span className="mono">
                    {m.event} {m.label}
                    {m.time ? <span className="muted"> · {day(m.time)}</span> : null}
                  </span>
                  <span className="muted small">
                    {m.partners.length ? `with ${m.partners.join(', ')}` : 'solo'} · vs {m.opponents.join(', ')}
                  </span>
                </span>
                <span className={`ts-score mono ${m.alliance}`}>
                  <b>{m.ours}</b>–{m.theirs}
                </span>
              </li>
            ))}
          </ul>
          {played.length > shown.length && (
            <button className="text-btn" onClick={() => setAll(true)}>
              Show all {played.length}
            </button>
          )}
        </section>
      )}

      {onHere && (
        <button className="btn" onClick={onHere}>
          <Icon name="trophy" size={16} /> {number === TEAM_NUMBER ? 'Our' : 'Their'} matches at this event
        </button>
      )}
      <p className="ts-foot muted small">
        <span>
          Stats from{' '}
          <a href={ftcScoutTeamUrl(number)} target="_blank" rel="noreferrer">
            FTCScout
          </a>
          {stats.syncedAt ? `, updated ${Date.now() - stats.syncedAt > 20 * 3600000 ? day(stats.syncedAt) : clock(stats.syncedAt)}` : ''}.
        </span>
        <button className="text-btn" onClick={() => refresh()} disabled={state.busy}>
          <Icon name="repeat" size={14} /> {state.busy ? 'Updating…' : 'Update'}
        </button>
      </p>
      {state.text && (
        <p className="pm-sync-note warn" role="status">
          {state.text}
        </p>
      )}
    </div>
  );
}
