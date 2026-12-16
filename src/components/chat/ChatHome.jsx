// 4.0 chat home: one list of conversations, like a phone's messages app. A
// "Search all chats" bar; rows with a picture, the name, the last message, its
// time, and a dot for unread or an @ when someone mentioned you; mentions and
// unread first, then the most recent. #arcade folds into one row, #lab-log is
// a bot row that never counts as unread (with 4.0's Lab log page, a Lab log
// row that opens the page instead), and channels nobody has posted in
// lately fold under "Quiet channels". Press and hold a row (or right-click
// it) to mute, fold or hide it, for you only.
// Phones show it as the Chat page (a conversation opens over it); iPads and
// computers show it as a column beside the open conversation.
import { useMemo, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { Avatar, usePeople } from '../common.jsx';
import { SUBTEAM_COLORS } from '../../config.js';
import { sentByMe } from '../../people.js';
import { useDraftKeys } from '../../drafts.js';
import { Sheet } from '../PhoneChrome.jsx';
import { chatList, foldedNew, prefOf, previewOf, senderOf } from '../../../functions/shared/chatList.js';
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
export function ConvPic({ conv, actor, size = 44 }) {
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
    <div className={`c4-row${current ? ' on' : ''}${loud ? ' loud' : ''}${row.muted ? ' muted' : ''}`} {...press}>
      <button type="button" className="c4-row-main" onClick={(e) => onOpen(conv.key, e)} aria-label={[name, status, who && text ? `${who}: ${text}` : text].filter(Boolean).join(', ')}>
        <ConvPic conv={conv} actor={actor} />
        <span className="c4-row-text">
          <span className="c4-row-top">
            <b className="c4-name">{name}</b>
            <span className="c4-time">{listTime(row.at)}</span>
          </span>
          <span className="c4-last">
            {draft ? (
              <>
                <span className="c4-draft">Draft</span> {text && '·'}{' '}
              </>
            ) : null}
            {who && text ? <b>{who}: </b> : null}
            {text || (conv.topic ? conv.topic : conv.kind === 'dm' ? 'No messages yet' : 'Nothing here yet')}
          </span>
        </span>
        <span className="c4-badge" aria-hidden="true">
          {row.pings > 0 ? <span className="c4-at">@</span> : loud ? <span className="c4-dot" /> : row.muted ? <Icon name="bellOff" size={15} /> : null}
        </span>
      </button>
      {/* For keyboards and screen readers: the same menu as holding the row. */}
      <button type="button" className="sr-only" onClick={() => onMenu(row)}>
        Options for {name}
      </button>
    </div>
  );
}

// A folded group: #arcade, #lab-log, Quiet channels, Hidden, Team messages.
function FoldRow({ icon, title, note, count, open, onClick, expands = false, current, onMenu }) {
  const press = usePress({ onHold: onMenu, on: !!onMenu });
  return (
    <div className={`c4-fold${current ? ' on' : ''}`} {...press}>
      <button type="button" className="c4-fold-main" onClick={onClick} aria-expanded={expands ? open : undefined}>
        <span className="c4-fold-icon" aria-hidden="true">
          {icon}
        </span>
        <span className="c4-fold-text">
          <b>{title}</b>
          {note && <span className="c4-fold-note"> · {note}</span>}
        </span>
        {count > 0 && <span className="c4-fold-count">{count} new</span>}
        <Icon name={expands ? (open ? 'chevronUp' : 'chevronDown') : 'chevron'} size={16} />
      </button>
      {onMenu && (
        <button type="button" className="sr-only" onClick={onMenu}>
          Options for {title}
        </button>
      )}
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
  onChannelSettings, // team management: (channel) → its settings
  isManager,
  onToast, // ({ text, action }) → the app's toast at the bottom, for Undo
  // 4.0's Arcade (arcade/ArcadePage.jsx): #arcade's row opens it instead, with
  // the Lounge's new messages and the games waiting on you. null: #arcade as before.
  arcade = null, // { count, onOpen }
  // 4.0's Lab log page (lablog/LabLogPage.jsx): #lab-log's row opens it
  // instead, with new comments for you. null: #lab-log as before.
  labLog = null, // { count, onOpen }
}) {
  const drafts = useDraftKeys();
  const [openQuiet, setOpenQuiet] = useState(false);
  const [openHidden, setOpenHidden] = useState(false);
  const [openTeam, setOpenTeam] = useState(false);
  const [menu, setMenu] = useState(null); // a row
  const list = useMemo(() => chatList([...convs.channels, ...convs.dms], { unread, last, prefs }), [convs, unread, last, prefs]);
  const open = (key) => {
    const conv = [...convs.channels, ...convs.dms].find((c) => c.key === key);
    const canPost = !conv || (conv.kind === 'dm' ? conv.mine : !(conv.private && !conv.mine) && (!conv.announce || isManager));
    onOpen(key, { focus: canPost });
  };
  const rowOf = (r) => <Row key={r.key} row={r} actor={actor} current={current === r.key} draft={drafts.has(r.key) && current !== r.key} onOpen={open} onMenu={setMenu} />;
  const team = isManager ? [...convs.teamPrivate, ...convs.teamDms] : [];
  const quietNew = foldedNew(list.quiet);
  const level = menu ? levelOf(menu.conv).value : '';
  const auto = menu && !menu.pref && list.quiet.some((r) => r.key === menu.key);
  const closeMenu = () => setMenu(null);
  // Every change from the hold menu can be undone from the toast.
  const undoable = (text, undo) => onToast?.({ text, action: { label: 'Undo', run: undo } });
  const changeLevel = (conv, to) => {
    const was = levelOf(conv).value;
    setLevel(conv, to);
    undoable(to === 'none' ? `Muted ${nameOf(conv)}` : `Unmuted ${nameOf(conv)}`, () => setLevel(conv, was));
  };
  const changePref = (conv, to) => {
    const was = prefOf(prefs, conv.key);
    setPref(conv.key, to);
    const text = { fold: `Folded ${nameOf(conv)} into Quiet channels`, hide: `Hid ${nameOf(conv)}`, keep: `Keeping ${nameOf(conv)} in the list` }[to] || `${nameOf(conv)} is back in the list`;
    undoable(text, () => setPref(conv.key, was));
  };

  return (
    <section className="c4-home" aria-label="Chats">
      <div className="c4-home-head">
        <h2 className="c4-home-title">Chats</h2>
        <span className="spacer" />
        {onNewChannel ? (
          <button type="button" className="btn c4-head-btn" onClick={onNewChannel} aria-label={chanWaiting ? `New channel (${chanWaiting} requests waiting)` : 'New channel'}>
            <Icon name="plus" size={16} /> <span className="c4-btn-label">Channel</span>
            {chanWaiting > 0 && <span className="sb-add-badge mono">{chanWaiting}</span>}
          </button>
        ) : (
          onRequestChannel && (
            <button type="button" className="btn c4-head-btn" onClick={onRequestChannel} aria-label="Request a channel">
              <Icon name="plus" size={16} /> <span className="c4-btn-label">Channel</span>
            </button>
          )
        )}
        {onNewDm && (
          <button type="button" className="btn c4-head-btn" onClick={onNewDm} aria-label="New message">
            <Icon name="edit" size={16} /> <span className="c4-btn-label">New</span>
          </button>
        )}
      </div>
      {onSearch && (
        <button type="button" className="c4-search" onClick={onSearch}>
          <Icon name="search" size={18} /> <span>Search all chats</span>
        </button>
      )}
      <div className="c4-rows" data-tour="chat-list">
        {list.main.map(rowOf)}
        {list.arcade && arcade && (
          <FoldRow
            icon={<Icon name="arcade" size={18} />}
            title="Arcade"
            note="games, coins and the Lounge"
            count={list.arcade.muted ? 0 : arcade.count}
            onClick={arcade.onOpen}
            onMenu={() => setMenu(list.arcade)}
          />
        )}
        {list.arcade && !arcade && (
          <FoldRow
            icon="🎲"
            title="#arcade"
            note="games and casino"
            count={list.arcade.muted ? 0 : list.arcade.count}
            current={current === 'arcade'}
            onClick={(e) => open('arcade', e)}
            onMenu={() => setMenu(list.arcade)}
          />
        )}
        {list.labLog && labLog && (
          <FoldRow
            icon={<Icon name="lablog" size={18} />}
            title="Lab log"
            note="everyone’s logs, with reactions and comments"
            count={list.labLog.muted ? 0 : labLog.count}
            onClick={labLog.onOpen}
            onMenu={() => setMenu(list.labLog)}
          />
        )}
        {list.labLog && !labLog && (
          <FoldRow
            icon="🤖"
            title="#lab-log"
            note="Trotbot’s daily log, never unread"
            count={list.labLog.muted ? 0 : list.labLog.count}
            current={current === 'lab-log'}
            onClick={(e) => open('lab-log', e)}
            onMenu={() => setMenu(list.labLog)}
          />
        )}
        {list.quiet.length > 0 && (
          <FoldRow icon={<Icon name="bellOff" size={18} />} title={`Quiet channels (${list.quiet.length})`} count={quietNew} expands open={openQuiet} onClick={() => setOpenQuiet(!openQuiet)} />
        )}
        {openQuiet && <div className="c4-sub">{list.quiet.map(rowOf)}</div>}
        {list.hidden.length > 0 && (
          <FoldRow icon={<Icon name="eyeOff" size={18} />} title={`Hidden (${list.hidden.length})`} expands open={openHidden} onClick={() => setOpenHidden(!openHidden)} />
        )}
        {openHidden && <div className="c4-sub">{list.hidden.map(rowOf)}</div>}
        {team.length > 0 && (
          <FoldRow icon={<Icon name="lock" size={18} />} title={`Team messages (${team.length})`} note="view only" expands open={openTeam} onClick={() => setOpenTeam(!openTeam)} />
        )}
        {openTeam && (
          <div className="c4-sub">
            {team.map((c) => rowOf({ key: c.key, conv: c, count: 0, pings: 0, muted: false, at: c.lastAt || 0, last: last[c.key] || null, pref: '' }))}
          </div>
        )}
        {!list.main.length && !list.arcade && !list.labLog && !list.quiet.length && <p className="muted small c4-empty">No chats yet.</p>}
      </div>
      <p className="muted tiny c4-tip">Press and hold a chat to mute, fold or hide it. Only you see the change.</p>

      {menu && (
        <Sheet title={nameOf(menu.conv)} onClose={closeMenu} className="c4-menu">
          <div className="more-list">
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
                <span className="muted small">{level === 'none' ? 'Notifications back on' : 'No notifications or unread dot'}</span>
              </button>
            )}
            {menu.pref === 'fold' || auto ? (
              <button
                type="button"
                className="more-row"
                onClick={() => {
                  changePref(menu.conv, auto ? 'keep' : '');
                  closeMenu();
                }}
              >
                <Icon name="chevronUp" size={20} />
                <span className="grow">Keep in the list</span>
              </button>
            ) : (
              menu.pref !== 'hide' &&
              !['arcade', 'lab-log'].includes(menu.key) &&
              !menu.conv.announce && (
                <button
                  type="button"
                  className="more-row"
                  onClick={() => {
                    changePref(menu.conv, 'fold');
                    closeMenu();
                  }}
                >
                  <Icon name="chevronDown" size={20} />
                  <span className="grow">Fold into Quiet channels</span>
                </button>
              )
            )}
            {/* Announcements always stay at the top (chatList.js), so they can't be hidden. */}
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
                <span className="grow">{menu.pref === 'hide' ? 'Show in the list' : 'Hide'}</span>
                {menu.pref !== 'hide' && <span className="muted small">A mention still shows</span>}
              </button>
            )}
            {onChannelSettings && menu.conv.kind !== 'dm' && (
              <button
                type="button"
                className="more-row"
                onClick={() => {
                  closeMenu();
                  onChannelSettings(menu.conv);
                }}
              >
                <Icon name="gear" size={20} />
                <span className="grow">Channel settings</span>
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
        current=""
        onSearch={searchOn ? () => setSearch(true) : null}
        onNewDm={dmsOn ? () => setDialog({ type: 'dm' }) : null}
        onNewChannel={isManager ? () => setDialog({ type: 'channel' }) : null}
        onRequestChannel={isManager ? null : onRequestChannel}
        onChannelSettings={isManager ? (c) => setDialog({ type: 'channel', channel: c }) : null}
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
