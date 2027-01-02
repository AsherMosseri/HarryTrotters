import { createContext, memo, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import DayInput from '../DayInput.jsx';
import { WhenSure } from '../Waiting.jsx';
import { Avatar } from '../common.jsx';
import { Icon } from './icons.jsx';
import { Sheet } from '../PhoneChrome.jsx';
import TeamStats from '../TeamStats.jsx';
import { PitGuess } from '../Life.jsx';
import Debrief from './Debrief.jsx';
import PinnedChecklists from '../PinnedChecklists.jsx';
import { BatteryStrip } from '../Batteries.jsx';
import { QUEUE_CHECKLIST, STARTER_CHECKLISTS, isQueueChecklist, starterItems } from '../../checklists.js';
import { shownItems } from '../../../functions/shared/checklists.js';
import { compDates, compStatus } from '../../competitions.js';
import { teamDay } from '../../../functions/shared/coins.js';
import { rolesFromTeam } from '../../driveRoles.js';
import { padBoxes, runPoints } from '../../runLog.js';
import {
  MATCH_WINDOW,
  QUEUE_LEAD,
  TEAM_TZ,
  eventZone,
  zoneDay,
  zoneHhmm,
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
  searchEventMatches,
  withDelay,
  TEAM_NUMBER,
  seasonOf,
} from '../../../functions/shared/matches.js';
import { predictMatch, spreadOf, tipsFor, pctOf, withEventOpr } from '../../../functions/shared/forecast.js';
import { Explain, PartsTable, Record, Tips, WinBar } from '../Forecast.jsx';
import { isTouch } from '../../util.js';

// Today on competition day: a pit screen for the drive team. The next match
// (alliance, partners, countdown), the "before queueing" checklist with its
// own countdown, the batteries (which one is in the robot, which are
// charged; the first checklist line is the battery), the drive team, quick
// score entry into the match log, and our schedule. Team management types the schedule in (or pulls it from FTC
// Events) and sets things up at the bottom. Everything works offline: reads
// come from the offline cache and writes go through when the Wi-Fi is back.

const first = (name = '') => name.split(' ')[0];
// Times on the pit screen are in the event's zone (eventZone): the one FTC
// Events gave for it, else this device's. Typed times are read in the same
// zone, so the form and the list always agree.
const ZoneContext = createContext(undefined);
function deviceZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || TEAM_TZ;
  } catch {
    return TEAM_TZ;
  }
}
const clockIn = (ms, tz) => {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz });
  } catch {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
};
const useZone = () => useContext(ZoneContext) || deviceZone();
// 9:30 AM in the event's zone.
function useClock() {
  const tz = useZone();
  return useCallback((ms) => clockIn(ms, tz), [tz]);
}
// 7:05, 1:02:09
function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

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
  const clock = useClock();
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
  const clock = useClock();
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
    setVals(padBoxes(match.ours));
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
      ...runPoints(vals), // and whether any was typed: only Win tapped isn't 0 points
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
        {!saved && match?.ours?.official && (
          <p className="sp-note">
            <Icon name="check" size={14} /> Filled in from the official score{match.ours.joined ? ' (FTC Events counts endgame in TeleOp)' : ''}. Fix it here if it’s wrong.
          </p>
        )}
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
  const tz = useZone();
  const [mode, setMode] = useState('field');
  const [n, setN] = useState(field ? String(field + 1) : '');
  const [typed, setTyped] = useState(null); // a scheduled time typed over the one found
  const [h, setH] = useState(delay ? String(Math.floor(delay / 60)) : '');
  const [m, setM] = useState(delay ? String(delay % 60) : '');
  const now = useNow(15000);
  const num = (v) => v.replace(/\D/g, '').slice(0, 3);
  const found = scheduledTime(n, matches, settings);
  const sched = typed ? zonedMs(`${zoneDay(now, tz)}T${typed}`, tz) : found?.time || null;
  const fieldMins = sched ? behindBy(sched, now) : 0;
  const handMins = Math.min(MAX_DELAY, (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0));
  const save = (e) => {
    e.preventDefault();
    const day = teamDay(Date.now());
    if (mode === 'field') {
      if (!(parseInt(n, 10) > 0) || !sched) return;
      api.saveSettings({ compDelay: { mins: behindBy(sched, Date.now()), day, at: Date.now(), onField: parseInt(n, 10) } });
      // onField every time, 0 too: the save merges, so one left out would bring
      // back an earlier day's match.
    } else api.saveSettings({ compDelay: handMins > 0 || field ? { mins: handMins, day, at: Date.now(), onField: field || 0 } : null });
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
              <input className="input mono" inputMode="numeric" value={n} onChange={(e) => (setTyped(null), setN(num(e.target.value)))} placeholder="14" autoFocus={!isTouch} aria-label="Match number on the field" />
            </label>
            <button type="button" className="btn" onClick={() => step(1)} aria-label="One match later">
              +
            </button>
          </div>
          {parseInt(n, 10) > 0 && (
            <div className="pm-onfield-sched">
              <label className="mf-field small">
                <span>Q{parseInt(n, 10)} was scheduled for</span>
                <DayInput className="input mono" type="time" value={typed ?? (found ? zoneHhmm(found.time, tz) : '')} onPick={(v) => setTyped(v || null)} />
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

// ---------- Who's in a match, and the whole event ----------
// Places come from FTC Events (the Scout page's teams, refreshed by Pull
// from FTC Events); the event's full schedule from eventMatches/{event}.

// Both alliances of one of our matches: the event's own line when it's
// there, else built from our match (us, partners, opponents).
function sidesOf(match, eventMatch) {
  if (eventMatch?.red?.length || eventMatch?.blue?.length) return { red: eventMatch.red || [], blue: eventMatch.blue || [] };
  const us = [TEAM_NUMBER, ...(match.partners || [])];
  const them = match.opponents || [];
  return match.alliance === 'blue' ? { red: them, blue: us } : { red: us, blue: them };
}
// Our matches as event lines, for before the full schedule is pulled.
const asEventLine = (m) => ({ label: m.label, level: m.level, number: m.number, time: m.time, was: m.was, done: m.done, ...sidesOf(m, null), score: m.score || null });

function TeamLine({ n, info, onTeam }) {
  const us = n === TEAM_NUMBER;
  return (
    <li>
      <button className={`pm-team${us ? ' us' : ''}`} onClick={() => onTeam(n)} title="See their matches">
        <span className="pm-team-rank mono">{info?.rank?.rank ? `#${info.rank.rank}` : '–'}</span>
        <span className="pm-team-main">
          <span className="pm-team-name">
            <b className="mono">{n}</b> {info?.name || (us ? 'Harry Trotters' : '')}
            {us && <span className="pm-us">Us</span>}
          </span>
          <span className="muted small">{info?.rank?.rank ? <RankLine rank={info.rank} /> : 'Not ranked yet'}</span>
        </span>
        <Icon name="chevron" size={16} />
      </button>
    </li>
  );
}

// "4-1-0 W-L-T · 2.5 RP": a team's line in the event's rankings.
function RankLine({ rank, played = false }) {
  const rp = Number.isInteger(rank.rp) ? rank.rp : Math.round((rank.rp || 0) * 100) / 100;
  return (
    <>
      <Record w={rank.wins} l={rank.losses} t={rank.ties} /> · <span className="mono">{rp}</span> RP
      {played ? ` · ${rank.played} played` : ''}
    </>
  );
}

function MatchSheet({ match, eventMatch, teamInfo, isManager, ranksAt, predFor, statsWhy, onEdit, onTeam, onClose }) {
  const clock = useClock();
  const sides = sidesOf(match, eventMatch);
  const score = eventMatch?.score || match.score || null;
  const pred = predFor(sides);
  const side = match.alliance || (sides.red.includes(TEAM_NUMBER) ? 'red' : sides.blue.includes(TEAM_NUMBER) ? 'blue' : '');
  const names = new Map([...teamInfo].map(([n, t]) => [n, t.name || '']));
  const tips = !score && side ? tipsFor(pred, side, { names }) : [];
  return (
    <Sheet title={`${match.label}${match.time ? ` · ${clock(match.time)}` : ''}`} onClose={onClose} className="pm-sheet">
      {match.was && <p className="muted small">Scheduled for {clock(match.was)}; moved by the delay.</p>}
      <Explain topics={['predict', 'parts', 'strategy', 'record', 'rank', 'opr', 'updates']} />
      {score ? (
        <p className="pm-final">
          Final{' '}
          <span className="mono">
            <span className="red">{score.red}</span>–<span className="blue">{score.blue}</span>
          </span>
          {side && <b className={`pm-final-res ${score[side] > score[side === 'red' ? 'blue' : 'red'] ? 'win' : score[side] < score[side === 'red' ? 'blue' : 'red'] ? 'loss' : 'tie'}`}>{score[side] > score[side === 'red' ? 'blue' : 'red'] ? 'We won' : score[side] < score[side === 'red' ? 'blue' : 'red'] ? 'We lost' : 'Tie'}</b>}
        </p>
      ) : pred ? (
        <WinBar pred={pred} side={side} />
      ) : (
        <p className="muted small">
          No prediction yet: it needs stats for these teams. They come from this event’s official scores once a few matches are played, or from FTCScout (fetched by themselves in competition mode, or tap a team).
          {statsWhy ? ` Last try: ${statsWhy}` : ''}
        </p>
      )}
      <PartsTable pred={pred} score={score} />
      {tips.length > 0 && (
        <section className="pm-strategy">
          <h3>Strategy</h3>
          <Tips tips={tips} />
        </section>
      )}
      {['red', 'blue'].map((c) => (
        <section key={c} className={`pm-side ${c}`}>
          <h3>
            {c === 'red' ? 'Red' : 'Blue'} alliance
            {match.alliance === c && <span className="pm-us">Ours</span>}
            {score && <span className="pm-side-score mono">{score[c]}</span>}
          </h3>
          <ul className="pm-teams-list">
            {sides[c].length ? sides[c].map((n) => <TeamLine key={n} n={n} info={teamInfo.get(n)} onTeam={onTeam} />) : <li className="muted small">Not known yet</li>}
          </ul>
        </section>
      ))}
      <p className="muted small">
        {ranksAt ? `Places from FTC Events, pulled ${clock(ranksAt)}. ` : [...teamInfo.values()].some((t) => t.rank?.rank) ? 'Places from FTC Events. ' : 'Places show once team management taps Pull from FTC Events. '}
        Tap a team for its season stats and past matches.
      </p>
      {isManager && onEdit && (
        <button className="btn" onClick={onEdit}>
          <Icon name="edit" size={16} /> Edit this match
        </button>
      )}
    </Sheet>
  );
}

function EventSheetBody({ start, list, teamInfo, eventCode, now, ranksAt, pulled, index, lastAsk, predFor, isManager, api, onTeam, onClose }) {
  const clock = useClock();
  const [busy, setBusy] = useState({ on: false, text: '' });
  const getAll = async () => {
    setBusy({ on: true, text: '' });
    try {
      const r = await api.refreshTeamStats({ all: true });
      setBusy({
        on: false,
        text: `Got stats for ${r.updated} ${r.updated === 1 ? 'team' : 'teams'}${r.fresh ? ` (${r.fresh} were already up to date)` : ''}${r.missing?.length ? `; FTCScout doesn’t have ${r.missing.length}` : ''}${r.failed?.length ? `; ${r.failed.length} didn’t come through (${r.why})` : ''}.`,
      });
    } catch (e) {
      setBusy({ on: false, text: e?.message || 'Couldn’t reach FTCScout. Try again in a bit.' });
    }
  };
  const [tab, setTab] = useState(start.tab || 'ranks');
  const [q, setQ] = useState(start.q || '');
  // The box answers every key at once; the lists catch up a beat later.
  const qList = useDeferredValue(q);
  const names = useMemo(() => new Map([...teamInfo].map(([n, t]) => [n, t.name || ''])), [teamInfo]);
  const text = qList.trim().toLowerCase().replace(/^#/, '');
  const ranks = useMemo(() => {
    const all = [...teamInfo.values()].filter((t) => !eventCode || !t.event || t.event === eventCode);
    return all
      .filter((t) => !text || String(t.number).startsWith(text) || (t.name || '').toLowerCase().includes(text))
      .sort((a, b) => (a.rank?.rank || 9999) - (b.rank?.rank || 9999) || a.number - b.number);
  }, [teamInfo, eventCode, text]);
  const shown = useMemo(() => sortMatches(searchEventMatches(list, qList, names)), [list, qList, names]);
  const hit = (n) => text && /^\d+$/.test(text) && String(n).startsWith(text);
  const team = (n) => (
    <span key={n} className={`pm-em-team mono${n === TEAM_NUMBER ? ' us' : ''}${hit(n) ? ' hit' : ''}`} title={names.get(n) || ''}>
      {n}
    </span>
  );
  return (
    <Sheet title="Rankings & all matches" onClose={onClose} className="pm-sheet pm-event">
      <Explain topics={tab === 'ranks' ? ['rank', 'record', 'opr', 'won', 'updates'] : ['predict', 'record', 'updates']} />
      <div className="pm-event-bar">
        <label className="sc-search">
          <Icon name="search" size={16} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Team number, name, or Q14" inputMode="search" aria-label="Search teams and matches" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        </label>
        <div className="segmented" role="tablist" aria-label="Show">
          {[
            ['ranks', 'Rankings'],
            ['matches', 'All matches'],
          ].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`plain-seg${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'ranks' ? (
        ranks.length ? (
          <ol className="pm-ranks">
            {ranks.map((t) => (
              <li key={t.number}>
                <button className={`pm-rank-row${t.number === TEAM_NUMBER ? ' us' : ''}`} onClick={() => onTeam(t.number, { tab, q })} title="Their stats">
                  <span className="pm-team-rank mono">{t.rank?.rank ? `#${t.rank.rank}` : '–'}</span>
                  <span className="pm-team-main">
                    <span className="pm-team-name">
                      <b className="mono">{t.number}</b> {t.name}
                      {t.number === TEAM_NUMBER && <span className="pm-us">Us</span>}
                    </span>
                    <span className="muted small">{t.rank?.rank ? <RankLine rank={t.rank} played /> : 'Not ranked yet'}</span>
                  </span>
                  {index?.[t.number] && (
                    <span className="pm-rank-stats">
                      <span className="mono">{index[t.number].opr != null ? Math.round(index[t.number].opr) : '–'}</span>
                      <span className="muted">OPR</span>
                      {index[t.number].pct != null && (
                        <>
                          <span className="mono">{index[t.number].pct}%</span>
                          <span className="muted">won</span>
                        </>
                      )}
                    </span>
                  )}
                  <Icon name="chevron" size={16} />
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="today-empty">{teamInfo.size ? 'No team matches that.' : 'Places show once team management taps Pull from FTC Events.'}</p>
        )
      ) : shown.length ? (
        <ul className="pm-em-list">
          {shown.map((m) => {
            const ours = [...(m.red || []), ...(m.blue || [])].includes(TEAM_NUMBER);
            const done = m.done || !!m.score || (m.time && m.time + MATCH_WINDOW < now);
            const win = m.score ? (m.score.red > m.score.blue ? 'red' : m.score.blue > m.score.red ? 'blue' : '') : '';
            const pred = !done && m.red?.length && m.blue?.length ? predFor(m) : null;
            return (
              <li key={m.label} className={`pm-em${ours ? ' ours' : ''}${done ? ' past' : ''}`}>
                <span className="pm-em-label mono">{m.label}</span>
                <span className="pm-em-time mono">
                  {m.time ? clock(m.time) : ''}
                  {m.was && <s className="pm-row-was"> {clock(m.was)}</s>}
                </span>
                <span className="pm-em-sides">
                  <span className={`pm-em-side red${win === 'red' ? ' won' : ''}`}>
                    {(m.red || []).map(team)}
                    {m.score && <b className="mono">{m.score.red}</b>}
                  </span>
                  <span className={`pm-em-side blue${win === 'blue' ? ' won' : ''}`}>
                    {(m.blue || []).map(team)}
                    {m.score && <b className="mono">{m.score.blue}</b>}
                  </span>
                  {pred && (
                    <span className="pm-em-odds" title={`Red ${pctOf(pred.redWin)}% to win · predicted ${Math.round(pred.red.tot)}–${Math.round(pred.blue.tot)}`}>
                      <WinBar pred={pred} compact />
                      <span className="mono muted">
                        {pctOf(pred.redWin)}–{100 - pctOf(pred.redWin)}%
                      </span>
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="today-empty"><WhenSure of="?Matches">{list.length ? 'No match has that team.' : 'No matches yet.'}</WhenSure></p>
      )}
      <p className="muted small">
        {pulled ? `Every match from FTC Events, pulled ${clock(pulled)}.` : 'Only our matches until team management taps Pull from FTC Events.'}
        {ranksAt ? ` Places pulled ${clock(ranksAt)}.` : ''} Times include any delay. Tap a team for its season: win share, OPR, events and past matches (from FTCScout).
      </p>
      {lastAsk?.why && (
        <p className="pm-sync-note warn" role="status">
          FTCScout stats: {lastAsk.why} (tried {clock(lastAsk.at)})
        </p>
      )}
      {isManager && (
        <div className="pm-sync">
          <button className="btn" onClick={getAll} disabled={busy.on}>
            <Icon name="repeat" size={16} /> {busy.on ? 'Getting stats…' : 'Get FTCScout stats for every team'}
          </button>
          {busy.text && (
            <p className="pm-sync-note" role="status">
              {busy.text}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}

// Drawn again only when what it shows changes (not on the pit screen's every-second tick), so typing in its search stays quick.
const EventSheet = memo(EventSheetBody);

function TeamSheet({ number, info, api, eventCode, onHere, onClose }) {
  return (
    <Sheet title={`${number}${info?.name ? ` · ${info.name}` : number === TEAM_NUMBER ? ' · Harry Trotters' : ''}`} onClose={onClose} className="pm-sheet">
      {info?.rank?.rank ? (
        <p className="pm-team-here">
          <b className="mono">#{info.rank.rank}</b> here · <RankLine rank={info.rank} />
        </p>
      ) : null}
      <TeamStats number={number} api={api} eventCode={eventCode} onHere={onHere} />
    </Sheet>
  );
}

// ---------- When we leave ----------
// Everyone sees the estimate; team management changes the minutes each part
// takes, whether we're in the playoffs, and when the matches end.
const ENDS = { schedule: 'the event’s last match (FTC Events)', ours: 'our last match', typed: 'typed in' };
function LeaveCard({ matches, settings, now, isManager, api }) {
  const clock = useClock();
  const about = (ms) => clock(Math.round(ms / (5 * 60000)) * 5 * 60000);
  const [editing, setEditing] = useState(false);
  const today = teamDay(now);
  const est = leaveEstimate({ matches, settings, today, tz: useZone() });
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
  const tz = useZone();
  const leave = settings.compLeave || {};
  const [mins, setMins] = useState(() => Object.fromEntries(LEAVE_STEPS.map(([id]) => [id, String(leaveMins(settings, id))])));
  const [playoffs, setPlayoffs] = useState(leave.inPlayoffs === 'yes' || leave.inPlayoffs === 'no' ? leave.inPlayoffs : 'auto');
  const [end, setEnd] = useState(leave.qualsEnd?.day === today ? leave.qualsEnd.time || '' : '');
  const save = (e) => {
    e.preventDefault();
    const next = { inPlayoffs: playoffs, qualsEnd: end ? { day: today, time: end, tz } : null };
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
          <DayInput className="input mono" type="time" value={end} onPick={setEnd} />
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
  const tz = useZone();
  const [f, setF] = useState(() => ({
    level: match?.level || 'qual',
    number: match ? String(match.level === 'playoff' ? Math.floor(match.number / 10) || match.number : match.number) : '',
    time: zoneHhmm(match?.was || match?.time, tz),
    alliance: match?.alliance || '',
    partners: (match?.partners || []).join(', '),
    opponents: (match?.opponents || []).join(', '),
  }));
  const [sure, setSure] = useState(false);
  const num = useRef(null);
  useEffect(() => {
    // A new match: the cursor waits in its number on a computer; on a phone
    // the keyboard waits for a tap.
    if (!match && !isTouch) num.current?.focus();
  }, [match]);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const day = zoneDay(match?.time ? match.was || match.time : Date.now(), tz);
  const submit = (e) => {
    e.preventDefault();
    if (!(parseInt(f.number, 10) > 0)) return;
    const m = typedMatch({ event: event || match?.event, ...f, date: day, tz });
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
          <DayInput className="input mono" type="time" value={f.time} onPick={(time) => set({ time })} />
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

function Schedule({ matches, next, now, isManager, event, delay, field, settings, api, onSync, onOpen, onEvent, chanceOf }) {
  const clock = useClock();
  const [editing, setEditing] = useState(null); // 'new', 'delay' or a match id
  const sorted = sortMatches(matches);
  const Row = 'button';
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
                  onClick={() => onOpen(m, () => setEditing(m.id))}
                  title="Who's in it" 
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
                  ) : chanceOf(m) != null ? (
                    <span className={`pm-row-odds mono${chanceOf(m) >= 55 ? ' good' : chanceOf(m) <= 45 ? ' bad' : ''}`} title="Chance we win">
                      {chanceOf(m)}%{next?.id === m.id && <small>Next</small>}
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
        <p className="today-empty"><WhenSure of="?Matches">{isManager ? 'No matches yet. Add them as the schedule comes out, or pull them from FTC Events below.' : 'No matches yet. Team management adds them when the schedule is out.'}</WhenSure></p>
      )}
      <button className="btn pm-event-btn" onClick={onEvent}>
        <Icon name="trophy" size={16} /> Rankings & all matches
      </button>
      {isManager && onSync}
    </section>
  );
}

// ---------- Team management's setup ----------
function Setup({ settings, comp, roster, api, onTurnOn = null }) {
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
    if (c !== (event.code || '') || name.trim() !== (event.name || '')) api.saveSettings({ compEvent: { ...event, code: c, name: name.trim(), tz: c === (event.code || '') ? event.tz || '' : '' } });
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
            <button key={id} role="radio" aria-checked={mode === id} className={`plain-seg${mode === id ? ' on' : ''}`} onClick={() => (id === 'on' && onTurnOn ? mode !== 'on' && onTurnOn() : api.saveSettings({ compMode: id, compModeAt: id === 'on' ? Date.now() : 0 }))}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mf-row">
        <span className="mf-label">Update by itself</span>
        <div className="segmented" role="radiogroup" aria-label="Update by itself">
          {[
            [true, 'Every 3 minutes'],
            [false, 'Off'],
          ].map(([on, label]) => (
            <button key={label} role="radio" aria-checked={(settings.compAuto !== false) === on} className={`plain-seg${(settings.compAuto !== false) === on ? ' on' : ''}`} onClick={() => api.saveSettings({ compAuto: on })}>
              {label}
            </button>
          ))}
        </div>
        <p className="muted small pm-auto-note">In competition mode: the schedule, scores (into the match log) and places from FTC Events, and team stats from FTCScout.</p>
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
  const clock = useClock();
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
      {settings.compSyncedAt && !state.text && (
        <span className="muted small">
          Last pulled {clock(settings.compSyncedAt)}
          {settings.compAuto !== false ? '. Updates by itself every 3 minutes in competition mode.' : '.'}
        </span>
      )}
      {state.text && (
        <p className={`pm-sync-note ${state.tone}`} role="status">
          {state.text}
        </p>
      )}
    </div>
  );
}

// onTimer: open the practice match timer (4.0), or null.
// onScout: open Scout on a new match (4.0), or null.
export default function PitScreen({ actor, settings, matches, batteries = [], checklists, pinned = [], roster, competition, api, predictions = [], onPerson, onUsual, onTimer = null, onScout = null, peek = false, onTurnOn = null }) {
  const now = useNow(1000);
  const isManager = !!actor.admin;
  const event = settings.compEvent || {};
  const zone = eventZone(settings, deviceZone());
  const clock = (ms) => clockIn(ms, zone);
  const lead = Number(settings.queueLead) || QUEUE_LEAD;
  const list = useMemo(() => checklists.find(isQueueChecklist) || null, [checklists]);
  // This event's matches (all of them while no event is picked).
  const ours = useMemo(() => eventMatches(matches, event.code), [matches, event.code]);
  const next = nextMatch(ours, now);
  const today = teamDay(now);
  const delay = delayOf(settings, today);
  const field = onFieldOf(settings, today);
  // Everyone's place (the Scout page's teams) and the event's full schedule.
  const [scoutTeams, setScoutTeams] = useState([]);
  useEffect(() => api.subscribeScoutTeams?.(setScoutTeams), [api]);
  const [eventDoc, setEventDoc] = useState(null);
  useEffect(() => api.subscribeEventMatches?.(event.code, setEventDoc), [api, event.code]);
  const teamInfo = useMemo(
    () => new Map(scoutTeams.filter((t) => !event.code || !t.event || t.event === event.code).map((t) => [t.number, t])),
    [scoutTeams, event.code],
  );
  const eventList = useMemo(() => {
    const full = eventDoc?.event === event.code || (eventDoc && !event.code) ? eventDoc?.matches || [] : [];
    return full.length ? withDelay(full, settings, today) : ours.map(asEventLine);
  }, [eventDoc, event.code, settings.compDelay, today, ours]);
  const [sheet, setSheet] = useState(null); // { match, edit }, { event: { tab, q } } or { team }
  const openTeam = useCallback((n) => setSheet({ team: n }), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  // Every team's OPR and record from FTCScout, for the rankings list.
  const [statsIndex, setStatsIndex] = useState(null);
  useEffect(() => api.subscribeTeamStatsIndex?.(seasonOf(Date.now()), setStatsIndex), [api]);
  const ranksAt = settings.scoutSyncedAt || 0;
  // Predictions from everyone's OPR (shared/forecast.js). The spread of real
  // results around them is measured once from the event's played matches.
  // FTCScout's numbers, plus OPR worked out from this event's official scores
  // where FTCScout is behind (or not answering).
  const index = useMemo(() => withEventOpr(statsIndex?.teams || null, eventList, event.code), [statsIndex, eventList, event.code]);
  const spread = useMemo(() => (index ? spreadOf(eventList, index, event.code) || 0 : 0), [index, eventList, event.code]);
  // Cached: the screen redraws every second, the stats only every few minutes.
  const predCache = useMemo(() => new Map(), [index, eventList, event.code, spread]);
  const predFor = useCallback(
    (sides) => {
      if (!index) return null;
      const key = `${(sides.red || []).join(',')}|${(sides.blue || []).join(',')}`;
      if (!predCache.has(key)) predCache.set(key, predictMatch(sides, index, { event: event.code, list: eventList, spread }));
      return predCache.get(key);
    },
    [predCache],
  );
  const sidesFor = (m) => sidesOf(m, eventList.find((x) => x.label === m.label && (x.red?.length || x.blue?.length)));
  const chanceOf = (m) => {
    if (m.ours || m.score || m.done || !m.alliance || (m.time && m.time + MATCH_WINDOW < now)) return null;
    const p = predFor(sidesFor(m));
    return p ? pctOf(m.alliance === 'red' ? p.redWin : p.blueWin) : null;
  };
  const nextPred = next ? predFor(sidesFor(next)) : null;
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
    <ZoneContext.Provider value={zone}>
    <main className="content today pit-mode">
      <header className={`pit pm-band${next?.alliance ? ` ${next.alliance}` : ''}`}>
        <div className="pit-main">
          {/* The way back to the usual Today, at the top where it's seen (it
              stays for the rest of the day on this device; the link at the
              bottom does the same). */}
          <div className="pm-top-row">
            <p className="pit-date">
              {new Date(now).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
              <span> · {event.name || event.code || competition?.name || 'Competition'}</span>
            </p>
            <button type="button" className="pm-usual-top" onClick={onUsual}>
              Usual Today
            </button>
          </div>
          {peek && (
            <div className="pm-peek">
              <span>Only you see this page.</span>
              {onTurnOn && (
                <button type="button" className="pm-usual-top" onClick={onTurnOn}>
                  Turn on for a day
                </button>
              )}
            </div>
          )}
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
              {nextPred && (next.alliance === 'red' || next.alliance === 'blue') && (
                <button className="pm-next-odds" onClick={() => setSheet({ match: next, edit: null })} title="Prediction and strategy">
                  <WinBar pred={nextPred} compact />
                  <span>
                    <b className="mono">{pctOf(next.alliance === 'red' ? nextPred.redWin : nextPred.blueWin)}%</b> chance we win · ≈
                    <span className="mono">
                      {Math.round(nextPred[next.alliance].tot)}–{Math.round(nextPred[next.alliance === 'red' ? 'blue' : 'red'].tot)}
                    </span>{' '}
                    · Strategy
                  </span>
                  <Icon name="chevron" size={14} />
                </button>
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
                <Record w={wins} l={losses} t={ties} />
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
          {/* 4.0: scouts get to the match form in one tap, at the top. */}
          {onScout && (
            <button className="btn pm-timer pm-scout" onClick={onScout} data-tour="pit-scout">
              <Icon name="scout" size={18} /> Scout a match
            </button>
          )}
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
            onOpen={(m, edit) => setSheet({ match: m, edit })}
            onEvent={() => setSheet({ event: { tab: 'ranks' } })}
            chanceOf={chanceOf}
          />
          <LeaveCard matches={ours} settings={settings} now={now} isManager={isManager} api={api} />
          {onTimer && (
            <button className="btn pm-timer" onClick={onTimer} data-tour="pit-timer">
              <Icon name="timer" size={18} /> Practice match timer
            </button>
          )}
          {isManager && <Setup settings={settings} comp={competition} roster={roster} api={api} onTurnOn={onTurnOn} />}
          <button className="text-btn pm-usual" onClick={onUsual}>
            Show the usual Today
          </button>
        </div>
      </div>
      {sheet?.match && (
        <MatchSheet
          match={sheet.match}
          eventMatch={eventList.find((x) => x.label === sheet.match.label && (x.red || x.blue))}
          teamInfo={teamInfo}
          isManager={isManager}
          ranksAt={ranksAt}
          predFor={predFor}
          statsWhy={statsIndex?.lastAsk?.why || ''}
          onEdit={sheet.edit ? () => (sheet.edit(), setSheet(null)) : null}
          onTeam={(n) => setSheet({ team: n })}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.event && (
        <EventSheet
          key={`${sheet.event.tab}-${sheet.event.q || ''}`}
          start={sheet.event}
          list={eventList}
          teamInfo={teamInfo}
          eventCode={event.code}
          now={Math.floor(now / 60000) * 60000}
          ranksAt={ranksAt}
          pulled={eventList.length && eventDoc?.matches?.length ? eventDoc.syncedAt : 0}
          index={index}
          lastAsk={statsIndex?.lastAsk}
          predFor={predFor}
          isManager={isManager}
          api={api}
          onTeam={openTeam}
          onClose={closeSheet}
        />
      )}
      {sheet?.team && (
        <TeamSheet
          number={sheet.team}
          info={teamInfo.get(sheet.team)}
          api={api}
          eventCode={event.code}
          onHere={() => setSheet({ event: { tab: 'matches', q: String(sheet.team) } })}
          onClose={() => setSheet(null)}
        />
      )}
    </main>
    </ZoneContext.Provider>
  );
}
