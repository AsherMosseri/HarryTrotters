import { useCallback, useSyncExternalStore } from 'react';

// The pets' photos (PetPhoto.jsx), each asked for once while the app is open.
// The photo's address asks the browser to check with the server on every use,
// so every opening of Pet City fetched them all again and the pets were only
// a shadow and a name meanwhile. Here a picture is loaded once and kept, and
// a pet shows as its plain drawn self until it's ready. One that fails keeps
// the drawn pet, and is asked for again when the connection is back or when a
// pet with it shows up again a while later (one bad moment isn't for good).
const load = (url, done) => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    // Ready to draw, so swapping it in doesn't blink.
    const ready = () => done(true);
    if (img.decode) img.decode().then(ready, ready);
    else ready();
  };
  img.onerror = () => done(false);
  img.src = url;
  return img; // kept: the browser reuses it for every <img> with this address
};

const AGAIN = 60000;
export function createPics(make = load, online = () => typeof navigator === 'undefined' || navigator.onLine !== false, now = Date.now) {
  const pics = new Map(); // address -> { state, img, subs, away, failed }
  const ask = (url, p) => {
    p.state = 'wait';
    p.away = false;
    p.img = make(url, (ok) => {
      p.state = ok ? 'ready' : 'bad';
      if (!ok) {
        p.img = null;
        p.away = !online();
        p.failed = now();
      }
      p.subs.forEach((fn) => fn());
    });
  };
  const get = (url) => {
    let p = pics.get(url);
    if (!p) {
      pics.set(url, (p = { subs: new Set() }));
      ask(url, p);
    }
    return p;
  };
  return {
    // 'wait', 'ready' or 'bad'.
    state: (url) => (url ? get(url).state : 'bad'),
    watch(url, fn) {
      if (!url) return () => {};
      const p = get(url);
      p.subs.add(fn);
      if (p.state === 'bad' && now() - p.failed > AGAIN) ask(url, p);
      return () => p.subs.delete(fn);
    },
    // Back online: ask again for the ones that failed without a connection.
    retry: () => pics.forEach((p, url) => p.state === 'bad' && p.away && ask(url, p)),
  };
}

const pics = createPics();
if (typeof window !== 'undefined') window.addEventListener('online', () => pics.retry());
export function usePic(url) {
  return useSyncExternalStore(
    useCallback((fn) => pics.watch(url, fn), [url]),
    () => pics.state(url),
  );
}
