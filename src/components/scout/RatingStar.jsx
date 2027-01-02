// The rating star: five ratings in one shape. Pull each point out from the
// middle, 1 to 5; back to the middle is "not rated". The same star shows a
// team's averages, and two teams over each other in Compare.
//
// It has to feel right on an old iPhone, so while a finger is down nothing of
// React runs: the points, the filled shape and the numbers are moved by hand
// once a frame (refs and requestAnimationFrame), and React hears about it when
// a whole number changes for good. The math is in starMath.js.
//
// Scrolling: only a finger that starts on a line or a point is taken (its
// touchstart is stopped, which also keeps iPhone's swipe back away). Starting
// between the lines scrolls the page as always.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { reducedMotion } from '../../util.js';
import { RATING_IDS } from '../../../functions/shared/scout.js';
import { DIRS, N, STAR_NAMES, STAR_WORDS, TOP, along, carried, eased, facets, follow, ghost, hit, keyed, layout, lineToward, outAt, outline, pointAt, settled, spoken, spokenAll, spring, starPoints, toValues, valueAt, wholeOf } from './starMath.js';
import './star.css';

const USED = 'scout-star-used';
const wasUsed = () => {
  try {
    return !!localStorage.getItem(USED);
  } catch {
    return true;
  }
};
const nowUsed = () => {
  try {
    localStorage.setItem(USED, '1');
  } catch {
    /* storage unavailable: the line shows again next time */
  }
};

// The star's size from the room it has, kept right when that changes.
function useBox(ref, opts) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setWidth(Math.round(el.clientWidth));
    read();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return useMemo(() => (width ? layout(width, opts) : null), [width, opts]);
}

// Where each name goes: over the top point, above the two side points in the
// empty corners, and under the bottom two. So even 320 px fits them whole.
function Names({ box, values, empty = '', active = -1 }) {
  return RATING_IDS.map((id, i) => {
    const [x, y] = pointAt(i, TOP, box);
    const at =
      i === 0
        ? { left: 0, right: 0, bottom: box.height - y + 21, textAlign: 'center' }
        : i === 1
          ? { right: 0, bottom: box.height - y + 23, textAlign: 'right' }
          : i === 4
            ? { left: 0, bottom: box.height - y + 23 }
            : { left: x, top: y + 20, transform: 'translateX(-50%)', textAlign: 'center' };
    return (
      <span key={id} className={`rs-name rs-name-${i}${values && !(values[i] > 0) ? ' none' : ''}${active === i && (i === 1 || i === 4) ? ' on' : ''}`} style={at} aria-hidden="true">
        {i === 4 ? (
          <>
            Driving and
            <br />
            defense
          </>
        ) : (
          STAR_NAMES[id]
        )}
        {empty && values && !(values[i] > 0) ? <small>{empty}</small> : null}
      </span>
    );
  });
}
// The empty star under everything: its five outlines and the five lines.
function Ghost({ box, rings }) {
  return (
    <>
      <path className="rs-bed" d={ghost(TOP, box)} />
      {[4, 3, 2, 1].map((v) => (
        <path key={v} className="rs-ring" d={ghost(v, box)} ref={rings ? (el) => (rings.current[v] = el) : undefined} />
      ))}
      <path className="rs-ring rs-edge" d={ghost(TOP, box)} ref={rings ? (el) => (rings.current[TOP] = el) : undefined} />
    </>
  );
}

/* ---------- picking ---------- */
// value: { auto: 4, ... } (left out: not rated). onChange(id, 1 to 5 or 0).
export function RatingStar({ value = {}, onChange, label = 'Ratings, 1 to 5' }) {
  const root = useRef(null);
  const box = useBox(root, undefined);
  const values = toValues(value);
  const key = values.join();
  const [active, setActive] = useState(-1); // the point being dragged (for its look only)
  const [hint, setHint] = useState(() => !wasUsed());
  const rings = useRef([]);
  const light = useRef(null);
  const dark = useRef(null);
  const edge = useRef(null);
  const grips = useRef([]);
  const numbers = useRef([]);
  const bubble = useRef(null);
  const bubbleN = useRef(null);
  const readout = useRef(null);
  // What's on the screen right now, apart from React.
  const s = useRef(null);
  s.current ||= { at: [...values], speed: Array(N).fill(0), to: [...values], drag: null, raf: 0, last: 0, whole: [...values] };
  const live = useRef({});
  live.current = { box, values, onChange };

  // Draws the star as it is this moment.
  const paint = () => {
    const { at, drag } = s.current;
    const { box: b } = live.current;
    if (!b || !light.current) return;
    const shape = starPoints(at, b);
    const f = facets(shape, b);
    light.current.setAttribute('d', f.light);
    dark.current.setAttribute('d', f.dark);
    edge.current.setAttribute('d', outline(shape));
    const any = Math.min(1, Math.max(...at));
    light.current.parentNode.style.opacity = any;
    for (let i = 0; i < N; i++) {
      const [x, y] = pointAt(i, at[i], b);
      const g = grips.current[i];
      if (g) g.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      const n = wholeOf(drag?.i === i ? drag.v : s.current.to[i]);
      if (numbers.current[i] && numbers.current[i].textContent !== (n ? String(n) : '')) numbers.current[i].textContent = n ? String(n) : '';
      g?.classList.toggle('none', !n);
    }
    if (drag && drag.i >= 0 && bubble.current) {
      const [x, y] = pointAt(drag.i, at[drag.i], b);
      // Above the finger; beside it for the top point, where the words are
      // above (and when there's no room above on the screen).
      const up = drag.i !== 0 && y + drag.top > 118;
      const side = x > b.cx ? -1 : 1;
      const bx = up ? Math.max(34, Math.min(b.width - 34, x)) : x + side * 78;
      const by = up ? y - 78 : y - 14;
      bubble.current.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0)`;
    }
  };
  // A whole number was passed: its outline lights up, and the number is said
  // large, over the finger and at the top.
  const step = (i, n) => {
    const d = s.current.drag;
    if (bubbleN.current) bubbleN.current.textContent = n ? String(n) : '–';
    bubble.current?.classList.toggle('zero', !n);
    if (readout.current) {
      const [name, num, word] = readout.current.children;
      name.textContent = STAR_NAMES[RATING_IDS[i]];
      num.textContent = n ? String(n) : '';
      word.textContent = STAR_WORDS[n];
    }
    rings.current.forEach((r, v) => r?.classList.toggle('on', v === n));
    if (!d || d.said === n) return;
    d.said = n;
    if (reducedMotion()) return;
    const kick = (el, to) => el?.animate?.([{ scale: to }, { scale: 1 }], { duration: 190, easing: 'cubic-bezier(.2,.9,.3,1)' });
    kick(bubbleN.current, 1.28);
  };
  const frame = (t) => {
    const c = s.current;
    c.raf = 0;
    const dt = c.last ? (t - c.last) / 1000 : 1 / 60;
    c.last = t;
    const calm = reducedMotion();
    let more = false;
    for (let i = 0; i < N; i++) {
      if (c.drag?.i === i) {
        const to = calm ? c.drag.v : eased(c.drag.v);
        const was = c.at[i];
        c.at[i] = calm || Math.abs(to - was) < 0.002 ? to : follow(was, to, dt);
        c.speed[i] = dt > 0 ? (c.at[i] - was) / dt : 0;
        if (c.at[i] !== to) more = true;
      } else if (c.at[i] !== c.to[i] || c.speed[i]) {
        if (calm) [c.at[i], c.speed[i]] = [c.to[i], 0];
        else {
          [c.at[i], c.speed[i]] = spring(c.at[i], c.speed[i], c.to[i], dt);
          if (c.at[i] < 0) [c.at[i], c.speed[i]] = [0, 0];
          if (settled(c.at[i], c.speed[i], c.to[i])) [c.at[i], c.speed[i]] = [c.to[i], 0];
          else more = true;
        }
      }
    }
    paint();
    if (more) c.raf = requestAnimationFrame(frame);
    else c.last = 0;
  };
  const wake = () => {
    if (!s.current.raf) s.current.raf = requestAnimationFrame(frame);
  };
  useEffect(() => () => cancelAnimationFrame(s.current.raf), []);

  // A new size draws at once; new answers from outside (an undo, a saved match
  // opened) slide to their place.
  useLayoutEffect(paint, [box]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const c = s.current;
    if (c.to.join() === key) return;
    c.to = key.split(',').map(Number);
    wake();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const give = (i, v) => {
    s.current.to[i] = v;
    if (v !== live.current.values[i]) live.current.onChange?.(RATING_IDS[i], v);
    if (hint) {
      nowUsed();
      setHint(false);
    }
  };

  /* ---------- the finger ---------- */
  const spot = (e) => {
    const r = root.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top, r];
  };
  const take = (i, x, y) => {
    const c = s.current;
    const d = c.drag;
    const { box: b } = live.current;
    d.i = i;
    // Picked up by its handle: it moves with the finger from where it is, and
    // doesn't jump to it (carried, starMath.js).
    const out = along(i, x, y, b);
    d.hold = d.grip ? { at: out, gap: outAt(c.at[i], b) - out } : { at: out, gap: 0 };
    d.v = valueAt(out + d.hold.gap, b);
    d.said = d.grip ? wholeOf(d.v) : -1;
    setActive(i);
    step(i, wholeOf(d.v));
    wake();
  };
  const down = (e) => {
    const c = s.current;
    const { box: b } = live.current;
    if (c.drag || !b || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const [x, y, r] = spot(e);
    const on = hit(x, y, c.to, b);
    if (!on) return;
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection
    c.drag = { id: e.pointerId, i: -1, x, y, top: r.top, grip: !!on.grip, moved: false, v: 0 };
    try {
      root.current.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer already went: pointerup or blur lets go */
    }
    if (!on.hub) {
      take(on.i, x, y);
      if (e.pointerType === 'mouse') grips.current[on.i]?.focus({ preventScroll: true });
    }
  };
  const move = (e) => {
    const d = s.current.drag;
    if (!d || d.id !== e.pointerId) return;
    const [x, y] = spot(e);
    if (!d.moved && Math.hypot(x - d.x, y - d.y) > 5) d.moved = true;
    if (d.i < 0) {
      // From the very middle, the way it goes says which point.
      if (Math.hypot(x - d.x, y - d.y) < 9) return;
      take(lineToward(x - d.x, y - d.y), x, y);
      return;
    }
    if (d.grip && !d.moved) return; // a finger that only lands isn't a pull yet
    const { box: b } = live.current;
    d.v = valueAt(carried(along(d.i, x, y, b), d.hold, b), b);
    step(d.i, wholeOf(d.v));
    wake();
  };
  // Let go, or the finger was taken away (a call, a system swipe): what was
  // showing is the answer, and nothing stays in the air.
  const end = (e) => {
    const c = s.current;
    const d = c.drag;
    if (!d || (e && e.pointerId != null && d.id !== e.pointerId)) return;
    c.drag = null;
    try {
      root.current?.releasePointerCapture(d.id);
    } catch {
      /* already let go */
    }
    setActive(-1);
    rings.current.forEach((r) => r?.classList.remove('on'));
    if (d.i < 0) return;
    // A tap on a line sets the number under the finger, also right next to the handle.
    if (!d.moved && d.grip) d.v = valueAt(along(d.i, d.x, d.y, live.current.box), live.current.box);
    give(d.i, wholeOf(d.v));
    wake();
  };
  const fns = useRef({});
  fns.current = { end, hitAt: (t) => {
    const { box: b } = live.current;
    const [x, y] = spot(t);
    return !!b && !!hit(x, y, s.current.to, b);
  } };
  useEffect(() => {
    const el = root.current;
    // Not passive: this is what keeps the page (and swipe back) still, and only
    // for a finger on a line or a point. Any other finger while one is
    // dragging is kept from zooming or scrolling too.
    const stop = (e) => {
      if (!e.cancelable) return;
      if (s.current.drag || [...e.changedTouches].some((t) => fns.current.hitAt(t))) e.preventDefault();
    };
    const gone = () => fns.current.end(null);
    const hidden = () => document.hidden && gone();
    el.addEventListener('touchstart', stop, { passive: false });
    el.addEventListener('touchmove', stop, { passive: false });
    window.addEventListener('blur', gone);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      el.removeEventListener('touchstart', stop);
      el.removeEventListener('touchmove', stop);
      window.removeEventListener('blur', gone);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  const onKey = (e, i) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const v = keyed(e.key, s.current.to[i]);
    if (v == null) return;
    e.preventDefault();
    e.stopPropagation();
    give(i, v);
    wake();
  };
  const rated = values.filter((v) => v > 0).length;
  return (
    <div className={`rs${active >= 0 ? ' dragging' : ''}${hint && !rated ? ' new' : ''}`} role="group" aria-label={label}>
      <div className="rs-top">
        <p className="rs-say" aria-hidden="true" ref={readout}>
          <b />
          <span className="rs-say-n" />
          <span className="rs-say-w" />
        </p>
        <p className="rs-key">{hint ? 'Pull a point out from the middle. 1 is weak, 5 is the best here.' : '1 is weak, 5 is the best here'}</p>
      </div>
      <div className="rs-star" ref={root} style={box ? { height: box.height } : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
        {box && (
          <>
            <svg className="rs-svg" width={box.width} height={box.height} viewBox={`0 0 ${box.width} ${box.height}`} aria-hidden="true">
              <Ghost box={box} rings={rings} />
              {RATING_IDS.map((id, i) => {
                const [x, y] = pointAt(i, TOP, box);
                return <line key={id} className="rs-line" x1={box.cx} y1={box.cy} x2={x} y2={y} />;
              })}
              {RATING_IDS.map((id, i) =>
                [1, 2, 3, 4, 5].map((v) => {
                  const [x, y] = pointAt(i, v, box);
                  return <circle key={`${id}${v}`} className="rs-dot" cx={x} cy={y} r={v === TOP ? 3 : 2.3} />;
                }),
              )}
              <g className="rs-fill">
                <path className="rs-light" ref={light} />
                <path className="rs-dark" ref={dark} />
                <path className="rs-rim" ref={edge} />
              </g>
            </svg>
            <Names box={box} active={active} />
            {RATING_IDS.map((id, i) => (
              <div
                key={id}
                ref={(el) => void (grips.current[i] = el)}
                className={`rs-grip${active === i && (i === 1 || i === 4) ? ' on' : ''}`}
                role="slider"
                tabIndex={0}
                aria-label={STAR_NAMES[id]}
                aria-valuemin={0}
                aria-valuemax={TOP}
                aria-valuenow={values[i]}
                aria-valuetext={values[i] ? `${values[i]} of ${TOP}` : 'not rated'}
                aria-orientation="vertical"
                data-rating={id}
                onKeyDown={(e) => onKey(e, i)}
              >
                <span className="rs-knob" style={{ '--dx': `${DIRS[i][0] * 13}px`, '--dy': `${DIRS[i][1] * 13}px`, '--i': i }}>
                  <span ref={(el) => void (numbers.current[i] = el)} />
                  <i style={{ rotate: `${i * 72}deg` }} />
                </span>
              </div>
            ))}
            <div className={`rs-bubble${active >= 0 ? ' on' : ''}`} ref={bubble} aria-hidden="true">
              <span>
                <b ref={bubbleN} />
              </span>
            </div>
          </>
        )}
      </div>
      <p className="rs-foot">{rated ? 'To clear one, push it back to the middle.' : 'Skip any you didn’t see.'}</p>
    </div>
  );
}

/* ---------- showing ---------- */
const SHOW = { pad: 20, above: 26, below: 28 };
const show1 = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

// One team's averages.
export function StarView({ value = {}, label = 'Ratings' }) {
  const root = useRef(null);
  const box = useBox(root, SHOW);
  const values = toValues(value);
  const shape = box && starPoints(values, box);
  const f = box && facets(shape, box);
  return (
    <div className="rs rs-view">
      <div className="rs-star" ref={root} style={box ? { height: box.height } : undefined} role="img" aria-label={`${label}: ${spokenAll(value)}`}>
        {box && (
          <>
            <svg className="rs-svg" width={box.width} height={box.height} viewBox={`0 0 ${box.width} ${box.height}`} aria-hidden="true">
              <Ghost box={box} />
              {values.some((v) => v > 0) && (
                <g className="rs-fill">
                  <path className="rs-light" d={f.light} />
                  <path className="rs-dark" d={f.dark} />
                  <path className="rs-rim" d={outline(shape)} />
                </g>
              )}
            </svg>
            <Names box={box} values={values} empty="not rated" />
            {values.map((v, i) => {
              if (!(v > 0)) return null;
              const [x, y] = pointAt(i, v, box);
              return (
                <span key={RATING_IDS[i]} className="rs-val" style={{ left: x, top: y }} aria-hidden="true">
                  {show1(Math.round(v * 10) / 10)}
                </span>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

// Two or three teams over each other: each its own color and its own kind of
// line, so they can be told apart without the colors. series: [{ name, value }].
export function StarCompare({ series }) {
  const root = useRef(null);
  const box = useBox(root, SHOW);
  return (
    <div className="rs rs-view rs-compare">
      <div className="rs-star" ref={root} style={box ? { height: box.height } : undefined} role="img" aria-label={series.map((t) => `${t.name}: ${spokenAll(t.value)}`).join('. ')}>
        {box && (
          <>
            <svg className="rs-svg" width={box.width} height={box.height} viewBox={`0 0 ${box.width} ${box.height}`} aria-hidden="true">
              <Ghost box={box} />
              {series.map((t, k) => {
                const values = toValues(t.value);
                if (!values.some((v) => v > 0)) return null;
                return (
                  <g key={t.name} className={`rs-s rs-s${k}`}>
                    <path d={outline(starPoints(values, box))} />
                    {values.map((v, i) => {
                      if (!(v > 0)) return null;
                      const [x, y] = pointAt(i, v, box);
                      return <Mark key={i} k={k} x={x} y={y} />;
                    })}
                  </g>
                );
              })}
            </svg>
            <Names box={box} />
          </>
        )}
      </div>
    </div>
  );
}
function Mark({ k, x, y }) {
  if (k === 0) return <circle cx={x} cy={y} r={5.5} />;
  if (k === 1) return <rect x={x - 5} y={y - 5} width={10} height={10} rx={1.5} transform={`rotate(45 ${x} ${y})`} />;
  return <path d={`M${x} ${y - 6.5}L${x + 6} ${y + 4.5}L${x - 6} ${y + 4.5}Z`} />;
}
// The sample of a team's line in a legend.
export const StarKey = ({ k }) => (
  <svg className={`rs-legend rs-s rs-s${k}`} width="34" height="16" viewBox="0 0 34 16" aria-hidden="true">
    <path d="M1 8H33" />
    <Mark k={k} x={17} y={8} />
  </svg>
);
export { spoken };
