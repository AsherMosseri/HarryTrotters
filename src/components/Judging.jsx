import { useEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { Avatar, CloseIcon, Overlay, PlusIcon } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { isTouch, useEscape, useLocalStorage } from '../util.js';
import { shortDate, todayISO } from '../milestones.js';
import { playCue, soundContext, useWakeLock } from './MatchTimer.jsx';
import {
  QUESTION_MAX,
  TOPICS,
  WHO_MAX,
  bankOf,
  judgeSettings,
  neverPracticed,
  pickQuestion,
  questionStats,
  questionsFor,
  topicLabel,
  weakest,
} from '../../functions/shared/ftc.js';
import './ftc.css';
import { PageTitle } from './shell/ConnectionPill.jsx';

// Judging (4.0): practice for the judges' interview. A question bank anyone
// can read (team management adds, edits, orders and removes questions and
// picks who answers each), "your questions", timed practice runs with a 1–5
// "how did it go" and a note per answer, and what still needs practice.
// Every change goes through the ftcTools function (functions/shared/ftc.js).
// No coins.

const TABS = [
  ['practice', 'Practice'],
  ['questions', 'Questions'],
];
const RATINGS = [
  [1, 'Rough'],
  [2, 'Shaky'],
  [3, 'Okay'],
  [4, 'Good'],
  [5, 'Great'],
];
const first = (n = '') => n.split(' ')[0];
const avgOf = (asked) => (asked?.length ? Math.round((asked.reduce((t, a) => t + a.rating, 0) / asked.length) * 10) / 10 : null);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

function Stars({ avg }) {
  if (avg == null) return <span className="jd-avg none">Not yet</span>;
  const tone = avg >= 4 ? 'good' : avg >= 3 ? 'ok' : 'weak';
  return (
    <span className={`jd-avg ${tone}`} title={`Average ${avg} of 5`}>
      <b className="mono">{avg}</b>
      <small>/5</small>
    </span>
  );
}

function Who({ names }) {
  if (!names?.length) return <span className="muted small">Anyone</span>;
  return (
    <span className="jd-who">
      {names.map((n) => (
        <span key={n} className="jd-who-one">
          <Avatar name={n} size={18} /> {first(n)}
        </span>
      ))}
    </span>
  );
}

// Add or edit a question (team management).
function QuestionDialog({ question, roster, onSave, onClose }) {
  useEscape(onClose);
  const [text, setText] = useState(question.text || '');
  const [topic, setTopic] = useState(question.topic || 'robot');
  const [who, setWho] = useState(question.who || []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const names = [...new Set([...roster, ...who])];
  const toggle = (n) => setWho((w) => (w.includes(n) ? w.filter((x) => x !== n) : w.length >= WHO_MAX ? w : [...w, n]));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await onSave({ ...(question.id ? { id: question.id } : {}), text, topic, who });
    setBusy(false);
    if (r?.error) setError(r.error);
    else onClose();
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form className="dialog jd-dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit} aria-label={question.id ? 'Edit question' : 'Add a question'}>
          <div className="panel-head">
            <h2>{question.id ? 'Edit question' : 'Add a question'}</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <label className="field-label" htmlFor="jq-text">
            Question
          </label>
          <textarea id="jq-text" className="input description" rows={3} maxLength={QUESTION_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="What might a judge ask?" autoFocus={!isTouch} required />
          <label className="field-label" htmlFor="jq-topic">
            Topic
          </label>
          <select id="jq-topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {TOPICS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <span className="field-label">Who answers</span>
          <div className="jd-pick" role="group" aria-label="Who answers">
            {names.map((n) => (
              <button type="button" key={n} className={`chip${who.includes(n) ? ' on' : ''}`} aria-pressed={who.includes(n)} onClick={() => toggle(n)}>
                {n}
              </button>
            ))}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="row gap end dialog-actions">
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || !text.trim()}>
              {question.id ? 'Save' : 'Add question'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

// The interview's length (team management).
function LengthDialog({ settings, onSave, onClose }) {
  useEscape(onClose);
  const [minutes, setMinutes] = useState(String(settings.minutes));
  const [presentMin, setPresentMin] = useState(String(settings.presentMin));
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const r = await onSave({ minutes: Number(minutes), presentMin: Number(presentMin) });
    if (r?.error) setError(r.error);
    else onClose();
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form className="dialog jd-dialog small" onClick={(e) => e.stopPropagation()} onSubmit={submit} aria-label="Interview length">
          <div className="panel-head">
            <h2>Interview length</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">Most judging interviews are 10 minutes: a 5-minute presentation, then questions.</p>
          <div className="jd-len">
            <label>
              <span className="field-label">Whole interview (minutes)</span>
              <input className="input mono" type="number" inputMode="numeric" min="1" max="30" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </label>
            <label>
              <span className="field-label">Presentation first (minutes)</span>
              <input className="input mono" type="number" inputMode="numeric" min="0" max="29" value={presentMin} onChange={(e) => setPresentMin(e.target.value)} />
            </label>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="row gap end dialog-actions">
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary">Save</button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

// A saved run's answers.
function RunDetail({ run, canRemove, onRemove, onClose }) {
  useEscape(onClose);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog jd-dialog" role="dialog" aria-modal="true" aria-label="Practice run" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Practice, {shortDate(run.date)}</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            {run.people.map(first).join(', ')} · {run.minutes} min{run.presentMin && run.presented ? `, ${run.presentMin} presenting` : ''} · average {avgOf(run.asked) ?? '—'}
          </p>
          <ol className="jd-answers">
            {run.asked.map((a, i) => (
              <li key={i}>
                <span className="jd-q">{a.text}</span>
                <span className={`jd-rate r${a.rating}`}>
                  {a.rating} · {RATINGS[a.rating - 1][1]}
                </span>
                {a.note && <span className="jd-note">{a.note}</span>}
              </li>
            ))}
          </ol>
          <div className="row gap end dialog-actions">
            {canRemove && (
              <button type="button" className="link-btn danger" onClick={onRemove}>
                Remove this run
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// A timed practice run: who's here, the presentation, then random questions
// rated one by one, then save. The clock runs on wall time, so locking the
// phone or switching apps doesn't stop it.
export function PracticeRun({ actor, roster, bank, stats, settings, onSave, onClose }) {
  const [stage, setStage] = useState('setup'); // setup | present | questions | review
  const [people, setPeople] = useState([actor.name]);
  const [startedAt, setStartedAt] = useState(0);
  const [presentEnd, setPresentEnd] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [asked, setAsked] = useState([]); // [{ id, text, who, rating, note }]
  const [current, setCurrent] = useState(null);
  const [rating, setRating] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const live = stage === 'present' || stage === 'questions';
  useWakeLock(live);
  useEscape(onClose, stage === 'setup');
  const beeped = useRef({});
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [live]);
  const total = settings.minutes * 60;
  const leftAll = startedAt ? Math.ceil(total - (now - startedAt) / 1000) : total;
  const leftPresent = presentEnd ? Math.ceil((presentEnd - now) / 1000) : 0;
  const up = startedAt && leftAll <= 0;
  const next = (done = asked) => {
    const q = pickQuestion(bank, stats, { present: people, asked: done.map((a) => a.id) });
    setCurrent(q);
    setRating(0);
    setNote('');
  };
  const toQuestions = () => {
    setStage('questions');
    next();
  };
  // The presentation ends on its own when its time is up.
  useEffect(() => {
    if (stage === 'present' && presentEnd && now >= presentEnd) {
      if (!beeped.current.present) playCue('teleop');
      beeped.current.present = true;
      toQuestions();
    }
    if (live && up && !beeped.current.up) {
      beeped.current.up = true;
      playCue('end');
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const begin = () => {
    soundContext();
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
    if (settings.presentMin > 0) {
      setPresentEnd(t + settings.presentMin * 60000);
      setStage('present');
    } else toQuestions();
  };
  const record = () => {
    const done = rating ? [...asked, { id: current.id, text: current.text, who: current.who || [], rating, note: note.trim() }] : asked;
    setAsked(done);
    return done;
  };
  const save = async () => {
    setBusy(true);
    setError('');
    const r = await onSave({
      date: todayISO(),
      people,
      minutes: settings.minutes,
      presentMin: settings.presentMin,
      presented: !!presentEnd,
      asked: asked.map(({ id, text, rating: rt, note: n }) => ({ id, text, rating: rt, note: n })),
    });
    setBusy(false);
    if (r?.error) setError(r.error);
    else onClose(true);
  };
  const quit = async () => {
    if (asked.length && !(await confirmDialog({ title: 'Stop without saving?', body: 'The answers you rated in this run won’t be kept.', okLabel: 'Stop', danger: true }))) return;
    onClose();
  };
  const toggle = (n) => setPeople((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));

  return (
    <Overlay>
      <div className={`jd-run jd-${stage}${up ? ' jd-up' : ''}`} role="dialog" aria-modal="true" aria-label="Interview practice" data-tour="judging-run">
        <div className="jd-run-top">
          <span className="jd-run-title">Interview practice</span>
          {live && (
            <span className={`jd-run-clock mono${up ? ' up' : leftAll <= 60 ? ' soon' : ''}`} aria-label="Time left">
              {up ? 'Time’s up' : mmss(leftAll)}
            </span>
          )}
          <span className="spacer" />
          <button className="mt-icon" onClick={stage === 'setup' ? () => onClose() : quit} aria-label="Close practice">
            <CloseIcon />
          </button>
        </div>
        <div className="jd-run-body">
          {stage === 'setup' && (
            <div className="jd-card">
              <h2>Who’s practicing?</h2>
              <p className="muted small">
                {settings.minutes} minutes{settings.presentMin ? `: a ${settings.presentMin}-minute presentation, then questions` : ' of questions'}. Questions come up at random, favoring ones the people here answer and ones that need practice.
              </p>
              <div className="jd-pick" role="group" aria-label="Who’s here">
                {[...new Set([actor.name, ...roster])].map((n) => (
                  <button type="button" key={n} className={`chip${people.includes(n) ? ' on' : ''}`} aria-pressed={people.includes(n)} onClick={() => toggle(n)}>
                    {n}
                  </button>
                ))}
              </div>
              <button className="btn primary jd-big" disabled={!people.length || !bank.length} onClick={begin}>
                Start the clock
              </button>
              {!bank.length && <p className="muted small">The question bank is empty. Team management can add questions.</p>}
            </div>
          )}
          {stage === 'present' && (
            <div className="jd-card center">
              <p className="jd-phase">Presentation</p>
              <p className="jd-clock mono">{mmss(Math.max(0, leftPresent))}</p>
              <p className="muted">Tell the judges about the team and the robot. Questions start when this runs out.</p>
              <button className="btn jd-big" onClick={toQuestions}>
                Done presenting
              </button>
            </div>
          )}
          {stage === 'questions' && (
            <div className="jd-card">
              <p className="jd-phase">
                Question {asked.length + (current ? 1 : 0)}
                {up && <span className="jd-up-note"> · time’s up, finish this one</span>}
              </p>
              {current ? (
                <>
                  <p className="jd-question">{current.text}</p>
                  <p className="small">
                    <span className="muted">{topicLabel(current.topic)} · Answers: </span>
                    <Who names={current.who} />
                  </p>
                  <span className="field-label">How did it go?</span>
                  <div className="jd-rates" role="radiogroup" aria-label="How did it go?">
                    {RATINGS.map(([n, label]) => (
                      <button key={n} type="button" role="radio" aria-checked={rating === n} className={`jd-rate-btn r${n}${rating === n ? ' on' : ''}`} onClick={() => setRating(n)}>
                        <b>{n}</b>
                        <small>{label}</small>
                      </button>
                    ))}
                  </div>
                  <textarea className="input description" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="A note for next time (optional)" aria-label="Note" />
                  <div className="row gap wrap jd-run-actions">
                    <button className="btn ghost" onClick={() => next(asked)}>
                      Skip
                    </button>
                    <span className="spacer" />
                    <button className="btn" disabled={!rating && !asked.length} onClick={() => (record(), setStage('review'))}>
                      Finish
                    </button>
                    <button className="btn primary" disabled={!rating || up} onClick={() => next(record())}>
                      Next question
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="jd-question">That’s every question in the bank.</p>
                  <button className="btn primary jd-big" onClick={() => setStage('review')}>
                    Finish
                  </button>
                </>
              )}
            </div>
          )}
          {stage === 'review' && (
            <div className="jd-card">
              <h2>How it went</h2>
              <p className="muted small">
                {asked.length} {asked.length === 1 ? 'answer' : 'answers'} · average {avgOf(asked) ?? '—'}
              </p>
              <ol className="jd-answers">
                {asked.map((a, i) => (
                  <li key={i}>
                    <span className="jd-q">{a.text}</span>
                    <span className={`jd-rate r${a.rating}`}>
                      {a.rating} · {RATINGS[a.rating - 1][1]}
                    </span>
                    {a.note && <span className="jd-note">{a.note}</span>}
                  </li>
                ))}
              </ol>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="row gap jd-run-actions">
                <button className="btn ghost" onClick={quit}>
                  Don’t save
                </button>
                <span className="spacer" />
                <button className="btn primary" disabled={busy || !asked.length} onClick={save}>
                  Save this run
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}

export default function JudgingView({ actor, roster, api, runs = [], rename }) {
  const isManager = !!actor.admin;
  const [data, setData] = useState(null);
  useEffect(() => api.subscribeJudging((d) => setData(d)), [api]);
  const bank = useMemo(() => bankOf(data?.settings, data?.questions).map((q) => ({ ...q, who: (q.who || []).map(rename) })), [data, rename]);
  const settings = judgeSettings(data?.settings);
  const allRuns = useMemo(() => runs.map((r) => ({ ...r, by: rename(r.by || ''), people: (r.people || []).map(rename) })), [runs, rename]);
  const stats = useMemo(() => questionStats(allRuns), [allRuns]);
  const [tab, setTab] = useLocalStorage('judging-tab', 'practice');
  const shown = TABS.some(([id]) => id === tab) ? tab : 'practice';
  const [practicing, setPracticing] = useState(false);
  const [editing, setEditing] = useState(null);
  const [length, setLength] = useState(false);
  const [openRun, setOpenRun] = useState(null);
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');

  const never = neverPracticed(bank, stats);
  const weak = weakest(bank, stats, 5);
  const mine = questionsFor(bank, actor.name);
  const last = allRuns[0];
  const call = async (action, d) => {
    const r = await api.ftcTools(action, d);
    if (r?.error) setNote(r.error);
    return r;
  };
  const move = (i, by) => {
    const ids = bank.map((q) => q.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    call('order', { ids });
  };
  const remove = async (q) => {
    if (!(await confirmDialog({ title: 'Remove this question?', body: q.text, okLabel: 'Remove', danger: true }))) return;
    call('removeQuestion', { id: q.id });
  };
  const list = topic ? bank.filter((q) => q.topic === topic) : bank;
  const qRow = (q, i, tools = false) => {
    const s = stats.get(q.id);
    return (
      <li className="jd-row" key={q.id}>
        <span className="jd-num mono">{i + 1}</span>
        <span className="jd-row-main">
          <span className="jd-q">{q.text}</span>
          <span className="jd-meta">
            <span className="jd-topic">{topicLabel(q.topic)}</span>
            <Who names={q.who} />
            <span className="muted small">{s ? `Practiced ${s.asked}×, last ${shortDate(s.last)}` : 'Never practiced'}</span>
          </span>
        </span>
        <Stars avg={s?.avg ?? null} />
        {tools && (
          <span className="jd-tools">
            <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0 || !!topic} aria-label="Move up">
              <Icon name="chevronUp" size={16} />
            </button>
            <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === bank.length - 1 || !!topic} aria-label="Move down">
              <Icon name="chevronDown" size={16} />
            </button>
            <button className="icon-btn" onClick={() => setEditing(q)} aria-label="Edit">
              <Icon name="edit" size={16} />
            </button>
            <button className="icon-btn" onClick={() => remove(q)} aria-label="Remove">
              <Icon name="trash" size={16} />
            </button>
          </span>
        )}
      </li>
    );
  };

  return (
    <main className="content judging">
      <div className="ms-header">
        <div>
          <PageTitle>Judging</PageTitle>
          <p className="muted small">Practice the judges’ interview: the questions, who answers each, and timed runs.</p>
        </div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setPracticing(true)} data-tour="judging-practice" disabled={!data}>
          <Icon name="clock" size={16} /> Practice the interview
        </button>
      </div>
      <div className="segmented jd-tabs" role="tablist" aria-label="Judging">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={shown === id} className={`plain-seg${shown === id ? ' on' : ''}`} onClick={() => setTab(id)} data-tour={id === 'questions' ? 'judging-questions' : undefined}>
            {label}
          </button>
        ))}
      </div>
      {note && (
        <p className="form-error" role="alert" onClick={() => setNote('')}>
          {note}
        </p>
      )}
      {!data ? (
        <p className="empty">Loading…</p>
      ) : shown === 'practice' ? (
        <>
          <div className="stat-tiles ftc-stats" data-tour="judging-progress">
            <div className="stat">
              <span>Practice runs</span>
              <b>{allRuns.length}</b>
            </div>
            <div className="stat">
              <span>Never practiced</span>
              <b>
                {never.length}
                <small> of {bank.length}</small>
              </b>
            </div>
            <div className="stat">
              <span>Last run’s average</span>
              <b>{last ? (avgOf(last.asked) ?? '—') : '—'}</b>
            </div>
            <div className="stat">
              <span>
                Interview
                {isManager && (
                  <button className="text-btn jd-len-btn" onClick={() => setLength(true)}>
                    Change
                  </button>
                )}
              </span>
              <b>
                {settings.minutes}
                <small> min</small>
              </b>
            </div>
          </div>
          <section className="chart-card">
            <h2>Your questions</h2>
            {mine.length ? (
              <ol className="jd-list">
                {mine.map((q) => (
                  qRow(q, bank.indexOf(q))
                ))}
              </ol>
            ) : (
              <p className="muted small">{isManager ? 'Nobody’s picked you to answer a question yet. Pick who answers each one under Questions.' : 'You haven’t been picked to answer a question yet. Team management picks who answers each one.'}</p>
            )}
          </section>
          <div className="jd-two">
            <section className="chart-card">
              <h2>Weakest answers</h2>
              {weak.length ? (
                <ol className="jd-list">
                  {weak.map((q) => (
                    qRow(q, bank.indexOf(q))
                  ))}
                </ol>
              ) : (
                <p className="muted small">{allRuns.length ? 'Every practiced answer averages 4 or better.' : 'Practice once to see which answers need work.'}</p>
              )}
            </section>
            <section className="chart-card">
              <h2>Never practiced</h2>
              {never.length ? (
                <ol className="jd-list">
                  {never.slice(0, 6).map((q) => (
                    qRow(q, bank.indexOf(q))
                  ))}
                  {never.length > 6 && <li className="muted small jd-more">and {never.length - 6} more</li>}
                </ol>
              ) : (
                <p className="muted small">Every question has been practiced at least once.</p>
              )}
            </section>
          </div>
          <section className="chart-card">
            <h2>Past runs</h2>
            {allRuns.length ? (
              <div className="table-wrap">
                <table className="grid jd-runs">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Who</th>
                      <th className="num">Questions</th>
                      <th className="num">Average</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allRuns.map((r) => (
                      <tr key={r.id} tabIndex={0} onClick={() => setOpenRun(r)} onKeyDown={(e) => e.key === 'Enter' && setOpenRun(r)}>
                        <td className="nowrap">{shortDate(r.date)}</td>
                        <td className="muted small">{r.people.map(first).join(', ')}</td>
                        <td className="num">{r.asked?.length || 0}</td>
                        <td className="num">{avgOf(r.asked) ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted small"><WhenSure of="?JudgeRuns">No practice runs yet. Start one with Practice the interview.</WhenSure></p>
            )}
          </section>
        </>
      ) : (
        <>
          <div className="parts-filters">
            <button className={`chip${!topic ? ' on' : ''}`} onClick={() => setTopic('')}>
              All <strong>{bank.length}</strong>
            </button>
            {TOPICS.filter(([id]) => bank.some((q) => q.topic === id)).map(([id, label]) => (
              <button key={id} className={`chip${topic === id ? ' on' : ''}`} onClick={() => setTopic(topic === id ? '' : id)}>
                {label} <strong>{bank.filter((q) => q.topic === id).length}</strong>
              </button>
            ))}
            <span className="spacer" />
            {isManager && (
              <button className="btn" onClick={() => setEditing({})}>
                <PlusIcon /> Add a question
              </button>
            )}
          </div>
          {list.length ? (
            <ol className="jd-list jd-bank">
              {list.map((q) => (
                qRow(q, bank.indexOf(q), isManager)
              ))}
            </ol>
          ) : (
            <p className="empty"><WhenSure of="?Judging">No questions yet.</WhenSure></p>
          )}
        </>
      )}
      {practicing && (
        <PracticeRun
          actor={actor}
          roster={roster}
          bank={bank}
          stats={stats}
          settings={settings}
          onSave={(run) => api.ftcTools('run', run)}
          onClose={(saved) => {
            setPracticing(false);
            if (saved) setTab('practice');
          }}
        />
      )}
      {editing && <QuestionDialog question={editing} roster={roster} onSave={(q) => api.ftcTools('question', q)} onClose={() => setEditing(null)} />}
      {length && <LengthDialog settings={settings} onSave={(s) => api.ftcTools('settings', s)} onClose={() => setLength(false)} />}
      {openRun && (
        <RunDetail
          run={openRun}
          canRemove={isManager || openRun.by === actor.name}
          onClose={() => setOpenRun(null)}
          onRemove={async () => {
            if (!(await confirmDialog({ title: 'Remove this practice run?', body: 'Its ratings stop counting. This can’t be undone.', okLabel: 'Remove', danger: true }))) return;
            const r = await call('removeRun', { id: openRun.id });
            if (!r?.error) setOpenRun(null);
          }}
        />
      )}
    </main>
  );
}
