import { Icon } from './shell/icons.jsx';
import { Quiet, WhenSure } from './Waiting.jsx';
import { useSure } from '../data/heard.js';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SUBTEAMS, SUBTEAM_COLORS, STATUSES } from '../config.js';
import {
  MILESTONE_STATES,
  addDays,
  daysBetween,
  milestoneProgress,
  milestoneState,
  mondayOf,
  parseDay,
  shortDate,
  todayISO,
} from '../milestones.js';
import { Avatar, AvatarStack, CloseIcon, DraftInput, Overlay, PlusIcon, StatusDot } from './common.jsx';
import { useEscape, isTouch } from '../util.js';
import { confirmDialog } from './Dialogs.jsx';
import { compDates, daysUntil, lastDay } from '../competitions.js';
import { useV4 } from '../controls.js';
import { TaskRow as KitRow, useTaskKit } from './TaskList.jsx';
import { PageTitle } from './shell/ConnectionPill.jsx';

const colorOf = (subteam) => SUBTEAM_COLORS[subteam] || 'var(--accent)';

function StatePill({ state }) {
  const s = MILESTONE_STATES[state];
  return (
    <span className="ms-state" style={{ '--c': s.color }}>
      {s.label}
    </span>
  );
}

function OwnerPicker({ roster, value, onChange }) {
  return (
    <div className="assignee-picker">
      {roster.map((n) => {
        const on = value.includes(n);
        return (
          <button
            type="button"
            key={n}
            className={`person${on ? ' on' : ''}`}
            onClick={() => onChange(on ? value.filter((x) => x !== n) : [...value, n])}
          >
            <Avatar name={n} size={20} /> {n.split(' ')[0]}
          </button>
        );
      })}
    </div>
  );
}

// The chart runs from the Monday before the first milestone (or today) to the
// last milestone's end or the next competition, whichever is later. Every
// competition day in that span gets a flag; each competition's first day a
// dashed line.
function Timeline({ items, competitions = [], next, onOpen, legend = null }) {
  const today = todayISO();
  const starts = items.map((i) => i.m.start).filter(Boolean);
  const ends = items.map((i) => i.m.end).filter(Boolean);
  const first = mondayOf([today, ...starts].sort()[0]);
  const last = [today, next ? lastDay(next) : '', ...ends].sort().at(-1);
  const days = daysBetween(first, last) + 1;
  const shown = competitions.filter((c) => lastDay(c) >= first && c.start <= last);
  const compOn = new Map();
  for (const c of shown) for (let d = c.start; d <= lastDay(c); d = addDays(d, 1)) if (!compOn.has(d)) compOn.set(d, c);
  const dayList = Array.from({ length: days }, (_, i) => addDays(first, i));
  const pos = (iso) => (daysBetween(first, iso) / days) * 100;
  const weeks = [];
  for (let i = 0; i < days; i += 7) weeks.push({ col: i, label: `Week of ${shortDate(dayList[i])}`, span: Math.min(7, days - i) });

  // Open on today (a few days of the past showing), not on the first
  // milestone months ago; Today jumps back.
  const scroller = useRef(null);
  const [wide, setWide] = useState(false);
  const toDay = useCallback(
    (iso, smooth) => {
      const el = scroller.current;
      if (!el) return;
      const label = el.querySelector('.tl-corner')?.offsetWidth || 0;
      const dayW = (el.scrollWidth - label) / days;
      el.scrollTo({ left: Math.max(0, (daysBetween(first, iso) - 4) * dayW), behavior: smooth ? 'smooth' : 'auto' });
    },
    [days, first],
  );
  const toToday = useCallback((smooth) => toDay(today, smooth), [toDay, today]);
  // Before the chart's opening view: a chip that jumps back to the bar.
  const shownFrom = addDays(today, -4);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    setWide(el.scrollWidth > el.clientWidth + 4);
    toToday(false);
  }, [toToday]);

  return (
    <>
    {/* legend (4.0): the state counts, with Today on the same line instead of on its own. */}
    {(legend || (wide && today >= first && today <= last)) && (
      <div className={`tl-tools${legend ? ' with-legend' : ''}`}>
        {legend}
        {wide && today >= first && today <= last && (
          <button type="button" className="btn small-btn" onClick={() => toToday(true)}>
            Today
          </button>
        )}
      </div>
    )}
    <div className="tl-scroll" ref={scroller}>
      <div className="tl" style={{ '--days': days }}>
        <div className="tl-head">
          <div className="tl-corner">Milestone</div>
          <div className="tl-days">
            {weeks.map((w) => (
              <div key={w.col} className="tl-week" style={{ gridColumn: `${w.col + 1} / span ${w.span}` }}>
                {w.label}
              </div>
            ))}
            {dayList.map((d, i) => {
              const dow = parseDay(d).getDay();
              const comp = compOn.get(d);
              const cls = ['tl-day', dow === 0 || dow === 6 ? 'weekend' : '', d === today ? 'today' : '', comp ? 'comp' : ''].join(' ');
              return (
                <div key={d} className={cls} style={{ gridColumn: i + 1 }} title={comp ? `${comp.name} · ${shortDate(d)}` : shortDate(d)}>
                  <span>{'SMTWTFS'[dow]}</span>
                  <b>{comp ? <Icon name="flag" size={14} /> : parseDay(d).getDate()}</b>
                </div>
              );
            })}
          </div>
        </div>

        <div className="tl-body">
          {items.map(({ m, progress, state }) => {
            const s = m.start || today;
            const e = m.end || s;
            return (
              <div className="tl-row" key={m.id}>
                <button className="tl-label" onClick={() => onOpen(m.id)}>
                  <span className="dot" style={{ background: colorOf(m.subteam) }} />
                  <span className="tl-label-main">
                    <span className="tl-title">{m.title || 'Untitled'}</span>
                    <span className="tl-dates">{s === e ? shortDate(s) : `${shortDate(s)} – ${shortDate(e)}`}</span>
                  </span>
                  <StatePill state={state} />
                </button>
                <div className="tl-track">
                  {wide && e < shownFrom && (
                    <button type="button" className="tl-past-chip" onClick={() => toDay(s, true)} title="Show it on the chart">
                      ← {s === e ? shortDate(s) : `${shortDate(s)} – ${shortDate(e)}`}
                    </button>
                  )}
                  <button
                    className={`tl-bar state-${state}`}
                    style={{ left: `${pos(s)}%`, width: `${((daysBetween(s, e) + 1) / days) * 100}%`, '--c': colorOf(m.subteam) }}
                    onClick={() => onOpen(m.id)}
                    title={`${m.title} · ${shortDate(s)} – ${shortDate(e)}`}
                  >
                    <span className="tl-fill" style={{ width: `${progress.pct * 100}%` }} />
                    <span className="tl-bar-text">
                      {state === 'done' && <Icon name="check" size={12} />}
                      {progress.total ? `${progress.done}/${progress.total}` : ''}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
          <div className="tl-lines">
            {dayList.map((d, i) => {
              const dow = parseDay(d).getDay();
              return dow === 0 || dow === 6 ? (
                <span key={d} className="tl-weekend" style={{ left: `${(i / days) * 100}%`, width: `${100 / days}%` }} />
              ) : null;
            })}
            {today >= first && today <= last && (
              // No "Today" label: it covered the first row's bar, and the header already rings today's date.
              <span className="tl-today" style={{ left: `${pos(today) + 50 / days}%` }} title="Today" />
            )}
            {shown
              .filter((c) => c.start >= first)
              .map((c) => (
                <span key={c.id} className="tl-comp" style={{ left: `${pos(c.start) + 50 / days}%` }} title={c.name} />
              ))}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}

export function MilestoneDialog({ roster, onClose, onCreate }) {
  useEscape(onClose);
  const today = todayISO();
  // 4.0: the start date is optional (it starts today unless you change it).
  const four = useV4();
  const [pickStart, setPickStart] = useState(!four);
  const [form, setForm] = useState({ title: '', subteam: '', owners: [], start: today, end: addDays(today, 6), notes: '' });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const badDates = !!form.start && form.end < form.start;

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form
          className="dialog"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            if (form.title.trim() && !badDates) onCreate({ ...form, start: form.start || today, title: form.title.trim() });
          }}
        >
          <div className="panel-head">
            <h2>New milestone</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <input
            className="input big"
            autoFocus={!isTouch}
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="e.g. CAD the new intake"
          />
          <div className="fields">
            <label className="field-label" htmlFor="m-sub">
              Subteam
            </label>
            <select id="m-sub" className="input" value={form.subteam} onChange={(e) => set({ subteam: e.target.value })}>
              <option value="">Whole team</option>
              {SUBTEAMS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <span className="field-label">Owners</span>
            <OwnerPicker roster={roster} value={form.owners} onChange={(owners) => set({ owners })} />
            {pickStart ? (
              <>
                <label className="field-label" htmlFor="m-start">
                  {four ? 'Starts (optional)' : 'Starts'}
                </label>
                <input
                  id="m-start"
                  className="input"
                  type="date"
                  value={form.start}
                  onChange={(e) => set({ start: e.target.value })}
                  required={!four}
                />
              </>
            ) : (
              <>
                <span className="field-label">Starts</span>
                <span className="ms-start-today">
                  Today{' '}
                  <button type="button" className="link-btn" onClick={() => setPickStart(true)}>
                    Change
                  </button>
                </span>
              </>
            )}
            <label className="field-label" htmlFor="m-end">
              Ends
            </label>
            <input id="m-end" className="input" type="date" value={form.end} onChange={(e) => set({ end: e.target.value })} required />
          </div>
          {badDates && <p className="form-error">The end date is before the start date.</p>}
          <textarea
            className="input description"
            rows={3}
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Notes (optional)"
          />
          <div className="row gap end">
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={!form.title.trim() || badDates}>
              Create milestone
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

function MilestonePanel({ item, roster, api, isManager, onClose, onOpenTask, onAddTask }) {
  useEscape(onClose);
  const kit = useTaskKit();
  const four = useV4();
  const { m, progress, state } = item;
  const set = (patch) => api.updateMilestone(m, patch);
  const statusRank = Object.fromEntries(STATUSES.map((s, i) => [s.id, i]));
  const tasks = [...progress.tasks].sort((a, b) => statusRank[a.status] - statusRank[b.status]);

  return (
    <Overlay>
      <div className="panel-backdrop" onClick={onClose}>
        <aside className="panel" onClick={(e) => e.stopPropagation()} aria-label="Milestone details">
          <div className="panel-head">
            <StatePill state={state} />
            <span className="spacer" />
            {isManager && (
              <button
                className="link-btn danger"
                onClick={async () => {
                  if (
                    await confirmDialog({
                      title: `Delete the milestone “${m.title}”?`,
                      body: 'Its tasks stay on the board, just unlinked.',
                      okLabel: 'Delete',
                      danger: true,
                    })
                  ) {
                    api.deleteMilestone(m, progress.tasks);
                    onClose();
                  }
                }}
              >
                Delete
              </button>
            )}
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="panel-scroll">
            <DraftInput
              multiline
              className="panel-title"
              value={m.title}
              placeholder="Milestone title"
              onSave={(title) => title.trim() && set({ title: title.trim() })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            />

            <div className="ms-progress">
              <div className="ms-progress-bar" style={{ '--c': colorOf(m.subteam) }}>
                <span style={{ width: `${progress.pct * 100}%` }} />
              </div>
              <span className="small muted">
                {progress.total ? `${progress.done} of ${progress.total} tasks done` : 'No tasks linked yet'}
              </span>
            </div>

            <label className="done-toggle">
              <input type="checkbox" checked={!!m.done} onChange={(e) => set({ done: e.target.checked })} />
              Milestone is complete
            </label>

            <div className="fields">
              <label className="field-label" htmlFor="mp-sub">
                Subteam
              </label>
              <select id="mp-sub" className="input" value={m.subteam || ''} onChange={(e) => set({ subteam: e.target.value })}>
                <option value="">Whole team</option>
                {SUBTEAMS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <span className="field-label">Owners</span>
              <OwnerPicker roster={roster} value={m.owners || []} onChange={(owners) => set({ owners })} />
              <label className="field-label" htmlFor="mp-start">
                Starts
              </label>
              <input
                id="mp-start"
                className="input"
                type="date"
                value={m.start || ''}
                onChange={(e) =>
                  e.target.value && set({ start: e.target.value, ...(m.end && m.end < e.target.value ? { end: e.target.value } : {}) })
                }
              />
              <label className="field-label" htmlFor="mp-end">
                Ends
              </label>
              <input
                id="mp-end"
                className="input"
                type="date"
                value={m.end || ''}
                min={m.start}
                onChange={(e) => e.target.value && set({ end: e.target.value })}
              />
            </div>

            <label className="field-label">Notes</label>
            <DraftInput
              multiline
              className="input description"
              value={m.notes}
              placeholder="Goals, parts list, risks…"
              onSave={(notes) => set({ notes })}
            />

            <div className="row">
              <h3 className="section-title grow">Tasks</h3>
              <button className="btn" onClick={onAddTask}>
                <PlusIcon /> Add task
              </button>
            </div>
            {four && kit && tasks.some((t) => t.status !== 'done' || kit.recent.has(t.id)) && (
              <ul className="tk-list ms-kit">
                {tasks
                  .filter((t) => t.status !== 'done' || kit.recent.has(t.id))
                  .map((t) => (
                    <KitRow key={t.id} task={t} onOpen={onOpenTask} showWho />
                  ))}
              </ul>
            )}
            <ul className="ms-tasks">
              {(four && kit ? tasks.filter((t) => t.status === 'done' && !kit.recent.has(t.id)) : tasks).map((t) => (
                <li key={t.id}>
                  <button onClick={() => onOpenTask(t.id)} className={t.status === 'done' ? 'is-done' : ''}>
                    <StatusDot status={t.status} />
                    <span className="grow">{t.title || 'Untitled'}</span>
                    <AvatarStack names={t.assignees} size={20} />
                  </button>
                </li>
              ))}
              {!tasks.length && <li className="muted small">Add tasks here, or pick this milestone in any task's details.</li>}
            </ul>
            <p className="meta muted tiny">Last updated by {m.updatedBy || m.createdBy || '?'}</p>
          </div>
        </aside>
      </div>
    </Overlay>
  );
}

// competitions: the season's list; next: the next one (or null) by the
// team's day, compDay. The header counts down to it and opens Competitions.
// suggestion (4.0, team management): a milestone suggested from the next
// competition (shared/tasks.js suggestMilestone); onSuggest(steps) adds it
// with the ticked steps as its tasks, onSkip sets it aside on this device.
export default function MilestonesView({ milestones, competitions = [], next = null, compDay, onCompetitions, isManager, tasks, roster, api, onOpenTask, onAddTask, suggestion = null, onSuggest, onSkip, tabs = null }) {
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const today = todayISO();

  const items = useMemo(
    () =>
      milestones
        .map((m) => {
          const progress = milestoneProgress(m, tasks);
          return { m, progress, state: milestoneState(m, progress, today) };
        })
        .sort((a, b) => (a.m.start || '9').localeCompare(b.m.start || '9') || (a.m.end || '9').localeCompare(b.m.end || '9')),
    [milestones, tasks, today],
  );
  const counts = useMemo(() => {
    const c = {};
    for (const i of items) c[i.state] = (c[i.state] || 0) + 1;
    return c;
  }, [items]);
  const open = items.find((i) => i.m.id === openId);
  const left = next ? daysUntil(next, compDay || today) : null;
  // 4.0: the chart is for what's still ahead; done milestones go in a short
  // list under it, so a chart of only finished ones isn't empty weeks.
  const four = useV4();
  const known = useSure('?Settings'); // the competitions are in there
  const ahead = items.filter((i) => i.state !== 'done');
  const doneItems = items.filter((i) => i.state === 'done').reverse();
  const allDone = items.length > 0 && !ahead.length;
  const strip = (
    <div className={`status-strip flush${four ? ' ms-legend' : ''}`}>
      {Object.entries(MILESTONE_STATES).map(([id, s]) =>
        counts[id] ? (
          <span key={id} className="status-count" style={{ '--c': s.color }}>
            <span className="dot" />
            {s.label}
            <strong>{counts[id]}</strong>
          </span>
        ) : null,
      )}
    </div>
  );
  // 4.0: the countdown on top is the one place with the event's name and the
  // way to Competitions, and there are two ways to make a milestone: New
  // milestone and the suggestion. With no milestones it's only the empty card
  // (or the suggestion).
  const bare = four && !items.length && !suggestion;
  const allDoneCard = allDone && four ? (
    <p className="muted ms-all-line">Every milestone is done.</p>
  ) : allDone && (
    <div className="ms-all-done">
      <span>
        <b>Every milestone is done.</b> <span className="muted">{next ? `What’s next before ${next.name}?` : 'What’s next?'}</span>
      </span>
      <button className="btn" onClick={() => setCreating(true)}>
        <PlusIcon /> Plan the next one
      </button>
    </div>
  );

  return (
    <main className="content milestones">
      <div className="ms-header">
        <div>
          <PageTitle>Milestones</PageTitle>
          {four && tabs ? null : four ? (
            <CountLine next={next} left={left} today={compDay || today} onOpen={onCompetitions} canAdd={isManager} />
          ) : (
          <p className="muted ms-comp">
            {next ? (
              <>
                {left > 0 ? `${left} day${left === 1 ? '' : 's'} until ${next.name}` : `${next.name} is ${next.end && (compDay || today) > next.start ? 'on' : 'today'}`}
                {' · '}
                {compDates(next, left > 0 ? 'long' : 'medium')}
              </>
            ) : (
              <WhenSure of="?Settings">No competition coming up</WhenSure>
            )}
            {onCompetitions && (
              <button className="link-btn" onClick={onCompetitions}>
                {!next && isManager && known ? 'Add the next competition' : 'Competitions'}
              </button>
            )}
          </p>
          )}
        </div>
        <span className="spacer" />
        {!bare && (
          <button className="btn primary" onClick={() => setCreating(true)}>
            <PlusIcon /> New milestone
          </button>
        )}
      </div>
      {tabs && (
        <>
          {tabs}
          <CountLine next={next} left={left} today={compDay || today} onOpen={onCompetitions} canAdd={isManager} />
        </>
      )}

      {suggestion && <SuggestCard key={suggestion.comp.id} s={suggestion} onAdd={onSuggest} onSkip={onSkip} />}

      {four ? (
        <>
          {allDoneCard}
          {ahead.length > 0 && <Timeline items={ahead} competitions={competitions} next={next} onOpen={setOpenId} legend={strip} />}
          {doneItems.length > 0 && <DoneList items={doneItems} onOpen={setOpenId} />}
        </>
      ) : (
        <>
          {items.length > 0 && strip}
          {items.length > 0 && <Timeline items={items} competitions={competitions} next={next} onOpen={setOpenId} />}
          {allDoneCard}
        </>
      )}
      {items.length || (four && !bare) ? null : (
        <WhenSure of="?Milestones" lines={3}>
        <div className="empty-card">
          <h2>No milestones yet</h2>
          <p className="muted">
            Milestones are the big steps to get the revised robot ready, like “CAD the new intake” or “Full-robot testing.” Give each one
            dates and link tasks to it, and the chart shows what's on track.
          </p>
          <button className="btn primary" onClick={() => setCreating(true)}>
            <PlusIcon /> Add the first milestone
          </button>
        </div>
        </WhenSure>
      )}

      {open && (
        <MilestonePanel
          isManager={isManager}
          item={open}
          roster={roster}
          api={api}
          onClose={() => setOpenId(null)}
          onOpenTask={(id) => {
            setOpenId(null);
            onOpenTask(id);
          }}
          onAddTask={() => onAddTask(open.m)}
        />
      )}
      {creating && (
        <MilestoneDialog
          roster={roster}
          onClose={() => setCreating(false)}
          onCreate={async (data) => {
            setCreating(false);
            await api.createMilestone(data);
          }}
        />
      )}
    </main>
  );
}

// 4.0: how long until the next event, the whole line opening Competitions.
// With none coming up, team management can add one from here.
function CountLine({ next, left, today, onOpen, canAdd }) {
  const known = useSure('?Settings');
  const inner = next ? (
    <>
      {left > 0 && <b className="ms-count-n">{left}</b>}
      <span className="ms-count-text">
        <b>{left > 0 ? `day${left === 1 ? '' : 's'} until ${next.name}` : `${next.name} is ${next.end && today > next.start ? 'on' : 'today'}`}</b>
        <small>{compDates(next, left > 0 ? 'long' : 'medium')}</small>
      </span>
    </>
  ) : !known ? (
    <Quiet />
  ) : (
    <span className="ms-count-text">
      <b>No competition coming up</b>
      {canAdd && onOpen && <small>Add the next one</small>}
    </span>
  );
  return onOpen ? (
    <button type="button" className="ms-count" onClick={onOpen} title="Competitions">
      {inner}
      <Icon name="chevron" size={16} />
    </button>
  ) : (
    <p className="ms-count">{inner}</p>
  );
}

// 4.0: finished milestones, newest first, under the chart. Tap one to open it.
function DoneList({ items, onOpen }) {
  return (
    <section className="ms-done" aria-labelledby="ms-done-head">
      <h2 className="ms-done-head" id="ms-done-head">
        Done <span className="muted">{items.length}</span>
      </h2>
      <ul className="ms-done-list">
        {items.map(({ m }) => {
          const s = m.start || m.end;
          const e = m.end || s;
          return (
            <li key={m.id}>
              <button type="button" className="ms-done-row" onClick={() => onOpen(m.id)}>
                <span className="ms-done-check" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
                <span className="ms-done-main">
                  <span className="ms-done-title">{m.title || 'Untitled'}</span>
                  <span className="muted small">
                    {s ? (s === e ? shortDate(s) : `${shortDate(s)} – ${shortDate(e)}`) : 'No dates'}
                  </span>
                </span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// A milestone suggested for the next event (4.0): tap Add it, check the steps (all ticked), tap Add
// milestone. Two taps for team management.
function SuggestCard({ s, onAdd, onSkip }) {
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState(s.steps);
  const [busy, setBusy] = useState(false);
  const toggle = (x) => setSteps(steps.includes(x) ? steps.filter((y) => y !== x) : [...steps, x]);
  return (
    <section className="ms-suggest" aria-label="Suggested milestone" data-tour="ms-suggest">
      <div className="ms-suggest-top">
        <span className="ms-suggest-icon" aria-hidden="true">
          <Icon name="milestones" size={20} />
        </span>
        <div className="grow">
          {/* The event's name is in the countdown right above. */}
          <h2 className="ms-suggest-title">Get ready for the event</h2>
          <p className="muted small">
            Today to {shortDate(s.end)}, the day before · {s.steps.length} steps
          </p>
        </div>
      </div>
      {open ? (
        <>
          <ul className="ms-suggest-steps">
            {s.steps.map((x) => (
              <li key={x}>
                <label>
                  <input type="checkbox" checked={steps.includes(x)} onChange={() => toggle(x)} /> {x}
                </label>
              </li>
            ))}
          </ul>
          <div className="row gap">
            <button
              className="btn primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onAdd(steps);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Adding…' : steps.length ? `Add milestone and ${steps.length} ${steps.length === 1 ? 'task' : 'tasks'}` : 'Add milestone'}
            </button>
            <button className="btn ghost" onClick={() => setOpen(false)}>
              Back
            </button>
          </div>
        </>
      ) : (
        <div className="row gap">
          <button className="btn" onClick={() => setOpen(true)}>
            <PlusIcon /> Add it
          </button>
          <button className="link-btn" onClick={onSkip}>
            Not now
          </button>
        </div>
      )}
    </section>
  );
}
