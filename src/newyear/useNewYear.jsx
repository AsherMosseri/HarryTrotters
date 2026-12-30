// New Year's, from the app's side: watching for the day, loading the show and
// waiting for a good moment. Small, because it's in the app's first load; the
// show itself loads on its own. Not part of 4.0: everyone gets it.
import { Component, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { chunk } from '../chunks.js';
import { appCovered, cantWait, useUpdateWaiting } from '../cover.js';
import { filmWaits } from '../film/rules.js';
import { clockChecked, clockFixes, onClockFixed, serverNow } from '../serverTime.js';
import { splashUp } from '../splash.js';
import { newYearDue, newYearOn, untilTurn } from './rules.js';

const load = () => chunk(() => import('./NewYear.jsx'), { tries: [800, 2500], reload: () => false }).then((m) => m.default);
const TWO_DAYS = 48 * 60 * 60 * 1000;
const LONGEST_NAP = 60 * 60 * 1000; // a timer isn't right for days: look again
const LOOK_EVERY = 400;
const LOAD_AGAIN = 60 * 1000;
// A clock that's wrong would show it on the wrong day: the site says what time
// it is on every open. Offline there's nobody to ask, so not for long.
const CLOCK_WAIT = 8000;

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

// known, flow, tour, gate: like useFilm's (what comes first when the app
// opens). seen, onSeen(year): kept on this device. seenNow: read from it again
// (another tab may have closed it).
export function useNewYear({ known, preview, flow, tour, gate, seen, seenNow, onSeen }) {
  const [at, setAt] = useState(serverNow); // the time, as of the last look
  const [Show, setShow] = useState(null);
  const [up, setUp] = useState(0); // the year on screen
  const [failed, setFailed] = useState(false); // not again until the app is opened again
  const update = useUpdateWaiting();
  const fixes = useSyncExternalStore(onClockFixed, clockFixes, clockFixes);
  const now = useRef({});
  now.current = { flow, tour, gate, update, seenNow, onSeen };
  const [since] = useState(() => performance.now());
  const year = newYearOn(at);
  const due = !failed && newYearDue({ year, seen, known, preview });
  const near = !!year || untilTurn(at) < TWO_DAYS;

  // Midnight, twice: when it starts and when the day is over. A device that
  // slept through it looks again when it's back on screen.
  useEffect(() => {
    let t = 0;
    const again = () => {
      clearTimeout(t);
      setAt(serverNow());
      t = setTimeout(again, Math.min(LONGEST_NAP, Math.max(50, untilTurn(serverNow()) + 20)));
    };
    const back = () => !document.hidden && again();
    again();
    // A computer that slept with the window open says it with one of these.
    document.addEventListener('visibilitychange', back);
    for (const e of ['focus', 'pageshow', 'online']) window.addEventListener(e, back);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', back);
      for (const e of ['focus', 'pageshow', 'online']) window.removeEventListener(e, back);
    };
  }, [fixes]);

  // Fetched a day or two ahead, so it's there at midnight even offline.
  useEffect(() => {
    if (!near || Show || (year && !due)) return undefined;
    let on = true;
    let t = 0;
    const get = () =>
      load().then(
        (C) => on && setShow(() => C),
        (e) => {
          console.warn('new year', e);
          if (on) t = setTimeout(get, LOAD_AGAIN);
        },
      );
    get();
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [near, Show, year, due]);

  useEffect(() => {
    if (!due || !Show || up) return undefined;
    const go = () => {
      const n = now.current;
      if (!clockChecked() && performance.now() - since < CLOCK_WAIT) return;
      if (newYearOn(serverNow()) !== year) return setAt(serverNow());
      if (n.seenNow() >= year) return n.onSeen(year);
      if (!filmWaits({ ...n, splash: splashUp(), hidden: document.hidden, busy: cantWait() || appCovered() })) setUp(year);
    };
    go();
    const t = setInterval(go, LOOK_EVERY);
    return () => clearInterval(t);
  }, [due, Show, up, year, since]);

  const close = () => setUp(0);
  const fail = (e) => {
    console.warn('new year', e);
    setFailed(true);
    close();
  };
  // Left on until January 2: over.
  if (!up || up !== year || !Show) return null;
  return (
    <Guard onFail={fail}>
      <Show year={up} onSeen={() => onSeen(up)} onClose={close} onFail={fail} />
    </Guard>
  );
}
