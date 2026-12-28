import { useState } from 'react';
import { SUBTEAMS } from '../config.js';
import { PART_STATUSES } from '../data/diff.js';
import { isTouch } from '../util.js';
import { money, partTotal } from '../parts.js';
import { VENDORS, guessVendor } from '../../functions/shared/wishlist.js';
import Dialog4, { Field4 } from './Dialog4.jsx';
import { Icon } from './shell/icons.jsx';

// 4.0's Add a part: its name, link, how many and what one costs. The rest is
// under More details, and a new part starts as Needed. The store fills itself
// in from the link when it's a site we know (the Wishlist's list). Editing one
// shows its status first, with More details open when there's something in it.
export default function PartForm4({ part, tasks, onClose, onSave, onDelete, onOpenTask, onOpenWish }) {
  const isNew = !part.id;
  const [form, setForm] = useState({
    name: part.name || '',
    vendor: part.vendor || '',
    partNumber: part.partNumber || '',
    qty: part.qty ?? 1,
    // An empty box, not a 0 to delete first.
    unitCost: part.unitCost || '',
    url: part.url || '',
    status: part.status || 'needed',
    subteam: part.subteam || '',
    taskId: part.taskId || '',
    notes: part.notes || '',
  });
  const [more, setMore] = useState(!isNew);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const openTasks = tasks.filter((t) => t.status !== 'done' || t.id === form.taskId);
  const task = part.taskId && tasks.find((t) => t.id === part.taskId);
  const guess = guessVendor(form.url);
  const total = partTotal({ qty: parseInt(form.qty, 10), unitCost: parseFloat(form.unitCost) });

  const save = () => {
    let url = form.url.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    onSave({
      ...form,
      name: form.name.trim(),
      vendor: form.vendor.trim() || (isNew ? guess : ''),
      partNumber: form.partNumber.trim(),
      qty: Math.max(0, parseInt(form.qty, 10) || 0),
      unitCost: Math.max(0, Math.round((parseFloat(form.unitCost) || 0) * 100) / 100),
      url,
      notes: form.notes.trim(),
    });
  };

  const status = (
    <div className="d4-field">
      <span className="field-label" id="pt4-status">
        Status
      </span>
      <div className="pt4-status" role="group" aria-labelledby="pt4-status">
        {PART_STATUSES.map((s) => (
          <button type="button" key={s.id} className={`chip${form.status === s.id ? ' on' : ''}`} aria-pressed={form.status === s.id} onClick={() => set({ status: s.id })}>
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Dialog4
      title={isNew ? 'Add a part' : 'Edit part'}
      onClose={onClose}
      onSubmit={save}
      go={isNew ? 'Add part' : 'Save'}
      ready={!!form.name.trim()}
      className="pt4-form"
    >
      <div className="d4-card">
        <Field4 label="Part" id="pt4-part">
          <input id="pt4-part" className="input" autoFocus={isNew && !isTouch} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="312 RPM motor" />
        </Field4>
        {!isNew && status}
        <Field4 label="Link" id="pt4-url">
          <input id="pt4-url" className="input" value={form.url} onChange={(e) => set({ url: e.target.value })} placeholder="Product page" inputMode="url" />
        </Field4>
        <div className="pt4-two">
          <Field4 label="Quantity" id="pt4-qty">
            <input id="pt4-qty" className="input" type="number" min="0" inputMode="numeric" value={form.qty} onChange={(e) => set({ qty: e.target.value })} />
          </Field4>
          <Field4 label="Cost for one" id="pt4-cost">
            <span className="money-input">
              $
              <input id="pt4-cost" className="input" type="number" min="0" step="0.01" inputMode="decimal" value={form.unitCost} onChange={(e) => set({ unitCost: e.target.value })} placeholder="0.00" />
            </span>
          </Field4>
        </div>
        {total > 0 && parseInt(form.qty, 10) > 1 && <p className="muted small pt4-total">{money(total)} in all</p>}
        {!isNew && (part.url || task || (part.wishId && onOpenWish)) && (
          <div className="pt4-links">
            {part.url && (
              <a href={part.url} target="_blank" rel="noreferrer">
                Open the link <Icon name="external" size={13} />
              </a>
            )}
            {task && (
              <button type="button" className="link-btn" onClick={() => onOpenTask(task.id)}>
                Open its task
              </button>
            )}
            {part.wishId && onOpenWish && (
              <button type="button" className="link-btn" onClick={() => onOpenWish(part.wishId)}>
                From the wishlist
              </button>
            )}
          </div>
        )}
      </div>
      <button type="button" className="d4-more" aria-expanded={more} onClick={() => setMore(!more)}>
        More details <Icon name={more ? 'chevronUp' : 'chevronDown'} size={16} />
      </button>
      {more && (
        <div className="d4-card">
          {isNew && status}
          <Field4 label="Vendor" id="pt4-vendor">
            <input id="pt4-vendor" className="input" list="vendors4" value={form.vendor} onChange={(e) => set({ vendor: e.target.value })} placeholder={(isNew && guess) || 'goBILDA'} />
            <datalist id="vendors4">
              {VENDORS.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </Field4>
          <Field4 label="Part number" id="pt4-num">
            <input id="pt4-num" className="input" value={form.partNumber} onChange={(e) => set({ partNumber: e.target.value })} />
          </Field4>
          <Field4 label="Subteam" id="pt4-sub">
            <select id="pt4-sub" className="input" value={form.subteam} onChange={(e) => set({ subteam: e.target.value })}>
              <option value="">None</option>
              {SUBTEAMS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field4>
          <Field4 label="For task" id="pt4-task">
            <select id="pt4-task" className="input" value={form.taskId} onChange={(e) => set({ taskId: e.target.value })}>
              <option value="">None</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title || 'Untitled'}
                </option>
              ))}
            </select>
          </Field4>
          <Field4 label="Notes" id="pt4-notes">
            <textarea id="pt4-notes" className="input" rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
          </Field4>
        </div>
      )}
      {onDelete && (
        <button type="button" className="link-btn danger d4-delete" onClick={onDelete}>
          Delete part
        </button>
      )}
    </Dialog4>
  );
}
