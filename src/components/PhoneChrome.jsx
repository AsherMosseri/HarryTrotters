import { useEffect, useRef, useState } from 'react';
import { CloseIcon, Overlay } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { useEscape } from '../util.js';
import { topPages } from '../pageOpens.js';

// Phone layout pieces: the bottom tab bar, and sheets that slide up from the bottom.
export const PHONE_MAIN_COUNT = 4;
export const TAB_ICONS = {
  today: 'today',
  board: 'tasks',
  table: 'table',
  chat: 'chat',
  arcade: 'arcade',
  shifts: 'shifts',
  lablog: 'lablog',
  milestones: 'milestones',
  parts: 'parts',
  wishlist: 'wishlist',
  checklists: 'checklists',
  runs: 'runs',
  robot: 'robot',
  resources: 'resources',
  team: 'team',
  market: 'market',
  learn: 'learn',
  scout: 'scout',
  judging: 'judging',
  outreach: 'outreach',
};
// The tab bar's names where the page has a plainer one.
// (Table is a Tasks layout; it's its own tab only when Board is switched off.)
const TAB_LABELS = { board: 'Tasks', table: 'Tasks', team: 'Roster', runs: 'Match log' };
const tabLabel = (id, label) => TAB_LABELS[id] || label;

export function Sheet({ title, onClose, children, className = '' }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const dragged = useRef(false);
  useEscape(onClose);
  // Swipe down to close, like an iPhone sheet: drag the grip or the title
  // row, or pull down anywhere while the sheet is scrolled to the top.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start = null; // { x, y, grip }
    let dy = 0;
    let dragging = false;
    let last = null; // { y, at }: for the speed at release
    let speed = 0; // px/ms, downward
    const down = (e) => {
      start = null;
      if (e.touches.length !== 1) return;
      const grip = !!e.target.closest('.sheet-top');
      if (!grip && (el.scrollTop > 0 || e.target.closest('input, textarea, select, [contenteditable]'))) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, grip };
      dy = 0;
      dragging = false;
      last = { y: start.y, at: Date.now() };
      speed = 0;
    };
    const move = (e) => {
      if (!start) return;
      const d = e.touches[0].clientY - start.y;
      if (!dragging) {
        const dx = Math.abs(e.touches[0].clientX - start.x);
        // Sideways or upward (scrolling the sheet): not a close.
        if (dx > Math.abs(d) || (d < -6 && !start.grip)) return void (start = null);
        if (d < 8) return;
        dragging = true;
        dragged.current = true;
        el.style.transition = 'none';
      }
      e.preventDefault();
      const now = Date.now();
      speed = 0.6 * ((e.touches[0].clientY - last.y) / Math.max(1, now - last.at)) + 0.4 * speed;
      last = { y: e.touches[0].clientY, at: now };
      dy = Math.max(0, d);
      el.style.transform = `translateY(${dy}px)`;
    };
    const up = () => {
      if (!start) return;
      // A flick: still moving down quickly when let go.
      const fast = speed > 0.4 && Date.now() - last.at < 120;
      start = null;
      if (!dragging) return;
      dragging = false;
      setTimeout(() => (dragged.current = false), 50);
      if (dy > Math.min(140, el.offsetHeight * 0.25) || (fast && dy > 30)) {
        el.style.transition = 'transform 0.18s ease-in';
        el.style.transform = `translateY(${el.offsetHeight + 20}px)`;
        setTimeout(() => close.current(), 170);
      } else {
        el.style.transition = 'transform 0.2s ease';
        el.style.transform = '';
      }
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
    };
  }, []);
  return (
    <Overlay>
      <div className="panel-backdrop sheet-backdrop" onClick={onClose}>
        <div ref={ref} className={`sheet ${className}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
          <div className="sheet-top">
            <button className="sheet-grip-btn" aria-label="Close" onClick={() => !dragged.current && onClose()}>
              <span className="sheet-grip" />
            </button>
            <div className="sheet-head">
              <h2>{title}</h2>
              <span className="spacer" />
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                <CloseIcon />
              </button>
            </div>
          </div>
          <div className="sheet-body">{children}</div>
        </div>
      </div>
    </Overlay>
  );
}

// live: tabs with something running for you, marked with a green dot (your
// shift on Shifts: in 4.0 the top bar has no clock, so this is how a running
// shift shows from any page). { shifts: true }
const LIVE_LABELS = { shifts: 'you’re on shift' };
const LiveDot = ({ className }) => <span className={`shift-live ${className}`} aria-hidden="true" />;

export function BottomNav({ views, view, setView, badges = {}, live = {}, onMore, moreOn }) {
  // Your first four tabs (Edit tabs sets the order); the rest are under More.
  // Five or fewer all fit, so there's no More then.
  const main = views.length <= PHONE_MAIN_COUNT + 1 ? views : views.slice(0, PHONE_MAIN_COUNT);
  const inMore = !main.some(([id]) => id === view);
  // Unread chat under More still shows: a count on More itself.
  const moreBadge = views.filter((v) => !main.includes(v)).reduce((n, [id]) => n + (badges[id] || 0), 0);
  // A running shift with Shifts under More: the dot is on More.
  const moreLive = views.some((v) => !main.includes(v) && live?.[v[0]]);
  return (
    <nav className="bottom-nav" aria-label="Tabs">
      {main.map(([id, label]) => (
        <button
          key={id}
          className={view === id ? 'on' : ''}
          aria-current={view === id ? 'page' : undefined}
          aria-label={live?.[id] ? `${tabLabel(id, label)}, ${LIVE_LABELS[id] || 'running'}` : undefined}
          onClick={() => setView(id)}
        >
          <span className="bn-icon" aria-hidden="true">
            <Icon name={TAB_ICONS[id]} size={24} />
            {badges[id] ? <span className="bn-badge">{badges[id] > 99 ? '99+' : badges[id]}</span> : live?.[id] ? <LiveDot className="bn-live" /> : null}
          </span>
          <span className="bn-label">{tabLabel(id, label)}</span>
        </button>
      ))}
      {main.length < views.length && (
        <button className={inMore || moreOn ? 'on' : ''} onClick={onMore}>
          <span className="bn-icon" aria-hidden="true">
            <Icon name="more" size={24} />
            {moreBadge ? <span className="bn-badge">{moreBadge > 99 ? '99+' : moreBadge}</span> : moreLive ? <LiveDot className="bn-live" /> : null}
          </span>
          <span className="bn-label">More</span>
        </button>
      )}
    </nav>
  );
}

// extra (4.0): tiles for things that aren't tabs, at the start of Fun
// ([{ id, label, icon, onOpen }], like Season Wrapped while it's open).
// opens (4.0): how often you open each page (pageOpens.js); hide: pages that
// are a tab of another page already.
export function MoreSheet({ views, view, setView, badges = {}, live = {}, onClose, four = false, onEditTabs, extra = [], opens = null, hide = [] }) {
  if (four) return <MoreGrid opens={opens} hide={hide} views={views} view={view} setView={setView} badges={badges} live={live} onClose={onClose} onEditTabs={onEditTabs} extra={extra} />;
  return (
    <Sheet title="More" onClose={onClose}>
      <div className="more-list">
        {views.slice(PHONE_MAIN_COUNT).map(([id, label]) => (
          <button
            key={id}
            className={`more-row${view === id ? ' on' : ''}`}
            onClick={() => {
              setView(id);
              onClose();
            }}
          >
            <Icon name={TAB_ICONS[id]} size={22} />
            <span className="grow">{tabLabel(id, label)}</span>
            {live?.[id] && <LiveDot className="more-live" />}
            {badges[id] ? <span className="more-badge">{badges[id] > 99 ? '99+' : badges[id]}</span> : null}
            <Icon name="chevron" size={16} className="more-chev" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}

// 4.0's More: the tabs that aren't in the bottom bar as a grid of tiles, in
// three groups, with the four you open most in a row on top. Team is the everyday team work (what you build, track and
// who's on it), Compete is everything for events and judges, and Fun is the
// rest (Market, Learn and anything new). Each group keeps your order from
// Edit tabs; a tab you moved into the bar isn't repeated here.
const MORE_GROUPS = [
  ['team', 'Team', ['board', 'table', 'chat', 'shifts', 'lablog', 'milestones', 'checklists', 'team', 'robot', 'parts', 'wishlist', 'resources']],
  ['compete', 'Compete', ['runs', 'scout', 'judging', 'outreach']],
  ['fun', 'Fun', ['arcade', 'market', 'learn']],
];
// One color for each group (the white icon on each passes 4.5:1).
const GROUP_COLORS = { team: '#1d4ed8', compete: '#b45309', fun: '#7c3aed' };
const groupOf = (id) => MORE_GROUPS.find((g) => g[2].includes(id))?.[0] || 'fun';
export const moreGroups = (ids) => {
  const known = new Set(MORE_GROUPS.flatMap((g) => g[2]));
  return MORE_GROUPS.map(([key, title, list]) => [key, title, ids.filter((id) => (key === 'fun' ? list.includes(id) || !known.has(id) : list.includes(id)))]).filter((g) => g[2].length);
};

function MoreGrid({ views, view, setView, badges, live = {}, onClose, onEditTabs, extra = [], opens = null, hide = [] }) {
  const rest = views.slice(PHONE_MAIN_COUNT).filter(([id]) => !hide.includes(id));
  const label = Object.fromEntries(rest.map(([id, l]) => [id, tabLabel(id, l)]));
  // The row on top is worked out once, when More opens, so nothing moves under
  // your finger. A page up there isn't repeated in its group.
  const [top] = useState(() => topPages(opens, rest.map(([id]) => id)));
  const groups = moreGroups(rest.map(([id]) => id).filter((id) => !top.includes(id)));
  if (extra.length && !groups.some((g) => g[0] === 'fun')) groups.push(['fun', 'Fun', []]);
  const tile = (id) => (
    <button
      key={id}
      type="button"
      className={`more4-tile${view === id ? ' on' : ''}`}
      aria-current={view === id ? 'page' : undefined}
      aria-label={live?.[id] ? `${label[id]}, ${LIVE_LABELS[id] || 'running'}` : undefined}
      onClick={() => {
        setView(id);
        onClose();
      }}
    >
      <span className="more4-icon" style={{ background: GROUP_COLORS[groupOf(id)] }}>
        <Icon name={TAB_ICONS[id] || 'more'} size={22} />
        {badges[id] ? <span className="more4-badge">{badges[id] > 99 ? '99+' : badges[id]}</span> : live?.[id] ? <LiveDot className="more4-live" /> : null}
      </span>
      <span className="more4-label">{label[id]}</span>
    </button>
  );
  const topIds = top.filter((id) => label[id]);
  return (
    <Sheet title="More" onClose={onClose} className="more4">
      {topIds.length > 0 && (
        <section className="more4-group more4-top" aria-label="Opened most">
          <div className="more4-grid">{topIds.map(tile)}</div>
        </section>
      )}
      {groups.map(([key, title, ids]) => (
        <section key={key} className="more4-group" aria-label={title}>
          <h3 className="more4-head">{title}</h3>
          <div className="more4-grid">
            {key === 'fun' &&
              extra.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={`more4-tile more4-extra-${x.id}`}
                  onClick={() => {
                    onClose();
                    x.onOpen();
                  }}
                >
                  <span className="more4-icon" style={{ background: GROUP_COLORS.fun }}>
                    <Icon name={x.icon || 'more'} size={22} />
                  </span>
                  <span className="more4-label">{x.label}</span>
                </button>
              ))}
            {ids.map(tile)}
          </div>
        </section>
      ))}
      {onEditTabs && (
        <button type="button" className="more4-edit" onClick={onEditTabs}>
          <Icon name="edit" size={16} /> Edit tabs
        </button>
      )}
    </Sheet>
  );
}
