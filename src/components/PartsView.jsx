import { useMemo, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { SUBTEAMS } from '../config.js';
import { PART_STATUSES } from '../data/diff.js';
import { relTime, useEscape, isTouch } from '../util.js';
import { CloseIcon, Overlay, PlusIcon } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { undoable } from '../undo.js';
// The vendor list is shared with the Wishlist's Add to Parts (it guesses the vendor from the link).
import { VENDORS } from '../../functions/shared/wishlist.js';
import { PageTitle } from './shell/ConnectionPill.jsx';
import { useV4 } from '../controls.js';
import { money, partLine, partTotal } from '../parts.js';
import './dialog4.css';
import PartForm4 from './PartForm4.jsx';
const statusById = Object.fromEntries(PART_STATUSES.map((s) => [s.id, s]));

// A part's status from its row, with Undo (undo.js).
export function setPartStatus(api, p, status) {
  const from = p.status || 'needed';
  if (status === from) return;
  api.updatePart(p, { status });
  undoable({ text: `${p.name || 'Part'}: ${statusById[status]?.label || status}`, undo: () => api.updatePart(p, { status: from }) });
}

export function PartStatusSelect({ value, onChange }) {
  const s = statusById[value] || PART_STATUSES[0];
  return (
    <label className="status-select compact" style={{ '--c': s.color }} onClick={(e) => e.stopPropagation()}>
      <span className="dot" />
      <span>{s.label}</span>
      <select value={s.id} onChange={(e) => onChange(e.target.value)} aria-label="Part status">
        {PART_STATUSES.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function PartDialog({ part, tasks, onClose, onSave, onDelete }) {
  useEscape(onClose);
  const [form, setForm] = useState({
    name: part.name || '',
    vendor: part.vendor || '',
    partNumber: part.partNumber || '',
    qty: part.qty ?? 1,
    unitCost: part.unitCost ?? 0,
    url: part.url || '',
    status: part.status || 'needed',
    subteam: part.subteam || '',
    taskId: part.taskId || '',
    notes: part.notes || '',
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const openTasks = tasks.filter((t) => t.status !== 'done' || t.id === form.taskId);

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    let url = form.url.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    onSave({
      ...form,
      name: form.name.trim(),
      vendor: form.vendor.trim(),
      partNumber: form.partNumber.trim(),
      qty: Math.max(0, parseInt(form.qty, 10) || 0),
      unitCost: Math.max(0, Math.round((parseFloat(form.unitCost) || 0) * 100) / 100),
      url,
      notes: form.notes.trim(),
    });
  };

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form className="dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
          <div className="panel-head">
            <h2>{part.id ? 'Edit part' : 'Add a part'}</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <input
            className="input big"
            autoFocus={!part.id && !isTouch}
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="e.g. 312 RPM motor"
          />
          <div className="fields">
            <label className="field-label" htmlFor="pt-status">
              Status
            </label>
            <div className="segmented">
              {PART_STATUSES.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  id={s.id === 'needed' ? 'pt-status' : undefined}
                  className={`part-seg${form.status === s.id ? ' on' : ''}`}
                  style={{ '--c': s.color }}
                  onClick={() => set({ status: s.id })}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <label className="field-label" htmlFor="pt-vendor">
              Vendor
            </label>
            <input
              id="pt-vendor"
              className="input"
              list="vendors"
              value={form.vendor}
              onChange={(e) => set({ vendor: e.target.value })}
              placeholder="goBILDA"
            />
            <datalist id="vendors">
              {VENDORS.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <label className="field-label" htmlFor="pt-num">
              Part #
            </label>
            <input
              id="pt-num"
              className="input"
              value={form.partNumber}
              onChange={(e) => set({ partNumber: e.target.value })}
              placeholder="Optional"
            />
            <label className="field-label" htmlFor="pt-qty">
              Qty × cost
            </label>
            <div className="row gap">
              <input
                id="pt-qty"
                className="input qty"
                type="number"
                min="0"
                inputMode="numeric"
                value={form.qty}
                onChange={(e) => set({ qty: e.target.value })}
              />
              <span className="muted">×</span>
              <span className="money-input">
                $
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={form.unitCost}
                  onChange={(e) => set({ unitCost: e.target.value })}
                  aria-label="Cost each"
                />
              </span>
              <span className="muted small nowrap">= {money((parseInt(form.qty, 10) || 0) * (parseFloat(form.unitCost) || 0))}</span>
            </div>
            <label className="field-label" htmlFor="pt-url">
              Link
            </label>
            <input
              id="pt-url"
              className="input"
              value={form.url}
              onChange={(e) => set({ url: e.target.value })}
              placeholder="Product page"
              inputMode="url"
            />
            <label className="field-label" htmlFor="pt-sub">
              Subteam
            </label>
            <select id="pt-sub" className="input" value={form.subteam} onChange={(e) => set({ subteam: e.target.value })}>
              <option value="">None</option>
              {SUBTEAMS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <label className="field-label" htmlFor="pt-task">
              For task
            </label>
            <select id="pt-task" className="input" value={form.taskId} onChange={(e) => set({ taskId: e.target.value })}>
              <option value="">None</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title || 'Untitled'}
                </option>
              ))}
            </select>
          </div>
          <textarea
            className="input description"
            rows={2}
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Notes (optional)"
          />
          <div className="row gap end">
            {onDelete && (
              <button type="button" className="link-btn danger" onClick={onDelete}>
                Delete
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={!form.name.trim()}>
              {part.id ? 'Save' : 'Add part'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

// initialFilter: a status, or 'pending' (needed or ordered: not here yet), when Today's
// "Before the event" card sends you here.
// initialQuery: a part's name, when a wish's "In Parts" sends you here.
export default function PartsView({ parts, tasks, api, onOpenTask, onOpenWish, chatToggle, onOpenChat = null, chatName = 'parts', chatUnread = null, initialFilter = '', initialQuery = '' }) {
  const four = useV4();
  const [filter, setFilter] = useState(initialFilter);
  const [q, setQ] = useState(initialQuery);
  const [editing, setEditing] = useState(null);
  const taskTitle = useMemo(() => Object.fromEntries(tasks.map((t) => [t.id, t.title])), [tasks]);

  const totals = useMemo(() => {
    const t = { needed: 0, ordered: 0, arrived: 0, counts: {} };
    for (const p of parts) {
      t[p.status] = (t[p.status] || 0) + partTotal(p);
      t.counts[p.status] = (t.counts[p.status] || 0) + 1;
    }
    return t;
  }, [parts]);

  const rows = useMemo(() => {
    const rank = Object.fromEntries(PART_STATUSES.map((s, i) => [s.id, i]));
    const needle = q.trim().toLowerCase();
    return parts
      .filter((p) => !filter || (filter === 'pending' ? p.status !== 'arrived' : p.status === filter))
      .filter((p) => !needle || `${p.name} ${p.vendor} ${p.partNumber} ${p.notes}`.toLowerCase().includes(needle))
      .sort((a, b) => rank[a.status] - rank[b.status] || (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [parts, filter, q]);

  // Add and Edit: the short form in 4.0 (PartForm4.jsx), the full one without.
  const Form = four ? PartForm4 : PartDialog;
  const form = editing && (
    <Form
      part={editing}
      tasks={tasks}
      onOpenTask={(id) => {
        setEditing(null);
        onOpenTask(id);
      }}
      onOpenWish={onOpenWish}
      onClose={() => setEditing(null)}
      onSave={async (data) => {
        const p = editing;
        setEditing(null);
        await (p.id ? api.updatePart(p, data) : api.createPart(data));
      }}
      onDelete={
        editing.id
          ? async () => {
              if (
                !(await confirmDialog({
                  title: `Delete “${editing.name}”?`,
                  body: 'It comes off the parts list for everyone.',
                  okLabel: 'Delete',
                  danger: true,
                }))
              )
                return;
              const p = editing;
              setEditing(null);
              await api.deletePart(p);
            }
          : null
      }
    />
  );
  const empty = (
    <WhenSure of="?Parts" lines={3}>
    <div className="empty-card">
      <h2>No parts yet</h2>
      <p className="muted">
        Track what the team needs to buy, what's been ordered, and what has arrived, with a running total of what you've spent. Link a
        part to a task that's waiting on it.
      </p>
      <button className="btn primary" onClick={() => setEditing({})}>
        <PlusIcon /> Add the first part
      </button>
    </div>
    </WhenSure>
  );

  // 4.0: Add part, the filters in one row, and two lines for each part: its
  // name and status, then who sells it and what it costs. Tap one for the
  // rest. #parts is a button, not a chat under the list.
  if (four)
    return (
      <main className="content parts parts4">
        <div className="ms-header">
          <div>
            <PageTitle>Parts &amp; orders</PageTitle>
            {parts.length > 0 && (
              <p className="muted">
                Spent <b className="money">{money(totals.ordered + totals.arrived)}</b> · Still to buy <b className="money">{money(totals.needed)}</b>
              </p>
            )}
          </div>
          <span className="spacer" />
          {onOpenChat && (
            <button type="button" className="btn pt4-chat" onClick={onOpenChat}>
              Open #{chatName}
              {chatUnread?.count > 0 && <span className={`chat-toggle-count${chatUnread.mentions ? ' strong' : ''}`}>{chatUnread.count}</span>}
            </button>
          )}
          {parts.length > 0 && (
            <button className="btn primary" onClick={() => setEditing({})}>
              <PlusIcon /> Add part
            </button>
          )}
        </div>
        {parts.length ? (
          <>
            <input className="search pt4-search" type="search" placeholder="Search parts…" aria-label="Search parts" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="pt4-filters" role="group" aria-label="Show">
              {[['', 'All', parts.length], ...PART_STATUSES.map((s) => [s.id, s.label, totals.counts[s.id] || 0])].map(([id, label, n]) => (
                <button key={id || 'all'} type="button" className={`chip${filter === id ? ' on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                  {label} <strong>{n}</strong>
                </button>
              ))}
            </div>
            {/* From Today's Before the event: needed and ordered together. */}
            {filter === 'pending' && (
              <p className="pt4-pending">
                Parts that aren’t here yet.{' '}
                <button type="button" className="link-btn" onClick={() => setFilter('')}>
                  Show all
                </button>
              </p>
            )}
            <ul className="pt4-list">
              {rows.map((p) => (
                <li key={p.id} className={`pt4-row${p.status === 'arrived' ? ' is-arrived' : ''}`}>
                  <button type="button" className="pt4-main" onClick={() => setEditing(p)}>
                    <span className="pt4-name">{p.name}</span>
                    <span className="pt4-line">{partLine(p)}</span>
                  </button>
                  <PartStatusSelect value={p.status} onChange={(status) => setPartStatus(api, p, status)} />
                </li>
              ))}
            </ul>
            {!rows.length && <p className="empty">No parts match.</p>}
          </>
        ) : (
          empty
        )}
        {form}
      </main>
    );

  return (
    <main className="content parts">
      <div className="ms-header">
        <div>
          <PageTitle>Parts &amp; orders</PageTitle>
          <p className="muted">
            Spent <b className="money">{money(totals.ordered + totals.arrived)}</b> · Still to buy{' '}
            <b className="money">{money(totals.needed)}</b>
          </p>
        </div>
        <span className="spacer" />
        {chatToggle}
        <button className="btn primary" onClick={() => setEditing({})}>
          <PlusIcon /> Add part
        </button>
      </div>

      <div className="parts-filters">
        <input className="search" type="search" placeholder="Search parts…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="parts-chips chip-scroll">
        <button className={`kb-fold chip${!filter ? ' on' : ''}`} onClick={() => setFilter('')}>
          All <strong>{parts.length}</strong>
        </button>
        <button className={`kb-fold chip${filter === 'pending' ? ' on' : ''}`} onClick={() => setFilter(filter === 'pending' ? '' : 'pending')}>
          Not arrived <strong>{(totals.counts.needed || 0) + (totals.counts.ordered || 0)}</strong>
        </button>
        {PART_STATUSES.map((s) => (
          <button key={s.id} className={`kb-fold chip${filter === s.id ? ' on' : ''}`} onClick={() => setFilter(filter === s.id ? '' : s.id)}>
            <span className="dot" style={{ background: s.color }} /> {s.label} <strong>{totals.counts[s.id] || 0}</strong>
          </button>
        ))}
        </div>
      </div>

      {parts.length ? (
        <div className="table-wrap">
          <table className="grid parts-grid">
            <thead>
              <tr>
                <th>Part</th>
                <th>Status</th>
                <th>Vendor</th>
                <th className="num">Qty</th>
                <th className="num">Total</th>
                <th>For task</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} onClick={() => setEditing(p)} className={p.status === 'arrived' ? 'is-arrived' : ''}>
                  <td>
                    <div className="part-name">{p.name}</div>
                    <div className="muted tiny">
                      {[p.partNumber, p.subteam].filter(Boolean).join(' · ')}
                      {p.url && (
                        <>
                          {(p.partNumber || p.subteam) && ' · '}
                          <a href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                            Link <Icon name="external" size={12} />
                          </a>
                        </>
                      )}
                      {p.wishId && onOpenWish && (
                        <>
                          {(p.partNumber || p.subteam || p.url) && ' · '}
                          <button
                            className="link-btn tiny-link"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenWish(p.wishId);
                            }}
                          >
                            From the wishlist
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td>
                    <PartStatusSelect value={p.status} onChange={(status) => setPartStatus(api, p, status)} />
                  </td>
                  <td>{p.vendor || <span className="muted">—</span>}</td>
                  <td className="num">{p.qty}</td>
                  <td className="num">
                    {money(partTotal(p))}
                    {p.qty > 1 && <div className="muted tiny">{money(p.unitCost)} each</div>}
                  </td>
                  <td>
                    {p.taskId && taskTitle[p.taskId] ? (
                      <button
                        className="link-btn task-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTask(p.taskId);
                        }}
                      >
                        {taskTitle[p.taskId]}
                      </button>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="muted small">
                    {relTime(p.updatedAt)}
                    <div className="tiny">{p.updatedBy?.split(' ')[0] || p.createdBy?.split(' ')[0]}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="empty">No parts match.</p>}
        </div>
      ) : (
        empty
      )}

      {form}
    </main>
  );
}
