// New Year's over the whole app: the elements show.js moves, the × and the
// taps. Loaded only around New Year's (useNewYear.jsx).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { coverApp, useCantWait, useUpdateWaiting } from '../cover.js';
import { isPad, useCoverPage } from '../coverPage.js';
import { animOn } from '../motion.js';
import { createShow } from './show.js';
// In the same file as the code: a style sheet that didn't come would leave
// this off the screen, still holding every tap.
import css from './newyear.css?inline';

// An update that came in the middle goes on this long after the last tap. It
// isn't marked seen then, so whoever comes back to that device still gets it.
const LEFT_UP = 10000;
const DAY = 24 * 60 * 60 * 1000;

// onSeen: someone was there (a tap, or the ×). onClose: gone.
export default function NewYear({ year, onSeen, onClose, onFail }) {
  const root = useRef(null);
  const show = useRef(null);
  const now = useRef({});
  now.current = { onSeen, onClose, onFail };
  const [taps, setTaps] = useState(0);
  // Celebrations or all animations off: a picture of it, that stands still.
  const [calm] = useState(() => !animOn('celebrate'));
  const update = useUpdateWaiting();
  useCantWait(true, DAY); // the launch film doesn't start on top of it

  useEffect(() => coverApp(), []);
  useEffect(() => {
    const s = createShow(root.current, { year, calm });
    show.current = s;
    s.ready.catch((e) => now.current.onFail(e));
    return () => {
      show.current = null;
      s.stop();
    };
  }, [year, calm]);

  const shut = () => {
    onSeen();
    onClose();
  };
  useCoverPage(root, {
    onClose: shut,
    onTap: (e) => {
      if (e.target.closest('button')) return shut();
      if (calm) return undefined;
      onSeen();
      setTaps((n) => n + 1);
      return show.current?.tap(e.clientX, e.clientY);
    },
  });

  useEffect(() => {
    if (!update) return undefined;
    const t = setTimeout(() => now.current.onClose(), LEFT_UP);
    return () => clearTimeout(t);
  }, [update, taps]);

  return createPortal(
    <>
      <style>{css}</style>
      <div ref={root} className={`ny${isPad() ? ' ny-pad' : ''}${calm ? ' ny-calm' : ''}`} role="dialog" aria-modal="true" aria-label={`Happy New Year ${year}`} tabIndex={-1} data-top-color="#050b18">
        <canvas className="ny-sky" aria-hidden="true" />
        <div className="ny-fit">
          <h1 className="ny-words">
            <span className="ny-word">HAPPY</span> <span className="ny-word">NEW</span> <span className="ny-word">YEAR</span>
          </h1>
          <div className="ny-year" aria-hidden="true">
            {year}
          </div>
        </div>
        <canvas className="ny-paper" aria-hidden="true" />
        {!calm && <p className="ny-hint">Tap for more fireworks</p>}
        <button type="button" className="ny-close" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </>,
    document.body,
  );
}
