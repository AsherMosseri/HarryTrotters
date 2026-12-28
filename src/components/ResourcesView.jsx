import './resources4.css';
import { useState } from 'react';
import { BUILTIN_RESOURCES, LINK_KINDS, guessKind, kindOf } from '../resources.js';
import { fullTime, isTouch } from '../util.js';
import ElectricalEditor, { DiagramPreview } from './ElectricalEditor.jsx';
import { useFeature, useV4 } from '../controls.js';
import { Icon } from './shell/icons.jsx';
import { PlusIcon } from './common.jsx';
import { confirmDialog } from './Dialogs.jsx';
import Dialog4, { Field4 } from './Dialog4.jsx';
import { PageTitle } from './shell/ConnectionPill.jsx';

const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
const normalizeUrl = (u) => (/^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`);

function LinkForm({ initial, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [url, setUrl] = useState(initial?.url || '');
  const [kind, setKind] = useState(initial?.kind || '');
  const [note, setNote] = useState(initial?.note || '');
  const shownKind = kind || guessKind(url);
  const ok = linkOk(title, url);
  return (
    <form
      className="res-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        onSave(linkData({ title, url, note, kind: shownKind }));
      }}
    >
      <input
        className="input"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Paste a link (Onshape, GitHub, Google Drive…)"
        aria-label="Link"
        autoFocus={!isTouch}
      />
      <input
        className="input"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title, like “Robot CAD”"
        aria-label="Title"
        maxLength={120}
      />
      <input
        className="input"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        aria-label="Note"
        maxLength={300}
      />
      <div className="segmented res-kinds" role="group" aria-label="Kind">
        {LINK_KINDS.map(([id, icon, label]) => (
          <button
            type="button"
            key={id}
            className={`plain-seg${shownKind === id ? ' on' : ''}`}
            aria-pressed={shownKind === id}
            onClick={() => setKind(id)}
          >
            <Icon name={icon} size={16} /> {label}
          </button>
        ))}
      </div>
      <div className="row gap">
        <span className="spacer" />
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" disabled={!ok}>
          {initial ? 'Save' : 'Add link'}
        </button>
      </div>
    </form>
  );
}

const linkOk = (title, url) => !!title.trim() && /\S+\.\S+/.test(url.trim());
const linkData = ({ title, url, kind, note }) => ({
  title: title.trim().slice(0, 120),
  url: normalizeUrl(url).slice(0, 2000),
  kind,
  note: note.trim().slice(0, 300),
});

// 4.0's form for one of the team's links.
function LinkDialog({ initial, onSave, onClose }) {
  const [f, setF] = useState({ title: '', url: '', kind: '', note: '', ...initial });
  const put = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const kind = f.kind || guessKind(f.url);
  return (
    <Dialog4 title={initial ? 'Edit link' : 'Add a link'} go={initial ? 'Save' : 'Add link'} ready={linkOk(f.title, f.url)} onClose={onClose} onSubmit={() => onSave(linkData({ ...f, kind }))}>
      <div className="d4-card">
        <Field4 label="Link" id="rs4-url">
          <input id="rs4-url" className="input" type="text" inputMode="url" autoCapitalize="none" autoComplete="off" value={f.url} onChange={put('url')} placeholder="Paste a link" autoFocus={!isTouch} />
        </Field4>
        <Field4 label="Title" id="rs4-title">
          <input id="rs4-title" className="input" autoComplete="off" value={f.title} onChange={put('title')} placeholder="Robot CAD" maxLength={120} />
        </Field4>
        <Field4 label="Note (optional)" id="rs4-note">
          <input id="rs4-note" className="input" autoComplete="off" value={f.note} onChange={put('note')} maxLength={300} />
        </Field4>
        <div className="d4-field">
          <span className="field-label">Kind</span>
          <div className="rs4-kinds" role="group" aria-label="Kind">
            {LINK_KINDS.map(([id, icon, label]) => (
              <button type="button" key={id} aria-pressed={kind === id} onClick={() => setF({ ...f, kind: id })}>
                <Icon name={icon} size={17} /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Dialog4>
  );
}

const LinkRow = ({ url, title, note, icon }) => (
  <a className="rs4-row" href={url} target="_blank" rel="noreferrer">
    {icon && <Icon name={icon} size={20} />}
    <span className="rs4-text">
      <b>{title}</b>
      {note && <small>{note}</small>}
    </span>
    <Icon name="external" size={16} />
  </a>
);

// 4.0: our links first, then this season; the rest are folded until tapped.
function Resources4({ team, diagram, electrical, mine, canEditDiagram, openDiagram, api }) {
  const [form, setForm] = useState(null); // 'add' | a link
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState({});
  const canEdit = team.some(mine);
  const remove = async (r) => (await confirmDialog({ title: `Remove “${r.title}”?`, okLabel: 'Remove', danger: true })) && api.deleteResource(r.id);
  const diagramCard = electrical && (
    <section key="diagram" className="rs4-card rs4-diagram">
      <button className="res-diagram-pic" onClick={() => openDiagram('drawing')} aria-label="Open the electrical diagram">
        <DiagramPreview diagram={diagram} />
      </button>
      <div className="rs4-diagram-text">
        <h2>Electrical diagram</h2>
        <p className="muted small">
          {diagram?.updatedBy
            ? `Last changed by ${diagram.updatedBy}${diagram.updatedAt ? ` · ${fullTime(diagram.updatedAt)}` : ''}`
            : 'Every motor, servo and sensor, and the hub port it plugs into.'}
        </p>
        <div className="rs4-diagram-btns">
          <button className="btn" onClick={() => openDiagram('drawing')}>
            {canEditDiagram ? 'Open or edit' : 'Open'}
          </button>
          <button className="btn" onClick={() => openDiagram('ports')}>
            Port list
          </button>
        </div>
      </div>
    </section>
  );
  return (
    <main className="content resources resources4">
      <div className="ms-header">
        <PageTitle>Resources</PageTitle>
        <span className="spacer" />
        <button className="btn primary hit44" onClick={() => setForm('add')}>
          <PlusIcon /> Add link
        </button>
      </div>
      <section className="rs4-card">
        <div className="rs4-head">
          <h2>Our links</h2>
          {canEdit && (
            <button className="link-btn" aria-pressed={editing} onClick={() => setEditing(!editing)}>
              {editing ? 'Done' : 'Edit'}
            </button>
          )}
        </div>
        {!team.length && <p className="rs4-none">The robot’s CAD, the code, and anything else the team keeps going back to. Only the team can see these.</p>}
        <ul>
          {team.map((r) => (
            <li key={r.id}>
              {editing && mine(r) ? (
                <div className="rs4-row">
                  <Icon name={kindOf(r.kind)[1]} size={20} />
                  <span className="rs4-text">
                    <b>{r.title}</b>
                  </span>
                  <button className="btn" onClick={() => setForm(r)}>
                    Edit
                  </button>
                  <button className="btn danger-btn" onClick={() => remove(r)}>
                    Remove
                  </button>
                </div>
              ) : (
                <LinkRow url={r.url} title={r.title} note={[host(r.url), r.note].filter(Boolean).join(' · ')} icon={kindOf(r.kind)[1]} />
              )}
            </li>
          ))}
        </ul>
      </section>
      {BUILTIN_RESOURCES.map((s, i) => {
        const shown = !i || !!open[s.title];
        const card = (
          <section key={s.title} className="rs4-card">
            {i ? (
              <button className="rs4-head rs4-fold" aria-expanded={shown} onClick={() => setOpen({ ...open, [s.title]: !shown })}>
                <h2>{s.title}</h2>
                <span className="muted">{s.links.length}</span>
                <Icon name={shown ? 'chevronUp' : 'chevronDown'} size={18} />
              </button>
            ) : (
              <div className="rs4-head">
                <h2>{s.title}</h2>
              </div>
            )}
            {shown && (
              <ul>
                {s.links.map(([title, url, note]) => (
                  <li key={url}>
                    <LinkRow url={url} title={title} note={note} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
        return i ? card : [card, diagramCard];
      })}
      {form && (
        <LinkDialog
          initial={form === 'add' ? null : form}
          onClose={() => setForm(null)}
          onSave={(data) => {
            if (form === 'add') api.addResource(data);
            else api.updateResource(form.id, data);
            setForm(null);
          }}
        />
      )}
    </main>
  );
}

// Resources: the team's own links (CAD, code, ...), the electrical diagram,
// and good FTC links.
export default function ResourcesView({ resources, diagram, actor, isManager, canEditDiagram, api }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [openDiagram, setOpenDiagram] = useState(''); // '' | 'drawing' | 'ports' (which tab it opens on)
  const four = useV4();
  const electrical = useFeature('electrical');
  const order = LINK_KINDS.map(([k]) => k);
  const team = [...resources].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.at || 0) - (b.at || 0));
  const mine = (r) => isManager || r.byUid === actor.uid;
  const editor = openDiagram && electrical && (
    <ElectricalEditor
      startTab={openDiagram}
      remote={diagram}
      canEdit={canEditDiagram}
      actor={actor}
      onSave={api.saveDiagram}
      onClose={() => setOpenDiagram('')}
    />
  );
  if (four)
    return (
      <>
        <Resources4
          team={team}
          diagram={diagram}
          electrical={electrical}
          mine={mine}
          canEditDiagram={canEditDiagram}
          openDiagram={setOpenDiagram}
          api={api}
        />
        {editor}
      </>
    );

  return (
    <main className="content resources">
      <div className="ms-header">
        <div>
          <PageTitle>Resources</PageTitle>
        </div>
      </div>

      {electrical && (
        <section className="res-diagram">
          <button className="res-diagram-pic" onClick={() => setOpenDiagram('drawing')} aria-label="Open the electrical diagram">
            <DiagramPreview diagram={diagram} />
          </button>
          <div className="res-diagram-side">
            <h2>Electrical diagram</h2>
            <p className="muted small">
              Every motor, servo, and sensor and the hub port it plugs into.{' '}
              {canEditDiagram
                ? 'You can edit it: add parts, rename them, and rewire.'
                : 'Electrical and team management keep it up to date.'}
            </p>
            {diagram?.updatedBy && (
              <p className="muted tiny">
                Last changed by {diagram.updatedBy}
                {diagram.updatedAt ? ` · ${fullTime(diagram.updatedAt)}` : ''}
              </p>
            )}
            <button className="btn primary" onClick={() => setOpenDiagram('drawing')}>
              {canEditDiagram ? 'Open and edit' : 'Open'}
            </button>
          </div>
        </section>
      )}

      <section className="res-section">
        <div className="res-section-head">
          <h2>Our links</h2>
          {!adding && (
            <button className="btn hit44" onClick={() => setAdding(true)}>
              <PlusIcon /> Add link
            </button>
          )}
        </div>
        {adding && (
          <LinkForm
            onCancel={() => setAdding(false)}
            onSave={(data) => {
              api.addResource(data);
              setAdding(false);
            }}
          />
        )}
        {team.length ? (
          <ul className="res-list">
            {team.map((r) =>
              editing === r.id ? (
                <li key={r.id}>
                  <LinkForm
                    initial={r}
                    onCancel={() => setEditing(null)}
                    onSave={(data) => {
                      api.updateResource(r.id, data);
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <li key={r.id} className="res-item">
                  <span className="res-icon" aria-hidden="true">
                    <Icon name={kindOf(r.kind)[1]} size={20} />
                  </span>
                  <span className="res-text">
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.title}
                    </a>
                    <span className="muted small">
                      {host(r.url)}
                      {r.note ? ` · ${r.note}` : ''}
                    </span>
                  </span>
                  {mine(r) && (
                    <span className="res-actions">
                      <button className="link-btn small" onClick={() => setEditing(r.id)}>
                        Edit
                      </button>
                      <button
                        className="link-btn small danger"
                        onClick={async () =>
                          (await confirmDialog({ title: `Remove “${r.title}”?`, okLabel: 'Remove', danger: true })) &&
                          api.deleteResource(r.id)
                        }
                      >
                        Remove
                      </button>
                    </span>
                  )}
                </li>
              ),
            )}
          </ul>
        ) : (
          !adding && (
            <p className="muted small res-empty">
              Add the robot CAD (Onshape), the code repo, and anything else the team keeps going back to. Only the team can see these.
            </p>
          )
        )}
      </section>

      <div className="res-grid">
        {BUILTIN_RESOURCES.map((s) => (
          <section key={s.title} className="res-section">
            <h2>{s.title}</h2>
            <ul className="res-list">
              {s.links.map(([title, url, note]) => (
                <li key={url} className="res-item">
                  <span className="res-text">
                    <a href={url} target="_blank" rel="noreferrer">
                      {title}
                    </a>
                    <span className="muted small">{note}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {editor}
    </main>
  );
}
