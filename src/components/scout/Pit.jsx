// Pit scouting (4.0). You walk the pits, so it starts from whoever is in front
// of you: type their number or name, or take a picture of their sign
// (SignReader.jsx). Then photos, five questions, a note, and back to the
// search box for the next team. A half done one stays on this device.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { WhenSure } from '../Waiting.jsx';
import { relTime, useMedia } from '../../util.js';
import { AUTO_CAPS, DRIVES, PIT_NOTES_MAX, PIT_PHOTOS_MAX, SCORES_IN, cleanPit, pitAnswered } from '../../../functions/shared/scout2.js';
import { TEAM_NUMBER } from '../../../functions/shared/matches.js';
import { Ask, Flow, Head, YES_NO_ } from './pieces.jsx';
import { TeamRow, TeamSearch } from './TeamSearch.jsx';
import { dropPit, keepPit, loadPits } from './scoutDrafts.js';
import { SignButton } from './SignReader.jsx';

const QUESTIONS = 5;
// Where a team stands: { pit, answered, photo, done }.
export function pitStates(pits, event) {
  const out = new Map();
  for (const p of [...pits].filter((x) => !event || x.event === event).sort((a, b) => (a.at || 0) - (b.at || 0))) {
    const was = out.get(p.team);
    const answered = pitAnswered(p.d || {});
    const photo = !!was?.photo || (p.d?.photos || []).length > 0;
    out.set(p.team, { pit: p, answered: Math.max(was?.answered || 0, answered), photo, done: Math.max(was?.answered || 0, answered) >= QUESTIONS });
  }
  return out;
}
// The line under a team's name while you look for it.
const stateText = (s, started, nameOf) => {
  if (started) return { sub: 'You started this one', tag: 'Started', tone: 'warn' };
  if (!s) return { sub: 'Not visited yet' };
  if (s.done) return { sub: `${nameOf(s.pit.by)} did it${s.photo ? '' : ', no photo yet'}`, tag: 'Done', tone: 'good' };
  return { sub: `${s.answered} of ${QUESTIONS} answered, ${s.photo ? 'has a photo' : 'no photo'}`, tag: '' };
};

export function PitPage({ teams, pits, event, me, nameOf, drafts, saved, onOpen, onBack, api, boxRef }) {
  const [all, setAll] = useState(false);
  const states = useMemo(() => pitStates(pits, event), [pits, event]);
  const more = (t) => stateText(states.get(t.number), drafts.has(t.number), nameOf);
  const others = teams.filter((t) => t.number !== TEAM_NUMBER);
  const left = others.filter((t) => !t.virtual && !states.get(t.number)?.done);
  const done = others.filter((t) => states.get(t.number)?.done);
  // The ones you started first: they're quickest to finish.
  left.sort((a, b) => drafts.has(b.number) - drafts.has(a.number) || a.number - b.number);
  const few = all || left.length < 16 ? left : left.slice(0, 12);
  return (
    <section className="sq-page sq-pit">
      <Head title="Pit scouting" sub={others.length ? (left.length ? `${left.length} ${left.length === 1 ? 'team' : 'teams'} left to visit` : 'Every team is done') : ''} onBack={onBack} back="Back to Scout" />
      {saved && (
        <p className="sq-saved" role="status">
          <Icon name="check" size={18} /> <span>{saved}</span>
        </p>
      )}
      <div className="sq-pit-find">
        <TeamSearch teams={teams} boxRef={boxRef} big label="Find a team by number or name" placeholder="Team number or name" more={more} anyway="Scout {n} anyway" onPick={(n) => onOpen(n)} tour="scout-pit-search" />
        <SignButton teams={others} states={states} drafts={drafts} api={api} onTeam={(n, photo) => onOpen(n, photo)} onType={() => boxRef.current?.focus()} />
      </div>
      <div className="sq-list-h">
        <h3>Still to visit</h3>
        <span>{left.length || ''}</span>
      </div>
      {left.length ? (
        <div className="sq-list">
          {few.map((t) => (
            <TeamRow key={t.number} team={t} more={(x) => (drafts.has(x.number) || states.has(x.number) ? more(x) : {})} onPick={(n) => onOpen(n)} />
          ))}
          {left.length > few.length && (
            <button type="button" className="sq-row sq-showall" onClick={() => setAll(true)}>
              Show all {left.length}
            </button>
          )}
        </div>
      ) : (
        <p className="sq-none">
          <WhenSure of="?ScoutTeams">{others.length ? 'You’ve been to every team. Nice work.' : 'No team list for this event yet. Type a team’s number to start.'}</WhenSure>
        </p>
      )}
      {done.length > 0 && (
        <>
          <div className="sq-list-h">
            <h3>Done</h3>
            <span>{done.length}</span>
          </div>
          <div className="sq-list">
            {done.map((t) => (
              <TeamRow key={t.number} team={t} more={more} onPick={(n) => onOpen(n)} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/* ---------- one team ---------- */
// initial: a pit scout being changed from the team's page. mayEdit(pit): this
// person can change it (otherwise theirs is saved as another look).
export function PitFlow({ team, name = '', known = true, pits, event, me, nameOf, mayEdit = () => true, initial = null, photo = null, api, onClose, onSaved }) {
  const here = useMemo(() => (initial ? [] : pits.filter((p) => p.team === team && (!event || p.event === event)).sort((a, b) => (b.at || 0) - (a.at || 0))), [pits, team, event, initial]);
  const was = initial || here[0] || null;
  const last = pits.filter((p) => p.team === team && p.event !== (initial?.event ?? event) && p.id !== initial?.id).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  const draft = useMemo(() => (initial ? null : loadPits(me, { event }).get(team) || null), [me, event, team, initial]);
  const [d, setD] = useState(() => draft || was?.d || {});
  const [busy, setBusy] = useState(0);
  const touched = useRef(!!draft);
  const camera = useRef(null);
  const file = useRef(null);
  const wide = useMedia('(min-width: 760px)');
  const change = (fn) => {
    touched.current = true;
    setD(fn);
  };
  const set = (k, v) =>
    change((x) => {
      const { [k]: _, ...rest } = x;
      return v === undefined || (Array.isArray(v) && !v.length) ? rest : { ...rest, [k]: v };
    });
  const many = (k, only) => (v) => {
    const cur = d[k] || [];
    set(k, cur.includes(v) ? cur.filter((x) => x !== v) : v === only ? [v] : [...cur.filter((x) => x !== only), v]);
  };
  // Kept as you go. (Only once you've changed something: looking at a done
  // team doesn't leave one behind.)
  useEffect(() => {
    if (!initial && touched.current) keepPit(me, { event, team, d });
  }, [d, me, event, team, initial]);
  const photos = d.photos || [];
  const clean = cleanPit(d);
  const answered = pitAnswered(clean);
  const same = (a, b) => (a.path ? a.path === b.path : a.url === b.url);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const addPhotos = async (files) => {
    const list = [...(files || [])].slice(0, PIT_PHOTOS_MAX - photos.length);
    if (!list.length) return;
    setBusy((n) => n + list.length);
    for (const f of list) {
      const p = await api.uploadScoutPhoto(f);
      if (p && alive.current) change((x) => ({ ...x, photos: [...(x.photos || []), p].slice(0, PIT_PHOTOS_MAX) }));
      // (You left while it was going up: it goes in the kept answers.)
      else if (p && !initial) {
        const kept = loadPits(me, { event }).get(team) || {};
        keepPit(me, { event, team, d: { ...kept, photos: [...(kept.photos || []), p].slice(0, PIT_PHOTOS_MAX) } });
      }
      if (alive.current) setBusy((n) => n - 1);
    }
  };
  // The picture of their sign, kept as their photo.
  const took = useRef(false);
  useEffect(() => {
    if (!photo || took.current) return;
    took.current = true;
    addPhotos([photo]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);
  const removePhoto = (p) => {
    change((x) => ({ ...x, photos: (x.photos || []).filter((q) => !same(q, p)) }));
    // One that's also in another pit scout (last meet's, somebody else's, or
    // the saved one until you save) stays in the storage.
    if (!pits.some((q) => (q.d?.photos || []).some((r) => same(r, p)))) api.deleteScoutPhoto(p);
  };
  const save = () => {
    if (!known) api.saveScoutTeam({ number: team, name: '', event, source: 'typed' });
    // Theirs is changed if it's yours to change; otherwise yours is a look of its own.
    const over = was && mayEdit(was) ? was : null;
    api.saveScoutPit(over?.id || null, { team, event: over?.event ?? event, d: clean, prev: over });
    // Photos taken out of the saved one are gone for good now.
    for (const p of over?.d?.photos || []) {
      if (!photos.some((q) => same(q, p)) && !pits.some((q) => q.id !== over.id && (q.d?.photos || []).some((r) => same(r, p)))) api.deleteScoutPhoto(p);
    }
    if (!initial) dropPit(me, { event, team });
    onSaved(team);
  };
  const startOver = () => {
    dropPit(me, { event, team });
    touched.current = false;
    setD(was?.d || {});
  };
  const empty = !answered && !clean.extraNotes && !photos.length;
  return (
    <Flow
      label={`Pit scouting ${team}`}
      className="sq-pitone"
      head={<Head title={<><b>{team}</b> {name}</>} sub={initial ? 'Changing a saved pit scout' : ''} onBack={onClose} back={initial ? 'Back without saving' : 'Back. Your answers are kept.'} />}
      onClose={onClose}
      foot={
        <>
          <span className="sq-foot-n">
            <b>{answered} of {QUESTIONS}</b> answered. Skip any you don’t know.
          </span>
          <button type="button" className="btn primary sq-save" onClick={save} disabled={empty || busy > 0}>
            {busy ? 'Adding the photo…' : initial ? 'Save changes' : 'Save, next team'}
          </button>
        </>
      }
    >
      <div className={`sq-answers${wide ? ' wide' : ''}`}>
        <div className="sq-col">
          {draft && (
            <p className="sq-note-box">
              <span>Your answers from before are still here.</span>
              <button type="button" className="text-btn" onClick={startOver}>
                Start over
              </button>
            </p>
          )}
          {!initial && was && !draft && (
            <p className="sq-note-box">
              <span>
                {was.byUid && mayEdit(was) && was.by === me ? 'You' : nameOf(was.by)} {pitAnswered(was.d || {}) >= QUESTIONS ? 'already did this team' : 'started this team'}, {relTime(was.at)}. Here’s what {pitAnswered(was.d || {}) >= QUESTIONS ? 'they wrote' : 'is filled in so far'}. Change or add anything.
              </span>
            </p>
          )}
          <div className="sq-ask" role="group" aria-label="Robot photos" data-tour="scout-pit-photos">
            <span className="sq-ask-l">
              Robot photos <small>{photos.length ? `${photos.length} of ${PIT_PHOTOS_MAX}` : 'From a corner. One is enough.'}</small>
            </span>
            <div className="sq-photos">
              {photos.map((p) => (
                <div key={p.path || p.url} className="sq-photo">
                  <img src={p.thumbUrl || p.url} alt={`Team ${team}’s robot`} loading="lazy" />
                  <button type="button" onClick={() => removePhoto(p)} aria-label="Take this photo out">
                    <Icon name="cross" size={16} />
                  </button>
                </div>
              ))}
              {Array.from({ length: busy }, (_, i) => (
                <div key={`busy${i}`} className="sq-photo wait" role="status">
                  Adding…
                </div>
              ))}
              {photos.length + busy < PIT_PHOTOS_MAX && (
                <>
                  <button type="button" className="sq-photo-add" onClick={() => camera.current?.click()}>
                    <Icon name="camera" size={24} /> Take a photo
                  </button>
                  <button type="button" className="sq-photo-add" onClick={() => file.current?.click()}>
                    <Icon name="plus" size={24} /> Upload
                  </button>
                </>
              )}
              <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
              <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
            </div>
          </div>
          {last && !initial && (
            <button type="button" className="btn sq-same" onClick={() => change((x) => ({ ...last.d, ...(photos.length ? { photos } : {}), ...(x.extraNotes ? { extraNotes: x.extraNotes } : {}) }))}>
              <Icon name="copy" size={18} /> Same as last meet
              <small>{relTime(last.at)}</small>
            </button>
          )}
          <Ask label="Drive" options={DRIVES.map((x) => [x, x])} cols={2} value={d.drivetrain} onChange={(v) => set('drivetrain', v)} />
          <Ask label="Scores in" hint="Tap all that fit" many options={SCORES_IN.map((x) => [x, x])} value={d.scoresIn} onChange={many('scoresIn')} />
        </div>
        <div className="sq-col">
          <Ask label="What its auto does" hint="Tap all that fit" many cols={2} options={AUTO_CAPS.map((x) => [x, x === 'Leave / Park' ? 'Leave or park' : x === 'Tips Hive' ? 'Tips the Hive' : x])} value={d.autoCapabilities} onChange={many('autoCapabilities', 'None')} />
          <Ask label="Parks at the end" options={YES_NO_} value={d.parksAtEnd} onChange={(v) => set('parksAtEnd', v)} />
          <Ask label="Endgame Flowers" options={YES_NO_} value={d.endgameFlowers} onChange={(v) => set('endgameFlowers', v)} />
          <label className="sq-ask">
            <span className="sq-ask-l">Note</span>
            <textarea className="input sq-note" rows={3} value={d.extraNotes || ''} maxLength={PIT_NOTES_MAX} placeholder="Strengths, problems, what they said" onChange={(e) => set('extraNotes', e.target.value.slice(0, PIT_NOTES_MAX) || undefined)} />
          </label>
        </div>
      </div>
    </Flow>
  );
}

