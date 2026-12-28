import { useMemo, useState } from 'react';
import { REQUESTS_TO } from '../config.js';
import { useControls } from '../controls.js';
import { CloseIcon, Overlay } from '../components/common.jsx';
import { Icon } from '../components/shell/icons.jsx';
import { TourPreview } from '../tour/TourPreviews.jsx';
import { useEscape } from '../util.js';
import { GROUPS, topicsFor } from './topics.js';
import { enoughTyped, searchTopics } from './search.js';
import '../tour/tour.css';
import './help.css';

// 4.0's Help: a search bar, then short topics (topics.js) folded by subject.
// Each opens with a tap to a small picture and a line or two. Members without
// 4.0 have the older Help (components/Help.jsx).

const Chip = ({ item }) => {
  const [icon, label] = Array.isArray(item) ? item : ['', item];
  return (
    <i className="hp-chip">
      {icon && <Icon name={icon} size={15} />}
      {label}
    </i>
  );
};
function HelpPic({ pic }) {
  if (typeof pic === 'string') return <TourPreview id={pic} />;
  const steps = Array.isArray(pic) ? pic : null;
  const chips = steps || pic.row;
  return (
    <span className={`hp${chips ? '' : ' hp-center'}`} aria-hidden="true">
      {chips ? (
        chips.map((c, i) => (
          <span key={i} className="hp-step">
            <Chip item={c} />
            {steps && i < steps.length - 1 && <Icon name="chevron" size={14} className="hp-then" />}
          </span>
        ))
      ) : (
        <>
          <span className="hp-big">{pic.big}</span>
          <small>{pic.small}</small>
        </>
      )}
    </span>
  );
}

const Row = ({ icon, title, note }) => (
  <>
    <span className="help-ic" aria-hidden="true">
      <Icon name={icon} size={18} />
    </span>
    <span className="grow">{title}</span>
    {note != null && <span className="muted small">{note}</span>}
    <Icon name="chevron" size={18} className="help-chev" />
  </>
);

// open: the first thing a search finds starts open.
function Topic({ t, open = false }) {
  return (
    <details className="help-topic" open={open}>
      <summary>
        <Row icon={t.icon} title={t.title} />
      </summary>
      <div className="help-body">
        <HelpPic pic={t.pic} />
        <p>{t.text}</p>
      </div>
    </details>
  );
}

// tour: { stops, chapters: [{ id, label, stops }], run(part), tips() }, or null.
// pages: the pages this person can open. update: the "Check for updates" row.
export default function Help4({ isManager, pages, loansOn, version, update, onClose, onVersionLog, onRequests, tour = null }) {
  const controls = useControls();
  useEscape(onClose);
  const [q, setQ] = useState('');
  const { isOn, labLog } = controls;
  const topics = useMemo(() => topicsFor({ pages, isOn, manager: isManager, loansOn, labLogOn: labLog !== 'off' }), [pages, isOn, isManager, loansOn, labLog]);
  const found = useMemo(() => searchTopics(topics, q), [topics, q]);
  const typed = found.length || enoughTyped(q) ? q.trim() : '';
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog help help4" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="help-title">
          <div className="panel-head">
            <h2 id="help-title">Help</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <label className="help-search">
            <Icon name="search" size={18} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, like “clock in”" aria-label="Search Help" enterKeyHint="search" autoComplete="off" />
          </label>
          <p className="sr-only" role="status">
            {typed ? `${found.length} ${found.length === 1 ? 'topic' : 'topics'}` : ''}
          </p>
          {typed ? (
            found.length ? (
              <div className="help-list" key={typed}>
                {found.slice(0, 12).map((t, i) => (
                  <Topic key={t.id} t={t} open={i === 0} />
                ))}
              </div>
            ) : (
              <div className="help-none">
                <b>No help for “{typed}”</b>
                <span className="muted">Try another word{isOn('requests') ? `, or ask ${REQUESTS_TO.split(' ')[0]}` : ''}.</span>
                <span className="help-none-btns">
                  <button className="btn" onClick={() => setQ('')}>
                    See every topic
                  </button>
                  {isOn('requests') && (
                    <button className="btn" onClick={onRequests}>
                      Send feedback
                    </button>
                  )}
                </span>
              </div>
            )
          ) : (
            <>
              {tour && (
                <details className="help-group help-tour">
                  <summary>
                    <Row icon="play" title="Take the tour" note={`${tour.stops} stops`} />
                  </summary>
                  <div className="help-tour-body">
                    <p className="muted small">Right on the screen, one page at a time.</p>
                    <div className="help-chapters">
                      {tour.chapters.map((c) => (
                        <button key={c.id} type="button" className="btn" onClick={() => tour.run(c.id)}>
                          {c.label} <span className="muted small">{c.stops}</span>
                        </button>
                      ))}
                      <button type="button" className="btn" onClick={() => tour.run('all')}>
                        All of it
                      </button>
                    </div>
                    <button type="button" className="link-btn small" onClick={tour.tips}>
                      Show the page tips again
                    </button>
                  </div>
                </details>
              )}
              {GROUPS.map(([id, label, icon]) => {
                const mine = topics.filter((t) => t.group === id);
                if (!mine.length) return null;
                return (
                  <details key={id} className="help-group" open={id === 'start'}>
                    <summary>
                      <Row icon={icon} title={label} note={mine.length} />
                    </summary>
                    <div className="help-list">
                      {mine.map((t) => (
                        <Topic key={t.id} t={t} />
                      ))}
                    </div>
                  </details>
                );
              })}
              <div className="help-foot">
                {isOn('requests') && (
                  <button type="button" className="help-foot-row" onClick={onRequests}>
                    <span className="grow">Feedback</span>
                    <span className="muted small">Bugs and ideas</span>
                    <Icon name="chevron" size={18} className="help-chev" />
                  </button>
                )}
                <button type="button" className="help-foot-row" onClick={onVersionLog}>
                  <span className="grow">Version log</span>
                  <span className="muted small">{version}</span>
                  <Icon name="chevron" size={18} className="help-chev" />
                </button>
                {update}
              </div>
            </>
          )}
        </div>
      </div>
    </Overlay>
  );
}
