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
import { dropPit, draftsChanged, keepPit, loadPit, pitOpen, returnPit } from './scoutDrafts.js';
import { baseOf, clashText, goneOf, pitPatch, pitSave, putBack, samePhoto, tossPhotos } from './pitSave.js';
import { addPhoto, dropPhotos, editForm, isStuck, onItsWay, photosOff, photosSaved, pitForm, tryAgain, useScoutPhotos } from './photoQueue.js';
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

export function PitPage({ teams, pits, event, me, keeper = me, nameOf, drafts, saved, onOpen, onBack, api, boxRef }) {
  const [all, setAll] = useState(false);
  const states = useMemo(() => pitStates(pits, event), [pits, event]);
  const photos = useScoutPhotos(keeper);
  const more = (t) => stateText(states.get(t.number), drafts.has(t.number), nameOf, photos.some((x) => x.team === t.number));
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
      <PhotosWaiting photos={photos} event={event} />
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
// doesn't make the page jump.) One that can't go up, or that was left over
// from an earlier meet, has a card: it's never taken out without asking.
const LEFT = 4 * 86400000;
const WHY = {
  storage: 'The photo storage said no. Ask team management about it.',
  pit: 'Only whoever saved that pit scout, or team management, can add to it.',
  other: 'It didn’t go through. The app keeps trying.',
};
const UNKEPT = 'This device has no room to keep photos, so leave the app open until they’re up.';
function PhotosWaiting({ photos, event }) {
  const offline = useNeedsConnection();
  const left = photos.filter((x) => !x.pit && (x.event || '') !== (event || '') && Date.now() - x.at > LEFT);
  const stuck = photos.filter((x) => !left.includes(x) && isStuck(x));
  const going = photos.filter((x) => onItsWay(x) && !left.includes(x) && !stuck.includes(x));
  const n = going.length;
  const unkept = going.some((x) => x.unkept);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!n) return void setOn(false);
    const t = setTimeout(() => setOn(true), 1500);
    return () => clearTimeout(t);
  }, [n > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const takeOut = (x) => {
    photosOff([x.key], true);
    undoable({ text: `Took out the photo of ${x.team}.`, undo: () => photosOff([x.key], false), gone: () => dropPhotos([x.key]) });
  };
  return (
    <>
      {on && n > 0 && (
        <p className="sq-upline" role="status">
          <Icon name="camera" size={18} />{' '}
          <span>
            {n === 1 ? '1 photo is' : `${n} photos are`} {offline ? 'waiting for Wi-Fi.' : 'uploading.'} {unkept ? UNKEPT : offline ? `${n === 1 ? 'It’s' : 'They’re'} kept on this device and will go up later.` : 'You can go on.'}
          </span>
        </p>
      )}
      {[...stuck, ...left].map((x) => (
        <div key={x.key} className="sq-stuck" role="group" aria-label={`The photo of ${x.team}`}>
          <img src={x.url} alt={`Team ${x.team}’s robot`} />
          <p>
            <b>{left.includes(x) ? `A photo of ${x.team} was never saved` : `The photo of ${x.team} isn’t up yet`}</b>
            <span>{left.includes(x) ? `You took it ${relTime(x.at)}, at an earlier event. It isn’t in any pit scout.` : `${WHY[x.why] || WHY.other} ${x.unkept ? UNKEPT : 'It’s kept on this device.'}`}</span>
          </p>
          <div>
            {!left.includes(x) && (
              <button type="button" className="btn" onClick={() => tryAgain([x.key])} disabled={offline}>
                Try again
              </button>
            )}
            <button type="button" className="btn" onClick={() => takeOut(x)}>
              Take it out
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

/* ---------- one team ---------- */
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

// initial: a pit scout being changed from the team's page. mayEdit(pit): this
// person can change it (otherwise theirs is saved as another look). What a
// save does to what's already there: pitSave.js. onSaved(team, said): said is
// what to tell them about it, if anything. onRefused(): it wasn't, after all.
// keeper: whose half-done answers and photos these are ('': nobody's, the
// owner looking at the app as somebody else).
export function PitFlow({ team, name = '', known = true, pits, event, me, keeper = me, nameOf, mayEdit = () => true, initial = null, photo = null, api, onClose, onSaved, onRefused = null }) {
  const here = useMemo(() => (initial ? [] : pits.filter((p) => p.team === team && (!event || p.event === event)).sort((a, b) => (b.at || 0) - (a.at || 0))), [pits, team, event, initial]);
  const newest = initial || here[0] || null;
  const last = pits.filter((p) => p.team === team && p.event !== (initial?.event ?? event) && p.id !== initial?.id).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  // The photos taken here stay in the queue (photoQueue.js) until this is
  // saved, and after that until the saved pit scout has them.
  const form = initial ? editForm(initial.id) : pitForm(event, team);
  const mine = useScoutPhotos(keeper).filter((x) => x.form === form);
  // f: the answers (d), the saved pit scout they started from (base) and the
  // photos taken out of it here (gone). All of it is in the kept draft.
  const [start] = useState(() => (initial ? null : loadPit(keeper, { event, team })));
  const [f, setF] = useState(() => start || { d: newest?.d || {}, base: baseOf(newest), gone: [] });
  const [draft, setDraft] = useState(() => !initial && (!!start || mine.length > 0)); // there was something here from before
  const { d, base, gone } = f;
  const touched = useRef(!!start);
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
  const [making, setMaking] = useState(0); // being made smaller, a moment
  const offline = useNeedsConnection();
  const up = mine.filter((x) => !x.photo).length + making;
  const room = PIT_PHOTOS_MAX - photos.length - mine.length - making;
  // Where a photo that's still being made smaller goes: this form, the pit
  // scout it was saved as, or nowhere ("Back without saving", "Start over").
  const how = useRef({ open: true, pit: '', round: 0 });
  // Photos no saved pit scout shows can go (once it's known what's saved).
  const sure = useSure('?ScoutData');
  const latest = useRef(null);
  latest.current = { f, mine };
  useEffect(() => {
    how.current.open = true;
    // Answers that come back while this is open (Undo, a save turned down).
    const stop = initial
      ? () => {}
      : pitOpen(event, team, (old) => {
          const now = touched.current ? latest.current.f : null;
          touched.current = true;
          setF(putBack(now, old));
          setDraft(true);
        });
    return () => {
      how.current.open = false;
      stop();
      // A change that isn't saved leaves none of its photos behind.
      if (initial && !how.current.pit) dropPhotos(latest.current.mine.map((x) => x.key));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);
  // Kept as you go. (Only once you've changed something: looking at a done
  // team doesn't leave one behind.)
  useEffect(() => {
    if (!initial && touched.current) keepPit(keeper, { event, team, ...f });
  }, [f, keeper, event, team, initial]);
  const addPhotos = async (files) => {
    const some = [...(files || [])].slice(0, room);
    if (!some.length || !keeper) return;
    const { round } = how.current;
    setMaking((n) => n + some.length);
    for (const x of some) {
      const small = await api.prepareScoutPhoto(x);
      const { open, pit, round: now } = how.current;
      if (small && now === round && (open || pit || !initial)) addPhoto({ person: keeper, event, team, form: pit ? '' : form, pit }, small);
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
  };

  const plan = pitSave({ pits, team, event, d, base, gone, mayEdit, sure });
  const save = () => {
    settle();
    if (!known) api.saveScoutTeam({ number: team, name: '', event, source: 'typed' });
    const id = plan.over?.id || newId();
    how.current.pit = id;
    const sent = plan.over ? api.updateScoutPit(id, pitPatch(plan.over.d, plan.d)) : api.createScoutPit(id, { team, event: initial?.event ?? event, d: plan.d });
    if (keeper) photosSaved(mine.map((x) => x.key), { pit: id, form: pitForm(event, team), sent });
    sent.then((ok) => {
      if (ok !== false) return tossPhotos(api, team, plan.loose);
      // Turned down: everything is a started one again.
      how.current.pit = '';
      returnPit(keeper, { event, team }, f);
      onRefused?.();
    });
    if (!initial) dropPit(keeper, { event, team });
    onSaved(team, clashText(plan, me, nameOf));
  };
  // The same Undo as a match that's thrown away. Its photos go once that's over.
  const startOver = () => {
    const keys = mine.map((x) => x.key);
    const was = f;
    const had = touched.current;
    how.current.round++;
    photosOff(keys, true);
    dropPit(keeper, { event, team });
    touched.current = false;
    setDraft(false);
    setF({ d: newest?.d || {}, base: baseOf(newest), gone: [] });
    draftsChanged();
    undoable({
      text: `Threw away your answers for ${team}.`,
      undo: () => {
        photosOff(keys, false);
        if (had) returnPit(keeper, { event, team }, was);
      },
      gone: () => dropPhotos(keys),
    });
  };
  const empty = !answered && !clean.extraNotes && !photos.length && !mine.length;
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
              Robot photos <small>{mine.some((x) => x.unkept && !x.photo) ? UNKEPT : up ? (offline ? 'Waiting for Wi-Fi. Kept on this device.' : !making && mine.every((x) => x.photo || isStuck(x)) ? 'Not all up yet. You can save now.' : 'Uploading. You can save now.') : photos.length + mine.length ? `${photos.length + mine.length} of ${PIT_PHOTOS_MAX}` : 'From a corner. One is enough.'}</small>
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
              {mine.map((x) => (
                <div key={x.key} className={`sq-photo${x.photo ? '' : ' up'}`}>
                  <img src={x.url} alt={`Team ${team}’s robot${x.photo ? '' : ', not uploaded yet'}`} />
                  {!x.photo && <span>{offline ? 'Waiting' : isStuck(x) ? 'Not up yet' : 'Uploading'}</span>}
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
            <button type="button" className="btn sq-same" onClick={() => change((x) => ({ ...last.d, ...(photos.length || mine.length || making ? { photos } : {}), ...(x.extraNotes ? { extraNotes: x.extraNotes } : {}) }))}>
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

