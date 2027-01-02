// Pit scouting (4.0). You walk the pits, so it starts from whoever is in front
// of you: type their number or name, or take a picture of their sign
// (SignReader.jsx). Then photos, five questions, a note, and back to the
// search box for the next team. A half done one stays on this device.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { WhenSure } from '../Waiting.jsx';
import { useSure } from '../../data/heard.js';
import { relTime, useMedia } from '../../util.js';
import { undoable } from '../../undo.js';
import { useNeedsConnection } from '../../connection.js';
import { AUTO_CAPS, DRIVES, PIT_NOTES_MAX, PIT_PHOTOS_MAX, SCORES_IN, cleanPit, pitAnswered } from '../../../functions/shared/scout2.js';
import { TEAM_NUMBER } from '../../../functions/shared/matches.js';
import { Ask, Flow, Head, YES_NO_ } from './pieces.jsx';
import { settle } from './secondTap.js';
import { TeamRow, TeamSearch } from './TeamSearch.jsx';
import { dropPit, keepPit, loadPit } from './scoutDrafts.js';
import { baseOf, clashText, goneOf, loosePhotos, pitPatch, pitSave, samePhoto } from './pitSave.js';
import { draftsChanged, dropPhotos, keepPhoto, photosBack, photosOff, photosSaved, pitForm, takePhotos, useWaitingPhotos } from './photoQueue.js';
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
// The line under a team's name while you look for it. up: their photo is
// still on this device.
const stateText = (s, started, nameOf, up) => {
  if (started) return { sub: 'You started this one', tag: 'Started', tone: 'warn' };
  if (!s) return { sub: 'Not visited yet' };
  if (s.done) return { sub: `${nameOf(s.pit.by)} did it${s.photo ? '' : up ? ', photo on its way' : ', no photo yet'}`, tag: 'Done', tone: 'good' };
  return { sub: `${s.answered} of ${QUESTIONS} answered, ${s.photo ? 'has a photo' : up ? 'photo on its way' : 'no photo'}`, tag: '' };
};

export function PitPage({ teams, pits, event, me, nameOf, drafts, saved, onOpen, onBack, api, boxRef }) {
  const [all, setAll] = useState(false);
  const states = useMemo(() => pitStates(pits, event), [pits, event]);
  const waiting = useWaitingPhotos();
  const more = (t) => stateText(states.get(t.number), drafts.has(t.number), nameOf, waiting.some((x) => x.team === t.number));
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
      <PhotosWaiting n={waiting.length} />
      <div className="sq-pit-find">
        <TeamSearch teams={teams} boxRef={boxRef} big label="Find a team by number or name" placeholder="Team number or name" more={more} anyway="Scout {n} anyway" onPick={(n) => onOpen(n)} tour="scout-pit-search" />
        <SignButton teams={others} states={states} drafts={drafts} event={event} api={api} onTeam={(n, photo) => onOpen(n, photo)} onType={() => boxRef.current?.focus()} />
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

// Photos that aren't up yet, in a plain line. (One that's up in a second
// doesn't make the page jump.)
function PhotosWaiting({ n }) {
  const [on, setOn] = useState(false);
  const offline = useNeedsConnection();
  useEffect(() => {
    if (!n) return void setOn(false);
    const t = setTimeout(() => setOn(true), 1500);
    return () => clearTimeout(t);
  }, [n > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on || !n) return null;
  return (
    <p className="sq-upline" role="status">
      <Icon name="camera" size={18} />{' '}
      <span>
        {n === 1 ? '1 photo is' : `${n} photos are`} {offline ? `waiting for Wi-Fi. ${n === 1 ? 'It’s' : 'They’re'} kept on this device and will go up later.` : 'uploading. You can go on.'}
      </span>
    </p>
  );
}

/* ---------- one team ---------- */
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

// initial: a pit scout being changed from the team's page. mayEdit(pit): this
// person can change it (otherwise theirs is saved as another look). What a
// save does to what's already there: pitSave.js. onSaved(team, said): said is
// what to tell them about it, if anything.
export function PitFlow({ team, name = '', known = true, pits, event, me, nameOf, mayEdit = () => true, initial = null, photo = null, api, onClose, onSaved }) {
  const here = useMemo(() => (initial ? [] : pits.filter((p) => p.team === team && (!event || p.event === event)).sort((a, b) => (b.at || 0) - (a.at || 0))), [pits, team, event, initial]);
  const newest = initial || here[0] || null;
  const last = pits.filter((p) => p.team === team && p.event !== (initial?.event ?? event) && p.id !== initial?.id).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  // f: the answers (d), the saved pit scout they started from (base) and the
  // photos taken out of it here (gone). All of it is in the kept draft.
  const [draft, setDraft] = useState(() => (initial ? null : loadPit(me, { event, team })));
  const [f, setF] = useState(() => draft || { d: newest?.d || {}, base: baseOf(newest), gone: [] });
  const { d, base, gone } = f;
  const touched = useRef(!!draft);
  const camera = useRef(null);
  const file = useRef(null);
  const wide = useMedia('(min-width: 760px)');
  const change = (fn) => {
    touched.current = true;
    setF((x) => ({ ...x, d: fn(x.d) }));
  };
  // Nothing changed here yet: it shows what's saved now, also when that only
  // came in (or somebody saved it) after the form opened.
  useEffect(() => {
    if (touched.current || initial) return;
    setF((x) => (JSON.stringify(baseOf(newest)) === JSON.stringify(x.base) ? x : { d: newest?.d || {}, base: baseOf(newest), gone: [] }));
  }, [newest, initial]);
  const set = (k, v) =>
    change((x) => {
      const { [k]: _, ...rest } = x;
      return v === undefined || (Array.isArray(v) && !v.length) ? rest : { ...rest, [k]: v };
    });
  const many = (k, only) => (v) => {
    const cur = d[k] || [];
    set(k, cur.includes(v) ? cur.filter((x) => x !== v) : v === only ? [v] : [...cur.filter((x) => x !== only), v]);
  };
  const photos = d.photos || [];
  const clean = cleanPit(d);
  const answered = pitAnswered(clean);

  /* ---------- the photos ---------- */
  // Each is kept on this device first and goes up by itself (photoQueue.js),
  // so saving never waits for one. making: being made smaller, a moment.
  const form = initial ? `edit|${initial.id}` : pitForm(event, team);
  const waiting = useWaitingPhotos().filter((x) => x.form === form);
  const [making, setMaking] = useState(0);
  const offline = useNeedsConnection();
  const room = PIT_PHOTOS_MAX - photos.length - waiting.length - making;
  const how = useRef({ open: true, pit: '' }); // pit: where it was saved
  // Photos no saved pit scout shows can go (once it's known what's saved).
  const sure = useSure('?ScoutData');
  const toss = (list) => latest.current.sure && loosePhotos(list, latest.current.pits).forEach((p) => api.deleteScoutPhoto(p));
  const latest = useRef(null);
  latest.current = { f, pits, waiting, sure };
  useEffect(() => {
    how.current.open = true;
    const stop = takePhotos(form, (p) => change((x) => ({ ...x, photos: [...(x.photos || []), p] })));
    return () => {
      how.current.open = false;
      stop();
      // A change that isn't saved leaves none of its photos behind.
      if (!initial || how.current.pit) return;
      dropPhotos(latest.current.waiting.map((x) => x.key));
      toss(latest.current.f.d.photos);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);
  // Kept as you go. (Only once you've changed something: looking at a done
  // team doesn't leave one behind.)
  useEffect(() => {
    if (!initial && touched.current) keepPit(me, { event, team, ...f, waiting: waiting.length > 0 });
  }, [f, waiting.length, me, event, team, initial]);
  const addPhotos = async (files) => {
    const some = [...(files || [])].slice(0, room);
    if (!some.length) return;
    touched.current = true;
    setMaking((n) => n + some.length);
    for (const x of some) {
      const small = await api.prepareScoutPhoto(x);
      const { open, pit } = how.current;
      if (small && (open || pit || !initial)) {
        // (You left meanwhile: the answers it goes with stay here with it.)
        if (!open && !pit) keepPit(me, { event, team, ...latest.current.f, waiting: true });
        keepPhoto({ person: me, event, team, form: pit ? '' : form, pit }, small);
      }
      setMaking((n) => n - 1);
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
    touched.current = true;
    setF((x) => ({ ...x, d: { ...x.d, photos: (x.d.photos || []).filter((q) => !samePhoto(q, p)) }, gone: [...x.gone, goneOf(p)] }));
    // One a saved pit scout shows (last meet's, somebody else's, or this one
    // until you save) stays in the storage.
    toss([p]);
  };

  const plan = pitSave({ pits, team, event, d, base, gone, mayEdit, sure });
  const save = () => {
    settle();
    if (!known) api.saveScoutTeam({ number: team, name: '', event, source: 'typed' });
    const id = plan.over?.id || newId();
    const keys = waiting.map((x) => x.key);
    how.current.pit = id;
    photosSaved(keys, id);
    const sent = plan.over ? api.updateScoutPit(id, pitPatch(plan.over.d, plan.d)) : api.createScoutPit(id, { team, event: initial?.event ?? event, d: plan.d });
    sent.then((ok) => {
      if (ok !== false) return plan.loose.forEach((p) => api.deleteScoutPhoto(p));
      // Turned down: everything is kept as a started one.
      photosBack(keys, pitForm(event, team));
      keepPit(me, { event, team, ...f, waiting: keys.length > 0 });
    });
    if (!initial) dropPit(me, { event, team });
    onSaved(team, clashText(plan, me, nameOf));
  };
  // The same Undo as a match that's thrown away. Its photos go once that's over.
  const startOver = () => {
    const keys = waiting.map((x) => x.key);
    const was = f;
    photosOff(keys, true);
    dropPit(me, { event, team });
    touched.current = false;
    setDraft(null);
    setF({ d: newest?.d || {}, base: baseOf(newest), gone: [] });
    undoable({
      text: `Threw away your answers for ${team}.`,
      undo: () => {
        keepPit(me, { event, team, ...was, waiting: keys.length > 0 });
        photosOff(keys, false);
        draftsChanged();
        if (!how.current.open) return;
        touched.current = true;
        setDraft(was);
        setF(was);
      },
      gone: () => {
        dropPhotos(keys);
        toss(was.d.photos);
      },
    });
  };
  const empty = !answered && !clean.extraNotes && !photos.length && !waiting.length;
  const up = waiting.length + making;
  const from = base ? pits.find((p) => p.id === base.id) || initial : null;
  const startOverButton = (
    <button type="button" className="text-btn" onClick={startOver}>
      Start over
    </button>
  );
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
          <button type="button" className="btn primary sq-save" onClick={save} disabled={empty}>
            {initial ? 'Save changes' : 'Save, next team'}
          </button>
        </>
      }
    >
      <div className={`sq-answers${wide ? ' wide' : ''}`}>
        <div className="sq-col">
          {plan.clash && touched.current ? (
            <p className="sq-note-box" role="status">
              <span>{clashText(plan, me, nameOf)} Nothing is written over.</span>
              {draft && startOverButton}
            </p>
          ) : draft ? (
            <p className="sq-note-box">
              <span>Your answers from before are still here.</span>
              {startOverButton}
            </p>
          ) : !initial && from ? (
            <p className="sq-note-box">
              <span>
                {from.byUid && mayEdit(from) && from.by === me ? 'You' : nameOf(from.by)} {pitAnswered(from.d || {}) >= QUESTIONS ? 'already did this team' : 'started this team'}, {relTime(from.at)}. Here’s what {pitAnswered(from.d || {}) >= QUESTIONS ? 'they wrote' : 'is filled in so far'}. Change or add anything.
              </span>
            </p>
          ) : null}
          <div className="sq-ask" role="group" aria-label="Robot photos" data-tour="scout-pit-photos">
            <span className="sq-ask-l">
              Robot photos <small>{up ? (offline ? 'Waiting for Wi-Fi. Kept on this device.' : 'Uploading. You can save now.') : photos.length ? `${photos.length} of ${PIT_PHOTOS_MAX}` : 'From a corner. One is enough.'}</small>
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
              {waiting.map((x) => (
                <div key={x.key} className="sq-photo up">
                  <img src={x.url} alt={`Team ${team}’s robot, not uploaded yet`} />
                  <span>{offline ? 'Waiting' : 'Uploading'}</span>
                  <button type="button" onClick={() => dropPhotos([x.key])} aria-label="Take this photo out">
                    <Icon name="cross" size={16} />
                  </button>
                </div>
              ))}
              {Array.from({ length: making }, (_, i) => (
                <div key={`making${i}`} className="sq-photo wait" role="status">
                  Adding…
                </div>
              ))}
              {room > 0 && (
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
            <button type="button" className="btn sq-same" onClick={() => change((x) => ({ ...last.d, ...(photos.length || up ? { photos } : {}), ...(x.extraNotes ? { extraNotes: x.extraNotes } : {}) }))}>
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

