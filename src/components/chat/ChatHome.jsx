// 4.0 chat home: one list of conversations, like a phone's messages app.
// Search and one New button; rows with a picture, the name, the last message,
// its time, and a dot for unread or an @ when someone mentioned you. The ones
// you pinned are big circles at the top (Pin), three to a row; below them
// mentions and unread come first, then the most recent.
// Chats with nothing new for a month fold into one Older row. #arcade and
// #lab-log have pages of their own, so they have no row. Press and hold a row
// (or right-click it) to pin, mute or hide it, for you only.
// Phones show it as the Chat page (a conversation opens over it); iPads and
// computers show it as a column beside the open conversation.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { WhenSure } from '../Waiting.jsx';
import { Avatar, usePeople } from '../common.jsx';
import { SUBTEAM_COLORS } from '../../config.js';
import { reducedMotion } from '../../util.js';
import { sentByMe } from '../../people.js';
import { useDraftKeys } from '../../drafts.js';
import { Sheet } from '../PhoneChrome.jsx';
import { RowMenu } from '../shell/RowMenu.jsx';
import { chatList, foldedNew, prefOf, previewOf, senderOf, splitPins } from '../../../functions/shared/chatList.js';
import { usePress } from './gestures.js';
import { SearchPanel } from './Panels.jsx';
import ChatDialogs from './ChatDialogs.jsx';
import './chat4.css';

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
// "3:39 PM" today, "Yesterday", "Sat" this week, else "Dec 3".
export function listTime(at, now = Date.now()) {
  if (!at) return '';
  const d = new Date(at);
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return TIME.format(d);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  if (now - at < 6 * 86400000) return WEEKDAY.format(d);
  return DATE.format(d);
}

export const nameOf = (c) => (c.kind === 'dm' ? c.short : `#${c.name}`);
const defaultLevel = (c) => (c.kind === 'dm' || c.announce ? 'all' : 'mentions');

// A conversation's picture: the person for a DM, else a colored circle.
export function ConvPic({ conv, actor, size = 42 }) {
  if (conv.kind === 'dm') {
    const others = conv.people.filter((n) => n !== actor.name);
    if (others.length === 1) return <Avatar name={others[0]} size={size} showOnline />;
    return (
      <span className="c4-pic" style={{ width: size, height: size }} aria-hidden="true">
        <Icon name="team" size={size * 0.45} />
      </span>
    );
  }
  const color = SUBTEAM_COLORS[conv.subteam] || (conv.announce ? '#334155' : 'var(--accent)');
  return (
    <span className="c4-pic" style={{ width: size, height: size, background: color }} aria-hidden="true">
      {conv.announce ? <Icon name="announce" size={size * 0.45} /> : conv.private ? <Icon name="lock" size={size * 0.42} /> : <Icon name="hash" size={size * 0.45} />}
    </span>
  );
}

// The team's own channels as a circle: what each one is about.
const PIN_ICONS = { general: 'chat', parts: 'parts', cad: 'ruler', mechanical: 'gear', assembly: 'wrench', electrical: 'bolt', programming: 'code', 'team-management': 'shield' };
const PIN_ICON_COLORS = { general: '#2563eb', parts: '#0f766e' }; // (the subteams have their own)
// For the rest, a color each (white reads on all of them) and the name's first letter.
const PIN_COLORS = ['#2563eb', '#0f766e', '#7c3aed', '#be185d', '#b45309', '#4d7c0f', '#0e7490', '#b91c1c'];
const colorOf = (key) => PIN_COLORS[[...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PIN_COLORS.length];

// The big circle: a person's picture with their decorations, a group's people
// together in one circle, or a channel's own.
function PinPic({ conv, actor, size }) {
  if (conv.kind === 'dm') {
    const others = conv.people.filter((n) => n !== actor.name);
    if (others.length < 2) return <ConvPic conv={conv} actor={actor} size={size} />;
    const shown = others.slice(0, others.length > 4 ? 3 : 4);
    const small = Math.round(size * (shown.length === 2 && others.length === 2 ? 0.46 : 0.38));
    return (
      <span className={`c4-pin-group n${Math.min(4, others.length)}`} style={{ width: size, height: size }}>
        {shown.map((n) => (
          <Avatar key={n} name={n} size={small} decoration="" />
        ))}
        {others.length > 4 && (
          <span className="c4-pin-rest" style={{ width: small, height: small, fontSize: small * 0.42 }}>
            +{others.length - 3}
          </span>
        )}
      </span>
    );
  }
  const icon = PIN_ICONS[conv.key];
  const color = SUBTEAM_COLORS[conv.subteam] || PIN_ICON_COLORS[conv.key] || colorOf(conv.key);
  return (
    <span className="c4-pin-chan" style={{ width: size, height: size, '--pin': color, fontSize: size * 0.44 }} aria-hidden="true">
      {icon ? <Icon name={icon} size={size * 0.46} /> : ([...String(conv.name || '#')].find((c) => /[\p{L}\p{N}]/u.test(c)) || '#').toUpperCase()}
      {conv.private && (
        <span className="c4-pin-lock">
          <Icon name="lock" size={14} />
        </span>
      )}
    </span>
  );
}

// A pinned chat: the circle with its name under it. A dot on the circle for
// unread, an @ for a mention, a crossed-out bell when it's muted.
function Pin({ row, actor, current, draft, size, onOpen, onMenu }) {
  const { conv } = row;
  const loud = row.pings > 0 || (row.count > 0 && !row.muted);
  const press = usePress({ onHold: () => onMenu(row) });
  const name = nameOf(conv);
  const status = row.pings > 0 ? 'mentioned you' : loud ? `${row.count} unread` : row.muted ? 'muted' : '';
  return (
    <div className={`c4-pinned${current ? ' on' : ''}${loud ? ' loud' : ''}${row.muted ? ' muted' : ''}`} data-c4key={conv.key} {...press}>
      <button type="button" className="c4-pin-main" onClick={(e) => onOpen(conv.key, e)} aria-label={[name, 'pinned', status, draft && 'draft'].filter(Boolean).join(', ')}>
        <span className="c4-pin-pic" data-c4pic style={{ width: size, height: size }}>
          <PinPic conv={conv} actor={actor} size={size} />
          {row.pings > 0 ? (
            <span className="c4-pin-mark c4-at" aria-hidden="true">@</span>
          ) : loud ? (
            <span className="c4-pin-mark c4-dot" aria-hidden="true" />
          ) : row.muted ? (
            <span className="c4-pin-mark c4-pin-muted" aria-hidden="true">
              <Icon name="bellOff" size={14} />
            </span>
          ) : null}
        </span>
        <span className="c4-pin-name">{name}</span>
        {draft && <span className="c4-draft c4-pin-draft">Draft</span>}
      </button>
      <button type="button" className="sr-only" onClick={() => onMenu(row)}>
        Options for {name}
      </button>
    </div>
  );
}

// Pinning and unpinning: the picture flies between its row and its circle and
// the rest slide over. note() just before the change, then this moves things
// from where they were once the pins (key) are different. Nothing moves with
// Reduce Motion or Animations off.
function useFly(box, key) {
  const was = useRef(null);
  const all = () => [...(box.current?.querySelectorAll('[data-c4key]') || [])].map((el) => ({ el, key: el.dataset.c4key, pin: el.matches('.c4-pinned'), pic: el.querySelector('[data-c4pic]') }));
  useLayoutEffect(() => {
    const old = was.current;
    was.current = null;
    if (!old || Date.now() - old.at > 2000 || reducedMotion()) return;
    const ease = { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' };
    for (const { el, key: k, pin, pic } of all()) {
      const from = old.places.get(k);
      if (!from || !pic) continue;
      const to = pic.getBoundingClientRect();
      const move = `translate(${from.x - to.left}px, ${from.y - to.top}px)`;
      if (from.pin !== pin) {
        pic.animate([{ transformOrigin: '0 0', transform: `${move} scale(${from.w / to.width})` }, { transformOrigin: '0 0', transform: 'none' }], ease);
        el.animate([{ zIndex: 2 }, { zIndex: 2 }], ease);
        el.querySelector('.c4-pin-name, .c4-row-text')?.animate([{ opacity: 0 }, { opacity: 1 }], ease);
      } else if (Math.abs(from.x - to.left) + Math.abs(from.y - to.top) > 1) el.animate([{ transform: move }, { transform: 'none' }], ease);
    }
  }, [key]);
  return () => {
    was.current = {
      at: Date.now(),
      places: new Map(
        all()
          .filter((x) => x.pic)
          .map((x) => {
            const r = x.pic.getBoundingClientRect();
            return [x.key, { x: r.left, y: r.top, w: r.width, pin: x.pin }];
          }),
      ),
    };
  };
}

function Row({ row, actor, current, draft, onOpen, onMenu }) {
  const people = usePeople();
  const { conv, last } = row;
  const mine = last && sentByMe(last, actor, people?.rename);
  const who = conv.kind === 'dm' && !mine ? '' : senderOf(last, mine);
  const text = previewOf(last);
  const loud = row.pings > 0 || (row.count > 0 && !row.muted);
  const press = usePress({ onHold: () => onMenu(row) });
  const name = nameOf(conv);
  const status = row.pings > 0 ? 'mentioned you' : loud ? `${row.count} unread` : row.muted ? 'muted' : '';
  return (
    <div className={`c4-row${current ? ' on' : ''}${loud ? ' loud' : ''}${row.muted ? ' muted' : ''}`} data-c4key={conv.key} {...press}>
      <button type="button" className="c4-row-main" onClick={(e) => onOpen(conv.key, e)} aria-label={[name, status, who && text ? `${who}: ${text}` : text].filter(Boolean).join(', ')}>
        <span className="c4-row-pic" data-c4pic>
          <ConvPic conv={conv} actor={actor} />
        </span>
        <span className="c4-row-text">
          <span className="c4-row-top">
            <b className="c4-name">{name}</b>
            <span className="c4-time">{listTime(row.at)}</span>
          </span>
          <span className="c4-row-line">
            <span className="c4-last">
            {draft ? (
              <>
                <span className="c4-draft">Draft</span> {text && '·'}{' '}
              </>
            ) : null}
            {who && text ? <b>{who}: </b> : null}
            {/* Its newest message isn't here yet: an empty line, not "Nothing here yet". */}
            {text || (!row.here ? '\u00a0' : conv.topic ? conv.topic : conv.kind === 'dm' ? 'No messages yet' : 'Nothing here yet')}
          </span>
          <span className="c4-badge" aria-hidden="true">
            {row.pings > 0 ? <span className="c4-at">@</span> : loud ? <span className="c4-dot" /> : row.muted ? <Icon name="bellOff" size={15} /> : null}
          </span>
          </span>
        </span>
      </button>
      {/* For keyboards and screen readers: the same menu as holding the row. */}
      <button type="button" className="sr-only" onClick={() => onMenu(row)}>
        Options for {name}
      </button>
    </div>
  );
}

// A folded group: Older, Hidden, Team messages.
function FoldRow({ icon, title, note, count, open, onClick }) {
  return (
    <div className="c4-fold">
      <button type="button" className="c4-fold-main" onClick={onClick} aria-expanded={open}>
        <span className="c4-fold-icon" aria-hidden="true">
          {icon}
        </span>
        <span className="c4-fold-text">
          <b>{title}</b>
          {note && <span className="c4-fold-note"> · {note}</span>}
        </span>
        {count > 0 && <span className="c4-fold-count">{count} new</span>}
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} />
      </button>
    </div>
  );
}

export default function ChatHome({
  convs,
  unread,
  last,
  prefs,
  setPref,
  levelOf,
  setLevel,
  actor,
  current, // the open conversation's key (highlighted beside it on iPads), or ''
  onOpen, // (key, { focus }) → open it
  onSearch,
  onNewDm, // null when DMs are off
  onNewChannel, // team management
  onRequestChannel, // everyone else (null when channel requests are off)
  chanWaiting = 0,
  isManager,
  onToast, // ({ text, action }) → the app's toast at the bottom, for Undo
  // Channels with a page of their own (Arcade, Lab log): no row here.
  pages = [],
  pinSize = 72, // the pinned circles, in px
}) {
  const drafts = useDraftKeys();
  const [openOlder, setOpenOlder] = useState(false);
  const [openHidden, setOpenHidden] = useState(false);
  const [openTeam, setOpenTeam] = useState(false);
  const [menu, setMenu] = useState(null); // a row
  const pageKeys = pages.join(' ');
  const list = useMemo(() => chatList([...convs.channels, ...convs.dms], { unread, last, prefs, pages: pageKeys ? pageKeys.split(' ') : [] }), [convs, unread, last, prefs, pageKeys]);
  const { pins, rest } = useMemo(() => splitPins(list.main), [list]);
  const box = useRef(null);
  const noteSpots = useFly(box, pins.map((r) => r.key).join(' '));
  const open = (key) => {
    const conv = [...convs.channels, ...convs.dms].find((c) => c.key === key);
    const canPost = !conv || (conv.kind === 'dm' ? conv.mine : !(conv.private && !conv.mine) && (!conv.announce || isManager));
    onOpen(key, { focus: canPost });
  };
  const rowOf = (r) => <Row key={r.key} row={r} actor={actor} current={current === r.key} draft={drafts.has(r.key) && current !== r.key} onOpen={open} onMenu={setMenu} />;
  const team = isManager ? [...convs.teamPrivate, ...convs.teamDms] : [];
  const level = menu ? levelOf(menu.conv).value : '';
  const closeMenu = () => setMenu(null);
  // Every change from the hold menu can be undone from the toast.
  const undoable = (text, undo) => onToast?.({ text, action: { label: 'Undo', run: undo } });
  const changeLevel = (conv, to) => {
    const was = levelOf(conv).value;
    setLevel(conv, to);
    undoable(to === 'none' ? `Muted ${nameOf(conv)}` : `Unmuted ${nameOf(conv)}`, () => setLevel(conv, was));
  };
  const putPref = (key, to) => {
    noteSpots();
    setPref(key, to);
  };
  const changePref = (conv, to) => {
    const was = prefOf(prefs, conv.key);
    putPref(conv.key, to);
    const text = to === 'pin' ? `Pinned ${nameOf(conv)}` : to === 'hide' ? `Hid ${nameOf(conv)}` : was === 'pin' ? `Unpinned ${nameOf(conv)}` : `${nameOf(conv)} is back in the list`;
    undoable(text, () => putPref(conv.key, was));
  };

  return (
    <section className="c4-home" aria-label="Chats">
      <div className="c4-home-head">
        <h2 className="c4-home-title">Chats</h2>
        {onSearch ? (
          <button type="button" className="c4-search" onClick={onSearch} aria-label="Search all chats">
            <Icon name="search" size={18} /> <span>Search</span>
          </button>
        ) : (
          <span className="spacer" />
        )}
        <RowMenu
          text="New"
          btnIcon="plus"
          btnClass="primary c4-new-btn"
          className="c4-new"
          badge={onNewChannel ? chanWaiting : 0}
          items={[
            onNewDm && { label: 'New message', icon: 'edit', run: onNewDm },
            onNewChannel ? { label: 'New channel', icon: 'hash', run: onNewChannel, badge: chanWaiting } : onRequestChannel && { label: 'Ask for a channel', icon: 'hash', run: onRequestChannel },
          ]}
        />
      </div>
      <div data-tour="chat-list" ref={box}>
        {pins.length > 0 && (
          <div className={`c4-pins${pins.length < 3 ? ' few' : ''}`} role="group" aria-label="Pinned chats">
            {pins.map((r) => (
              <Pin key={r.key} row={r} actor={actor} size={pinSize} current={current === r.key} draft={drafts.has(r.key) && current !== r.key} onOpen={open} onMenu={setMenu} />
            ))}
          </div>
        )}
        <div className="c4-rows">
          {rest.map(rowOf)}
          {list.older.length > 0 && (
            <FoldRow icon={<Icon name="history" size={18} />} title={`Older (${list.older.length})`} count={foldedNew(list.older)} open={openOlder} onClick={() => setOpenOlder(!openOlder)} />
          )}
          {openOlder && <div className="c4-sub">{list.older.map(rowOf)}</div>}
          {list.hidden.length > 0 && (
            <FoldRow icon={<Icon name="eyeOff" size={18} />} title={`Hidden (${list.hidden.length})`} count={foldedNew(list.hidden)} open={openHidden} onClick={() => setOpenHidden(!openHidden)} />
          )}
          {openHidden && <div className="c4-sub">{list.hidden.map(rowOf)}</div>}
          {team.length > 0 && (
            <FoldRow icon={<Icon name="lock" size={18} />} title={`Team messages (${team.length})`} note="view only" open={openTeam} onClick={() => setOpenTeam(!openTeam)} />
          )}
          {openTeam && (
            <div className="c4-sub">
              {team.map((c) => rowOf({ key: c.key, conv: c, count: 0, pings: 0, muted: false, here: c.key in last, at: c.lastAt || 0, last: last[c.key] || null, pref: '' }))}
            </div>
          )}
          {!list.main.length && !list.older.length && !list.hidden.length && (
            <p className="muted small c4-empty">
              <WhenSure of={['Channels', '?Dms']} lines={3}>
                No chats yet.
              </WhenSure>
            </p>
          )}
        </div>
      </div>
      <p className="muted tiny c4-tip">Press and hold a chat to pin, mute or hide it.</p>

      {menu && (
        <Sheet title={nameOf(menu.conv)} onClose={closeMenu} className="c4-menu">
          <div className="more-list">
            {/* Announcements always stay at the top (chatList.js), so they can't be pinned or hidden. */}
            {!menu.conv.announce && (
              <button
                type="button"
                className="more-row"
                onClick={() => {
                  changePref(menu.conv, menu.pref === 'pin' ? '' : 'pin');
                  closeMenu();
                }}
              >
                <Icon name="pin" size={20} />
                <span className="grow">{menu.pref === 'pin' ? 'Unpin' : 'Pin'}</span>
              </button>
            )}
            {(menu.conv.kind !== 'dm' || menu.conv.mine) && (
              <button
                type="button"
                className="more-row"
                onClick={() => {
                  changeLevel(menu.conv, level === 'none' ? defaultLevel(menu.conv) : 'none');
                  closeMenu();
                }}
              >
                <Icon name={level === 'none' ? 'bell' : 'bellOff'} size={20} />
                <span className="grow">{level === 'none' ? 'Unmute' : 'Mute'}</span>
              </button>
            )}
            {(!menu.conv.announce || menu.pref === 'hide') && (
              <button
                type="button"
                className="more-row"
                onClick={() => {
                  changePref(menu.conv, menu.pref === 'hide' ? '' : 'hide');
                  closeMenu();
                }}
              >
                <Icon name={menu.pref === 'hide' ? 'eye' : 'eyeOff'} size={20} />
                <span className="grow">{menu.pref === 'hide' ? 'Unhide' : 'Hide'}</span>
              </button>
            )}
          </div>
        </Sheet>
      )}
    </section>
  );
}

// A phone's Chat page with 4.0: the list, with search across every chat and
// the new message and channel dialogs, and no conversation open under it.
// onOpen(key, { focus, jumpId }).
export function ChatHomePage({ api, roster, teamEmoji, stickers, onReviewChannels, currentConv, searchOn = true, dmsOn = true, ...props }) {
  const [dialog, setDialog] = useState(null);
  const [search, setSearch] = useState(false);
  const { convs, actor, isManager, onOpen, onRequestChannel, chanWaiting } = props;
  const myConvs = useMemo(() => [...convs.channels, ...convs.dms], [convs]);
  return (
    <main className="content chat chat4 c4-page">
      <ChatHome
        {...props}
        pinSize={84}
        current=""
        onSearch={searchOn ? () => setSearch(true) : null}
        onNewDm={dmsOn ? () => setDialog({ type: 'dm' }) : null}
        onNewChannel={isManager ? () => setDialog({ type: 'channel' }) : null}
        onRequestChannel={isManager ? null : onRequestChannel}
      />
      {search && currentConv && (
        <SearchPanel
          convs={myConvs}
          current={currentConv}
          api={api}
          roster={roster}
          onOpen={(key, id) => {
            setSearch(false);
            onOpen(key, { focus: false, jumpId: id });
          }}
          onClose={() => setSearch(false)}
        />
      )}
      <ChatDialogs
        dialog={dialog}
        setDialog={setDialog}
        convs={convs}
        api={api}
        roster={roster}
        actor={actor}
        chanWaiting={chanWaiting}
        onReviewChannels={onReviewChannels}
        currentKey=""
        setCurrent={(key) => onOpen(key, { focus: false })}
        teamEmoji={teamEmoji}
        stickers={stickers}
      />
    </main>
  );
}
