import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { REQUESTS_TO } from '../config.js';
import { SHORT_NOTES } from '../keyboard.js';
import { useControls } from '../controls.js';
import { CloseIcon, Overlay } from '../components/common.jsx';
import { Icon } from '../components/shell/icons.jsx';
import { TourPreview } from '../tour/TourPreviews.jsx';
import { useEscape } from '../util.js';
import { GROUPS, topicsFor } from './topics.js';
import { BackButton, PageRow as Row, SearchBox, usePages } from './pages.jsx';
import { enoughTyped, searchTopics } from './search.js';
import '../tour/tour.css';
import './help.css';

// 4.0's Help: a search bar over a list of subjects. A subject opens as its own
// page with Back (Asher: "a separate menu every time"), so the list is always
// as you left it with nothing open in it. On that page each short topic
// (topics.js) opens in place to a small picture and a line or two, one at a time. Members without
// 4.0 have the older Help (components/Help.jsx).

// The address this app was opened from, in Help's bottom rows: a phone can have
// more than one icon for the app, from more than one address, and they look the
// same once open. Only the site itself, not what you had open. Tap to copy.
const ADDRESS = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname.replace(/index\.html$/, '')}`;
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Some Home Screen apps and older browsers: the old way, from a box off screen.
    const box = document.createElement('textarea');
    box.value = text;
    box.readOnly = true;
    box.style.cssText = 'position:fixed;top:0;left:-9999px';
    document.body.append(box);
    box.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      box.remove();
    }
  }
}
function AddressRow() {
  const [said, setSaid] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className="help-foot-row help-address"
      onClick={async () => {
        setSaid((await copy(ADDRESS)) ? 'Copied' : 'Couldn’t copy');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setSaid(''), 2000);
      }}
    >
      <span className="grow">
        <span>You’re on</span>
        <span className="muted small">{ADDRESS.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
      </span>
      <span className="muted small" aria-live="polite">
        {said || 'Tap to copy'}
      </span>
      <Icon name={said === 'Copied' ? 'check' : 'copy'} size={18} className="help-chev" />
    </button>
  );
}

// The owner's own device: how often iOS left the page short, and what was measured (keyboard.js).
// Only there when it has happened. The details go to whoever is fixing it.
function ShortRow() {
  const [said, setSaid] = useState('');
  const [list] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(SHORT_NOTES)) || [];
    } catch {
      return [];
    }
  });
  if (!list.length) return null;
  return (
    <button type="button" className="help-foot-row help-address" onClick={async () => setSaid((await copy(`Short screen: ${JSON.stringify(list)}`)) ? 'Copied' : 'Couldn’t copy')}>
      <span className="grow">
        <span>Short screen notes</span>
        <span className="muted small">{`${list.length === 1 ? 'Once' : `${list.length} times`} on this device. Only you see this.`}</span>
      </span>
      <span className="muted small" aria-live="polite">
        {said || 'Tap to copy'}
      </span>
      <Icon name={said === 'Copied' ? 'check' : 'copy'} size={18} className="help-chev" />
    </button>
  );
}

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
          {pic.odds ? (
            <span className="hp-odds">
              <i style={{ width: `${pic.odds}%` }} />
            </span>
          ) : (
            <span className="hp-big">
              <Icon name={pic.icon} size={26} />
            </span>
          )}
          <small>{pic.small}</small>
        </>
      )}
    </span>
  );
}

// Short topics, one open at a time: opening one closes the last. first: the
// first one starts open (the best thing a search found).
function Topics({ list, first = false }) {
  const [open, setOpen] = useState(first ? list[0]?.id : '');
  const box = useRef(null);
  const tapped = useRef(null); // { id, top }: where the tapped row was on screen
  // The one that closes can be above the one tapped: keep that row under the
  // finger, and show its whole answer.
  useLayoutEffect(() => {
    const was = tapped.current;
    tapped.current = null;
    const el = was && box.current?.querySelector(`[data-topic="${was.id}"]`);
    const sc = el?.closest('.help-scroll');
    if (!sc) return;
    sc.scrollTop += el.getBoundingClientRect().top - was.top;
    if (open === was.id) el.scrollIntoView({ block: 'nearest' });
  }, [open]);
  return (
    <div className="help-list" ref={box}>
      {list.map((t) => (
        <div key={t.id} className={`help-topic${open === t.id ? ' open' : ''}`} data-topic={t.id}>
          <button
            type="button"
            className="help-row"
            aria-expanded={open === t.id}
            onClick={(e) => {
              tapped.current = { id: t.id, top: e.currentTarget.parentElement.getBoundingClientRect().top };
              setOpen(open === t.id ? '' : t.id);
            }}
          >
            <Row icon={t.icon} title={t.title} />
          </button>
          {open === t.id && (
            <div className="help-body">
              <HelpPic pic={t.pic} />
              <p>{t.text}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// tour: { stops, chapters: [{ id, label, stops }], run(part), tips() }, or null.
// pages: the pages this person can open. update: the "Check for updates" row.
export default function Help4({ isManager, isOwner = false, pages, loansOn, version, update, onClose, onVersionLog, onRequests, tour = null }) {
  const controls = useControls();
  const [q, setQ] = useState('');
  // page: a subject's id, 'tour', or '' for the list. Back puts the list where
  // it was, on the row you came from.
  const nav = usePages();
  const { page, open, back, scroll } = nav;
  const { isOn, labLog } = controls;
  const topics = useMemo(() => topicsFor({ pages, isOn, manager: isManager, loansOn, labLogOn: labLog !== 'off', tour: !!tour }), [pages, isOn, isManager, loansOn, labLog, !!tour]);
  const found = useMemo(() => searchTopics(topics, q), [topics, q]);
  const typed = found.length || enoughTyped(q) ? q.trim() : '';
  const groups = GROUPS.map(([id, label, icon]) => ({ id, label, icon, list: topics.filter((t) => t.group === id) })).filter((g) => g.list.length);
  const here = page === 'tour' ? tour && { label: 'Take the tour' } : groups.find((g) => g.id === page);

  useEscape(() => (here ? back() : onClose()));
  // What a search finds starts at the top, even from far down the list.
  useLayoutEffect(() => {
    if (typed && scroll.current) scroll.current.scrollTop = 0;
  }, [typed]);

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog help help4" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="help-title">
          <div className="panel-head">
            {here && <BackButton pages={nav} to="Help" />}
            <h2 id="help-title">{here ? here.label : 'Help'}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {!here && <SearchBox value={q} onChange={setQ} placeholder="Search, like “clock in”" label="Search Help" />}
          <p className="sr-only" role="status">
            {typed && !here ? `${found.length} ${found.length === 1 ? 'topic' : 'topics'}` : ''}
          </p>
          <div className="help-scroll" ref={scroll}>
            {here ? (
              <div className="help-page" key={page}>
                {page === 'tour' ? (
                  <div className="help-tour-body">
                    <p className="muted">Right on the screen, one page at a time.</p>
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
                ) : (
                  <Topics list={here.list} />
                )}
              </div>
            ) : typed ? (
              found.length ? (
                <Topics key={typed} list={found.slice(0, 12)} first />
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
                  <button type="button" className="help-row help-group help-tour" data-page="tour" onClick={() => open('tour')}>
                    <Row icon="play" title="Take the tour" note={`${tour.stops} stops`} />
                  </button>
                )}
                {groups.map((g) => (
                  <button key={g.id} type="button" className="help-row help-group" data-page={g.id} onClick={() => open(g.id)}>
                    <Row icon={g.icon} title={g.label} note={g.list.length} />
                  </button>
                ))}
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
                  <AddressRow />
                  {isOwner && <ShortRow />}
                  {update}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}
