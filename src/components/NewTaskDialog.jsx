import { useState } from 'react';
import DayInput from './DayInput.jsx';
import { STATUSES, SUBTEAMS, PRIORITIES } from '../config.js';
import { Avatar, CloseIcon, Overlay } from './common.jsx';
import { useEscape, isTouch } from '../util.js';
import { dueChoices } from '../../functions/shared/tasks.js';
import { todayISO } from '../milestones.js';

// four (4.0): better defaults. You and your subteam are filled in (unless the
// task came with its own), you're first in the people list, and due chips
// (Today, Tomorrow, Fri, Next week) save a trip to the date wheel.
export default function NewTaskDialog({ initial, roster, milestones = [], me, four = false, mySubteam = '', today = todayISO(), onClose, onCreate }) {
  useEscape(onClose);
  const [form, setForm] = useState({
    title: initial.title || '',
    status: initial.status || 'todo',
    assignees: initial.assignees || (four && me ? [me] : []),
    subteam: initial.subteam || (four ? mySubteam : ''),
    milestoneId: initial.milestoneId || '',
    priority: initial.priority || 'medium',
    dueDate: initial.dueDate || '',
    description: initial.description || '',
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const toggle = (n) => set({ assignees: form.assignees.includes(n) ? form.assignees.filter((x) => x !== n) : [...form.assignees, n] });

  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    onCreate({ ...form, title: form.title.trim() });
  };

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form className="dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
          <div className="panel-head">
            <h2>New task</h2>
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
            placeholder="What needs to get done?"
          />
          <div className="fields">
            <span className="field-label">Who</span>
            <div className="assignee-picker">
              {(four && roster.includes(me) ? [me, ...roster.filter((n) => n !== me)] : roster).map((n) => (
                <button type="button" key={n} className={`person${form.assignees.includes(n) ? ' on' : ''}`} onClick={() => toggle(n)}>
                  <Avatar name={n} size={20} /> {n === me ? 'Me' : n.split(' ')[0]}
                </button>
              ))}
            </div>

            <span className="field-label">Priority</span>
            <div className="segmented">
              {PRIORITIES.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`prio-${p.id}${form.priority === p.id ? ' on' : ''}`}
                  onClick={() => set({ priority: p.id })}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="field-label" htmlFor="n-status">
              Status
            </label>
            <select id="n-status" className="input" value={form.status} onChange={(e) => set({ status: e.target.value })}>
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <label className="field-label" htmlFor="n-subteam">
              Subteam
            </label>
            <select id="n-subteam" className="input" value={form.subteam} onChange={(e) => set({ subteam: e.target.value })}>
              <option value="">None</option>
              {SUBTEAMS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>

            <label className="field-label" htmlFor="n-due">
              Due
            </label>
            {four ? (
              <div className="nt-due">
                <div className="nt-due-chips" role="group" aria-label="Due">
                  {dueChoices(today).map((c) => (
                    <button type="button" key={c.id} className={`chip${form.dueDate === c.day ? ' on' : ''}`} onClick={() => set({ dueDate: form.dueDate === c.day ? '' : c.day })}>
                      {c.label}
                    </button>
                  ))}
                </div>
                <DayInput id="n-due" className="input" value={form.dueDate} onPick={(dueDate) => set({ dueDate })} aria-label="Due (pick a day)" />
              </div>
            ) : (
              <div className="day-field">
                <DayInput id="n-due" className="input" value={form.dueDate} onPick={(dueDate) => set({ dueDate })} />
              </div>
            )}

            <label className="field-label" htmlFor="n-ms">
              Milestone
            </label>
            <select id="n-ms" className="input" value={form.milestoneId} onChange={(e) => set({ milestoneId: e.target.value })}>
              <option value="">None</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>
          <textarea
            className="input description"
            rows={3}
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="Details (optional)"
          />
          <div className="row gap end">
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={!form.title.trim()}>
              Create task
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}
