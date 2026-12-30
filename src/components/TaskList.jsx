import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import DayInput from './DayInput.jsx';
import { STATUSES } from '../config.js';
import { dueInfo, useMedia } from '../util.js';
import { Avatar, CloseIcon, usePeople } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { andList, doneBy, dueChoices, grabTasks, mineGroups, parseQuickAdd, planLines, shortNames, teamGroups, undoDone } from '../../functions/shared/tasks.js';
import { shortDate } from '../milestones.js';
import { CaughtUp } from './shell/CaughtUp.jsx';
import { useSure } from '../data/heard.js';

// 4.0's easier Tasks (functions/shared/tasks.js has the logic): one task row
// everywhere (a circle that finishes the task in one tap, with Undo; swipe
// right on a phone does the same), the quick-add line, and the Mine and Team
// lists. Workspace.jsx gives everything here what it needs through
// TaskKitContext, so Today, Tasks and milestones share it.
//
// kit: { me, today, weekStart, renames, recent: Map(id → task before Done),
//   finish(task), undo(id), add(parsed) → Promise, more(parsed), canSwipe }

export const TaskKitContext = createContext(null);
export const useTaskKit = () => useContext(TaskKitContext);

const statusOf = Object.fromEntries(STATUSES.map((s) => [s.id, s]));
const first = (n = '') => n.split(' ')[0];
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : 0);
// How long Undo stays on a finished row.
export const UNDO_MS = 5000;

// The circle's state for the whole app: finish(task) moves it to Done through
// the usual update (activity, notifications and everything the server does
// on Done stay the same), and keeps the task as it was for UNDO_MS so its row
// can offer Undo. A second tap, a double tap or a tap from another list on a
// task already finishing does nothing; Undo works once.
export function useCircle(update, tasksRef) {
  const [recent, setRecent] = useState(() => new Map());
  const busy = useRef(new Set());
  const timers = useRef(new Map());
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);
  const drop = (id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setRecent((m) => {
      if (!m.has(id)) return m;
      const n = new Map(m);
      n.delete(id);
      return n;
    });
  };
  const finish = async (task) => {
    if (!task || task.status === 'done' || busy.current.has(task.id)) return;
    busy.current.add(task.id);
    setRecent((m) => new Map(m).set(task.id, task));
    timers.current.set(
      task.id,
      setTimeout(() => {
        busy.current.delete(task.id);
        drop(task.id);
      }, UNDO_MS),
    );
    const ok = await update(task, { status: 'done' });
    // A refusal (the error is already shown): the row goes back.
    if (ok === false) {
      busy.current.delete(task.id);
      drop(task.id);
    }
  };
  const undo = async (id) => {
    const before = recent.get(id);
    if (!before) return;
    drop(id);
    busy.current.delete(id);
    const now = tasksRef.current?.find((t) => t.id === id) || { ...before, status: 'done' };
    if (now.status !== 'done') return;
    await update(now, undoDone(before));
  };
  return { recent, finish, undo };
}

// Swipe right to finish (phones). A short sideways drag that's clearly not a
// scroll moves the row; past the line, letting go finishes the task.
function useSwipe(on, onSwipe) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    let start = null;
    let dx = 0;
    let sliding = false;
    const LINE = 88;
    const down = (e) => {
      if (e.touches.length !== 1) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      dx = 0;
      sliding = false;
    };
    const move = (e) => {
      if (!start) return;
      const x = e.touches[0].clientX - start.x;
      const y = e.touches[0].clientY - start.y;
      if (!sliding) {
        if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) return void (start = null);
        if (x < 12 || Math.abs(x) < Math.abs(y) * 1.5) return;
        sliding = true;
        el.classList.add('sliding');
      }
      e.preventDefault();
      dx = Math.max(0, Math.min(x, 160));
      el.style.setProperty('--swipe', `${dx}px`);
      el.classList.toggle('past', dx >= LINE);
    };
    const up = () => {
      if (!start) return;
      start = null;
      if (!sliding) return;
      el.classList.remove('sliding', 'past');
      el.style.setProperty('--swipe', '0px');
      if (dx >= LINE) onSwipe.current();
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
    };
  }, [on, onSwipe]);
  return ref;
}

// The one task row: circle, title, status · subteam, (who), due. A row whose
// task was just finished shows it struck through, with Undo.
// group: the person whose group this row sits under (Team): a task shared
// with others shows "+N" so it's clear it's the same task under each of them.
export function TaskRow({ task, onOpen, showWho = false, tour = false, group = '' }) {
  const kit = useTaskKit();
  const people = usePeople();
  const before = kit?.recent.get(task.id);
  const doneNow = !!before;
  const shown = before || task;
  const st = statusOf[shown.status];
  const due = dueInfo(shown.dueDate, doneNow ? 'todo' : shown.status);
  const swipeTo = useRef(() => {});
  swipeTo.current = () => kit?.finish(task);
  const ref = useSwipe(!!kit?.canSwipe && !doneNow && task.status !== 'done', swipeTo);
  const who = (task.assignees || []).slice(0, 3);
  const also = group ? (task.assignees || []).filter((n) => n !== group) : [];
  const dueText = due ? <span className={`tk-due ${due.tone || 'none'}`} title={due.title}>{due.label}</span> : null;
  return (
    <li className={`tk-row${doneNow ? ' tk-done' : ''}`} ref={ref} data-flip={task.id}>
      <span className="tk-swipe-under" aria-hidden="true">
        <Icon name="check" size={18} /> Done
      </span>
      <div className="tk-face">
        {doneNow ? (
          <span className="tk-circle on" aria-hidden="true">
            <Icon name="check" size={16} />
          </span>
        ) : (
          <button
            type="button"
            className={`tk-circle s-${task.status}`}
            style={{ '--c': st?.color }}
            onClick={() => kit?.finish(task)}
            aria-label={`Mark “${task.title || 'Untitled'}” done`}
            title="Mark done"
            data-tour={tour ? 'task-circle' : undefined}
          />
        )}
        <button type="button" className="tk-main" onClick={() => onOpen(task.id)}>
          <span className="tk-title">{task.title || 'Untitled'}</span>
          {!doneNow && (
            <span className="tk-sub">
              {/* Phones: the due date sits here, under the title, so long titles get the row's width. */}
              {dueText && <span className="tk-sub-due">{dueText} · </span>}
              {[st?.short || st?.label, task.subteam, task.status === 'blocked' && task.blockedReason].filter(Boolean).join(' · ')}
            </span>
          )}
        </button>
        {doneNow ? (
          <button type="button" className="tk-undo" onClick={() => kit.undo(task.id)}>
            Undo
          </button>
        ) : (
          <>
            {showWho && who.length > 0 && (
              <span className="tk-who" title={who.map((n) => people?.labelOf?.(n) || n).join(', ')}>
                {who.map((n) => (
                  <Avatar key={n} name={n} size={22} />
                ))}
              </span>
            )}
            {also.length > 0 && (
              <span className="tk-shared" title={`Also on it: ${also.map((n) => people?.labelOf?.(n) || n).join(', ')}`} aria-label={`Shared with ${also.length} more`}>
                <Icon name="person" size={12} />+{also.length}
              </span>
            )}
            {dueText && <span className="tk-due-side">{dueText}</span>}
          </>
        )}
      </div>
    </li>
  );
}

// The quick-add line. Typing shows what it will add as chips (title, who,
// when); tapping a chip fixes it. Add saves it; More details opens the full
// form with all of it filled in. compact: Today's smaller version.
// bar: 4.0 Tasks' bar stuck above the bottom nav, with More options (the full form) always there.
// A phone's narrow box cuts the long hint off ("…@Le"): a shorter one there.
const QA_SHORT = 'Add “Fix intake @Sam fri”';
export function QuickAdd({ compact = false, placeholder = 'Add a task: “Fix intake @Leonard fri”', tour = false, bar = false }) {
  const narrow = useMedia('(max-width: 480px)');
  const tiny = useMedia('(max-width: 360px)');
  const kit = useTaskKit();
  const people = usePeople();
  const [text, setText] = useState('');
  const [fix, setFix] = useState({}); // { assignees?, dueDate? }: what a chip tap set
  const [open, setOpen] = useState(''); // '' | 'who' | 'when'
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const input = useRef(null);
  const roster = people?.roster || [];
  const parsed = useMemo(
    () =>
      parseQuickAdd(text, {
        me: kit.me,
        people: roster,
        renames: kit.renames,
        displays: new Map(roster.map((n) => [n, people?.displayOf?.(n) || '']).filter(([, d]) => d)),
        today: kit.today,
        subteamOf: (n) => people?.infoOf?.(n)?.subteams?.[0] || '',
      }),
    [text, kit.me, kit.today, kit.renames, roster, people],
  );
  const assignees = fix.assignees || parsed.assignees;
  const dueDate = fix.dueDate !== undefined ? fix.dueDate : parsed.dueDate;
  const waiting = !fix.assignees && parsed.mentions.find((m) => !m.name);
  const ready = !!parsed.title && !waiting && !busy;
  const subteam = fix.assignees ? people?.infoOf?.(assignees[0] || kit.me)?.subteams?.[0] || '' : parsed.subteam;
  const data = { title: parsed.title, assignees, dueDate, subteam };
  const reset = () => {
    setText('');
    setFix({});
    setOpen('');
  };
  const add = async (e) => {
    e?.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      const ok = await kit.add(data);
      if (ok !== false) {
        setSaved(parsed.title);
        reset();
        setTimeout(() => setSaved(''), 2500);
      }
    } finally {
      setBusy(false);
    }
  };
  const label = (n) => (n === kit.me ? 'You' : first(n));
  const toggle = (n) => {
    const cur = assignees;
    const next = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n];
    setFix({ ...fix, assignees: next.length ? next : [kit.me] });
  };
  const ordered = [kit.me, ...roster.filter((n) => n !== kit.me)];
  const when = dueDate
    ? (() => {
        const d = dueInfo(dueDate, 'todo');
        return d && ['Today', 'Tomorrow'].includes(d.label) ? d.label : `${new Date(`${dueDate}T12:00`).toLocaleDateString(undefined, { weekday: 'short' })}, ${shortDate(dueDate)}`;
      })()
    : 'No date';
  return (
    <form className={`qa${compact ? ' qa-compact' : ''}${bar ? ' qa-bar' : ''}`} onSubmit={add} data-tour={tour ? 'quick-add' : undefined}>
      <div className="qa-line">
        <input
          ref={input}
          className="qa-input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!e.target.value) setFix({});
          }}
          placeholder={tiny ? 'Add a task' : narrow ? QA_SHORT : placeholder}
          aria-label="Quick add a task"
          enterKeyHint="done"
          autoCapitalize="sentences"
          maxLength={300}
        />
        <button className="btn primary qa-add" disabled={!ready}>
          {busy ? 'Adding…' : 'Add'}
        </button>
        {bar && (
          <button
            type="button"
            className="icon-btn qa-more-btn"
            aria-label="More options"
            title="More options"
            onClick={() => kit.more(text.trim() ? { ...data, title: parsed.title || text.trim() } : {})}
          >
            <Icon name="sliders" size={20} />
          </button>
        )}
      </div>
      {text.trim() ? (
        <div className="qa-will" aria-live="polite">
          <span className="qa-will-label">Will add:</span>
          <button type="button" className={`qa-chip${parsed.title ? '' : ' warn'}`} onClick={() => input.current?.focus()}>
            {parsed.title || 'Type what to do'}
          </button>
          {waiting ? (
            <button type="button" className="qa-chip warn" onClick={() => setOpen(open === 'who' ? '' : 'who')} aria-expanded={open === 'who'}>
              <Icon name="person" size={14} /> {waiting.choices ? `Which ${waiting.text.slice(1)}?` : `Who’s ${waiting.text.slice(1)}?`}
            </button>
          ) : (
            <button type="button" className="qa-chip" onClick={() => setOpen(open === 'who' ? '' : 'who')} aria-expanded={open === 'who'}>
              <Icon name="person" size={14} /> {assignees.map(label).join(', ')}
            </button>
          )}
          <button type="button" className="qa-chip" onClick={() => setOpen(open === 'when' ? '' : 'when')} aria-expanded={open === 'when'}>
            <Icon name="clock" size={14} /> {when}
          </button>
          <button type="button" className="link-btn qa-more" onClick={() => kit.more({ ...data, title: parsed.title || text.trim() })}>
            {bar ? 'More options' : 'More details'}
          </button>
        </div>
      ) : saved ? (
        <p className="qa-saved" role="status">
          <Icon name="check" size={14} /> Added “{saved}”
        </p>
      ) : null}
      {open === 'who' && text.trim() && (
        <div className="qa-pick" role="group" aria-label="Who">
          {(waiting?.choices ? [...waiting.choices, kit.me] : ordered).map((n) => (
            <button
              type="button"
              key={n}
              className={`person${!waiting && assignees.includes(n) ? ' on' : ''}`}
              onClick={() => (waiting ? setFix({ ...fix, assignees: [n] }) : toggle(n))}
            >
              <Avatar name={n} size={20} /> {label(n)}
            </button>
          ))}
        </div>
      )}
      {open === 'when' && text.trim() && (
        <div className="qa-pick" role="group" aria-label="When">
          {dueChoices(kit.today).map((c) => (
            <button
              type="button"
              key={c.id}
              className={`chip${dueDate === c.day ? ' on' : ''}`}
              onClick={() => {
                setFix({ ...fix, dueDate: c.day });
                setOpen('');
              }}
            >
              {c.label}
            </button>
          ))}
          <button
            type="button"
            className={`chip${!dueDate ? ' on' : ''}`}
            onClick={() => {
              setFix({ ...fix, dueDate: '' });
              setOpen('');
            }}
          >
            No date
          </button>
          <DayInput className="input qa-date" value={dueDate || ''} onPick={(day) => setFix({ ...fix, dueDate: day })} aria-label="Pick a day" />
        </div>
      )}
    </form>
  );
}

function Group({ label, tasks, tone = '', onOpen, showWho, tourFirst }) {
  if (!tasks.length) return null;
  return (
    <section className="tk-group">
      <h3 className={`tk-group-head ${tone}`}>
        {label} <span className="tk-count">{tasks.length}</span>
      </h3>
      <ul className="tk-list">
        {tasks.map((t, i) => (
          <TaskRow key={t.id} task={t} onOpen={onOpen} showWho={showWho} tour={tourFirst && i === 0} />
        ))}
      </ul>
    </section>
  );
}

// A team task to pick up (Mine, when you have none): one nobody has gets Take
// it, someone else's shows who has it. Tapping the row opens the task. No
// circle here, so a tap can't finish a task that isn't yours.
function GrabRow({ task, onOpen }) {
  const kit = useTaskKit();
  const people = usePeople();
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false); // someone else just took it, and who isn't here yet
  const who = task.assignees || [];
  // Who took it is in: the row follows the task again (free later: Take it is back).
  useEffect(() => {
    if (who.length) setGone(false);
  }, [who.length]);
  const due = dueInfo(task.dueDate, task.status);
  return (
    <li className="tk-row" data-flip={task.id}>
      <div className="tk-face tk-grab">
        <button type="button" className="tk-main" onClick={() => onOpen(task.id)}>
          <span className="tk-title">{task.title || 'Untitled'}</span>
          <span className="tk-sub">{[due?.label, who.length ? who.map((n) => people?.labelOf?.(n) || n).join(', ') : gone ? 'Just taken' : 'No one has it', task.subteam].filter(Boolean).join(' · ')}</span>
        </button>
        {!who.length && !gone && (
          <button
            type="button"
            className="btn tk-take"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                if ((await kit.take(task)) === false) setGone(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            Take it
          </button>
        )}
      </div>
    </li>
  );
}

// Tasks just finished stay where they were (with Undo) until Undo runs out.
function withRecent(tasks, recent) {
  if (!recent.size) return tasks;
  return tasks.map((t) => recent.get(t.id) || t);
}

// Mine: your open tasks in one list, grouped Overdue / This week / Later,
// soonest due first, and Done this week folded up.
export function MineList({ tasks, onOpen, filter = (t) => t, onTeam }) {
  const kit = useTaskKit();
  const [showDone, setShowDone] = useState(false);
  const all = withRecent(tasks || [], kit.recent);
  const g = mineGroups(all.filter(filter), kit.me, kit.today, kit.weekStart);
  const done = mineGroups(tasks || [], kit.me, kit.today, kit.weekStart).doneWeek.filter((t) => !kit.recent.has(t.id));
  const empty = !g.overdue.length && !g.week.length && !g.later.length;
  const g0 = empty ? mineGroups(all, kit.me, kit.today, kit.weekStart) : g;
  const none = !g0.overdue.length && !g0.week.length && !g0.later.length;
  // Nothing of yours: a few of the team's to pick up. (No kit.take: nothing to pick up.)
  const grab = none ? grabTasks(all, kit.me) : [];
  const sure = useSure('Tasks');
  const firstGroup = g.overdue.length ? 'overdue' : g.week.length ? 'week' : 'later';
  return (
    <div className="tk-mine">
      {/* Quick add is the bar at the bottom of the page (Workspace.jsx). Nothing open: the pet card (audit T9). */}
      {empty && !none && <p className="tk-empty">No tasks match.</p>}
      {none && (
        <CaughtUp
          me={kit.me}
          sure={sure}
          className="tk-caught"
          text={grab.length ? 'Nothing on your plate. You could pick one of these up.' : 'Nothing on your plate. Add one at the bottom.'}
          next={onTeam && !grab.length ? { label: 'See Team tasks', onClick: onTeam } : null}
        />
      )}
      {grab.length > 0 && (
        <section className="tk-group">
          <h3 className="tk-group-head">Open team tasks</h3>
          <ul className="tk-list">
            {grab.map((t) => (
              <GrabRow key={t.id} task={t} onOpen={onOpen} />
            ))}
          </ul>
          {onTeam && (
            <button type="button" className="link-btn tk-see-team" onClick={onTeam}>
              See all team tasks
            </button>
          )}
        </section>
      )}
      <Group label="Overdue" tone="bad" tasks={g.overdue} onOpen={onOpen} tourFirst={firstGroup === 'overdue'} />
      <Group label="This week" tasks={g.week} onOpen={onOpen} tourFirst={firstGroup === 'week'} />
      <Group label="Later" tasks={g.later} onOpen={onOpen} tourFirst={firstGroup === 'later'} />
      {done.length > 0 && (
        <section className="tk-group tk-folded">
          <button type="button" className="tk-fold" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            Done this week <span className="tk-count">{done.length}</span>
            <Icon name={showDone ? 'chevronUp' : 'chevronDown'} size={16} />
          </button>
          {showDone && (
            <ul className="tk-list">
              {done.map((t) => (
                <li key={t.id} className="tk-row tk-was">
                  <div className="tk-face">
                    <span className="tk-circle on" aria-hidden="true">
                      <Icon name="check" size={16} />
                    </span>
                    <button type="button" className="tk-main" onClick={() => onOpen(t.id)}>
                      <span className="tk-title">{t.title || 'Untitled'}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

// Team: everyone's open tasks, by person, with overdue ones flagged.
export function TeamList({ tasks, onOpen, filter = (t) => t, onPerson, onMine }) {
  const kit = useTaskKit();
  const people = usePeople();
  const rename = people?.rename || ((n) => n);
  const sure = useSure('Tasks');
  const groups = teamGroups(withRecent(tasks || [], kit.recent).filter(filter), kit.today, rename);
  if (!groups.length && teamGroups(withRecent(tasks || [], kit.recent), kit.today, rename).length) return <p className="tk-empty">No tasks match.</p>;
  if (!groups.length)
    return <CaughtUp me={kit.me} sure={sure} className="tk-caught" title="No open tasks" text="The whole team is caught up. Nice." next={onMine ? { label: 'Your tasks', onClick: onMine } : null} />;
  return (
    <div className="tk-team">
      {groups.map((g) => (
        <section key={g.name || '-none'} className="tk-group">
          <h3 className="tk-person">
            {g.name ? (
              <button type="button" className="tk-person-btn" onClick={() => onPerson?.(g.name)}>
                <Avatar name={g.name} size={26} />
                <PersonName name={g.name} me={g.name === kit.me} label={people?.labelOf?.(g.name)} />
              </button>
            ) : (
              <span className="tk-person-btn">
                <span className="tk-nobody" aria-hidden="true">
                  <Icon name="person" size={14} />
                </span>
                <span>No one yet</span>
              </span>
            )}
            <span className="tk-count">{g.tasks.length}</span>
            {g.overdue > 0 && <span className="tk-flag">{g.overdue} overdue</span>}
          </h3>
          <ul className="tk-list">
            {g.tasks.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={onOpen} group={g.name} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// A group's name on one line: the display name, then the real name small and
// muted (cut off with … when it doesn't fit), instead of "nick (Full Name)"
// wrapping onto two centered lines.
function PersonName({ name, me, label }) {
  if (me) return <span className="tk-pname">You</span>;
  const nick = label && label !== name && label.endsWith(`(${name})`) ? label.slice(0, -(name.length + 2)).trim() : '';
  if (!nick) return <span className="tk-pname">{label || name}</span>;
  return (
    <span className="tk-pname">
      {nick} <span className="tk-pfull">{name}</span>
    </span>
  );
}

// What the team finished since Monday, newest first (a task just finished
// with the circle waits until its Undo runs out).
export const doneThisWeek = (tasks, kit) =>
  (tasks || [])
    .filter((t) => !t.deletedAt && t.status === 'done' && toMs(t.completedAt) >= kit.weekStart && !kit.recent.has(t.id))
    .sort((a, b) => toMs(b.completedAt) - toMs(a.completedAt));

// Done this week, with names (Today, 4.0): what the team finished since Monday.
// bare: just the list (4.0's Today folds it under its own row).
export function DoneThisWeek({ tasks, onOpen, max = 6, bare = false }) {
  const kit = useTaskKit();
  const people = usePeople();
  const [all, setAll] = useState(false);
  const list = doneThisWeek(tasks, kit);
  if (!list.length) return null;
  const everyone = people?.roster || [];
  const shown = all ? list : list.slice(0, max);
  return (
    <section className={`today-sec tk-week${bare ? ' bare' : ''}`}>
      {!bare && (
        <div className="sec-head">
          <h2>Done this week</h2>
          <span className="tk-count">{list.length}</span>
        </div>
      )}
      <ul className="tk-week-list">
        {shown.map((t) => {
          const who = shortNames(doneBy(t), everyone);
          return (
            <li key={t.id}>
              <button type="button" className="tk-week-row" onClick={() => onOpen(t.id)}>
                <span className="tk-week-check" aria-hidden="true">
                  <Icon name="check" size={13} />
                </span>
                <span className="tk-week-title">{t.title || 'Untitled'}</span>
                {who.length > 0 && <span className="tk-week-who">{andList(who)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {list.length > max && (
        <button type="button" className="text-btn more" onClick={() => setAll(!all)}>
          {all ? 'Show less' : `${list.length - max} more`}
        </button>
      )}
    </section>
  );
}

// Team management's Monday card (Today, 4.0): "What's the plan this week?"
// Each line becomes a task with the quick-add rules (@name, a day). It's up
// on the week's first three team days (Monday to Wednesday in a usual week),
// until it's planned or set aside (planDue).
export function WeekPlanCard({ onDone }) {
  const kit = useTaskKit();
  const people = usePeople();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // Closed it's one line and a button; the box to type in opens on a tap.
  const [open, setOpen] = useState(false);
  const roster = people?.roster || [];
  const lines = planLines(text).map((l) =>
    parseQuickAdd(l, {
      me: kit.me,
      people: roster,
      renames: kit.renames,
      displays: new Map(roster.map((n) => [n, people?.displayOf?.(n) || '']).filter(([, d]) => d)),
      today: kit.today,
      subteamOf: (n) => people?.infoOf?.(n)?.subteams?.[0] || '',
    }),
  );
  const good = lines.filter((l) => l.ready);
  const add = async () => {
    if (!good.length || busy) return;
    setBusy(true);
    let n = 0;
    try {
      for (const l of good) if (await kit.add({ title: l.title, assignees: l.assignees, dueDate: l.dueDate, subteam: l.subteam })) n++;
    } finally {
      setBusy(false);
    }
    if (n) onDone(n);
  };
  const who = (l) => l.assignees.map((n) => (n === kit.me ? 'You' : first(n))).join(', ');
  if (!open)
    return (
      <section className="nn-card wp-card wp-closed" aria-label="This week’s plan">
        <div className="wp-line">
          <span className="grow">
            <b>Plan the week</b>
            <small>One line for each task</small>
          </span>
          <button type="button" className="btn primary" onClick={() => setOpen(true)}>
            Plan
          </button>
          <button type="button" className="icon-btn" aria-label="Not this week" title="Not this week" onClick={() => onDone(0)}>
            <CloseIcon />
          </button>
        </div>
      </section>
    );
  return (
    <section className="nn-card wp-card" aria-label="This week’s plan">
      <p className="nn-kicker">Monday plan</p>
      <h2 className="nn-title">What’s the plan this week?</h2>
      <textarea
        className="input wp-text"
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'One task a line, like:\nMount the shooter @Leonard wed\nPortfolio pages @Emma fri'}
        aria-label="This week’s plan, one task a line"
      />
      {lines.length > 0 && (
        <ul className="wp-lines">
          {lines.map((l, i) => (
            <li key={i} className={l.ready ? '' : 'wp-bad'}>
              <b>{l.title || 'Type what to do'}</b>
              <span>
                {l.mentions.some((m) => !m.name) ? `Who’s ${l.mentions.find((m) => !m.name).text.slice(1)}?` : who(l)}
                {l.dueDate ? ` · ${new Date(`${l.dueDate}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="wp-actions">
        <button type="button" className="btn primary" disabled={!good.length || busy} onClick={add}>
          {busy ? 'Adding…' : good.length ? `Add ${good.length} ${good.length === 1 ? 'task' : 'tasks'}` : 'Add tasks'}
        </button>
        <button type="button" className="link-btn" onClick={() => onDone(0)}>
          Not this week
        </button>
      </div>
    </section>
  );
}
