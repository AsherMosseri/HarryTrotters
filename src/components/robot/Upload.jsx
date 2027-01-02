// Adding a version of the robot (4.0): the file out of Onshape, a name, and
// what's different. The same robotVersions docs as the old page.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { AutoTextarea } from '../common.jsx';
import { PopUp } from '../scout/pieces.jsx';
import { countWords, sizeWords } from '../../robot/robotLogic.js';
import { confirmDialog } from '../Dialogs.jsx';
import { guardPage, holdReload, tieToPerson } from '../../leaveGuard.js';
import { settle } from '../scout/secondTap.js';

const MAX = 100 * 1024 * 1024; // storage.rules, /robot

export function Upload({ first, onClose, onUpload, load }) {
  const [file, setFile] = useState(null);
  const [check, setCheck] = useState(null); // { parts, triangles } | { error }
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [progress, setProgress] = useState(null);
  const sending = progress !== null;
  const stop = useRef(null); // stops the upload, while there's something to stop
  const past = useRef(null); // goes off when there isn't anymore
  const asking = useRef(null);
  const over = useRef(false);
  const end = (added) => {
    if (over.current) return;
    over.current = true;
    settle();
    onClose(added);
  };

  const pick = async (f) => {
    setFile(f);
    setCheck(null);
    setName((n) => n || f.name.replace(/\.(glb|gltf)$/i, '').slice(0, 80));
    if (f.size >= MAX) return setCheck({ error: `This file is ${sizeWords(f.size)}. The most the app takes is 100 MB. Export it again from Onshape with Coarse detail.` });
    try {
      const m = await (await load()).checkFile(f);
      setCheck(m.triangles ? m : { error: 'There’s nothing to see in this file. Export the whole robot assembly from Onshape and try again.' });
    } catch (e) {
      console.warn('robot file', e);
      setCheck({ error: 'This file couldn’t be opened as a 3D model. Export the assembly from Onshape as GLTF, in one .glb or .gltf file, and try again.' });
    }
  };
  // Something here that would be lost.
  const auto = file?.name.replace(/\.(glb|gltf)$/i, '').slice(0, 80) || '';
  const typed = !!file && ((!!check && !check.error) || !!notes.trim() || (!!name.trim() && name !== auto));
  // true: fine to close. (Asked once, however often X or Back is tapped.)
  const mayClose = () =>
    (asking.current ||= (async () => {
      settle();
      const yes = await confirmDialog(
        stop.current
          ? { title: 'Stop uploading?', body: 'This version won’t be added.', okLabel: 'Stop it', cancelLabel: 'Keep going', until: past.current.signal }
          : { title: 'Close without adding it?', body: 'The file isn’t uploaded yet.', okLabel: 'Close', cancelLabel: 'Keep going' },
      );
      settle();
      return yes;
    })().finally(() => (asking.current = null)));
  const close = async () => {
    // (All of it is up: the last moment finishes by itself.)
    const last = sending && !stop.current;
    if (!last && (typed || sending) && !(await mayClose())) return;
    if (!over.current) stop.current?.abort();
    end();
  };
  // Leaving the page asks too. (One that's uploading goes on without this.)
  useEffect(
    () =>
      typed && !sending
        ? guardPage('robot', async (leave) => {
            if (!(await mayClose())) return;
            end();
            setTimeout(leave);
          })
        : undefined,
    [typed, sending], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => (typed ? holdReload() : undefined), [typed]);
  const ready = file && check && !check.error && name.trim() && !sending;
  const send = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setProgress(0);
    const mine = (stop.current = new AbortController());
    const end1 = (past.current = new AbortController());
    const done = () => {
      stop.current = null;
      end1.abort();
    };
    const on = (part) => {
      if (part >= 1) done();
      setProgress(part);
    };
    // Until it's done, whatever happens to this form: the app doesn't reload by
    // itself, and signing out says what it would stop.
    const free = holdReload();
    const untie = tieToPerson({ words: () => `“${name.trim()}” is still uploading to the Robot page.`, forget: () => (mine.abort(), free(), untie()) });
    const ok = await onUpload(file, { name: name.trim(), notes: notes.trim(), triangles: check.triangles, parts: check.parts }, on, mine.signal);
    free();
    untie();
    done();
    if (ok === false) setProgress(null);
    else end(true);
  };
  const pct = Math.round((progress || 0) * 100);
  return (
    <PopUp title={first ? 'Add the robot' : 'Add a version'} onClose={close} className="rb-upload" steady>
      <form onSubmit={send}>
        {!file && (
          <ol className="rb-steps">
            <li>In Onshape, open the robot assembly.</li>
            <li>Right-click its tab at the bottom, then Export.</li>
            <li>Pick GLTF, with Coarse or Medium detail.</li>
          </ol>
        )}
        <label className={`rb-file${file ? ' got' : ''}`}>
          <input type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" disabled={sending} onChange={(e) => e.target.files[0] && pick(e.target.files[0])} />
          <Icon name={file ? 'robot' : 'plus'} size={22} />
          <span>
            <b>{file ? file.name : 'Choose the file'}</b>
            {!file && <small>.glb or .gltf, up to 100 MB</small>}
            {file && !check && <small>Checking it…</small>}
            {check && !check.error && (
              <small>
                {sizeWords(file.size)}, {countWords(check.parts, 'part')}
              </small>
            )}
          </span>
          {file && !sending && <em>Change</em>}
        </label>
        {check?.error && (
          <p className="form-error" role="alert">
            {check.error}
          </p>
        )}
        {check?.triangles > 3e6 && <p className="rb-note">This one is very detailed and may be slow on phones. Coarse detail in Onshape makes it lighter.</p>}
        {file && (
          <>
            <label className="rb-say">
              <span>Name</span>
              <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Like: v2, new intake" />
            </label>
            <label className="rb-say">
              <span>What changed? (optional)</span>
              <AutoTextarea className="input" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
            </label>
          </>
        )}
        {sending && (
          <div className="rb-bar" role="progressbar" aria-label="Uploading" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${pct}%` }} />
          </div>
        )}
        {file && (
          <button className="rb-btn main" disabled={!ready}>
            {sending ? `Uploading, ${pct}%` : 'Add it'}
          </button>
        )}
      </form>
    </PopUp>
  );
}
