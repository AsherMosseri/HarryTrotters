import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Overlay } from '../components/common.jsx';
import { cardPlace, dotsFor, nextStep, targetsOf } from './steps.js';
import './tour.css';

// The tour itself: dims the screen, cuts a spotlight around each step's real
// element (data-tour="…"), and puts a small card next to it. It opens each
// step's screen through nav(view) (Workspace.jsx), waits for the element to
// show up, scrolls it into view, and skips the step quietly if it never does.
// onEnd(reason): 'done' after the last step, 'skip' for Skip tour or Escape.

const WAIT_MS = 4000; // how long a step's element gets to show up
const FALLBACK_MS = 1200; // a step's later targets wait this long for the first
const PAD = 6; // room around the element inside the spotlight

const reduced = () =>
  typeof window !== 'undefined' &&
  document.documentElement.dataset.motion !== 'on' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const visible = (el) => {
  if (!el?.isConnected) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const findIn = (name) => [...document.querySelectorAll(`[data-tour="${CSS.escape(name)}"]`)].find(visible) || null;
// The step's element: its first target, or after a little while a later one.
function findTarget(step, waited) {
  const names = targetsOf(step);
  for (let i = 0; i < names.length; i++) {
    if (i > 0 && waited < FALLBACK_MS) break;
    const el = findIn(names[i]);
    if (el) return el;
  }
  return null;
}
const rectOf = (el) => {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Keep the spotlight on screen (a tall card scrolled into view can still overflow).
  const top = Math.max(4, r.top - PAD);
  const left = Math.max(4, r.left - PAD);
  const bottom = Math.min(vh - 4, r.bottom + PAD);
  const right = Math.min(vw - 4, r.right + PAD);
  return { top, left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
};
const same = (a, b) => a && b && ['top', 'left', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 1);

export default function Tour({ steps, nav, onEnd, phone = false, label = 'What’s new' }) {
  const count = steps.length;
  const [at, setAt] = useState(0);
  const [skipped, setSkipped] = useState(() => new Set());
  const [shown, setShown] = useState(-1); // the step on screen (-1: still finding the first)
  const [rect, setRect] = useState(null);
  const [place, setPlace] = useState(null);
  const dir = useRef(1);
  const target = useRef(null);
  const card = useRef(null);
  const ended = useRef(false);
  const skippedRef = useRef(skipped);
  skippedRef.current = skipped;
  const end = useCallback(
    (reason) => {
      if (ended.current) return;
      ended.current = true;
      onEnd?.(reason);
    },
    [onEnd],
  );

  // Find step `at`: open its screen, wait for its element, scroll it into view.
  useEffect(() => {
    let alive = true;
    const step = steps[at];
    if (!step) return;
    (async () => {
      try {
        await nav?.(step.view);
      } catch {
        /* the screen didn't open: the element won't be there either */
      }
      const t0 = Date.now();
      let el = null;
      while (alive && !(el = findTarget(step, Date.now() - t0)) && Date.now() - t0 < WAIT_MS) await wait(100);
      if (!alive) return;
      if (!el) {
        const skip = new Set(skippedRef.current).add(at);
        setSkipped(skip);
        let next = nextStep(count, at, dir.current, skip);
        if (next < 0 && dir.current < 0) {
          dir.current = 1;
          next = nextStep(count, at, 1, skip);
        }
        if (next < 0) return end('done');
        setAt(next);
        return;
      }
      el.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
      // Wait for the scroll (and the page's own fade-in) to settle.
      let last = null;
      for (let i = 0; i < 12 && alive; i++) {
        await wait(60);
        const r = rectOf(el);
        if (same(r, last)) break;
        last = r;
      }
      if (!alive) return;
      target.current = el;
      setRect(rectOf(el));
      setShown(at);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  // Follow the element while it's shown (scrolling, rotating, data loading).
  useEffect(() => {
    if (shown < 0) return;
    const measure = () => {
      const el = target.current;
      if (!visible(el)) return;
      const r = rectOf(el);
      setRect((prev) => (same(prev, r) ? prev : r));
    };
    const id = setInterval(measure, 300);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [shown]);

  const go = useCallback(
    (d) => {
      if (shown < 0) return;
      const next = nextStep(count, shown, d, skippedRef.current);
      if (next < 0) {
        if (d > 0) end('done');
        return;
      }
      dir.current = d;
      setAt(next);
    },
    [shown, count, end],
  );

  // "Try it": the tap goes through to the real control, then the tour moves on.
  const step = shown >= 0 ? steps[shown] : null;
  const tries = !!step?.try && at === shown;
  useEffect(() => {
    const el = target.current;
    if (!tries || !el) return;
    let t = 0;
    const onTap = () => {
      clearTimeout(t);
      t = setTimeout(() => go(1), 450);
    };
    el.addEventListener('click', onTap);
    return () => {
      el.removeEventListener('click', onTap);
      clearTimeout(t);
    };
  }, [tries, go]);

  // Keys: Escape ends it, arrows move, Tab stays in the card.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        end('skip');
      } else if (e.key === 'ArrowRight' && card.current?.contains(document.activeElement)) {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft' && card.current?.contains(document.activeElement)) {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'Tab' && card.current) {
        const items = [...card.current.querySelectorAll('button:not([disabled])')];
        if (!items.length) return;
        const i = items.indexOf(document.activeElement);
        e.preventDefault();
        items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [go, end]);

  // Focus goes back where it was when the tour ends.
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      if (before?.isConnected) before.focus?.({ preventScroll: true });
    };
  }, []);
  // Each new step: the card takes focus (screen readers read it).
  useEffect(() => {
    if (shown >= 0) card.current?.focus({ preventScroll: true });
  }, [shown]);

  // Place the card next to the spotlight once its size is known.
  useLayoutEffect(() => {
    if (!card.current) return;
    const c = card.current.getBoundingClientRect();
    setPlace(cardPlace(rect, { w: c.width || 340, h: c.height || 180 }, { w: window.innerWidth, h: window.innerHeight }, { phone }));
  }, [rect, shown, phone]);

  const moving = at !== shown;
  const dots = dotsFor(count, shown, skipped);
  const last = shown >= 0 && nextStep(count, shown, 1, skipped) < 0;
  const first = shown >= 0 && nextStep(count, shown, -1, skipped) < 0;
  const hole = rect && step ? rect : null;
  const vw = typeof window === 'undefined' ? 0 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 0 : window.innerHeight;
  // Taps on the dimmed screen do nothing (so nothing changes under the tour);
  // only a step with "Try it" lets taps through to its element.
  const blocks = hole
    ? [
        { top: 0, left: 0, width: vw, height: hole.top },
        { top: hole.top + hole.height, left: 0, width: vw, height: Math.max(0, vh - hole.top - hole.height) },
        { top: hole.top, left: 0, width: hole.left, height: hole.height },
        { top: hole.top, left: hole.left + hole.width, width: Math.max(0, vw - hole.left - hole.width), height: hole.height },
        ...(tries ? [] : [hole]),
      ]
    : [{ top: 0, left: 0, width: vw, height: vh }];
  const cardStyle = place && !place.dock ? { top: place.top, left: place.left } : undefined;
  const cardClass = `tour-card${place?.dock ? ` dock-${place.dock}` : ' float'}${moving ? ' moving' : ''}${step ? '' : ' waiting'}`;
  return (
    <Overlay>
      <div className="tour" data-phone={phone ? '' : undefined}>
        {blocks.map((b, i) => (
          <div key={i} className="tour-block" style={b} onClick={(e) => e.stopPropagation()} />
        ))}
        <div className={`tour-hole${hole ? '' : ' none'}${tries ? ' tries' : ''}`} style={hole || undefined} aria-hidden="true" />
        <div
          ref={card}
          className={cardClass}
          style={cardStyle}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          aria-describedby={step ? 'tour-text' : undefined}
          tabIndex={-1}
        >
          {step ? (
            <>
              <div className="tour-top">
                <span className="tour-dots" aria-hidden="true">
                  {Array.from({ length: dots.total }, (_, i) => (
                    <i key={i} className={i === dots.at ? 'on' : i < dots.at ? 'past' : ''} />
                  ))}
                </span>
                <span className="tour-count muted tiny">
                  {dots.at + 1} of {dots.total}
                </span>
              </div>
              <h2 className="tour-title">{step.title}</h2>
              <p className="tour-text" id="tour-text">
                {step.text}
              </p>
              {step.try && <p className="tour-try muted small">{step.try}</p>}
              <div className="tour-actions">
                <button type="button" className="link-btn small tour-skip" onClick={() => end('skip')}>
                  Skip tour
                </button>
                <span className="spacer" />
                {!first && (
                  <button type="button" className="btn small" disabled={moving} onClick={() => go(-1)}>
                    Back
                  </button>
                )}
                {step.try && (
                  <button type="button" className="btn small tour-tryit" disabled={moving} onClick={() => target.current?.click()}>
                    Try it
                  </button>
                )}
                <button type="button" className="btn small primary tour-next" disabled={moving} onClick={() => go(1)}>
                  {last ? 'Done' : 'Next'}
                </button>
              </div>
            </>
          ) : (
            <div className="tour-actions">
              <span className="muted small">Getting the first stop ready…</span>
              <span className="spacer" />
              <button type="button" className="link-btn small tour-skip" onClick={() => end('skip')}>
                Skip tour
              </button>
            </div>
          )}
        </div>
        <div className="tour-live" aria-live="polite">
          {step && !moving ? `Step ${dots.at + 1} of ${dots.total}. ${step.title}. ${step.text}${step.try ? ` ${step.try}` : ''}` : ''}
        </div>
      </div>
    </Overlay>
  );
}
