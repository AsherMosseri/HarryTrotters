import { useEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { Avatar, CloseIcon, Overlay, PlusIcon } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { confirmDialog } from './Dialogs.jsx';
import PhotoViewer from './PhotoViewer.jsx';
import { copyText, download } from './NotebookExport.jsx';
import { useEscape, isTouch } from '../util.js';
import { todayISO } from '../milestones.js';
import { presetRange } from '../notebook.js';
import { TEAM_NAME, TEAM_NICKNAME } from '../config.js';
import {
  HOURS_MAX,
  OUTREACH_KINDS,
  PHOTOS_MAX,
  canEditOutreach,
  cleanHours,
  eventHours,
  hoursText,
  kindLabel,
  outreachText,
  outreachTotals,
} from '../../functions/shared/ftc.js';
import './ftc.css';
import { PageTitle } from './shell/ConnectionPill.jsx';

// The outreach log (4.0): every demo, mentoring visit, workshop and sponsor
// visit with who went and for how long, the season's totals, and plain text
// for the portfolio. Anyone logs an event as themselves; you edit your own,
// team management edits any. Every change goes through the ftcTools
// function (functions/shared/ftc.js). No coins.

const MONTH = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const DAY = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const first = (n = '') => n.split(' ')[0];
const num = (n) => Number(n || 0).toLocaleString('en-US');

function EventDialog({ event, roster, actor, api, onSave, onClose }) {
  useEscape(onClose);
  const isNew = !event.id;
  const [form, setForm] = useState({
    title: event.title || '',
    date: event.date || todayISO(),
    place: event.place || '',
    kind: event.kind || 'demo',
    reached: event.reached != null ? String(event.reached) : '',
    note: event.note || '',
    link: event.link || '',
  });
  // Who went: [name, hours as typed].
  const [goers, setGoers] = useState(() => (event.hours ? Object.entries(event.hours).map(([n, h]) => [n, String(h)]) : [[actor.name, '']]));
  const [photos, setPhotos] = useState(event.photos || []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [same, setSame] = useState('');
  const added = useRef([]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const names = [...new Set([...roster, ...goers.map(([n]) => n)])];
  const going = new Set(goers.map(([n]) => n));
  const toggle = (n) => setGoers((g) => (going.has(n) ? g.filter(([x]) => x !== n) : [...g, [n, same]]));
  const setHours = (n, h) => setGoers((g) => g.map(([x, v]) => (x === n ? [x, h] : [x, v])));
  const total = goers.reduce((t, [, h]) => t + (cleanHours(h) || 0), 0);

  const pick = async (file) => {
    if (!file) return;
    setUploading(true);
    const p = await api.uploadOutreachPhoto(file);
    setUploading(false);
    if (!p) return;
    added.current.push(p);
    setPhotos((list) => [...list, p]);
  };
  const close = () => {
    // Photos added here and never saved go.
    for (const p of added.current) api.deleteOutreachPhoto(p);
    onClose();
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const hours = Object.fromEntries(goers.map(([n, h]) => [n, h]));
    const r = await onSave({ ...(isNew ? {} : { id: event.id }), ...form, reached: form.reached.trim() === '' ? 0 : form.reached.trim(), hours, photos });
    setBusy(false);
    if (r?.error) return setError(r.error);
    // Photos taken off the event go too.
    const kept = new Set(photos.map((p) => p.path));
    for (const p of event.photos || []) if (!kept.has(p.path)) api.deleteOutreachPhoto(p);
    added.current = [];
    onClose();
  };

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={close}>
        <form className="dialog or-dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit} aria-label={isNew ? 'Log an outreach event' : 'Edit outreach event'}>
          <div className="panel-head">
            <h2>{isNew ? 'Log an outreach event' : 'Edit outreach event'}</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={close} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="or-form">
            <label className="or-field wide">
              <span className="field-label">What was it?</span>
              <input className="input" value={form.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Robot demo at the library" required autoFocus={isNew && !isTouch} />
            </label>
            <label className="or-field">
              <span className="field-label">Date</span>
              <input className="input" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required />
            </label>
            <label className="or-field">
              <span className="field-label">Kind</span>
              <select className="input" value={form.kind} onChange={(e) => set({ kind: e.target.value })}>
                {OUTREACH_KINDS.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="or-field">
              <span className="field-label">Place</span>
              <input className="input" value={form.place} maxLength={120} onChange={(e) => set({ place: e.target.value })} placeholder="Where" />
            </label>
            <label className="or-field">
              <span className="field-label">People reached</span>
              <input className="input mono" type="number" min="0" inputMode="numeric" value={form.reached} onChange={(e) => set({ reached: e.target.value })} placeholder="0" />
            </label>
          </div>
          <span className="field-label">Who went</span>
          <div className="jd-pick" role="group" aria-label="Who went">
            {names.map((n) => (
              <button type="button" key={n} className={`chip${going.has(n) ? ' on' : ''}`} aria-pressed={going.has(n)} onClick={() => toggle(n)}>
                {n}
              </button>
            ))}
          </div>
          {goers.length > 0 && (
            <div className="or-hours">
              <div className="or-hours-head">
                <span className="field-label">Hours each</span>
                <span className="spacer" />
                <label className="or-same small">
                  Everyone
                  <input
                    className="input mono"
                    type="number"
                    min="0.25"
                    max={HOURS_MAX}
                    step="0.25"
                    inputMode="decimal"
                    value={same}
                    onChange={(e) => {
                      setSame(e.target.value);
                      setGoers((g) => g.map(([n]) => [n, e.target.value]));
                    }}
                    aria-label="Same hours for everyone"
                  />
                </label>
              </div>
              {goers.map(([n, h]) => (
                <label key={n} className="or-hour-row">
                  <Avatar name={n} size={22} />
                  <span className="grow">{n}</span>
                  <input className="input mono" type="number" min="0.25" max={HOURS_MAX} step="0.25" inputMode="decimal" value={h} onChange={(e) => setHours(n, e.target.value)} aria-label={`Hours for ${n}`} required />
                  <span className="muted small">h</span>
                </label>
              ))}
              <p className="muted small or-total">
                {hoursText(total)} team hours in all
              </p>
            </div>
          )}
          <label className="field-label" htmlFor="or-note">
            Note
          </label>
          <textarea id="or-note" className="input description" rows={2} maxLength={2000} value={form.note} onChange={(e) => set({ note: e.target.value })} placeholder="What you did, what people asked, what you'd change (optional)" />
          <label className="field-label" htmlFor="or-link">
            Link
          </label>
          <input id="or-link" className="input" type="url" value={form.link} maxLength={500} onChange={(e) => set({ link: e.target.value })} placeholder="https://… (optional)" />
          <span className="field-label">Photos</span>
          <div className="or-photos">
            {photos.map((p) => (
              <span key={p.path} className="or-photo">
                <img src={p.thumbUrl || p.url} alt="" />
                <button type="button" className="or-photo-x" onClick={() => setPhotos((list) => list.filter((x) => x.path !== p.path))} aria-label="Remove photo">
                  <CloseIcon />
                </button>
              </span>
            ))}
            {photos.length < PHOTOS_MAX && (
              <label className={`or-photo add${uploading ? ' busy' : ''}`}>
                <input type="file" accept="image/*" hidden disabled={uploading} onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))} />
                <Icon name="camera" size={20} />
                <span className="small">{uploading ? 'Adding…' : 'Add'}</span>
              </label>
            )}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="row gap end dialog-actions">
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={close}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || uploading || !form.title.trim() || !goers.length}>
              {isNew ? 'Save event' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

// "Export for the portfolio": plain text grouped by month, like the notebook export.
function ExportDialog({ events, onClose }) {
  useEscape(onClose);
  const season = presetRange('season');
  const [preset, setPreset] = useState('season');
  const [range, setRange] = useState(season);
  const [note, setNote] = useState('');
  const box = useRef(null);
  const text = useMemo(() => outreachText(events, { ...range, team: `${TEAM_NICKNAME} (${TEAM_NAME})` }), [events, range]);
  const count = outreachTotals(events, range).events;
  const pick = (id) => {
    setPreset(id);
    setRange(id === 'season' ? season : { from: '', to: '' });
    setNote('');
  };
  const stem = `outreach-${range.from || 'all'}${range.to ? `-to-${range.to}` : ''}`;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog nb-dialog" role="dialog" aria-modal="true" aria-label="Export for the portfolio" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Export for the portfolio</h2>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small nb-intro">The outreach log as text for the portfolio, by month. Copy it, or save it as a file.</p>
          <div className="nb-form">
            <div className="nb-field wide">
              <span className="mf-label">Dates</span>
              <div className="segmented" role="radiogroup" aria-label="Dates">
                {[
                  ['season', 'This season'],
                  ['all', 'Everything'],
                ].map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={preset === id} className={`plain-seg${preset === id ? ' on' : ''}`} onClick={() => pick(id)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <label className="nb-field">
              <span className="mf-label">From</span>
              <input className="input mono" type="date" value={range.from} max={range.to || undefined} onChange={(e) => (setPreset(''), setRange((r) => ({ ...r, from: e.target.value })))} />
            </label>
            <label className="nb-field">
              <span className="mf-label">To</span>
              <input className="input mono" type="date" value={range.to} min={range.from || undefined} onChange={(e) => (setPreset(''), setRange((r) => ({ ...r, to: e.target.value })))} />
            </label>
          </div>
          <div className="nb-actions">
            <button className="btn primary" disabled={!count} onClick={async () => setNote((await copyText(text, box.current)) ? 'Copied. Paste it into the portfolio.' : 'Couldn’t copy. Select the text and copy it by hand.')}>
              <Icon name="copy" size={16} /> Copy
            </button>
            <button className="btn" disabled={!count} onClick={() => download(`${stem}.md`, text, 'text/markdown')}>
              <Icon name="drop" size={16} /> Download .md
            </button>
            <span className="nb-note muted small" role="status">
              {note || (count ? '' : 'Nothing was logged in this range.')}
            </span>
          </div>
          <textarea ref={box} className="input nb-out mono" readOnly value={text} aria-label="Portfolio text" spellCheck={false} onFocus={(e) => e.target.select()} />
        </div>
      </div>
    </Overlay>
  );
}

export default function OutreachView({ actor, roster, api, rename }) {
  const isManager = !!actor.admin;
  const [raw, setRaw] = useState(null);
  useEffect(() => api.subscribeOutreach(setRaw), [api]);
  const events = useMemo(
    () => (raw || []).map((e) => ({ ...e, by: rename(e.by || ''), hours: Object.fromEntries(Object.entries(e.hours || {}).map(([n, h]) => [rename(n), h])) })),
    [raw, rename],
  );
  const season = presetRange('season');
  const totals = useMemo(() => outreachTotals(events, season), [events, season.from]); // eslint-disable-line react-hooks/exhaustive-deps
  const topKind = Math.max(1, ...totals.kinds.map((k) => k.hours));
  const [editing, setEditing] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [viewer, setViewer] = useState(null); // { photos, index }
  const [note, setNote] = useState('');
  const sorted = [...events].sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  const months = [];
  for (const e of sorted) {
    const m = MONTH(e.date);
    if (months.at(-1)?.[0] !== m) months.push([m, []]);
    months.at(-1)[1].push(e);
  }
  const call = async (action, d) => {
    const r = await api.ftcTools(action, d);
    if (r?.error) setNote(r.error);
    return r;
  };
  const remove = async (e) => {
    if (!(await confirmDialog({ title: 'Delete this event?', body: `${e.title}. Its hours stop counting. This can’t be undone.`, okLabel: 'Delete', danger: true }))) return;
    const r = await call('removeOutreach', { id: e.id });
    if (!r?.error) for (const p of e.photos || []) api.deleteOutreachPhoto(p);
  };

  return (
    <main className="content outreach">
      <div className="ms-header">
        <div>
          <PageTitle>Outreach</PageTitle>
          <p className="muted small">Every demo, visit and workshop, who went, and the season’s totals for the portfolio.</p>
        </div>
        <span className="spacer" />
        <button className="btn" onClick={() => setExporting(true)} disabled={!events.length}>
          <Icon name="doc" size={16} /> Export for the portfolio
        </button>
        <button className="btn primary" onClick={() => setEditing({})} data-tour="outreach-log">
          <PlusIcon /> Log an event
        </button>
      </div>
      {note && (
        <p className="form-error" role="alert" onClick={() => setNote('')}>
          {note}
        </p>
      )}
      {!raw ? (
        <p className="empty">Loading…</p>
      ) : !events.length ? (
        <WhenSure of="?Outreach" lines={3}>
        <div className="empty-card">
          <h2>No outreach logged yet</h2>
          <p className="muted">After a demo, a school visit or helping another team, log who went and for how long. The season’s hours and people reached add up here for the portfolio.</p>
          <button className="btn primary" onClick={() => setEditing({})}>
            <PlusIcon /> Log the first event
          </button>
        </div>
        </WhenSure>
      ) : (
        <>
          <div className="stat-tiles ftc-stats" data-tour="outreach-totals">
            <div className="stat">
              <span>Events this season</span>
              <b>{totals.events}</b>
            </div>
            <div className="stat">
              <span>Team hours</span>
              <b>{hoursText(totals.hours)}</b>
            </div>
            <div className="stat">
              <span>People reached</span>
              <b>{num(totals.reached)}</b>
            </div>
            <div className="stat">
              <span>People who went</span>
              <b>{totals.people.length}</b>
            </div>
          </div>
          {totals.events > 0 && (
            <div className="jd-two">
              <section className="chart-card">
                <h2>Hours by person</h2>
                <div className="table-wrap">
                  <table className="grid or-people">
                    <thead>
                      <tr>
                        <th>Person</th>
                        <th className="num">Events</th>
                        <th className="num">Hours</th>
                      </tr>
                    </thead>
                    <tbody>
                      {totals.people.map((p) => (
                        <tr key={p.name}>
                          <td className="nowrap">
                            <Avatar name={p.name} size={20} /> {p.name}
                          </td>
                          <td className="num">{p.events}</td>
                          <td className="num">
                            <b>{hoursText(p.hours)}</b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="chart-card">
                <h2>By kind</h2>
                <ul className="or-kinds">
                  {totals.kinds.map((k) => (
                    <li key={k.kind}>
                      <span className={`or-kind k-${k.kind}`}>{k.label}</span>
                      <span className="muted small">
                        {k.events} {k.events === 1 ? 'event' : 'events'} · {hoursText(k.hours)} h · {num(k.reached)} reached
                      </span>
                      <span className="or-kind-bar" style={{ '--w': `${(k.hours / topKind) * 100}%` }} />
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}
          {months.map(([m, list]) => (
            <section key={m} className="chart-card or-month">
              <h2>{m}</h2>
              <ul className="or-events">
                {list.map((e) => {
                  const mine = canEditOutreach(e, actor.name, isManager);
                  return (
                    <li key={e.id} className="or-event">
                      <div className="or-event-head">
                        <span className="or-date mono">{DAY(e.date)}</span>
                        <span className={`or-kind k-${e.kind}`}>{kindLabel(e.kind)}</span>
                        <span className="spacer" />
                        {mine && (
                          <>
                            <button className="icon-btn" onClick={() => setEditing(e)} aria-label="Edit event">
                              <Icon name="edit" size={16} />
                            </button>
                            <button className="icon-btn" onClick={() => remove(e)} aria-label="Delete event">
                              <Icon name="trash" size={16} />
                            </button>
                          </>
                        )}
                      </div>
                      <h3 className="or-title">{e.title}</h3>
                      <p className="muted small or-facts">
                        {e.place && <span>{e.place}</span>}
                        <span>
                          <b className="mono">{hoursText(eventHours(e))}</b> team hours
                        </span>
                        {e.reached > 0 && (
                          <span>
                            <b className="mono">{num(e.reached)}</b> reached
                          </span>
                        )}
                      </p>
                      <p className="or-goers small">
                        {Object.entries(e.hours || {}).map(([n, h]) => (
                          <span key={n} className="jd-who-one">
                            <Avatar name={n} size={18} /> {first(n)} <span className="muted mono">{hoursText(h)}h</span>
                          </span>
                        ))}
                      </p>
                      {e.note && <p className="or-note small">{e.note}</p>}
                      {(e.link || e.photos?.length > 0) && (
                        <div className="or-extra">
                          {e.photos?.map((p, i) => (
                            <button key={p.path} className="or-thumb" onClick={() => setViewer({ photos: e.photos, index: i })} aria-label="Open photo">
                              <img src={p.thumbUrl || p.url} alt="" />
                            </button>
                          ))}
                          {e.link && (
                            <a className="text-btn small or-link" href={e.link} target="_blank" rel="noreferrer noopener">
                              Link
                            </a>
                          )}
                        </div>
                      )}
                      <p className="muted tiny">Logged by {e.by}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
      {editing && <EventDialog event={editing} roster={roster} actor={actor} api={api} onSave={(d) => api.ftcTools('outreach', d)} onClose={() => setEditing(null)} />}
      {exporting && <ExportDialog events={events} onClose={() => setExporting(false)} />}
      {viewer && <PhotoViewer photos={viewer.photos} index={viewer.index} onIndex={(index) => setViewer((v) => ({ ...v, index }))} onClose={() => setViewer(null)} />}
    </main>
  );
}
