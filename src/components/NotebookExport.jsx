import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './shell/icons.jsx';
import { CloseIcon, Overlay } from './common.jsx';
import { useConnection } from '../connection.js';
import { useEscape } from '../util.js';
import { AREAS } from '../labLog.js';
import { buildNotebook, fileStem, notebookCsv, notebookMarkdown, presetRange } from '../notebook.js';

// "Export for the notebook" (D6): the lab log for a date range as plain text
// for the engineering notebook, grouped by week and day. Everyone can use it
// (the lab log is open to the whole team); it all happens on this device from
// data the app already reads. Voice notes and photos are only counted.
// week: the Lab log's Team tab passes the week it shows ({ from, to, label,
// text }): Dates starts on it, and the week's summary can be copied too.

const PRESETS = [
  ['4w', 'Last 4 weeks'],
  ['season', 'This season'],
];

export function download(name, text, type) {
  // A byte-order mark makes Excel read the CSV as UTF-8.
  const blob = new Blob([type.startsWith('text/csv') ? '﻿' : '', text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyText(text, box) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and some home-screen apps: select the text and copy.
    try {
      box?.focus();
      box?.select();
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
}

export default function NotebookExport({ api, actor, roster, shifts, tasks, milestones, rename, week = null, onClose }) {
  useEscape(onClose);
  const [preset, setPreset] = useState(week ? 'week' : '4w');
  const [range, setRange] = useState(() => (week ? { from: week.from, to: week.to } : presetRange('4w')));
  const presets = week ? [['week', week.label], ...PRESETS] : PRESETS;
  const [area, setArea] = useState('');
  // Team management starts with everyone; everyone else starts with their own.
  const [person, setPerson] = useState(actor.admin ? '' : actor.name);
  const [rawLogs, setRawLogs] = useState(null);
  // partial: only what this device has saved so far. failed: they couldn't be read.
  const [partial, setPartial] = useState(false);
  const [failed, setFailed] = useState(false);
  const offline = useConnection() === 'offline';
  const short = partial || offline;
  const [note, setNote] = useState('');
  const box = useRef(null);

  // Lab logs from the start of the range (the page itself only holds the last month).
  useEffect(() => {
    setRawLogs(null);
    setFailed(false);
    return api.subscribeLabLogs(
      range.from,
      (logs, only) => {
        setRawLogs(logs);
        setPartial(!!only);
      },
      (e) => {
        console.warn('lab log export', e);
        setFailed(true);
      },
    );
  }, [api, range.from]);
  const logs = useMemo(
    () =>
      rawLogs &&
      rawLogs.map((l) => ({
        ...l,
        person: rename(l.person || ''),
        workedWith: Array.isArray(l.workedWith) ? l.workedWith.map(rename) : l.workedWith,
      })),
    [rawLogs, rename],
  );

  const nb = useMemo(
    () => (logs ? buildNotebook({ logs, shifts, tasks, milestones, from: range.from, to: range.to, area, person }) : null),
    [logs, shifts, tasks, milestones, range, area, person],
  );
  const md = useMemo(() => (nb ? notebookMarkdown(nb) : ''), [nb]);
  const valid = range.from && range.to && range.from <= range.to;

  const pick = (id) => {
    setPreset(id);
    setRange(id === 'week' ? { from: week.from, to: week.to } : presetRange(id));
    setNote('');
  };
  const setDate = (patch) => {
    setPreset('');
    setRange((r) => ({ ...r, ...patch }));
    setNote('');
  };

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog nb-dialog" role="dialog" aria-modal="true" aria-label="Export for the notebook" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Export for the notebook</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small nb-intro">The lab log as text for the engineering notebook, by week and day. Copy it, or save it as a file.</p>

          <div className="nb-form">
            <div className="nb-field wide">
              <span className="mf-label">Dates</span>
              <div className={week ? 'seg-tabs' : 'segmented'} role="radiogroup" aria-label="Dates">
                {presets.map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={preset === id} className={`plain-seg${preset === id ? ' on' : ''}`} onClick={() => pick(id)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <label className="nb-field">
              <span className="mf-label">From</span>
              <input className="input mono" type="date" value={range.from} max={range.to || undefined} onChange={(e) => setDate({ from: e.target.value })} />
            </label>
            <label className="nb-field">
              <span className="mf-label">To</span>
              <input className="input mono" type="date" value={range.to} min={range.from || undefined} onChange={(e) => setDate({ to: e.target.value })} />
            </label>
            <label className="nb-field full-sm">
              <span className="mf-label">Area</span>
              <select className="input" value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">All areas</option>
                {AREAS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="nb-field full-sm">
              <span className="mf-label">Whose</span>
              <select className="input" value={person} onChange={(e) => setPerson(e.target.value)}>
                <option value="">Everyone</option>
                {actor.name && <option value={actor.name}>Just me</option>}
                {roster
                  .filter((n) => n !== actor.name)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          <div className="nb-sum" role="status">
            {!valid ? (
              <span>Pick a start date that comes before the end date.</span>
            ) : failed ? (
              <span>Couldn’t load the lab log. Close this and try again.</span>
            ) : !nb || (short && !offline && !nb.days) ? (
              <span>Loading the lab log…</span>
            ) : nb.days ? (
              <span>
                <b className="mono">{nb.days}</b> lab {nb.days === 1 ? 'day' : 'days'} · <b className="mono">{nb.people.length}</b> {nb.people.length === 1 ? 'person' : 'people'} ·{' '}
                <b className="mono">{nb.hours.toFixed(1)} h</b> · <b className="mono">{nb.finished}</b> {nb.finished === 1 ? 'task' : 'tasks'} finished
              </span>
            ) : (
              <span>{short ? 'No logs from this range are saved on this device.' : 'Nothing was logged in this range.'}</span>
            )}
          </div>
          {valid && nb && !failed && short && (
            <p className="nb-short" role="alert">
              <Icon name="cloudOff" size={16} />
              {offline ? 'You’re offline, so this may be missing logs. It only has the ones saved on this device.' : 'Still loading, so this may be missing logs.'}
            </p>
          )}

          <div className="nb-actions">
            <button
              className="btn primary"
              disabled={!valid || !nb?.days}
              onClick={async () => setNote((await copyText(md, box.current)) ? 'Copied. Paste it into the notebook.' : 'Couldn’t copy. Select the text and copy it by hand.')}
            >
              <Icon name="copy" size={16} /> Copy
            </button>
            {week && preset === 'week' && (
              <button className="btn" onClick={async () => setNote((await copyText(week.text)) ? 'Copied the week’s summary.' : 'Couldn’t copy.')}>
                <Icon name="copy" size={16} /> Copy the summary
              </button>
            )}
            <button className="btn" disabled={!valid || !nb?.days} onClick={() => download(`${fileStem(nb)}.md`, md, 'text/markdown')}>
              <Icon name="drop" size={16} /> Download .md
            </button>
            <button className="btn" disabled={!valid || !nb?.days} onClick={() => download(`${fileStem(nb)}.csv`, notebookCsv(nb), 'text/csv')}>
              <Icon name="drop" size={16} /> Download .csv
            </button>
            <span className="nb-note muted small" role="status">
              {note}
            </span>
          </div>

          <textarea ref={box} className="input nb-out mono" readOnly value={valid ? md : ''} aria-label="Notebook text" spellCheck={false} onFocus={(e) => e.target.select()} />
        </div>
      </div>
    </Overlay>
  );
}
