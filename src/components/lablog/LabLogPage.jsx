import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar, CloseIcon, DisplayName, Overlay, usePeople } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { Sheet } from '../PhoneChrome.jsx';
import PhotoViewer from '../PhotoViewer.jsx';
import NotebookExport, { copyText } from '../NotebookExport.jsx';
import { LabLogCard } from '../NeedsNow.jsx';
import { VoicePlayer } from '../LabLog.jsx';
import { confirmDialog } from '../Dialogs.jsx';
import { relTime, useEscape, useMedia } from '../../util.js';
import { personId } from '../../data/diff.js';
import { AREAS, MIN_SHIFT, areaById, dayLabel, dayOf, entryAreas, entryTasks, hoursOn, outcomeById } from '../../labLog.js';
import { buildNotebook, notebookMarkdown } from '../../notebook.js';
import {
  COMMENT_MAX,
  LAB_REACTIONS,
  anyFilter,
  canEditComment,
  canRemoveComment,
  dayCards,
  dayWords,
  filterLogs,
  lastLogOf,
  logIsBy,
  logStreakState,
  streakShown,
  mergeLogs,
  missingLogs,
  nextWindow,
  openBlockers,
  photosOf,
  reactionsOf,
  threadsOf,
  activeWeeks,
  weekChoices,
  weekSummary,
  weekText,
  weekWords,
} from '../../../functions/shared/labPage.js';
import { addDay, weekStart } from '../../../functions/shared/streaks.js';
import { isTeamDay } from '../../../functions/shared/school.js';
import './lablog.css';
import { PageTitle } from '../shell/ConnectionPill.jsx';

// A date filter that looks the same everywhere: Safari draws an empty date
// field as a blank box with its own minimum width, so the native field sits
// invisibly on top of our own label ("Any day" or the date).
function DateField({ label, value, min, max, onChange }) {
  const ref = useRef(null);
  const open = () => {
    try {
      ref.current?.showPicker?.();
    } catch {
      /* Not allowed here; the tap still reaches the field. */
    }
  };
  return (
    <label className="llp-field llp-date">
      <span>{label}</span>
      <span className={`llp-date-box${value ? ' set' : ''}`}>
        <span className="llp-date-text">{value ? new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Any day'}</span>
        <input ref={ref} type="date" value={value} min={min || undefined} max={max || undefined} onClick={open} onChange={(e) => onChange(e.target.value)} aria-label={`${label} date`} />
      </span>
    </label>
  );
}

// The Lab log (4.0): #lab-log's feed on its own page. You at the top (a log
// you still owe, your streak, your last log), then one card per day, newest
// first, like Trotbot's day posts in #lab-log with reactions and comments on
// each log. Blockers and Photos come from the same logs; team management
// also gets missing logs and a weekly summary. Filters page older logs in as
// you scroll (shared/labPage.js has the rules).

const first = (n) => String(n || '').split(' ')[0];
const TABS = [
  ['days', 'Days'],
  ['blockers', 'Blockers'],
  ['photos', 'Photos'],
  ['team', 'Team'],
];
const EMPTY = { person: '', area: '', from: '', to: '', q: '' };
// Nudges sent from this device today (the server keeps the real limit).
const NUDGE_KEY = 'lablog-nudged';
const readNudged = (today) => {
  try {
    const v = JSON.parse(localStorage.getItem(NUDGE_KEY) || 'null');
    return v?.day === today && Array.isArray(v.ids) ? v.ids : [];
  } catch {
    return [];
  }
};
const saveNudged = (today, ids) => {
  try {
    localStorage.setItem(NUDGE_KEY, JSON.stringify({ day: today, ids }));
  } catch {
    /* private mode */
  }
};
const hText = (h) => `${Math.round(h * 10) / 10} h`;
// Day cards drawn at first, and how many more each time the list's end comes
// into view (about two weeks of lab days). Drawing every loaded day at once
// (two months by the Team tab) made scrolling stutter on phones.
const CARDS_AT_ONCE = 10;
// How long the streak waits for the shifts and recent logs before it shows
// what it has instead of "…".
const STREAK_WAIT = 12000;
const NONE = [];
// Same items in the same order (the lists hold the same objects until one changes).
const sameItems = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]));
// The value from last time while same(last, value) holds. The ref is
// written after the draw commits, so a draw React throws away leaves it be.
function useSame(value, same) {
  const ref = useRef(value);
  const kept = same(ref.current, value) ? ref.current : value;
  useLayoutEffect(() => {
    ref.current = kept;
  });
  return kept;
}
// "Thursday, Dec 10" for each day, worked out once (it ran twice per card
// on every redraw).
const labels = new Map();
const labelOf = (day) => {
  if (!labels.has(day)) labels.set(day, dayLabel(day));
  return labels.get(day);
};

// A comment's words with @names picked out.
function CommentText({ m }) {
  const names = (m.mentions || []).filter(Boolean);
  if (!names.length) return <>{m.text}</>;
  const re = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}))`, 'g');
  return (
    <>
      {String(m.text || '')
        .split(re)
        .map((part, i) => (i % 2 ? <span key={i} className="llp-at">{part}</span> : part))}
    </>
  );
}

// The reactions row under a log: the five, with counts; tap to add yours.
function Reactions({ entry, me, onReact, busy, showNames = false, off = false }) {
  const rows = reactionsOf(entry, me);
  if (off) return null;
  return (
    <div className="llp-reacts">
      {rows.map((r) => (
        <button
          key={r.emoji}
          type="button"
          className={`llp-react hit44${r.mine ? ' mine' : ''}${r.count ? ' has' : ''}`}
          aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count ? `${r.count}: ${r.names.join(', ')}` : ''}`}
          title={r.names.join(', ')}
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onReact(r.emoji, !r.mine);
          }}
        >
          <span aria-hidden="true">{r.emoji}</span>
          {r.count > 0 && <b className="mono">{r.count}</b>}
        </button>
      ))}
      {showNames && rows.some((r) => r.count) && (
        <ul className="llp-who muted small">
          {rows
            .filter((r) => r.count)
            .map((r) => (
              <li key={r.emoji}>
                {r.emoji} {r.names.map(first).join(', ')}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

// One person's log, the way Trotbot's day card shows it, with its photos to
// tap and the reactions and comments under it.
// (It reads names through ctx.rename, not usePeople: that changes whenever
// anyone comes online, and every log on the page redrew with it.)
const LogEntry = memo(function LogEntry({ log, ctx, hours, full = false, onOpen }) {
  const areas = entryAreas(log, ctx.tasks);
  const items = entryTasks(log, ctx.tasks);
  const thread = ctx.threads[log.id] || { entry: null, comments: [] };
  const count = thread.comments.length;
  const canEdit = log.person === ctx.me || ctx.isManager;
  const open = (e) => {
    if (full || !onOpen) return;
    if (e.target.closest('button, a, audio, input, textarea, img')) return;
    onOpen(log.id);
  };
  return (
    <article className={`lablog-entry llp-entry${full ? ' full' : ''}`} aria-label={`${log.person}’s log`}>
      <div className="lablog-entry-head">
        <button className="avatar-btn" onClick={(e) => ctx.onPerson?.(log.person, e)} aria-label={log.person}>
          <Avatar name={log.person} size={full ? 34 : 28} />
        </button>
        <DisplayName as="button" name={log.person} className="name-btn" onClick={ctx.onPerson ? (e) => ctx.onPerson(log.person, e) : undefined} />
        {hours ? <span className="chip lablog-hours">{hours}<span className="llp-unit">h</span></span> : null}
        {full && <span className="muted small">{labelOf(log.day)}</span>}
        <span className="spacer" />
        {canEdit && (
          <button className="link-btn small hit44" onClick={() => ctx.onEdit(log)}>
            Edit
          </button>
        )}
      </div>
      <div className={onOpen && !full ? 'llp-body-tap' : ''} onClick={open}>
        {areas.length > 0 && (
          <div className="ll-entry-areas">
            {areas.map((a) => (
              <span key={a} className="ll-area-tag">
                <Icon name={areaById[a].icon} size={13} /> {areaById[a].label}
              </span>
            ))}
          </div>
        )}
        {items.length > 0 && (
          <ul className="ll-entry-tasks">
            {items.map((t, i) => {
              const o = outcomeById[t.outcome];
              return (
                <li key={t.id || `o${i}`} className={o ? `o-${o.id}` : ''}>
                  <Icon name={o?.icon || 'tasks'} size={15} />
                  <span>
                    {t.id && ctx.onOpenTask ? (
                      <button type="button" className="llp-task-link" onClick={() => ctx.onOpenTask(t.id)}>
                        {t.title}
                      </button>
                    ) : (
                      t.title
                    )}
                    {o && <span className="ll-entry-outcome"> · {o.label}</span>}
                    {t.blocker && <span className="ll-entry-blocker"> · {t.blocker}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {log.note && <div className="lablog-note">{log.note}</div>}
      </div>
      {log.voice?.url && <VoicePlayer voice={log.voice} />}
      {(log.photos || []).length > 0 && (
        <div className="lablog-photos">
          {log.photos.map((p, i) => (
            <button key={`${p.url}-${i}`} type="button" className="lablog-photo llp-photo-btn" onClick={() => ctx.onPhotos(log.photos, i)} aria-label={`Open photo ${i + 1} from ${first(log.person)}`}>
              <img src={p.thumbUrl || p.url} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {(log.workedWith || []).length > 0 && (
        <div className="muted small ll-entry-with">With {log.workedWith.map((n) => first(ctx.rename ? ctx.rename(n) : n)).join(', ')}</div>
      )}
      {log.blockers && !items.some((t) => t.blocker) && (
        <div className="lablog-blockers">
          <b>Blocked:</b> {log.blockers}
        </div>
      )}
      {log.next && (
        <div className="lablog-next">
          <b>Next time:</b> {log.next}
        </div>
      )}
      {(ctx.reactionsOn || ctx.commentsOn) && (
        <div className="llp-foot">
          <Reactions entry={thread.entry} me={ctx.me} off={!ctx.reactionsOn} busy={ctx.busyReact === log.id} onReact={(emoji, on) => ctx.onReact(log.id, emoji, on, !!thread.entry)} showNames={full} />
          {!full && ctx.commentsOn && (
            <button type="button" className="llp-comments-btn hit44" onClick={() => onOpen?.(log.id)} aria-label={count ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Comment'}>
              <Icon name="chat" size={16} />
              <span>{count ? <b className="mono">{count}</b> : 'Comment'}</span>
            </button>
          )}
        </div>
      )}
    </article>
  );
});

// One day: the way Trotbot posts it in #lab-log, richer. dayShifts: the
// shifts that started that day (grouped once for the page; each card used
// to go through every shift of the season, on every redraw).
const NO_SHIFTS = [];
// tick: the minute, for today's card only (a running shift's hours go up).
const DayCard = memo(function DayCard({ day, logs, dayShifts = NO_SHIFTS, ctx, onOpen, tick = 0 }) {
  const hours = hoursOn(day, dayShifts);
  const total = Math.round(Object.values(hours).reduce((t, h) => t + h, 0) * 10) / 10;
  const logged = new Set(logs.map((l) => l.person));
  const others = dayShifts.filter((s) => s.start && !logged.has(s.person));
  const atLab = [...new Set(others.filter((s) => !s.end).map((s) => s.person))];
  const stillToLog = [...new Set(others.filter((s) => s.end && s.end - s.start >= MIN_SHIFT && !atLab.includes(s.person)).map((s) => s.person))];
  const filtered = ctx.filtered;
  return (
    <section className="llp-day" aria-label={labelOf(day)}>
      <div className="llp-post-head">
        <span className="llp-bot" aria-hidden="true">
          🧪
        </span>
        <b>Trotbot</b>
        <span className="muted small">Lab log</span>
      </div>
      <div className="lablog-day">
        <div className="lablog-day-head">
          <h2 className="cmd-big llp-day-title">{labelOf(day)}</h2>
          <span className="muted small">
            <span className="mono">{logs.length}</span> {logs.length === 1 ? 'log' : 'logs'}
            {total ? (
              <>
                {' · '}
                <span className="mono">{total}</span> h at the lab
              </>
            ) : null}
          </span>
        </div>
        {logs.map((l) => (
          <LogEntry key={l.id} log={l} ctx={ctx} hours={hours[l.person]} onOpen={onOpen} />
        ))}
        {!filtered && atLab.length > 0 && <div className="muted small">At the lab now: {atLab.map(first).join(', ')}</div>}
        {!filtered && stillToLog.length > 0 && <div className="muted small">Still to log: {stillToLog.map(first).join(', ')}</div>}
      </div>
    </section>
  );
}, (a, b) => a.day === b.day && a.tick === b.tick && a.dayShifts === b.dayShifts && a.ctx === b.ctx && a.onOpen === b.onOpen && sameItems(a.logs, b.logs));

// Typing a comment, with @name suggestions.
function CommentBox({ roster, me, mentionsOn, initial = '', onSend, onCancel, label = 'Send', autoFocus = false }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [caret, setCaret] = useState(initial.length);
  const box = useRef(null);
  const before = text.slice(0, caret);
  const at = mentionsOn ? /(^|\s)@([A-Za-z][\w'-]*(?: [A-Za-z][\w'-]*)?)?$/.exec(before) : null;
  const q = (at?.[2] || '').toLowerCase();
  const picks = at
    ? roster
        .filter((n) => n !== me && (n.toLowerCase().startsWith(q) || n.toLowerCase().split(' ').some((w) => w.startsWith(q))))
        .slice(0, 5)
    : [];
  const pick = (name) => {
    const start = before.length - (at[2] || '').length - 1;
    const next = `${text.slice(0, start)}@${name} ${text.slice(caret)}`;
    setText(next);
    const pos = start + name.length + 2;
    setCaret(pos);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(pos, pos);
    });
  };
  const send = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const r = await onSend(text);
      if (r?.error) setErr(r.error);
      else setText('');
    } catch {
      setErr('That didn’t go through. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="llp-compose">
      {picks.length > 0 && (
        <div className="llp-picks" role="listbox" aria-label="Mention someone">
          {picks.map((n) => (
            <button key={n} type="button" role="option" aria-selected="false" className="llp-pick" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(n)}>
              <Avatar name={n} size={22} /> <DisplayName name={n} />
            </button>
          ))}
        </div>
      )}
      <div className="llp-compose-row">
        <textarea
          ref={box}
          className="llp-input"
          rows={1}
          value={text}
          maxLength={COMMENT_MAX}
          placeholder={mentionsOn ? 'Add a comment. @ to mention someone' : 'Add a comment'}
          aria-label="Comment"
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (picks.length) pick(picks[0]);
              else send();
            }
          }}
        />
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="btn primary" disabled={busy || !text.trim()} onClick={send}>
          {busy ? '…' : label}
        </button>
      </div>
      {err && (
        <p className="form-error small" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

// A log opened: all of it, who reacted, and its comments.
function LogSheet({ log, ctx, onClose, phone }) {
  useEscape(phone ? () => {} : onClose);
  const thread = ctx.threads[log.id] || { entry: null, comments: [] };
  const [editing, setEditing] = useState(null);
  const hours = hoursOn(log.day, ctx.shifts)[log.person];
  const body = (
    <div className="llp-sheet-body">
      <LogEntry log={log} ctx={ctx} hours={hours} full />
      {ctx.commentsOn && (
        <section className="llp-thread" aria-label="Comments">
          <h3 className="llp-thread-head">
            {thread.comments.length ? `${thread.comments.length} ${thread.comments.length === 1 ? 'comment' : 'comments'}` : 'No comments yet'}
          </h3>
          <ul className="llp-comments">
            {thread.comments.map((m) => (
              <li key={m.id} className="llp-comment">
                <Avatar name={m.by} size={28} />
                <div className="llp-comment-main">
                  <div className="llp-comment-head">
                    <DisplayName name={m.by} className="llp-comment-name" />
                    <span className="muted tiny">
                      {relTime(m.at)}
                      {m.editedAt ? ' · edited' : ''}
                    </span>
                  </div>
                  {editing === m.id ? (
                    <CommentBox
                      roster={ctx.roster}
                      me={ctx.me}
                      mentionsOn={ctx.mentionsOn}
                      initial={m.text}
                      label="Save"
                      autoFocus
                      onCancel={() => setEditing(null)}
                      onSend={async (text) => {
                        const r = await ctx.onEditComment(m, text);
                        if (!r?.error) setEditing(null);
                        return r;
                      }}
                    />
                  ) : (
                    <p className="llp-comment-text">
                      <CommentText m={m} />
                    </p>
                  )}
                  {editing !== m.id && (canEditComment(m, ctx.me) || canRemoveComment(m, ctx.me, ctx.isManager)) && (
                    <div className="llp-comment-tools">
                      {canEditComment(m, ctx.me) && ctx.editingOn && (
                        <button type="button" className="link-btn small hit44" onClick={() => setEditing(m.id)}>
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        className="link-btn small hit44 danger-text"
                        onClick={async () => {
                          const mine = m.by === ctx.me;
                          if (!(await confirmDialog({ title: mine ? 'Delete your comment?' : `Remove ${first(m.by)}’s comment?`, okLabel: mine ? 'Delete' : 'Remove', danger: true }))) return;
                          ctx.onRemoveComment(m);
                        }}
                      >
                        {m.by === ctx.me ? 'Delete' : 'Remove'}
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <CommentBox roster={ctx.roster} me={ctx.me} mentionsOn={ctx.mentionsOn} onSend={(text) => ctx.onComment(log.id, text)} />
        </section>
      )}
    </div>
  );
  const title = `${first(log.person)}’s log · ${dayWords(log.day)}`;
  if (phone)
    return (
      <Sheet title={title} onClose={onClose} className="llp-sheet">
        {body}
      </Sheet>
    );
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog llp-dialog" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
          <div className="dialog-head llp-dialog-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {body}
        </div>
      </div>
    </Overlay>
  );
}

// The filters, under the bar: Person, Area and the dates in one row (two on
// a phone), and Clear once something is set.
function Filters({ f, setF, roster, people }) {
  const set = (patch) => setF({ ...f, ...patch });
  return (
    <div className="llp-filters" role="group" aria-label="Filter logs">
      <label className="llp-field">
        <span>Person</span>
        <select value={f.person} onChange={(e) => set({ person: e.target.value })}>
          <option value="">Everyone</option>
          {roster.map((n) => (
            <option key={n} value={n}>
              {people?.labelOf ? people.labelOf(n) : n}
            </option>
          ))}
        </select>
      </label>
      <label className="llp-field">
        <span>Area</span>
        <select value={f.area} onChange={(e) => set({ area: e.target.value })}>
          <option value="">All areas</option>
          {AREAS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </label>
      <DateField label="From" value={f.from} max={f.to} onChange={(v) => set({ from: v })} />
      <DateField label="To" value={f.to} min={f.from} onChange={(v) => set({ to: v })} />
      {anyFilter(f) && (
        <button type="button" className="btn llp-clear" onClick={() => setF(EMPTY)}>
          Clear
        </button>
      )}
    </div>
  );
}

// Team management: missing logs, with a nudge.
function MissingLogs({ rows, mode, me, onNudge, nudged }) {
  const [busy, setBusy] = useState('');
  const title = mode === 'optional' ? 'No log (optional)' : 'Missing logs';
  return (
    <section className="chart-card llp-missing" aria-label={title} data-tour="lablog-missing">
      <h2>{title}</h2>
      <p className="muted small">
        {mode === 'optional' ? 'Shifts in the last two school weeks without a log. Logs are optional right now.' : 'Shifts in the last two school weeks without a log.'}
        {/* On a day off a nudge waits in their inbox (functions/labLogTools.js). */}
        {!isTeamDay(dayOf(Date.now())) && ' No school today, so a nudge goes to their inbox without a buzz.'}
      </p>
      {!rows.length ? (
        <p className="muted small">Everyone’s logged. Nice.</p>
      ) : (
        <ul className="llp-rows">
          {rows.map((r) => {
            const done = nudged.includes(r.id);
            return (
              <li key={r.id} className="llp-row">
                <Avatar name={r.person} size={28} />
                <div className="llp-row-main">
                  <DisplayName name={r.person} className="llp-row-name" />
                  <span className="muted small">
                    {r.day === dayOf(Date.now()) ? 'Today' : dayWords(r.day)} · {hText(r.ms / 3600000)}
                  </span>
                </div>
                {r.person === me ? (
                  <span className="muted small">You</span>
                ) : (
                  <button
                    type="button"
                    className="btn llp-nudge"
                    disabled={done || busy === r.id}
                    onClick={async () => {
                      setBusy(r.id);
                      try {
                        await onNudge(r);
                      } finally {
                        setBusy('');
                      }
                    }}
                  >
                    {done ? 'Nudged' : busy === r.id ? '…' : 'Nudge'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// Team management: one week, with Copy buttons.
function WeekSummary({ weeks, mon, setMon, s, loading, onCopy, onCopyNotebook }) {
  const top = Math.max(1, ...s.areas.map((a) => a.hours));
  const thisMon = weekStart(dayOf(Date.now()));
  return (
    <section className="chart-card llp-week" aria-label="Weekly summary" data-tour="lablog-week">
      <div className="llp-week-head">
        <h2>Weekly summary</h2>
        <label className="llp-field llp-week-pick">
          <span className="sr-only">Week</span>
          <select value={mon} onChange={(e) => setMon(e.target.value)}>
            {/* Break weeks with nothing in them aren't listed (shared/labPage.js weekChoices). */}
            {weeks.map((w) => (
              <option key={w} value={w}>
                {w === thisMon ? `This week (${weekWords(w)})` : w === addDay(thisMon, -7) ? `Last week (${weekWords(w)})` : weekWords(w)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {loading ? (
        <p className="muted small">Loading that week…</p>
      ) : (
        <>
          <div className="stat-tiles llp-tiles">
            <div className="stat">
              <span>Hours at the lab</span>
              <b className="mono">{s.hours}</b>
            </div>
            <div className="stat">
              <span>Tasks done</span>
              <b className="mono">{s.done.length}</b>
            </div>
            <div className="stat">
              <span>Open blockers</span>
              <b className="mono">{s.blockers.length}</b>
            </div>
            <div className="stat">
              <span>Photos</span>
              <b className="mono">{s.photos}</b>
            </div>
          </div>
          {s.areas.length > 0 && (
            <>
              <h3 className="llp-sub">Hours by area</h3>
              <ul className="llp-bars">
                {s.areas.map((a) => (
                  <li key={a.id}>
                    <span className="llp-bar-label">{a.label}</span>
                    <span className="llp-bar" aria-hidden="true">
                      <i style={{ width: `${(a.hours / top) * 100}%` }} className={a.id === 'unlogged' ? 'none' : ''} />
                    </span>
                    <b className="mono">{hText(a.hours)}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3 className="llp-sub">Who logged</h3>
          {s.loggers.length ? (
            <p className="llp-people small">
              {s.loggers.map((p) => (
                <span key={p.name} className="jd-who-one">
                  <Avatar name={p.name} size={18} /> {first(p.name)} <span className="muted mono">{p.logs}</span>
                </span>
              ))}
            </p>
          ) : (
            <p className="muted small">Nobody logged this week.</p>
          )}
          {s.unlogged.length > 0 && <p className="muted small">No log on a lab day: {s.unlogged.map((p) => `${first(p.name)} (${p.days})`).join(', ')}</p>}
          {s.done.length > 0 && (
            <>
              <h3 className="llp-sub">Tasks done</h3>
              <ul className="llp-list small">
                {s.done.map((t) => (
                  <li key={`${t.taskId || t.title}-${t.day}`}>
                    {t.title} <span className="muted">· {first(t.person)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {s.blockers.length > 0 && (
            <>
              <h3 className="llp-sub">Open blockers</h3>
              <ul className="llp-list small">
                {s.blockers.map((b) => (
                  <li key={b.key}>
                    {b.title ? <b>{b.title}</b> : null}
                    {b.title && b.blocker ? ': ' : ''}
                    {b.blocker} <span className="muted">· {first(b.person)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="llp-week-actions">
            <button type="button" className="btn" onClick={onCopy}>
              <Icon name="copy" size={16} /> Copy as text
            </button>
            <button type="button" className="btn" onClick={onCopyNotebook}>
              <Icon name="doc" size={16} /> Copy for the notebook
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export default function LabLogPage({
  actor,
  isManager,
  live: liveIn, // the newest month of logs, live, under current names
  liveFrom, // the first day `live` covers
  loadOlder, // (from, to) → Promise<logs>, under current names
  subscribeThreads, // (logIds, cb) → unsubscribe
  shifts: shiftsIn,
  tasks: tasksIn,
  roster,
  milestones,
  rename,
  exportApi,
  owed, // the logs you still owe (Today's card)
  sameFor,
  onLog,
  onSame,
  onCatchUp,
  onEdit,
  api, // { react(logId, emoji, on, hasEntry), comment(logId, text), editComment(m, text), removeComment(m), nudge(row) }
  mode, // the lab log setting: required, optional
  reactionsOn,
  commentsOn,
  mentionsOn,
  editingOn,
  ask, // { n, tab, log }
  onPerson,
  onOpenTask,
  onToast,
  shiftsReady = true, // the shifts have loaded (the streak waits for them)
  liveReady = true, // the recent logs have loaded
}) {
  const people = usePeople();
  // The same lists as last time when nothing in them changed (an update
  // elsewhere can hand over a new array of the same items), so the cards
  // don't all redraw.
  const live = useSame(liveIn || NONE, sameItems);
  const shifts = useSame(shiftsIn || NONE, sameItems);
  const tasks = useSame(tasksIn || NONE, sameItems);
  const phone = useMedia('(max-width: 760px)');
  const [tab, setTab] = useState('days');
  const [f, setF] = useState(EMPTY);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount = ['person', 'area', 'from', 'to'].filter((k) => f[k]).length;
  const [openId, setOpenId] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [busyReact, setBusyReact] = useState('');
  const tabs = TABS.filter(([id]) => id !== 'team' || isManager);
  const shown = tabs.some(([id]) => id === tab) ? tab : 'days';

  // Older logs, a few weeks at a time (shared/labPage.js nextWindow).
  const [older, setOlder] = useState([]);
  const [oldest, setOldest] = useState(liveFrom);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(!nextWindow(liveFrom));
  const loadingRef = useRef(false);
  const oldestRef = useRef(liveFrom);
  const loadMore = useCallback(async () => {
    if (loadingRef.current) return;
    const w = nextWindow(oldestRef.current);
    if (!w) return setDone(true);
    loadingRef.current = true;
    setLoading(true);
    try {
      const got = await loadOlder(w.from, w.to);
      setOlder((x) => mergeLogs(x, got));
      oldestRef.current = w.from;
      setOldest(w.from);
      if (!nextWindow(w.from)) setDone(true);
      setStreakFailed(false);
    } catch {
      onToast?.('Couldn’t load older logs. Try again.');
      return false;
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [loadOlder, onToast]);
  // Load back to a day (a From date, an older week).
  const [want, setWant] = useState('');
  useEffect(() => {
    if (want && oldest > want && !loading && !done) loadMore();
  }, [want, oldest, loading, done, loadMore]);

  const all = useMemo(() => mergeLogs(older, live || []), [older, live]);
  const tasksOf = useCallback((l) => entryTasks(l, tasks), [tasks]);
  const areasOf = useCallback((l) => entryAreas(l, tasks), [tasks]);
  const taskById = useMemo(() => new Map((tasks || []).map((t) => [t.id, t])), [tasks]);
  const filtered = useMemo(() => filterLogs(all, f, { tasksOf, areasOf }), [all, f, tasksOf, areasOf]);
  const days = useMemo(() => dayCards(filtered), [filtered]);
  // Day cards drawn so far (more as you scroll, before loading older logs).
  const [limit, setLimit] = useState(CARDS_AT_ONCE);
  useEffect(() => setLimit(CARDS_AT_ONCE), [f]);
  const moreCards = limit < days.length;
  const showMore = useCallback(() => setLimit((n) => n + CARDS_AT_ONCE), []);
  useEffect(() => setWant(f.from || ''), [f.from]);

  // Reactions and comments for the logs loaded.
  const [msgs, setMsgs] = useState([]);
  const idsKey = useMemo(
    () =>
      all
        .map((l) => l.id)
        .sort()
        .join('|'),
    [all],
  );
  useEffect(() => {
    if (!subscribeThreads || !idsKey || (!reactionsOn && !commentsOn)) return setMsgs([]);
    return subscribeThreads(idsKey.split('|'), (list) => {
      const next = list.map((m) => (m.by && rename ? { ...m, by: rename(m.by), mentions: (m.mentions || []).map(rename) } : m));
      // Unchanged reactions and comments: keep the old list (no redraw).
      setMsgs((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    });
  }, [subscribeThreads, idsKey, rename, reactionsOn, commentsOn]);
  const threads = useMemo(() => threadsOf(msgs), [msgs]);

  // A link that asked for a tab or a log (notifications, old #lab-log links).
  useEffect(() => {
    if (!ask?.n) return;
    if (ask.tab) setTab(ask.tab);
    if (ask.log) setOpenId(ask.log);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.n]);
  // A log that isn't loaded yet (an old one from a notification): load back to its day.
  useEffect(() => {
    if (openId && !all.some((l) => l.id === openId)) setWant(openId.slice(0, 10));
  }, [openId, all]);

  // The list's end: load older logs when it comes into view.
  const end = useRef(null);
  useEffect(() => {
    const el = end.current;
    if (!el || (done && !(shown === 'days' && moreCards)) || typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (shown === 'days' && moreCards ? showMore() : loadMore()), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [done, loadMore, oldest, shown, moreCards, showMore, limit]);

  // What every card reads, kept the same object between redraws (cards only
  // redraw when their own logs, shifts, reactions or comments change; they
  // used to redraw, all of them, every minute and on every update anywhere
  // in the app). The handlers read the latest props through a ref.
  const latest = useRef({});
  // Only read from taps and other events, which come after the commit.
  useLayoutEffect(() => {
    latest.current = { api, onToast, onPerson, onOpenTask, onEdit };
  });
  const hasPerson = !!onPerson;
  const hasTask = !!onOpenTask;
  const anyF = anyFilter(f);
  const ctx = useMemo(
    () => ({
      me: actor.name,
      rename,
      isManager,
      tasks: tasks || [],
      shifts: shifts || [],
      roster,
      threads,
      filtered: anyF,
      reactionsOn,
      commentsOn,
      mentionsOn,
      editingOn,
      busyReact,
      onPerson: hasPerson ? (...a) => latest.current.onPerson?.(...a) : null,
      onOpenTask: hasTask ? (...a) => latest.current.onOpenTask?.(...a) : null,
      onEdit: (...a) => latest.current.onEdit?.(...a),
      onPhotos: (photos, index) => setViewer({ photos, index }),
      onReact: async (logId, emoji, on, hasEntry) => {
        setBusyReact(logId);
        try {
          const r = await latest.current.api.react(logId, emoji, on, hasEntry);
          if (r?.note) latest.current.onToast?.(r.note.title);
        } finally {
          setBusyReact('');
        }
      },
      onComment: (logId, text) => latest.current.api.comment(logId, text),
      onEditComment: (m, text) => latest.current.api.editComment(m, text),
      onRemoveComment: (m) => latest.current.api.removeComment(m),
    }),
    [actor.name, rename, isManager, tasks, shifts, roster, threads, anyF, reactionsOn, commentsOn, mentionsOn, editingOn, busyReact, hasPerson, hasTask],
  );
  // Each day's shifts, grouped once.
  const shiftsByDay = useMemo(() => {
    const by = new Map();
    for (const s of shifts || []) {
      if (!s?.start) continue;
      const d = dayOf(s.start);
      if (!by.has(d)) by.set(d, []);
      by.get(d).push(s);
    }
    return by;
  }, [shifts]);

  // You: a log to write, your streak, your last log. The streak waits until
  // the shifts and enough logs are in: counted from only the last few weeks'
  // logs it came out too low (2, then 11 once older weeks had loaded).
  const streakNow = useMemo(() => logStreakState(actor.name, { shifts, logs: all, loadedFrom: done ? null : oldest }), [actor.name, shifts, all, done, oldest]);
  const streakReady = shiftsReady && liveReady;
  // Loading older logs for it failed (it stops trying until a load works,
  // e.g. "Load older logs"), or the shifts or recent logs haven't come after
  // a while: the badge shows what it has ("6+") instead of "…" forever.
  const [streakFailed, setStreakFailed] = useState(false);
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (streakReady) return setStalled(false);
    const t = setTimeout(() => setStalled(true), STREAK_WAIT);
    return () => clearTimeout(t);
  }, [streakReady]);
  // Back online: try again.
  useEffect(() => {
    if (!streakFailed) return;
    const again = () => setStreakFailed(false);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [streakFailed]);
  useEffect(() => {
    if (streakReady && !streakNow.known && !done && !loading && !streakFailed) loadMore().then((ok) => ok === false && setStreakFailed(true));
  }, [streakReady, streakNow.known, done, loading, loadMore, streakFailed]);
  const shownStreak = streakShown(streakNow, { ready: streakReady, shiftsReady, failed: streakFailed, stalled });
  const streak = shownStreak?.n ?? null;
  const mine = useMemo(() => lastLogOf(actor.name, all), [actor.name, all]);
  const myHours = mine ? hoursOn(mine.day, shifts)[actor.name] : 0;

  // Blockers and photos (from the logs loaded and filtered).
  const blockers = useMemo(() => openBlockers(filtered, { tasksOf, taskById }), [filtered, tasksOf, taskById]);
  const photos = useMemo(() => photosOf(filtered), [filtered]);

  // Team management.
  const today = dayOf(Date.now());
  const minute = Math.floor(Date.now() / 60000);
  const missing = useMemo(() => (isManager ? missingLogs({ shifts, logs: all, personId }) : []), [isManager, shifts, all]);
  const [nudged, setNudged] = useState(() => readNudged(today));
  // Weeks with team days, and break weeks that had lab time or logs.
  const active = useMemo(() => activeWeeks({ shifts, logs: all }), [shifts, all]);
  const weeks = useMemo(() => weekChoices(Date.now(), { has: (w) => active.has(w) }), [active]);
  const [mon, setMon] = useState(weeks[0]);
  useEffect(() => {
    if (shown === 'team') setWant(mon);
  }, [shown, mon]);
  const weekLoading = shown === 'team' && oldest > mon && !done;
  const summary = useMemo(() => weekSummary({ logs: all, shifts, mon, tasksOf, areasOf, taskById }), [all, shifts, mon, tasksOf, areasOf, taskById]);

  const openLog = openId ? all.find((l) => l.id === openId) : null;
  const isMineOpen = openLog && logIsBy(openLog.id, personId(actor.name));

  const list = (
    <div className="llp-list-col">
      {shown === 'days' &&
        (days.length ? (
          days.slice(0, limit).map((d) => <DayCard key={d.day} day={d.day} logs={d.logs} dayShifts={shiftsByDay.get(d.day)} tick={d.day === today ? minute : 0} ctx={ctx} onOpen={setOpenId} />)
        ) : (
          !loading &&
          done && (
            <div className="empty-card">
              <h2>{anyFilter(f) ? 'No logs match' : 'No logs yet'}</h2>
              <p className="muted">{anyFilter(f) ? 'Try another person, area or date, or clear the filters.' : 'Logs show up here after each lab day.'}</p>
            </div>
          )
        ))}
      {shown === 'blockers' && (
        <section className="chart-card llp-blockers" aria-label="Open blockers">
          <h2>Open blockers</h2>
          <p className="muted small">Things people got stuck on that aren’t done yet, newest first.</p>
          {!blockers.length ? (
            <p className="muted small">Nothing’s blocked right now.</p>
          ) : (
            <ul className="llp-rows">
              {blockers.map((b) => (
                <li key={b.key} className="llp-row llp-blocker">
                  <Icon name="stuck" size={18} className="llp-stuck" />
                  <div className="llp-row-main">
                    {b.title &&
                      (b.taskId && onOpenTask ? (
                        <button type="button" className="llp-task-link strong" onClick={() => onOpenTask(b.taskId)}>
                          {b.title}
                        </button>
                      ) : (
                        <b>{b.title}</b>
                      ))}
                    {b.blocker && <span className="llp-blocker-text">{b.blocker}</span>}
                    <span className="muted small">
                      {first(b.person)} · {dayWords(b.day)}
                    </span>
                  </div>
                  <button type="button" className="link-btn small hit44" onClick={() => setOpenId(b.logId)}>
                    Open log
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {shown === 'photos' &&
        (photos.length ? (
          <div className="llp-gallery" aria-label="Photos from the logs">
            {photos.map((p, i) => (
              <figure key={p.key} className="llp-shot">
                <button type="button" onClick={() => setViewer({ photos, index: i })} aria-label={`Photo from ${first(p.person)}, ${dayWords(p.day)}`}>
                  <img src={p.thumbUrl} alt="" loading="lazy" />
                </button>
                <figcaption className="muted tiny">
                  {first(p.person)} · {dayWords(p.day)}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          !loading &&
          done && (
            <div className="empty-card">
              <h2>No photos{anyFilter(f) ? ' match' : ' yet'}</h2>
              <p className="muted">Add a photo when you log, and it shows up here.</p>
            </div>
          )
        ))}
      {shown === 'team' && isManager && (
        <>
          <MissingLogs
            rows={missing}
            mode={mode}
            me={actor.name}
            nudged={nudged}
            onNudge={async (r) => {
              const res = await api.nudge(r);
              if (res?.note) return onToast?.(res.note.title);
              const next = [...new Set([...nudged, r.id])];
              setNudged(next);
              saveNudged(today, next);
              onToast?.(res?.already ? `${first(r.person)} was already nudged today.` : `Nudged ${first(r.person)}.`);
            }}
          />
          <WeekSummary
            weeks={weeks}
            mon={mon}
            setMon={setMon}
            s={summary}
            loading={weekLoading}
            onCopy={async () => onToast?.((await copyText(weekText(summary))) ? 'Copied.' : 'Couldn’t copy.')}
            onCopyNotebook={async () => {
              const nb = buildNotebook({ logs: all, shifts, tasks: tasks || [], milestones: milestones || [], from: summary.mon, to: summary.sun });
              onToast?.((await copyText(notebookMarkdown(nb))) ? 'Copied for the notebook.' : 'Couldn’t copy.');
            }}
          />
        </>
      )}
      {shown !== 'team' && (
        <div className="llp-end" ref={end} key={`${oldest}-${limit}`}>
          {shown === 'days' && moreCards ? (
            <button type="button" className="btn" onClick={showMore}>
              Show older days
            </button>
          ) : loading ? (
            <p className="muted small">Loading older logs…</p>
          ) : done ? (
            (days.length > 0 || shown !== 'days') && <p className="muted small">That’s every log since the lab log started.</p>
          ) : (
            <button type="button" className="btn" onClick={loadMore}>
              Load older logs
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <main className="content lablog-page" data-tour="lablog-page">
      <div className="ms-header llp-header">
        <div>
          <PageTitle>Lab log</PageTitle>
          <p className="muted small">What everyone did at the lab, day by day.</p>
        </div>
        <span className="spacer" />
        <button className="btn" onClick={() => setExporting(true)} aria-label="Export for the notebook" title="Export for the notebook">
          <Icon name="doc" size={16} /> <span className="llp-btn-label">Export for the notebook</span>
        </button>
      </div>

      <section className="llp-you" aria-label="You">
        {owed?.length > 0 && <LabLogCard owed={owed} sameFor={sameFor} onLog={onLog} onSame={onSame} onCatchUp={onCatchUp} compact />}
        <div className="llp-you-row">
          {/* Your logging streak: lab days you logged in a row. Not the
              shift streak on Shifts (days at the lab in a row). */}
          <div className={`llp-streak${streak ? ' on' : ''}${!shownStreak ? ' wait' : ''}`} aria-busy={!shownStreak}>
            <span className="llp-streak-badge" aria-hidden="true">
              <span className="llp-streak-num mono">{!shownStreak ? '…' : streak == null ? '–' : `${streak}${shownStreak.exact ? '' : '+'}`}</span>
            </span>
            <span className="llp-streak-text">
              <span className="muted tiny llp-streak-kind">Logging streak</span>
              <b>
                {!shownStreak
                  ? 'Counting your logs…'
                  : streak == null
                    ? 'Couldn’t count it right now'
                    : streak
                      ? `${streak === 1 && shownStreak.exact ? 'lab day' : 'lab days'} logged in a row${shownStreak.exact ? '' : ', at least'}`
                      : 'No streak yet'}
              </b>
              <span className="muted tiny">
                {!shownStreak
                  ? '\u00a0'
                  : !shownStreak.exact
                    ? 'Some older logs didn’t load. It tries again when you’re back online or load older logs.'
                    : streak
                      ? 'Days you weren’t at the lab don’t count.'
                      : 'Log your next lab day to start one.'}
              </span>
            </span>
          </div>
          {mine && (
            <div className="llp-last">
              <button type="button" className="llp-last-main" onClick={() => setOpenId(mine.id)}>
                <span className="muted tiny">Your last log · {dayWords(mine.day)}</span>
                <span className="llp-last-body">
                  {entryAreas(mine, tasks).map((a) => areaById[a]?.label).join(', ')}
                  {myHours ? ` · ${myHours} h` : ''}
                  {(mine.note || entryTasks(mine, tasks)[0]?.title) && <span className="muted"> · {mine.note || entryTasks(mine, tasks)[0]?.title}</span>}
                </span>
              </button>
              <button type="button" className="btn llp-last-edit" onClick={() => onEdit(mine)}>
                Edit
              </button>
            </div>
          )}
        </div>
      </section>

      {/* One row: the tabs, then search and a Filters button (the filters open
          under it in one line), so the logs get the page's whole width. */}
      <div className="llp-toolbar">
        <div className="segmented llp-tabs" role="tablist" aria-label="Lab log" data-tour="lablog-tabs">
          {tabs.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={shown === id} className={`plain-seg${shown === id ? ' on' : ''}`} onClick={() => setTab(id)}>
              {label}
              {id === 'blockers' && blockers.length > 0 && <span className="llp-tab-count mono">{blockers.length}</span>}
              {id === 'team' && missing.length > 0 && <span className="llp-tab-count mono">{missing.length}</span>}
            </button>
          ))}
        </div>
        {shown !== 'team' && (
          <div className="llp-filter-bar">
            <label className="llp-field llp-search">
              <span className="sr-only">Search notes and tasks</span>
              <Icon name="search" size={16} />
              <input type="search" value={f.q} placeholder="Search logs" onChange={(e) => setF({ ...f, q: e.target.value })} />
            </label>
            <button type="button" className={`btn llp-filter-btn${filtersOpen ? ' on' : ''}`} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
              <Icon name="filter" size={16} /> Filters
              {filterCount > 0 && <span className="llp-tab-count mono">{filterCount}</span>}
            </button>
          </div>
        )}
      </div>
      {shown !== 'team' && filtersOpen && <Filters f={f} setF={setF} roster={roster} people={people} />}
      {anyFilter(f) && shown !== 'team' && oldest > (f.from || '') && !done && (
        <p className="muted tiny llp-scope">Showing logs since {dayWords(oldest)}. Older ones load as you scroll.</p>
      )}

      <div className="llp-layout">{list}</div>

      {openLog && <LogSheet key={openLog.id} log={openLog} ctx={ctx} phone={phone} onClose={() => setOpenId(null)} mine={isMineOpen} />}
      {openId && !openLog && (loading || !done) && <p className="sr-only">Loading that log…</p>}
      {viewer && <PhotoViewer photos={viewer.photos} index={viewer.index} onIndex={(index) => setViewer((v) => ({ ...v, index }))} onClose={() => setViewer(null)} />}
      {exporting && (
        <NotebookExport api={exportApi} actor={actor} roster={roster} shifts={shifts} tasks={tasks || []} milestones={milestones || []} rename={rename} onClose={() => setExporting(false)} />
      )}
    </main>
  );
}
