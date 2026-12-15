import { useEffect, useRef, useState } from 'react';
import { CloseIcon, Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useEscape } from '../../util.js';
import { SHARE_TEXT_MAX } from '../../../functions/shared/arcadeHome.js';

// Share from the Arcade: to the Lounge (first, and picked), or any channel or
// DM you can post in. The server makes the card (functions/arcadeShare.js),
// once per thing per place, so a second tap or another phone can't post it twice.
//   what: { kind, id?, game?, mode?, title, line } (what's shared, said plainly)
//   places: [{ key, label, icon }] (the Lounge first)
//   onShare({ conv, note }) → { ok, already? } | { note }
export default function ShareSheet({ what, places, onShare, onClose }) {
  const [conv, setConv] = useState(places[0]?.key || 'arcade');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  useEscape(onClose);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const k = q.trim().toLowerCase();
  const shown = places.filter((p, i) => i === 0 || !k || p.label.toLowerCase().includes(k));
  const send = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await onShare({ conv, note: note.trim() });
      if (r?.note) setProblem(r.note);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Overlay>
      <div className="panel-backdrop center arc-backdrop" onClick={onClose}>
        <div ref={ref} tabIndex={-1} className="arc arc-sheet arc-share-sheet" role="dialog" aria-modal="true" aria-labelledby="arc-share-title" onClick={(e) => e.stopPropagation()}>
          <div className="arc-sheet-head">
            <span className="arc-share-ic" aria-hidden="true">
              <Icon name="share" size={22} />
            </span>
            <span className="grow">
              <h2 id="arc-share-title">Share {what.title}</h2>
              <p className="arc-sheet-line">{what.line}</p>
            </span>
            <button type="button" className="icon-btn arc-icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="arc-sheet-body">
            <label className="arc-field">
              <span className="arc-label">Add a note (optional)</span>
              <input className="input arc-input" value={note} maxLength={SHARE_TEXT_MAX} onChange={(e) => setNote(e.target.value)} placeholder="Who’s next?" />
            </label>
            <div className="arc-field">
              <span className="arc-label">Share to</span>
              {places.length > 6 && (
                <input className="input arc-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a channel or person" aria-label="Find a channel or person" />
              )}
              <div className="arc-places" role="radiogroup" aria-label="Share to">
                {shown.map((p) => (
                  <button type="button" key={p.key} role="radio" aria-checked={conv === p.key} className={`arc-place${conv === p.key ? ' on' : ''}`} onClick={() => setConv(p.key)}>
                    <Icon name={p.icon || 'hash'} size={18} />
                    <span className="grow">{p.label}</span>
                    {conv === p.key && <Icon name="check" size={18} />}
                  </button>
                ))}
              </div>
            </div>
            {problem && (
              <div className="arc-problem" role="alert">
                <b>{problem.title}</b>
                {problem.body && <span>{problem.body}</span>}
              </div>
            )}
          </div>
          <div className="arc-sheet-foot">
            <button type="button" className="btn arc-btn-quiet" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn primary arc-btn-go" onClick={send} disabled={busy}>
              {busy ? 'Sharing…' : 'Share'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
