import { useEffect, useRef, useState } from 'react';
import { CHANGELOG } from '../changelog.js';
import { getHas4, visibleLog } from '../versionGate.js';
import { bigChanges, logLayout } from '../versionGroups.js';
import { CloseIcon, Overlay } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { useEscape } from '../util.js';
import { RequestBox } from './Requests.jsx';

// Every change in a version: its sections' lists when it has them (3.0 does), else its items.
export const allItems = (v) => (v.sections ? v.sections.flatMap((x) => x.items) : v.items);

function Items({ v }) {
  if (!v.sections) {
    return (
      <ul className="version-items">
        {v.items.map((it) => (
          <li key={it}>{it}</li>
        ))}
      </ul>
    );
  }
  return v.sections.map((sec) => (
    <div key={sec.title} className="version-section">
      <h4>{sec.title}</h4>
      <ul className="version-items">
        {sec.items.map((it) => (
          <li key={it}>{it}</li>
        ))}
      </ul>
    </div>
  ));
}

const fmtDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// A version with a tour (and somewhere to run it): the tour first, its list
// folded under Details.
function VersionBody({ v, onTour }) {
  if (!onTour || !v.tour?.length) return <Items v={v} />;
  return (
    <div className="version-tour">
      <button type="button" className="btn primary small" onClick={() => onTour(v.version)}>
        Show me what’s new
      </button>
      <details className="version-details">
        <summary>Details</summary>
        <Items v={v} />
      </details>
    </div>
  );
}

function VersionBlock({ v, open, onToggle, current, currentLabel, onTour }) {
  return (
    <section className={`version${open ? ' open' : ''}`}>
      <button className="version-head" onClick={onToggle} aria-expanded={open}>
        <span className="version-num">v{v.version}</span>
        <span className="grow">
          <b>{v.title}</b>
          <span className="muted tiny block">
            {fmtDate(v.date)} · {changes(allItems(v).length)}
          </span>
        </span>
        {current && <span className="version-current">{currentLabel}</span>}
        {getHas4() ? <Icon name="chevron" size={20} className="version-chevron" /> : <span className="version-mark">{open ? '▾' : '▸'}</span>}
      </button>
      {open && <VersionBody v={v} onTour={onTour} />}
    </section>
  );
}

const changes = (n) => `${n} change${n === 1 ? '' : 's'}`;

// The big version on top: its biggest changes, then See all for its whole list.
function Featured({ v, current, currentLabel, onTour }) {
  const big = bigChanges(v);
  const [all, setAll] = useState(!big.length);
  const count = allItems(v).length;
  return (
    <section className="version-top">
      {v.named && <h3 className="version-name">{v.title}</h3>}
      <div className="version-top-head">
        <span className="version-num">v{v.version}</span>
        {current && <span className="version-current">{currentLabel}</span>}
        <span className="muted tiny">
          {fmtDate(v.date)} · {changes(count)}
        </span>
      </div>
      {!v.named && <h3>{v.title}</h3>}
      {big.length > 0 && (
        <ul className="version-big">
          {big.map((x) => (
            <li key={x.title}>
              <span className="version-big-icon" aria-hidden="true">
                {x.icon || '✨'}
              </span>
              <span>
                <b>{x.title}</b>
                <span className="muted">{x.text}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {(big.length > 0 || (onTour && v.tour?.length > 0)) && (
        <div className="version-top-foot">
          {onTour && v.tour?.length > 0 && (
            <button type="button" className="btn primary" onClick={() => onTour(v.version)}>
              Show me what’s new
            </button>
          )}
          {big.length > 0 && (
            <button type="button" className="btn" onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? 'Show less' : `See all ${count}`}
            </button>
          )}
        </div>
      )}
      {all && <Items v={v} />}
    </section>
  );
}

// 3.x, 2.x, 1.x: folded, with each version inside.
function VersionGroup({ group, open, onToggle, children }) {
  const vs = group.versions;
  return (
    <section className={`version-group${open ? ' open' : ''}`}>
      <button className="version-head" onClick={onToggle} aria-expanded={open}>
        <span className="version-num">{group.id}</span>
        <span className="grow">
          <b>
            {vs.length} version{vs.length === 1 ? '' : 's'}
          </b>
          <span className="muted tiny block">
            {fmtDate(vs.at(-1).date)} to {fmtDate(vs[0].date)}
          </span>
        </span>
        <Icon name="chevron" size={20} className="version-chevron" />
      </button>
      {open && <div className="version-group-list">{children}</div>}
    </section>
  );
}

// Every version, newest first. `log` can be a newer one (from version.json).
// onTour(version): replay a version's tour (left out where there's no app to
// tour). With 4.0: the big version on top and the older ones in folded groups
// (src/versionGroups.js). Without it: one list, the newest open, as it was.
export function VersionLogDialog({ log = visibleLog(CHANGELOG, getHas4()), current, currentLabel = 'Current', onClose, onTour }) {
  useEscape(onClose);
  const grouped = getHas4() === true;
  const [open, setOpen] = useState(() => new Set(grouped ? [] : [log[0]?.version]));
  const toggle = (id) => setOpen((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const row = (v) => (
    <VersionBlock key={v.version} v={v} open={open.has(v.version)} onToggle={() => toggle(v.version)} current={v.version === current} currentLabel={currentLabel} onTour={onTour} />
  );
  const { top, rest, groups } = logLayout(log);
  const all = open.size === log.length;
  return (
    <Overlay>
      <div className="panel-backdrop center version-backdrop" onClick={onClose}>
        <div className={`dialog version-log${grouped ? ' grouped' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="vlog-title">
          <div className="panel-head">
            <h2 id="vlog-title">Version log</h2>
            <span className="spacer" />
            {!grouped && (
              <button className="link-btn small" onClick={() => setOpen(new Set(all ? [] : log.map((v) => v.version)))}>
                {all ? 'Collapse all' : 'Expand all'}
              </button>
            )}
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            {log.length} versions, {log.reduce((n, v) => n + allItems(v).length, 0)} changes since the first board.
          </p>
          {grouped ? (
            <>
              {top && <Featured v={top} current={top.version === current} currentLabel={currentLabel} onTour={onTour} />}
              {rest.map(row)}
              {groups.map((g) => (
                <VersionGroup key={g.id} group={g} open={open.has(g.id)} onToggle={() => toggle(g.id)}>
                  {g.versions.map(row)}
                </VersionGroup>
              ))}
            </>
          ) : (
            log.map(row)
          )}
        </div>
      </div>
    </Overlay>
  );
}

// Shown once after updating: what changed since the version this device last saw.
export function WhatsNew({ versions, onClose, onFullLog, onRequest }) {
  useEscape(onClose);
  const latest = versions[0];
  // Focus Got it (Enter closes) without scrolling the list to the bottom.
  const gotIt = useRef(null);
  useEffect(() => gotIt.current?.focus({ preventScroll: true }), []);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog whats-new" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="new-title">
          <div className="whats-new-badge">v{latest.version}</div>
          <h2 id="new-title">{latest.named ? latest.title : `What’s new in version ${latest.version}`}</h2>
          {versions.map((v) => (
            <div key={v.version} className="whats-new-version">
              {versions.length > 1 && (
                <h3>
                  v{v.version} · {v.title}
                </h3>
              )}
              {versions.length === 1 && <p className="muted">{v.named ? 'What’s new' : v.title}</p>}
              <Items v={v} />
            </div>
          ))}
          {onRequest && (
            <div className="whats-new-idea">
              <h3>What should we add next?</h3>
              <RequestBox onSend={onRequest} />
            </div>
          )}
          <div className="row gap">
            <button className="btn" onClick={onFullLog}>
              Full version log
            </button>
            <span className="spacer" />
            <button className="btn primary" onClick={onClose} ref={gotIt}>
              Got it
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
