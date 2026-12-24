import { useEffect, useRef } from 'react';
import { CloseIcon, Overlay } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { useEscape } from '../util.js';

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
// ([{ id, label, icon, color, onOpen }], like Season Wrapped while it's open).
export function MoreSheet({ views, view, setView, badges = {}, live = {}, onClose, four = false, onEditTabs, extra = [] }) {
  if (four) return <MoreGrid views={views} view={view} setView={setView} badges={badges} live={live} onClose={onClose} onEditTabs={onEditTabs} extra={extra} />;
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
// three groups. Team is the everyday team work (what you build, track and
// who's on it), Compete is everything for events and judges, and Fun is the
// rest (Market, Learn and anything new). Each group keeps your order from
// Edit tabs; a tab you moved into the bar isn't repeated here.
const MORE_GROUPS = [
  ['team', 'Team', ['board', 'table', 'chat', 'shifts', 'lablog', 'milestones', 'checklists', 'team', 'robot', 'parts', 'wishlist', 'resources']],
  ['compete', 'Compete', ['runs', 'scout', 'judging', 'outreach']],
  ['fun', 'Fun', ['arcade', 'market', 'learn']],
];
// Each tab's tile color (the white icon on each passes 4.5:1).
const TILE_COLORS = {
  board: '#2563eb', table: '#2563eb', chat: '#4f46e5', shifts: '#0f766e', milestones: '#c2410c', checklists: '#15803d', team: '#7c3aed',
  robot: '#475569', parts: '#b45309', wishlist: '#db2777', resources: '#0369a1', runs: '#1d4ed8', scout: '#0e7490', judging: '#a16207',
  outreach: '#be185d', market: '#9a6b00', learn: '#6d28d9', today: '#14284b', arcade: '#86198f',
  lablog: '#155e75',
};
export const moreGroups = (ids) => {
  const known = new Set(MORE_GROUPS.flatMap((g) => g[2]));
  return MORE_GROUPS.map(([key, title, list]) => [key, title, ids.filter((id) => (key === 'fun' ? list.includes(id) || !known.has(id) : list.includes(id)))]).filter((g) => g[2].length);
};

function MoreGrid({ views, view, setView, badges, live = {}, onClose, onEditTabs, extra = [] }) {
  const rest = views.slice(PHONE_MAIN_COUNT);
  const label = Object.fromEntries(rest.map(([id, l]) => [id, tabLabel(id, l)]));
  const groups = moreGroups(rest.map(([id]) => id));
  if (extra.length && !groups.some((g) => g[0] === 'fun')) groups.push(['fun', 'Fun', []]);
  return (
    <Sheet title="More" onClose={onClose} className="more4">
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
                  <span className="more4-icon" style={{ background: x.color || '#475569' }}>
                    <Icon name={x.icon || 'more'} size={24} />
                  </span>
                  <span className="more4-label">{x.label}</span>
                </button>
              ))}
            {ids.map((id) => (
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
                <span className="more4-icon" style={{ background: TILE_COLORS[id] || '#475569' }}>
                  <Icon name={TAB_ICONS[id] || 'more'} size={24} />
                  {badges[id] ? <span className="more4-badge">{badges[id] > 99 ? '99+' : badges[id]}</span> : live?.[id] ? <LiveDot className="more4-live" /> : null}
                </span>
                <span className="more4-label">{label[id]}</span>
              </button>
            ))}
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
