// The launch film's page: the elements engine.js moves, its buttons, and
// everything a cover over the whole app has to do (cover.js): the app under it
// stays as it was and hears no keys, the phone's back closes it, the screen
// doesn't sleep, and where you were typing gets its place back.
// Loaded only when it's about to play (useFilm.jsx).
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { coverApp, useUpdateWaiting } from '../cover.js';
import { isPad, useCoverPage } from '../coverPage.js';
import { animOn } from '../motion.js';
import { soundSession } from '../petgames/soundSession.js';
import { useWakeLock } from '../wakeLock.js';
import { askFont, createFilm } from './engine.js';
// The team's mark (a stand-in for now): swap this one file. 1280 x 685.
import markUrl from './mark.webp';
import { LINES } from './times.js';
// In the same file as the code: a style sheet that didn't come would leave the
// film off the screen, still holding every tap.
import css from './film.css?inline';

// For looking at one moment, in dev and in the checks' own build only:
// ?film&t=21.4 (stopped there), ?film&from=17, ?film&calm=1, ?film&no3d=1.
const TEST = import.meta.env.DEV || import.meta.env.VITE_FILM_TEST === '1';
function testing() {
  if (!TEST) return {};
  const q = new URLSearchParams(location.search);
  const num = (k) => (q.has(k) ? Number(q.get(k)) || 0 : undefined);
  return { t: num('t'), from: num('from'), calm: q.has('calm'), no3d: q.has('no3d') };
}

// Everything it shows is here before it starts, or it doesn't start.
export async function ready() {
  askFont(); // on its way, but not waited for here
  const img = new Image();
  img.src = markUrl;
  await img.decode();
}

// An update that came in the middle (UpdateGate.jsx) waits for it to end, not
// for someone who left the last picture up.
const LEFT_UP = 10000;
// Skip turns into the ×: the second tap of a double tap isn't meant for it.
const DOUBLE_TAP = 350;

const Speaker = ({ off }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" />
    {off ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />}
  </svg>
);

export default function Film({ ctx = null, onStart, onClose, onFail }) {
  const root = useRef(null);
  const film = useRef(null);
  const [mode, setMode] = useState('ready');
  const [skipped, setSkipped] = useState(false);
  const [sound, setSound] = useState({ muted: false, blocked: false });
  const quiet = useRef(null);
  const skippedAt = useRef(0); // the tap's own time: a slow phone hears it late
  const now = useRef({});
  now.current = { onStart, onClose, onFail };
  const update = useUpdateWaiting();
  const ends = mode === 'final';
  useWakeLock(!ends);

  // The app under it: covered, and quiet.
  useEffect(() => {
    const uncover = coverApp();
    // It started by itself: a phone on silent stays quiet. The owner's own
    // press asked for sound (ctx), and so does a tap on the speaker.
    const unquiet = soundSession.cover({ sleep: () => film.current?.sleep() });
    quiet.current = unquiet;
    if (ctx) unquiet.asked();
    // Someone's voice message or a video in a chat.
    for (const m of document.querySelectorAll('audio, video')) if (!m.paused && !m.muted) m.pause();
    return () => {
      quiet.current = null;
      unquiet();
      uncover();
    };
  }, [ctx]);

  useEffect(() => {
    const test = testing();
    const f = createFilm(root.current, {
      calm: () => test.calm || !animOn('move'),
      ctx,
      test,
      onStart: () => now.current.onStart?.(),
      onMode: setMode,
      onSound: setSound,
      onFail: (e) => now.current.onFail?.(e),
    });
    film.current = f;
    if (skippedAt.current) f.skip(); // tapped before there was anything to skip
    if (TEST) window.__film = f;
    return () => {
      film.current = null;
      if (TEST) delete window.__film;
      f.dispose();
    };
  }, [ctx]);

  // Its buttons (guardInput: the page under it hears no taps, and React would
  // only hear them there).
  const acts = {
    sound() {
      if (sound.blocked || sound.muted) quiet.current?.asked();
      film.current?.sound();
    },
    skip(e) {
      skippedAt.current = e.timeStamp;
      setSkipped(true);
      film.current?.skip();
    },
    close: (e) => (!skippedAt.current || e.timeStamp - skippedAt.current > DOUBLE_TAP) && onClose(),
    replay() {
      setSkipped(false);
      film.current?.replay();
    },
  };
  now.current.acts = acts;

  useCoverPage(root, {
    onClose: () => now.current.onClose(),
    onKey: (e) => (e.key === 'm' || e.key === 'M') && now.current.acts.sound(),
    onTap: (e) => now.current.acts[e.target.closest('button')?.dataset.act]?.(e),
  });

  // A button that just went (Skip) mustn't leave the keys nowhere.
  useEffect(() => {
    if (!root.current.contains(document.activeElement)) root.current.focus({ preventScroll: true });
  }, [mode, skipped, sound]);

  useEffect(() => {
    if (!ends || !update) return undefined;
    const t = setTimeout(() => now.current.onClose(), LEFT_UP);
    return () => clearTimeout(t);
  }, [ends, update]);

  const tap = sound.blocked && mode !== 'ready';
  return createPortal(
    <>
      <style>{css}</style>
      <div
        ref={root}
        className={`fm${isPad() ? ' fm-pad' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="A message from Harry Trotters"
        tabIndex={-1}
        data-top-color="#000"
      >
        <div className="fm-safe" />
        <div className="fm-stage">
          <canvas className="fm-cv" aria-hidden="true" />
          <div className="fm-bar fm-bar-t" />
          <div className="fm-bar fm-bar-b" />
          <div className="fm-count" aria-hidden="true" />
          <div aria-hidden="true">
            {LINES.map((line) => (
              <p className="fm-line" key={line}>
                {line.split(' ').map((w, i) => (
                  <Fragment key={i}>
                    {i > 0 && ' '}
                    <span>{w}</span>
                  </Fragment>
                ))}
              </p>
            ))}
          </div>
          <div className="fm-lockup">
            <img className="fm-mark" src={markUrl} alt="" width="1280" height="685" />
            <h1 className="fm-h1">
              <span className="fm-name">
                <i>Harry </i>
                <i>Trotters</i>
              </span>{' '}
              <span className="fm-rest">
                is becoming a <em>real app.</em>
              </span>
            </h1>
          </div>
          <p className="fm-soon">Coming soon</p>
          <div className="fm-veil" />
        </div>
        <button
          type="button"
          className={`fm-mute ${tap ? 'fm-pill fm-tap' : 'fm-ib'}`}
          aria-pressed={tap ? undefined : sound.muted}
          aria-label={tap ? undefined : sound.muted ? 'Turn sound on' : 'Mute'}
          data-act="sound"
        >
          <Speaker off={tap || sound.muted} />
          {tap && 'Tap for sound'}
        </button>
        {ends || skipped ? (
          <button type="button" className={`fm-ib fm-close${ends && !skipped ? ' fm-late' : ''}`} aria-label="Close" data-act="close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        ) : (
          <button type="button" className="fm-skip" data-act="skip">
            Skip
          </button>
        )}
        {ends && (
          <button type="button" className="fm-pill fm-replay fm-late" data-act="replay">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 5v5h5" />
              <path d="M4.6 10A8 8 0 1 1 4 14" />
            </svg>
            Replay
          </button>
        )}
        <div className="fm-say" aria-live="polite" />
      </div>
    </>,
    document.body,
  );
}
