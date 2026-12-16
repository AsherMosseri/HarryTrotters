// Season Wrapped's slides (functions/shared/wrapped.js slidesFor makes the
// list): every kind has its own layout, colors and way of coming in. The
// story (WrappedStory.jsx) shows one at a time and passes:
//   s            the slide          me, team, win, name   the numbers and who
//   fx           the effects canvas (null when calm)      calm   Reduce Motion / Animations off
//   play         a sound (does nothing while sounds are off)
//   onDone       the slide asked to go on (the guess, after its reveal)
//   onWait(bool) the slide is waiting for a tap (the guess): don't move on by itself
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../common.jsx';
import { PetArt } from '../PetArt.jsx';
import { HOUR } from '../../../functions/shared/hours.js';
import { addDay, weekStart } from '../../../functions/shared/streaks.js';
import { dayText, hoursNum, monthText, rangeText, seed, weekdayText } from '../../../functions/shared/wrapped.js';

const first = (n) => String(n || '').split(' ')[0];
const plural = (n, one, many = `${one}s`) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
const whole = (n) => Math.round(n).toLocaleString('en-US');
const oneDecimal = (n) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, ''));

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
function Line({ i = 0, className = '', children }) {
  if (children == null || children === '' || children === false) return null;
  return (
    <p className={`wr-line ${className}`} style={{ '--i': i }}>
      {children}
    </p>
  );
}
const Kicker = ({ children, i = 0 }) => (
  <p className="wr-kicker wr-line" style={{ '--i': i }}>
    {children}
  </p>
);

// ---------- hello ----------
function Intro({ s, win, name, play, team }) {
  const [gallop, setGallop] = useState(0);
  const taps = useRef([]);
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
        Tap to start
      </p>
      {gallop > 0 && (
        <span key={gallop} className="wr-gallop" aria-hidden="true">
          🐴💨
        </span>
      )}
    </div>
  );
}

function Warm({ name }) {
  return (
    <div className="wr-body wr-warm">
      <span className="wr-giant wr-bob" aria-hidden="true">
        🌱
      </span>
      <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
        {first(name)}, your season story starts now.
      </h2>
      <Line i={2}>Every robot starts with one bolt. Next season, the slides are yours.</Line>
      <Line i={3} className="wr-strong">
        Meanwhile, look what the team did. 👇
      </Line>
    </div>
  );
}

// ---------- lab time ----------
function Guess({ s, fx, play, onDone, onWait }) {
  const [picked, setPicked] = useState(null);
  useEffect(() => onWait?.(picked == null), [picked, onWait]);
  useEffect(() => () => onWait?.(false), [onWait]);
  const choose = (n, e) => {
    e.stopPropagation();
    if (picked != null) return;
    setPicked(n);
    if (n === s.answer) {
      play('chime');
      const r = e.currentTarget.getBoundingClientRect();
      fx?.burst({ x: r.left + r.width / 2, y: r.top + r.height / 2, n: 60 });
    } else play('wrong');
    setTimeout(() => onDone?.(), 2200);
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

function Hours({ s, fx, calm, play }) {
  const h = s.ms / HOUR;
  const movies = Math.min(12, Math.floor(h / 2));
  return (
    <div className="wr-body wr-hours">
      <Kicker>This season you spent</Kicker>
      <div className="wr-big-wrap">
        <Count
          to={h}
          calm={calm}
          ms={1700}
          delay={250}
          format={oneDecimal}
          className="wr-big"
          onDone={() => {
            if (h >= 30) {
              fx?.burst({ n: 80 });
              play('pop');
            }
          }}
        />
        <span className="wr-unit">hours at the lab</span>
      </div>
      <Line i={4} className="wr-strong">
        {s.inDays}
      </Line>
      {s.compare && (
        <div className="wr-movies wr-line" style={{ '--i': 5 }} aria-label={s.compare}>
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
      <Line i={7} className="wr-tease">
        {s.tease}
      </Line>
    </div>
  );
}

// The calendar, lighting up day by day.
function Heat({ s, calm }) {
  const { weeks, max } = useMemo(() => {
    const start = weekStart(s.from);
    const cols = [];
    let peak = 1;
    for (const v of Object.values(s.heat || {})) peak = Math.max(peak, v);
    for (let w = start, i = 0; w <= s.to && i < 60; w = addDay(w, 7), i++) cols.push(Array.from({ length: 7 }, (_, d) => addDay(w, d)));
    return { weeks: cols, max: peak };
  }, [s.from, s.to, s.heat]);
  const step = Math.max(4, Math.min(14, 2200 / Math.max(1, weeks.length * 7)));
  return (
    <div className="wr-body wr-heat">
      <Kicker>Your season, day by day</Kicker>
      <div className="wr-cal" style={{ '--cols': weeks.length }} role="img" aria-label={`Days at the lab, lit up. Longest streak: ${s.weeks} weeks in a row.`}>
        {weeks.map((col, wi) =>
          col.map((day, di) => {
            const v = s.heat?.[day] || 0;
            const out = day < s.from || day > s.to;
            const lvl = v ? Math.min(4, 1 + Math.floor((v / max) * 4)) : 0;
            return <i key={day} className={`wr-cell l${lvl}${out ? ' out' : ''}`} style={{ '--k': calm ? 0 : (wi * 7 + di) * step }} />;
          }),
        )}
      </div>
      <div className="wr-streak wr-line" style={{ '--i': 5 }}>
        <span className="wr-flame" aria-hidden="true">
          🔥
        </span>
        <span>
          <b>{plural(s.weeks, 'week')}</b> in a row
          {s.daily > 1 && (
            <small>
              and {s.daily} school days straight
            </small>
          )}
        </span>
      </div>
      <Line i={6} className="wr-tease">
        {s.weeks >= 8 ? 'Consistency? You invented it.' : s.weeks >= 3 ? 'You kept showing up. That’s the whole secret.' : 'Every visit counted.'}
      </Line>
    </div>
  );
}

// Your biggest day: a tear-off calendar page, and your favorite weekday.
function Busiest({ s }) {
  const d = s.day.slice(8, 10);
  return (
    <div className="wr-body wr-busiest">
      <Kicker>Your biggest day</Kicker>
      <div className="wr-page" role="img" aria-label={weekdayText(s.day)}>
        <span className="wr-page-top">{monthText(s.day).toUpperCase()}</span>
        <b>{Number(d)}</b>
        <span className="wr-page-wd">{weekdayText(s.day).split(',')[0]}</span>
        <i className="wr-page-tear" aria-hidden="true" />
      </div>
      <Line i={3} className="wr-strong">
        {hoursNum(s.ms)} hours in one day. Legend behavior.
      </Line>
      {s.weekday && (
        <Line i={5}>
          And {s.weekday}? Those were totally your thing.
        </Line>
      )}
    </div>
  );
}

// Where your time went: a donut that draws itself.
const DONUT = ['#ffd166', '#06d6a0', '#4cc9f0', '#f72585', '#ff9f1c'];
function Donut({ s }) {
  const total = s.areas.reduce((t, a) => t + a.ms, 0) || 1;
  const C = 2 * Math.PI * 70;
  let at = 0;
  return (
    <div className="wr-body wr-donut">
      <Kicker>Where your time went</Kicker>
      <div className="wr-donut-wrap">
        <svg viewBox="0 0 200 200" className="wr-donut-svg" role="img" aria-label={s.areas.map((a) => `${a.label} ${Math.round((a.ms / total) * 100)}%`).join(', ')}>
          <circle cx="100" cy="100" r="70" className="wr-donut-bg" />
          {s.areas.map((a, i) => {
            const len = (a.ms / total) * C;
            const seg = (
              <circle
                key={a.id}
                cx="100"
                cy="100"
                r="70"
                className="wr-seg"
                style={{ stroke: DONUT[i % DONUT.length], strokeDasharray: `${Math.max(0, len - 2)} ${C}`, strokeDashoffset: -at, '--len': len, '--i': i }}
              />
            );
            at += len;
            return seg;
          })}
        </svg>
        <div className="wr-donut-mid">
          <b>{s.top.share}%</b>
          <span>{s.top.label}</span>
        </div>
      </div>
      <ul className="wr-legend">
        {s.areas.map((a, i) => (
          <li key={a.id} className="wr-line" style={{ '--i': 3 + i }}>
            <i style={{ background: DONUT[i % DONUT.length] }} />
            {a.label} <small>{hoursNum(a.ms)} h</small>
          </li>
        ))}
      </ul>
      <Line i={8} className="wr-strong">
        {s.top.share >= 60 ? `${s.top.label} is basically your middle name.` : `${s.top.label} came first, with a little bit of everything.`}
      </Line>
    </div>
  );
}

// Month by month: bars that grow, the best one with a crown.
function Bars({ s }) {
  const max = Math.max(...s.months.map((m) => m.ms), 1);
  const up = s.best.before != null && s.best.ms > s.best.before;
  return (
    <div className="wr-body wr-bars">
      <Kicker>Your best month</Kicker>
      <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
        {monthText(s.best.month)} 👑
      </h2>
      <div className="wr-chart" role="img" aria-label={s.months.map((m) => `${monthText(m.month)} ${hoursNum(m.ms)} hours`).join(', ')}>
        {s.months.map((m, i) => (
          <div key={m.month} className={`wr-bar${m.month === s.best.month ? ' best' : ''}`} style={{ '--h': m.ms / max, '--i': i }}>
            <span className="wr-bar-v">{hoursNum(m.ms)}</span>
            <i />
            <span className="wr-bar-m">{monthText(m.month).slice(0, 3)}</span>
          </div>
        ))}
      </div>
      <Line i={6} className="wr-strong">
        {hoursNum(s.best.ms)} hours in {monthText(s.best.month)}
        {up ? `, up from ${hoursNum(s.best.before)} in ${monthText(s.best.beforeMonth)}. Glow up! 📈` : '. Your biggest month yet.'}
      </Line>
    </div>
  );
}

// ---------- work ----------
const BOXES = ['#ff9f1c', '#f4d35e', '#ee964b', '#f95738', '#ffd6a5'];
function Stack({ s, calm, fx, play }) {
  const shown = Math.min(12, s.n);
  return (
    <div className="wr-body wr-stack">
      <Kicker>Tasks you finished</Kicker>
      <div className="wr-stack-row">
        <div className="wr-boxes" aria-hidden="true">
          {Array.from({ length: shown }, (_, i) => (
            <i key={i} style={{ '--i': shown - 1 - i, background: BOXES[i % BOXES.length], '--tilt': `${((i * 37) % 9) - 4}deg` }} />
          ))}
        </div>
        <Count
          to={s.n}
          calm={calm}
          delay={400}
          className="wr-big"
          onDone={() => {
            if (s.n >= 25) {
              fx?.burst({ n: 60 });
              play('pop');
            }
          }}
        />
      </div>
      <Line i={4} className="wr-strong">
        {s.compare}
      </Line>
      <Line i={6} className="wr-tease">
        {s.tease}
      </Line>
    </div>
  );
}

function Polaroid({ s }) {
  const n = Math.min(5, Math.max(2, s.photos || s.logs));
  return (
    <div className="wr-body wr-polaroid">
      <Kicker>Writing it all down</Kicker>
      <div className="wr-snaps" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <i key={i} style={{ '--i': i, '--r': `${((i * 23) % 24) - 12}deg`, '--x': `${(i - (n - 1) / 2) * 34}px` }}>
            <span>{i % 2 ? '📸' : '📓'}</span>
          </i>
        ))}
      </div>
      <div className="wr-two">
        {s.logs > 0 && (
          <p className="wr-line" style={{ '--i': 4 }}>
            <b className="wr-mid">{s.logs}</b>
            {s.logs === 1 ? 'lab log' : 'lab logs'}
          </p>
        )}
        {s.photos > 0 && (
          <p className="wr-line" style={{ '--i': 5 }}>
            <b className="wr-mid">{s.photos}</b>
            {s.photos === 1 ? 'photo' : 'photos'}
          </p>
        )}
      </div>
      <Line i={6} className="wr-tease">
        {s.logs >= 20 ? 'The team’s memory has your handwriting. 📝' : 'Future you will thank you for these.'}
      </Line>
    </div>
  );
}

// Who you worked with most: their avatars fly in around yours.
function Avatars({ s, name }) {
  const spots = [
    ['-108px', '-24px', 'left'],
    ['108px', '-24px', 'right'],
    ['0px', '104px', 'down'],
  ];
  return (
    <div className="wr-body wr-avatars">
      <Kicker>Your lab crew</Kicker>
      <div className="wr-orbit">
        <span className="wr-me">
          <Avatar name={name} size={86} />
        </span>
        {s.people.map((p, i) => (
          <span key={p.name} className={`wr-friend from-${spots[i][2]}`} style={{ '--x': spots[i][0], '--y': spots[i][1], '--i': i }}>
            <Avatar name={p.name} size={i === 0 ? 74 : 60} />
            <small>{first(p.name)}</small>
          </span>
        ))}
      </div>
      <Line i={5} className="wr-strong">
        You and {first(s.people[0].name)}: {hoursNum(s.people[0].ms)} hours side by side.
      </Line>
      <Line i={6}>{s.people.length > 1 ? 'Great robots are built by great crews.' : 'A great duo.'}</Line>
    </div>
  );
}

// ---------- competition ----------
function Scope({ s, calm }) {
  return (
    <div className="wr-body wr-scope">
      <Kicker>Eyes on the field</Kicker>
      <div className="wr-radar" aria-hidden="true">
        <i className="wr-sweep" />
        {Array.from({ length: Math.min(9, s.teams || 3) }, (_, i) => (
          <b key={i} style={{ '--a': `${(i * 137) % 360}deg`, '--r': `${28 + ((i * 53) % 60)}%`, '--i': i }} />
        ))}
      </div>
      <p className="wr-line" style={{ '--i': 2 }}>
        <Count to={s.n} calm={calm} className="wr-big" delay={300} />
      </p>
      <Line i={3} className="wr-strong">
        {s.n === 1 ? 'match scouted' : 'matches scouted'}
        {s.teams > 0 ? `, ${plural(s.teams, 'team')} in your notes.` : '.'}
      </Line>
      <Line i={5} className="wr-tease">
        Nothing gets past you. 🔭
      </Line>
    </div>
  );
}

function Tally({ s }) {
  const marks = Math.min(25, s.n);
  return (
    <div className="wr-body wr-tally">
      <Kicker>The match log</Kicker>
      <div className="wr-marks" aria-hidden="true">
        {Array.from({ length: Math.ceil(marks / 5) }, (_, g) => (
          <span key={g} className="wr-tgroup" style={{ '--g': g }}>
            {Array.from({ length: Math.min(5, marks - g * 5) }, (_, k) => (
              <i key={k} className={k === 4 ? 'cross' : ''} style={{ '--k': g * 5 + k }} />
            ))}
          </span>
        ))}
      </div>
      <Line i={3} className="wr-strong">
        You logged {plural(s.n, 'run')}.
      </Line>
      <Line i={4}>{s.drove > 0 ? `And drove in ${plural(s.drove, 'match', 'matches')}. Hands steady. 🎮` : 'Every score you wrote down made the next one better.'}</Line>
    </div>
  );
}

// A split-flap scoreboard.
function Flap({ digit, i, calm, play }) {
  const [shown, setShown] = useState(calm ? digit : '0');
  useEffect(() => {
    if (calm) {
      setShown(digit);
      return undefined;
    }
    let n = 0;
    const id = setInterval(
      () => {
        n++;
        if (n > 8 + i * 4) {
          setShown(digit);
          clearInterval(id);
          if (i === 0) play('flip');
        } else setShown(String(Math.floor(Math.random() * 10)));
      },
      70,
    );
    return () => clearInterval(id);
  }, [digit, i, calm, play]);
  return (
    <span className="wr-flap" key={shown}>
      {shown}
    </span>
  );
}
function Scoreboard({ s, calm, play, fx }) {
  const b = s.best;
  const digits = String(b.total).split('');
  useEffect(() => {
    if (calm) return undefined;
    const t = setTimeout(() => fx?.burst({ n: 50, y: window.innerHeight * 0.35 }), 1300);
    return () => clearTimeout(t);
  }, [calm, fx]);
  return (
    <div className="wr-body wr-score">
      <Kicker>{s.team ? 'The team’s best match' : 'The best match you were part of'}</Kicker>
      <div className="wr-board" role="img" aria-label={`${b.total} points`}>
        <span className="wr-board-head">{b.label || 'MATCH'} · HOME</span>
        <div className="wr-flaps">
          {digits.map((d, i) => (
            <Flap key={i} digit={d} i={digits.length - 1 - i} calm={calm} play={play} />
          ))}
        </div>
        <span className="wr-board-foot">POINTS</span>
      </div>
      <div className="wr-parts">
        {[
          ['Auto', b.auto],
          ['TeleOp', b.teleop],
          ['Endgame', b.endgame],
        ].map(([l, v], i) => (
          <span key={l} className="wr-line" style={{ '--i': 4 + i }}>
            <b>{v}</b>
            {l}
          </span>
        ))}
      </div>
      <Line i={7}>{dayText(b.date)}. What a match. 🏆</Line>
    </div>
  );
}

function Tickets({ s }) {
  return (
    <div className="wr-body wr-tickets">
      <Kicker>You were there</Kicker>
      <div className="wr-ticket-list">
        {s.events.slice(0, 4).map((e, i) => (
          <div key={`${e.name}-${e.start}`} className="wr-ticket" style={{ '--i': i, '--r': `${i % 2 ? 2 : -3}deg` }}>
            <span className="wr-ticket-stub" aria-hidden="true">
              🎟️
            </span>
            <span>
              <b>{e.name}</b>
              <small>{dayText(e.start)}</small>
            </span>
          </div>
        ))}
      </div>
      <Line i={5} className="wr-strong">
        {s.events.length === 1 ? 'One event. All the nerves. All the fun.' : `${s.events.length} events. Pit crew energy. ⚡`}
      </Line>
    </div>
  );
}

// ---------- fun ----------
function Pet({ s, fx, play }) {
  const [hop, setHop] = useState(0);
  const pat = (e) => {
    e.stopPropagation();
    setHop((h) => h + 1);
    const r = e.currentTarget.getBoundingClientRect();
    fx?.hearts(r.left + r.width / 2, r.top + 20);
    play('pop');
  };
  return (
    <div className="wr-body wr-pet">
      <Kicker>Your sidekick</Kicker>
      <button type="button" className="wr-pet-btn" onClick={pat} aria-label={`Pat ${s.pet.name}`}>
        <span key={hop} className={`wr-pet-art${hop ? ' hop' : ''}`}>
          <PetArt species={s.pet.species} stage={s.pet.stage} mood="happy" size={170} />
        </span>
        <i className="wr-pet-shadow" aria-hidden="true" />
      </button>
      <h2 className="wr-h wr-line" style={{ '--i': 2 }}>
        {s.pet.name}
      </h2>
      <p className="wr-level wr-line" style={{ '--i': 3 }}>
        Level <b>{s.pet.level}</b>
      </p>
      {s.game && (
        <Line i={4} className="wr-strong">
          Favorite game: {s.game.name}. Best: {s.game.text}.
        </Line>
      )}
      <Line i={5} className="wr-tease">
        {hop >= 3 ? `${s.pet.name} says thank you for all the pats. 💖` : 'Psst: give them a pat.'}
      </Line>
    </div>
  );
}

function Pixel({ s, calm, fx, play }) {
  useEffect(() => {
    if (calm) return undefined;
    const t = setTimeout(() => {
      fx?.pixels(70);
      play('blip');
    }, 500);
    return () => clearTimeout(t);
  }, [calm, fx, play]);
  return (
    <div className="wr-body wr-pixel">
      <p className="wr-press">PRESS START</p>
      <p className="wr-px-k wr-line" style={{ '--i': 1 }}>
        ARCADE WINS
      </p>
      <p className="wr-line" style={{ '--i': 2 }}>
        <Count to={s.wins} calm={calm} delay={500} ms={900} className="wr-px-big" />
      </p>
      {s.best && (
        <div className="wr-cart wr-line" style={{ '--i': 4 }}>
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
      <Line i={6} className="wr-px-small">
        {s.wins >= 20 ? 'HIGH SCORE ENERGY' : 'PLAYER 1 READY'}
      </Line>
    </div>
  );
}

function Coins({ s, calm, fx, play }) {
  useEffect(() => {
    if (calm) return undefined;
    const t = setTimeout(() => {
      fx?.coins(46);
      play('coin');
    }, 350);
    return () => clearTimeout(t);
  }, [calm, fx, play]);
  const exact = s.coins < 1e9;
  return (
    <div className="wr-body wr-coins">
      <Kicker>Jackson coins earned</Kicker>
      <div className="wr-coin-big">
        <span className="wr-coin" aria-hidden="true">
          🪙
        </span>
        {exact ? <Count to={s.coins} calm={calm} delay={400} className="wr-big" /> : <span className="wr-big">{s.text}</span>}
      </div>
      <Line i={4}>From tasks, lab time, games and prizes.</Line>
      <Line i={5} className="wr-tease">
        {s.coins >= 1000 ? 'Make it rain. 💸' : 'Every coin earned, not given.'}
      </Line>
    </div>
  );
}

function Emoji({ s, calm, fx, play }) {
  const taps = useRef(0);
  const [boing, setBoing] = useState(0);
  const tap = (e) => {
    e.stopPropagation();
    setBoing((b) => b + 1);
    play('pop');
    taps.current += 1;
    // Easter egg: five taps make it rain.
    if (taps.current >= 5 && s.emoji) {
      taps.current = 0;
      fx?.emoji(s.emoji.e, 30);
      play('chime');
    }
  };
  return (
    <div className="wr-body wr-emoji">
      <Kicker>In the chat</Kicker>
      {s.emoji && (
        <button type="button" className="wr-emoji-btn" onClick={tap} aria-label={`Your most-used emoji: ${s.emoji.e}`}>
          <span key={boing} className={`wr-giant wr-boing${calm ? '' : ' go'}`}>
            {s.emoji.e}
          </span>
        </button>
      )}
      {s.emoji && (
        <Line i={2} className="wr-strong">
          Your go-to emoji. Used {plural(s.emoji.n, 'time')}.
        </Line>
      )}
      {s.messages > 0 && (
        <p className="wr-line" style={{ '--i': 3 }}>
          <Count to={s.messages} calm={calm} delay={300} className="wr-mid" /> messages sent
        </p>
      )}
      {s.list?.length > 1 && (
        <p className="wr-emoji-row wr-line" style={{ '--i': 4 }} aria-label="Your top emoji">
          {s.list.map((x) => (
            <span key={x.e}>
              {x.e}
              <small>{x.n}</small>
            </span>
          ))}
        </p>
      )}
      <Line i={5} className="wr-tease">
        {s.line}
      </Line>
    </div>
  );
}

// ---------- the team ----------
function TeamHours({ s, calm, fx }) {
  useEffect(() => {
    if (calm) return undefined;
    const t = setTimeout(() => fx?.shower(70), 900);
    return () => clearTimeout(t);
  }, [calm, fx]);
  return (
    <div className="wr-body wr-team">
      <Kicker>Now, the whole team</Kicker>
      <div className="wr-big-wrap">
        <Count to={s.ms / HOUR} calm={calm} ms={1800} delay={200} format={whole} className="wr-big" />
        <span className="wr-unit">hours, together</span>
      </div>
      <Line i={4} className="wr-strong">
        {s.people} of you, {s.days} days at the lab.
      </Line>
      <Line i={5}>{s.compare ? s.compare.replace('Or ', 'That’s ') : s.inDays}</Line>
      <Line i={6} className="wr-tease">
        Same team, same robot, one big season. 🐴
      </Line>
    </div>
  );
}

function Grid({ s, calm }) {
  return (
    <div className="wr-body wr-grid">
      <Kicker>The season in numbers</Kicker>
      <div className="wr-tiles">
        {s.items.map(([icon, value, label], i) => (
          <div key={label} className="wr-tile" style={{ '--i': i }}>
            <span aria-hidden="true">{icon}</span>
            <b>{calm || !/^[\d,.]+$/.test(value) ? value : <Count to={Number(value.replace(/,/g, ''))} calm={calm} delay={200 + i * 120} ms={900} format={(n) => (value.includes('.') ? oneDecimal(n) : whole(n))} />}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function BusiestTeam({ s }) {
  const n = Math.min(18, s.people);
  return (
    <div className="wr-body wr-packed">
      <Kicker>The day the lab was packed</Kicker>
      <h2 className="wr-h wr-line" style={{ '--i': 1 }}>
        {weekdayText(s.day)}
      </h2>
      <div className="wr-crowd" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <i key={i} style={{ '--i': i }}>
            {['🧑‍🔧', '👩‍💻', '🧑‍🏭', '👨‍🔬', '🧑‍🎨', '👩‍🔧'][i % 6]}
          </i>
        ))}
      </div>
      <Line i={4} className="wr-strong">
        {s.people} of you, all at once.
      </Line>
      <Line i={5} className="wr-tease">
        Elbow room: none. Energy: maximum.
      </Line>
    </div>
  );
}

// ---------- you ----------
function Title({ s, calm, fx, play }) {
  const [open, setOpen] = useState(calm);
  const [spin, setSpin] = useState(0);
  useEffect(() => {
    if (calm) return undefined;
    const t = setTimeout(() => {
      setOpen(true);
      fx?.burst({ n: 110, power: 640 });
      play('chime');
    }, 1100);
    return () => clearTimeout(t);
  }, [calm, fx, play]);
  const t = s.title;
  return (
    <div className="wr-body wr-title">
      <Kicker>Your season, in two words</Kicker>
      <div className={`wr-flip${open ? ' open' : ''}`}>
        <div className="wr-flip-back" aria-hidden={open}>
          <span>?</span>
        </div>
        <button
          type="button"
          className="wr-flip-front"
          aria-hidden={!open}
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
          <b>{t.name}</b>
        </button>
      </div>
      <Line i={6} className="wr-strong">
        {open ? t.line : ''}
      </Line>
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
  'team-hours': TeamHours,
  grid: Grid,
  'busiest-team': BusiestTeam,
  title: Title,
};
