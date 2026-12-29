// Kudos (4.0, functions/shared/kudos.js): the Kudos dialog (one line about
// what a teammate did) and the Kudos section on a profile (how many, the
// newest first, Show all). The server writes them (functions/kudos.js);
// these only show them and ask. No coins anywhere.
import { useEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { isTouch, useEscape } from '../util.js';
import { AutoTextarea, Avatar, Overlay, nameLabel, usePeople } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { KUDOS_MAX, KUDOS_PLACEHOLDER, canRemove, kudosCount, kudosFor, kudosId, kudosLine } from '../../functions/shared/kudos.js';
import { teamDay } from '../../functions/shared/coins.js';
import { sameName } from '../../functions/shared/team.js';
import { serverNow } from '../serverTime.js';
import './kudos.css';

const firstOf = (people, name) => String(nameLabel(people, name) || name || '').split(' ')[0];
const shortDate = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
};

// to: the teammate; onSend(text) → { ok } or { note: { title, body } }.
export function KudosDialog({ to, onSend, onClose }) {
  const people = usePeople();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const input = useRef(null);
  useEscape(onClose);
  // The keyboard comes up on a computer; on a phone only when the box is tapped
  // (it would cover the dialog before it's even seen).
  useEffect(() => {
    if (!isTouch) input.current?.focus();
  }, []);
  const count = kudosCount(text);
  const line = kudosLine(text);
  const name = firstOf(people, to);
  const send = async () => {
    if (busy || !line || count.over) return;
    setBusy(true);
    setProblem(null);
    const r = await onSend(line);
    setBusy(false);
    if (r?.note) setProblem(r.note);
  };
  return (
    <Overlay>
      <div className="panel-backdrop center kudos-backdrop" onClick={onClose}>
        <div className="dialog kudos-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="kudos-title">
          <div className="kudos-dialog-head">
            <Avatar name={to} size={40} />
            <div className="kudos-dialog-who">
              <h2 id="kudos-title">Kudos for {name}</h2>
              <p className="muted small">One line about what they did. The team sees it on their profile.</p>
            </div>
          </div>
          <form
            className="kudos-form"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            {/* One line that wraps, so all of it shows: Enter sends, and a
                pasted newline becomes a space (the server does the same). */}
            <AutoTextarea
              ref={input}
              className="input kudos-input"
              value={text}
              maxLength={KUDOS_MAX}
              maxHeight={140}
              placeholder={KUDOS_PLACEHOLDER}
              enterKeyHint="send"
              autoComplete="off"
              onKeyDown={(e) => {
                // Enter alone sends; Shift+Enter does nothing (it's one line).
                if (e.key === 'Enter' && !e.isComposing) {
                  e.preventDefault();
                  if (!e.shiftKey) send();
                }
              }}
              onChange={(e) => {
                setText(e.target.value.replace(/[\r\n]+/g, ' '));
                if (problem) setProblem(null);
              }}
              aria-label={`What did ${name} do?`}
              aria-describedby="kudos-count"
            />
            <div className="kudos-form-foot">
              <span id="kudos-count" className={`kudos-count${count.show ? ' near' : ''}${count.left <= 10 ? ' low' : ''}`} aria-live="polite">
                {count.show ? `${count.left} left` : ''}
              </span>
              {problem && (
                <p className="kudos-problem" role="alert">
                  <b>{problem.title}</b>
                  {problem.body ? ` ${problem.body}` : ''}
                </p>
              )}
            </div>
            <div className="kudos-actions">
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn primary" disabled={!line || count.over || busy}>
                {busy ? 'Sending…' : 'Send'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Overlay>
  );
}

// One kudos: who gave it, the line, when, and the remove control for the
// person who gave it and team management.
function KudosRow({ k, actor, onRemove }) {
  const people = usePeople();
  const from = people?.rename ? people.rename(k.from || '') : k.from;
  const mayRemove = onRemove && canRemove(k, actor, people?.rename);
  return (
    <li className="kudos-row">
      <Avatar name={from} size={28} />
      <div className="kudos-row-main">
        <p className="kudos-line">{k.text}</p>
        <p className="kudos-meta muted tiny">
          {firstOf(people, from)} · {shortDate(k.at)}
        </p>
      </div>
      {mayRemove && (
        <button
          type="button"
          className="icon-btn kudos-remove"
          aria-label={`Remove kudos from ${firstOf(people, from)}`}
          title="Remove"
          onClick={async () => {
            const mine = from === actor.name;
            const ok = await confirmDialog({
              title: 'Remove this kudos?',
              body: mine ? 'It comes off their profile.' : 'It comes off their profile for everyone.',
              okLabel: 'Remove',
              danger: true,
            });
            if (ok) onRemove(k);
          }}
        >
          <Icon name="trash" size={16} />
        </button>
      )}
    </li>
  );
}

// The Kudos section of a profile. kudos: { list, give, remove, focus } (only
// with 4.0; Workspace passes null otherwise). compact: the profile card's
// short version (the newest one, and View all for the full profile).
export function KudosSection({ name, actor, kudos, compact = false, onMore }) {
  const people = usePeople();
  const mine = useMemo(() => kudosFor(kudos?.list, name, people?.rename), [kudos?.list, name, people?.rename]);
  const [all, setAll] = useState(false);
  const box = useRef(null);
  const focus = kudos?.focus;
  useEffect(() => {
    if (!focus || compact || focus.name !== name) return;
    setAll(true);
    const t = setTimeout(() => box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250);
    return () => clearTimeout(t);
  }, [focus, compact, name]);
  if (!kudos) return null;
  const me = name === actor.name;
  const first = firstOf(people, name);
  if (compact) {
    if (!mine.length) return null;
    const k = mine[0];
    return (
      <button type="button" className="kudos-peek" onClick={onMore} aria-label={`${mine.length} kudos. Open the full profile`}>
        <span className="kudos-peek-count">
          <span aria-hidden="true">🙌</span> {mine.length} kudos · newest from {firstOf(people, people?.rename ? people.rename(k.from) : k.from)}
        </span>
        <span className="kudos-peek-line">{k.text}</span>
      </button>
    );
  }
  const SHOWN = 3;
  const shown = all ? mine : mine.slice(0, SHOWN);
  return (
    <section className="profile-section kudos-section" ref={box} data-kudos-section="">
      <h3 className="kudos-head">
        <span>Kudos</span>
        {mine.length > 0 && <span className="kudos-total">{mine.length}</span>}
      </h3>
      {mine.length ? (
        <ul className="kudos-list">
          {shown.map((k) => (
            <KudosRow key={k.id} k={k} actor={actor} onRemove={kudos.remove} />
          ))}
        </ul>
      ) : (
        <p className="muted small"><WhenSure of="?Kudos">{me ? 'No kudos yet. When a teammate gives you one, it shows here.' : `No kudos yet. Be the first to tell ${first} what they did well.`}</WhenSure></p>
      )}
      {mine.length > SHOWN && (
        <button type="button" className="link-btn kudos-all" onClick={() => setAll((x) => !x)}>
          {all ? 'Show less' : `Show all ${mine.length}`}
        </button>
      )}
    </section>
  );
}

// Did `me` give `to` kudos this team day? From the kudos the app already
// reads (the same day and id as the server's, shared/kudos.js), so the button
// can say so before anyone types. The server's check is still the real one
// (it also counts kudos that were taken back).
export function kudosGivenToday(list, me, to, now = serverNow()) {
  const day = teamDay(now);
  const id = kudosId(day, me, to);
  return (list || []).some((k) => k && (k.id === id || (sameName(k.from, me) && sameName(k.to, to) && teamDay(k.at || 0) === day)));
}

// The Kudos button next to Message (never on your own profile).
export function KudosButton({ name, actor, kudos, className = '' }) {
  if (!kudos?.give || name === actor.name) return null;
  if (kudosGivenToday(kudos.list, actor.name, name)) {
    return (
      <button type="button" className={`btn kudos-btn kudos-btn-given ${className}`} disabled aria-label="Kudos given today. You can give them more tomorrow." title="Kudos given today. You can give them more tomorrow.">
        <span aria-hidden="true">🙌</span> Given today
      </button>
    );
  }
  return (
    <button type="button" className={`btn kudos-btn ${className}`} onClick={() => kudos.give(name)}>
      <span aria-hidden="true">🙌</span> Kudos
    </button>
  );
}
