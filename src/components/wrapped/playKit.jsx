// Season Wrapped's hands-on bits, shared by every interactive slide
// (slides.jsx, teamSlides.jsx):
//   useReveal(onWait, { out, hintAt })
//       the slide's reveal: the story waits (onWait(true)) until it's done;
//       a hint shows after hintAt ms without a touch (it never finishes by
//       itself; Skip is there instead). touch() says the person is busy (the
//       hint clock starts over). The slide going out
//       (out) is shown done, with no clocks.
//   <Hint on>…</Hint>   the "what to do" line (it wiggles once the hint is due)
//   drag(e, { move, up })  follow one finger (pointer capture) until it lifts:
//       move(dx, dy, e), up(dx, dy, moved, e)
//   useLatest(v)   a ref that always has the latest value
// Interactive areas carry .wr-touch (the story ignores taps there except at
// the very edges) and draggable things .wr-grab (always the slide's).
import { useCallback, useEffect, useRef, useState } from 'react';

export function useLatest(v) {
  const r = useRef(v);
  r.current = v;
  return r;
}

// (autoAt and auto are no longer used: nothing finishes by itself.)
export function useReveal(onWait, { out = false, hintAt = 2600 } = {}) {
  const [done, setDone] = useState(out);
  const [hint, setHint] = useState(false);
  const [poke, setPoke] = useState(0);
  const doneRef = useRef(out);
  const waitRef = useLatest(onWait);
  const last = useRef(0);
  useEffect(() => {
    if (out) return undefined;
    if (!doneRef.current) waitRef.current?.(true);
    return () => waitRef.current?.(false);
  }, [out, waitRef]);
  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setDone(true);
    setHint(false);
    waitRef.current?.(false);
  }, [waitRef]);
  useEffect(() => {
    if (done || out) return undefined;
    const h = setTimeout(() => setHint(true), hintAt);
    return () => clearTimeout(h);
  }, [poke, done, out, hintAt]);
  const touch = useCallback(() => {
    setHint(false);
    const now = Date.now();
    if (now - last.current > 400) {
      last.current = now;
      setPoke((p) => p + 1);
    }
  }, []);
  return { done, hint, finish, touch, doneRef };
}

export function Hint({ on, children, className = '' }) {
  return (
    <p className={`wr-hint2${on ? ' on' : ''} ${className}`}>
      <span className="wr-hand" aria-hidden="true">
        👆
      </span>{' '}
      {children}
    </p>
  );
}

// Follow one finger from a pointerdown until it lifts.
export function drag(e, { move, up } = {}) {
  const el = e.currentTarget;
  const id = e.pointerId;
  const x0 = e.clientX;
  const y0 = e.clientY;
  let moved = false;
  try {
    el.setPointerCapture(id);
  } catch {
    /* fine without */
  }
  const onMove = (ev) => {
    if (ev.pointerId !== id) return;
    const dx = ev.clientX - x0;
    const dy = ev.clientY - y0;
    if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
    move?.(dx, dy, ev);
  };
  const onUp = (ev) => {
    if (ev.pointerId !== id) return;
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    up?.(ev.clientX - x0, ev.clientY - y0, moved, ev);
  };
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
}

// A pointerdown at the very edge belongs to the story (it moves on or back).
export const atEdge = (e) => {
  const w = window.innerWidth;
  return e.clientX < w * 0.09 || e.clientX > w * 0.91;
};

// A seeded random for layouts that stay the same for a slide.
export function rand(seedNum) {
  let h = seedNum >>> 0 || 1;
  return () => {
    h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
    return (h % 10000) / 10000;
  };
}
