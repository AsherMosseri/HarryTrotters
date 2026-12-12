import { useEffect, useState } from 'react';
import { CloseIcon, Overlay } from '../common.jsx';
import { confirmDialog } from '../Dialogs.jsx';
import { CARD_MAX, GROUPS, GROUP_KEYS, ICON_OF, NAME_MAX, SPACES, cleanBoard } from '../../../functions/shared/empire.js';
import { GROUP_COLOR } from './Empire.jsx';

// The "Parts Empire board" page (3.15): team management renames any space or
// group and rewrites the Mentor Tip and Field Fault cards. Saved by the
// server (empireBoard), which checks it the same way (empire.js cleanBoard).
// Games already going keep the names they started with.
export function EmpireBoardEditor({ api, onClose }) {
  const [board, setBoard] = useState(null);
  const [base, setBase] = useState(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let on = true;
    const said = (e) => e?.message || e?.title || '';
    Promise.resolve()
      .then(() => api.empireBoard({ action: 'get' }))
      .then((r) => {
        if (!on) return;
        if (r?.board) {
          setBoard(r.board);
          setBase(r.base || null);
        } else setNote(r?.note?.title || 'The board didn’t load. Try again.');
      })
      .catch((e) => on && setNote(said(e) || 'The board didn’t load. Try again.'));
    return () => {
      on = false;
    };
  }, [api]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('.ask-backdrop') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const edit = (fn) => {
    setSaved(false);
    setBoard((b) => fn(JSON.parse(JSON.stringify(b))));
  };
  const save = async () => {
    const c = cleanBoard(board);
    if (c.error) return setNote(c.error);
    setBusy('save');
    setNote('');
    const r = await Promise.resolve()
      .then(() => api.empireBoard({ action: 'save', board: c.board }))
      .catch((e) => ({ note: { title: e?.message || 'That didn’t save.' } }));
    setBusy('');
    if (r?.board) {
      setBoard(r.board);
      setSaved(true);
    } else setNote(r?.note?.title || 'That didn’t save.');
  };
  const reset = async () => {
    const ok = await confirmDialog({ title: 'Reset the board?', body: 'Every space, group and card goes back to the original words. Games already going keep theirs.', okLabel: 'Reset', danger: true });
    if (!ok) return;
    setBusy('reset');
    const r = await Promise.resolve()
      .then(() => api.empireBoard({ action: 'reset' }))
      .catch((e) => ({ note: { title: e?.message || 'That didn’t go through.' } }));
    setBusy('');
    if (r?.board) {
      setBoard(r.board);
      setSaved(true);
    } else setNote(r?.note?.title || 'That didn’t go through.');
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog em-edit" role="dialog" aria-label="Parts Empire board" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>🏭 Parts Empire board</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            Rename spaces and groups, and reword the cards (emoji welcome). Names are up to {NAME_MAX} characters, cards up to {CARD_MAX}. What a card does stays the
            same, so keep the amounts in the words. New games use these; games already going keep the names they started with.
          </p>
          {!board ? (
            <p className="muted">{note || 'Loading…'}</p>
          ) : (
            <>
              <h3 className="fun-cap">Groups</h3>
              <div className="em-edit-list">
                {GROUP_KEYS.map((g) => (
                  <label key={g} className="em-edit-row" style={{ borderLeft: `5px solid ${GROUP_COLOR[g]}`, paddingLeft: 6 }}>
                    <span aria-hidden="true">{GROUPS[g].icon}</span>
                    <input className="input" value={board.groups[g]} maxLength={NAME_MAX + 5} placeholder={base?.groups?.[g]} onChange={(e) => edit((b) => ((b.groups[g] = e.target.value), b))} aria-label={`Group: ${base?.groups?.[g] || g}`} />
                  </label>
                ))}
              </div>
              <h3 className="fun-cap">Spaces, from Kickoff around the loop</h3>
              <div className="em-edit-list">
                {SPACES.map((s, i) => (
                  <label key={i} className="em-edit-row" style={{ borderLeft: `5px solid ${GROUP_COLOR[s.g] || 'transparent'}`, paddingLeft: 6 }}>
                    <span className="muted tiny" style={{ width: 18, textAlign: 'right' }}>
                      {i + 1}
                    </span>
                    <span aria-hidden="true">{ICON_OF(s)}</span>
                    <input className="input" value={board.spaces[i]} maxLength={NAME_MAX + 5} placeholder={base?.spaces?.[i]} onChange={(e) => edit((b) => ((b.spaces[i] = e.target.value), b))} aria-label={`Space ${i + 1}`} />
                  </label>
                ))}
              </div>
              {[
                ['tip', '💡 Mentor Tip cards (mostly good)'],
                ['fault', '🤖 Field Fault cards (mostly bad)'],
              ].map(([deck, label]) => (
                <div key={deck}>
                  <h3 className="fun-cap">{label}</h3>
                  <div className="em-edit-list">
                    {board[deck].map((text, i) => (
                      <label key={i} className="em-edit-row">
                        <span className="muted tiny" style={{ width: 18, textAlign: 'right' }}>
                          {i + 1}
                        </span>
                        <textarea className="input" value={text} maxLength={CARD_MAX + 10} onChange={(e) => edit((b) => ((b[deck][i] = e.target.value), b))} aria-label={`${label} ${i + 1}`} />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
          {note && board && <div className="casino-error small">{note}</div>}
          {saved && <div className="small" role="status">✓ Saved. New games use it.</div>}
          <div className="tn-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn small" disabled={!board || !!busy} onClick={reset}>
              {busy === 'reset' ? 'Resetting…' : 'Reset to default'}
            </button>
            <span className="spacer" />
            <button type="button" className="btn small primary" disabled={!board || !!busy} onClick={save}>
              {busy === 'save' ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
