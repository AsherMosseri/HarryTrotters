// Scout 2.0 (4.0): pit scouting. Five questions with one-tap answers (Scores
// in and Auto take several), notes, robot photos, and "Same as last meet",
// which copies the team's last pit scout from another event.
import { useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { relTime } from '../../util.js';
import { DisplayName } from '../common.jsx';
import { teamNumberOf } from '../../../functions/shared/scout.js';
import { AUTO_CAPS, DRIVES, PIT_NOTES_MAX, PIT_PHOTOS_MAX, SCORES_IN, cleanPit, pitAnswered } from '../../../functions/shared/scout2.js';
import { Choice, Multi, YesNo } from './controls2.jsx';

// pits: every pit scout (ours, all events) as { id, team, event, d, by, at }.
// needed: this event's teams still without a pit scout or photo.
export function PitScout({ teams, pits, event, needed = [], initial = null, prefillTeam = 0, api, onSaved, onCancel }) {
  const editing = !!initial;
  const [team, setTeam] = useState(String(initial?.team || prefillTeam || ''));
  const [d, setD] = useState(initial?.d || {});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  const file = useRef(null);
  const camera = useRef(null);
  const n = teamNumberOf(team);
  const known = teams.find((t) => t.number === n);
  const set = (k, v) => setD((x) => {
    const next = { ...x };
    if (v === undefined || (Array.isArray(v) && !v.length)) delete next[k];
    else next[k] = v;
    return next;
  });
  const mineHere = pits.filter((p) => p.team === n && (!event || p.event === event) && p.id !== initial?.id);
  const last = pits.filter((p) => p.team === n && p.event !== event && p.id !== initial?.id).sort((a, b) => b.at - a.at)[0];
  const photos = d.photos || [];
  const clean = cleanPit(d);
  const answered = pitAnswered(clean);

  const addPhotos = async (files) => {
    const list = [...(files || [])].slice(0, PIT_PHOTOS_MAX - photos.length);
    if (!list.length) return;
    setBusy(true);
    const got = [];
    for (const f of list) {
      const p = await api.uploadScoutPhoto(f);
      if (p) got.push(p);
    }
    setBusy(false);
    if (got.length) setD((x) => ({ ...x, photos: [...(x.photos || []), ...got].slice(0, PIT_PHOTOS_MAX) }));
  };
  const removePhoto = (p) => {
    setD((x) => ({ ...x, photos: (x.photos || []).filter((q) => q !== p) }));
    // A photo copied from last meet stays (that pit scout still has it).
    if (!(last?.d?.photos || []).some((q) => q.path === p.path)) api.deleteScoutPhoto(p);
  };
  const save = () => {
    if (!n) return;
    if (!known) api.saveScoutTeam({ number: n, name: '', event, source: 'typed' });
    api.saveScoutPit(initial?.id || null, { team: n, event: initial?.event ?? event, d: clean, prev: initial });
    if (editing) return onSaved?.();
    setSaved(n);
    setTeam('');
    setD({});
    window.scrollTo?.({ top: 0 });
  };

  return (
    <div className="s2-pit" data-tour="scout-pit-form">
      {!editing && (
        <>
          <label className="mf-field s2-team-in">
            <span>Team number</span>
            <input className="input mono" value={team} onChange={(e) => (setTeam(e.target.value.replace(/[^0-9]/g, '').slice(0, 5)), setSaved(null))} placeholder="12345" inputMode="numeric" aria-label="Team number" />
          </label>
          {!n && needed.length > 0 && (
            <div className="sc-chips" role="group" aria-label="Still need a pit scout">
              <span className="sc-chips-l">Still need</span>
              {needed.slice(0, 12).map((t) => (
                <button key={t.number} type="button" className="sc-chip mono" onClick={() => setTeam(String(t.number))}>
                  {t.number}
                </button>
              ))}
            </div>
          )}
          {saved && (
            <p className="sc-saved" role="status">
              <Icon name="check" size={16} /> <span className="sc-saved-text">Saved the pit scout for <b className="mono">{saved}</b>.</span>
            </p>
          )}
          {n > 0 && (
            <p className="sc-picked">
              <b className="mono">{n}</b> {known?.name || <span className="muted small">not on the list yet (added when you save)</span>}
            </p>
          )}
          {n > 0 && mineHere.length > 0 && (
            <p className="muted small">
              Already pit scouted here by <DisplayName name={mineHere[0].by} /> {relTime(mineHere[0].at)}. Another look is fine too.
            </p>
          )}
          {n > 0 && last && (
            <button type="button" className="btn s2-same" onClick={() => setD({ ...last.d })}>
              <Icon name="copy" size={16} /> Same as last meet
              <span className="muted small"> ({relTime(last.at)})</span>
            </button>
          )}
        </>
      )}
      <div className="s2-row" data-tour="scout-pit-photos">
        <span className="s2-row-l">
          Robot photos <span className="s2-pts">from a corner, one is enough</span>
        </span>
        <div className="s2-photos">
          {photos.map((p) => (
            <div key={p.id || p.url} className="s2-photo">
              <img src={p.thumbUrl || p.url} alt="Robot" loading="lazy" />
              <button type="button" className="icon-btn s2-photo-x" onClick={() => removePhoto(p)} aria-label="Remove this photo">
                <Icon name="cross" size={14} />
              </button>
            </div>
          ))}
          {photos.length < PIT_PHOTOS_MAX && (
            <>
              <button type="button" className="s2-photo-add" onClick={() => camera.current?.click()} disabled={busy}>
                <Icon name="camera" size={22} />
                <span>{busy ? 'Adding…' : 'Take photo'}</span>
              </button>
              <button type="button" className="s2-photo-add" onClick={() => file.current?.click()} disabled={busy}>
                <Icon name="plus" size={22} />
                <span>Upload</span>
              </button>
            </>
          )}
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
          <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
        </div>
      </div>
      <Choice label="Drive" options={DRIVES} value={d.drivetrain} onChange={(v) => set('drivetrain', v)} />
      <Multi label="Scores in" options={SCORES_IN} value={d.scoresIn || []} onChange={(v) => set('scoresIn', v)} />
      <Multi label="What its auto does" options={AUTO_CAPS} only="None" value={d.autoCapabilities || []} onChange={(v) => set('autoCapabilities', v)} />
      <YesNo label="Parks at end" value={d.parksAtEnd} onChange={(v) => set('parksAtEnd', v)} />
      <YesNo label="Endgame Flowers" value={d.endgameFlowers} onChange={(v) => set('endgameFlowers', v)} />
      <label className="mf-field">
        <span>Notes</span>
        <textarea className="input s2-notes" rows={3} value={d.extraNotes || ''} onChange={(e) => set('extraNotes', e.target.value.slice(0, PIT_NOTES_MAX) || undefined)} placeholder="Strengths, problems, what they said" maxLength={PIT_NOTES_MAX} />
      </label>
      <div className="s2-foot">
        {editing && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <span className="s2-foot-est">
          <b className="mono">{answered}/5</b> <span className="muted small">answered</span>
        </span>
        <button type="button" className="btn primary s2-save" onClick={save} disabled={!n || busy || (!answered && !clean.extraNotes && !photos.length)}>
          {editing ? 'Save changes' : 'Save pit scout'}
        </button>
      </div>
    </div>
  );
}
