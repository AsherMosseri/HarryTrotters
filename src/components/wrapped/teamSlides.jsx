// Season Wrapped's team part (4.0): four hands-on slides and a finale
// (functions/shared/wrapped.js slidesFor makes them from the team doc):
//   drive    Drive the season: drag the robot down the road from the first
//            lab day to today; moments pop open as it passes them and the
//            team's totals tick up on the dashboard
//   build    Build the robot: drag each part onto the outline (or tap it);
//            each unlocks a team number; the last one powers it on
//   trivia   three quick questions about the team's season (never saved)
//   crew     everyone with a Wrapped, shuffled: tap to flip name and title
//   mosaic   the season's lab log photos fly into a 32313 (<img> tiles in a
//            grid, never drawn into a canvas), topped up with team colors
//            and avatars when there are few
// Each waits for its reveal (useReveal), shows a hint when left alone and
// finishes by itself. Drags stay inside the slide (.wr-touch / .wr-grab).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../common.jsx';
import { addDay } from '../../../functions/shared/streaks.js';
import { dayText, hoursNum } from '../../../functions/shared/wrapped.js';
import { Hint, atEdge, drag, useReveal } from './playKit.jsx';
import { Kicker, Line } from './slides.jsx';

const first = (n) => String(n || '').split(' ')[0];
const HOUR = 3600000;
const hoursText = (ms) => (ms / HOUR >= 100 ? Math.round(ms / HOUR).toLocaleString('en-US') : hoursNum(ms));

// The size of an element, kept up to date.
function useSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', read);
      return () => window.removeEventListener('resize', read);
    }
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

// Our robot: a simple original drawing (a boxy bot with a screen face).
export function Bot({ moving = false, size = 64 }) {
  return (
    <svg className={`wr-bot${moving ? ' moving' : ''}`} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <line x1="32" y1="6" x2="32" y2="14" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="6" r="4" className="wr-bot-light" />
      <rect x="10" y="14" width="44" height="34" rx="9" fill="#f8fafc" stroke="#1e293b" strokeWidth="2.5" />
      <rect x="16" y="20" width="32" height="16" rx="5" fill="#1e293b" />
      <circle cx="25" cy="28" r="3.5" fill="#5eead4" />
      <circle cx="39" cy="28" r="3.5" fill="#5eead4" />
      <rect x="20" y="40" width="24" height="5" rx="2" fill="#f59e0b" />
      <g className="wr-wheel" style={{ transformOrigin: '18px 52px' }}>
        <circle cx="18" cy="52" r="8" fill="#1e293b" />
        <rect x="16.5" y="45" width="3" height="14" fill="#64748b" />
      </g>
      <g className="wr-wheel" style={{ transformOrigin: '46px 52px' }}>
        <circle cx="46" cy="52" r="8" fill="#1e293b" />
        <rect x="44.5" y="45" width="3" height="14" fill="#64748b" />
      </g>
    </svg>
  );
}

// ---------- Drive the season ----------
function Drive({ s, fx, play, onWait, out }) {
  const wrap = useRef(null);
  const { w, h } = useSize(wrap);
  // Up the screen on a phone (or any tall box), across on a wide one.
  const vertical = h > w * 1.05 || (typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.2);
  const days = useMemo(() => {
    const out2 = [];
    for (let d = s.from, i = 0; d <= s.to && i < 500; d = addDay(d, 1), i++) out2.push(d);
    return out2.length ? out2 : [s.from];
  }, [s.from, s.to]);
  // The team's totals up to each day (the dashboard).
  const cum = useMemo(() => {
    let hm = 0;
    let t = 0;
    let m = 0;
    return days.map((d) => {
      hm += Number(s.heat?.[d]) || 0;
      t += Number(s.tasksByDay?.[d]) || 0;
      m += Number(s.matchesByDay?.[d]) || 0;
      return [hm, t, m];
    });
  }, [days, s.heat, s.tasksByDay, s.matchesByDay]);
  const idxOf = useMemo(() => new Map(days.map((d, i) => [d, i])), [days]);
  // Where each moment sits on the road: by date, but spread out so close
  // ones don't pile up. The road between two moments stretches to match, so
  // the date under the robot is always right.
  const marks = useMemo(() => {
    const n = Math.max(1, days.length - 1);
    const list = s.moments.map((m) => {
      const t = m.id === 'end' ? 1 : (idxOf.get(m.day) ?? 0) / n;
      return { ...m, t, f: t };
    });
    const gap = Math.min(0.11, 0.92 / Math.max(1, list.length - 1));
    for (let i = 1; i < list.length; i++) list[i].f = Math.max(list[i].f, list[i - 1].f + gap);
    if (list.length) list[list.length - 1].f = Math.min(1, list[list.length - 1].f);
    for (let i = list.length - 2; i >= 0; i--) list[i].f = Math.min(list[i].f, list[i + 1].f - gap);
    for (const m of list) m.f = Math.max(0, m.f);
    return list;
  }, [s.moments, idxOf, days.length]);
  // Road position → how far through the season (0 to 1).
  const seasonAt = useMemo(() => {
    const pts = [[0, 0], ...marks.map((m) => [m.f, m.t]), [1, 1]].sort((a, b) => a[0] - b[0]);
    return (f) => {
      for (let i = 1; i < pts.length; i++) {
        if (f <= pts[i][0]) {
          const [f0, t0] = pts[i - 1];
          const [f1, t1] = pts[i];
          return f1 > f0 ? t0 + ((f - f0) / (f1 - f0)) * (t1 - t0) : t1;
        }
      }
      return 1;
    };
  }, [marks]);
  // The road: a gentle wave across (or up) the box, measured by length.
  const road = useMemo(() => {
    if (!w || !h) return null;
    const pad = vertical ? 34 : 40;
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      pts.push(vertical ? [w / 2 + Math.sin(t * Math.PI * 2.5) * w * 0.26, h - pad - t * (h - pad * 2)] : [pad + t * (w - pad * 2), h * 0.56 + Math.sin(t * Math.PI * 2.5) * h * 0.2]);
    }
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = len[len.length - 1];
    const at = (f) => {
      const target = Math.max(0, Math.min(1, f)) * total;
      let i = 1;
      while (i < len.length - 1 && len[i] < target) i++;
      const k = (target - len[i - 1]) / (len[i] - len[i - 1] || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
    };
    return { d: `M${pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L')}`, at, total };
  }, [w, h, vertical]);
  const [p, setP] = useState(out ? 1 : 0);
  const pRef = useRef(p);
  const [moving, setMoving] = useState(false);
  const moveT = useRef(0);
  const lastTouch = useRef(0);
  const autoOn = useRef(false);
  const reachedRef = useRef(out ? marks.length - 1 : 0);
  const [reached, setReached] = useState(reachedRef.current);
  const ended = useRef(out);
  const r = useReveal(onWait, {
    out,
    hintAt: 2200,
    autoAt: 4200,
    auto: () => {
      autoOn.current = true;
    },
  });
  const setPos = (v) => {
    const np = Math.max(0, Math.min(1, v));
    pRef.current = np;
    setP(np);
    setMoving(true);
    clearTimeout(moveT.current);
    moveT.current = setTimeout(() => setMoving(false), 160);
    let idx = 0;
    for (let i = 0; i < marks.length; i++) if (marks[i].f <= np + 1e-6) idx = i;
    if (idx !== reachedRef.current) {
      if (idx > reachedRef.current) {
        play('snap', idx / marks.length);
        const b = wrap.current?.getBoundingClientRect();
        const pt = road?.at(marks[idx].f);
        if (b && pt) fx?.burst({ x: b.left + pt[0], y: b.top + pt[1], n: 26, power: 280 });
        holdUntil.current = performance.now() + 900;
      }
      reachedRef.current = idx;
      setReached(idx);
    }
    if (np >= 0.999 && !ended.current) {
      ended.current = true;
      play('cheer');
      fx?.shower(80);
      r.finish();
    }
  };
  const holdUntil = useRef(0);
  // Driving by itself (once the hint has had its moment, and whenever
  // nobody has touched it for a few seconds).
  useEffect(() => {
    if (out) return undefined;
    let raf = 0;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (autoOn.current && now - lastTouch.current > 3500 && now > holdUntil.current && pRef.current < 1) setPos(pRef.current + dt * 0.085);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out, road]);
  useEffect(() => () => clearTimeout(moveT.current), []);
  const lastVroom = useRef(0);
  const down = (e) => {
    if (atEdge(e) && !e.target.closest('.wr-grab')) return;
    e.stopPropagation();
    if (!road) return;
    r.touch();
    lastTouch.current = performance.now();
    const p0 = pRef.current;
    drag(e, {
      move: (dx, dy) => {
        lastTouch.current = performance.now();
        r.touch();
        const along = vertical ? -dy : dx;
        setPos(p0 + (along / road.total) * 1.1);
        const now = performance.now();
        if (now - lastVroom.current > 160) {
          lastVroom.current = now;
          play('vroom', pRef.current);
        }
      },
      up: () => {
        lastTouch.current = performance.now();
      },
    });
  };
  const key = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      r.touch();
      lastTouch.current = performance.now();
      setPos(pRef.current + (e.key === 'ArrowUp' ? 0.05 : -0.05));
    }
  };
  const di = Math.max(0, Math.min(days.length - 1, Math.round(seasonAt(p) * (days.length - 1))));
  const [hm, tk, mt] = cum[di] || [0, 0, 0];
  const atEnd = p >= 0.999;
  const now = marks[reached] || marks[0];
  const bot = road ? road.at(p) : [0, 0];
  return (
    <div className="wr-body wr-drive">
      <Kicker>Drive the season</Kicker>
      <div className="wr-dash" role="group" aria-label="The team’s totals so far">
        <span>
          <b className="wr-pulse">{atEnd ? hoursText(s.totals.ms) : hoursText(hm * 60000)}</b>
          <small>hours together</small>
        </span>
        <span>
          <b className="wr-pulse">{(atEnd ? s.totals.tasks : tk).toLocaleString('en-US')}</b>
          <small>tasks finished</small>
        </span>
        <span>
          <b className="wr-pulse">{(atEnd ? s.totals.matches : mt).toLocaleString('en-US')}</b>
          <small>matches played</small>
        </span>
      </div>
      <div
        ref={wrap}
        className={`wr-road wr-touch${vertical ? ' up' : ''}`}
        onPointerDown={down}
        onKeyDown={key}
        tabIndex={0}
        role="slider"
        aria-label="Drive the robot through the season"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 100)}
        aria-valuetext={dayText(days[di])}
      >
        {road && (
          <svg className="wr-road-svg" width={w} height={h} aria-hidden="true">
            <path d={road.d} className="wr-road-base" />
            <path d={road.d} className="wr-road-lit" pathLength="1" style={{ strokeDasharray: `${p} 1` }} />
            <path d={road.d} className="wr-road-dash" />
          </svg>
        )}
        {road &&
          marks.map((m, i) => {
            const [x, y] = road.at(m.f);
            return (
              <span key={m.id} className={`wr-mark${i <= reached ? ' on' : ''}${i === reached ? ' now' : ''}`} style={{ left: x, top: y }} aria-hidden="true">
                {m.icon}
              </span>
            );
          })}
        {road && (
          <span className="wr-road-bot wr-grab" style={{ left: bot[0], top: bot[1] }} onPointerDown={down}>
            <Bot moving={moving} size={vertical ? 54 : 58} />
          </span>
        )}
        <span className="wr-road-day" aria-hidden="true">
          {dayText(days[di])}
        </span>
      </div>
      <div key={now.id} className="wr-moment" aria-live="polite">
        <span className="wr-moment-icon" aria-hidden="true">
          {now.icon}
        </span>
        <span>
          <b>{now.title}</b>
          <small>
            {dayText(now.day)} · {now.line}
          </small>
        </span>
      </div>
      {!r.done && <Hint on={r.hint}>{vertical ? 'Drag the robot up the road' : 'Drag the robot along the road'}</Hint>}
    </div>
  );
}

// ---------- Build the robot ----------
// Each part in the robot drawing's own coordinates (200 × 200), with the box
// its tray picture shows.
const ART = {
  chassis: {
    icon: '🧱',
    box: [44, 64, 112, 92],
    art: (
      <g>
        <rect x="50" y="70" width="100" height="80" rx="14" className="rb-body" />
        <circle cx="80" cy="94" r="8" className="rb-eye" />
        <circle cx="120" cy="94" r="8" className="rb-eye" />
        <circle cx="62" cy="80" r="3" className="rb-led" />
        <circle cx="138" cy="80" r="3" className="rb-led" />
      </g>
    ),
  },
  wheels: {
    icon: '🛞',
    box: [36, 134, 128, 52],
    art: (
      <g>
        <circle cx="64" cy="160" r="21" className="rb-tire" />
        <circle cx="64" cy="160" r="8" className="rb-hub" />
        <circle cx="136" cy="160" r="21" className="rb-tire" />
        <circle cx="136" cy="160" r="8" className="rb-hub" />
      </g>
    ),
  },
  battery: {
    icon: '🔋',
    box: [50, 42, 46, 32],
    art: (
      <g>
        <rect x="56" y="50" width="34" height="20" rx="3" className="rb-batt" />
        <rect x="90" y="56" width="4" height="8" rx="1" className="rb-batt" />
        <path d="M74 52 l-6 9 h5 l-3 8 l8 -10 h-5 l3 -7 z" className="rb-bolt" />
      </g>
    ),
  },
  camera: {
    icon: '📷',
    box: [106, 40, 42, 34],
    art: (
      <g>
        <rect x="112" y="48" width="30" height="22" rx="4" className="rb-cam" />
        <circle cx="127" cy="59" r="7" className="rb-lens" />
        <circle cx="137" cy="52" r="2" className="rb-led" />
      </g>
    ),
  },
  arm: {
    icon: '🦾',
    box: [142, 64, 50, 50],
    art: (
      <g>
        <path d="M148 98 L176 72 L184 80 L156 106 Z" className="rb-arm" />
        <circle cx="152" cy="102" r="6" className="rb-hub" />
      </g>
    ),
  },
  claw: {
    icon: '🦀',
    box: [168, 46, 32, 40],
    art: (
      <g>
        <path d="M178 74 L188 56 L194 59 L186 76 Z" className="rb-claw" />
        <path d="M182 80 L198 72 L199 78 L186 85 Z" className="rb-claw" />
        <circle cx="181" cy="77" r="4" className="rb-hub" />
      </g>
    ),
  },
  sign: {
    icon: '🔢',
    box: [58, 108, 84, 36],
    art: (
      <g>
        <rect x="62" y="114" width="76" height="26" rx="5" className="rb-sign" />
        <text x="100" y="133" textAnchor="middle" className="rb-sign-text">
          32313
        </text>
      </g>
    ),
  },
};
const TRAY = { chassis: [12, 16], wheels: [12, 50], battery: [12, 84], arm: [88, 16], claw: [88, 50], camera: [88, 84], sign: [50, 95] };
function Build({ s, fx, calm, play, music, onWait, out }) {
  const parts = s.parts.filter((x) => ART[x.id]);
  const [placed, setPlaced] = useState(() => new Set(out ? parts.map((x) => x.id) : []));
  const placedRef = useRef(placed);
  const [flying, setFlying] = useState({}); // id → { dx, dy, fly }
  const [last, setLast] = useState(null);
  const robot = useRef(null);
  const pieceEls = useRef({});
  const [on, setOn] = useState(out);
  const timer = useRef(0);
  const slotCenter = (id) => {
    const b = robot.current.getBoundingClientRect();
    const [x, y, bw, bh] = ART[id].box;
    return [b.left + ((x + bw / 2) / 200) * b.width, b.top + ((y + bh / 2) / 200) * b.height];
  };
  const place = (id) => {
    if (placedRef.current.has(id)) return;
    const next = new Set(placedRef.current).add(id);
    placedRef.current = next;
    setPlaced(next);
    setFlying((f) => ({ ...f, [id]: null }));
    setLast(id);
    play('snap', next.size / parts.length);
    if (next.size >= parts.length) {
      clearInterval(timer.current);
      setTimeout(
        () => {
          setOn(true);
          play('power');
          music?.peak();
          fx?.burst({ n: 120, power: 620 });
          setTimeout(() => fx?.shower(90), 500);
          r.finish();
        },
        calm ? 50 : 450,
      );
    }
  };
  const flyIn = (id) => {
    if (placedRef.current.has(id) || flying[id]?.fly) return;
    const el = pieceEls.current[id];
    if (!el || !robot.current) return place(id);
    const a = el.getBoundingClientRect();
    const [cx, cy] = slotCenter(id);
    const cur = flying[id] || { dx: 0, dy: 0 };
    setFlying((f) => ({ ...f, [id]: { dx: cur.dx + cx - (a.left + a.width / 2), dy: cur.dy + cy - (a.top + a.height / 2), fly: true } }));
    play('whoosh');
    setTimeout(() => place(id), calm ? 30 : 420);
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 6500,
    auto: () => {
      timer.current = setInterval(() => {
        const id = parts.find((x) => !placedRef.current.has(x.id))?.id;
        if (!id) return clearInterval(timer.current);
        flyIn(id);
      }, 700);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const down = (id) => (e) => {
    e.stopPropagation();
    if (placedRef.current.has(id)) return;
    r.touch();
    drag(e, {
      move: (dx, dy) => {
        r.touch();
        setFlying((f) => ({ ...f, [id]: { dx, dy, fly: false } }));
      },
      up: (dx, dy, moved) => {
        if (!moved) return flyIn(id);
        const el = pieceEls.current[id];
        const a = el?.getBoundingClientRect();
        const [cx, cy] = slotCenter(id);
        const near = a && Math.hypot(a.left + a.width / 2 - cx, a.top + a.height / 2 - cy) < Math.max(56, robot.current.getBoundingClientRect().width * 0.28);
        if (near) flyIn(id);
        else setFlying((f) => ({ ...f, [id]: { dx: 0, dy: 0, fly: true } }));
      },
    });
  };
  const lastPart = parts.find((x) => x.id === last);
  return (
    <div className="wr-body wr-build">
      <Kicker>Build the robot</Kicker>
      <div className="wr-build-row">
        <div className="wr-build-stage">
          <svg ref={robot} viewBox="0 0 200 200" className={`wr-robot${on ? ' on' : ''}`} role="img" aria-label={on ? 'Our robot, powered on' : `Robot: ${placed.size} of ${parts.length} parts on`}>
            {parts.map((x) => (
              <g key={x.id} data-part={x.id} className={placed.has(x.id) ? 'rb-on' : 'rb-ghost'}>
                {ART[x.id].art}
              </g>
            ))}
          </svg>
          {parts.map((x, i) => {
            if (placed.has(x.id)) return null;
            const [bx, by, bw, bh] = ART[x.id].box;
            const [tx, ty] = TRAY[x.id] || [50, 50];
            const f = flying[x.id];
            return (
              <button
                key={x.id}
                type="button"
                ref={(el) => (pieceEls.current[x.id] = el)}
                data-part={x.id}
                className={`wr-piece wr-grab${f?.fly ? ' fly' : ''}${f && !f.fly ? ' held' : ''}`}
                style={{ left: `${tx}%`, top: `${ty}%`, '--dx': `${f?.dx || 0}px`, '--dy': `${f?.dy || 0}px`, '--i': i }}
                onPointerDown={down(x.id)}
                onClick={(e) => e.detail === 0 && flyIn(x.id)}
                aria-label={`Put on the ${x.name.toLowerCase()}`}
              >
                <svg viewBox={`${bx} ${by} ${bw} ${bh}`} aria-hidden="true" className="wr-piece-art rb-on">
                  {ART[x.id].art}
                </svg>
                <small>{x.name}</small>
              </button>
            );
          })}
        </div>
        <div className="wr-build-side">
          <div className="wr-unlock" aria-live="polite">
            {on ? (
              <>
                <b className="wr-unlock-v">32313</b>
                <span>Powered by all of us. ⚡</span>
              </>
            ) : lastPart ? (
              <div key={lastPart.id} className="wr-unlock-in">
                <span className="wr-unlock-icon" aria-hidden="true">
                  {ART[lastPart.id].icon}
                </span>
                <span>
                  <b className="wr-unlock-v wr-pulse">{lastPart.value}</b> <em>{lastPart.label}</em>
                  <small>{lastPart.line}</small>
                </span>
              </div>
            ) : (
              <span className="wr-unlock-none">Each part unlocks one of the team’s numbers.</span>
            )}
          </div>
          <ul className="wr-chips" aria-label="Unlocked">
            {parts.map((x) => (
              <li key={x.id} className={placed.has(x.id) ? 'on' : ''}>
                <span aria-hidden="true">{ART[x.id].icon}</span>
                <b>{placed.has(x.id) ? x.value : '?'}</b>
                <small>{x.label}</small>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {!r.done && <Hint on={r.hint}>Drag each part onto the robot (or tap it)</Hint>}
    </div>
  );
}

// ---------- Team trivia ----------
function Trivia({ s, fx, play, onWait, out }) {
  const qs = s.questions;
  const [qi, setQi] = useState(out ? qs.length : 0);
  const [picked, setPicked] = useState(null); // the choice you tapped
  const [score, setScore] = useState(0);
  const [hint, setHint] = useState(false);
  const r = useReveal(onWait, { out, hintAt: 999999, autoAt: 90000 });
  const q = qs[qi];
  useEffect(() => {
    if (out) return undefined;
    if (qi >= qs.length) {
      if (!r.doneRef.current) {
        if (score === qs.length) {
          play('cheer');
          fx?.shower(80);
        } else play('chime');
        r.finish();
      }
      return undefined;
    }
    // No clock: take your time. A hint if you haven't picked yet.
    if (picked == null) {
      const h = setTimeout(() => setHint(true), 4500);
      return () => clearTimeout(h);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qi, picked, out]);
  // The next question comes when you ask for it (time to read the answer).
  const onward = (e) => {
    e.stopPropagation();
    play('tick');
    setPicked(null);
    setHint(false);
    setQi((i) => i + 1);
  };
  const choose = (c, e) => {
    e.stopPropagation();
    if (picked != null) return;
    setPicked(c);
    if (c === q.answer) {
      setScore((x) => x + 1);
      play('cheer');
      const b = e.currentTarget.getBoundingClientRect();
      fx?.burst({ x: b.left + b.width / 2, y: b.top + b.height / 2, n: 60, power: 460 });
    } else play('wrong');
  };
  if (qi >= qs.length)
    return (
      <div className="wr-body wr-trivia">
        <Kicker>Team trivia</Kicker>
        <span className="wr-giant wr-bob" aria-hidden="true">
          {score === qs.length ? '🏆' : score >= qs.length - 1 ? '🎉' : score > 0 ? '🙌' : '🤓'}
        </span>
        <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
          You got {score} of {qs.length}
        </h2>
        <Line i={2} className="wr-strong">
          {score === qs.length ? 'Team expert. Nobody knows this season like you.' : score > 0 ? 'Not bad at all. Now you know the rest!' : 'Now you know. Next season, you’ll ace it.'}
        </Line>
      </div>
    );
  return (
    <div className="wr-body wr-trivia">
      <Kicker>Team trivia</Kicker>
      <div className="wr-dots" aria-label={`Question ${qi + 1} of ${qs.length}`}>
        {qs.map((x, i) => (
          <i key={x.id} className={i < qi ? 'done' : i === qi ? 'now' : ''} />
        ))}
      </div>
      <div key={qi} className="wr-q-card">
        <h2 className="wr-h">{q.q}</h2>
        <div className={`wr-q-choices${q.big ? ' big' : ''}`} role="group" aria-label="Answers">
          {q.choices.map((c, i) => (
            <button
              key={c}
              type="button"
              className={`wr-q-choice${picked != null && c === q.answer ? (picked === c ? ' is-right' : ' is-answer') : ''}${picked === c && c !== q.answer ? ' is-wrong' : ''}`}
              style={{ '--i': i }}
              onClick={(e) => choose(c, e)}
              disabled={picked != null}
            >
              {c}
            </button>
          ))}
        </div>
        <p className="wr-q-say" aria-live="polite">
          {picked == null ? '' : picked === q.answer ? `Yes! ${q.say}` : `So close! It was ${q.answer}. ${q.say}`}
        </p>
        {picked != null && (
          <button type="button" className="wr-q-next" onClick={onward}>
            {qi + 1 < qs.length ? 'Next question' : 'See your score'} <span aria-hidden="true">›</span>
          </button>
        )}
      </div>
      {picked == null && <Hint on={hint}>Tap an answer</Hint>}
    </div>
  );
}

// ---------- Tap your teammates ----------
function Crew({ s, name, play, onWait, out }) {
  const [order] = useState(() => {
    const a = [...s.crew];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  });
  const [flipped, setFlipped] = useState(() => new Set(out ? order.map((c) => c.name) : []));
  const flippedRef = useRef(flipped);
  const timer = useRef(0);
  const box = useRef(null);
  const { w, h } = useSize(box);
  const need = Math.min(3, order.length);
  const flip = (n, keep = false) => {
    const next = new Set(flippedRef.current);
    if (next.has(n) && !keep) next.delete(n);
    else next.add(n);
    flippedRef.current = next;
    setFlipped(next);
    play('flip');
    if (next.size >= need) r.finish();
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 6500,
    auto: () => {
      timer.current = setInterval(() => {
        const c = order.find((x) => !flippedRef.current.has(x.name));
        if (!c) return clearInterval(timer.current);
        flip(c.name, true);
      }, 130);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  // The biggest cards that fit them all.
  const gap = 8;
  let best = { cols: 1, cw: 60 };
  if (w && h)
    for (let cols = 1; cols <= order.length; cols++) {
      const rows = Math.ceil(order.length / cols);
      const cw = Math.min((w - gap * (cols - 1)) / cols, ((h - gap * (rows - 1)) / rows) * 0.82, 150);
      if (cw > best.cw || cols === 1) best = { cols, cw };
    }
  const me = name;
  return (
    <div className="wr-body wr-crew">
      <Kicker>Tap your teammates</Kicker>
      <div ref={box} className="wr-crew-box">
        <div className="wr-crew-grid" style={{ width: `${best.cols * Math.floor(best.cw) + (best.cols - 1) * 8}px`, '--cw': `${Math.floor(best.cw)}px` }}>
          {order.map((c, i) => {
            const isMe = c.name === me;
            const open = flipped.has(c.name);
            return (
              <button
                key={c.name}
                type="button"
                className={`wr-mate${open ? ' open' : ''}${isMe ? ' me' : ''}`}
                style={{ '--i': i }}
                onClick={(e) => {
                  e.stopPropagation();
                  r.touch();
                  flip(c.name);
                }}
                aria-pressed={open}
                aria-label={open ? `${c.name}${isMe ? ' (you)' : ''}: ${c.title}` : `${first(c.name)}${isMe ? ' (you)' : ''}: tap to flip`}
              >
                <span className="wr-mate-in">
                  <span className="wr-mate-front">
                    <Avatar name={c.name} size={Math.round(best.cw * 0.6)} decoration="" />
                    {isMe && <em>You</em>}
                  </span>
                  <span className="wr-mate-back">
                    <span className="wr-mate-emoji" aria-hidden="true">
                      {c.emoji}
                    </span>
                    <b>{isMe ? 'You' : first(c.name)}</b>
                    <small>{c.title}</small>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {r.done ? (
        <Line i={0} className="wr-strong">
          {order.length} of us. Every one a different kind of awesome.
        </Line>
      ) : (
        <Hint on={r.hint}>Tap anyone to flip their card</Hint>
      )}
    </div>
  );
}

// ---------- the 32313 mosaic ----------
const DIGITS = {
  3: ['111', '001', '111', '001', '111'],
  2: ['111', '001', '111', '100', '111'],
  1: ['010', '110', '010', '010', '111'],
};
const FILL = ['#ffd166', '#f72585', '#7b61ff', '#06d6a0', '#4cc9f0', '#ff9f1c'];
// The cells of "32313" (on one line, or two on a tall screen).
function cellsFor(twoLines) {
  const out2 = [];
  const lines = twoLines ? ['323', '13'] : ['32313'];
  const width = Math.max(...lines.map((l) => l.length * 4 - 1));
  lines.forEach((line, li) => {
    const off = Math.floor((width - (line.length * 4 - 1)) / 2);
    [...line].forEach((d, di) =>
      DIGITS[d].forEach((row, ry) =>
        [...row].forEach((v, rx) => {
          if (v === '1') out2.push({ col: off + di * 4 + rx, row: li * 6 + ry });
        }),
      ),
    );
  });
  return { cells: out2, cols: width, rows: lines.length * 6 - 1 };
}
function Mosaic({ s, fx, calm, play, music, onWait, out }) {
  const box = useRef(null);
  const { w, h } = useSize(box);
  const twoLines = w > 0 && w < h * 1.3;
  const { cells, cols, rows } = useMemo(() => cellsFor(twoLines), [twoLines]);
  const [go, setGo] = useState(out);
  const [landed, setLanded] = useState(out);
  const [zoom, setZoom] = useState(null);
  const [broken, setBroken] = useState(() => new Set());
  const r = useReveal(onWait, { out, hintAt: 999999, autoAt: 20000 });
  const gap = 3;
  const tile = w && h ? Math.max(8, Math.floor(Math.min((w - gap * (cols - 1)) / cols, (h - gap * (rows - 1)) / rows, 72))) : 0;
  // Where each tile flies in from, and in what order it lands.
  const flights = useMemo(() => {
    let seedN = 7;
    const rnd = () => {
      seedN = (seedN * 16807) % 2147483647;
      return seedN / 2147483647;
    };
    const order = cells.map((_, i) => i).sort(() => rnd() - 0.5);
    const turn = new Map(order.map((v, i) => [v, i]));
    return cells.map((_, i) => ({ x: (rnd() - 0.5) * 900, y: (rnd() - 0.2) * 900, rot: (rnd() - 0.5) * 540, delay: turn.get(i) * 32 }));
  }, [cells]);
  useEffect(() => {
    if (out || !tile) return undefined;
    const t1 = setTimeout(() => setGo(true), 450);
    const total = 450 + (calm ? 300 : cells.length * 32 + 1000);
    const t2 = setTimeout(() => {
      setLanded(true);
      music?.peak();
      play('power');
      fx?.burst({ n: 130, power: 680 });
      setTimeout(() => fx?.shower(100), 400);
      r.finish();
    }, total);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out, !!tile]);
  const crew = s.crew || [];
  const content = (i) => {
    const url = s.photos[i];
    if (url && !broken.has(i)) return { url };
    const k = i - s.photos.length;
    if (crew.length && k % 3 === 1) return { avatar: crew[Math.abs(k) % crew.length] };
    return { color: FILL[Math.abs(k) % FILL.length] };
  };
  const z = zoom != null ? content(zoom) : null;
  return (
    <div className="wr-body wr-mosaic">
      <Kicker>The season in photos</Kicker>
      <div ref={box} className="wr-mosaic-box">
        {tile > 0 && (
          <div className={`wr-mosaic-grid${go ? ' go' : ''}${landed ? ' landed' : ''}`} style={{ width: cols * tile + (cols - 1) * gap, height: rows * tile + (rows - 1) * gap }} role="img" aria-label={`32313, made of ${Math.min(s.photos.length, cells.length)} lab log photos`}>
            {cells.map((c, i) => {
              const f = flights[i];
              const ct = content(i);
              return (
                <button
                  key={i}
                  type="button"
                  className="wr-tile2"
                  tabIndex={landed ? 0 : -1}
                  aria-label={ct.url ? `Photo ${i + 1}` : ct.avatar ? first(ct.avatar) : 'Team colors'}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!landed) return;
                    setZoom(i);
                    play('pop');
                  }}
                  style={{ left: c.col * (tile + gap), top: c.row * (tile + gap), width: tile, height: tile, '--fx': `${f.x}px`, '--fy': `${f.y}px`, '--fr': `${f.rot}deg`, '--d': `${f.delay}ms`, background: ct.color }}
                >
                  {ct.url && <img src={ct.url} alt="" draggable="false" loading="eager" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken((b) => new Set(b).add(i))} />}
                  {ct.avatar && <Avatar name={ct.avatar} size={tile} decoration="" />}
                </button>
              );
            })}
          </div>
        )}
        {z && (
          <button type="button" className="wr-zoom" onClick={() => setZoom(null)} aria-label="Close the photo">
            <span className="wr-zoom-card">
              {z.url ? <img src={z.url} alt="" draggable="false" referrerPolicy="no-referrer" /> : z.avatar ? <Avatar name={z.avatar} size={180} decoration="" /> : <i style={{ background: z.color }} />}
            </span>
          </button>
        )}
      </div>
      {landed ? (
        <>
          <Line i={0} className="wr-strong">
            {s.photos.length >= 8 ? `${Math.min(s.photos.length, cells.length)} lab log photos. One 32313.` : 'One team. One 32313.'}
          </Line>
          <Line i={1} className="wr-tease">
            {s.photos.length >= 8 ? 'That’s us. Tap any photo to look closer. 🐴' : 'Next season, add photos to your lab logs and they’ll land here. 📸'}
          </Line>
        </>
      ) : (
        <p className="wr-hint2">Here they come…</p>
      )}
    </div>
  );
}

export const TEAM_SLIDES = { drive: Drive, build: Build, trivia: Trivia, crew: Crew, mosaic: Mosaic };
