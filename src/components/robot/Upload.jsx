// Adding a version of the robot (4.0): the file out of Onshape, a name, and
// what's different. The same robotVersions docs as the old page.
import { useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { AutoTextarea } from '../common.jsx';
import { PopUp } from '../scout/pieces.jsx';
import { countWords, sizeWords } from '../../robot/robotLogic.js';
import { confirmDialog } from '../Dialogs.jsx';

const MAX = 100 * 1024 * 1024; // storage.rules, /robot

export function Upload({ first, onClose, onUpload, load }) {
  const [file, setFile] = useState(null);
  const [check, setCheck] = useState(null); // { parts, triangles } | { error }
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [progress, setProgress] = useState(null);
  const sending = progress !== null;

  const pick = async (f) => {
    setFile(f);
    setCheck(null);
    setName((n) => n || f.name.replace(/\.(glb|gltf)$/i, '').slice(0, 80));
    if (f.size >= MAX) return setCheck({ error: `This file is ${sizeWords(f.size)}. The most the app takes is 100 MB. Export it again from Onshape with Coarse detail.` });
    try {
      const m = await (await load()).checkFile(f);
      setCheck(m.parts && m.triangles ? m : { error: 'There’s nothing to see in this file. Export the whole robot assembly from Onshape and try again.' });
    } catch (e) {
      console.warn('robot file', e);
      setCheck({ error: 'This file couldn’t be opened as a 3D model. Export the assembly from Onshape as GLTF, in one .glb or .gltf file, and try again.' });
    }
  };
  const close = async () => {
    if (sending) return;
    if (file && check && !check.error && !(await confirmDialog({ title: 'Close without adding it?', body: 'The file isn’t uploaded yet.', okLabel: 'Close', cancelLabel: 'Keep going' }))) return;
    onClose();
  };
  const ready = file && check && !check.error && name.trim() && !sending;
  const send = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setProgress(0);
    const ok = await onUpload(file, { name: name.trim(), notes: notes.trim(), triangles: check.triangles, parts: check.parts }, setProgress);
    if (ok === false) setProgress(null);
    else onClose(true);
  };
  const pct = Math.round((progress || 0) * 100);
  return (
    <PopUp title={first ? 'Add the robot' : 'Add a version'} onClose={close} className="rb-upload">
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
