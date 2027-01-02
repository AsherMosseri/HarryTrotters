import { useEffect, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { CloseIcon, Overlay } from '../common.jsx';
import { useEscape, isTouch } from '../../util.js';
import { teamNumberOf } from '../../../functions/shared/scout.js';

// Small pieces the Scout pages share (Scout.jsx, and Scout 2.0 in Scout2.jsx).

export const fmt = (v) => (v == null ? '–' : v.toFixed(1));

// The 1 to 5 score as a small bar and a number.
export function ScoreBadge({ value, label }) {
  const pct = value == null ? 0 : Math.round((value / 5) * 100);
  return (
    <span className={`sc-score${value == null ? ' none' : value >= 3.8 ? ' high' : value < 2.6 ? ' low' : ''}`} title={label || 'Our balanced score, 1 to 5'}>
      <span className="sc-score-n mono">{fmt(value)}</span>
      <span className="sc-score-bar" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function useScout(api) {
  const [teams, setTeams] = useState([]);
  const [entries, setEntries] = useState([]);
  const [picks, setPicks] = useState({});
  useEffect(() => api.subscribeScoutTeams(setTeams), [api]);
  useEffect(() => api.subscribeScoutEntries(setEntries), [api]);
  useEffect(() => api.subscribeScoutPicks(setPicks), [api]);
  return { teams, entries, picks };
}

// Team management: set the event, pull the teams and rankings from FTC Events.
export function PullBar({ settings, isManager, event, api, hasTeams }) {
  const [state, setState] = useState({ busy: '', text: '', tone: '' });
  const [code, setCode] = useState(event);
  useEffect(() => setCode(event), [event]);
  const saveCode = () => {
    const c = code.trim().toUpperCase();
    if (c !== event) api.saveSettings({ compEvent: { ...(settings.compEvent || {}), code: c, tz: '' } });
  };
  const run = async (only) => {
    if (!event) return setState({ busy: '', text: 'Type the event code first.', tone: 'warn' });
    if (typeof navigator !== 'undefined' && navigator.onLine === false)
      return setState({ busy: '', text: 'You’re offline. Add the teams by hand for now.', tone: 'warn' });
    setState({ busy: only || 'all', text: '', tone: '' });
    try {
      const r = await api.ftcEvents({ action: 'scout', event, ...(only ? { only } : {}) });
      if (r?.notSetUp)
        setState({ busy: '', text: 'FTC Events isn’t connected yet: it needs the team’s API key, which Asher is setting up. Add the teams by hand for now.', tone: 'warn' });
      else if (r?.error) setState({ busy: '', text: r.error, tone: 'bad' });
      else
        setState({
          busy: '',
          text: `${r.teams} ${r.teams === 1 ? 'team' : 'teams'}${r.added ? ` (${r.added} new)` : ''}, ${r.ranked ? `${r.ranked} ranked` : 'no rankings yet'}.${r.note ? ` ${r.note}` : ''}`,
          tone: 'good',
        });
    } catch (e) {
      setState({ busy: '', text: e?.message || 'Couldn’t reach FTC Events. Add the teams by hand for now.', tone: 'bad' });
    }
  };
  const synced = settings.scoutSyncedAt;
  if (!isManager)
    return synced ? (
      <p className="muted small sc-pull-note kb-fold">
        Teams and rankings last pulled <span className="mono">{clock(synced)}</span>. Team management refreshes them.
      </p>
    ) : null;
  return (
    <div className="sc-pull kb-fold">
      {!event && (
        <label className="mf-field small sc-code">
          <span>Event code</span>
          <input className="input mono" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} onBlur={saveCode} placeholder="USNYNYQ1" maxLength={20} />
        </label>
      )}
      <button className="btn" onClick={() => run('')} disabled={!!state.busy}>
        <Icon name="signal" size={16} /> {state.busy === 'all' ? 'Pulling…' : hasTeams ? 'Pull teams again' : 'Pull teams and rankings'}
      </button>
      {hasTeams && (
        <button className="btn" onClick={() => run('rankings')} disabled={!!state.busy}>
          <Icon name="repeat" size={16} /> {state.busy === 'rankings' ? 'Refreshing…' : 'Refresh rankings'}
        </button>
      )}
      {synced && !state.text && (
        <span className="muted small">
          Last pulled <span className="mono">{clock(synced)}</span>
        </span>
      )}
      {state.text && (
        <p className={`pm-sync-note sc-pull-msg ${state.tone}`} role="status">
          {state.text}
        </p>
      )}
    </div>
  );
}

// first: a number to start from. onAdded(number), after it's added.
export function AddTeam({ teams, event, api, onClose, className = '', first = '', onAdded = null }) {
  const [number, setNumber] = useState(String(first));
  const [name, setName] = useState('');
  useEscape(onClose);
  const n = teamNumberOf(number);
  const have = teams.some((t) => t.number === n);
  const save = () => {
    if (!n || have) return;
    api.saveScoutTeam({ number: n, name: name.trim().slice(0, 80), event, source: 'typed', ...(name.trim() ? { nameHand: true } : {}) });
    onClose();
    onAdded?.(n);
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className={`dialog sc-add ${className}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Add a team">
          <div className="panel-head">
            <h2>Add a team</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <label className="mf-field">
            <span>Team number</span>
            <input className="input mono" value={number} onChange={(e) => setNumber(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))} inputMode="numeric" placeholder="12345" autoFocus={!isTouch} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </label>
          <label className="mf-field">
            <span>Name (optional)</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Team name" onKeyDown={(e) => e.key === 'Enter' && save()} />
          </label>
          {have && <p className="form-error">That team is already on the list.</p>}
          <div className="sc-dialog-btns">
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" onClick={save} disabled={!n || have}>
              Add team
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

