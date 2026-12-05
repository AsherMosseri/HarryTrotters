import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../common.jsx';
import { Icon } from './icons.jsx';
import { PitGuess } from '../Life.jsx';
import Debrief from './Debrief.jsx';
import PinnedChecklists from '../PinnedChecklists.jsx';
import { BatteryStrip } from '../Batteries.jsx';
import { QUEUE_CHECKLIST, STARTER_CHECKLISTS, isQueueChecklist, starterItems } from '../../checklists.js';
import { shownItems } from '../../../functions/shared/checklists.js';
import { compDates, compStatus } from '../../competitions.js';
import { teamDay } from '../../../functions/shared/coins.js';
import { rolesFromTeam } from '../../driveRoles.js';
import {
  MATCH_WINDOW,
  QUEUE_LEAD,
  TEAM_TZ,
  eventMatches,
  matchToScore,
  nextMatch,
  queueTime,
  roundKey,
  sortMatches,
  typedMatch,
  compModeNow,
  delayOf,
  delayWords,
  MAX_DELAY,
  behindBy,
  onFieldOf,
  scheduledTime,
  zonedMs,
  LEAVE_STEPS,
  leaveEstimate,
  leaveMins,
} from '../../../functions/shared/matches.js';

// Today on competition day: a pit screen for the drive team. The next match
// (alliance, partners, countdown), the "before queueing" checklist with its
// own countdown, the batteries (which one is in the robot, which are
// charged; the first checklist line is the battery), the drive team, quick
// score entry into the match log, and our schedule. Team management types the schedule in (or pulls it from FTC
// Events) and sets things up at the bottom. Everything works offline: reads
// come from the offline cache and writes go through when the Wi-Fi is back.

const first = (name = '') => name.split(' ')[0];
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// 7:05, 1:02:09
function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
// "HH:MM" on the team's clock, for the edit form.
const hhmm = (ms) =>
  ms ? new Intl.DateTimeFormat('en-GB', { timeZone: TEAM_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms) : '';

function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

const ROLES = [
  ['drivers.0', 'Driver 1'],
  ['drivers.1', 'Driver 2'],
  ['coach', 'Drive coach'],
  ['human', 'Human player'],
  ['media', 'Media'],
];
const roleName = (team, key) => (key.startsWith('drivers.') ? team?.drivers?.[Number(key.split('.')[1])] : team?.[key]) || '';

function Alliance({ color, big }) {
  if (!color) return null;
  return <span className={`pm-alliance ${color}${big ? ' big' : ''}`}>{color === 'red' ? 'Red' : 'Blue'}</span>;
}

// ---------- The queue countdown and the "before queueing" checklist (D2) ----------
function QueueCard({ list, next, lead, now, actor, api, onAddList }) {
  const hand = list?.queue || null;
  const key = roundKey(next, hand);
  const at = queueTime(next, lead, hand);
  const byHand = !!(hand?.at && hand.round === key);
  const left = at ? at - now : null;
  const tone = left == null ? 'idle' : left <= 0 ? 'now' : left <= 2 * 60000 ? 'soon' : 'calm';
  // In the order the Checklists tab shows them (sections included).
  const items = list ? shownItems(list) : [];
  const isDone = (i) => i.done && i.doneRound === key;
  const done = items.filter(isDone).length;
  const start = (mins) => api.setChecklistQueue(list, { round: next ? next.id : `hand-${now}`, at: now + mins * 60000, by: actor.name });

  return (
    <section className="today-sec pit-sec">
      <div className="sec-head">
        <h2>Before queueing</h2>
        {list && (
          <span className="mono pm-count">
            {done}/{items.length}
          </span>
        )}
      </div>
      <div className={`qt qt-${tone}`} role="timer" aria-live="off">
        <div className="qt-main">
          <span className="qt-label">{tone === 'now' ? 'Queue now' : tone === 'idle' ? 'Queue timer' : 'Queue in'}</span>
          <span className="qt-num mono">{tone === 'idle' ? '—' : tone === 'now' ? countdown(-left) : countdown(left)}</span>
          <span className="qt-sub">
            {tone === 'idle'
              ? 'No match time to count from. Start it by hand.'
              : tone === 'now'
                ? `${byHand ? 'Called' : 'Time to go'} ${countdown(-left)} ago${next ? ` · ${next.label} at ${clock(next.time)}` : ''}`
                : byHand
                  ? `Started by ${first(hand.by)} · ${clock(at)}`
                  : `${clock(at)} · ${lead} min before ${next.label}`}
          </span>
        </div>
        {list && (
          <div className="qt-actions">
            <span className="qt-hint">By hand</span>
            {[5, 10, 15].map((m) => (
              <button key={m} className="qt-btn" onClick={() => start(m)} aria-label={`Queue in ${m} minutes`}>
                <span className="mono">{m}</span> min
              </button>
            ))}
            {byHand && next && (
              <button className="qt-btn ghost" onClick={() => api.setChecklistQueue(list, null)}>
                Use match time
              </button>
            )}
          </div>
        )}
      </div>
      {list ? (
        <ul className="qc-list">
          {items.map((i) => {
            const on = isDone(i);
            return (
              <li key={i.id}>
                <button className={`qc-item${on ? ' on' : ''}`} aria-pressed={on} onClick={() => api.tickQueueItem(list, i, !on, key)}>
                  <span className="qc-box" aria-hidden="true">
                    {on && <Icon name="check" size={22} />}
                  </span>
                  <span className="qc-text">{i.text}</span>
                  {on && i.doneBy && <span className="qc-by">{first(i.doneBy)}</span>}
                </button>
              </li>
            );
          })}
          {items.length === 0 && <p className="today-empty">The list is empty. Add items on the Checklists tab.</p>}
        </ul>
      ) : (
        <div className="pm-empty">
          <p>There’s no “{QUEUE_CHECKLIST}” checklist yet.</p>
          <button className="btn primary" onClick={onAddList}>
            <Icon name="plus" size={16} /> Add it
          </button>
        </div>
      )}
      {list && done === items.length && items.length > 0 && <p className="qc-ready">Ready to queue.</p>}
    </section>
  );
}

// ---------- Quick score entry ----------
const PERIODS = [
  ['auto', 'Auto'],
  ['teleop', 'TeleOp'],
  ['endgame', 'Endgame'],
];
function ScorePad({ matches, now, driveTeam, api }) {
  const sorted = sortMatches(matches).filter((m) => m.time);
  const started = sorted.filter((m) => m.time <= now);
  const suggested = matchToScore(matches, now) || started.at(-1) || nextMatch(matches, now);
  // A match picked in the list, or just saved, stays up for a while; then the
  // pad goes back to the match most likely to need a score.
  const [picked, setPicked] = useState(null); // { id, until }
  const match = (picked && picked.until > now && sorted.find((m) => m.id === picked.id)) || suggested;
  const [vals, setVals] = useState({ auto: '', teleop: '', endgame: '' });
  const [result, setResult] = useState('');
  const [field, setField] = useState('auto');
  const [saved, setSaved] = useState('');
  // The optional "what went wrong?" step after a score is saved (D4); asked
  // once per match on this screen, and never in the way of saving.
  const [debrief, setDebrief] = useState(null);
  const debriefed = useRef(new Set());
  // Load what's saved when the match changes.
  const loadedFor = useRef(null);
  useEffect(() => {
    if (!match || loadedFor.current === match.id) return;
    loadedFor.current = match.id;
    const o = match.ours;
    setVals({ auto: o ? String(o.auto ?? '') : '', teleop: o ? String(o.teleop ?? '') : '', endgame: o ? String(o.endgame ?? '') : '' });
    setResult(match.result || '');
    setField('auto');
  }, [match]);

  if (!sorted.length) return null;
  const n = (k) => parseInt(vals[k], 10) || 0;
  const total = n('auto') + n('teleop') + n('endgame');
  const press = (key) => {
    setSaved('');
    if (key === 'back') return setVals((v) => ({ ...v, [field]: v[field].slice(0, -1) }));
    if (key === 'next') return setField(PERIODS[(PERIODS.findIndex(([k]) => k === field) + 1) % 3][0]);
    setVals((v) => {
      const cur = v[field] === '0' ? '' : v[field];
      return cur.length >= 3 ? v : { ...v, [field]: cur + key };
    });
  };
  const save = () => {
    api.logMatchScore(match, {
      auto: n('auto'),
      teleop: n('teleop'),
      endgame: n('endgame'),
      result,
      drivers: (driveTeam?.drivers || []).filter(Boolean),
      // Who drove, operated, coached and was human player (the match log's Drive team).
      roles: rolesFromTeam(driveTeam || {}),
    });
    setPicked({ id: match.id, until: Date.now() + 5 * 60000 });
    setSaved(`${match.label} saved to the match log.`);
    if (!debriefed.current.has(match.id)) {
      debriefed.current.add(match.id);
      setDebrief({ match, next: sorted.find((m) => m.time > match.time && m.id !== match.id && !m.ours) || null });
    }
  };

  return (
    <section className="today-sec pit-sec">
      <div className="sec-head">
        <h2>Score</h2>
        <label className="pm-pick">
          <select
            className="input"
            aria-label="Match to score"
            value={match?.id || ''}
            onChange={(e) => {
              setPicked({ id: e.target.value, until: Date.now() + 15 * 60000 });
              setSaved('');
            }}
          >
            {sorted.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · {clock(m.time)}
                {m.ours ? ' · scored' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="sp">
        <div className="sp-fields">
          {PERIODS.map(([k, label]) => (
            <button key={k} className={`sp-field${field === k ? ' on' : ''}`} onClick={() => setField(k)} aria-pressed={field === k}>
              <span className="sp-label">
                <i className={`sw sw-${k}`} /> {label}
              </span>
              <span className="sp-val mono">{vals[k] || '0'}</span>
            </button>
          ))}
          <div className="sp-field total">
            <span className="sp-label">Total</span>
            <span className="sp-val mono">{total}</span>
          </div>
        </div>
        <div className="sp-pad" role="group" aria-label={`Number pad for ${PERIODS.find(([k]) => k === field)[1]}`}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'next'].map((k) => (
            <button key={k} className={`sp-key${k.length > 1 ? ' fn' : ''}`} onClick={() => press(k)} aria-label={k === 'back' ? 'Erase a digit' : k === 'next' ? 'Next box' : k}>
              {k === 'back' ? <Icon name="backspace" size={24} /> : k === 'next' ? 'Next' : <span className="mono">{k}</span>}
            </button>
          ))}
        </div>
        <div className="sp-foot">
          <div className="segmented sp-result" role="radiogroup" aria-label="Result">
            {[
              ['win', 'Win'],
              ['loss', 'Loss'],
              ['tie', 'Tie'],
            ].map(([id, label]) => (
              <button
                key={id}
                role="radio"
                aria-checked={result === id}
                className={`plain-seg res-${id}${result === id ? ' on' : ''}`}
                onClick={() => {
                  setResult(result === id ? '' : id);
                  setSaved('');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button className="btn primary sp-save" onClick={save} disabled={!match}>
            {match?.ours ? `Update ${match.label}` : `Save ${match?.label || ''}`}
          </button>
        </div>
        {saved ? (
          <p className="sp-saved" role="status">
            <Icon name="check" size={16} /> {saved}
          </p>
        ) : (
          match?.score && (
            <p className="sp-note">
              Official: <span className="mono">Red {match.score.red} · Blue {match.score.blue}</span>
            </p>
          )
        )}
      </div>
      {debrief && <Debrief match={debrief.match} next={debrief.next} api={api} onClose={() => setDebrief(null)} />}
    </section>
  );
}

// ---------- Running behind (team management) ----------
// Say which qualification match is on the field right now and the app works
// out how far behind that is (from FTC Events' schedule, or estimated from
// ours); or type hours and minutes by hand. Every match not played yet moves
// later by it, for everyone, until it's changed or the day ends.
const HOW = { schedule: 'From the FTC Events schedule.', ours: 'From our schedule.', estimate: 'Estimated from our matches.' };
function DelayForm({ delay, field, matches, settings, api, onDone }) {
  const [mode, setMode] = useState('field');
  const [n, setN] = useState(field ? String(field + 1) : '');
  const [typed, setTyped] = useState(null); // a scheduled time typed over the one found
  const [h, setH] = useState(delay ? String(Math.floor(delay / 60)) : '');
  const [m, setM] = useState(delay ? String(delay % 60) : '');
  const now = useNow(15000);
  const num = (v) => v.replace(/\D/g, '').slice(0, 3);
  const found = scheduledTime(n, matches, settings);
  const sched = typed ? zonedMs(`${teamDay(now)}T${typed}`) : found?.time || null;
  const fieldMins = sched ? behindBy(sched, now) : 0;
  const handMins = Math.min(MAX_DELAY, (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0));
  const save = (e) => {
    e.preventDefault();
    const day = teamDay(Date.now());
    if (mode === 'field') {
      if (!(parseInt(n, 10) > 0) || !sched) return;
      api.saveSettings({ compDelay: { mins: behindBy(sched, Date.now()), day, at: Date.now(), onField: parseInt(n, 10) } });
    } else api.saveSettings({ compDelay: handMins > 0 || field ? { mins: handMins, day, at: Date.now(), ...(field ? { onField: field } : {}) } : null });
    onDone();
  };
  const step = (d) => (setTyped(null), setN((x) => String(Math.max(1, (parseInt(x, 10) || field || 0) + d))));
  return (
    <form className="pm-delay" onSubmit={save}>
      <div className="segmented" role="radiogroup" aria-label="How to say it">
        {[
          ['field', 'Match on the field'],
          ['hand', 'Type the delay'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={mode === id} className={`plain-seg${mode === id ? ' on' : ''}`} onClick={() => setMode(id)}>
            {label}
          </button>
        ))}
      </div>
      {mode === 'field' ? (
        <>
          <span className="mf-label">Which match is on the field right now?</span>
          <div className="pm-onfield">
            <button type="button" className="btn" onClick={() => step(-1)} aria-label="One match earlier">
              −
            </button>
            <label className="pm-onfield-num">
              <span className="mono">Q</span>
              <input className="input mono" inputMode="numeric" value={n} onChange={(e) => (setTyped(null), setN(num(e.target.value)))} placeholder="14" autoFocus aria-label="Match number on the field" />
            </label>
            <button type="button" className="btn" onClick={() => step(1)} aria-label="One match later">
              +
            </button>
          </div>
          {parseInt(n, 10) > 0 && (
            <div className="pm-onfield-sched">
              <label className="mf-field small">
                <span>Q{parseInt(n, 10)} was scheduled for</span>
                <input className="input mono" type="time" value={typed ?? (found ? hhmm(found.time) : '')} onChange={(e) => setTyped(e.target.value || null)} />
              </label>
              <p className="muted small">
                {typed ? 'Typed in.' : found ? HOW[found.how] : 'Not on our schedule. Pull from FTC Events, or type when it was scheduled.'}
              </p>
            </div>
          )}
          {sched && (
            <p className="pm-onfield-says" role="status">
              {fieldMins > 0 ? (
                <>
                  That’s <b>{delayWords(fieldMins)}</b> behind.
                </>
              ) : (
                'That’s on time.'
              )}
            </p>
          )}
        </>
      ) : (
        <>
          <span className="mf-label">How far behind is the field?</span>
          <div className="mf-row">
            <label className="mf-field small">
              <span>Hours</span>
              <input className="input mono" inputMode="numeric" value={h} onChange={(e) => setH(num(e.target.value).slice(0, 2))} placeholder="0" aria-label="Hours behind" />
            </label>
            <label className="mf-field small">
              <span>Minutes</span>
              <input className="input mono" inputMode="numeric" value={m} onChange={(e) => setM(num(e.target.value).slice(0, 2))} placeholder="0" aria-label="Minutes behind" />
            </label>
          </div>
          <div className="pm-delay-quick" aria-label="Quick picks">
            {[10, 15, 30, 45, 60, 90].map((q) => (
              <button key={q} type="button" className={`chip${handMins === q ? ' on' : ''}`} onClick={() => (setH(String(Math.floor(q / 60))), setM(String(q % 60)))}>
                {delayWords(q)}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="muted small">Every match we haven’t played yet moves later by this, for everyone: the countdowns, the schedule and the queue alerts. Our matches before the one on the field count as done. It clears itself at the end of the day.</p>
      <div className="pm-delay-acts">
        {(delay > 0 || field > 0) && (
          <button type="button" className="btn" onClick={() => (api.saveSettings({ compDelay: null }), onDone())}>
            Back on time
          </button>
        )}
        <span className="grow" />
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        {mode === 'field' ? (
          <button type="submit" className="btn primary" disabled={!(parseInt(n, 10) > 0) || !sched}>
            {sched ? `Save · ${fieldMins ? `${delayWords(fieldMins)} behind` : 'on time'}` : 'Save'}
          </button>
        ) : (
          <button type="submit" className="btn primary" disabled={!handMins && !delay}>
            {handMins ? `Save · ${delayWords(handMins)} behind` : 'Save'}
          </button>
        )}
      </div>
    </form>
  );
}

// ---------- When we leave ----------
// Everyone sees the estimate; team management changes the minutes each part
// takes, whether we're in the playoffs, and when the matches end.
const ENDS = { schedule: 'the event’s last match (FTC Events)', ours: 'our last match', typed: 'typed in' };
const about = (ms) => clock(Math.round(ms / (5 * 60000)) * 5 * 60000);
function LeaveCard({ matches, settings, now, isManager, api }) {
  const [editing, setEditing] = useState(false);
  const today = teamDay(now);
  const est = leaveEstimate({ matches, settings, today });
  return (
    <section className="today-sec pit-sec pm-leave">
      <div className="sec-head">
        <h2>Heading home</h2>
        {isManager && !editing && (
          <button className="text-btn" onClick={() => setEditing(true)}>
            <Icon name="edit" size={16} /> Change
          </button>
        )}
      </div>
      {editing ? (
        <LeaveForm settings={settings} today={today} api={api} onDone={() => setEditing(false)} />
      ) : est ? (
        <>
          <p className="pm-leave-at">
            <span className="pm-cd-label">Leaving about</span> <span className="mono">{about(est.playoffs === 'maybe' ? est.leaveWithout : est.leave)}</span>
          </p>
          {est.playoffs === 'maybe' && (
            <p className="pm-leave-or">
              or about <b className="mono">{about(est.leave)}</b> if we make the playoffs
            </p>
          )}
          <ol className="pm-leave-steps">
            <li>
              <span>Matches end</span>
              <span className="muted small">{ENDS[est.how]}</span>
              <span className="mono">{clock(est.qualsEnd)}</span>
            </li>
            {/* Not sure about the playoffs: the times go without them, and
                the playoffs line says what they'd add. */}
            {est.steps.map((x, i) => {
              const maybe = est.playoffs === 'maybe';
              const po = est.steps.find((y) => y.id === 'playoffs');
              const skip = maybe && po && i > est.steps.indexOf(po) ? po.mins * 60000 : 0;
              return (
                <li key={x.id} className={maybe && x.id === 'playoffs' ? 'pm-leave-if' : ''}>
                  <span>{maybe && x.id === 'playoffs' ? 'Playoffs, if we’re in' : x.label}</span>
                  <span className="muted small">{x.mins} min</span>
                  <span className="mono">{maybe && x.id === 'playoffs' ? `+${x.mins}m` : clock(x.at - skip)}</span>
                </li>
              );
            })}
          </ol>
          {est.how === 'ours' && <p className="muted small">Other teams’ matches can run after our last one. Pull from FTC Events for the event’s last match.</p>}
        </>
      ) : (
        <p className="today-empty">Add our matches or pull them from FTC Events to see when we’ll leave.</p>
      )}
    </section>
  );
}
function LeaveForm({ settings, today, api, onDone }) {
  const leave = settings.compLeave || {};
  const [mins, setMins] = useState(() => Object.fromEntries(LEAVE_STEPS.map(([id]) => [id, String(leaveMins(settings, id))])));
  const [playoffs, setPlayoffs] = useState(leave.inPlayoffs === 'yes' || leave.inPlayoffs === 'no' ? leave.inPlayoffs : 'auto');
  const [end, setEnd] = useState(leave.qualsEnd?.day === today ? leave.qualsEnd.time || '' : '');
  const save = (e) => {
    e.preventDefault();
    const next = { inPlayoffs: playoffs, qualsEnd: end ? { day: today, time: end } : null };
    for (const [id, , def] of LEAVE_STEPS) {
      const v = parseInt(mins[id], 10);
      next[id] = Number.isFinite(v) && v >= 0 ? Math.min(600, v) : def;
    }
    api.saveSettings({ compLeave: next });
    onDone();
  };
  return (
    <form className="pm-delay" onSubmit={save}>
      <span className="mf-label">Are we in the playoffs?</span>
      <div className="segmented" role="radiogroup" aria-label="Are we in the playoffs?">
        {[
          ['auto', 'Not sure yet'],
          ['yes', 'Yes'],
          ['no', 'No'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={playoffs === id} className={`plain-seg${playoffs === id ? ' on' : ''}`} onClick={() => setPlayoffs(id)}>
            {label}
          </button>
        ))}
      </div>
      <span className="mf-label">How long each part takes (minutes)</span>
      <div className="pm-leave-mins">
        {LEAVE_STEPS.map(([id, label]) => (
          <label key={id} className="mf-field">
            <span>{label}</span>
            <input className="input mono" inputMode="numeric" value={mins[id]} onChange={(e) => setMins((x) => ({ ...x, [id]: e.target.value.replace(/\D/g, '').slice(0, 3) }))} />
          </label>
        ))}
      </div>
      <div className="pm-onfield-sched">
        <label className="mf-field small">
          <span>Matches end at (optional)</span>
          <input className="input mono" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <p className="muted small">Leave it empty to use the schedule and the delay. A time typed here is for today only.</p>
      </div>
      <div className="pm-delay-acts">
        <span className="grow" />
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn primary">
          Save
        </button>
      </div>
    </form>
  );
}

// ---------- The team's matches ----------
function MatchForm({ match, event, onSave, onDelete, onCancel }) {
  const [f, setF] = useState(() => ({
    level: match?.level || 'qual',
    number: match ? String(match.level === 'playoff' ? Math.floor(match.number / 10) || match.number : match.number) : '',
    time: hhmm(match?.was || match?.time),
    alliance: match?.alliance || '',
    partners: (match?.partners || []).join(', '),
    opponents: (match?.opponents || []).join(', '),
  }));
  const [sure, setSure] = useState(false);
  const num = useRef(null);
  useEffect(() => {
    if (!match) num.current?.focus();
  }, [match]);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const day = match?.time ? teamDay(match.was || match.time) : teamDay(Date.now());
  const submit = (e) => {
    e.preventDefault();
    if (!(parseInt(f.number, 10) > 0)) return;
    const m = typedMatch({ event: event || match?.event, ...f, date: day });
    onSave(m, match?.id);
    if (!match) {
      // Ready for the next one: same alliance cleared, number one up.
      setF((x) => ({ ...x, number: '', partners: '', opponents: '', alliance: '' }));
      num.current?.focus();
    }
  };
  return (
    <form className="mf" onSubmit={submit}>
      <div className="mf-row">
        <div className="segmented" role="radiogroup" aria-label="Kind of match">
          {[
            ['qual', 'Qual'],
            ['playoff', 'Playoff'],
          ].map(([id, label]) => (
            <button type="button" key={id} role="radio" aria-checked={f.level === id} className={`plain-seg${f.level === id ? ' on' : ''}`} onClick={() => set({ level: id })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mf-row">
        <label className="mf-field small">
          <span>Match</span>
          <input ref={num} className="input mono" inputMode="numeric" pattern="[0-9]*" value={f.number} onChange={(e) => set({ number: e.target.value.replace(/\D/g, '') })} placeholder="12" required />
        </label>
        <label className="mf-field">
          <span>Time</span>
          <input className="input mono" type="time" value={f.time} onChange={(e) => set({ time: e.target.value })} />
        </label>
      </div>
      <div className="mf-row">
        <span className="mf-label">Alliance</span>
        <div className="mf-alliance">
          {['red', 'blue'].map((c) => (
            <button type="button" key={c} className={`mf-color ${c}${f.alliance === c ? ' on' : ''}`} aria-pressed={f.alliance === c} onClick={() => set({ alliance: f.alliance === c ? '' : c })}>
              {c === 'red' ? 'Red' : 'Blue'}
            </button>
          ))}
        </div>
      </div>
      <div className="mf-row">
        <label className="mf-field">
          <span>Partner</span>
          <input className="input mono" inputMode="numeric" value={f.partners} onChange={(e) => set({ partners: e.target.value })} placeholder="Team number" />
        </label>
        <label className="mf-field">
          <span>Against</span>
          <input className="input mono" inputMode="numeric" value={f.opponents} onChange={(e) => set({ opponents: e.target.value })} placeholder="1234, 5678" />
        </label>
      </div>
      <div className="row gap mf-actions">
        {onDelete &&
          (sure ? (
            <button type="button" className="btn danger" onClick={onDelete}>
              Delete {match.label}
            </button>
          ) : (
            <button type="button" className="link-btn danger" onClick={() => setSure(true)}>
              Delete
            </button>
          ))}
        <span className="spacer" />
        <button type="button" className="btn ghost" onClick={onCancel}>
          {match ? 'Cancel' : 'Done'}
        </button>
        <button className="btn primary" disabled={!(parseInt(f.number, 10) > 0)}>
          {match ? 'Save' : `Add ${f.level === 'qual' ? 'Q' : 'P'}${f.number || ''}`}
        </button>
      </div>
    </form>
  );
}

function Schedule({ matches, next, now, isManager, event, delay, field, settings, api, onSync }) {
  const [editing, setEditing] = useState(null); // 'new', 'delay' or a match id
  const sorted = sortMatches(matches);
  const Row = isManager ? 'button' : 'div';
  return (
    <section className="today-sec pit-sec">
      <div className="sec-head">
        <h2>Our matches</h2>
        {isManager && editing !== 'new' && editing !== 'delay' && (
          <span className="pm-sched-acts">
            <button className="text-btn" onClick={() => setEditing('delay')}>
              <Icon name="clock" size={16} /> {delay || field ? 'Change delay' : 'Running behind'}
            </button>
            <button className="text-btn" onClick={() => setEditing('new')}>
              <Icon name="plus" size={16} /> Add
            </button>
          </span>
        )}
      </div>
      {(delay > 0 || field > 0) && editing !== 'delay' && (
        <p className="pm-sync-note warn pm-delay-note" role="status">
          {field > 0 && (
            <>
              The field is on <b className="mono">Q{field}</b>
              {settings.compDelay?.at ? ` (as of ${clock(settings.compDelay.at)})` : ''}.{' '}
            </>
          )}
          {delay > 0 ? (
            <>
              Running <b>{delayWords(delay)}</b> behind. The times below are the new times; the schedule’s time is crossed out.
            </>
          ) : (
            'Running on time.'
          )}
        </p>
      )}
      {isManager && editing === 'delay' && <DelayForm delay={delay} field={field} matches={matches} settings={settings} api={api} onDone={() => setEditing(null)} />}
      {isManager && editing === 'new' && (
        <MatchForm event={event} onSave={(m) => api.saveMatch(m)} onCancel={() => setEditing(null)} />
      )}
      {sorted.length ? (
        <ul className="pm-sched">
          {sorted.map((m) =>
            editing === m.id ? (
              <li key={m.id}>
                <MatchForm
                  match={m}
                  event={event}
                  onSave={(nm, oldId) => {
                    api.saveMatch(nm, oldId);
                    setEditing(null);
                  }}
                  onDelete={() => {
                    api.deleteMatch(m);
                    setEditing(null);
                  }}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <li key={m.id}>
                <Row
                  className={`pm-row ${m.alliance || 'none'}${next?.id === m.id ? ' next' : ''}${m.done || (m.time && m.time + MATCH_WINDOW < now) ? ' past' : ''}`}
                  {...(isManager ? { onClick: () => setEditing(m.id), title: 'Edit' } : {})}
                >
                  <span className="pm-row-label mono">{m.label}</span>
                  <span className="pm-row-main">
                    <span className="pm-row-time mono">
                      {m.time ? clock(m.time) : 'No time'}
                      {m.was && <s className="pm-row-was"> {clock(m.was)}</s>}
                    </span>
                    <span className="pm-row-teams">
                      {m.partners?.length ? `with ${m.partners.join(', ')}` : ''}
                      {m.opponents?.length ? ` · vs ${m.opponents.join(', ')}` : ''}
                    </span>
                  </span>
                  {m.ours ? (
                    <span className={`pm-row-score mono ${m.result || ''}`}>
                      {m.ours.total}
                      {m.result && <small>{m.result === 'win' ? 'W' : m.result === 'loss' ? 'L' : 'T'}</small>}
                    </span>
                  ) : next?.id === m.id ? (
                    <span className="pm-row-tag">Next</span>
                  ) : null}
                </Row>
              </li>
            ),
          )}
        </ul>
      ) : (
        <p className="today-empty">
          {isManager ? 'No matches yet. Add them as the schedule comes out, or pull them from FTC Events below.' : 'No matches yet. Team management adds them when the schedule is out.'}
        </p>
      )}
      {isManager && onSync}
    </section>
  );
}

// ---------- Team management's setup ----------
function Setup({ settings, comp, roster, api }) {
  const event = settings.compEvent || {};
  // Today's competition (Competitions): its event code fills in the event
  // when the saved one is empty or another event's, until it's saved (Use
  // it) or typed over. Nothing is saved without a tap or typing.
  const [touched, setTouched] = useState(false);
  const todays = comp && compStatus(comp, teamDay(Date.now())) === 'today' ? comp : null;
  const fill = !touched && todays?.code && todays.code !== (event.code || '') ? todays : null;
  const [code, setCode] = useState(fill ? fill.code : event.code || '');
  const [name, setName] = useState(fill ? fill.name : event.name || '');
  useEffect(() => {
    setCode(fill ? fill.code : event.code || '');
    setName(fill ? fill.name : event.name || '');
  }, [event.code, event.name, fill?.code, fill?.name]);
  const mode = compModeNow(settings);
  const team = settings.driveTeam || {};
  const lead = Number(settings.queueLead) || QUEUE_LEAD;
  const saveEvent = () => {
    const c = code.trim().toUpperCase();
    if (c !== (event.code || '') || name.trim() !== (event.name || '')) api.saveSettings({ compEvent: { ...event, code: c, name: name.trim() } });
  };
  const setRole = (key, who) => {
    const next = { coach: team.coach || '', drivers: [...(team.drivers || ['', ''])], human: team.human || '', media: team.media || '' };
    if (key.startsWith('drivers.')) next.drivers[Number(key.split('.')[1])] = who;
    else next[key] = who;
    api.saveSettings({ driveTeam: next });
  };
  const autoLabel = comp ? `On ${compDates(comp, 'short')}` : 'On competition days';
  return (
    <section className="today-sec pit-sec pm-setup">
      <div className="sec-head">
        <h2>Competition setup</h2>
      </div>
      <div className="mf-row">
        <span className="mf-label">Competition mode</span>
        <div className="segmented" role="radiogroup" aria-label="Competition mode">
          {[
            ['auto', autoLabel],
            ['on', 'On for a day'],
            ['off', 'Off'],
          ].map(([id, label]) => (
            <button key={id} role="radio" aria-checked={mode === id} className={`plain-seg${mode === id ? ' on' : ''}`} onClick={() => api.saveSettings({ compMode: id, compModeAt: id === 'on' ? Date.now() : 0 })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mf-row">
        <label className="mf-field small">
          <span>Event code</span>
          <input className="input mono" value={code} onChange={(e) => (setTouched(true), setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')))} onBlur={() => touched && saveEvent()} placeholder="USNYNYQ1" maxLength={20} />
        </label>
        <label className="mf-field">
          <span>Event name</span>
          <input className="input" value={name} onChange={(e) => (setTouched(true), setName(e.target.value))} onBlur={() => touched && saveEvent()} placeholder="e.g. NYC Qualifier" maxLength={120} />
        </label>
        {fill && (
          <p className="pm-sync-note pm-fill" role="status">
            <span>Filled in from today’s competition.</span>
            <button className="btn" onClick={saveEvent}>
              Use it
            </button>
          </p>
        )}
      </div>
      <div className="mf-row">
        <label className="mf-field small">
          <span>Queue lead (min)</span>
          <input
            className="input mono"
            type="number"
            min="1"
            max="60"
            inputMode="numeric"
            defaultValue={lead}
            key={lead}
            onBlur={(e) => {
              const v = Math.max(1, Math.min(60, parseInt(e.target.value, 10) || QUEUE_LEAD));
              if (v !== lead) api.saveSettings({ queueLead: v });
            }}
          />
        </label>
      </div>
      <span className="mf-label">Drive team</span>
      <div className="pm-roles">
        {ROLES.map(([key, label]) => (
          <label key={key} className="mf-field">
            <span>{label}</span>
            <select className="input" value={roleName(team, key)} onChange={(e) => setRole(key, e.target.value)}>
              <option value="">Nobody</option>
              {roster.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </section>
  );
}

// Pull the schedule from FTC Events (team management).
function SyncButton({ settings, api }) {
  const [state, setState] = useState({ busy: false, text: '', tone: '' });
  const code = settings.compEvent?.code || '';
  const run = async () => {
    if (!code) return setState({ text: 'Type the event code in Competition setup first.', tone: 'warn' });
    if (typeof navigator !== 'undefined' && navigator.onLine === false)
      return setState({ text: 'You’re offline. Type the matches in for now.', tone: 'warn' });
    setState({ busy: true, text: '', tone: '' });
    try {
      const r = await api.ftcEvents({ action: 'sync', event: code });
      if (r?.notSetUp)
        setState({ text: 'FTC Events isn’t connected yet: it needs the team’s API key, which Asher is setting up. Type the matches in for now.', tone: 'warn' });
      else if (r?.error) setState({ text: r.error, tone: 'bad' });
      else
        setState({
          text: r.count ? `Got ${r.count} ${r.count === 1 ? 'match' : 'matches'} from FTC Events${r.added ? ` (${r.added} new)` : ''}.` : 'FTC Events has no matches for us yet. Try again once the schedule is out.',
          tone: 'good',
        });
    } catch (e) {
      setState({ text: e?.message || 'Couldn’t reach FTC Events. Type the matches in for now.', tone: 'bad' });
    }
  };
  return (
    <div className="pm-sync">
      <button className="btn" onClick={run} disabled={state.busy}>
        <Icon name="signal" size={16} /> {state.busy ? 'Pulling…' : 'Pull from FTC Events'}
      </button>
      {settings.compSyncedAt && !state.text && <span className="muted small">Last pulled {clock(settings.compSyncedAt)}</span>}
      {state.text && (
        <p className={`pm-sync-note ${state.tone}`} role="status">
          {state.text}
        </p>
      )}
    </div>
  );
}

export default function PitScreen({ actor, settings, matches, batteries = [], checklists, pinned = [], roster, competition, api, predictions = [], onPerson, onUsual }) {
  const now = useNow(1000);
  const isManager = !!actor.admin;
  const event = settings.compEvent || {};
  const lead = Number(settings.queueLead) || QUEUE_LEAD;
  const list = useMemo(() => checklists.find(isQueueChecklist) || null, [checklists]);
  // This event's matches (all of them while no event is picked).
  const ours = useMemo(() => eventMatches(matches, event.code), [matches, event.code]);
  const next = nextMatch(ours, now);
  const delay = delayOf(settings, teamDay(now));
  const field = onFieldOf(settings, teamDay(now));
  const toStart = next?.time ? next.time - now : null;
  const team = settings.driveTeam || {};
  const crew = ROLES.map(([key, label]) => [label, roleName(team, key)]).filter(([, n]) => n);
  const rank = settings.compRank;
  const done = ours.filter((m) => m.ours);
  const wins = done.filter((m) => m.result === 'win').length;
  const losses = done.filter((m) => m.result === 'loss').length;
  const ties = done.filter((m) => m.result === 'tie').length;
  const addList = () => {
    const s = STARTER_CHECKLISTS.find(isQueueChecklist);
    api.createChecklist({ title: s.title, items: starterItems(s) });
  };

  return (
    <main className="content today pit-mode">
      <header className={`pit pm-band${next?.alliance ? ` ${next.alliance}` : ''}`}>
        <div className="pit-main">
          <p className="pit-date">
            {new Date(now).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
            <span> · {event.name || event.code || competition?.name || 'Competition'}</span>
          </p>
          {next ? (
            <>
              <div className="pm-next">
                <span className="pm-label mono">{next.label}</span>
                <div className="pm-next-side">
                  <Alliance color={next.alliance} big />
                  <span className="pm-at mono">{next.time ? clock(next.time) : ''}</span>
                  {next.was && <s className="pm-was mono">{clock(next.was)}</s>}
                </div>
              </div>
              <p className="pm-countdown">
                {toStart > 0 ? (
                  <>
                    <span className="pm-cd-label">Match in</span> <span className="mono">{countdown(toStart)}</span>
                  </>
                ) : (
                  <span className="pm-cd-label live">On the field now</span>
                )}
              </p>
              {(next.partners?.length > 0 || next.opponents?.length > 0) && (
                <p className="pm-teams">
                  {next.partners?.length > 0 && (
                    <>
                      With <b className="mono">{next.partners.join(', ')}</b>
                    </>
                  )}
                  {next.opponents?.length > 0 && (
                    <span className="pm-vs">
                      {' '}
                      vs <span className="mono">{next.opponents.join(', ')}</span>
                    </span>
                  )}
                </p>
              )}
            </>
          ) : (
            <h1 className="pit-title">{ours.length ? 'That’s all our matches' : 'Competition mode'}</h1>
          )}
          {(delay > 0 || field > 0) && (
            <p className="pm-behind">
              <Icon name="clock" size={15} /> {field > 0 ? `Field on Q${field} · ` : ''}
              {delay > 0 ? `${delayWords(delay)} behind` : 'on time'}
            </p>
          )}
          <p className="pm-record">
            {done.length > 0 && (
              <span>
                <span className="mono">
                  {wins}-{losses}-{ties}
                </span>{' '}
                W-L-T
              </span>
            )}
            {rank?.rank > 0 && (
              <span>
                Rank{' '}
                <span className="mono">
                  {rank.rank}
                  {rank.of ? ` of ${rank.of}` : ''}
                </span>
              </span>
            )}
          </p>
        </div>
      </header>

      <div className="today-grid pm-grid">
        <div className="today-col">
          <BatteryStrip batteries={batteries} matches={ours} api={api} isManager={isManager} />
          <QueueCard list={list} next={next} lead={lead} now={now} actor={actor} api={api} onAddList={addList} />
          {/* Your pinned checklists (the queue list is already right above). */}
          <PinnedChecklists pinned={pinned} checklists={checklists} matches={matches} settings={settings} api={api} skip={list?.id} />
          <ScorePad matches={ours} now={now} driveTeam={team} api={api} />
          <PitGuess predictions={predictions} next={next} actor={actor} api={api} now={now} />
        </div>
        <div className="today-col side">
          <section className="today-sec pit-sec">
            <div className="sec-head">
              <h2>Drive team</h2>
            </div>
            {crew.length ? (
              <ul className="p-list pm-crew">
                {crew.map(([role, n]) => (
                  <li key={role}>
                    <button className="p-row" onClick={() => onPerson(n)}>
                      <Avatar name={n} size={34} />
                      <span className="grow">
                        <span className="pm-crew-name">{n}</span>
                        <span className="pm-crew-role">{role}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="today-empty">{isManager ? 'Pick the drive team in Competition setup.' : 'Team management hasn’t picked the drive team yet.'}</p>
            )}
          </section>
          <Schedule
            matches={ours}
            next={next}
            now={now}
            isManager={isManager}
            event={event.code}
            delay={delay}
            field={field}
            settings={settings}
            api={api}
            onSync={<SyncButton settings={settings} api={api} />}
          />
          <LeaveCard matches={ours} settings={settings} now={now} isManager={isManager} api={api} />
          {isManager && <Setup settings={settings} comp={competition} roster={roster} api={api} />}
          <button className="text-btn pm-usual" onClick={onUsual}>
            Show the usual Today
          </button>
        </div>
      </div>
    </main>
  );
}
