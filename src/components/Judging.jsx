import { useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, MouseSensor, TouchSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { useSure } from '../data/heard.js';
import { WhenSure } from './Waiting.jsx';
import { Avatar, CloseIcon, Overlay, PlusIcon } from './common.jsx';
import Dialog4, { Field4 } from './Dialog4.jsx';
import NamePick from './NamePick.jsx';
import { RowMenu } from './shell/RowMenu.jsx';
import { Icon } from './shell/icons.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { isTouch, useEscape, useLocalStorage } from '../util.js';
import { shortDate, todayISO } from '../milestones.js';
import { playCue, soundContext } from './MatchTimer.jsx';
import { useWakeLock } from '../wakeLock.js';
import {
  ANSWER_MAX,
  followOrder,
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
// picks who answers each, with short answer notes the whole team can read),
// "your questions", timed practice runs with a 1–5
// "how did it go" and a note per answer, and what still needs practice.
// Every change goes through the ftcTools function (functions/shared/ftc.js).
// No coins.

const TABS = [
  ['practice', 'Progress'],
  ['questions', 'Questions'],
];
const RATINGS = [
  [1, 'Rough'],
  [2, 'Shaky'],
  [3, 'Okay'],
  [4, 'Good'],
  [5, 'Great'],
];
const NEVER_SHOWN = 6;
const first = (n = '') => n.split(' ')[0];
const avgOf = (asked) => (asked?.length ? Math.round((asked.reduce((t, a) => t + a.rating, 0) / asked.length) * 10) / 10 : null);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

function Stars({ avg }) {
  if (avg == null) return null;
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

// A question's answer notes, folded until tapped.
function Notes({ text }) {
  if (!text) return null;
  return (
    <details className="jd-notes">
      <summary>Answer notes</summary>
      <p>{text}</p>
    </details>
  );
}

// Add or edit a question (team management). Answer notes stay folded away
// until there are some.
function QuestionDialog({ question, roster, onSave, onClose }) {
  const [text, setText] = useState(question.text || '');
  const [topic, setTopic] = useState(question.topic || 'robot');
  const [who, setWho] = useState(question.who || []);
  const [notes, setNotes] = useState(question.notes || '');
  const [open, setOpen] = useState(!!question.notes);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const names = [...new Set([...roster, ...who])];
  const toggle = (n) => setWho((w) => (w.includes(n) ? w.filter((x) => x !== n) : w.length >= WHO_MAX ? w : [...w, n]));
  const submit = async () => {
    setBusy(true);
    const r = await onSave({ ...(question.id ? { id: question.id } : {}), text, topic, who, notes });
    setBusy(false);
    if (r?.error) setError(r.error);
    else onClose();
  };
  return (
    <Dialog4
      title={question.id ? 'Edit question' : 'Add a question'}
      go={question.id ? 'Save' : 'Add question'}
      cancel
      ready={!busy && !!text.trim()}
      onSubmit={submit}
      onClose={onClose}
      className="jd-dialog"
      extra={
        error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )
      }
    >
      <Field4 label="Question" id="jq-text">
        <textarea id="jq-text" className="input description" rows={3} maxLength={QUESTION_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="What might a judge ask?" autoFocus={!isTouch} required />
      </Field4>
      <Field4 label="Topic" id="jq-topic">
        <select id="jq-topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)}>
          {TOPICS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field4>
      <div className="d4-field">
        <span className="field-label">Who answers</span>
        <NamePick names={names} picked={who} onToggle={toggle} label="Who answers" />
      </div>
      {open ? (
        <Field4 label="Answer notes (optional)" id="jq-notes">
          <textarea id="jq-notes" className="input description" rows={4} maxLength={ANSWER_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="A few words to remember: the main point, a number, a story" autoFocus={!isTouch && !question.notes} />
          <span className="muted small">The whole team can read these, here and during a practice run.</span>
        </Field4>
      ) : (
        <button type="button" className="d4-more jd-add-notes" onClick={() => setOpen(true)}>
          Add answer notes <PlusIcon size={16} />
        </button>
      )}
    </Dialog4>
  );
}

// The interview's length (team management).
function LengthDialog({ settings, onSave, onClose }) {
  const [minutes, setMinutes] = useState(String(settings.minutes));
  const [presentMin, setPresentMin] = useState(String(settings.presentMin));
  const [error, setError] = useState('');
  const submit = async () => {
    const r = await onSave({ minutes: Number(minutes), presentMin: Number(presentMin) });
    if (r?.error) setError(r.error);
    else onClose();
  };
  return (
    <Dialog4
      title="Interview length"
      go="Save"
      cancel
      ready={minutes.trim() !== '' && presentMin.trim() !== ''}
      onSubmit={submit}
      onClose={onClose}
      className="jd-dialog small"
      extra={
        error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )
      }
    >
      <p className="muted small jd-len-note">Most judging interviews are 10 minutes: a 5-minute presentation, then questions.</p>
      <div className="jd-len">
        <Field4 label="Total minutes" id="jl-total">
          <input id="jl-total" className="input mono" type="number" inputMode="numeric" min="1" max="30" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field4>
        <Field4 label="Presentation minutes" id="jl-present">
          <input id="jl-present" className="input mono" type="number" inputMode="numeric" min="0" max="29" value={presentMin} onChange={(e) => setPresentMin(e.target.value)} />
        </Field4>
      </div>
    </Dialog4>
  );
}

// Reorder the questions (team management): drag one by its handle, or use the
// arrow keys on it. Nothing is saved until Save. Questions someone else adds or
// removes meanwhile come and go here too.
function OrderRow({ q, n, onKey }) {
  const drag = useDraggable({ id: q.id });
  const drop = useDroppable({ id: q.id });
  const grip = `jdo-${q.id}`;
  return (
    <li
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      className={`jd-order-row${drag.isDragging ? ' dragging' : ''}${drop.isOver && !drag.isDragging ? ' over' : ''}`}
      style={drag.transform ? { transform: `translateY(${drag.transform.y}px)` } : undefined}
    >
      <button
        type="button"
        id={grip}
        className="cl-grip"
        {...drag.attributes}
        {...drag.listeners}
        aria-label={`Move question ${n} (drag it, or use the up and down arrow keys)`}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          onKey(e.key === 'ArrowUp' ? -1 : 1);
          setTimeout(() => document.getElementById(grip)?.focus(), 60);
        }}
      >
        <Icon name="grip" size={18} />
      </button>
      <span className="jd-num mono">{n}</span>
      <span className="jd-order-q">{q.text}</span>
    </li>
  );
}
function OrderDialog({ bank, onSave, onClose }) {
  const [ids, setIds] = useState(() => bank.map((q) => q.id));
  const [moved, setMoved] = useState(false);
  // The bank as it is now, in the order made so far.
  const list = followOrder(ids, bank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }));
  const place = (from, to) => {
    if (from < 0 || to < 0 || to >= list.length) return;
    const next = list.map((q) => q.id);
    next.splice(to, 0, ...next.splice(from, 1));
    setIds(next);
    setMoved(true);
  };
  const at = (id) => list.findIndex((q) => q.id === id);
  const submit = async () => {
    // Nothing moved: someone else's new order isn't put back.
    if (!moved || list.every((q, i) => q.id === bank[i]?.id)) return onClose();
    setBusy(true);
    const r = await onSave({ ids: list.map((q) => q.id) });
    setBusy(false);
    if (r?.error) setError(r.error);
    else onClose();
  };
  return (
    <Dialog4
      title="Reorder questions"
      go={busy ? 'Saving…' : 'Save'}
      cancel
      ready={!busy}
      onSubmit={submit}
      onClose={onClose}
      className="jd-dialog"
      extra={
        error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )
      }
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => e.over && place(at(e.active.id), at(e.over.id))}>
        <ol className="jd-order">
          {list.map((q, i) => (
            <OrderRow key={q.id} q={q} n={i + 1} onKey={(by) => place(i, i + by)} />
          ))}
        </ol>
      </DndContext>
    </Dialog4>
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
              <NamePick names={[...new Set([actor.name, ...roster])]} picked={people} onToggle={toggle} label="Who’s here" />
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
                  {/* Folded each time, so people answer before they look. */}
                  <Notes key={current.id} text={current.notes} />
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
  const noRuns = useSure('?JudgeRuns') && !runs.length;
  const allRuns = useMemo(() => runs.map((r) => ({ ...r, by: rename(r.by || ''), people: (r.people || []).map(rename) })), [runs, rename]);
  const stats = useMemo(() => questionStats(allRuns), [allRuns]);
  const [tab, setTab] = useLocalStorage('judging-tab', 'practice');
  const shown = TABS.some(([id]) => id === tab) ? tab : 'practice';
  const [practicing, setPracticing] = useState(false);
  const [editing, setEditing] = useState(null);
  const [length, setLength] = useState(false);
  const [ordering, setOrdering] = useState(false);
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
  const remove = async (q) => {
    if (!(await confirmDialog({ title: 'Remove this question?', body: q.text, okLabel: 'Remove', danger: true }))) return;
    call('removeQuestion', { id: q.id });
  };
  const list = topic === 'never' ? never : topic === 'mine' ? mine : topic ? bank.filter((q) => q.topic === topic) : bank;
  const practiceBtn = (
    <button className="btn primary" onClick={() => setPracticing(true)} data-tour="judging-practice" disabled={!data}>
      <Icon name="clock" size={16} /> Practice the interview
    </button>
  );
  const seeNever = () => {
    setTopic('never');
    setTab('questions');
    document.querySelector('.app-scroll')?.scrollTo(0, 0);
  };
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
            {s && <span className="muted small">{`Practiced ${s.asked}×, last ${shortDate(s.last)}`}</span>}
          </span>
          <Notes text={q.notes} />
        </span>
        <Stars avg={s?.avg ?? null} />
        {tools && (
          <RowMenu
            label="More for this question"
            className="jd-tools"
            items={[
              { label: 'Edit', icon: 'edit', run: () => setEditing(q) },
              { label: 'Remove', icon: 'trash', danger: true, run: () => remove(q) },
            ]}
          />
        )}
      </li>
    );
  };

  const yours = mine.length > 0 && (
    <section className="chart-card">
      <h2>Your questions</h2>
      <ol className="jd-list">{mine.map((q) => qRow(q, bank.indexOf(q)))}</ol>
    </section>
  );

  return (
    <main className="content judging">
      <div className="ms-header">
        <div>
          <PageTitle>Judging</PageTitle>
          <p className="muted small">Practice the judges’ interview: the questions, who answers each, and timed runs.</p>
        </div>
        <span className="spacer" />
        {!(shown === 'practice' && noRuns) && practiceBtn}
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
        !allRuns.length ? (
          // Nothing practiced yet: the one thing to do, and the questions you were picked for.
          <>
            <WhenSure of="?JudgeRuns" lines={3}>
              <div className="empty-card" data-tour="judging-progress">
                <h2>No practice runs yet</h2>
                <p className="muted">
                  {settings.minutes} minutes{settings.presentMin ? `: present for ${settings.presentMin}, then answer` : ' of'} questions picked at random. Rate each answer, and this page shows what needs work.
                </p>
                {practiceBtn}
              </div>
            </WhenSure>
            {yours}
          </>
        ) : (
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
                <b>{avgOf(last.asked) ?? '—'}</b>
              </div>
              <div className="stat">
                <span>
                  Interview{' '}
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
            {yours}
            {weak.length + never.length > 0 && (
              <div className={weak.length && never.length ? 'jd-two' : undefined}>
                {weak.length > 0 && (
                  <section className="chart-card">
                    <h2>Weakest answers</h2>
                    <ol className="jd-list">{weak.map((q) => qRow(q, bank.indexOf(q)))}</ol>
                  </section>
                )}
                {never.length > 0 && (
                  <section className="chart-card">
                    <h2>Never practiced</h2>
                    <ol className="jd-list">{never.slice(0, NEVER_SHOWN).map((q) => qRow(q, bank.indexOf(q)))}</ol>
                    {never.length > NEVER_SHOWN && (
                      <button className="text-btn jd-more" onClick={seeNever}>
                        See all {never.length} in Questions <Icon name="chevron" size={14} />
                      </button>
                    )}
                  </section>
                )}
              </div>
            )}
            <section className="chart-card">
              <h2>Past runs</h2>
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
            </section>
          </>
        )
      ) : (
        <>
          <div className="jd-bar">
            {bank.length > 0 && (
              <select className="input jd-filter" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Show">
                <option value="">All questions ({bank.length})</option>
                {TOPICS.filter(([id]) => id === topic || bank.some((q) => q.topic === id)).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label} ({bank.filter((q) => q.topic === id).length})
                  </option>
                ))}
                {(mine.length > 0 || topic === 'mine') && <option value="mine">Yours ({mine.length})</option>}
                {((allRuns.length > 0 && never.length > 0) || topic === 'never') && <option value="never">Never practiced ({never.length})</option>}
              </select>
            )}
            {isManager && (
              <>
                <button className="btn" onClick={() => setEditing({})}>
                  <PlusIcon /> Add a question
                </button>
                <RowMenu
                  label="More"
                  items={[
                    bank.length > 1 && { label: 'Reorder questions', icon: 'order', run: () => setOrdering(true) },
                    { label: 'Interview length', icon: 'clock', run: () => setLength(true) },
                  ]}
                />
              </>
            )}
          </div>
          {list.length ? (
            <ol className="jd-list jd-bank">{list.map((q) => qRow(q, bank.indexOf(q), isManager))}</ol>
          ) : (
            <p className="empty">
              <WhenSure of={['?Judging', '?JudgeRuns']}>{bank.length ? 'None of the questions match this.' : 'No questions yet.'}</WhenSure>
            </p>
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
      {ordering && <OrderDialog bank={bank} onSave={(d) => api.ftcTools('order', d)} onClose={() => setOrdering(false)} />}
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
