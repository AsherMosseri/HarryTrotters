import { useEffect, useMemo, useRef, useState } from 'react';
import { AutoTextarea, CloseIcon, Overlay, usePeople } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { useEscape } from '../util.js';
import { VoiceButton, VoicePlayer } from './LabLog.jsx';
import {
  AREAS,
  MIN_SHIFT,
  areaById,
  areasFrom,
  areasOfSubteams,
  chipById,
  chipChoices,
  composeNote,
  dayOf,
  entryAreas,
  entryTasks,
  logFields,
  nextOutcome,
  outcomeById,
  overlapped,
  prefillLog,
  previousLog,
  sameAsLast,
  samePreview,
  shiftName,
  shiftsOn,
  shortDay,
  sortAreas,
  splitNote,
  taskArea,
  taskMoves,
} from '../labLog.js';
import { spanWords } from '../../functions/shared/autoshift.js';

// 4.0's lab log: one screen, filled in from what the app knows (labLog.js
// prefillLog), with "Same as last time" saving in one tap. It saves the same
// fields as the step-by-step log (LabLog.jsx), which everyone without 4.0
// still gets.

const MAX_PHOTOS = 4;
const firstName = (n) => (n || '').split(' ')[0];
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
// "Same as Thu" (a log from this week) or "Same as Dec 2".
export const sameLabel = (day, now = Date.now()) => {
  const d = new Date(`${day}T12:00`);
  const days = Math.round((new Date(`${dayOf(now)}T12:00`) - d) / 86400000);
  return `Same as ${days < 7 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
};
// "Lunch shift · 11:50–12:35 · 45 min" (with the day in front when it isn't today).
export function shiftLine(day, list, now = Date.now()) {
  const ended = (list || []).filter((s) => s.start);
  const front = day && day !== dayOf(now) ? `${shortDay(day)} · ` : '';
  if (!ended.length) return front.replace(/ · $/, '');
  const ms = ended.reduce((t, s) => t + ((s.end ?? now) - s.start), 0);
  if (ended.length > 1) return `${front}${ended.length} shifts · ${spanWords(ms)}`;
  const s = ended[0];
  return `${front}${shiftName(s)} · ${clock(s.start)}–${clock(s.end ?? now)} · ${spanWords(ms)}`;
}

// "Fri, Dec 11 · After school · 1 h 45 min" (a catch-up row).
export function dayLine(day, list) {
  const ended = (list || []).filter((s) => s.start && s.end);
  const ms = ended.reduce((t, s) => t + (s.end - s.start), 0);
  if (ended.length !== 1) return `${shortDay(day)}${ended.length ? ` · ${ended.length} shifts · ${spanWords(ms)}` : ''}`;
  const s = ended[0];
  const when = s.auto === 'lunch' ? 'Lunch' : s.auto === 'after' ? 'After school' : `${clock(s.start)}–${clock(s.end)}`;
  return `${shortDay(day)} · ${when} · ${spanWords(ms)}`;
}

// The form state from a saved log (editing it).
function fromSaved(log, tasks) {
  const { line, chips } = splitNote(log.note, log.chips || []);
  return {
    picks: entryTasks(log, tasks).map((t) => ({ id: t.id || null, title: t.title, area: t.area, outcome: t.outcome || 'progress', blocker: t.blocker || '' })),
    areas: entryAreas(log, tasks),
    line,
    chips,
    workedWith: log.workedWith || [],
  };
}

export function QuickLogDialog({
  day,
  person,
  mine = true,
  log,
  shift,
  mode,
  tasks,
  logs,
  shifts,
  subteams,
  loadTouched,
  subscribeChips,
  onSave,
  onCancel,
  onSkip,
  onQuick,
  uploadPhoto,
  uploadVoice,
  deleteVoice,
  // 4.0's easier Tasks: make a task from a Stuck line or from something you
  // worked on that isn't on the board yet. (data) → the new task's id, or null.
  onMakeTask = null,
}) {
  const people = usePeople();
  const nameOf = (n) => firstName(people?.rename ? people.rename(n) : n);
  const now = Date.now();
  const live = useMemo(() => (tasks || []).filter((t) => !t.deletedAt), [tasks]);
  const byId = useMemo(() => new Map(live.map((t) => [t.id, t])), [live]);
  const dayShifts = useMemo(() => (shift ? [shift] : shiftsOn(day, person, shifts).filter((s) => s.end)), [shift, day, person, shifts]);
  const shiftSub = dayShifts.map((s) => s.subteam).filter(Boolean).at(-1) || '';
  // Filled in once, when it opens: from the saved log, or from what the app knows.
  const [start] = useState(() =>
    log ? { ...fromSaved(log, tasks), suggested: [] } : (() => {
      const f = prefillLog({ day, person, shift, tasks, shifts, logs, touched: [], subteams, now });
      return { ...f, line: f.note, chips: [] };
    })(),
  );
  const [picks, setPicks] = useState(start.picks);
  const [pickedForYou, setPickedForYou] = useState(!log && start.picks.length > 0); // the app ticked some
  const [suggested, setSuggested] = useState(start.suggested);
  const removed = useRef(new Set());
  const [areas, setAreas] = useState(log ? start.areas : null); // null: worked out from the tasks
  const [line, setLine] = useState(start.line || '');
  const [chips, setChips] = useState(start.chips || []);
  const [photos, setPhotos] = useState(log?.photos || []);
  const [voice, setVoice] = useState(log?.voice || null);
  const [workedWith, setWorkedWith] = useState(start.workedWith || []);
  const [shownPeople, setShownPeople] = useState(() => [...new Set([...(start.workedWith || []), ...overlapped(dayShifts, person, shifts, now)])]);
  const [more, setMore] = useState(false);
  const [allChips, setAllChips] = useState(false);
  const [picking, setPicking] = useState(false);
  const [someone, setSomeone] = useState(false);
  const [q, setQ] = useState('');
  // Stuck lines already made into tasks (by the blocking text), and a task being made.
  const [madeFrom, setMadeFrom] = useState([]);
  const [making, setMaking] = useState('');
  const [counts, setCounts] = useState({});
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const shiftMs = mode === 'end' && shift ? now - shift.start : Infinity;
  const [quick, setQuick] = useState(mode === 'end' && !!onQuick && shiftMs < MIN_SHIFT);
  const camera = useRef(null);

  // Tasks touched that day (opened, moved, commented on: labLog.js touchedOn)
  // join the ticked ones as they load, unless you took one off.
  useEffect(() => {
    let on = true;
    if (!log)
      Promise.resolve(loadTouched?.())
        .then((ids) => {
          if (!on || !ids?.length) return;
          setPicks((list) => {
            const have = new Set(list.map((p) => p.id));
            const add = ids
              .map((id) => byId.get(id))
              .filter((t) => t && !have.has(t.id) && !removed.current.has(t.id))
              .map((t) => ({ id: t.id, title: t.title || 'Untitled task', area: taskArea(t), outcome: t.status === 'done' ? 'done' : 'progress', blocker: '' }));
            if (add.length) setPickedForYou(true);
            return add.length ? [...list, ...add].slice(0, 12) : list;
          });
          setSuggested((list) => list.filter((id) => !ids.includes(id)));
        })
        .catch(() => {});
    const off = subscribeChips?.(setCounts);
    return () => {
      on = false;
      off?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shownAreas = areas ? sortAreas([...new Set([...areas, ...picks.map((p) => p.area)])]) : areasFrom(picks, shiftSub, subteams);
  const prev = useMemo(() => previousLog(person, logs, day), [person, logs, day]);
  // Chips: last time's first, then the areas' (ordered once, so they don't jump while you tap).
  const chipList = useMemo(
    () => chipChoices(allChips ? AREAS.map((a) => a.id) : shownAreas, prev, counts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allChips, shownAreas.join(), prev?.id, Object.keys(counts).length],
  );
  const shownChips = allChips ? chipList : chipList.slice(0, 6);
  const same = useMemo(
    () => (!log && prev ? sameAsLast(prev, { day, person, shift, tasks, shifts, subteams, now }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [log, prev, day, person, shift, tasks, shifts],
  );

  const today = day === dayOf(now);
  const closable = mode !== 'missing' || !!onCancel;
  useEscape(() => closable && !busy && onCancel?.(), closable);

  const setPick = (i, patch) => setPicks(picks.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const untick = (i) => {
    const p = picks[i];
    if (p.id) {
      removed.current.add(p.id);
      if (byId.has(p.id)) setSuggested([p.id, ...suggested.filter((x) => x !== p.id)]);
    }
    setPicks(picks.filter((_, j) => j !== i));
  };
  const addTask = (t) => {
    removed.current.delete(t.id);
    setPicks([...picks, { id: t.id, title: t.title || 'Untitled task', area: taskArea(t), outcome: 'progress', blocker: '' }]);
    setSuggested(suggested.filter((x) => x !== t.id));
    setPicking(false);
    setQ('');
  };
  const toggleArea = (a) => {
    const cur = shownAreas;
    setAreas(cur.includes(a) ? cur.filter((x) => x !== a) : sortAreas([...cur, a]));
  };
  const addPhotos = async (files) => {
    setErr('');
    const list = [...files].filter((f) => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length);
    if (!list.length) return;
    setBusy('photos');
    try {
      const up = [];
      for (const f of list) up.push(await uploadPhoto(f));
      setPhotos((p) => [...p, ...up].slice(0, MAX_PHOTOS));
    } catch (e) {
      setErr(e.message || 'Couldn’t add that photo.');
    } finally {
      setBusy('');
    }
  };
  const addVoice = async (blob, ms) => {
    setErr('');
    setBusy('voice');
    try {
      setVoice(await uploadVoice(blob, ms));
    } catch (e) {
      setErr(e.message || 'Couldn’t save the voice note.');
    } finally {
      setBusy('');
    }
  };

  const send = async (form, kind) => {
    if (busy) return;
    setBusy(kind);
    setErr('');
    try {
      const fields = logFields({ areas: form.areas, picks: form.picks, note: form.note, chips: form.chips, photos: form.photos || [], voice: form.voice || null, workedWith: form.workedWith });
      // A log from before 3.0 keeps its written blockers unless a task now says what's blocking it.
      if (!fields.blockers && log?.blockers) fields.blockers = log.blockers;
      await onSave(fields, {
        done: taskMoves(form.picks, tasks).done,
        blocked: [],
        // Chips counted once per log (labChips): the ones new in this save.
        chips: fields.chips.filter((id) => !(log?.chips || []).includes(id)),
      });
      setBusy('');
    } catch (e) {
      setErr(e.message || 'Couldn’t save it. Try again.');
      setBusy('');
    }
  };
  const save = () =>
    send({ areas: shownAreas, picks: picks.map((p) => ({ ...p, outcome: p.outcome || 'progress' })), note: composeNote(line, chips), chips, photos, voice, workedWith }, 'save');

  if (quick)
    return (
      <Overlay>
        <div className="panel-backdrop center ll-backdrop">
          <div className="dialog ll-sheet ll-quick" role="dialog" aria-label="Quick visit">
            <div className="ll-quick-body">
              <span className="ll-quick-icon" aria-hidden="true">
                <Icon name="clock" size={28} />
              </span>
              <h2>Quick visit</h2>
              <p className="muted">
                You’ve been here {shiftMs < 60000 ? 'under a minute' : <span className="mono">{spanWords(shiftMs)}</span>}. Nothing to log for that.
              </p>
            </div>
            {err && <div className="casino-error">{err}</div>}
            <div className="ll-quick-actions">
              <button
                className="btn primary ll-big"
                disabled={!!busy}
                onClick={async () => {
                  setBusy('quick');
                  try {
                    await onQuick();
                  } catch (e) {
                    setErr(e.message || 'Couldn’t end your shift. Try again.');
                    setBusy('');
                  }
                }}
              >
                <Icon name="check" size={20} /> Quick visit, nothing to log
              </button>
              <button className="link-btn small" disabled={!!busy} onClick={() => setQuick(false)}>
                Log it anyway
              </button>
              {onCancel && (
                <button className="link-btn small" disabled={!!busy} onClick={onCancel}>
                  Not yet, keep my shift going
                </button>
              )}
            </div>
          </div>
        </div>
      </Overlay>
    );

  const kicker =
    mode === 'end' && shift
      ? `Ending your ${shiftName(shift).toLowerCase()} · ${spanWords(shiftMs)}`
      : !mine
        ? `${firstName(person)}’s log · ${shortDay(day)}`
        : shiftLine(day, dayShifts, now) || (today ? 'Today' : shortDay(day));
  const pickable = live
    .filter((t) => t.status !== 'done' && !picks.some((p) => p.id === t.id))
    .filter((t) => !q.trim() || (t.title || '').toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number((b.assignees || []).includes(person)) - Number((a.assignees || []).includes(person)) || (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 8);
  const roster = (people?.roster || []).filter((n) => n !== person && !shownPeople.includes(n));

  return (
    <Overlay>
      <div className="panel-backdrop center ll-backdrop">
        <div className="dialog ll-sheet ql-sheet" role="dialog" aria-label="Lab log">
          <div className="ll-head">
            <div className="ll-head-row">
              <div className="ll-titles">
                <span className="ll-kicker">{kicker}</span>
                <h2>What did you do?</h2>
              </div>
              {closable && (
                <button
                  className="icon-btn"
                  onClick={onCancel}
                  disabled={!!busy}
                  aria-label={mode === 'end' ? 'Not yet, keep my shift going' : 'Close'}
                  title={mode === 'end' ? 'Not yet, keep my shift going' : 'Close'}
                >
                  <CloseIcon />
                </button>
              )}
            </div>
          </div>

          <div className="ll-body ql-body">
            {same && (
              <button type="button" className="ll-same ql-same" onClick={() => send(same, 'same')} disabled={!!busy}>
                <Icon name="repeat" size={18} />
                <span>
                  <b>{busy === 'same' ? 'Saving…' : `${sameLabel(prev.day, now)}, save it`}</b>
                  <small>{samePreview(same, nameOf)}</small>
                </span>
              </button>
            )}

            <section className="ql-sec" aria-label="Tasks you worked on">
              <h3 className="ll-label">
                Tasks you worked on{pickedForYou && picks.length > 0 && <span className="ql-label-note"> · picked for you</span>}
              </h3>
              <div className="ql-tasks">
                {picks.map((p, i) => (
                  <div key={p.id || `else-${i}`} className="ql-task">
                    <div className="ql-task-row">
                      <button type="button" className="ql-tick on" aria-label={`Take off “${p.title}”`} onClick={() => untick(i)}>
                        <Icon name="check" size={14} />
                      </button>
                      <span className="ql-task-main">
                        <span className="ql-task-title">{p.title}</span>
                        <span className="ql-task-sub">{areaById[p.area]?.label}</span>
                      </span>
                      <button
                        type="button"
                        className={`ql-pill o-${p.outcome || 'progress'}`}
                        aria-label={`How it went: ${outcomeById[p.outcome || 'progress'].label}. Tap to change.`}
                        onClick={() => setPick(i, { outcome: nextOutcome(p.outcome || 'progress') })}
                      >
                        {p.outcome === 'done' && <Icon name="check" size={14} />}
                        {outcomeById[p.outcome || 'progress'].label}
                        <Icon name="chevronDown" size={13} className="ql-pill-more" />
                      </button>
                    </div>
                    {p.outcome === 'stuck' && (
                      <input
                        className="input ll-short ql-blocker"
                        value={p.blocker || ''}
                        onChange={(e) => setPick(i, { blocker: e.target.value })}
                        placeholder="What’s blocking it?"
                        maxLength={300}
                        aria-label={`What’s blocking “${p.title}”?`}
                      />
                    )}
                    {p.outcome === 'stuck' && onMakeTask && mine && (p.blocker || '').trim().length > 2 && (
                      madeFrom.includes(p.blocker.trim()) ? (
                        <p className="ql-made" role="status">
                          <Icon name="check" size={14} /> Made it a task
                        </p>
                      ) : (
                        <button
                          type="button"
                          className="link-btn ql-make"
                          disabled={making === `stuck-${i}`}
                          onClick={async () => {
                            const text = p.blocker.trim();
                            setMaking(`stuck-${i}`);
                            const id = await onMakeTask({
                              title: text.slice(0, 120),
                              description: `What’s blocking “${p.title}” (from ${firstName(person)}’s lab log, ${shortDay(day)}).`,
                            });
                            setMaking('');
                            if (id) setMadeFrom((m) => [...m, text]);
                          }}
                        >
                          <Icon name="plus" size={14} /> {making === `stuck-${i}` ? 'Making it…' : 'Make this a task?'}
                        </button>
                      )
                    )}
                  </div>
                ))}
                {suggested
                  .map((id) => byId.get(id))
                  .filter(Boolean)
                  .map((t) => (
                    <button key={t.id} type="button" className="ql-task ql-suggest" onClick={() => addTask(t)}>
                      <span className="ql-tick" aria-hidden="true" />
                      <span className="ql-task-title">{t.title || 'Untitled task'}</span>
                      <span className="ql-add">tap to add</span>
                    </button>
                  ))}
                {picking ? (
                  <div className="ql-picker">
                    <input
                      className="input ll-short"
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Find a task"
                      aria-label="Find a task"
                      autoFocus
                    />
                    {pickable.map((t) => (
                      <button key={t.id} type="button" className="ql-pick-row" onClick={() => addTask(t)}>
                        <Icon name="plus" size={15} />
                        <span className="ql-task-title">{t.title || 'Untitled task'}</span>
                        <span className="ql-task-sub">{areaById[taskArea(t)]?.label}</span>
                      </button>
                    ))}
                    {!pickable.length && <p className="muted small">No open task matches that.</p>}
                    {onMakeTask && mine && q.trim().length > 2 && (
                      <button
                        type="button"
                        className="ql-pick-row ql-else"
                        disabled={making === 'else'}
                        onClick={async () => {
                          const title = q.trim().slice(0, 120);
                          setMaking('else');
                          const sub = subteams?.[0] || '';
                          const id = await onMakeTask({ title, status: 'in_progress', subteam: sub, description: `Added from ${firstName(person)}’s lab log, ${shortDay(day)}.` });
                          setMaking('');
                          if (id) addTask({ id, title, subteam: sub, status: 'in_progress', assignees: [person] });
                        }}
                      >
                        <Icon name="plus" size={15} />
                        <span className="ql-task-title">{making === 'else' ? 'Making it…' : `Something else: make “${q.trim().slice(0, 60)}” a task`}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <button type="button" className="ll-more ql-another" onClick={() => setPicking(true)}>
                    <Icon name="plus" size={15} /> Another task
                  </button>
                )}
              </div>
            </section>

            <section className="ql-sec" aria-label="What you did">
              <h3 className="ll-label">What you did</h3>
              <div className="ll-chips" role="group" aria-label="What you did">
                {shownChips.map((c) => {
                  const on = chips.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`chip ll-chip ql-chip${on ? ' on' : ''}`}
                      aria-pressed={on}
                      onClick={() => setChips(on ? chips.filter((x) => x !== c.id) : [...chips, c.id])}
                    >
                      {on && <Icon name="check" size={13} />}
                      {c.text}
                    </button>
                  );
                })}
                {!allChips && chipList.length > 0 && (
                  <button type="button" className="chip ll-chip ql-chip-more" onClick={() => setAllChips(true)}>
                    <Icon name="plus" size={13} /> More
                  </button>
                )}
              </div>
            </section>

            <AutoTextarea
              className="input ll-note ql-line"
              value={line}
              onChange={(e) => setLine(e.target.value)}
              placeholder="Add a line (optional). Tap the mic on your keyboard to talk."
              maxLength={800}
              maxHeight={120}
              rows={1}
              aria-label="Add a line (optional)"
            />

            <div className="ql-extras">
              {photos.length < MAX_PHOTOS && (
                <button type="button" className="chip ll-chip ql-extra" disabled={busy === 'photos'} onClick={() => camera.current?.click()}>
                  <Icon name="camera" size={16} /> {busy === 'photos' ? 'Adding…' : photos.length ? 'Another photo' : 'Photo'}
                </button>
              )}
              {shownPeople.map((n) => {
                const on = workedWith.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    className={`chip ll-chip ql-with${on ? ' on' : ''}`}
                    aria-pressed={on}
                    onClick={() => setWorkedWith(on ? workedWith.filter((x) => x !== n) : [...workedWith, n])}
                  >
                    With {nameOf(n)}
                    {on && <Icon name="check" size={13} />}
                  </button>
                );
              })}
              {roster.length > 0 && (
                <button type="button" className="chip ll-chip ql-chip-more" aria-expanded={someone} onClick={() => setSomeone(!someone)}>
                  <Icon name="plus" size={13} /> Someone
                </button>
              )}
              <input
                ref={camera}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => {
                  addPhotos(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
            {someone && (
              <div className="ll-chips ql-people" role="group" aria-label="Who else was there">
                {roster.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="chip ll-chip"
                    onClick={() => {
                      setShownPeople([...shownPeople, n]);
                      setWorkedWith([...workedWith, n]);
                      setSomeone(false);
                    }}
                  >
                    {nameOf(n)}
                  </button>
                ))}
              </div>
            )}
            {(photos.length > 0 || voice) && (
              <div className="ll-attached">
                {photos.map((p, i) => (
                  <span key={p.url} className="lablog-photo">
                    <img src={p.thumbUrl || p.url} alt="" />
                    <button type="button" className="lablog-photo-x" aria-label="Remove photo" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>
                      <CloseIcon />
                    </button>
                  </span>
                ))}
                {voice && (
                  <span className="ll-voice-row">
                    <VoicePlayer voice={voice} />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Remove voice note"
                      onClick={() => {
                        if (voice.url !== log?.voice?.url) deleteVoice?.(voice);
                        setVoice(null);
                      }}
                    >
                      <CloseIcon />
                    </button>
                  </span>
                )}
              </div>
            )}

            <button type="button" className="ll-more ql-more" aria-expanded={more} onClick={() => setMore(!more)}>
              <Icon name={more ? 'chevronUp' : 'plus'} size={15} /> {more ? 'Less' : 'More: areas, voice note'}
            </button>
            {more && (
              <div className="ql-more-body">
                <h3 className="ll-label">Areas</h3>
                <div className="ll-areas" role="group" aria-label="Areas">
                  {[...areasOfSubteams(subteams), ...AREAS.map((a) => a.id).filter((a) => !areasOfSubteams(subteams).includes(a))].map((id) => {
                    const a = areaById[id];
                    const on = shownAreas.includes(id);
                    return (
                      <button key={id} type="button" className={`ll-area${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleArea(id)}>
                        <Icon name={a.icon} size={22} />
                        <span>{a.label}</span>
                        <span className="ll-tick" aria-hidden="true">
                          {on && <Icon name="check" size={14} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!voice && (
                  <div className="ll-extras ql-voice">
                    <VoiceButton disabled={busy === 'voice'} busy={busy === 'voice'} onRecorded={addVoice} onError={setErr} />
                  </div>
                )}
              </div>
            )}
            {err && <div className="casino-error">{err}</div>}
          </div>

          <div className="ll-foot ql-foot">
            {mode === 'end' && onSkip && (
              <button type="button" className="btn ll-skip" onClick={onSkip} disabled={!!busy}>
                Skip
              </button>
            )}
            <button type="button" className="btn primary ql-save" data-tour="lablog-save" disabled={!shownAreas.length || !!busy} onClick={save}>
              {busy === 'save' ? 'Saving…' : 'Save log'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// "Logged. Nice work.": a short message that fades by itself (4.0). It sits
// at the bottom and never covers the next thing to do.
// at: when it was shown (timers count from then, even if it's drawn again).
export function LabToast({ lines = [], ended = false, at = Date.now(), onDone }) {
  const [out, setOut] = useState(() => Date.now() - at >= 3200);
  useEffect(() => {
    const a = setTimeout(() => setOut(true), Math.max(0, at + 3200 - Date.now()));
    const b = setTimeout(() => onDone?.(), Math.max(0, at + 3600 - Date.now()));
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Overlay>
      <div className={`ql-toast${out ? ' out' : ''}`} role="status" aria-live="polite" onClick={() => onDone?.()}>
        <span className="ql-toast-check" aria-hidden="true">
          <Icon name="check" size={18} />
        </span>
        <span className="ql-toast-text">
          <b>Logged. Nice work.{ended ? ' Your shift is over.' : ''}</b>
          {lines.length > 0 && (
            <small>
              {lines
                .slice(0, 2)
                .map((l) => `${l.num} ${l.text}`)
                .join(' · ')}
            </small>
          )}
        </span>
      </div>
    </Overlay>
  );
}

// Missed logs as one short list ("2 shifts not logged"), each with "Same as
// Thu" (one tap) and Edit. Blocking (the lab log is required): it stays until
// every day is logged. Otherwise it's opened from Today's card and closes.
// owed: labLog.js owedDays; sameFor(day): the "Same as last time" form for
// that day, or null; done: days logged while it's open.
export function LabCatchUp({ owed, done = [], sameFor, blocking, onSame, onEdit, onClose, onSkip }) {
  const people = usePeople();
  const nameOf = (n) => firstName(people?.rename ? people.rename(n) : n);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEscape(() => !blocking && onClose?.(), !blocking);
  const rows = [...owed.map((o) => ({ ...o, logged: false })), ...done.filter((d) => !owed.some((o) => o.day === d.day)).map((d) => ({ ...d, logged: true }))].sort((a, b) =>
    a.day.localeCompare(b.day),
  );
  const left = owed.length;
  return (
    <Overlay>
      <div className="panel-backdrop center ll-backdrop">
        <div className="dialog ll-sheet ql-catch" role="dialog" aria-label="Catch up on lab logs">
          <div className="ll-head">
            <div className="ll-head-row">
              <div className="ll-titles">
                <span className="ll-kicker">{left ? `${left} ${left === 1 ? 'shift' : 'shifts'} not logged yet` : 'All caught up'}</span>
                <h2>Catch up in one go</h2>
              </div>
              {!blocking && (
                <button className="icon-btn" onClick={onClose} aria-label="Close" title="Close">
                  <CloseIcon />
                </button>
              )}
            </div>
          </div>
          <div className="ll-body">
            {rows.map((o) => {
              const same = !o.logged ? sameFor(o.day) : null;
              return (
                <div key={o.day} className={`ql-catch-row${o.logged ? ' logged' : ''}`}>
                  <div className="ql-catch-head">
                    <b>{dayLine(o.day, o.shifts)}</b>
                    {o.logged && (
                      <span className="ql-logged">
                        Logged <Icon name="check" size={13} />
                      </span>
                    )}
                  </div>
                  {!o.logged && same && <p className="ql-catch-sub">{samePreview(same.form, nameOf)}</p>}
                  {!o.logged && (
                    <div className="ql-catch-actions">
                      {same && (
                        <button
                          type="button"
                          className="btn ql-catch-btn"
                          disabled={!!busy}
                          onClick={async () => {
                            setBusy(o.day);
                            setErr('');
                            try {
                              await onSame(o.day, same.form);
                            } catch (e) {
                              setErr(e.message || 'Couldn’t save it. Try again.');
                            }
                            setBusy('');
                          }}
                        >
                          {busy === o.day ? 'Saving…' : same.label}
                        </button>
                      )}
                      <button type="button" className={`btn ql-catch-btn${same ? '' : ' primary'}`} disabled={!!busy} onClick={() => onEdit(o.day)}>
                        {same ? 'Edit' : 'Log it'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {err && <div className="casino-error">{err}</div>}
            <p className="muted small ql-catch-how">
              “Same as” copies your last log’s open tasks, what you did and who you worked with, then saves. Change anything later from its card in #lab-log.
            </p>
            {onSkip && (
              <button className="link-btn small preview-skip" onClick={onSkip}>
                Skip (preview)
              </button>
            )}
          </div>
          <div className="ll-foot">
            <button type="button" className="btn primary ql-save" disabled={blocking && left > 0} onClick={onClose}>
              {blocking && left > 0 ? `${left} left to log` : 'Done, back to the app'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
