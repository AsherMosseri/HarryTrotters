// The launch film, from the app's side: when it plays here (rules.js), loading
// it, and the owner's box in Controls. Small, because it's in the app's first
// load; the film itself (Film.jsx and everything under it) loads only when
// it's needed. Public builds save every file ahead of time (public/sw.js), so
// it's usually on the device before the press.
import { Component, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { chunk } from '../chunks.js';
import { cantWait, useUpdateWaiting } from '../cover.js';
import { clockFixes, onClockFixed, serverNow } from '../serverTime.js';
import { splashUp } from '../splash.js';
import { filmDue, filmOf, filmWaits } from './rules.js';

const TEST = import.meta.env.DEV || import.meta.env.VITE_FILM_TEST === '1';

// A piece that didn't come is asked for again, but never reloads the app: a
// newer version has its own screen, and the film plays after it.
let got = null;
function loadFilm() {
  got ||= chunk(() => import('./Film.jsx').then((m) => m.ready().then(() => m.default)), { tries: [800, 2500], reload: () => false }).catch((e) => {
    got = null;
    throw e;
  });
  return got;
}
// How long until it's tried again, quietly: 30 seconds, then up to 5 minutes.
const AGAIN = [30, 60, 120, 300].map((s) => s * 1000);
const LOOK_EVERY = 400;
// Broken on this device: not over and over. The next open tries again.
const MOST_FAILS = 2;

// The press is a tap, and a browser lets sound start only from one: open the
// sound in it and hand it to the film a moment later.
const TAP_LASTS = 15000;
function soundFromTap() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = C ? new C() : null;
    ctx?.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}
const letGo = (ctx) => ctx && ctx.state !== 'closed' && ctx.close().catch(() => {});

// Anything wrong in it closes it. The app under it is never touched.
class Guard extends Component {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  componentDidCatch(e) {
    this.props.onFail(e);
  }
  render() {
    return this.state.bad ? null : this.props.children;
  }
}

// doc: settings/controls. known: what the account has seen is in. here,
// account: the press last seen on this device and on the account. onSeen(at):
// it started. flow, tour, gate: the app's own first-open screens and pop-ups.
// → node, to draw; box, for ControlsPage (the owner's).
export function useFilm({ store, actor, four, doc, known, here, account, flow, tour, gate, onSeen }) {
  const film = filmOf(doc);
  const [open, setOpen] = useState(null); // { Film, at (0: only a look), ctx }
  const update = useUpdateWaiting();
  const now = useRef({});
  now.current = { film, four, preview: !!actor.preview, known, here, account, flow, tour, gate, update, onSeen };
  const tap = useRef(null); // { ctx, at }
  const fails = useRef(0);
  const [failed, setFailed] = useState(0);

  const takeTap = () => {
    const t = tap.current;
    tap.current = null;
    if (t && Date.now() - t.at < TAP_LASTS) return t.ctx;
    letGo(t?.ctx);
    return null;
  };
  // A clock that's days ahead would miss it: looked at again once that's known.
  useSyncExternalStore(onClockFixed, clockFixes, clockFixes);
  const due = filmDue({ ...now.current, now: serverNow() });
  const at = film?.at || 0;
  useEffect(() => {
    if (!due || open || fails.current >= MOST_FAILS) return undefined;
    let on = true;
    let wake = null;
    // Waits, or until the app is back on screen or online.
    const nap = (ms) =>
      new Promise((r) => {
        const t = setTimeout(r, ms);
        wake = () => (clearTimeout(t), r());
      });
    const back = () => wake?.();
    (async () => {
      let Film = null;
      for (let miss = 0; on && !Film; miss++) {
        try {
          Film = await loadFilm();
        } catch (e) {
          console.warn('film', e);
          if (on) await nap(AGAIN[Math.min(miss, AGAIN.length - 1)]);
        }
      }
      while (on) {
        const n = now.current;
        if (!filmDue({ ...n, now: serverNow() })) return;
        if (!filmWaits({ ...n, splash: splashUp(), hidden: document.hidden, busy: cantWait() })) return setOpen({ Film, at: n.film.at, ctx: takeTap() });
        await nap(LOOK_EVERY);
      }
    })();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      on = false;
      back();
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [due, at, open, failed]);

  const close = useCallback(() => setOpen(null), []);
  // The sound it was given, if it never got to use it.
  const ctx = open?.ctx || null;
  const inUse = useRef(null);
  useEffect(() => {
    inUse.current = ctx;
    return () => {
      inUse.current = null;
      setTimeout(() => inUse.current !== ctx && letGo(ctx), 1000);
    };
  }, [ctx]);
  useEffect(
    () => () => {
      letGo(tap.current?.ctx);
      tap.current = null;
    },
    [],
  );

  const seen = () => open?.at && now.current.onSeen(open.at);
  const node = open && (
    <Guard
      onFail={(e) => {
        console.warn('film', e);
        fails.current++;
        setFailed((n) => n + 1);
        close();
      }}
    >
      <open.Film
        ctx={open.ctx}
        onStart={seen}
        onClose={() => {
          seen();
          close();
        }}
        onFail={(e) => {
          console.warn('film', e);
          fails.current++;
          setFailed((n) => n + 1);
          close();
        }}
      />
    </Guard>
  );

  const play = async (on) => {
    if (on) {
      letGo(tap.current?.ctx);
      tap.current = { ctx: soundFromTap(), at: Date.now() };
    }
    try {
      await store.setFilm(on, actor);
      return { ok: true };
    } catch (e) {
      if (on) {
        letGo(tap.current?.ctx);
        tap.current = null;
      }
      console.warn('film', e);
      return { error: e?.code === 'offline' ? e.message : '' };
    }
  };
  const watch = async () => {
    const sound = soundFromTap();
    try {
      const Film = await loadFilm();
      setOpen({ Film, at: 0, ctx: sound });
      return { ok: true };
    } catch (e) {
      letGo(sound);
      console.warn('film', e);
      return { error: 'It didn’t load. Check your connection and try again.' };
    }
  };
  const showNow = TEST && new URLSearchParams(location.search).has('film');
  useEffect(() => {
    if (showNow) loadFilm().then((Film) => setOpen({ Film, at: 0, ctx: null }));
  }, [showNow]);

  return { node, box: { play, watch, warm: () => void loadFilm().catch(() => {}) } };
}
