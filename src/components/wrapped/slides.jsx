// Season Wrapped's slides (functions/shared/wrapped.js slidesFor makes the
// list): every kind has its own layout, colors and way of coming in, and
// something to do with your finger (playKit.jsx): hold the battery, swipe the
// calendar, tear the page, spin the donut, grow the bars, stack the boxes,
// deal the cards, high-five your crew, ping the radar, draw the tallies, pull
// the lever, tear the tickets, feed your pet, press start, catch the coins,
// pop the emoji, open the app, scratch your title. Left alone, each finishes by itself.
// The team's slides are in teamSlides.jsx. The story (WrappedStory.jsx)
// shows one at a time and passes:
//   s            the slide          me, team, win, name   the numbers and who
//   fx           the effects canvas (null when calm)      calm   Reduce Motion / Animations off
//   play         a sound (fx.js; quiet while the music is muted)
//   music        the music (music.js: peak(), for the big moments)
//   out          this is the slide going out (show it finished, no clocks)
//   onWait(bool) the slide is waiting (its reveal isn't done): Skip shows, not Next
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../common.jsx';
import { PetArt } from '../PetArt.jsx';
import { HOUR } from '../../../functions/shared/hours.js';
import { addDay, weekStart } from '../../../functions/shared/streaks.js';
import { dayText, hoursNum, monthText, rangeText, seed, weekdayText } from '../../../functions/shared/wrapped.js';
import { Hint, atEdge, drag, useReveal } from './playKit.jsx';
import { Coin } from '../Coin.jsx';

const first = (n) => String(n || '').split(' ')[0];
const plural = (n, one, many = `${one}s`) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const whole = (n) => Math.round(n).toLocaleString('en-US');
export const oneDecimal = (n) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, ''));

// A number that counts up when the slide comes in (straight to it when calm).
export function Count({ to, ms = 1300, delay = 0, calm, format = whole, onDone, className = '' }) {
  const ref = useRef(null);
  const done = useRef(onDone);
  done.current = onDone;
  const fmt = useRef(format);
  fmt.current = format;
  useLayoutEffect(() => {
    const el = ref.current;
    const target = Number(to) || 0;
    if (calm || !target) {
      el.textContent = fmt.current(target);
      done.current?.();
      return undefined;
    }
    el.textContent = fmt.current(0);
    let raf = 0;
    let t0 = 0;
    const timer = setTimeout(() => {
      const step = (now) => {
        t0 ||= now;
        const k = Math.min(1, (now - t0) / ms);
        el.textContent = fmt.current(k === 1 ? target : target * (1 - (1 - k) ** 4));
        if (k < 1) raf = requestAnimationFrame(step);
        else done.current?.();
      };
      raf = requestAnimationFrame(step);
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [to, ms, delay, calm]);
  return <span ref={ref} className={`wr-count ${className}`} role="text" aria-label={fmt.current(Number(to) || 0)} />;
}

// Shapes floating in the background, a different set for each slide. They
// drift a little with your finger (the story sets --px/--py).
const SHAPES = ['circle', 'ring', 'star', 'squiggle', 'tri', 'plus', 'dot'];
export function Floaters({ id, n = 8 }) {
  const list = useMemo(() => {
    let h = seed(id) || 1;
    const r = () => {
      h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
      return (h % 1000) / 1000;
    };
    return Array.from({ length: n }, (_, i) => ({ shape: SHAPES[(i + Math.floor(r() * 7)) % SHAPES.length], x: r() * 90, y: r() * 90, s: 18 + r() * 64, d: 6 + r() * 8, delay: -r() * 8, depth: 0.4 + r() * 1.4, rot: Math.round(r() * 360) }));
  }, [id, n]);
  return (
    <div className="wr-floaters" aria-hidden="true">
      {list.map((f, i) => (
        <i key={i} className={`wr-fl wr-fl-${f.shape}`} style={{ left: `${f.x}%`, top: `${f.y}%`, width: f.s, height: f.s, '--d': `${f.d}s`, '--delay': `${f.delay}s`, '--depth': f.depth, '--rot': `${f.rot}deg` }} />
      ))}
    </div>
  );
}

// Text that comes in a line at a time (--i: its turn).
export function Line({ i = 0, className = '', children }) {
  if (children == null || children === '' || children === false) return null;
  return (
    <p className={`wr-line ${className}`} style={{ '--i': i }}>
      {children}
    </p>
  );
}
export const Kicker = ({ children, i = 0 }) => (
  <p className="wr-kicker wr-line" style={{ '--i': i }}>
    {children}
  </p>
);

// ---------- hello ----------
// Waits for the first tap ("Tap to start"): that tap also starts the music.
function Intro({ s, win, name, play, team, onWait, out }) {
  const [gallop, setGallop] = useState(0);
  const taps = useRef([]);
  useEffect(() => {
    if (out) return undefined;
    onWait?.(true);
    return () => onWait?.(false);
  }, [out, onWait]);
  // Easter egg: tap the dates three times quickly.
  const tapDates = (e) => {
    e.stopPropagation();
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 900), now];
    if (taps.current.length >= 3) {
      taps.current = [];
      setGallop((g) => g + 1);
      play('whoosh');
    }
  };
  const title = `${win?.sid || ''} Wrapped`.trim();
  return (
    <div className="wr-body wr-intro">
      <Kicker>Harry Trotters · Season</Kicker>
      <h1 className="wr-mega" aria-label={title}>
        {title.split(' ').map((word, w, all) => (
          <span key={w} className="wr-word" aria-hidden="true">
            {[...word].map((ch, i) => (
              <span key={i} className="wr-pop" style={{ '--i': all.slice(0, w).join('').length + i }}>
                {ch}
              </span>
            ))}
          </span>
        ))}
      </h1>
      <Line i={3} className="wr-hello">
        Hey {first(name)} 👋
      </Line>
      <button type="button" className="wr-dates wr-line" style={{ '--i': 4 }} onClick={tapDates} aria-label={`The season: ${rangeText(s.from, s.to)}`}>
        📅 {rangeText(s.from, s.to)}
      </button>
      <Line i={5}>
        {s.empty
          ? 'Your story is just getting started. Here’s the team’s season.'
          : s.late
            ? `You joined in ${monthText(s.firstDay)}. Here’s everything you packed in since.`
            : `${s.days} days.${team?.people ? ` ${team.people} people.` : ''} One robot. Let’s look back.`}
      </Line>
      <p className="wr-hint wr-line" style={{ '--i': 7 }}>
        <span className="wr-hand" aria-hidden="true">
          👆
        </span>{' '}
        Tap to start <span aria-hidden="true">🎵</span>
      </p>
      {gallop > 0 && (
        <span key={gallop} className="wr-gallop" aria-hidden="true">
          🐴💨
        </span>
      )}
    </div>
  );
}

// Nothing yet: tap the sprout and it grows.
function Warm({ name, play }) {
  const [grow, setGrow] = useState(0);
  return (
    <div className="wr-body wr-warm">
      <button
        type="button"
        className="wr-sprout"
        aria-label="Water the sprout"
        onClick={(e) => {
          e.stopPropagation();
          setGrow((g) => Math.min(4, g + 1));
          play('rise', grow / 4);
        }}
      >
        <span key={grow} className={`wr-giant wr-bob${grow ? ' wr-grow' : ''}`} style={{ '--g': 1 + grow * 0.12 }} aria-hidden="true">
          {grow >= 4 ? '🌳' : grow >= 2 ? '🌿' : '🌱'}
        </span>
      </button>
      <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
        {first(name)}, your season story starts now.
      </h2>
      <Line i={2}>Every robot starts with one bolt. Next season, the slides are yours.</Line>
      <Line i={3} className="wr-strong">
        Meanwhile, look what the team did. 👇
      </Line>
      <p className="wr-hint2">{grow >= 4 ? 'Look at it go! 🌳' : 'Psst: tap the sprout.'}</p>
    </div>
  );
}

// ---------- lab time ----------
function Guess({ s, fx, play, onWait }) {
  const [picked, setPicked] = useState(null);
  useEffect(() => onWait?.(picked == null), [picked, onWait]);
  useEffect(() => () => onWait?.(false), [onWait]);
  const choose = (n, e) => {
    e.stopPropagation();
    if (picked != null) return;
    setPicked(n);
    if (n === s.answer) {
      play('cheer');
      const r = e.currentTarget.getBoundingClientRect();
      fx?.burst({ x: r.left + r.width / 2, y: r.top + r.height / 2, n: 60 });
    } else play('wrong');
  };
  const right = picked === s.answer;
  return (
    <div className="wr-body wr-guess">
      <Kicker>Quick, guess first</Kicker>
      <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
        How many hours were you at the lab this season?
      </h2>
      <div className="wr-choices" role="group" aria-label="Your guess">
        {s.choices.map((n, i) => (
          <button
            key={n}
            type="button"
            className={`wr-choice${picked === n ? (right ? ' right' : ' wrong') : ''}${picked != null && n === s.answer ? ' answer' : ''}`}
            style={{ '--i': i + 2 }}
            onClick={(e) => choose(n, e)}
            disabled={picked != null && picked !== n && n !== s.answer}
          >
            {n} h
          </button>
        ))}
      </div>
      <p className="wr-line wr-guess-say" aria-live="polite" style={{ '--i': 5 }}>
        {picked == null ? 'No peeking. 🙈' : right ? 'Nailed it! You know yourself. 🎯' : `Not quite! It was about ${s.answer}.`}
      </p>
    </div>
  );
}

// Hours: hold the battery to charge it, then it bursts into the count.
function Hours({ s, fx, calm, play, onWait, out }) {
  const h = s.ms / HOUR;
  const movies = Math.min(12, Math.floor(h / 2));
  const [charge, setCharge] = useState(out ? 1 : 0);
  const holding = useRef(false);
  const autoOn = useRef(false);
  const raf = useRef(0);
  const level = useRef(out ? 1 : 0);
  const r = useReveal(onWait, { out, autoAt: 6000, auto: () => run(true) });
  const loop = () => {
    let last = performance.now();
    let lastSound = -1;
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!holding.current && !autoOn.current) {
        raf.current = 0;
        return;
      }
      level.current = Math.min(1, level.current + dt * (autoOn.current ? 0.75 : 0.9));
      setCharge(level.current);
      const notch = Math.floor(level.current * 12);
      if (notch !== lastSound) {
        lastSound = notch;
        play('rise', level.current);
      }
      if (level.current >= 1) {
        raf.current = 0;
        holding.current = false;
        autoOn.current = false;
        play('pop');
        fx?.burst({ n: 90 });
        r.finish();
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    if (!raf.current) raf.current = requestAnimationFrame(step);
  };
  const run = (auto) => {
    if (r.doneRef.current) return;
    if (auto) autoOn.current = true;
    loop();
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const down = (e) => {
    e.stopPropagation();
    if (r.done) return;
    r.touch();
    holding.current = true;
    run(false);
    drag(e, {
      up: () => {
        holding.current = false;
      },
    });
  };
  return (
    <div className={`wr-body wr-hours${r.done ? ' done' : ''}`}>
      <Kicker>This season you spent</Kicker>
      <button
        type="button"
        className={`wr-battery wr-grab${holding.current ? ' on' : ''}`}
        style={{ '--c': r.done ? 1 : charge }}
        aria-label={r.done ? `${oneDecimal(h)} hours` : 'Hold to charge'}
        onPointerDown={down}
        onClick={(e) => e.detail === 0 && run(true)}
      >
        <i className="wr-battery-fill" />
        <span className="wr-battery-bolt" aria-hidden="true">
          ⚡
        </span>
        <b className="wr-battery-pct">{r.done ? '100%' : `${Math.round(charge * 100)}%`}</b>
      </button>
      {r.done ? (
        <>
          <div className="wr-big-wrap">
            <span className="wr-pulse">
              <Count to={h} calm={calm} ms={1500} format={oneDecimal} className="wr-big" />
            </span>
            <span className="wr-unit">hours at the lab</span>
          </div>
          <Line i={2} className="wr-strong">
            {s.inDays}
          </Line>
          {s.compare && (
            <div className="wr-movies wr-line" style={{ '--i': 3 }} aria-label={s.compare}>
              <span aria-hidden="true">
                {Array.from({ length: Math.max(1, movies) }, (_, i) => (
                  <i key={i} style={{ '--j': i }}>
                    🎬
                  </i>
                ))}
              </span>
              <p>{s.compare}</p>
            </div>
          )}
          <Line i={5} className="wr-tease">
            {s.tease}
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Hold the battery to charge it up</Hint>
      )}
    </div>
  );
}

// The calendar: swipe across it to light up the days; tap a day for its hours.
function Heat({ s, play, onWait, out }) {
  const { weeks, max } = useMemo(() => {
    const start = weekStart(s.from);
    const cols = [];
    let peak = 1;
    for (const v of Object.values(s.heat || {})) peak = Math.max(peak, v);
    for (let w = start, i = 0; w <= s.to && i < 60; w = addDay(w, 7), i++) cols.push(Array.from({ length: 7 }, (_, d) => addDay(w, d)));
    return { weeks: cols, max: peak };
  }, [s.from, s.to, s.heat]);
  const [lit, setLit] = useState(out ? 999 : 0);
  const [tip, setTip] = useState(null);
  const litRef = useRef(lit);
  const timer = useRef(0);
  const r = useReveal(onWait, {
    out,
    autoAt: 5500,
    auto: () => {
      timer.current = setInterval(() => {
        light(litRef.current + 1);
        if (litRef.current >= weeks.length) clearInterval(timer.current);
      }, Math.max(25, 1300 / weeks.length));
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const light = (n) => {
    const v = Math.min(weeks.length, n);
    if (v <= litRef.current) return;
    litRef.current = v;
    setLit(v);
    play('rise', v / weeks.length);
    if (v >= weeks.length) {
      play('chime');
      r.finish();
    }
  };
  const gridRef = useRef(null);
  const colAt = (x) => {
    const b = gridRef.current.getBoundingClientRect();
    return Math.floor(((x - b.left) / b.width) * weeks.length) + 1;
  };
  const down = (e) => {
    if (atEdge(e)) return;
    r.touch();
    const cell = e.target.closest?.('[data-day]');
    if (r.done || litRef.current >= weeks.length) {
      if (cell) showTip(cell.dataset.day);
      return;
    }
    light(colAt(e.clientX));
    drag(e, {
      move: (dx, dy, ev) => {
        r.touch();
        light(colAt(ev.clientX));
      },
      up: (dx, dy, moved) => !moved && cell && showTip(cell.dataset.day),
    });
  };
  const showTip = (day) => {
    const m = s.heat?.[day] || 0;
    setTip({ day, text: m ? `${weekdayText(day)}: ${hoursNum(m * 60000)} h at the lab` : `${weekdayText(day)}: a day off` });
    play('tick');
  };
  const allLit = r.done || lit >= weeks.length;
  return (
    <div className="wr-body wr-heat">
      <Kicker>Your season, day by day</Kicker>
      <div
        ref={gridRef}
        className="wr-cal wr-touch"
        style={{ '--cols': weeks.length }}
        role="img"
        aria-label={`Days at the lab, lit up. Longest streak: ${s.weeks} weeks in a row.`}
        onPointerDown={down}
      >
        {weeks.map((col, wi) =>
          col.map((day) => {
            const v = s.heat?.[day] || 0;
            const outside = day < s.from || day > s.to;
            const lvl = v ? Math.min(4, 1 + Math.floor((v / max) * 4)) : 0;
            return <i key={day} data-day={outside ? undefined : day} className={`wr-cell l${lvl}${outside ? ' out' : ''}${allLit || wi < lit ? ' on' : ''}${tip?.day === day ? ' tip' : ''}`} />;
          }),
        )}
      </div>
      <p className="wr-tip" aria-live="polite">
        {tip ? tip.text : allLit ? 'Tap any day to see its hours.' : ''}
      </p>
      {allLit ? (
        <>
          <div className="wr-streak wr-line" style={{ '--i': 1 }}>
            <span className="wr-flame" aria-hidden="true">
              🔥
            </span>
            <span>
              <b>{plural(s.weeks, 'week')}</b> in a row
              {s.daily > 1 && <small>and {s.daily} days straight</small>}
            </span>
          </div>
          <Line i={2} className="wr-tease">
            {s.weeks >= 8 ? 'Consistency? You invented it.' : s.weeks >= 3 ? 'You kept showing up. That’s the whole secret.' : 'Every visit counted.'}
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Swipe across the calendar to light it up</Hint>
      )}
    </div>
  );
}

// Your biggest day: drag the cover page down to tear it off.
function Busiest({ s, play, onWait, out }) {
  const d = s.day.slice(8, 10);
  const [pull, setPull] = useState(0);
  const [torn, setTorn] = useState(out);
  const tear = () => {
    if (torn) return;
    setTorn(true);
    play('rip');
    setTimeout(() => play('pop'), 350);
    r.finish();
  };
  const r = useReveal(onWait, { out, autoAt: 5000, auto: tear });
  const down = (e) => {
    e.stopPropagation();
    r.touch();
    drag(e, {
      move: (dx, dy) => setPull(Math.max(0, Math.min(160, dy))),
      up: (dx, dy, moved) => {
        if (!moved || dy > 60) tear();
        setPull(0);
      },
    });
  };
  return (
    <div className="wr-body wr-busiest">
      <Kicker>Your biggest day</Kicker>
      <div className="wr-pages">
        <div className="wr-page" role="img" aria-label={weekdayText(s.day)}>
          <span className="wr-page-top">{monthText(s.day).toUpperCase()}</span>
          <b>{Number(d)}</b>
          <span className="wr-page-wd">{weekdayText(s.day).split(',')[0]}</span>
          <i className="wr-page-tear" aria-hidden="true" />
        </div>
        {!out && (
          <button
            type="button"
            className={`wr-page wr-cover wr-grab${torn ? ' gone' : ''}`}
            style={torn ? undefined : { '--pull': `${pull}px`, '--pull-n': pull }}
            aria-label="Tear off the page"
            onPointerDown={down}
            onClick={(e) => e.detail === 0 && tear()}
            tabIndex={torn ? -1 : 0}
          >
            <span className="wr-page-top">WHICH DAY?</span>
            <b>?</b>
            <span className="wr-page-wd">Drag me down</span>
          </button>
        )}
      </div>
      {torn ? (
        <>
          <Line i={1} className="wr-strong">
            {hoursNum(s.ms)} hours in one day. Legend behavior.
          </Line>
          {s.weekday && <Line i={2}>And {s.weekday}? Those were totally your thing.</Line>}
        </>
      ) : (
        <Hint on={r.hint}>Pull the page down to tear it off</Hint>
      )}
    </div>
  );
}

// Where your time went: spin the donut; it lands on your top area.
const DONUT = ['#ffd166', '#06d6a0', '#4cc9f0', '#f72585', '#ff9f1c'];
function Donut({ s, play, calm, onWait, out }) {
  const total = s.areas.reduce((t, a) => t + a.ms, 0) || 1;
  const C = 2 * Math.PI * 70;
  const mid = (s.areas[0].ms / total) * 180;
  const [rot, setRot] = useState(out ? -mid : 0);
  const [settle, setSettle] = useState(false);
  const rotRef = useRef(rot);
  const vel = useRef(0);
  const raf = useRef(0);
  const wrap = useRef(null);
  const lastTick = useRef(0);
  const set = (v) => {
    rotRef.current = v;
    setRot(v);
    const notch = Math.floor(v / 36);
    if (notch !== lastTick.current) {
      lastTick.current = notch;
      play('tick');
    }
  };
  const land = () => {
    // The nearest turn ahead where the top area sits under the marker.
    const dir = vel.current >= 0 ? 1 : -1;
    let target = -mid + 360 * Math.round((rotRef.current + mid) / 360);
    if (dir > 0 && target < rotRef.current) target += 360;
    if (dir < 0 && target > rotRef.current) target -= 360;
    setSettle(true);
    rotRef.current = target;
    setRot(target);
    setTimeout(
      () => {
        play('chime');
        r.finish();
      },
      calm ? 50 : 900,
    );
  };
  const spin = () => {
    cancelAnimationFrame(raf.current);
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(40, now - last);
      last = now;
      set(rotRef.current + vel.current * dt);
      vel.current *= 0.985 ** (dt / 16);
      if (Math.abs(vel.current) < 0.12) return land();
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const flick = () => {
    if (r.doneRef.current || settle) return;
    vel.current = 1.1;
    spin();
  };
  const r = useReveal(onWait, { out, autoAt: 5000, auto: flick });
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const angle = (e) => {
    const b = wrap.current.getBoundingClientRect();
    return (Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2)) * 180) / Math.PI;
  };
  const down = (e) => {
    e.stopPropagation();
    if (r.done || settle) return;
    r.touch();
    cancelAnimationFrame(raf.current);
    let a0 = angle(e);
    let t0 = performance.now();
    vel.current = 0;
    drag(e, {
      move: (dx, dy, ev) => {
        const a = angle(ev);
        let da = a - a0;
        if (da > 180) da -= 360;
        if (da < -180) da += 360;
        const now = performance.now();
        vel.current = 0.6 * vel.current + 0.4 * (da / Math.max(1, now - t0));
        a0 = a;
        t0 = now;
        set(rotRef.current + da);
      },
      up: (dx, dy, moved) => {
        if (!moved || Math.abs(vel.current) < 0.3) vel.current = (vel.current < 0 ? -1 : 1) * 0.9;
        vel.current = Math.max(-2.4, Math.min(2.4, vel.current));
        spin();
      },
    });
  };
  let at = 0;
  return (
    <div className="wr-body wr-donut">
      <Kicker>Where your time went</Kicker>
      <div className="wr-donut-wrap">
        <i className="wr-donut-marker" aria-hidden="true" />
        <button
          type="button"
          ref={wrap}
          className={`wr-donut-spin wr-grab${settle ? ' settle' : ''}`}
          style={{ transform: `rotate(${rot}deg)` }}
          aria-label={r.done ? s.areas.map((a) => `${a.label} ${Math.round((a.ms / total) * 100)}%`).join(', ') : 'Spin the wheel'}
          onPointerDown={down}
          onClick={(e) => e.detail === 0 && flick()}
        >
          <svg viewBox="0 0 200 200" className="wr-donut-svg" aria-hidden="true">
            <circle cx="100" cy="100" r="70" className="wr-donut-bg" />
            {s.areas.map((a, i) => {
              const len = (a.ms / total) * C;
              const seg = <circle key={a.id} cx="100" cy="100" r="70" className="wr-seg" style={{ stroke: DONUT[i % DONUT.length], strokeDasharray: `${Math.max(0, len - 2)} ${C}`, strokeDashoffset: -at, '--i': i }} />;
              at += len;
              return seg;
            })}
          </svg>
        </button>
        <div className="wr-donut-mid" aria-hidden="true">
          {r.done ? (
            <>
              <b>{s.top.share}%</b>
              <span>{s.top.label}</span>
            </>
          ) : (
            <b className="wr-q">?</b>
          )}
        </div>
      </div>
      {r.done ? (
        <>
          <ul className="wr-legend">
            {s.areas.map((a, i) => (
              <li key={a.id} className="wr-line" style={{ '--i': 1 + i }}>
                <i style={{ background: DONUT[i % DONUT.length] }} />
                {a.label} <small>{hoursNum(a.ms)} h</small>
              </li>
            ))}
          </ul>
          <Line i={6} className="wr-strong">
            {s.top.share >= 60 ? `${s.top.label} is basically your middle name.` : `${s.top.label} came first, with a little bit of everything.`}
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Spin the wheel with your finger</Hint>
      )}
    </div>
  );
}

// Month by month: tap (or sweep across) the bars to grow them; then the crown drops.
const TUNE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
function Bars({ s, play, onWait, out }) {
  const max = Math.max(...s.months.map((m) => m.ms), 1);
  const up = s.best.before != null && s.best.ms > s.best.before;
  const [grown, setGrown] = useState(() => new Set(out ? s.months.map((m) => m.month) : []));
  const grownRef = useRef(grown);
  const timer = useRef(0);
  const grow = (month) => {
    if (!month || grownRef.current.has(month)) return;
    const next = new Set(grownRef.current).add(month);
    grownRef.current = next;
    setGrown(next);
    const m = s.months.find((x) => x.month === month);
    play('note', 60 + TUNE[Math.round((m.ms / max) * 9)]);
    if (next.size >= s.months.length) {
      setTimeout(() => play('chime'), 500);
      r.finish();
    }
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 5000,
    auto: () => {
      timer.current = setInterval(() => {
        const left = s.months.find((m) => !grownRef.current.has(m.month));
        if (!left) return clearInterval(timer.current);
        grow(left.month);
      }, 200);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const monthAt = (ev) => document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-month]')?.dataset.month;
  const down = (e) => {
    if (atEdge(e)) return;
    r.touch();
    grow(e.target.closest?.('[data-month]')?.dataset.month);
    drag(e, {
      move: (dx, dy, ev) => {
        r.touch();
        grow(monthAt(ev));
      },
    });
  };
  const all = r.done;
  return (
    <div className="wr-body wr-bars">
      <Kicker>Your best month</Kicker>
      <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
        {all ? `${monthText(s.best.month)} 👑` : 'Which one wins?'}
      </h2>
      <div className="wr-chart wr-touch" role="img" aria-label={s.months.map((m) => `${monthText(m.month)} ${hoursNum(m.ms)} hours`).join(', ')} onPointerDown={down}>
        {s.months.map((m, i) => {
          const g = grown.has(m.month);
          return (
            <div key={m.month} data-month={m.month} className={`wr-bar${m.month === s.best.month ? ' best' : ''}${g ? ' grown' : ''}`} style={{ '--h': m.ms / max, '--i': i }}>
              {m.month === s.best.month && all && (
                <span className="wr-crown" aria-hidden="true">
                  👑
                </span>
              )}
              <span className="wr-bar-v">{g ? hoursNum(m.ms) : ''}</span>
              <i />
              <span className="wr-bar-m">{monthText(m.month).slice(0, 3)}</span>
            </div>
          );
        })}
      </div>
      {all ? (
        <Line i={2} className="wr-strong">
          {hoursNum(s.best.ms)} hours in {monthText(s.best.month)}
          {up ? `, up from ${hoursNum(s.best.before)} in ${monthText(s.best.beforeMonth)}. Glow up! 📈` : '. Your biggest month yet.'}
        </Line>
      ) : (
        <Hint on={r.hint}>Tap the bars (or sweep across) to grow them</Hint>
      )}
    </div>
  );
}

// ---------- work ----------
// Tasks: flick each pizza box up onto the stack (or tap to stack fast).
const BOXES = ['#ff9f1c', '#f4d35e', '#ee964b', '#f95738', '#ffd6a5'];
function Stack({ s, fx, play, onWait, out }) {
  const shown = Math.min(12, s.n);
  const [k, setK] = useState(out ? shown : 0);
  const kRef = useRef(k);
  const [lift, setLift] = useState(0);
  const timer = useRef(0);
  const add = () => {
    if (kRef.current >= shown) return;
    kRef.current += 1;
    setK(kRef.current);
    play('thunk', kRef.current / shown);
    if (kRef.current >= shown) {
      clearInterval(timer.current);
      if (s.n >= 25) {
        fx?.burst({ n: 60 });
        play('pop');
      } else play('chime');
      r.finish();
    }
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 5000,
    auto: () => {
      timer.current = setInterval(add, 170);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const down = (e) => {
    e.stopPropagation();
    r.touch();
    drag(e, {
      move: (dx, dy) => setLift(Math.max(0, -dy)),
      up: (dx, dy, moved) => {
        setLift(0);
        if (!moved || dy < -30) add();
      },
    });
  };
  const count = k >= shown ? s.n : Math.round((s.n * k) / shown);
  return (
    <div className="wr-body wr-stack">
      <Kicker>Tasks you finished</Kicker>
      <div className="wr-stack-row">
        <div className="wr-stack-col">
          <div className="wr-boxes" aria-hidden="true">
            {Array.from({ length: k }, (_, i) => (
              <i key={i} style={{ background: BOXES[i % BOXES.length], '--tilt': `${((i * 37) % 9) - 4}deg` }} />
            ))}
          </div>
          {k < shown && (
            <button type="button" className="wr-deck-box wr-grab" style={{ '--lift': `${lift}px`, background: BOXES[k % BOXES.length] }} onPointerDown={down} onClick={(e) => e.detail === 0 && add()} aria-label="Stack a box">
              <span aria-hidden="true">🍕</span>
            </button>
          )}
        </div>
        <span className="wr-big wr-pulse" role="text" aria-label={String(s.n)}>
          {count.toLocaleString('en-US')}
        </span>
      </div>
      {k >= shown ? (
        <>
          <Line i={1} className="wr-strong">
            {s.compare}
          </Line>
          <Line i={2} className="wr-tease">
            {s.tease}
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Flick the pizza box up (or tap) to stack it</Hint>
      )}
    </div>
  );
}

// Logs and photos: swipe through the deck; each card flips as it goes.
function Polaroid({ s, play, onWait, out }) {
  const cards = useMemo(() => {
    const c = [];
    if (s.logs > 0) c.push({ icon: '📓', cap: plural(s.logs, 'lab log') });
    if (s.photos > 0) c.push({ icon: '📸', cap: plural(s.photos, 'photo') });
    for (const x of [
      ['🔧', 'Fixes'],
      ['💡', 'Ideas'],
      ['🤖', 'Robot stuff'],
    ])
      if (c.length < 4) c.push({ icon: x[0], cap: x[1] });
    return c;
  }, [s.logs, s.photos]);
  const [dealt, setDealt] = useState(out ? cards.length : 0);
  const dealtRef = useRef(dealt);
  const [pull, setPull] = useState(null);
  const timer = useRef(0);
  const deal = () => {
    if (dealtRef.current >= cards.length) return;
    dealtRef.current += 1;
    setDealt(dealtRef.current);
    play('flip');
    if (dealtRef.current >= cards.length) {
      clearInterval(timer.current);
      setTimeout(() => play('chime'), 300);
      r.finish();
    }
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 5000,
    auto: () => {
      timer.current = setInterval(deal, 550);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const down = (e) => {
    e.stopPropagation();
    r.touch();
    drag(e, {
      move: (dx, dy) => setPull({ dx, dy }),
      up: (dx, dy, moved) => {
        setPull(null);
        if (!moved || Math.abs(dx) > 40 || Math.abs(dy) > 40) deal();
      },
    });
  };
  return (
    <div className="wr-body wr-polaroid">
      <Kicker>Writing it all down</Kicker>
      <div className="wr-deck">
        {cards.map((c, i) => {
          const isTop = i === dealt;
          const onPile = i < dealt;
          const style = {
            '--i': i,
            '--r': `${((i * 23) % 20) - 10}deg`,
            zIndex: onPile ? i + 1 : cards.length * 2 - i,
            ...(isTop && pull ? { '--dx': `${pull.dx}px`, '--dy': `${pull.dy}px` } : {}),
          };
          return (
            <div key={i} className={`wr-snap${onPile ? ' dealt' : ''}${isTop && pull ? ' held' : ''}`} style={style}>
              <div className="wr-snap-in">
                <span className="wr-snap-back" aria-hidden="true">
                  🐴
                </span>
                <span className="wr-snap-front">
                  <span aria-hidden="true">{c.icon}</span>
                  <small>{c.cap}</small>
                </span>
              </div>
              {isTop && !out && <button type="button" className="wr-snap-hit wr-grab" aria-label="Flip the next card" onPointerDown={down} onClick={(e) => e.detail === 0 && deal()} />}
            </div>
          );
        })}
      </div>
      {r.done ? (
        <>
          <div className="wr-two">
            {s.logs > 0 && (
              <p className="wr-line" style={{ '--i': 1 }}>
                <b className="wr-mid wr-pulse">{s.logs}</b>
                {s.logs === 1 ? 'lab log' : 'lab logs'}
              </p>
            )}
            {s.photos > 0 && (
              <p className="wr-line" style={{ '--i': 2 }}>
                <b className="wr-mid wr-pulse">{s.photos}</b>
                {s.photos === 1 ? 'photo' : 'photos'}
              </p>
            )}
          </div>
          <Line i={3} className="wr-tease">
            {s.logs >= 20 ? 'The team’s memory has your handwriting. 📝' : 'Future you will thank you for these.'}
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Swipe the top card to flip it</Hint>
      )}
    </div>
  );
}

// Your lab crew: drag yourself next to your top teammate for a high five.
function Avatars({ s, name, fx, play, onWait, out }) {
  const [pos, setPos] = useState(null); // while dragging: { dx, dy }
  const [met, setMet] = useState(out);
  const meRef = useRef(null);
  const spotRef = useRef(null);
  const meet = () => {
    if (met) return;
    setMet(true);
    setPos(null);
    play('five');
    setTimeout(() => {
      const b = spotRef.current?.getBoundingClientRect();
      if (b) fx?.burst({ x: b.left + b.width, y: b.top + b.height / 2, n: 50, power: 380 });
      play('pop');
    }, 380);
    r.finish();
  };
  const r = useReveal(onWait, { out, autoAt: 5000, auto: meet });
  const down = (e) => {
    e.stopPropagation();
    if (met) return;
    r.touch();
    drag(e, {
      move: (dx, dy) => setPos({ dx, dy }),
      up: (dx, dy, moved) => {
        const a = meRef.current?.getBoundingClientRect();
        const b = spotRef.current?.getBoundingClientRect();
        const near = a && b && Math.hypot(a.left + a.width / 2 - (b.left + b.width / 2), a.top + a.height / 2 - (b.top + b.height / 2)) < 90;
        if (!moved || near) meet();
        else setPos(null);
      },
    });
  };
  const top = s.people[0];
  const others = s.people.slice(1);
  return (
    <div className="wr-body wr-avatars">
      <Kicker>Your lab crew</Kicker>
      <div className={`wr-crew-stage${met ? ' met' : ''}`}>
        <span className="wr-crew-top">
          <span className="wr-friend-big">
            <Avatar name={top.name} size={78} />
            <small>{first(top.name)}</small>
          </span>
          <i ref={spotRef} className="wr-crew-spot" aria-hidden="true" />
          {met && (
            <span className="wr-five" aria-hidden="true">
              ✋
            </span>
          )}
        </span>
        {met &&
          others.map((p, i) => (
            <span key={p.name} className={`wr-crew-more m${i}`} style={{ '--i': i }}>
              <Avatar name={p.name} size={58} />
              <small>{first(p.name)}</small>
            </span>
          ))}
        <button
          type="button"
          ref={meRef}
          className={`wr-crew-me wr-grab${pos ? ' held' : ''}`}
          style={pos ? { '--dx': `${pos.dx}px`, '--dy': `${pos.dy}px` } : undefined}
          onPointerDown={down}
          onClick={(e) => e.detail === 0 && meet()}
          aria-label={met ? first(name) : `Drag yourself next to ${first(top.name)}`}
        >
          <Avatar name={name} size={74} />
          <small>You</small>
        </button>
      </div>
      {met ? (
        <>
          <Line i={1} className="wr-strong">
            You and {first(top.name)}: {hoursNum(top.ms)} hours side by side.
          </Line>
          <Line i={2}>{s.people.length > 1 ? 'Great robots are built by great crews.' : 'A great duo.'}</Line>
        </>
      ) : (
        <Hint on={r.hint}>Drag yourself next to {first(top.name)} for a high five</Hint>
      )}
    </div>
  );
}

// ---------- competition ----------
// Scouting: tap the radar to ping the teams in your notes.
function Scope({ s, play, onWait, out }) {
  const blips = Math.min(9, Math.max(3, s.teams || 3));
  const [k, setK] = useState(out ? blips : 0);
  const kRef = useRef(k);
  const [pings, setPings] = useState([]);
  const timer = useRef(0);
  const ping = (x = 50, y = 50) => {
    if (kRef.current >= blips) return;
    kRef.current += 1;
    setK(kRef.current);
    setPings((p) => [...p.slice(-4), { id: `${Date.now()}-${kRef.current}`, x, y }]);
    play('ping');
    if (kRef.current >= blips) {
      clearInterval(timer.current);
      setTimeout(() => play('chime'), 250);
      r.finish();
    }
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 5000,
    auto: () => {
      timer.current = setInterval(() => ping(30 + Math.random() * 40, 30 + Math.random() * 40), 420);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const tap = (e) => {
    e.stopPropagation();
    r.touch();
    const b = e.currentTarget.getBoundingClientRect();
    if (e.detail === 0) return ping();
    ping(((e.clientX - b.left) / b.width) * 100, ((e.clientY - b.top) / b.height) * 100);
  };
  const count = k >= blips ? s.n : Math.round((s.n * k) / blips);
  return (
    <div className="wr-body wr-scope">
      <Kicker>Eyes on the field</Kicker>
      <button type="button" className="wr-radar wr-grab" onClick={tap} aria-label="Ping the radar">
        <i className="wr-sweep" aria-hidden="true" />
        {Array.from({ length: k }, (_, i) => (
          <b key={i} aria-hidden="true" style={{ '--a': `${(i * 137) % 360}deg`, '--r': `${28 + ((i * 53) % 60)}%` }} />
        ))}
        {pings.map((p) => (
          <em key={p.id} aria-hidden="true" style={{ left: `${p.x}%`, top: `${p.y}%` }} />
        ))}
      </button>
      <p className="wr-line" style={{ '--i': 1 }}>
        <span className="wr-big wr-pulse" role="text" aria-label={String(s.n)}>
          {count.toLocaleString('en-US')}
        </span>
      </p>
      {r.done ? (
        <>
          <Line i={2} className="wr-strong">
            {s.n === 1 ? 'match scouted' : 'matches scouted'}
            {s.teams > 0 ? `, ${plural(s.teams, 'team')} in your notes.` : '.'}
          </Line>
          <Line i={3} className="wr-tease">
            Nothing gets past you. 🔭
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Tap the radar to ping</Hint>
      )}
    </div>
  );
}

// The match log: tap to draw each tally mark, or hold to draw them all.
function Tally({ s, play, onWait, out }) {
  const marks = Math.min(25, s.n);
  const [k, setK] = useState(out ? marks : 0);
  const kRef = useRef(k);
  const timer = useRef(0);
  const holdT = useRef(0);
  const draw = () => {
    if (kRef.current >= marks) return;
    kRef.current += 1;
    setK(kRef.current);
    play('scratch');
    if (kRef.current >= marks) {
      clearInterval(timer.current);
      clearInterval(holdT.current);
      play('chime');
      r.finish();
    }
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 5000,
    auto: () => {
      timer.current = setInterval(draw, 120);
    },
  });
  useEffect(
    () => () => {
      clearInterval(timer.current);
      clearInterval(holdT.current);
    },
    [],
  );
  const down = (e) => {
    e.stopPropagation();
    r.touch();
    draw();
    let held = false;
    const start = setTimeout(() => {
      held = true;
      holdT.current = setInterval(draw, 100);
    }, 350);
    drag(e, {
      up: () => {
        clearTimeout(start);
        clearInterval(holdT.current);
        if (held) r.touch();
      },
    });
  };
  const groups = Math.ceil(marks / 5);
  return (
    <div className="wr-body wr-tally">
      <Kicker>The match log</Kicker>
      <button type="button" className="wr-marks wr-grab" onPointerDown={down} onClick={(e) => e.detail === 0 && draw()} aria-label="Draw a tally mark">
        {Array.from({ length: groups }, (_, g) => (
          <span key={g} className="wr-tgroup" aria-hidden="true">
            {Array.from({ length: Math.min(5, marks - g * 5) }, (_, j) => {
              const idx = g * 5 + j;
              return <i key={j} className={`${j === 4 ? 'cross' : ''}${idx < k ? ' on' : ''}`} />;
            })}
          </span>
        ))}
      </button>
      <Line i={1} className="wr-strong">
        {r.done ? `You logged ${plural(s.n, 'run')}.` : `${Math.round((s.n * k) / marks)} and counting…`}
      </Line>
      {r.done ? <Line i={2}>{s.drove > 0 ? `And drove in ${plural(s.drove, 'match', 'matches')}. Hands steady. 🎮` : 'Every score you wrote down made the next one better.'}</Line> : <Hint on={r.hint}>Tap to draw a mark, hold to draw them all</Hint>}
    </div>
  );
}

// A split-flap scoreboard: pull the lever to spin it.
function Flap({ digit, i, calm, play, go }) {
  const [shown, setShown] = useState(go && calm ? digit : '–');
  useEffect(() => {
    if (!go) return undefined;
    if (calm) {
      setShown(digit);
      return undefined;
    }
    let n = 0;
    const id = setInterval(() => {
      n++;
      if (n > 8 + i * 4) {
        setShown(digit);
        clearInterval(id);
        play('clack');
      } else setShown(String(Math.floor(Math.random() * 10)));
    }, 70);
    return () => clearInterval(id);
  }, [digit, i, calm, play, go]);
  return (
    <span className="wr-flap" key={shown}>
      {shown}
    </span>
  );
}
function Scoreboard({ s, calm, play, fx, onWait, out }) {
  const b = s.best;
  const digits = String(b.total).split('');
  const [pulled, setPulled] = useState(out);
  const [lever, setLever] = useState(0);
  const pullIt = () => {
    if (pulled) return;
    setPulled(true);
    setLever(0);
    play('clack');
    setTimeout(
      () => {
        fx?.burst({ n: 60, y: window.innerHeight * 0.35 });
        play('cheer');
        r.finish();
      },
      calm ? 100 : 400 + digits.length * 300,
    );
  };
  const r = useReveal(onWait, { out, autoAt: 5000, auto: pullIt });
  const down = (e) => {
    e.stopPropagation();
    if (pulled) return;
    r.touch();
    drag(e, {
      move: (dx, dy) => setLever(Math.max(0, Math.min(1, dy / 80))),
      up: (dx, dy, moved) => {
        if (!moved || dy > 45) pullIt();
        else setLever(0);
      },
    });
  };
  return (
    <div className="wr-body wr-score">
      <Kicker>The best match you were part of</Kicker>
      <div className="wr-board-row">
        <div className="wr-board" role="img" aria-label={pulled ? `${b.total} points` : 'Scoreboard'}>
          <span className="wr-board-head">{b.label || 'MATCH'} · HOME</span>
          <div className="wr-flaps">
            {digits.map((d, i) => (
              <Flap key={i} digit={d} i={digits.length - 1 - i} calm={calm} play={play} go={pulled} />
            ))}
          </div>
          <span className="wr-board-foot">POINTS</span>
        </div>
        <button type="button" className={`wr-lever wr-grab${pulled ? ' pulled' : ''}`} style={{ '--p': lever }} onPointerDown={down} onClick={(e) => e.detail === 0 && pullIt()} aria-label="Pull the lever">
          <i className="wr-lever-track" aria-hidden="true" />
          <i className="wr-lever-knob" aria-hidden="true" />
        </button>
      </div>
      {r.done ? (
        <>
          <div className="wr-parts">
            {[
              ['Auto', b.auto],
              ['TeleOp', b.teleop],
              ['Endgame', b.endgame],
            ].map(([l, v], i) => (
              <span key={l} className="wr-line" style={{ '--i': 1 + i }}>
                <b>{v}</b>
                {l}
              </span>
            ))}
          </div>
          <Line i={4}>{dayText(b.date)}. What a match. 🏆</Line>
        </>
      ) : (
        <Hint on={r.hint}>Pull the lever down</Hint>
      )}
    </div>
  );
}

// Events: tear each ticket's stub.
function Tickets({ s, play, onWait, out }) {
  const list = s.events.slice(0, 4);
  const [torn, setTorn] = useState(() => new Set(out ? list.map((_, i) => i) : []));
  const tornRef = useRef(torn);
  const timer = useRef(0);
  const [pull, setPull] = useState(null);
  const tear = (i) => {
    if (tornRef.current.has(i)) return;
    const next = new Set(tornRef.current).add(i);
    tornRef.current = next;
    setTorn(next);
    play('rip');
    if (next.size >= list.length) {
      clearInterval(timer.current);
      setTimeout(() => play('chime'), 300);
      r.finish();
    }
  };
  const r = useReveal(onWait, {
    out,
    autoAt: 5000,
    auto: () => {
      timer.current = setInterval(() => {
        const i = list.findIndex((_, j) => !tornRef.current.has(j));
        if (i < 0) return clearInterval(timer.current);
        tear(i);
      }, 500);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const down = (i) => (e) => {
    e.stopPropagation();
    r.touch();
    drag(e, {
      move: (dx, dy) => setPull({ i, d: Math.max(0, Math.min(60, Math.max(dy, -dx))) }),
      up: (dx, dy, moved) => {
        setPull(null);
        if (!moved || dy > 30 || dx < -30) tear(i);
      },
    });
  };
  return (
    <div className="wr-body wr-tickets">
      <Kicker>You were there</Kicker>
      <div className="wr-ticket-list">
        {list.map((e, i) => (
          <div key={`${e.name}-${e.start}`} className={`wr-ticket${torn.has(i) ? ' torn' : ''}`} style={{ '--i': i, '--r': `${i % 2 ? 2 : -3}deg` }}>
            <button
              type="button"
              className="wr-ticket-stub wr-grab"
              style={pull?.i === i ? { '--pull': `${pull.d}px` } : undefined}
              onPointerDown={down(i)}
              onClick={(ev) => ev.detail === 0 && tear(i)}
              aria-label={`Tear the stub for ${e.name}`}
              tabIndex={torn.has(i) ? -1 : 0}
            >
              <span aria-hidden="true">🎟️</span>
            </button>
            <span className="wr-ticket-text">
              <b>{e.name}</b>
              <small>{dayText(e.start)}</small>
            </span>
            {torn.has(i) && (
              <span className="wr-stamp" aria-hidden="true">
                BEEN THERE
              </span>
            )}
          </div>
        ))}
      </div>
      {r.done ? (
        <Line i={1} className="wr-strong">
          {s.events.length === 1 ? 'One event. All the nerves. All the fun.' : `${s.events.length} events. Pit crew energy. ⚡`}
        </Line>
      ) : (
        <Hint on={r.hint}>Tear off each ticket stub</Hint>
      )}
    </div>
  );
}

// ---------- fun ----------
// Your pet: stroke it for hearts, then drag the treat over to feed it.
function Pet({ s, fx, play, onWait, out }) {
  const [hop, setHop] = useState(0);
  const [fed, setFed] = useState(out);
  const [treat, setTreat] = useState(null);
  const petRef = useRef(null);
  const treatRef = useRef(null);
  const strokes = useRef(0);
  const hearts = () => {
    const b = petRef.current?.getBoundingClientRect();
    if (b) fx?.hearts(b.left + b.width / 2, b.top + 30);
  };
  const feed = () => {
    if (fed) return;
    setFed(true);
    setTreat(null);
    play('munch');
    setTimeout(() => {
      setHop((h) => h + 1);
      hearts();
      play('chime');
    }, 450);
    r.finish();
  };
  const r = useReveal(onWait, { out, autoAt: 5500, auto: feed });
  const stroke = (e) => {
    e.stopPropagation();
    r.touch();
    let dist = 0;
    let lx = 0;
    let ly = 0;
    drag(e, {
      move: (dx, dy) => {
        dist += Math.hypot(dx - lx, dy - ly);
        lx = dx;
        ly = dy;
        if (dist > 90) {
          dist = 0;
          strokes.current++;
          hearts();
          play('pop');
        }
      },
      up: (dx, dy, moved) => {
        if (!moved) {
          setHop((h) => h + 1);
          hearts();
          play('pop');
        }
      },
    });
  };
  const grab = (e) => {
    e.stopPropagation();
    if (fed) return;
    r.touch();
    drag(e, {
      move: (dx, dy) => setTreat({ dx, dy }),
      up: (dx, dy, moved) => {
        const a = treatRef.current?.getBoundingClientRect();
        const b = petRef.current?.getBoundingClientRect();
        const near = a && b && a.left + a.width / 2 > b.left - 20 && a.left + a.width / 2 < b.right + 20 && a.top + a.height / 2 > b.top - 20 && a.top + a.height / 2 < b.bottom + 20;
        if (!moved || near) feed();
        else setTreat(null);
      },
    });
  };
  return (
    <div className="wr-body wr-pet">
      <Kicker>Your sidekick</Kicker>
      <div className="wr-pet-stage">
        <button type="button" ref={petRef} className="wr-pet-btn wr-grab" onPointerDown={stroke} onClick={(e) => e.detail === 0 && feed()} aria-label={`Pet ${s.pet.name}`}>
          <span key={hop} className={`wr-pet-art${hop ? ' hop' : ''}`}>
            <PetArt species={s.pet.species} stage={s.pet.stage} mood="happy" size={170} />
          </span>
          <i className="wr-pet-shadow" aria-hidden="true" />
        </button>
        {!fed && (
          <button type="button" ref={treatRef} className={`wr-treat wr-grab${treat ? ' held' : ''}`} style={treat ? { '--dx': `${treat.dx}px`, '--dy': `${treat.dy}px` } : undefined} onPointerDown={grab} onClick={(e) => e.detail === 0 && feed()} aria-label={`Feed ${s.pet.name} a treat`}>
            <span aria-hidden="true">🍪</span>
          </button>
        )}
      </div>
      <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
        {s.pet.name}
      </h2>
      {fed ? (
        <>
          <p className="wr-level wr-line" style={{ '--i': 2 }}>
            Level <b>{s.pet.level}</b>
          </p>
          {s.game && (
            <Line i={3} className="wr-strong">
              Favorite game: {s.game.name}. Best: {s.game.text}.
            </Line>
          )}
          <Line i={4} className="wr-tease">
            {s.pet.name} says thank you for the treat. 💖
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Give {s.pet.name} a pat, then drag the cookie over</Hint>
      )}
    </div>
  );
}

// The Arcade: press the big button to play; the wins count up.
function Pixel({ s, calm, fx, play, onWait, out }) {
  const [on, setOn] = useState(out);
  const [press, setPress] = useState(0);
  const start = () => {
    setPress((p) => p + 1);
    if (on) {
      fx?.pixels(30);
      play('blip');
      return;
    }
    setOn(true);
    fx?.pixels(80);
    play('blip');
    r.finish();
  };
  const r = useReveal(onWait, { out, autoAt: 5000, auto: start });
  return (
    <div className="wr-body wr-pixel">
      <p className="wr-press">{on ? 'GAME ON' : 'PRESS START'}</p>
      <p className="wr-px-k wr-line" style={{ '--i': 1 }}>
        ARCADE WINS
      </p>
      <p className="wr-line" style={{ '--i': 2 }}>
        {on ? <Count to={s.wins} calm={calm} ms={900} className="wr-px-big" /> : <span className="wr-px-big">??</span>}
      </p>
      <button
        type="button"
        className="wr-arcade-btn"
        onClick={(e) => {
          e.stopPropagation();
          r.touch();
          start();
        }}
        aria-label={on ? 'Play again' : 'Press start'}
      >
        <span key={press} className={press ? 'hit' : ''}>
          {on ? 'AGAIN' : 'PLAY'}
        </span>
      </button>
      {on ? (
        <>
          {s.best && (
            <div className="wr-cart wr-line" style={{ '--i': 3 }}>
              <span aria-hidden="true">{s.best.icon}</span>
              <span>
                <small>BEST GAME</small>
                <b>{s.best.title}</b>
                <small>
                  {s.best.wins} {s.best.wins === 1 ? 'WIN' : 'WINS'}
                </small>
              </span>
            </div>
          )}
          <Line i={4} className="wr-px-small">
            {s.wins >= 20 ? 'HIGH SCORE ENERGY' : 'PLAYER 1 READY'}
          </Line>
        </>
      ) : (
        <Hint on={r.hint} className="wr-px-hint">
          Press the big button
        </Hint>
      )}
    </div>
  );
}

// Coins: move the jar to catch the falling coins (tap a coin to grab it).
const COIN_N = 12;
function Coins({ s, calm, play, onWait, out }) {
  const exact = s.coins < 1e9;
  const [caught, setCaught] = useState(out ? COIN_N : 0);
  const caughtRef = useRef(caught);
  const area = useRef(null);
  const jar = useRef(null);
  const coinEls = useRef([]);
  const jarX = useRef(0.5);
  const started = useRef(0);
  const [over, setOver] = useState(out);
  const r = useReveal(onWait, { out });
  const grab = (i) => {
    const c = coins.current[i];
    if (!c || c.state !== 'fall') return;
    c.state = 'in';
    caughtRef.current += 1;
    setCaught(caughtRef.current);
    play('coin');
    jar.current?.classList.remove('wob');
    void jar.current?.offsetWidth;
    jar.current?.classList.add('wob');
  };
  const coins = useRef(null);
  if (!coins.current) coins.current = Array.from({ length: COIN_N }, (_, i) => ({ x: 0.12 + ((i * 0.37 + 0.2) % 0.76), y: -0.12, at: 300 + i * 420, state: out ? 'in' : 'wait' }));
  useEffect(() => {
    if (out) return undefined;
    let raf = 0;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (jar.current) jar.current.style.left = `${jarX.current * 100}%`;
      // The coins start falling when you first touch the jar (no rush).
      const t0 = started.current;
      coins.current.forEach((c, i) => {
        const el = coinEls.current[i];
        if (c.state === 'wait' && t0 && now - t0 > c.at) c.state = 'fall';
        if (c.state === 'fall') {
          c.y += dt * (calm ? 0.45 : 0.6);
          if (c.y >= 0.8 && c.y < 0.92 && Math.abs(c.x - jarX.current) < 0.13) grab(i);
          else if (c.y >= 1.05) c.state = 'miss';
        }
        if (el) {
          el.style.left = `${(c.state === 'in' ? jarX.current : c.x) * 100}%`;
          el.style.top = `${Math.min(1.05, c.y) * 100}%`;
          el.dataset.state = c.state;
        }
      });
      if (coins.current.every((c) => c.state === 'in' || c.state === 'miss')) {
        setOver(true);
        play('chime');
        r.finish();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out, calm]);
  const move = (e) => {
    const b = area.current.getBoundingClientRect();
    jarX.current = Math.max(0.08, Math.min(0.92, (e.clientX - b.left) / b.width));
  };
  const down = (e) => {
    if (atEdge(e)) return;
    if (!started.current) started.current = performance.now();
    r.touch();
    const coin = e.target.closest?.('[data-coin]');
    if (coin) return grab(Number(coin.dataset.coin));
    move(e);
    drag(e, {
      move: (dx, dy, ev) => move(ev),
    });
  };
  const shownCoins = over ? s.coins : Math.round((s.coins * caught) / COIN_N);
  return (
    <div className="wr-body wr-coins">
      <Kicker>Jackson coins earned</Kicker>
      <div className="wr-coin-total">
        <span className="wr-coin" aria-hidden="true">
          <Coin size={48} />
        </span>
        {exact ? over ? <Count to={s.coins} calm={calm} ms={700} className="wr-mid" /> : <span className="wr-mid">{shownCoins.toLocaleString('en-US')}</span> : <span className="wr-mid">{s.text}</span>}
      </div>
      {!out && !over && (
        <div ref={area} className="wr-coin-field wr-touch" onPointerDown={down}>
          {coins.current.map((c, i) => (
            <i key={i} ref={(el) => (coinEls.current[i] = el)} data-coin={i} className="wr-fall-coin" aria-hidden="true" />
          ))}
          <span ref={jar} className="wr-jar" aria-hidden="true">
            <i>🫙</i>
            <b>{caught}</b>
          </span>
        </div>
      )}
      {over ? (
        <>
          <Line i={1}>From tasks, lab time, games and prizes.</Line>
          <Line i={2} className="wr-tease">
            {s.coins >= 1000 ? 'Make it rain. 💸' : 'Every coin earned, not given.'}
          </Line>
        </>
      ) : (
        <Hint on={r.hint}>Drag the jar to start, then catch the coins</Hint>
      )}
    </div>
  );
}

// Chat: tap your emoji to pump it up until it pops into a shower.
function Emoji({ s, calm, fx, play, onWait, out }) {
  const [taps, setTaps] = useState(out || !s.emoji ? 3 : 0);
  const tapsRef = useRef(taps);
  const btn = useRef(null);
  const timer = useRef(0);
  const tap = () => {
    if (tapsRef.current >= 3) {
      play('pop');
      fx?.emoji(s.emoji.e, 12);
      return;
    }
    tapsRef.current += 1;
    setTaps(tapsRef.current);
    play('rise', tapsRef.current / 3);
    if (tapsRef.current >= 3) {
      clearInterval(timer.current);
      play('pop');
      setTimeout(() => play('chime'), 120);
      fx?.emoji(s.emoji.e, 36);
      const b = btn.current?.getBoundingClientRect();
      if (b) fx?.burst({ x: b.left + b.width / 2, y: b.top + b.height / 2, n: 40, power: 420 });
      r.finish();
    }
  };
  const r = useReveal(onWait, {
    out: out || !s.emoji,
    autoAt: 5000,
    auto: () => {
      timer.current = setInterval(tap, 380);
    },
  });
  useEffect(() => () => clearInterval(timer.current), []);
  const popped = taps >= 3;
  return (
    <div className="wr-body wr-emoji">
      <Kicker>In the chat</Kicker>
      {s.emoji && (
        <button
          type="button"
          ref={btn}
          className="wr-emoji-btn"
          onClick={(e) => {
            e.stopPropagation();
            r.touch();
            tap();
          }}
          aria-label={popped ? `Your most-used emoji: ${s.emoji.e}` : 'Tap the emoji'}
        >
          <span key={popped ? 'p' : taps} className={`wr-giant wr-inflate${popped ? ' popped' : ''}${calm ? '' : ' go'}`} style={{ '--g': 1 + Math.min(taps, 2) * 0.22 }}>
            {s.emoji.e}
          </span>
        </button>
      )}
      {popped ? (
        <>
          {s.emoji && (
            <Line i={1} className="wr-strong">
              Your go-to emoji. Used {plural(s.emoji.n, 'time')}.
            </Line>
          )}
          {s.messages > 0 && (
            <p className="wr-line" style={{ '--i': 2 }}>
              <Count to={s.messages} calm={calm} delay={200} className="wr-mid" /> messages sent
            </p>
          )}
          {s.list?.length > 1 && (
            <p className="wr-emoji-row wr-line" style={{ '--i': 3 }} aria-label="Your top emoji">
              {s.list.map((x) => (
                <span key={x.e}>
                  {x.e}
                  <small>{x.n}</small>
                </span>
              ))}
            </p>
          )}
          <Line i={4} className="wr-tease">
            {s.line}
          </Line>
        </>
      ) : (
        <Hint on={r.hint} className="wr-hint-low">Tap it, tap it, tap it!</Hint>
      )}
    </div>
  );
}

// Hours with the app open: a phone with one app on it. Tap it and it opens.
function Phone({ s, fx, calm, play, onWait, out }) {
  const r = useReveal(onWait, { out });
  const short = s.ms < HOUR;
  const n = short ? Math.floor(s.ms / 60000) : s.ms / HOUR;
  const told = useRef(null);
  const opened = useRef(false);
  const open = () => {
    if (r.doneRef.current) return;
    opened.current = true;
    play('pop');
    fx?.burst({ n: 60 });
    r.finish();
  };
  // The button is gone once it's open: the answer takes its place for the
  // keyboard and a screen reader.
  useEffect(() => {
    if (r.done && opened.current) told.current?.focus({ preventScroll: true });
  }, [r.done]);
  return (
    <div className={`wr-body wr-phone-body${r.done ? ' done' : ''}`}>
      <Kicker>{s.when}</Kicker>
      <div className="wr-phone">
        <i className="wr-phone-screen" aria-hidden="true" />
        {r.done ? (
          <div className="wr-phone-in" ref={told} tabIndex={-1}>
            <Count to={n} calm={calm} delay={250} ms={1300} format={short ? whole : oneDecimal} className="wr-mid" />
            <b>{short ? (n === 1 ? 'minute' : 'minutes') : oneDecimal(n) === '1' ? 'hour' : 'hours'}</b>
            <span>with this app open</span>
          </div>
        ) : (
          <button type="button" className="wr-phone-app wr-grab" onPointerDown={(e) => (e.stopPropagation(), r.touch())} onClick={open} aria-label="Trotters, open the app">
            <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" draggable="false" />
            <span>Trotters</span>
          </button>
        )}
      </div>
      {r.done ? (
        <Line i={3} className="wr-phone-line">
          {s.line}
        </Line>
      ) : (
        <Hint on={r.hint}>Tap the app to open it</Hint>
      )}
    </div>
  );
}

// ---------- you ----------
// Your title: scratch the card with your finger to reveal it.
function Title({ s, calm, fx, play, onWait, out }) {
  const [open, setOpen] = useState(out);
  const [spin, setSpin] = useState(0);
  const canvas = useRef(null);
  const cells = useRef(new Set());
  const lastSound = useRef(0);
  const autoT = useRef(0);
  const reveal = () => {
    if (open) return;
    setOpen(true);
    fx?.burst({ n: 110, power: 640 });
    play('chime');
    r.finish();
  };
  const scratchAt = (x, y) => {
    const c = canvas.current;
    if (!c || open) return;
    const b = c.getBoundingClientRect();
    const px = x - b.left;
    const py = y - b.top;
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(px, py, 26, 0, Math.PI * 2);
    g.fill();
    // Count the cleared squares of a 10×10 grid.
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const cx = Math.floor(((px + i * 18) / b.width) * 10);
        const cy = Math.floor(((py + j * 18) / b.height) * 10);
        if (cx >= 0 && cx < 10 && cy >= 0 && cy < 10) cells.current.add(cy * 10 + cx);
      }
    const now = performance.now();
    if (now - lastSound.current > 70) {
      lastSound.current = now;
      play('scratch');
    }
    if (cells.current.size >= 55) reveal();
  };
  const autoScratch = () => {
    const c = canvas.current;
    if (!c || calm) return reveal();
    const b = c.getBoundingClientRect();
    let t = 0;
    autoT.current = setInterval(() => {
      t += 1;
      const k = t / 40;
      scratchAt(b.left + b.width * (0.1 + 0.8 * ((k * 5) % 1)), b.top + b.height * (0.1 + 0.8 * k));
      if (t >= 40) {
        clearInterval(autoT.current);
        reveal();
      }
    }, 30);
  };
  const r = useReveal(onWait, { out, autoAt: 5500, auto: autoScratch });
  useEffect(() => () => clearInterval(autoT.current), []);
  // The gold scratch layer (our own drawing only).
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c || out) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#fbbf24');
    grad.addColorStop(0.5, '#fde68a');
    grad.addColorStop(1, '#f59e0b');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(124, 45, 18, 0.18)';
    for (let i = 0; i < 40; i++) g.fillRect((i * 53) % w, (i * 97) % h, 4, 4);
    g.fillStyle = '#7c2d12';
    g.font = `700 ${Math.round(w * 0.11)}px 'Bebas Neue', 'Barlow Condensed', system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SCRATCH ME', w / 2, h / 2 - 12);
    g.font = `${Math.round(w * 0.14)}px system-ui, "Apple Color Emoji", sans-serif`;
    g.fillText('✨', w / 2, h / 2 + w * 0.13);
  }, [out]);
  const down = (e) => {
    e.stopPropagation();
    if (open) return;
    r.touch();
    if (calm) return reveal();
    scratchAt(e.clientX, e.clientY);
    drag(e, {
      move: (dx, dy, ev) => {
        r.touch();
        scratchAt(ev.clientX, ev.clientY);
      },
    });
  };
  const t = s.title;
  return (
    <div className="wr-body wr-title">
      <Kicker>Your season, in two words</Kicker>
      <div className={`wr-scratch${open ? ' open' : ''}`}>
        <button
          type="button"
          className="wr-flip-front"
          tabIndex={open ? 0 : -1}
          onClick={(e) => {
            e.stopPropagation();
            setSpin((x) => x + 1);
            play('whoosh');
          }}
        >
          <span key={spin} className={`wr-title-emoji${spin ? ' spin' : ''}`} aria-hidden="true">
            {t.emoji}
          </span>
          <b aria-hidden={!open}>{t.name}</b>
        </button>
        {!out && <canvas ref={canvas} className="wr-scratch-layer wr-grab" onPointerDown={down} aria-hidden="true" />}
        {!open && !out && (
          <button type="button" className="wr-sr" onClick={reveal}>
            Reveal your title
          </button>
        )}
      </div>
      {open ? (
        <Line i={1} className="wr-strong">
          {t.line}
        </Line>
      ) : (
        <Hint on={r.hint}>Scratch the card to reveal it</Hint>
      )}
    </div>
  );
}

// The summary card (also drawn for Save as image, wrappedImage.js).
export function SummaryCard({ me, win, name, stats }) {
  const t = me?.title || { emoji: '✨', name: 'The Spark' };
  return (
    <div className="wr-card" aria-label={`Season Wrapped ${win?.sid || ''}: ${name}, ${t.name}`}>
      <span className="wr-card-k">Season Wrapped {win?.sid}</span>
      <span className="wr-card-emoji" aria-hidden="true">
        {t.emoji}
      </span>
      <b className="wr-card-name">{name}</b>
      <b className="wr-card-title">{t.name}</b>
      {stats.length > 0 ? (
        <div className="wr-card-stats">
          {stats.map(([icon, value, label]) => (
            <span key={label}>
              <i aria-hidden="true">{icon}</i>
              <b>{value}</b>
              <small>{label}</small>
            </span>
          ))}
        </div>
      ) : (
        <p className="wr-card-none">Next season is yours.</p>
      )}
      {win?.from && <small className="wr-card-dates">{rangeText(win.from, win.to)}</small>}
    </div>
  );
}

export const SLIDES = {
  intro: Intro,
  warm: Warm,
  guess: Guess,
  count: Hours,
  heat: Heat,
  busiest: Busiest,
  donut: Donut,
  bars: Bars,
  stack: Stack,
  polaroid: Polaroid,
  avatars: Avatars,
  scope: Scope,
  tally: Tally,
  scoreboard: Scoreboard,
  tickets: Tickets,
  pet: Pet,
  pixel: Pixel,
  coins: Coins,
  emoji: Emoji,
  phone: Phone,
  title: Title,
};
