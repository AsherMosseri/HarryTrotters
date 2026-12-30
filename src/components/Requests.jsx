import { useEffect, useRef, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { REQUESTS_TO } from '../config.js';
import { firstName, isTouch, relTime } from '../util.js';
import { Avatar, CloseIcon, DisplayName, Overlay } from './common.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { undoable } from '../undo.js';
import { useV4 } from '../controls.js';
import { Icon } from './shell/icons.jsx';
import { RowMenu } from './shell/RowMenu.jsx';
import { guessArea } from '../feedbackArea.js';
import './you.css';
import { FEEDBACK_TYPES, MAX_TAGS, TAG_GROUPS, feedbackFilter, tagGroup, tagsOf, toggleTag, typeLabel, typeOf } from '../../functions/shared/feedback.js';

export const REQUEST_STATUSES = [
  { id: 'new', label: 'New', icon: '' },
  { id: 'planned', label: 'Planned', icon: '' },
  { id: 'working', label: 'In progress', icon: '' },
  { id: 'done', label: 'Added', icon: '' },
  { id: 'declined', label: 'Not now', icon: '' },
];
const statusOf = (id) => REQUEST_STATUSES.find((s) => s.id === id) || REQUEST_STATUSES[0];

const TABS = [
  ['open', 'Open', (r) => ['new', 'planned', 'working'].includes(r.status)],
  ['done', 'Added', (r) => r.status === 'done'],
  ['declined', 'Not now', (r) => r.status === 'declined'],
];
const tabOf = (r) => TABS.find(([, , has]) => has(r))?.[0] || 'open';

// The idea box: type it, tap Send. onSend resolves false if it didn't save.
export function RequestBox({ onSend, autoFocus, initial = '' }) {
  const [text, setText] = useState(initial);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const send = async () => {
    const t = text.trim();
    // Nothing typed yet: the button stays ready (not grayed out) and takes you to the box.
    if (!t) return box.current?.focus();
    if (busy) return;
    setBusy(true);
    const ok = await onSend(t);
    setBusy(false);
    if (ok === false) return;
    setText('');
    setSent(true);
  };
  return (
    <div className="request-box">
      <textarea
        ref={box}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSent(false);
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && send()}
        rows={2}
        maxLength={2000}
        placeholder="I wish the app could…"
        aria-label="Your idea"
        autoFocus={autoFocus}
      />
      <div className="request-box-foot">
        {sent ? (
          <span className="request-sent" role="status">
            ✓ Sent to {firstName(REQUESTS_TO)}. Thanks!
          </span>
        ) : (
          <span className="muted tiny">Goes straight to {firstName(REQUESTS_TO)}.</span>
        )}
        <button className="btn primary" disabled={busy} onClick={send}>
          {busy ? 'Sending…' : 'Send idea'}
        </button>
      </div>
    </div>
  );
}

function RequestItem({ r, actor, api, focused, onMakeTask, four = false }) {
  const [replying, setReplying] = useState(false);
  const [retag, setRetag] = useState(false);
  const [reply, setReply] = useState(r.reply || '');
  const ref = useRef(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center' });
  }, [focused]);
  const votes = Object.keys(r.votes || {});
  const downs = Object.keys(r.downvotes || {});
  const mine = votes.includes(actor.name) ? 'up' : downs.includes(actor.name) ? 'down' : null;
  const st = statusOf(r.status);
  // Only REQUESTS_TO (Asher) sets the status, replies, and turns ideas into tasks.
  const owner = actor.name === REQUESTS_TO;
  const canDelete = owner || r.by === actor.name;
  const setStatus = (to) => {
    const from = r.status;
    api.updateRequest(r.id, { status: to });
    undoable({ text: `Request: ${statusOf(to).label}`, undo: () => api.updateRequest(r.id, { status: from }) });
  };
  const remove = async () =>
    (await confirmDialog({ title: four ? 'Delete this feedback?' : 'Delete this idea?', body: 'Its votes go with it.', okLabel: 'Delete', danger: true })) &&
    api.deleteRequest(r.id, r.shot || null);
  return (
    <li ref={ref} className={`request${focused ? ' focused' : ''}${r.status === 'new' && owner ? ' unseen' : ''}`}>
      <div className="request-head">
        <Avatar name={r.by} size={24} />
        <DisplayName name={r.by} className="request-by" />
        <span className="muted tiny">{relTime(r.at)}</span>
        <span className="spacer" />
        <span className={`request-status s-${r.status}`}>{st.label}</span>
      </div>
      {r.kind && <span className="request-kind">Profile style</span>}
      {four && <FeedbackChips r={r} />}
      <p className="request-text">{r.text}</p>
      {four && r.shot?.thumbUrl && (
        <a className="fb-shot" href={r.shot.url || r.shot.thumbUrl} target="_blank" rel="noreferrer" aria-label="Open the screenshot">
          <img src={r.shot.thumbUrl} alt="Screenshot" loading="lazy" />
        </a>
      )}
      {four && owner && retag && (
        <TagPicker
          type={typeOf(r)}
          tags={tagsOf(r)}
          onCancel={() => setRetag(false)}
          onSave={({ type, tags }) => {
            const before = { type: typeOf(r), tags: tagsOf(r) };
            api.updateRequest(r.id, { type, tags });
            setRetag(false);
            undoable({ text: 'Tags changed', undo: () => api.updateRequest(r.id, before) });
          }}
        />
      )}
      {r.reply && !replying && (
        <p className="request-reply">
          <b>{firstName(r.updatedBy || REQUESTS_TO)}:</b> {r.reply}
        </p>
      )}
      {replying && (
        <div className="request-reply-edit">
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} maxLength={1000} placeholder="Reply…" autoFocus />
          <div className="row gap">
            <span className="spacer" />
            <button className="btn" onClick={() => setReplying(false)}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                api.updateRequest(r.id, { reply: reply.trim() });
                setReplying(false);
              }}
            >
              Save reply
            </button>
          </div>
        </div>
      )}
      {(votes.length > 0 || downs.length > 0) && (
        <p className="request-voters">
          {votes.length > 0 && <span>👍 Wanted by {votes.map(firstName).join(', ')}</span>}
          {downs.length > 0 && <span>👎 Not for {downs.map(firstName).join(', ')}</span>}
        </p>
      )}
      <div className="request-actions">
        <button
          className={`vote-btn${mine === 'up' ? ' on' : ''}`}
          onClick={() => api.voteRequest(r.id, mine === 'up' ? null : 'up')}
          aria-pressed={mine === 'up'}
          aria-label="Want this"
          title="Want this too"
        >
          👍 {votes.length || ''}
        </button>
        <button
          className={`vote-btn down${mine === 'down' ? ' on' : ''}`}
          onClick={() => api.voteRequest(r.id, mine === 'down' ? null : 'down')}
          aria-pressed={mine === 'down'}
          aria-label="Don't want this"
          title="Not for me"
        >
          👎 {downs.length || ''}
        </button>
        {four && owner && !replying && (
          <button className="link-btn small" onClick={() => setReplying(true)}>
            {r.reply ? 'Edit reply' : 'Reply'}
          </button>
        )}
        {!four && owner && (
          <>
            <select
              className="request-status-select"
              value={r.status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label="Status"
            >
              {REQUEST_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            {!replying && (
              <button className="link-btn small" onClick={() => setReplying(true)}>
                {r.reply ? 'Edit reply' : 'Reply'}
              </button>
            )}
            <button className="link-btn small" onClick={() => onMakeTask(r)}>
              Make a task
            </button>
          </>
        )}
        <span className="spacer" />
        {/* 4.0: the owner's status, tags, task and delete in one menu; the status shows once, at the top. */}
        {four && owner && (
          <RowMenu
            label="Status, tags and more"
            items={[
              ...REQUEST_STATUSES.map((s) => ({ label: s.label, icon: s.id === r.status ? 'check' : 'right', note: s.id === r.status ? 'Now' : '', run: () => s.id !== r.status && setStatus(s.id) })),
              { label: 'Change tags', icon: 'tag', run: () => setRetag(true) },
              { label: 'Make a task', icon: 'tasks', run: () => onMakeTask(r) },
              { label: 'Delete', icon: 'trash', danger: true, run: remove },
            ]}
          />
        )}
        {canDelete && !(four && owner) && (
          <button className="link-btn small danger" onClick={remove} aria-label="Delete idea">
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

// Every idea: send a new one, 👍 others; team management sets status and replies.
export function RequestsDialog(props) {
  const four = useV4();
  return four ? <FeedbackDialog {...props} /> : <IdeasDialog {...props} />;
}

function IdeasDialog({ requests, actor, api, focusId, onMakeTask, onClose }) {
  const focused = requests.find((r) => r.id === focusId);
  const [tab, setTab] = useState(focused ? tabOf(focused) : 'open');
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const shown = requests.filter(TABS.find(([id]) => id === tab)[2]);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog requests" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="requests-title">
          <div className="panel-head">
            <h2 id="requests-title">Feature requests</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            What should the app do next? Ideas go to {firstName(REQUESTS_TO)}, and you’ll get a notification when yours is planned or added.
            Tap 👍 on ideas you want too.
          </p>
          {/* On a phone the keyboard waits for a tap, so the list isn't covered on open. */}
          <RequestBox onSend={api.addRequest} autoFocus={!focused && !isTouch} />
          <div className="segmented request-tabs" role="tablist">
            {TABS.map(([id, label, has]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={`plain-seg${tab === id ? ' on' : ''}`}
                onClick={() => setTab(id)}
              >
                {label} <span className="muted">{requests.filter(has).length}</span>
              </button>
            ))}
          </div>
          <ul className="request-list">
            {shown.map((r) => (
              <RequestItem key={r.id} r={r} actor={actor} api={api} focused={r.id === focusId} onMakeTask={onMakeTask} />
            ))}
            {!shown.length && (
              <li className="request-empty muted"><WhenSure of="?Requests">{tab === 'open' ? 'No open ideas yet. Be the first!' : 'Nothing here yet.'}</WhenSure></li>
            )}
          </ul>
        </div>
      </div>
    </Overlay>
  );
}

// ---------- 4.0: Feedback ----------
// The list first (Open / Added / Not now, type chips and area filters), and
// a compact "New feedback" button that opens a short sheet: the text, a type
// (Bug, Idea, Change something), up to 3 area tags, and a screenshot for a
// Bug. Old requests read as an Idea with no tags (shared/feedback.js).

function FeedbackChips({ r }) {
  const type = typeOf(r);
  return (
    <span className="fb-chips">
      <span className={`fb-type t-${type}`}>{typeLabel(type)}</span>
      {tagsOf(r).map((t) => (
        <span key={t} className={`fb-tag g-${tagGroup(t)}`}>
          {t}
        </span>
      ))}
    </span>
  );
}

// Area tags in their groups; at most MAX_TAGS on (pick) or any number (filter).
function TagGroups({ tags, onToggle, max = MAX_TAGS }) {
  const full = tags.length >= max;
  return (
    <div className="fb-groups">
      {TAG_GROUPS.map((g) => (
        <div key={g.id} className="fb-group">
          <h3>{g.label}</h3>
          <div className="fb-group-tags">
            {g.tags.map((t) => {
              const on = tags.includes(t);
              return (
                <button key={t} type="button" className={`chip fb-pick g-${g.id}${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && full} onClick={() => onToggle(t)}>
                  {t}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function TypePicker({ value, onChange }) {
  return (
    <div className="segmented fb-types" role="radiogroup" aria-label="Type">
      {FEEDBACK_TYPES.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={value === t.id} className={`plain-seg${value === t.id ? ' on' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

// The owner's retag while triaging (type and tags), right on the card.
function TagPicker({ type: type0, tags: tags0, onSave, onCancel }) {
  const [type, setType] = useState(type0);
  const [tags, setTags] = useState(tags0);
  return (
    <div className="fb-retag">
      <TypePicker value={type} onChange={setType} />
      <TagGroups tags={tags} onToggle={(t) => setTags(toggleTag(tags, t))} />
      <div className="row gap">
        <span className="muted small">
          {tags.length} of {MAX_TAGS}
        </span>
        <span className="spacer" />
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" onClick={() => onSave({ type, tags })}>
          Save tags
        </button>
      </div>
    </div>
  );
}

// The short sheet. The keyboard opens here (a typing sheet the person asked for).
function NewFeedback({ api, view, onClose, onSent }) {
  const [text, setText] = useState('');
  const [type, setType] = useState('idea');
  // The area is guessed from the page behind this; all of them show on request.
  const [tags, setTags] = useState(() => guessArea(view));
  const [pickArea, setPickArea] = useState(false);
  const [shot, setShot] = useState(null);
  const [busy, setBusy] = useState('');
  const box = useRef(null);
  const file = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && (e.stopPropagation(), onClose());
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const send = async () => {
    const t = text.trim();
    if (!t) return box.current?.focus();
    if (busy) return;
    setBusy('send');
    const ok = await api.addFeedback({ text: t, type, tags, shot: type === 'bug' ? shot : null });
    setBusy('');
    if (ok !== false) onSent();
  };
  const pick = async (f) => {
    if (!f) return;
    setBusy('photo');
    const p = await api.uploadFeedbackPhoto(f);
    setBusy('');
    if (p) setShot(p);
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog fb-new" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="fb-new-title">
          <div className="panel-head">
            <h2 id="fb-new-title">New feedback</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <textarea
            ref={box}
            className="input fb-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && send()}
            rows={3}
            maxLength={2000}
            placeholder={type === 'bug' ? 'What happened? What did you expect?' : type === 'change' ? 'What would you change, and how?' : 'I wish the app could…'}
            aria-label="Your feedback"
            autoFocus={!isTouch}
          />
          <TypePicker value={type} onChange={setType} />
          {type === 'bug' && (
            <div className="fb-shot-row">
              {shot ? (
                <>
                  <img className="fb-shot-thumb" src={shot.thumbUrl} alt="Your screenshot" />
                  <button className="link-btn small danger" onClick={() => setShot(null)}>
                    Remove
                  </button>
                </>
              ) : (
                <button className="btn" disabled={!!busy} onClick={() => file.current?.click()}>
                  <Icon name="camera" size={16} /> {busy === 'photo' ? 'Adding…' : 'Add a screenshot'}
                </button>
              )}
              <span className="muted small">Optional</span>
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))} />
            </div>
          )}
          <div className="fb-areas-head">
            <b>Area</b>
            {pickArea ? (
              <span className="muted small">
                Pick up to {MAX_TAGS}
                {tags.length ? ` · ${tags.length} picked` : ''}
              </span>
            ) : (
              <>
                {tags.map((t) => (
                  <span key={t} className={`fb-tag g-${tagGroup(t)}`}>
                    {t}
                  </span>
                ))}
                {!tags.length && <span className="muted small">Optional</span>}
                <button type="button" className="link-btn" aria-expanded={false} onClick={() => setPickArea(true)}>
                  {tags.length ? 'Change' : 'Pick one'}
                </button>
              </>
            )}
          </div>
          {pickArea && <TagGroups tags={tags} onToggle={(t) => setTags(toggleTag(tags, t))} />}
          <div className="fb-new-foot">
            <span className="muted tiny">Goes straight to {firstName(REQUESTS_TO)}.</span>
            {/* Nothing typed yet: nothing to send. */}
            <button className="btn primary" disabled={!text.trim() || busy === 'send' || busy === 'photo'} onClick={send}>
              {busy === 'send' ? 'Sending…' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}


// The area filter: the same groups, any number on.
function AreaSheet({ tags, onChange, onClose }) {
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog fb-area-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Filter by area">
          <div className="panel-head">
            <h2>Areas</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <TagGroups tags={tags} max={Infinity} onToggle={(t) => onChange(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])} />
          <div className="row gap">
            {tags.length > 0 && (
              <button className="link-btn" onClick={() => onChange([])}>
                Clear
              </button>
            )}
            <span className="spacer" />
            <button className="btn primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

function FeedbackDialog({ requests, actor, api, view, focusId, onMakeTask, onClose }) {
  const focused = requests.find((r) => r.id === focusId);
  const [tab, setTab] = useState(focused ? tabOf(focused) : 'open');
  const [type, setType] = useState('');
  const [areas, setAreas] = useState([]);
  const [sheet, setSheet] = useState(''); // '' | 'new' | 'areas'
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !sheet && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, sheet]);
  const match = feedbackFilter({ type, tags: areas });
  const inTab = TABS.find(([id]) => id === tab)[2];
  const shown = requests.filter((r) => inTab(r) && match(r));
  const filtered = !!type || areas.length > 0;
  // Nothing at all: only the card with its button. Nothing on this tab: no filters over it.
  const none = !requests.length;
  const tabEmpty = !requests.some(inTab);
  const newBtn = (big) => (
    <button className={`btn primary${big ? ' big-btn fb-new-big' : ' fb-new-btn'}`} onClick={() => setSheet('new')}>
      <Icon name="plus" size={16} /> New feedback
    </button>
  );
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog requests fb" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="requests-title">
          <div className="panel-head">
            <h2 id="requests-title">Feedback</h2>
            <span className="spacer" />
            {!none && newBtn(false)}
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {sent && (
            <p className="request-sent" role="status">
              ✓ Sent to {firstName(REQUESTS_TO)}. Thanks!
            </p>
          )}
          {!none && <div className="segmented request-tabs" role="tablist">
            {TABS.map(([id, label, has]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={`plain-seg${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>
                {label} <span className="muted">{requests.filter(has).length}</span>
              </button>
            ))}
          </div>}
          {!tabEmpty && <div className="fb-filters" role="group" aria-label="Filter">
            <button className={`chip pill-nowrap${!type ? ' on' : ''}`} aria-pressed={!type} onClick={() => setType('')}>
              All
            </button>
            {FEEDBACK_TYPES.map((t) => (
              <button key={t.id} className={`chip pill-nowrap${type === t.id ? ' on' : ''}`} aria-pressed={type === t.id} onClick={() => setType(type === t.id ? '' : t.id)}>
                {t.id === 'change' ? 'Change' : t.label}
              </button>
            ))}
            <button className={`chip pill-nowrap${areas.length ? ' on' : ''}`} onClick={() => setSheet('areas')} aria-haspopup="dialog">
              {areas.length ? `Areas · ${areas.length}` : 'Areas'}
            </button>
          </div>}
          {!tabEmpty && areas.length > 0 && (
            <div className="fb-chips fb-on">
              {areas.map((t) => (
                <button key={t} className={`fb-tag g-${tagGroup(t)}`} onClick={() => setAreas(areas.filter((x) => x !== t))} aria-label={`Stop filtering by ${t}`}>
                  {t} ✕
                </button>
              ))}
            </div>
          )}
          {none && (
            <WhenSure of="?Requests">
              <div className="empty-card">
                <h2>No feedback yet</h2>
                <p className="muted">Found a bug or have an idea? It goes straight to {firstName(REQUESTS_TO)}.</p>
                {newBtn(true)}
              </div>
            </WhenSure>
          )}
          {!none && <ul className="request-list">
            {shown.map((r) => (
              <RequestItem key={r.id} r={r} actor={actor} api={api} focused={r.id === focusId} onMakeTask={onMakeTask} four />
            ))}
            {!shown.length && (
              <li className="request-empty fb-empty">
                <p className="muted"><WhenSure of="?Requests">{!tabEmpty ? 'Nothing matches these filters.' : tab === 'open' ? 'Nothing open. Found a bug or have an idea?' : 'Nothing here yet.'}</WhenSure></p>
                {!tabEmpty && filtered ? (
                  <button
                    className="btn"
                    onClick={() => {
                      setType('');
                      setAreas([]);
                    }}
                  >
                    Clear filters
                  </button>
                ) : null}
              </li>
            )}
          </ul>}
          {sheet === 'new' && (
            <NewFeedback
              api={api}
              view={view}
              onClose={() => setSheet('')}
              onSent={() => {
                setSheet('');
                setTab('open');
                setSent(true);
              }}
            />
          )}
          {sheet === 'areas' && <AreaSheet tags={areas} onChange={setAreas} onClose={() => setSheet('')} />}
        </div>
      </div>
    </Overlay>
  );
}

