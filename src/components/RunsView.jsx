import { useEffect, useMemo, useRef, useState } from 'react';
import { useSure } from '../data/heard.js';
import { WhenSure } from './Waiting.jsx';
import { shortDate, todayISO } from '../milestones.js';
import { Avatar, CloseIcon, Overlay, PlusIcon } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { useEscape } from '../util.js';
import { confirmDialog } from './Dialogs.jsx';
import { GuessCard, GuessCard4 } from './Life.jsx';
import Debrief from './shell/Debrief.jsx';
import { sortMatches } from '../../functions/shared/matches.js';
import { BatteriesSection } from './Batteries.jsx';
import { guessNow, winnerLine } from '../../functions/shared/predict.js';
import { RUN_ROLES, driversOf, lastRoles, roleCounts, rolesFromTeam, rolesOf } from '../driveRoles.js';
import { PageTitle } from './shell/ConnectionPill.jsx';
import { byRunOrder, chartLabels, chartRuns, emptyRun, pointBoxes, runAverages, runPoints, shortEvents, QUALS_PER_EVENT } from '../runLog.js';
import { useV4 } from '../controls.js';

const PERIODS = [
  { key: 'auto', label: 'Auto' },
  { key: 'teleop', label: 'TeleOp' },
  { key: 'endgame', label: 'Endgame' },
];
const RESULTS = { win: 'Win', loss: 'Loss', tie: 'Tie' };
const total = (r) => (Number(r.auto) || 0) + (Number(r.teleop) || 0) + (Number(r.endgame) || 0);
const runLabel = (r) => (r.type === 'match' ? `Match${r.matchNumber ? ` ${r.matchNumber}` : ''}` : 'Practice');

// Round axis: a step of 5/10/25/50/100… and a max that's a whole number of steps.
function niceScale(v) {
  const step = [5, 10, 25, 50, 100, 250, 500].find((s) => v / s <= 5) || 1000;
  return { step, max: Math.max(step, Math.ceil(v / step) * step) };
}

// Stacked columns: one per run, Auto / TeleOp / Endgame, oldest on the left.
function ScoreChart({ runs }) {
  const wrap = useRef(null);
  const [width, setWidth] = useState(600);
  const [active, setActive] = useState(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 242;
  const m = { top: 12, right: 6, bottom: 40, left: 36 };
  const plotW = width - m.left - m.right;
  const plotH = H - m.top - m.bottom;
  const { step, max } = niceScale(Math.max(...runs.map(total), 1));
  const y = (v) => m.top + plotH - (v / max) * plotH;
  const band = plotW / runs.length;
  const barW = Math.max(6, Math.min(36, band * 0.62));
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  const labels = useMemo(() => chartLabels(runs, band), [runs, band]);

  const segments = (r, i) => {
    const x = m.left + band * i + (band - barW) / 2;
    let base = 0;
    return PERIODS.map((p, k) => {
      const v = Number(r[p.key]) || 0;
      const y0 = y(base);
      base += v;
      const y1 = y(base);
      // 2px surface gap between stacked segments
      const h = Math.max(0, y0 - y1 - (k > 0 && v ? 2 : 0));
      return { key: p.key, x, y: y1, h, v, top: k === 2 || PERIODS.slice(k + 1).every((q) => !(Number(r[q.key]) > 0)) };
    });
  };

  const a = active !== null ? runs[active] : null;
  const aX = a ? m.left + band * active + band / 2 : 0;

  return (
    <div className="score-chart" ref={wrap}>
      <div className="chart-legend">
        {PERIODS.map((p) => (
          <span key={p.key}>
            <i className={`sw sw-${p.key}`} /> {p.label}
          </span>
        ))}
      </div>
      <svg
        width={width}
        height={H}
        role="img"
        aria-label="Points per run, split into Auto, TeleOp, and Endgame"
        onPointerLeave={() => setActive(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.left} x2={m.left + plotW} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis' : 'grid'} />
            <text x={m.left - 6} y={y(t) + 4} textAnchor="end" className="tick">
              {t}
            </text>
          </g>
        ))}
        {runs.map((r, i) => {
          const segs = segments(r, i);
          const topSeg = [...segs].reverse().find((s) => s.v > 0);
          const barTop = topSeg ? topSeg.y : y(0);
          return (
            <g key={r.id} opacity={active === null || active === i ? 1 : 0.45}>
              <clipPath id={`bar-${r.id}`}>
                <rect x={segs[0].x} y={barTop} width={barW} height={y(0) - barTop + 4} rx={4} />
              </clipPath>
              <g clipPath={`url(#bar-${r.id})`}>
                {segs.map((s) =>
                  s.h > 0 ? <rect key={s.key} className={`seg-${s.key}`} x={s.x} y={s.y} width={barW} height={s.h} /> : null,
                )}
              </g>
              {labels[i].run && (
                <text x={m.left + band * i + band / 2} y={H - 24} textAnchor="middle" className="tick tick-run">
                  {labels[i].run}
                </text>
              )}
              {labels[i].day && (
                <text x={m.left + band * i + band / 2} y={H - 8} textAnchor="middle" className="tick">
                  {shortDate(labels[i].day)}
                </text>
              )}
              {/* Hit target: the whole column, bigger than the bar */}
              <rect
                x={m.left + band * i}
                y={m.top}
                width={band}
                height={plotH}
                fill="transparent"
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
              />
            </g>
          );
        })}
      </svg>
      {a && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(aX, 90), width - 90), top: Math.max(0, y(total(a)) - 8) }}>
          <div className="tip-head">
            {shortDate(a.date)} · {runLabel(a)}
            {a.result ? ` · ${RESULTS[a.result]}` : ''}
          </div>
          {[...PERIODS].reverse().map((p) => (
            <div key={p.key} className="tip-row">
              <i className={`sw sw-${p.key}`} /> {p.label} <b>{Number(a[p.key]) || 0}</b>
            </div>
          ))}
          <div className="tip-row tip-total">
            Total <b>{total(a)}</b>
          </div>
        </div>
      )}
    </div>
  );
}

function RunDialog({ run, roster, driveTeam, lastTeam, onClose, onSave, onDelete }) {
  useEscape(onClose);
  const isNew = !run.id;
  const [form, setForm] = useState({
    date: run.date || todayISO(),
    type: run.type || 'practice',
    matchNumber: run.matchNumber || '',
    result: run.result || '',
    // Who drove, operated, coached and was human player. A new run starts
    // from the last run's drive team (before 4.0: the pit screen's); an older
    // run only ever from its own drivers list.
    roles:
      rolesOf(run) ||
      (isNew ? lastTeam || rolesFromTeam(driveTeam) : { driver: run.drivers?.[0] || '', operator: run.drivers?.[1] || '', coach: '', human: '' }),
    ...pointBoxes(run),
    penalties: run.penalties || '',
    issues: run.issues || '',
    notes: run.notes || '',
  });
  const [makeTask, setMakeTask] = useState(true);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const num = (v) => Math.max(0, parseInt(v, 10) || 0);
  const sum = num(form.auto) + num(form.teleop) + num(form.endgame);

  const submit = (e) => {
    e.preventDefault();
    onSave(
      {
        ...form,
        drivers: driversOf(form.roles),
        matchNumber: form.type === 'match' ? form.matchNumber.trim() : '',
        result: form.type === 'match' ? form.result : '',
        ...runPoints(form),
        penalties: num(form.penalties),
        issues: form.issues.trim(),
        notes: form.notes.trim(),
      },
      isNew && makeTask && form.issues.trim(),
    );
  };

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form className="dialog run-dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
          <div className="panel-head">
            <h2>{isNew ? 'Log a run' : 'Edit run'}</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="fields">
            <span className="field-label">Type</span>
            <div className="seg-tabs run-seg" role="group" aria-label="Type">
              {[
                ['practice', 'Practice'],
                ['match', 'Competition match'],
              ].map(([id, label]) => (
                <button type="button" key={id} aria-pressed={form.type === id} onClick={() => set({ type: id })}>
                  {label}
                </button>
              ))}
            </div>
            <label className="field-label" htmlFor="r-date">
              Date
            </label>
            <input id="r-date" className="input" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required />
            {form.type === 'match' && (
              <>
                <label className="field-label" htmlFor="r-match">
                  Match
                </label>
                <input
                  id="r-match"
                  className="input"
                  value={form.matchNumber}
                  onChange={(e) => set({ matchNumber: e.target.value })}
                  placeholder="e.g. Q12"
                />
                <span className="field-label">Result</span>
                <div className="seg-tabs run-seg" role="group" aria-label="Result">
                  {Object.entries(RESULTS).map(([id, label]) => (
                    <button type="button" key={id} aria-pressed={form.result === id} onClick={() => set({ result: form.result === id ? '' : id })}>
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="run-team-head">
              <span className="field-label">Drive team</span>
              {isNew && lastTeam && Object.values(form.roles).some(Boolean) && (
                <button type="button" className="link-btn" onClick={() => set({ roles: rolesFromTeam(null) })}>
                  Clear
                </button>
              )}
            </div>
            <div className="run-roles">
              {RUN_ROLES.map(([key, label]) => (
                <label key={key} className="run-role">
                  <span>{label}</span>
                  <select
                    className="input"
                    value={form.roles[key]}
                    onChange={(e) => set({ roles: { ...form.roles, [key]: e.target.value } })}
                    aria-label={label}
                  >
                    <option value="">—</option>
                    {[...new Set([...roster, form.roles[key]].filter(Boolean))].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <span className="field-label">Points</span>
            <div className="points-grid">
              {PERIODS.map((p) => (
                <label key={p.key}>
                  <span>
                    <i className={`sw sw-${p.key}`} /> {p.label}
                  </span>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={form[p.key]}
                    onChange={(e) => set({ [p.key]: e.target.value })}
                    placeholder="0"
                  />
                </label>
              ))}
              <label>
                <span>Penalties</span>
                <input
                  className="input"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={form.penalties}
                  onChange={(e) => set({ penalties: e.target.value })}
                  placeholder="0"
                />
              </label>
              <div className="points-total">
                Total <b>{sum}</b>
              </div>
            </div>
          </div>
          <label className="field-label" htmlFor="r-issues">
            Anything break or go wrong?
          </label>
          <textarea
            id="r-issues"
            className="input description"
            rows={2}
            value={form.issues}
            onChange={(e) => set({ issues: e.target.value })}
            placeholder="e.g. Intake jammed on the second cycle"
          />
          {isNew && form.issues.trim() && (
            <label className="done-toggle small">
              <input type="checkbox" checked={makeTask} onChange={(e) => setMakeTask(e.target.checked)} />
              Also add a task to fix it
            </label>
          )}
          <textarea
            className="input description"
            rows={2}
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Notes: strategy, what worked, cycle times… (optional)"
          />
          <div className="row gap end dialog-actions">
            {onDelete && (
              <button type="button" className="link-btn danger" onClick={onDelete}>
                Delete
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary">{isNew ? 'Save run' : 'Save'}</button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

// A run's drive team in the table: "D Dan · O Owen · C Asher". Older runs
// that only listed drivers show those.
function DriveTeam({ run }) {
  const roles = rolesOf(run);
  if (!roles) return (run.drivers || []).map((d) => d.split(' ')[0]).join(', ') || '—';
  const on = RUN_ROLES.filter(([key]) => roles[key]);
  if (!on.length) return '—';
  return (
    <span className="run-team">
      {on.map(([key, label, short]) => (
        <span key={key} className="run-team-one" title={`${label}: ${roles[key]}`}>
          <b className="run-role-tag">{short}</b> {roles[key].split(' ')[0]}
        </span>
      ))}
    </span>
  );
}

// Who did what, across the runs shown: a line for each person (their jobs,
// how many runs, and the average total of the runs they drove). Runs that
// don't say who did what count for nobody, so a line under the list says how
// many there are.
function WhoDidWhat({ runs }) {
  const people = useMemo(() => {
    const times = (p) => RUN_ROLES.reduce((n, [key]) => n + p[key], 0);
    return roleCounts(runs.map((r) => ({ run: r, total: emptyRun(r) ? null : total(r) }))).sort((a, b) => times(b) - times(a) || a.name.localeCompare(b.name));
  }, [runs]);
  if (!people.length) return null;
  return (
    <section className="chart-card who-did-what">
      <h2>Who did what</h2>
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th>Person</th>
              {RUN_ROLES.map(([key, label]) => (
                <th key={key} className="num">
                  {label}
                </th>
              ))}
              <th className="num" title="Average total of the runs they drove">
                Avg. driving
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.name}>
                <td className="nowrap">
                  <Avatar name={p.name} size={20} /> {p.name}
                </td>
                {RUN_ROLES.map(([key]) => (
                  <td key={key} className={`num${p[key] ? '' : ' muted'}`}>
                    {p[key] || '—'}
                  </td>
                ))}
                <td className={`num${p.avgDriven == null ? ' muted' : ''}`}>{p.avgDriven ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// 4.0's: a row per person, which fits a phone without scrolling sideways.
function WhoDidWhat4({ runs }) {
  // A run with no points entered still counts as driven, but not in the average.
  const people = useMemo(() => roleCounts(runs.map((r) => ({ run: r, total: emptyRun(r) ? null : total(r) }))), [runs]);
  if (!people.length) return null;
  const blank = runs.filter((r) => !rolesOf(r)).length;
  return (
    <section className="chart-card who-did-what">
      <h2>Who did what</h2>
      <ul className="wdw-list">
        {people.map((p) => (
          <li key={p.name}>
            <Avatar name={p.name} size={32} />
            <span className="wdw-main">
              <b>{p.name}</b>
              <span className="muted small">
                {RUN_ROLES.filter(([key]) => p[key])
                  .map(([key, label]) => (p[key] === p.runs ? label : `${label} ${p[key]}`))
                  .join(' · ')}
              </span>
            </span>
            <span className="wdw-nums">
              <span>
                <b className="mono">{p.runs}</b> {p.runs === 1 ? 'run' : 'runs'}
              </span>
              {p.avgDriven != null && (
                <span className="muted small">
                  avg. <span className="mono">{p.avgDriven}</span> driving
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {blank > 0 && (
        <p className="muted small wdw-blank">
          {blank} of these {runs.length} runs {blank === 1 ? 'doesn’t' : 'don’t'} say who did what. Tap a run to fill it in.
        </p>
      )}
    </section>
  );
}

// onTimer: open the practice match timer (4.0); draft: a run from the
// timer's "Log this run" to open in the form (then onDraftOpened).
export default function RunsView({ runs, roster, api, actor, predictions = [], matches = [], batteries = [], driveTeam = null, onTimer = null, draft = null, onDraftOpened }) {
  const [filter, setFilter] = useState('');
  // Score guesses, by the run that settled them (shown under its total).
  const guessOf = useMemo(() => new Map(predictions.filter((p) => p.status === 'done' && p.runId).map((p) => [p.runId, p])), [predictions]);
  const [editing, setEditing] = useState(null);
  useEffect(() => {
    if (!draft) return;
    const { n: _n, ...run } = draft;
    setEditing(run);
    onDraftOpened?.();
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  // After a new competition match is logged: the optional "what went wrong?" step (D4).
  const [debrief, setDebrief] = useState(null);

  // Oldest first by date, then match number (src/runLog.js); the list shows it newest first.
  const shown = useMemo(() => runs.filter((r) => !filter || r.type === filter).sort(byRunOrder), [runs, filter]);
  // Averages leave out runs saved with no points entered.
  const stats = useMemo(() => {
    const a = runAverages(shown);
    return a && { ...a, issues: shown.filter((r) => r.issues).length };
  }, [shown]);
  // 4.0: the latest past event day with fewer than 5 qualification matches logged.
  const four = useV4();
  const short = useMemo(() => (four ? shortEvents(runs, todayISO(), QUALS_PER_EVENT, 1, matches) : []), [four, runs, matches]);
  const bars = useMemo(() => chartRuns(shown), [shown]);
  const withPoints = shown.filter((r) => !emptyRun(r)).length;
  const count = (type) => runs.filter((r) => r.type === type).length;

  // 4.0: the runs come first, and the batteries are last. The guessing card is
  // under the runs, or above them if a round is open when the page opens. Once
  // it's decided the card stays there until you leave: it used to jump to the
  // other place when a round started or ended, under the finger using it. A log
  // with nothing in it is just its empty card (and what the team already has).
  const guessing = guessNow(predictions, matches, Date.now()).open;
  const guessSure = useSure(['?Predictions', '?Matches', '?Runs']);
  const [guessAt, setGuessAt] = useState(null);
  const [guessOn, setGuessOn] = useState(false);
  if (!guessAt && guessSure) setGuessAt(guessing ? 'top' : 'below');
  if (!guessOn && guessAt && (runs.length > 0 || guessing)) setGuessOn(true);
  const noRuns = useSure('?Runs') && !runs.length;
  const guess4 = actor && guessOn && <GuessCard4 predictions={predictions} matches={matches} actor={actor} api={api} />;
  const packs = <BatteriesSection batteries={batteries} matches={matches} api={api} isManager={!!actor?.admin} />;

  return (
    <main className={`content runs${four ? ' runs4' : ''}`}>
      <div className="ms-header">
        <div>
          <PageTitle>{four ? 'Match log' : 'Practice & match log'}</PageTitle>
        </div>
        <span className="spacer" />
        {onTimer && (
          <button className="btn" onClick={onTimer} data-tour="match-timer">
            <Icon name="timer" size={16} /> Match timer
          </button>
        )}
        {/* Nothing logged: the empty card has the only button. */}
        {!(four && noRuns) && (
          <button className="btn primary" onClick={() => setEditing({})}>
            <PlusIcon /> Log a run
          </button>
        )}
      </div>

      {!four && actor && <GuessCard predictions={predictions} matches={matches} actor={actor} api={api} />}
      {four && guessAt === 'top' && guess4}
      {!four && packs}

      {runs.length ? (
        <>
          <div className="parts-filters">
            {[
              ['', 'All', runs.length],
              ['practice', 'Practice', count('practice')],
              ['match', 'Matches', count('match')],
            ].map(([id, label, n]) => (
              <button key={label} className={`chip${filter === id ? ' on' : ''}`} onClick={() => setFilter(id)}>
                {label} <strong>{n}</strong>
              </button>
            ))}
          </div>

          {stats ? (
            <>
              <div className="stat-tiles">
                <div className="stat" title={stats.empty ? `Leaves out ${stats.empty} ${stats.empty === 1 ? 'run' : 'runs'} with no points entered` : undefined}>
                  <span>{stats.recentN ? `Average, last ${stats.recentN}` : 'Average'}</span>
                  <b>{stats.recent ?? '–'}</b>
                </div>
                <div className="stat">
                  <span>Best total</span>
                  <b>{stats.best}</b>
                </div>
                <div className="stat" title={stats.empty ? `Leaves out ${stats.empty} ${stats.empty === 1 ? 'run' : 'runs'} with no points entered` : undefined}>
                  <span>Average auto</span>
                  <b>{stats.auto ?? '–'}</b>
                </div>
                <div className="stat">
                  <span>Runs with problems</span>
                  <b>
                    {stats.issues}
                    <small> of {shown.length}</small>
                  </b>
                </div>
              </div>
              {stats.empty > 0 && (
                <p className="muted tiny runs-empty-note">
                  Averages leave out {stats.empty} {stats.empty === 1 ? 'run' : 'runs'} with no points entered.
                </p>
              )}
              {bars.length > 0 && (
                <section className="chart-card">
                  <h2>Points per run</h2>
                  <ScoreChart runs={bars} />
                  {withPoints > bars.length && <p className="muted tiny">Showing the latest {bars.length} runs with points.</p>}
                </section>
              )}
              {!four && <WhoDidWhat runs={shown} />}
            </>
          ) : (
            <p className="empty"><WhenSure of="?Runs">No runs of this type yet.</WhenSure></p>
          )}

          {short.length > 0 && (
            <div className="runs-short" role="note">
              <Icon name="info" size={16} />
              <span>
                {short.map((e) => `${shortDate(e.date)} has ${e.count} of ${QUALS_PER_EVENT} qualification matches logged`).join('. ')}. A league meet has {QUALS_PER_EVENT}, so{' '}
                {short.length === 1 && QUALS_PER_EVENT - short[0].count === 1 ? 'one may be missing' : 'some may be missing'}.
              </span>
            </div>
          )}

          <div className="table-wrap">
            <table className="grid runs-grid">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Run</th>
                  <th>Drive team</th>
                  <th className="num">Auto</th>
                  <th className="num">TeleOp</th>
                  <th className="num">Endgame</th>
                  <th className="num">Total</th>
                  {!four && <th>Problems</th>}
                </tr>
              </thead>
              <tbody>
                {[...shown].reverse().map((r) => (
                  <tr key={r.id} onClick={() => setEditing(r)}>
                    <td className="nowrap">{shortDate(r.date)}</td>
                    <td className={four ? 'run-cell' : 'nowrap'}>
                      {runLabel(r)}
                      {r.result && <span className={`result result-${r.result}`}>{RESULTS[r.result]}</span>}
                      {four && r.issues && <div className="run-issue">{r.issues}</div>}
                    </td>
                    <td className="muted small">
                      <DriveTeam run={r} />
                    </td>
                    {['auto', 'teleop', 'endgame'].map((k) => (
                      <td key={k} className="num">
                        {emptyRun(r) ? <span className="muted">–</span> : r[k]}
                      </td>
                    ))}
                    <td className="num">
                      {emptyRun(r) ? <span className="muted" title="No points entered">–</span> : <b>{total(r)}</b>}
                      {r.penalties > 0 && <div className="muted tiny">{r.penalties} pen.</div>}
                      {guessOf.get(r.id)?.winners?.length > 0 && (
                        <div className="muted tiny run-guess">{winnerLine(guessOf.get(r.id))}</div>
                      )}
                    </td>
                    {!four && <td className={r.issues ? 'issue-cell' : 'muted'}>{r.issues || '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {four && <WhoDidWhat4 runs={shown} />}
        </>
      ) : (
        <WhenSure of="?Runs" lines={3}>
        <div className="empty-card">
          <h2>No runs logged yet</h2>
          <p className="muted">
            After each practice run or match, log the Auto, TeleOp, and Endgame points and anything that went wrong. The chart shows whether
            the robot’s scores are going up.
          </p>
          <button className="btn primary" onClick={() => setEditing({})}>
            <PlusIcon /> Log the first run
          </button>
        </div>
        </WhenSure>
      )}

      {four && guessAt === 'below' && guess4}
      {four && (runs.length > 0 || batteries.length > 0 || actor?.admin) && packs}

      {debrief && <Debrief match={debrief.match} next={debrief.next} api={api} onClose={() => setDebrief(null)} />}

      {editing && (
        <RunDialog
          run={editing}
          roster={roster}
          driveTeam={driveTeam}
          lastTeam={four ? lastRoles(runs, driveTeam) : null}
          onClose={() => setEditing(null)}
          onSave={async (data, issueTask) => {
            const r = editing;
            setEditing(null);
            if (r.id) await api.updateRun(r, data);
            else await api.createRun(data);
            if (!r.id && data.type === 'match') {
              // Which match? The schedule's one with this label, else just the label typed in.
              const label = data.matchNumber || 'Match';
              const hit = matches.find((m) => m.label?.toLowerCase() === label.toLowerCase());
              const next = sortMatches(matches.filter((m) => m.time && !m.ours && m.id !== hit?.id && m.time > (hit?.time || Date.now())))[0] || null;
              setDebrief({ match: { id: hit?.id || '', label }, next });
            }
            if (issueTask) {
              await api.create({
                title: `Fix: ${data.issues.length > 70 ? data.issues.slice(0, 67) + '…' : data.issues}`,
                description: `Found during ${runLabel(data).toLowerCase()} on ${shortDate(data.date)}:\n${data.issues}`,
                priority: 'high',
                status: 'todo',
              });
            }
          }}
          onDelete={
            editing.id
              ? async () => {
                  if (!(await confirmDialog({ title: 'Delete this run?', body: 'This can’t be undone.', okLabel: 'Delete', danger: true })))
                    return;
                  const r = editing;
                  setEditing(null);
                  await api.deleteRun(r);
                }
              : null
          }
        />
      )}
    </main>
  );
}
