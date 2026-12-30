import { useEffect } from 'react';

// Keeps the screen on while `on` (the Wake Lock API, where the browser has
// it; the lock drops when the app is hidden, so it's asked for again on return).
export function useWakeLock(on) {
  useEffect(() => {
    if (!on || typeof navigator === 'undefined' || !navigator.wakeLock?.request) return;
    let lock = null;
    let alive = true;
    const ask = () =>
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (alive) lock = l;
          else l.release().catch(() => {});
        },
        () => {},
      );
    ask();
    const back = () => document.visibilityState === 'visible' && alive && ask();
    document.addEventListener('visibilitychange', back);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', back);
      lock?.release().catch(() => {});
    };
  }, [on]);
}
