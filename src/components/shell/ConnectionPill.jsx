import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isSimulatedOffline, simulateOffline, syncParts, useNeedsConnection, useSync } from '../../connection.js';
import { Icon } from './icons.jsx';
import { useMedia } from '../../util.js';

// Offline: a small label beside the page title (it was a floating pill that
// covered what was under it, like the Lab log's Export button). It shows only
// after a few seconds without a connection (connection.js), and just goes
// when the app is back online. Tapping it says what's waiting to save.
// Reading still works offline and changes wait on the device, so it's calm.
// compact: the icon alone (the folded sidebar).
export function OfflineTag({ compact = false }) {
  const sync = useSync();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const off = sync.status === 'offline';
  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  useEffect(() => {
    if (!off) setOpen(false);
  }, [off]);
  if (sync.status !== 'offline') return null;
  const [, more] = syncParts(sync);
  return (
    <span className={`offline-tag-wrap${compact ? ' compact' : ''}`} ref={box}>
      <button
        type="button"
        className="offline-tag"
        aria-expanded={open}
        aria-label={`Offline: ${more}`}
        title={compact ? `Offline · ${more}` : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        <Icon name="cloudOff" size={compact ? 16 : 13} />
        {!compact && <span className="offline-tag-word">Offline</span>}
        {compact && sync.pending > 0 && <span className="offline-tag-count">{sync.pending > 99 ? '99+' : sync.pending}</span>}
      </button>
      {open && (
        <span className="offline-tag-note" role="status">
          <b>{more[0].toUpperCase() + more.slice(1)}.</b>
          <span>Reading still works, and changes wait on this device until then.</span>
        </span>
      )}
    </span>
  );
}

// iPad and computer: the label goes beside the page's own title, drawn by
// the page as part of its title (PageTitle). On a page without one (Today,
// Chat) it stays in the sidebar (OfflineTitleTag). It's drawn by React like
// the rest of the title: it was once put inside the title from outside, and
// when a title's words changed (Roster to Robot) React wiped it out, then
// fell over taking it away (a white screen).
// Phone: the page titles are in the phone's top bar, which draws its own.
const shown = new Set();
const listeners = new Set();
const tell = () => listeners.forEach((f) => f());
const listen = (f) => (listeners.add(f), () => listeners.delete(f));
const hasTitle = () => shown.size > 0;
const PHONE = '(max-width: 760px)';

export function PageTitle({ children, ...props }) {
  const phone = useMedia(PHONE);
  useLayoutEffect(() => {
    if (phone) return;
    const me = {};
    shown.add(me);
    tell();
    return () => {
      shown.delete(me);
      tell();
    };
  }, [phone]);
  return (
    <h1 {...props}>
      {children}
      {!phone && <OfflineTag />}
    </h1>
  );
}

// The sidebar's label: only when the page shows no title of its own.
export function OfflineTitleTag({ compact = false }) {
  const titled = useSyncExternalStore(listen, hasTitle, hasTitle);
  return titled ? null : <OfflineTag compact={compact} />;
}

// Demo mode: pretend there's no connection (the demo banner), to show and
// test how the app works offline. Also ?demo&offline.
export function DemoOfflineSwitch() {
  const off = useNeedsConnection();
  return (
    <button className="demo-offline" aria-pressed={off} onClick={() => simulateOffline(!isSimulatedOffline())}>
      {off ? 'Go back online' : 'Pretend to be offline'}
    </button>
  );
}
