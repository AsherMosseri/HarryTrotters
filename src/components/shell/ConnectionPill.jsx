import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isSimulatedOffline, simulateOffline, syncParts, useNeedsConnection, useSync } from '../../connection.js';
import { Icon } from './icons.jsx';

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

// iPad and computer: the label goes beside the page's own title (each page
// draws its own); on a page without one (Today, Tasks, Chat) it stays where
// it's drawn, in the sidebar.
const TITLE = '.app-scroll h1:not(.phone-title)';
export function OfflineTitleTag({ view, compact = false }) {
  const { status } = useSync();
  const [title, setTitle] = useState(null);
  useLayoutEffect(() => {
    if (status !== 'offline') return setTitle(null);
    const find = () => {
      const h = [...document.querySelectorAll(TITLE)].find((el) => el.offsetParent) || null;
      setTitle((t) => (t === h ? t : h));
    };
    find();
    // A page draws its title a moment after it opens.
    const watch = new MutationObserver(find);
    watch.observe(document.querySelector('.app') || document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [status, view]);
  if (status !== 'offline') return null;
  if (title?.isConnected) return createPortal(<OfflineTag />, title);
  return <OfflineTag compact={compact} />;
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
