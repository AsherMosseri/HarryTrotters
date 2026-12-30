import { useEffect, useMemo, useRef, useState } from 'react';
import { useSure } from '../data/heard.js';
import { WhenSure } from './Waiting.jsx';
import { SUBTEAMS } from '../config.js';
import { relTime, useEscape, useLocalStorage, isTouch } from '../util.js';
import { CloseIcon, Overlay, PlusIcon } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { useV4 } from '../controls.js';
import { CatIcon } from './CatIcon.jsx';
import { confirmDialog, promptDialog } from './Dialogs.jsx';
import PhotoViewer from './PhotoViewer.jsx';
import WishCategories4, { useCategorySave } from './WishCategories4.jsx';
import { RowMenu } from './shell/RowMenu.jsx';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  CLOSED,
  LIMITS,
  OTHER,
  SORTS,
  WISH_PRIORITIES,
  WISH_STATUSES,
  canAddToParts,
  canEditWish,
  canManageWishes,
  categoryList,
  categoryOf,
  cleanWish,
  filterWishes,
  groupByCategory,
  linkDetails,
  linkSite,
  moveCategory,
  newCategoryId,
  shownStatus,
  sortWishes,
  voteNames,
  votedBy,
  wishTotal,
  wishTotals,
} from '../../functions/shared/wishlist.js';
import { PageTitle } from './shell/ConnectionPill.jsx';
import './wishlist4.css';

// Build → Wishlist (functions/shared/wishlist.js has the rules): things the
// team would like for the robot, in categories, with a +1 from everyone
// who wants it too. Team management approves, orders and adds them to Parts.

const money = (n) => (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
const statusById = Object.fromEntries(WISH_STATUSES.map((s) => [s.id, s]));
const prioById = Object.fromEntries(WISH_PRIORITIES.map((p) => [p.id, p]));
const first = (name) => (name || '').split(' ')[0];

function CatChip({ cat, count, on, onClick }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      className={`wish-cat${on ? ' on' : ''}${onClick ? ' tap' : ''}`}
      style={{ '--c': cat.color }}
      onClick={onClick}
      aria-pressed={onClick ? !!on : undefined}
      type={onClick ? 'button' : undefined}
    >
      <span className="wish-cat-icon" aria-hidden="true">
        <CatIcon cat={cat} size={15} />
      </span>
      {cat.name}
      {count !== undefined && <strong>{count}</strong>}
    </Tag>
  );
}

function StatusPill({ status }) {
  const s = statusById[status] || WISH_STATUSES[0];
  return (
    <span className="wish-status" style={{ '--c': s.color }}>
      <span className="dot" />
      {s.label}
    </span>
  );
}

// Team management's status picker on a card. Not now asks for a reason (optional).
function StatusPicker({ wish, shown, onSet }) {
  const s = statusById[shown] || WISH_STATUSES[0];
  return (
    <label className="status-select compact wish-status-pick" style={{ '--c': s.color }}>
      <span className="dot" />
      <span>{s.label}</span>
      <select
        value={shown}
        aria-label={`Status of ${wish.name}`}
        onChange={async (e) => {
          const to = e.target.value;
          if (to === 'notnow') {
            const reason = await promptDialog({
              title: 'Not now',
              body: `Why not now for “${wish.name}”? ${first(wish.by)} sees this. You can leave it empty.`,
              placeholder: 'e.g. Over budget until after the qualifier',
              initial: wish.reason || '',
              okLabel: 'Set Not now',
              maxLength: LIMITS.reason,
            });
            if (reason === null) return;
            onSet(to, reason);
          } else onSet(to, '');
        }}
      >
        {WISH_STATUSES.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function WishCard({ wish, cats, partsById, actor, showCat, flash, api, onEdit, onVoters, onPhoto, onOpenPart, orderTask = null, onOrder = null, onOpenTask }) {
  const cat = categoryOf(cats, wish.category);
  const shown = shownStatus(wish, partsById);
  const prio = prioById[wish.priority] || prioById.want;
  const voters = voteNames(wish);
  const mine = votedBy(wish, actor.name);
  const own = wish.by === actor.name;
  const lead = canManageWishes(actor);
  const editable = canEditWish(wish, actor);
  const part = wish.partId ? partsById[wish.partId] : null;
  const total = wishTotal(wish);
  const [ordering, setOrdering] = useState(false);
  return (
    <li id={`wish-${wish.id}`} className={`wish-card${CLOSED.includes(shown) ? ' is-closed' : ''}${flash ? ' flash' : ''}`}>
      {wish.photo?.thumbUrl && (
        <button className="wish-photo" onClick={() => onPhoto(wish)} aria-label={`Photo of ${wish.name}`}>
          <img src={wish.photo.thumbUrl} alt="" loading="lazy" />
        </button>
      )}
      <div className="wish-main">
        <div className="wish-top">
          {editable ? (
            <button className="wish-name" onClick={() => onEdit(wish)} title="Edit">
              {wish.name}
            </button>
          ) : (
            <span className="wish-name">{wish.name}</span>
          )}
          <span className={`wish-prio p-${prio.id}`}>{prio.label}</span>
        </div>
        {wish.why && <p className="wish-why">{wish.why}</p>}
        <div className="wish-meta">
          {showCat && <CatChip cat={cat} />}
          {lead ? <StatusPicker wish={wish} shown={shown} onSet={(to, reason) => api.setWishStatus(wish, to, reason)} /> : <StatusPill status={shown} />}
          {wish.price != null && (
            <span className="money">
              {wish.qty > 1 ? `${money(wish.price)} × ${wish.qty} = ${money(total)}` : money(wish.price)}
            </span>
          )}
          {wish.price == null && wish.qty > 1 && <span className="muted">× {wish.qty}</span>}
          {wish.subteam && <span className="muted">{wish.subteam}</span>}
          {wish.url && (
            <a href={wish.url} target="_blank" rel="noreferrer" className="wish-link">
              {linkSite(wish.url) || 'Link'} <Icon name="external" size={12} />
            </a>
          )}
        </div>
        {shown === 'notnow' && wish.reason && (
          <p className="wish-reason">
            <b>Not now:</b> {wish.reason}
          </p>
        )}
        <div className="wish-foot">
          <span className="muted small wish-by">
            {own ? 'You' : first(wish.by)} · {relTime(wish.createdAt)}
          </span>
          <span className="spacer" />
          {/* 4.0: "Order it" makes a task to order it (once; then it opens that task). */}
          {orderTask ? (
            <button className="link-btn small" onClick={() => onOpenTask?.(orderTask.id)}>
              {orderTask.status === 'done' ? 'Ordered' : 'Order task'} <Icon name="external" size={12} />
            </button>
          ) : (
            onOrder &&
            !CLOSED.includes(shown) && (
              <button
                className="btn small-btn wish-order"
                disabled={ordering}
                onClick={async () => {
                  setOrdering(true);
                  try {
                    await onOrder(wish);
                  } finally {
                    setOrdering(false);
                  }
                }}
              >
                <Icon name="tasks" size={14} /> Order it
              </button>
            )
          )}
          {part ? (
            <button className="link-btn small" onClick={() => onOpenPart(part)}>
              In Parts <Icon name="external" size={12} />
            </button>
          ) : (
            lead &&
            canAddToParts(wish) && (
              <button className="btn small-btn" onClick={() => api.addWishToParts(wish)}>
                <PlusIcon size={14} /> Add to Parts
              </button>
            )
          )}
          <span className="wish-votes">
            {!own && (
              <button
                className={`wish-vote${mine ? ' on' : ''}`}
                aria-pressed={mine}
                onClick={() => api.voteWish(wish, !mine)}
                title={mine ? 'Take back your +1' : 'Want this too'}
              >
                {mine ? '✓ Want it' : '+1 Want this too'}
              </button>
            )}
            <button
              className="wish-count"
              onClick={() => onVoters(wish)}
              aria-label={`${voters.length} ${voters.length === 1 ? 'person wants' : 'people want'} this too. Show who`}
              disabled={!voters.length}
            >
              {voters.length}
            </button>
          </span>
        </div>
      </div>
    </li>
  );
}

function WishDialog({ wish, cats, actor, api, onClose }) {
  useEscape(onClose);
  const [form, setForm] = useState({
    name: wish.name || '',
    // A new wish starts with none picked (Drivetrain was, so wishes were
    // filed there by mistake); skipped, it goes in Other.
    category: wish.category || '',
    why: wish.why || '',
    url: wish.url || '',
    price: wish.price ?? '',
    qty: wish.qty ?? 1,
    priority: wish.priority || 'want',
    subteam: wish.subteam || '',
  });
  const [photo, setPhoto] = useState(wish.photo || null);
  const [uploading, setUploading] = useState(false);
  // 4.0: a link to paste, the name, category and priority up front; the rest
  // folds under "More details" (open when editing a wish that has any of it).
  const four = useV4();
  const [more, setMore] = useState(!!(wish.why || wish.price || wish.qty > 1 || wish.subteam || wish.photo));
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const set = (patch) => {
    setError('');
    setForm((f) => ({ ...f, ...patch }));
  };
  // 4.0: a pasted link names the store, and fills the name in from its address
  // unless the person wrote one. (Nothing is looked up: the price and photo
  // aren't in the link.)
  const link = linkDetails(form.url);
  const filled = useRef('');
  const setLink = (url) => {
    const { name } = linkDetails(url);
    const ours = !form.name.trim() || form.name === filled.current;
    if (ours) filled.current = name;
    set(ours ? { url, name } : { url });
  };
  // Photos uploaded in this dialog: Cancel removes them all; Save removes
  // the ones that were replaced.
  const made = useRef([]);
  const close = () => {
    for (const p of made.current) api.deleteWishPhoto(p);
    onClose();
  };

  const pick = async (file) => {
    if (!file) return;
    setUploading(true);
    const p = await api.uploadWishPhoto(file);
    setUploading(false);
    if (!p) return;
    made.current.push(p);
    setPhoto(p);
  };

  const submit = async (e) => {
    e.preventDefault();
    const { wish: fields, error: err } = cleanWish(form, cats);
    if (err) return setError(err);
    const keep = { ...fields, photo: photo || null };
    // Photos replaced here (and the one it had, if it changed) go.
    for (const p of made.current) if (p.path !== photo?.path) api.deleteWishPhoto(p);
    made.current = [];
    if (wish.photo?.path && wish.photo.path !== photo?.path) api.deleteWishPhoto(wish.photo);
    onClose();
    if (wish.id) await api.updateWish(wish, keep);
    else await api.createWish(keep);
  };

  const qtyN = parseInt(form.qty, 10) || 1;
  const priceN = parseFloat(String(form.price).replace(/[$,]/g, ''));
  const priceRow = (
    <div className="row gap wish-price-row">
      <span className="money-input">
        $
        <input
          id="wish-price"
          className="input"
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={form.price}
          onChange={(e) => set({ price: e.target.value })}
          placeholder="About"
        />
      </span>
      <span className="muted">×</span>
      <input
        className="input qty"
        type="number"
        min="1"
        inputMode="numeric"
        value={form.qty}
        onChange={(e) => set({ qty: e.target.value })}
        aria-label="How many"
      />
      {Number.isFinite(priceN) && priceN > 0 && <span className="muted small nowrap">= {money(priceN * qtyN)}</span>}
    </div>
  );
  const photoRow = (
    <div className="row gap wish-photo-row">
      {photo?.thumbUrl && <img className="wish-photo-preview" src={photo.thumbUrl} alt="" />}
      <button type="button" className="btn small-btn" disabled={uploading} onClick={() => fileRef.current?.click()}>
        {uploading ? 'Uploading…' : photo ? 'Change' : 'Add a photo'}
      </button>
      {photo && !uploading && (
        <button type="button" className="link-btn" onClick={() => setPhoto(null)}>
          Remove
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={close}>
        <form className={`dialog wish-dialog${four ? ' wish-dialog4' : ''}`} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
          <div className="panel-head">
            <h2>{wish.id ? 'Edit wish' : 'Add a wish'}</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={close} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {four ? (
            <div className="wish-form4">
              <label className="wish-pick">
                <span className="wish-pick-label">
                  Paste a product link <span className="wish-optional">(optional)</span>
                </span>
                <input className="input" value={form.url} onChange={(e) => setLink(e.target.value)} placeholder="gobilda.com/…" inputMode="url" autoCapitalize="off" autoCorrect="off" autoComplete="off" />
                {link.site && (
                  <span className="wish-link-note">
                    From <b>{link.site}</b>
                    {filled.current && form.name === filled.current ? '. Check the name below.' : '.'}
                  </span>
                )}
              </label>
              <label className="wish-pick">
                <span className="wish-pick-label">What do we want?</span>
                <input
                  className="input big"
                  autoFocus={!wish.id && !isTouch}
                  value={form.name}
                  maxLength={LIMITS.name}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder="e.g. Mecanum wheels"
                  autoComplete="off"
                />
              </label>
              <div className="wish-pick">
                <span className="wish-pick-label" id="wish-cat-label">
                  Category <span className="wish-optional">(skip it for Other)</span>
                </span>
                <div className="wish-cat-picks" role="radiogroup" aria-labelledby="wish-cat-label">
                  {cats.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      role="radio"
                      aria-checked={form.category === c.id}
                      className={`chip wish-cat-chip${form.category === c.id ? ' on' : ''}`}
                      onClick={() => set({ category: form.category === c.id ? '' : c.id })}
                    >
                      <span className="wish-cat-icon" aria-hidden="true">
                        <CatIcon cat={c} size={17} />
                      </span>{' '}
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="wish-pick">
                <span className="wish-pick-label" id="wish-prio-label">
                  How much do we need it?
                </span>
                <div className="segmented wish-prio-pick" role="group" aria-labelledby="wish-prio-label">
                  {WISH_PRIORITIES.map((p) => (
                    <button type="button" key={p.id} aria-pressed={form.priority === p.id} className={`plain-seg${form.priority === p.id ? ' on' : ''}`} onClick={() => set({ priority: p.id })}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="text-btn wish-more-btn" aria-expanded={more} onClick={() => setMore(!more)}>
                <Icon name={more ? 'chevronUp' : 'chevronDown'} size={15} />
                {more ? 'Fewer details' : 'More details: why, price, photo'}
              </button>
              {more && (
                <div className="wish-more">
                  <label className="wish-pick">
                    <span className="wish-pick-label">Why</span>
                    <textarea className="input" rows={2} maxLength={LIMITS.why} value={form.why} onChange={(e) => set({ why: e.target.value })} placeholder="What it would help with" />
                  </label>
                  <div className="wish-pick">
                    <label className="wish-pick-label" htmlFor="wish-price">
                      Price each × how many
                    </label>
                    {priceRow}
                  </div>
                  <div className="wish-more-pair">
                    <label className="wish-pick">
                      <span className="wish-pick-label">Subteam</span>
                      <select className="input" value={form.subteam} onChange={(e) => set({ subteam: e.target.value })}>
                        <option value="">None</option>
                        {SUBTEAMS.map((st) => (
                          <option key={st}>{st}</option>
                        ))}
                      </select>
                    </label>
                    <div className="wish-pick">
                      <span className="wish-pick-label">Photo</span>
                      {photoRow}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <input
                className="input big"
                autoFocus={!wish.id && !isTouch}
                value={form.name}
                maxLength={LIMITS.name}
                onChange={(e) => set({ name: e.target.value })}
                placeholder="e.g. Mecanum wheels"
                autoComplete="off"
                aria-label="What do we want?"
              />
              <div className="fields">
                <label className="field-label" htmlFor="wish-cat">
                  Category
                </label>
                <select id="wish-cat" className="input" value={form.category} onChange={(e) => set({ category: e.target.value })}>
                  {(!wish.id || !form.category) && <option value="">Pick one (or Other)</option>}
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon || '✨'} {c.name}
                    </option>
                  ))}
                </select>
                <span className="field-label">Priority</span>
                <div className="segmented" role="group" aria-label="Priority">
                  {WISH_PRIORITIES.map((p) => (
                    <button type="button" key={p.id} className={`plain-seg${form.priority === p.id ? ' on' : ''}`} onClick={() => set({ priority: p.id })}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <label className="field-label" htmlFor="wish-why">
                  Why
                </label>
                <textarea
                  id="wish-why"
                  className="input"
                  rows={2}
                  maxLength={LIMITS.why}
                  value={form.why}
                  onChange={(e) => set({ why: e.target.value })}
                  placeholder="What it would help with (optional)"
                />
                <label className="field-label" htmlFor="wish-url">
                  Link
                </label>
                <input
                  id="wish-url"
                  className="input"
                  value={form.url}
                  onChange={(e) => set({ url: e.target.value })}
                  placeholder="Product page (optional)"
                  inputMode="url"
                  autoCapitalize="off"
                  autoCorrect="off"
                />
                <label className="field-label" htmlFor="wish-price">
                  Price
                </label>
                {priceRow}
                <label className="field-label" htmlFor="wish-sub">
                  Subteam
                </label>
                <select id="wish-sub" className="input" value={form.subteam} onChange={(e) => set({ subteam: e.target.value })}>
                  <option value="">None</option>
                  {SUBTEAMS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <span className="field-label">Photo</span>
                {photoRow}
              </div>
            </>
          )}
          {error && <p className="form-error">{error}</p>}
          <div className="row gap end wish-save-bar">
            {wish.id && canEditWish(wish, actor) && (
              <button
                type="button"
                className="link-btn danger"
                onClick={async () => {
                  if (!(await confirmDialog({ title: `Delete “${wish.name}”?`, body: 'It comes off the wishlist for everyone, with its votes.', okLabel: 'Delete', danger: true })))
                    return;
                  close();
                  api.deleteWish(wish);
                }}
              >
                Delete
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={close}>
              Cancel
            </button>
            <button className="btn primary" disabled={!form.name.trim() || uploading}>
              {wish.id ? 'Save' : 'Add wish'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

function VotersDialog({ wish, onClose }) {
  useEscape(onClose);
  const names = voteNames(wish).sort((a, b) => a.localeCompare(b));
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog wish-voters" role="dialog" aria-label="Who wants this" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Want this too</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            {wish.name} · added by {wish.by}
          </p>
          <ul className="wish-voter-list">
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      </div>
    </Overlay>
  );
}

// Team management's category editor: add, rename, recolor, reorder, remove.
// Wishes in a removed category move to Other (Other itself stays).
function CategoriesDialog({ cats, wishes, api, onClose }) {
  useEscape(onClose);
  const [list, setList] = useState(cats);
  const { save, remove, busy } = useCategorySave({ cats, wishes, api, onClose, askAgain: true });
  const counts = useMemo(() => {
    const c = {};
    for (const w of wishes) c[w.category] = (c[w.category] || 0) + 1;
    return c;
  }, [wishes]);
  const edit = (id, patch) => setList((l) => l.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog wish-cats-dialog" role="dialog" aria-label="Categories" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Categories</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <ol className="wish-cat-rows">
            {list.map((c, i) => (
              <li key={c.id} className="wish-cat-row" style={{ '--c': c.color }}>
                <div className="wish-cat-line">
                  <select className="input wish-icon-pick" value={c.icon} onChange={(e) => edit(c.id, { icon: e.target.value })} aria-label={`Icon for ${c.name}`}>
                    {[...new Set([c.icon, ...CATEGORY_ICONS])].map((ic) => (
                      <option key={ic} value={ic}>
                        {ic || '✨'}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input wish-cat-name"
                    value={c.name}
                    maxLength={LIMITS.catName}
                    onChange={(e) => edit(c.id, { name: e.target.value })}
                    aria-label="Category name"
                  />
                  <span className="muted small nowrap">{counts[c.id] || 0}</span>
                  <button type="button" className="icon-btn" disabled={i === 0} onClick={() => setList((l) => moveCategory(l, c.id, -1))} aria-label={`Move ${c.name} up`}>
                    ↑
                  </button>
                  <button type="button" className="icon-btn" disabled={i === list.length - 1} onClick={() => setList((l) => moveCategory(l, c.id, 1))} aria-label={`Move ${c.name} down`}>
                    ↓
                  </button>
                  {c.id !== OTHER ? (
                    <button type="button" className="icon-btn" onClick={async () => (await remove(c, counts[c.id] || 0)) && setList((l) => l.filter((x) => x.id !== c.id))} aria-label={`Remove ${c.name}`}>
                      <CloseIcon />
                    </button>
                  ) : (
                    <span className="wish-cat-keep" title="Other stays: removed categories’ wishes go here" />
                  )}
                </div>
                <div className="wish-swatches" role="radiogroup" aria-label={`Color for ${c.name}`}>
                  {CATEGORY_COLORS.map((col) => (
                    <button
                      type="button"
                      key={col}
                      role="radio"
                      aria-checked={c.color === col}
                      aria-label={col}
                      className={`wish-swatch${c.color === col ? ' on' : ''}`}
                      style={{ '--c': col }}
                      onClick={() => edit(c.id, { color: col })}
                    />
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {list.length < LIMITS.cats && (
            <button
              type="button"
              className="btn small-btn wish-cat-add"
              onClick={() =>
                setList((l) => {
                  const id = newCategoryId(l.map((c) => c.id));
                  const at = l.findIndex((c) => c.id === OTHER);
                  const fresh = { id, name: 'New category', color: CATEGORY_COLORS[l.length % CATEGORY_COLORS.length], icon: '⚙️' };
                  return at < 0 ? [...l, fresh] : [...l.slice(0, at), fresh, ...l.slice(at)];
                })
              }
            >
              <PlusIcon size={14} /> Add a category
            </button>
          )}
          <div className="row gap end">
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => save(list)}>
              Save
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

const NO_FILTERS = { cats: [], status: '', priority: '', subteam: '', mine: false, q: '', showClosed: false };

// focus: { id, at } from a notification: show that wish (filters cleared) and flash it.
// tasks, onOrder, onOpenTask (4.0): "Order it" on a wish makes a task to order
// it (the task remembers the wish: wishId), then the button opens that task.
export default function WishlistView({ wishes, savedCats, parts, actor, api, focus, onOpenPart, tasks = [], onOrder = null, onOpenTask, loaded = true }) {
  const wishSure = useSure('?Wishes');
  const four = useV4();
  const cats = useMemo(() => categoryList(savedCats), [savedCats]);
  const orderTasks = useMemo(() => new Map(onOrder ? tasks.filter((t) => t.wishId && !t.deletedAt).map((t) => [t.wishId, t]) : []), [tasks, onOrder]);
  const partsById = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p])), [parts]);
  const [f, setF] = useState(NO_FILTERS);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const [sort, setSort] = useLocalStorage('wish-sort', 'votes');
  const [layout, setLayout] = useLocalStorage('wish-layout', 'group');
  const [folded, setFolded] = useLocalStorage('wish-folded', {});
  const [editing, setEditing] = useState(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [voters, setVoters] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [flashId, setFlashId] = useState(null);
  const lead = canManageWishes(actor);

  const totals = useMemo(() => wishTotals(wishes, partsById), [wishes, partsById]);
  const rows = useMemo(() => sortWishes(filterWishes(wishes, f, actor.name, partsById), sort), [wishes, f, actor.name, partsById, sort]);
  const groups = useMemo(() => groupByCategory(rows, cats), [rows, cats]);
  // Chip counts: what the other filters leave in each category.
  const catCounts = useMemo(() => {
    const c = {};
    for (const w of filterWishes(wishes, { ...f, cats: [] }, actor.name, partsById)) c[w.category] = (c[w.category] || 0) + 1;
    return c;
  }, [wishes, f, actor.name, partsById]);
  const anyFilter = f.cats.length || f.status || f.priority || f.subteam || f.mine || f.q;
  // How many of the sheet's filters are on (the Filter button says so).
  const sheetCount = [f.status, f.priority, f.subteam, f.mine, f.showClosed && !f.status].filter(Boolean).length;
  const [filterSheet, setFilterSheet] = useState(false);

  // Once per focus, as soon as that wish has loaded.
  const focused = useRef(null);
  useEffect(() => {
    if (!focus?.id || focused.current === focus.at) return;
    const w = wishes.find((x) => x.id === focus.id);
    if (!w) return;
    focused.current = focus.at;
    setF({ ...NO_FILTERS, showClosed: CLOSED.includes(shownStatus(w, partsById)) });
    setFolded((x) => ({ ...x, [w.category]: false }));
    setFlashId(w.id);
    setTimeout(() => document.getElementById(`wish-${w.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
    setTimeout(() => setFlashId(null), 2000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.at, wishes]);

  // Phones: search on its own line, the rest in one row that scrolls sideways.
  const searchBox = (
    <input className="search wish-search" type="search" placeholder="Search wishes…" value={f.q} onChange={(e) => set({ q: e.target.value })} aria-label="Search wishes" />
  );
  const card = (w, showCat) => (
    <WishCard
      key={w.id}
      wish={w}
      cats={cats}
      partsById={partsById}
      actor={actor}
      showCat={showCat}
      flash={flashId === w.id}
      api={api}
      onEdit={setEditing}
      onVoters={setVoters}
      onPhoto={setPhoto}
      onOpenPart={onOpenPart}
      orderTask={orderTasks.get(w.id) || null}
      onOrder={onOrder}
      onOpenTask={onOpenTask}
    />
  );

  const sheets = (
    <>
      {filterSheet && (
        <Overlay>
          <div className="panel-backdrop center" onClick={() => setFilterSheet(false)}>
            <div className="dialog wish-filter-sheet" role="dialog" aria-label="Sort and filter" onClick={(e) => e.stopPropagation()}>
              <div className="panel-head">
                <h2>Sort and filter</h2>
                <span className="spacer" />
                <button type="button" className="icon-btn" onClick={() => setFilterSheet(false)} aria-label="Close">
                  <CloseIcon />
                </button>
              </div>
              <div className="wish-filter-fields">
                <label className="wish-filter-field">
                  <span>Sort</span>
                  <select className="input wish-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
                    {SORTS.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="wish-filter-field">
                  <span>Status</span>
                  <select className="input wish-select" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
                    <option value="">Any status</option>
                    {WISH_STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({totals.byStatus[s.id] || 0})
                      </option>
                    ))}
                  </select>
                </label>
                {/* 4.0 has only Sort, Status, Mine and finished ones. */}
                {!four && (
                  <>
                    <label className="wish-filter-field">
                      <span>Priority</span>
                      <select className="input wish-select" value={f.priority} onChange={(e) => set({ priority: e.target.value })} aria-label="Priority">
                        <option value="">Any priority</option>
                        {WISH_PRIORITIES.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="wish-filter-field">
                      <span>Subteam</span>
                      <select className="input wish-select" value={f.subteam} onChange={(e) => set({ subteam: e.target.value })} aria-label="Subteam">
                        <option value="">Any subteam</option>
                        {SUBTEAMS.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                <div className="wish-switches">
                  <label className="wish-switch">
                    <span>Mine</span>
                    <span className="switch">
                      <input type="checkbox" checked={f.mine} onChange={(e) => set({ mine: e.target.checked })} />
                      <span />
                    </span>
                  </label>
                  {!f.status && (
                    <label className="wish-switch">
                      <span>
                        Show finished <span className="muted">({totals.closed})</span>
                      </span>
                      <span className="switch">
                        <input type="checkbox" checked={f.showClosed} onChange={(e) => set({ showClosed: e.target.checked })} />
                        <span />
                      </span>
                    </label>
                  )}
                </div>
              </div>
              <div className="wish-filter-foot">
                {sheetCount > 0 && (
                  <button className="link-btn" onClick={() => setF((x) => ({ ...x, status: '', priority: '', subteam: '', mine: false, showClosed: false }))}>
                    Clear these
                  </button>
                )}
                <span className="spacer" />
                <button className="btn primary" onClick={() => setFilterSheet(false)}>
                  Done
                </button>
              </div>
            </div>
          </div>
        </Overlay>
      )}
      {editing && <WishDialog wish={editing} cats={cats} actor={actor} api={api} onClose={() => setEditing(null)} />}
      {voters && <VotersDialog wish={wishes.find((w) => w.id === voters.id) || voters} onClose={() => setVoters(null)} />}
      {catsOpen && (four ? <WishCategories4 cats={cats} wishes={wishes} api={api} onClose={() => setCatsOpen(false)} /> : <CategoriesDialog cats={cats} wishes={wishes} api={api} onClose={() => setCatsOpen(false)} />)}
      {photo && <PhotoViewer photos={[photo.photo]} index={0} onIndex={() => {}} onClose={() => setPhoto(null)} />}
    </>
  );
  const bar = (
    <div className="wish-filters">
      {/* Search with Filter beside it (sort and the filters live in one sheet). */}
      <div className="wish-search-row">
        {searchBox}
        <button className={`chip wish-filter-btn${sheetCount ? ' on' : ''}`} onClick={() => setFilterSheet(true)} aria-haspopup="dialog">
          <Icon name="filter" size={15} /> Filter{sheetCount ? ` · ${sheetCount}` : ''}
        </button>
        {anyFilter ? (
          <button className="link-btn" onClick={() => setF((x) => ({ ...NO_FILTERS, showClosed: x.showClosed }))}>
            Clear
          </button>
        ) : null}
      </div>
      {/* The layout: the shared tab style, full width with equal parts. */}
      <div className="seg-tabs wish-layout" role="group" aria-label="Layout">
        <button className={layout === 'group' ? 'on' : ''} onClick={() => setLayout('group')} aria-pressed={layout === 'group'}>
          By category
        </button>
        <button className={layout === 'list' ? 'on' : ''} onClick={() => setLayout('list')} aria-pressed={layout === 'list'}>
          List
        </button>
      </div>
    </div>
  );
  const list = !wishes.length ? (
    <WhenSure of="?Wishes" lines={3}>
    <div className="empty-card">
      <h2>No wishes yet</h2>
      <p className="muted">
        Put anything the team would like for the robot here: parts, tools, spares, team gear. Teammates can +1 what they want too, and team management
        approves and orders.
      </p>
      <button className="btn primary" onClick={() => setEditing({})}>
        <PlusIcon /> Add the first wish
      </button>
    </div>
    </WhenSure>
  ) : !rows.length ? (
    <p className="empty">No wishes match.</p>
  ) : layout === 'list' ? (
    <ul className="wish-list">{rows.map((w) => card(w, true))}</ul>
  ) : (
    groups.map(({ cat, items, total }) => {
      const shut = !!folded[cat.id];
      return (
        <section key={cat.id} className="wish-group" style={{ '--c': cat.color }}>
          <button className="wish-group-head" onClick={() => setFolded((x) => ({ ...x, [cat.id]: !shut }))} aria-expanded={!shut}>
            <span className="wish-group-icon" aria-hidden="true">
              <CatIcon cat={cat} size={19} />
            </span>
            <h2>{cat.name}</h2>
            <span className="wish-group-count">{items.length}</span>
            <span className="spacer" />
            {total > 0 && <span className="money muted">{money(total)}</span>}
            <span className={`wish-chev${shut ? '' : ' open'}`} aria-hidden="true" />
          </button>
          {!shut && <ul className="wish-list">{items.map((w) => card(w, false))}</ul>}
        </section>
      );
    })
  );
  if (four) {
    const add = (label) => (
      <button className="btn primary" onClick={() => setEditing({})}>
        <PlusIcon /> {label}
      </button>
    );
    // Nothing on it yet: only the card that says so, with its one button.
    if (!wishes.length)
      return (
        <main className="content wishlist wish4">
          <div className="ms-header">
            <PageTitle>Wishlist</PageTitle>
          </div>
          {loaded && wishSure ? (
            <div className="empty-card">
              <h2>No wishes yet</h2>
              <p className="muted">Parts, tools, spares, team gear: anything you’d like for the team. Teammates can +1 what they want too.</p>
              {add('Add a wish')}
            </div>
          ) : (
            <p className="muted">Loading…</p>
          )}
          {sheets}
        </main>
      );
    return (
      <main className="content wishlist wish4">
        <div className="ms-header">
          <PageTitle>Wishlist</PageTitle>
        </div>
        <div className="wish4-top">
          <p className="muted">
            {totals.open} {totals.open === 1 ? 'wish' : 'wishes'}
            {totals.approved > 0 && (
              <>
                {' · '}
                <b className="money">{money(totals.approved)}</b> approved, not bought
              </>
            )}
          </p>
          {add('Add a wish')}
          {lead && <RowMenu label="More for the wishlist" items={[{ label: 'Categories', icon: 'edit', run: () => setCatsOpen(true) }]} />}
        </div>
        {bar}
        {list}
        {sheets}
      </main>
    );
  }

  return (
    <main className="content wishlist">
      <div className="ms-header">
        <div>
          <PageTitle>Wishlist</PageTitle>
          <p className="muted">
            {totals.open} {totals.open === 1 ? 'wish' : 'wishes'} · Approved, not bought yet <b className="money">{money(totals.approved)}</b>
          </p>
        </div>
        <span className="spacer" />
        {lead && (
          <button className="btn" onClick={() => setCatsOpen(true)}>
            Categories
          </button>
        )}
        <button className="btn primary" onClick={() => setEditing({})}>
          <PlusIcon /> Add a wish
        </button>
      </div>

      <div className="wish-cats chip-scroll" role="group" aria-label="Categories">
        {cats.map((c) => (
          <CatChip
            key={c.id}
            cat={c}
            count={catCounts[c.id] || 0}
            on={f.cats.includes(c.id)}
            onClick={() => set({ cats: f.cats.includes(c.id) ? f.cats.filter((x) => x !== c.id) : [...f.cats, c.id] })}
          />
        ))}
      </div>

      {bar}
      {list}
      {sheets}
    </main>
  );
}
