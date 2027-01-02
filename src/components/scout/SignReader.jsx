// "Take a picture of their sign" (Pit scouting): the picture is read on this
// device (signRead.js) and the team it looks like is shown big, to say yes to.
// It never picks by itself, there's always a way out to the search box, and
// the picture can be kept as the team's photo.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from '../shell/icons.jsx';
import { PIT_PHOTOS_MAX } from '../../../functions/shared/scout2.js';
import { numberOnSign } from '../../../functions/shared/teamSearch.js';
import { getReader, readSign, stopReader } from './signRead.js';
import { Flow, Head } from './pieces.jsx';
import { AddTeam } from './parts.jsx';
import { TeamRow } from './TeamSearch.jsx';

const LONGEST = 25000; // then it says so, with what it has
const CLEAR = 86; // from here it's them: no other number on the sign matters
const LIKELY = 50; // under this nobody is asked "Is this…?": just the few it could be

export function SignButton({ teams, states, drafts, event, api, onTeam, onType }) {
  const [file, setFile] = useState(null);
  const input = useRef(null);
  // Got ready quietly while you look around, so it also works when the Wi-Fi
  // in the pits doesn't.
  useEffect(() => {
    const t = setTimeout(() => getReader().catch(() => {}), 1200);
    return () => {
      clearTimeout(t);
      stopReader();
    };
  }, []);
  const type = () => {
    flushSync(() => setFile(null));
    onType();
  };
  return (
    <>
      <button type="button" className="btn sq-sign" onClick={() => input.current?.click()} data-tour="scout-sign">
        <Icon name="camera" size={22} /> Take a picture of their sign
      </button>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden data-sign-input="" onChange={(e) => (setFile(e.target.files?.[0] || null), (e.target.value = ''))} />
      {file && (
        <SignFlow
          key={`${file.name}${file.size}${file.lastModified}`}
          file={file}
          teams={teams}
          states={states}
          drafts={drafts}
          event={event}
          api={api}
          onAgain={() => input.current?.click()}
          onType={type}
          onClose={() => setFile(null)}
          onTeam={(n, photo) => (setFile(null), onTeam(n, photo))}
        />
      )}
    </>
  );
}

function SignFlow({ file, teams, states, drafts, event, api, onAgain, onType, onClose, onTeam }) {
  const [found, setFound] = useState(null); // null: still reading
  const [other, setOther] = useState(0); // a number on the sign that isn't on the list
  const [adding, setAdding] = useState(false);
  const [getting, setGetting] = useState(false); // the reader itself is still coming (the first time)
  const [problem, setProblem] = useState('');
  const [keep, setKeep] = useState(null); // null: on when they have no photo yet
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    let on = true;
    const stop = new AbortController();
    const reads = [];
    // The time it gets to read starts once the reader is here: the first time
    // it's 4 MB, on the Wi-Fi of a meet.
    let late = 0;
    const slowToCome = setTimeout(() => on && setGetting(true), 700);
    getReader()
      .then(() => on && (setGetting(false), (late = setTimeout(() => stop.abort(), LONGEST))))
      .catch(() => {}) // (readSign says so)
      .finally(() => clearTimeout(slowToCome));
    // (Even if the reader itself hangs, it ends.)
    const over = new Promise((_, no) => stop.signal.addEventListener('abort', () => setTimeout(() => no(new Error('slow')), 2500)));
    Promise.race([readSign(file, teams, { signal: stop.signal, reads }), over])
      .then((r) => {
        if (!on) return;
        setOther(r[0]?.score >= CLEAR ? 0 : numberOnSign(reads, teams));
        setFound(r);
      })
      .catch((e) => {
        if (!on) return;
        console.warn('sign reader', e);
        setProblem(e?.message === 'slow' ? 'slow' : navigator.onLine === false ? 'offline' : 'failed');
        setOther(numberOnSign(reads, teams));
        setFound([]);
      })
      .finally(() => clearTimeout(late));
    return () => {
      on = false;
      clearTimeout(late);
      clearTimeout(slowToCome);
      stop.abort();
    };
    // The teams as they were when the picture was taken.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);
  const full = (n) => (states.get(n)?.pit?.d?.photos || []).length >= PIT_PHOTOS_MAX;
  const keeps = (n) => !full(n) && (keep ?? !states.get(n)?.photo);
  const yes = (n) => onTeam(n, keeps(n) ? file : null);
  const best = found?.[0]?.score >= LIKELY ? found[0].team : null;
  const rest = (found || []).slice(best ? 1 : 0, best ? 4 : 4).map((f) => f.team);
  const more = (t) => ({ sub: drafts.has(t.number) ? 'You started this one' : states.get(t.number)?.done ? 'Already done' : '' });
  const first = best || rest[0];
  return (
    <Flow label="A picture of their sign" className="sq-signflow" head={<Head title={found ? (best ? 'Is this them?' : rest.length ? 'Which one is it?' : other ? 'Not on the list' : 'Couldn’t read that one') : 'Reading the sign'} onBack={onClose} back="Back to Pit scouting" />} onClose={onClose}>
      <div className="sq-sign-body">
        <div className={`sq-sign-pic${found ? '' : ' reading'}`}>{src && <img src={src} alt="The picture you took" />}</div>
        <div className="sq-sign-say">
          {!found && (
            <>
              <p className="sq-sign-wait" role="status">
                {getting ? 'Getting the sign reader ready. That’s only the first time.' : 'Looking for a number or a name. This stays on your device.'}
              </p>
              <button type="button" className="btn" onClick={onType}>
                Stop and type it
              </button>
            </>
          )}
          {best && (
            <>
              <div className="sq-guess">
                <b>{best.number}</b>
                <span>{best.name}</span>
                {more(best).sub && <small>{more(best).sub}</small>}
              </div>
              <button type="button" className="btn primary sq-save" onClick={() => yes(best.number)}>
                Yes, that’s them
              </button>
            </>
          )}
          {found && other > 0 && (
            <button type="button" className={`btn sq-other${first ? '' : ' primary'}`} onClick={() => setAdding(true)}>
              {other} isn’t on the list. Add it?
            </button>
          )}
          {found && first && !full(first.number) && (
            <label className="sq-keepit">
              <input type="checkbox" checked={keeps(first.number)} onChange={(e) => setKeep(e.target.checked)} />
              <span>Keep this picture with their photos</span>
            </label>
          )}
          {rest.length > 0 && (
            <div className="sq-list" role="group" aria-label={best ? 'Or one of these' : 'It could be one of these'}>
              <p className="sq-list-note">{best ? 'Or one of these' : 'It was hard to read. It could be:'}</p>
              {rest.map((t) => (
                <TeamRow key={t.number} team={t} more={more} onPick={yes} />
              ))}
            </div>
          )}
          {found && !first && !other && (
            <p className="sq-sign-wait" role="status">
              {problem === 'offline' ? 'The sign reader isn’t on this device yet, and there’s no connection to get it. Type their number for now.' : problem === 'slow' ? 'That took too long on this device. Type their number, or try a closer picture.' : 'Big, clear numbers work best. Get close, hold it straight, and mind the glare.'}
            </p>
          )}
          {found && (
            <div className="sq-sign-out">
              <button type="button" className="btn" onClick={onType}>
                {first ? 'None of these' : 'Type it instead'}
              </button>
              <button type="button" className="btn" onClick={onAgain}>
                <Icon name="camera" size={18} /> Take another
              </button>
            </div>
          )}
        </div>
      </div>
      {adding && <AddTeam className="sq-add" teams={teams} event={event} api={api} first={other} onClose={() => setAdding(false)} onAdded={(n) => onTeam(n, file)} />}
    </Flow>
  );
}
