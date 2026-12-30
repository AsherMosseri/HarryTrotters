import { useMemo, useRef, useState } from 'react';
import { DndContext, MouseSensor, TouchSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { CATEGORY_COLORS, CATEGORY_ICONS, DEFAULT_CATEGORIES, LIMITS, OTHER, mergeCategories, moveCategory, newCategoryId, ownIcon, placeCategory, wishesIn } from '../../functions/shared/wishlist.js';
import { CatIcon } from './CatIcon.jsx';
import Dialog4, { Field4 } from './Dialog4.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { PlusIcon } from './common.jsx';
import { Icon } from './shell/icons.jsx';

// 4.0's category editor (team management, Wishlist's ⋯ menu): a plain list,
// one line each. Tap one to change its name, icon and color; drag it by the
// handle to move it (or the arrow keys on the handle). Nothing is saved
// until Save. Wishes in a deleted category move to Other, which stays.

const howMany = (n) => (n ? `${n} ${n === 1 ? 'wish' : 'wishes'}` : 'No wishes');

// Deleting and saving, for this editor and the older one. remove asks before a
// category goes; true: go on. save puts only what this person changed onto the
// newest saved list, and asks before wishes move: always (askAgain, the older
// editor), or when it's more of them than remove said.
export function useCategorySave({ cats, wishes, api, onClose, askAgain = false }) {
  const [start] = useState(cats);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const told = useRef({});
  const remove = async (cat, n) => {
    const go = await confirmDialog({
      title: `Delete “${cat.name}”?`,
      body: n ? `Its ${howMany(n)} ${n === 1 ? 'moves' : 'move'} to Other when you save. Nothing else about ${n === 1 ? 'it' : 'them'} changes.` : 'It has no wishes. It goes when you save.',
      okLabel: 'Delete',
      danger: true,
    });
    if (go) told.current[cat.id] = n;
    return go;
  };
  const saveOnce = async (mine) => {
    const { gone } = mergeCategories(start, mine, cats);
    const n = wishesIn(wishes, gone).length;
    const said = gone.reduce((sum, id) => sum + (told.current[id] || 0), 0);
    if (n && (askAgain || n > said)) {
      const go = await confirmDialog({
        title: `Move ${howMany(n)} to Other?`,
        body: `${n === 1 ? 'It’s' : 'They’re'} in a category you deleted. Nothing else about ${n === 1 ? 'it' : 'them'} changes.`,
        okLabel: 'Save',
      });
      if (!go) return;
    }
    setBusy(true);
    const saved = await api.saveWishCategories({ start, mine, now: cats, wishes });
    setBusy(false);
    if (saved) onClose();
  };
  const save = async (mine) => {
    if (saving.current) return;
    saving.current = true;
    await saveOnce(mine);
    saving.current = false;
  };
  return { save, remove, busy };
}

function Row({ cat, count, open, onOpen, onKey, onEdit, onDelete }) {
  const drag = useDraggable({ id: cat.id });
  const drop = useDroppable({ id: cat.id });
  const plain = DEFAULT_CATEGORIES.find((c) => c.id === cat.id)?.icon || '';
  const grip = `wc4-${cat.id}`;
  return (
    <li
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      className={`wc4-row${drag.isDragging ? ' dragging' : ''}${drop.isOver && !drag.isDragging ? ' over' : ''}`}
      style={{ '--c': cat.color, transform: drag.transform ? `translateY(${drag.transform.y}px)` : undefined }}
    >
      <div className="wc4-line">
        <button
          type="button"
          id={grip}
          className="cl-grip"
          {...drag.attributes}
          {...drag.listeners}
          aria-label={`Move ${cat.name} (drag it, or use the up and down arrow keys)`}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            onKey(e.key === 'ArrowUp' ? -1 : 1);
            setTimeout(() => document.getElementById(grip)?.focus(), 60);
          }}
        >
          <Icon name="grip" size={18} />
        </button>
        <button type="button" className="wc4-main" aria-expanded={open} onClick={onOpen}>
          <span className="wc4-icon" aria-hidden="true">
            <CatIcon cat={cat} size={18} />
          </span>
          <span className="wc4-name">{cat.name || 'Untitled'}</span>
          <span className="muted small">{howMany(count)}</span>
          <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} />
        </button>
      </div>
      {open && (
        <div className="wc4-edit">
          <Field4 label="Name" id={`${grip}-name`}>
            <input id={`${grip}-name`} className="input" value={cat.name} maxLength={LIMITS.catName} autoComplete="off" onChange={(e) => onEdit({ name: e.target.value })} />
          </Field4>
          <div className="d4-field">
            <span className="field-label">Icon</span>
            <div className="wc4-icons" role="radiogroup" aria-label={`Icon for ${cat.name}`}>
              {/* First what it has now, then no emoji (the app's own icon). */}
              {[...new Set([cat.icon, plain, ...CATEGORY_ICONS])].map((ic) => (
                <button type="button" key={ic} role="radio" aria-checked={cat.icon === ic} aria-label={ownIcon({ ...cat, icon: ic }) ? 'Plain icon' : ic} className={cat.icon === ic ? 'on' : ''} onClick={() => onEdit({ icon: ic })}>
                  <CatIcon cat={{ ...cat, icon: ic }} size={20} />
                </button>
              ))}
            </div>
          </div>
          <div className="d4-field">
            <span className="field-label">Color</span>
            <div className="wc4-colors" role="radiogroup" aria-label={`Color for ${cat.name}`}>
              {CATEGORY_COLORS.map((col) => (
                <button type="button" key={col} role="radio" aria-checked={cat.color === col} aria-label={col} className={cat.color === col ? 'on' : ''} style={{ '--c': col }} onClick={() => onEdit({ color: col })} />
              ))}
            </div>
          </div>
          {cat.id === OTHER ? (
            <p className="muted small wc4-keep">Other always stays: wishes from a deleted category go here.</p>
          ) : (
            <button type="button" className="link-btn danger wc4-delete" onClick={onDelete}>
              Delete this category
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export default function WishCategories4({ cats, wishes, api, onClose }) {
  const [list, setList] = useState(cats);
  const [open, setOpen] = useState('');
  const { save, remove, busy } = useCategorySave({ cats, wishes, api, onClose });
  const counts = useMemo(() => {
    const c = {};
    for (const w of wishes) c[w.category] = (c[w.category] || 0) + 1;
    return c;
  }, [wishes]);
  // Mouse at once, touch after a short hold on the handle, like Checklists.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }));
  const add = () => {
    const id = newCategoryId(list.map((c) => c.id));
    const fresh = { id, name: 'New category', color: CATEGORY_COLORS[list.length % CATEGORY_COLORS.length], icon: '' };
    const at = list.findIndex((c) => c.id === OTHER);
    setList(at < 0 ? [...list, fresh] : [...list.slice(0, at), fresh, ...list.slice(at)]);
    setOpen(id);
  };
  return (
    <Dialog4 title="Categories" go={busy ? 'Saving…' : 'Save'} ready={!busy} onClose={onClose} onSubmit={() => save(list)} className="wc4">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => setOpen('')} onDragEnd={(e) => e.over && setList((l) => placeCategory(l, e.active.id, e.over.id))}>
        <ol className="wc4-list">
          {list.map((c) => (
            <Row
              key={c.id}
              cat={c}
              count={counts[c.id] || 0}
              open={open === c.id}
              onOpen={() => setOpen(open === c.id ? '' : c.id)}
              onKey={(by) => setList((l) => moveCategory(l, c.id, by))}
              onEdit={(patch) => setList((l) => l.map((x) => (x.id === c.id ? { ...x, ...patch } : x)))}
              onDelete={async () => {
                if (await remove(c, counts[c.id] || 0)) setList((l) => l.filter((x) => x.id !== c.id));
              }}
            />
          ))}
        </ol>
      </DndContext>
      {list.length < LIMITS.cats && (
        <button type="button" className="btn wc4-add" onClick={add}>
          <PlusIcon size={14} /> Add a category
        </button>
      )}
    </Dialog4>
  );
}
