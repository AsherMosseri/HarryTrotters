import { useEffect, useRef, useState } from 'react';
import { useHeard } from '../../data/heard.js';
import { Avatar, CloseIcon, Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useEscape } from '../../util.js';
import { animOn } from '../../motion.js';
import { CoinNum } from '../CoinNum.jsx';
import { COOLDOWN, dailyAmount } from '../../../functions/shared/casino.js';
import { AWARD_CAPS, teamDay } from '../../../functions/shared/coins.js';
import { ECONOMY_LABEL, ROB_ODDS, coinButtons } from '../../../functions/shared/arcadeHome.js';
import { WEEKDAY, WEEKDAY_LETTER, clockText, shortClock, dayNum, monthGrid, monthName, resetIn, ringFill, streakView, weekStrip, weekdayOf } from './coinActs.js';
import './coinacts.css';

// The Arcade's coin actions (4.0): Daily bonus, Work, Beg and Rob. Each is a
// tile in the header (its own art and live state: Ready, a cooldown ring,
// the streak) that opens its own sheet: a streak calendar, a job card, a
// begging robot, the rob picker. The play function decides every result and
// pays it (functions/index.js, shared/casino.js); a sheet sends the same
// command the buttons sent, shows "working…" until the server answers and its
// card is in, then reveals what the card says. Errors (a cooldown, not on a
// shift, already claimed) show in the sheet. Animations are short, a tap
// skips them, and with Moving things off (Animations off or Reduce Motion)
// nothing moves: the result just shows. Classes start with coinact- (coinacts.css).

const REVEAL_MS = 1300;
const MIN_WORKING_MS = 500;
const first = (n) => (n === 'Trotbot' ? 'Trotbot' : String(n || '').split(' ')[0]);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const dayLabel = (day) => `${WEEKDAY[weekdayOf(day)]}, ${monthName(day).slice(0, 3)} ${dayNum(day)}`;

// Re-renders every `every` ms (cooldowns and the day's countdown).
function useNow(every = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

// Where each action stands now, from the bank doc (the same numbers as the
// server: shared/arcadeHome.js coinButtons, shared/casino.js COOLDOWN).
export function useCoinState(myBank, onShift, every = 30000) {
  const now = useNow(every);
  const today = teamDay(now);
  const yesterday = teamDay(now - 86400000);
  const btns = coinButtons(myBank || {}, { day: today, yesterday, now, onShift, cooldown: COOLDOWN });
  const streak = streakView(myBank?.daily, today, yesterday);
  return { now, today, yesterday, btns, streak };
}

// ---------- art (drawn for this app, in the Arcade's colors) ----------
// (With the Arcade's colors as fallbacks, so the small art also draws on a
// chat card outside the Arcade.)
const A = 'var(--arc-a, #ff5aa8)';
const B = 'var(--arc-b, #3fe3d2)';
const C = 'var(--arc-c, #9d8cff)';
const COIN = 'var(--arc-coin, #ffcb45)';
const INK = 'var(--arc-ink, #120f24)';
const STROKE = { fill: 'none', stroke: INK, strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' };

function Coin({ x, y, r = 6, className = '', style }) {
  return (
    <g className={className} style={style}>
      <circle cx={x} cy={y} r={r} fill="#c88a0c" />
      <circle cx={x} cy={y} r={r * 0.78} fill={COIN} />
      <path d={`M${x + r * 0.2} ${y - r * 0.45}v${r * 0.55}c0 ${r * 0.3}-${r * 0.2} ${r * 0.45}-${r * 0.45} ${r * 0.45}`} fill="none" stroke="#7a4b00" strokeWidth={Math.max(1, r * 0.22)} strokeLinecap="round" />
    </g>
  );
}

const TILE_ART = {
  daily: (
    <>
      <rect x="7" y="10" width="34" height="31" rx="6" fill="#fff" />
      <rect x="7" y="10" width="34" height="10" rx="5" fill={A} />
      <rect x="7" y="15" width="34" height="5" fill={A} />
      <path d="M15 6v8M33 6v8" {...STROKE} stroke={C} strokeWidth="3" />
      <circle cx="24" cy="30" r="7.5" fill="none" stroke={A} strokeWidth="2.6" />
      <path d="M20.5 30l2.6 2.6 4.6-5" {...STROKE} stroke={A} />
    </>
  ),
  work: (
    <>
      <circle cx="30" cy="28" r="11" fill={B} />
      <circle cx="30" cy="28" r="4" fill={INK} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <rect key={a} x="28" y="14" width="4" height="5" rx="1" fill={B} transform={`rotate(${a} 30 28)`} />
      ))}
      <path d="M9 37l14-14" stroke={COIN} strokeWidth="5.5" strokeLinecap="round" />
      <path d="M19 15a6 6 0 1 0 6 8l-3-1-2-4z" fill={COIN} />
    </>
  ),
  beg: (
    <>
      <path d="M24 6v5" {...STROKE} stroke={A} />
      <circle cx="24" cy="6" r="2.6" fill={A} />
      <rect x="11" y="11" width="26" height="19" rx="7" fill={B} />
      <rect x="14.5" y="15" width="19" height="10" rx="4" fill={INK} />
      <circle cx="20" cy="20" r="2" fill={B} />
      <circle cx="28" cy="20" r="2" fill={B} />
      <path d="M26 33h14l-2 10H28z" fill="#d6dbea" />
      <ellipse cx="33" cy="33" rx="7" ry="2" fill="#aab2c8" />
      <rect x="13" y="31" width="14" height="10" rx="4" fill={C} />
    </>
  ),
  rob: (
    <>
      <path d="M12 36c0-7 5-12 12-12s12 5 12 12v4H12z" fill={C} />
      <circle cx="24" cy="17" r="9" fill={C} />
      <path d="M13 15.5c3-2 19-2 22 0v4c-3 1.5-19 1.5-22 0z" fill={INK} />
      <circle cx="20" cy="17.5" r="1.7" fill="#fff" />
      <circle cx="28" cy="17.5" r="1.7" fill="#fff" />
      <path d="M33 30c4-1 8 2 8 6s-3 6-6 6h-3z" fill="#c9a36b" />
      <Coin x={36} y={36} r={3.6} />
    </>
  ),
};

export function ActArt({ id, size = 44 }) {
  return (
    <svg className="coinact-art" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {TILE_ART[id]}
    </svg>
  );
}

// A cooldown ring: fills as the wait runs out (full: ready).
function Ring({ fill, size = 56, stroke = 4, className = '' }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  return (
    <svg className={`coinact-ring ${className}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className="coinact-ring-track" strokeWidth={stroke} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className="coinact-ring-fill"
        strokeWidth={stroke}
        fill="none"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - fill)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        strokeLinecap="round"
      />
    </svg>
  );
}

// A burst of coins out of a point (the claim, a gift in the cup).
function CoinBurst({ n = 10 }) {
  return (
    <span className="coinact-burst" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ '--a': `${(360 / n) * i + (i % 2 ? 9 : -9)}deg`, '--d': `${46 + (i % 3) * 16}px`, '--t': `${(i % 4) * 0.03}s` }} />
      ))}
    </span>
  );
}

// ---------- on a chat card (4.0) ----------
// The daily bonus card's week: the streak's days stamped up to the day it
// was claimed (the card's own day), then what the next days pay.
export function CardWeek({ streak, at }) {
  const day = teamDay(at || Date.now());
  const view = streakView({ day, streak }, day);
  return (
    <span className="coinact-card-week" role="img" aria-label={`${plural(streak, 'day')} in a row`}>
      {weekStrip(view, 7, 4).map((s) => (
        <span key={s.day} className={`coinact-card-sq k-${s.kind}`}>
          <span className="coinact-card-wd">{WEEKDAY_LETTER[weekdayOf(s.day)]}</span>
          {s.kind === 'stamped' ? (
            <svg viewBox="0 0 32 32" width="16" height="16" aria-hidden="true">
              <path d="M8 16.5l5 5 11-12" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <span className="coinact-card-pay">+{s.pay}</span>
          )}
        </span>
      ))}
    </span>
  );
}
// A card's picture: the begging robot, or the job's own icon.
export function CardArt({ id, icon }) {
  return <span className={`cz-econ-icon coinact-card-art coinact-card-art-${id}`}>{icon ? <span className="coinact-card-emoji">{icon}</span> : <ActArt id={id} size={40} />}</span>;
}

// ---------- the tiles in the header ----------
function Tile({ id, title, state, ready, wait, total, onOpen, hint, badge }) {
  const waiting = wait > 0;
  return (
    <button type="button" className={`coinact-tile coinact-tile-${id}${ready ? ' is-ready' : ''}${waiting ? ' is-waiting' : ''}`} onClick={onOpen} aria-label={`${title}: ${hint || state}`}>
      <span className="coinact-tile-art">
        {waiting && <Ring fill={ringFill(wait, total)} size={46} stroke={3.5} />}
        <ActArt id={id} size={34} />
        {badge}
      </span>
      <span className="coinact-tile-text">
        <b>{title}</b>
        <span className="coinact-tile-state">{state}</span>
      </span>
    </button>
  );
}

export function CoinTiles({ myBank, onShift, onOpen }) {
  const { now, today, btns, streak } = useCoinState(myBank, onShift);
  const d = btns.daily;
  const reset = resetIn(today, now);
  // What you've claimed and when isn't in yet: no "Ready" that may not be so.
  const known = useHeard('?Bank');
  return (
    <div className="coinact-tiles-wrap">
      <div className="coinact-tiles" role="group" aria-label="Coin actions">
        <Tile
          id="daily"
          title={ECONOMY_LABEL.daily}
          ready={known && d.ready}
            state={!known ? '…' : d.ready ? `Claim ${streak.pay}` : 'Done today'}
          hint={!known ? 'loading' : d.ready ? `ready, day ${streak.next} pays ${streak.pay}` : `claimed today, ${streak.streak}-day streak, next in ${clockText(reset)}`}
          onOpen={() => onOpen('daily')}
          badge={
            streak.streak > 0 && (
              <span className="coinact-flame" aria-hidden="true">
                <Icon name="flame" size={12} />
                {streak.streak}
              </span>
            )
          }
        />
        <Tile
          id="work"
          title={ECONOMY_LABEL.work}
          ready={known && btns.work.ready}
          wait={onShift ? btns.work.wait : 0}
          total={COOLDOWN.work}
          state={!known ? '…' : !onShift ? 'Clock in first' : btns.work.ready ? 'Ready' : `In ${shortClock(btns.work.wait)}`}
          onOpen={() => onOpen('work')}
        />
        <Tile id="beg" title={ECONOMY_LABEL.beg} ready={known && btns.beg.ready} wait={btns.beg.wait} total={COOLDOWN.beg} state={!known ? '…' : btns.beg.ready ? 'Ready' : `In ${shortClock(btns.beg.wait)}`} onOpen={() => onOpen('beg')} />
        <Tile
          id="rob"
          title={ECONOMY_LABEL.rob}
          ready={known && btns.rob.ready}
          wait={btns.rob.wait}
          total={COOLDOWN.rob}
          state={!known ? '…' : btns.rob.ready ? `${ROB_ODDS.chance}% odds` : `In ${shortClock(btns.rob.wait)}`}
          onOpen={() => onOpen('rob')}
        />
      </div>
    </div>
  );
}

// ---------- running one: working → the server's card → reveal ----------
// run(game, args): the play function's answer ({ note } or { id }).
// cardOf(id): the card if the Arcade has it; watch(id, cb): its updates.
// watchId: a card already sent (typed /daily): show its result.
function useAct({ game, run, cardOf, watch, watchId = '', onLeave }) {
  const [phase, setPhase] = useState(watchId ? 'working' : 'idle'); // idle working reveal done problem
  const [id, setId] = useState(watchId);
  const [card, setCard] = useState(null);
  const [problem, setProblem] = useState(null);
  const started = useRef(0);
  const taken = useRef('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // The card, once it's here: from the Arcade's lists, or watched on its own.
  const have = id && !card ? cardOf(id) : null;
  useEffect(() => {
    if (!id || card) return undefined;
    const take = (m) => {
      if (!m?.cmd || m.cmd.name !== game || !alive.current || taken.current === id) return;
      taken.current = id;
      const wait = Math.max(0, MIN_WORKING_MS - (Date.now() - started.current));
      setTimeout(() => {
        if (!alive.current) return;
        setCard(m.cmd);
        setPhase(animOn('move') ? 'reveal' : 'done');
      }, animOn('move') ? wait : 0);
    };
    if (have) {
      take(have);
      return undefined;
    }
    const stop = watch?.(id, take);
    // The answer said it worked but the card hasn't come (a slow connection).
    const t = setTimeout(() => {
      if (!alive.current) return;
      setPhase((p) => (p === 'working' ? 'done' : p));
    }, 9000);
    return () => {
      stop?.();
      clearTimeout(t);
    };
  }, [id, card, have, game, watch]);
  // The reveal ends on its own (or with a tap).
  useEffect(() => {
    if (phase !== 'reveal') return undefined;
    const t = setTimeout(() => setPhase('done'), REVEAL_MS);
    return () => clearTimeout(t);
  }, [phase]);
  const go = async (args = []) => {
    if (phase === 'working' || phase === 'reveal') return null;
    started.current = Date.now();
    setProblem(null);
    setCard(null);
    setId('');
    setPhase('working');
    let r;
    try {
      r = await run(game, args);
    } catch (e) {
      r = { note: { title: 'That didn’t go through.', body: e?.message ? String(e.message) : 'Try again in a moment.' } };
    }
    if (!alive.current) return r;
    if (r?.note) {
      setProblem(r.note);
      setPhase('problem');
      return r;
    }
    if (r?.id) setId(r.id);
    else setPhase('done');
    return r;
  };
  // Closed before the result showed: the Arcade says it in a toast instead.
  const latest = useRef({});
  latest.current = { phase, id, onLeave };
  useEffect(
    () => () => {
      const l = latest.current;
      if ((l.phase === 'working' || l.phase === 'reveal') && l.id) l.onLeave?.(l.id);
    },
    [],
  );
  const skip = () => setPhase((p) => (p === 'reveal' ? 'done' : p));
  const reset = () => {
    setPhase('idle');
    setCard(null);
    setProblem(null);
    setId('');
  };
  return { phase, card, problem, id, go, skip, reset, busy: phase === 'working' || phase === 'reveal' };
}

// ---------- the sheet ----------
function ActSheet({ id, title, line, onClose, children, foot, onTapBody, wide = false }) {
  useEscape(onClose);
  return (
    <Overlay>
      <div className="panel-backdrop center arc-backdrop" onClick={onClose}>
        <div
          className={`arc arc-sheet coinact-sheet coinact-sheet-${id}${wide ? ' coinact-sheet-wide' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`coinact-${id}-title`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="arc-sheet-head">
            <span className={`arc-tile-art coinact-head-art coinact-head-${id}`} aria-hidden="true">
              <ActArt id={id} size={40} />
            </span>
            <span className="grow">
              <h2 id={`coinact-${id}-title`}>{title}</h2>
              {line && <p className="arc-sheet-line">{line}</p>}
            </span>
            <button type="button" className="icon-btn arc-icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="arc-sheet-body coinact-body" onClick={onTapBody}>
            {children}
          </div>
          {foot && <div className="arc-sheet-foot coinact-foot">{foot}</div>}
        </div>
      </div>
    </Overlay>
  );
}

function Problem({ note }) {
  if (!note) return null;
  return (
    <div className="arc-problem coinact-problem" role="alert">
      <b>{note.title}</b>
      {note.body && <span>{note.body}</span>}
    </div>
  );
}

// The amount, big, with a coin.
function Pay({ n, sign = '+', tone = 'win' }) {
  return (
    <span className={`coinact-pay ${tone}`}>
      {sign}
      <CoinNum n={n} className="mono" />
      <svg width="26" height="26" viewBox="0 0 20 20" aria-hidden="true">
        <Coin x={10} y={10} r={9} />
      </svg>
    </span>
  );
}

// What happened, for screen readers too.
function Said({ children, className = '' }) {
  return (
    <div className={`coinact-said ${className}`} role="status">
      {children}
    </div>
  );
}

// ---------- Daily bonus: the streak calendar ----------
function Square({ s, phase, onClaim, big }) {
  const claimNow = s.kind === 'today' && phase !== 'working';
  const slam = s.today && s.kind === 'stamped' && phase === 'reveal';
  const inner = (
    <>
      <span className="coinact-sq-wd">{big ? WEEKDAY[weekdayOf(s.day)] : WEEKDAY_LETTER[weekdayOf(s.day)]}</span>
      <span className="coinact-sq-num mono">{dayNum(s.day)}</span>
      {s.kind === 'stamped' ? (
        <span className={`coinact-stamp${slam ? ' slam' : ''}`} aria-hidden="true">
          <svg viewBox="0 0 32 32" width="100%" height="100%">
            <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="2.6" strokeDasharray="3 2.2" />
            <path d="M10 16.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      ) : s.kind === 'past' ? (
        <span className="coinact-sq-pay coinact-sq-blank" aria-hidden="true">·</span>
      ) : (
        <span className="coinact-sq-pay mono">+{s.pay}</span>
      )}
      {slam && <CoinBurst n={10} />}
      {s.kind === 'today' && phase === 'working' && <span className="coinact-sq-hover" aria-hidden="true" />}
    </>
  );
  const label = `${dayLabel(s.day)}${s.today ? ' (today)' : ''}: ${
    s.kind === 'stamped' ? `claimed, day ${s.n}` : s.kind === 'today' ? `claim day ${s.n} for ${s.pay} coins` : s.kind === 'past' ? 'not in the streak' : `day ${s.n} pays ${s.pay}`
  }`;
  const cls = `coinact-sq k-${s.kind}${s.today ? ' is-today' : ''}`;
  if (s.kind === 'today')
    return (
      <button type="button" className={cls} onClick={claimNow ? onClaim : undefined} aria-label={label} aria-busy={phase === 'working'}>
        {inner}
      </button>
    );
  return (
    <span className={cls} role="img" aria-label={label}>
      {inner}
    </span>
  );
}

export function DailySheet({ myBank, onShift, run, cardOf, watch, watchId, onLeave, onClose }) {
  const { now, today, yesterday, streak } = useCoinState(myBank, onShift, 15000);
  const act = useAct({ game: 'daily', run, cardOf, watch, watchId, onLeave });
  // While the claim is out and right after, the calendar shows today stamped
  // only once the server's card says so (the bank doc may lag a moment).
  const c = act.card;
  // Until the reveal, the calendar stands as it was when Claim was tapped
  // (the bank doc can update before the card comes); then it shows the card.
  const before = useRef(streak);
  if (act.phase === 'idle' || act.phase === 'problem') before.current = streak;
  const shown = c ? streakView({ day: today, streak: c.streak }, today, yesterday) : act.phase === 'working' ? before.current : streak;
  const week = weekStrip(shown);
  const month = monthGrid(shown);
  const claim = () => act.go();
  const reset = resetIn(today, now);
  const nextPay = Math.min(dailyAmount((c?.streak || shown.streak) + 1), AWARD_CAPS.game);
  const doneBefore = streak.done && !c && act.phase !== 'working';
  return (
    <ActSheet
      id="daily"
      wide
      title="Daily bonus"
      line={`5 coins, plus 1 for each day in a row, up to 15. It shares the ${AWARD_CAPS.game}-a-day limit with game prizes.`}
      onClose={onClose}
      onTapBody={act.phase === 'reveal' ? act.skip : undefined}
      foot={
        <>
          <button type="button" className="btn arc-btn-quiet" onClick={onClose}>
            Close
          </button>
          {!shown.done && (
            <button type="button" className="btn primary arc-btn-go coinact-go" disabled={act.busy} onClick={claim}>
              {act.phase === 'working' ? 'Stamping…' : `Claim ${shown.pay}`}
            </button>
          )}
        </>
      }
    >
      <div className="coinact-streak-head">
        <span className={`coinact-streak-count${shown.streak ? '' : ' none'}`}>
          <Icon name="flame" size={20} />
          <b className="mono">{shown.streak}</b>
          <span>{shown.streak === 1 ? 'day streak' : 'days in a row'}</span>
        </span>
        <span className="coinact-streak-month">
          {monthName(today)} {today.slice(0, 4)}
        </span>
      </div>
      {streak.broken && !c && !streak.done && (
        <p className="coinact-kind">
          Your {streak.broken.streak}-day streak ended on {dayLabel(streak.broken.last)}. That’s okay: today starts a new one at {dailyAmount(1)}, and it climbs back up to {dailyAmount(99)}.
        </p>
      )}
      <div className="coinact-week" role="group" aria-label="This week">
        {week.map((s) => (
          <Square key={s.day} s={s} phase={act.phase} onClaim={claim} />
        ))}
      </div>
      <div className="coinact-month" role="group" aria-label={`${monthName(today)}`}>
        <div className="coinact-month-row coinact-month-wd" aria-hidden="true">
          {WEEKDAY.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        {month.map((wk, i) => (
          <div className="coinact-month-row" key={i}>
            {wk.map((s, j) => (s ? <Square key={s.day} s={s} phase={act.phase} onClaim={claim} big /> : <span key={`x${j}`} className="coinact-sq k-out" aria-hidden="true" />))}
          </div>
        ))}
      </div>
      <Problem note={act.problem} />
      {act.phase === 'working' && <Said className="quiet">Stamping today…</Said>}
      {c && (act.phase === 'reveal' || act.phase === 'done') && (
        <Said className={`coinact-result${act.phase === 'reveal' ? ' pop' : ''}`}>
          <Pay n={c.amount} />
          <span className="coinact-result-line">
            Day {c.streak} {c.streak > 1 ? 'in a row' : 'of a new streak'}.{' '}
            {c.limit
              ? `Daily limit reached: the daily bonus and game prizes pay up to ${c.limit} coins a day together. Your streak still counts.`
              : `Come back tomorrow for ${nextPay}.`}
          </span>
        </Said>
      )}
      {act.phase === 'done' && !c && !act.problem && <Said>Done. It’s in Recent.</Said>}
      {(doneBefore || (c && act.phase === 'done')) && (
        <p className="coinact-countdown">
          <Icon name="timer" size={16} /> Tomorrow’s square opens in <b>{clockText(reset)}</b> (midnight, team time){doneBefore ? `: it pays ${nextPay}.` : '.'}
        </p>
      )}
    </ActSheet>
  );
}

// ---------- Work: the job card ----------
export function WorkSheet({ myBank, onShift, run, cardOf, watch, watchId, onLeave, onShifts, onClose }) {
  const { btns } = useCoinState(myBank, onShift, 15000);
  const act = useAct({ game: 'work', run, cardOf, watch, watchId, onLeave });
  const c = act.card;
  const wait = btns.work.wait;
  const ready = btns.work.ready && !act.busy;
  const stage = act.phase === 'working' ? 'working' : act.phase === 'reveal' ? 'reveal' : c ? 'done' : 'idle';
  return (
    <ActSheet
      id="work"
      title="Work"
      line="Clocked in at the lab, work pays 10 to 30 coins for one of your open tasks (or a lab chore). Once an hour."
      onClose={onClose}
      onTapBody={act.phase === 'reveal' ? act.skip : undefined}
      foot={
        <>
          <button type="button" className="btn arc-btn-quiet" onClick={onClose}>
            Close
          </button>
          {onShift ? (
            <button type="button" className="btn primary arc-btn-go coinact-go" disabled={!ready || !!c} onClick={() => act.go()}>
              {act.phase === 'working' ? 'Working…' : c ? 'Done for now' : btns.work.ready ? 'Get to work' : `In ${clockText(wait)}`}
            </button>
          ) : (
            <button type="button" className="btn primary arc-btn-go coinact-go" onClick={onShifts}>
              <Icon name="shifts" size={18} /> Go to Shifts
            </button>
          )}
        </>
      }
    >
      {!onShift && !c ? (
        <div className="coinact-job is-off">
          <span className="coinact-job-icon" aria-hidden="true">
            <Icon name="lock" size={26} />
          </span>
          <div className="coinact-job-text">
            <b>Clock in at the lab to work</b>
            <span>Work only pays while you’re on a shift. Clock in from Shifts, then come back here.</span>
          </div>
        </div>
      ) : (
        <div className={`coinact-job is-${stage}`}>
          <span className="coinact-job-icon" aria-hidden="true">
            {c ? <span className="coinact-job-emoji">{c.icon}</span> : <GearArt spinning={stage === 'working'} />}
            {stage === 'idle' && wait > 0 && <Ring fill={ringFill(wait, COOLDOWN.work)} size={64} stroke={4} className="coinact-job-ring" />}
          </span>
          <div className="coinact-job-text">
            <b>{c ? `You ${c.job}.` : stage === 'working' ? 'Working…' : btns.work.ready ? 'A job is waiting' : 'On a break'}</b>
            <span>{c ? c.joke : stage === 'working' ? 'Picking a job from your tasks.' : btns.work.ready ? 'One of your open tasks, or a lab chore.' : `You’re tired. Work again in ${clockText(wait)}.`}</span>
          </div>
          <span className="coinact-bar" aria-hidden="true">
            <i />
          </span>
          {c && (stage === 'reveal' || stage === 'done') && (
            <Said className={`coinact-result${stage === 'reveal' ? ' pop' : ''}`}>
              <Pay n={c.amount} />
              <span className="coinact-result-line">
                Paid for an hour’s work. Back to it in {clockText(COOLDOWN.work)}.
                {c.capped ? ' Capped at the most anyone can hold.' : ''}
              </span>
            </Said>
          )}
        </div>
      )}
      <Problem note={act.problem} />
    </ActSheet>
  );
}

function GearArt({ spinning }) {
  return (
    <svg className={`coinact-gear${spinning ? ' spin' : ''}`} width="40" height="40" viewBox="0 0 48 48">
      <g>
        <circle cx="24" cy="24" r="13" fill={B} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <rect key={a} x="21" y="5" width="6" height="8" rx="1.5" fill={B} transform={`rotate(${a} 24 24)`} />
        ))}
        <circle cx="24" cy="24" r="5" fill={INK} />
      </g>
    </svg>
  );
}

// ---------- Beg: a robot with a tin cup ----------
function BegBot({ stage, got, wait, total }) {
  const coins = Math.min(5, Math.max(0, got));
  return (
    <svg className={`coinact-bot is-${stage}`} viewBox="0 0 220 190" role="img" aria-label={stage === 'none' ? 'The robot’s cup is empty' : stage === 'got' ? 'Coins in the robot’s cup' : 'A robot holding out a tin cup'}>
      <ellipse cx="110" cy="178" rx="70" ry="7" fill="rgb(0 0 0 / 30%)" />
      <g className="coinact-bot-body">
        {/* wheels */}
        <rect x="66" y="156" width="30" height="18" rx="9" fill={INK} stroke={C} strokeWidth="3" />
        <rect x="114" y="156" width="30" height="18" rx="9" fill={INK} stroke={C} strokeWidth="3" />
        {/* body */}
        <rect x="62" y="92" width="86" height="68" rx="16" fill={C} />
        <rect x="80" y="106" width="50" height="28" rx="6" fill={INK} />
        <circle cx="92" cy="120" r="4" className="coinact-bot-light l1" fill={A} />
        <circle cx="105" cy="120" r="4" className="coinact-bot-light l2" fill={B} />
        <circle cx="118" cy="120" r="4" className="coinact-bot-light l3" fill={COIN} />
        {/* the arm that rests */}
        <path d="M64 108c-14 6-16 22-12 34" fill="none" stroke={C} strokeWidth="9" strokeLinecap="round" />
        {/* head */}
        <g className="coinact-bot-head">
          <path className="coinact-bot-antenna" d="M105 38V20" stroke={A} strokeWidth="4" strokeLinecap="round" />
          <circle className="coinact-bot-antenna-ball" cx="105" cy="17" r="6" fill={A} />
          <rect x="68" y="36" width="74" height="54" rx="18" fill={B} />
          <rect x="77" y="47" width="56" height="30" rx="11" fill={INK} />
          {stage === 'got' ? (
            <>
              <path d="M88 64q5-7 10 0M112 64q5-7 10 0" fill="none" stroke={B} strokeWidth="3.4" strokeLinecap="round" />
              <path d="M98 70q7 5 14 0" fill="none" stroke={COIN} strokeWidth="2.6" strokeLinecap="round" />
            </>
          ) : stage === 'none' ? (
            <>
              <path d="M87 60h11M112 60h11" stroke={B} strokeWidth="3.4" strokeLinecap="round" />
              <path d="M99 72q6-4 12 0" fill="none" stroke={B} strokeWidth="2.6" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle className="coinact-bot-eye" cx="93" cy="61" r="5.5" fill={B} />
              <circle className="coinact-bot-eye" cx="117" cy="61" r="5.5" fill={B} />
              <path d="M100 71h10" stroke={B} strokeWidth="2.6" strokeLinecap="round" />
            </>
          )}
        </g>
        {/* the arm with the cup */}
        <g className="coinact-bot-cuparm">
          <path d="M146 108c12 2 18 8 22 16" fill="none" stroke={C} strokeWidth="9" strokeLinecap="round" />
          <g className="coinact-bot-cup">
            <path d="M160 118h40l-5 42h-30z" fill="#d6dbea" />
            <path d="M163 130h34M164 142h32" stroke="#aab2c8" strokeWidth="2" />
            <ellipse cx="180" cy="118" rx="20" ry="5" fill="#aab2c8" />
            <ellipse cx="180" cy="118" rx="15" ry="3" fill="#5b6178" />
            {stage === 'got' &&
              Array.from({ length: coins }, (_, i) => <Coin key={i} x={170 + (i % 3) * 9} y={115 - Math.floor(i / 3) * 5} r={5.5} className="coinact-drop" style={{ '--i': i }} />)}
          </g>
        </g>
      </g>
      {wait > 0 && (
        <g className="coinact-bot-wait">
          <circle cx="180" cy="139" r="34" fill="none" stroke="var(--arc-line)" strokeWidth="4" />
          <circle
            cx="180"
            cy="139"
            r="34"
            fill="none"
            stroke="var(--arc-b)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={2 * Math.PI * 34}
            strokeDashoffset={2 * Math.PI * 34 * (1 - ringFill(wait, total))}
            transform="rotate(-90 180 139)"
          />
        </g>
      )}
      {stage === 'none' && (
        <g className="coinact-bot-puff" aria-hidden="true">
          <circle cx="172" cy="104" r="4" fill="var(--arc-muted)" />
          <circle cx="182" cy="98" r="3" fill="var(--arc-muted)" />
          <circle cx="190" cy="104" r="2.5" fill="var(--arc-muted)" />
        </g>
      )}
    </svg>
  );
}

export function BegSheet({ myBank, onShift, run, cardOf, watch, watchId, onLeave, onClose }) {
  const { btns } = useCoinState(myBank, onShift, 15000);
  const act = useAct({ game: 'beg', run, cardOf, watch, watchId, onLeave });
  const c = act.card;
  const wait = btns.beg.wait;
  const ready = btns.beg.ready && !act.busy;
  const stage = act.phase === 'working' ? 'working' : c ? (c.amount > 0 ? 'got' : 'none') : 'idle';
  const tap = () => (act.phase === 'reveal' ? act.skip() : ready ? act.go() : null);
  return (
    <ActSheet
      id="beg"
      title="Beg"
      line="Hold out the cup: about half the time someone drops in 1 to 8 coins. Once every 15 minutes."
      onClose={onClose}
      onTapBody={act.phase === 'reveal' ? act.skip : undefined}
      foot={
        <>
          <button type="button" className="btn arc-btn-quiet" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn primary arc-btn-go coinact-go" disabled={!ready} onClick={() => act.go()}>
            {act.phase === 'working' ? 'Begging…' : btns.beg.ready ? (c ? 'Beg again' : 'Beg') : `In ${clockText(wait)}`}
          </button>
        </>
      }
    >
      <button type="button" className={`coinact-scene coinact-beg-scene is-${act.phase}`} onClick={tap} disabled={!ready && act.phase !== 'reveal'} aria-label={ready ? 'Tap the robot to beg' : 'The robot'}>
        <BegBot stage={stage} got={c?.amount || 0} wait={act.phase === 'idle' || act.phase === 'problem' ? wait : 0} total={COOLDOWN.beg} />
        {act.phase === 'reveal' && c?.amount > 0 && <CoinBurst n={8} />}
        <span className="coinact-scene-hint">
          {act.phase === 'working' ? 'Rattling the cup…' : ready && !c ? 'Tap the robot to beg' : !btns.beg.ready && !c ? `Cup’s resting: ${clockText(wait)}` : ''}
        </span>
      </button>
      {c && (act.phase === 'reveal' || act.phase === 'done') && (
        <Said className={`coinact-result${act.phase === 'reveal' ? ' pop' : ''}${c.amount > 0 ? '' : ' none'}`}>
          {c.amount > 0 ? (
            <>
              <Pay n={c.amount} />
              <span className="coinact-result-line">
                {cap(c.who)} {c.verb} {plural(c.amount, 'coin')}. <span className="coinact-joke">{c.joke}</span>
                {c.capped ? ' Capped at the most anyone can hold.' : ''}
              </span>
            </>
          ) : (
            <>
              <span className="coinact-nothing">Nothing.</span>
              <span className="coinact-result-line">{c.rude}</span>
            </>
          )}
        </Said>
      )}
      {act.phase === 'done' && !c && !act.problem && <Said>Done. It’s in Recent.</Said>}
      <Problem note={act.problem} />
    </ActSheet>
  );
}

// ---------- Rob: the picker, then the sneak ----------
function RobScene({ stage, phase, amount }) {
  return (
    <div className={`coinact-rob-scene is-${stage} ph-${phase}`} aria-hidden="true">
      <svg viewBox="0 0 300 120" width="100%" height="100%">
        <path d="M0 104h300" stroke="var(--arc-line)" strokeWidth="3" />
        {/* the safe */}
        <g className="coinact-safe">
          <rect x="226" y="40" width="58" height="64" rx="8" fill="#2c2556" stroke={C} strokeWidth="3" />
          <circle cx="255" cy="72" r="13" fill="none" stroke={C} strokeWidth="3" />
          <path d="M255 62v6M255 76v6M245 72h6M259 72h6" stroke={C} strokeWidth="2.5" strokeLinecap="round" />
        </g>
        {/* the sneak */}
        <g className="coinact-sneak">
          <path d="M40 104c0-22 8-40 26-40s26 18 26 40z" fill={C} />
          <circle cx="66" cy="52" r="17" fill={C} />
          <path d="M48 48c6-4 30-4 36 0v8c-6 3-30 3-36 0z" fill={INK} />
          <circle cx="59" cy="52" r="2.6" fill="#fff" />
          <circle cx="73" cy="52" r="2.6" fill="#fff" />
          <path className="coinact-sack" d="M90 78c10-3 18 4 18 12s-6 14-14 14h-6z" fill="#c9a36b" />
          {stage === 'away' && <Coin x={98} y={92} r={6} />}
        </g>
        {stage === 'caught' && (
          <g className="coinact-bars">
            {[30, 52, 74, 96, 118].map((x) => (
              <rect key={x} x={x} y="20" width="6" height="86" rx="3" fill="#8d93ad" />
            ))}
            <rect x="24" y="16" width="106" height="8" rx="4" fill="#8d93ad" />
          </g>
        )}
        {stage === 'caught' && (
          <g className="coinact-siren">
            <circle cx="160" cy="24" r="12" fill="#ff5a6e" className="red" />
            <circle cx="190" cy="24" r="12" fill="#4aa3ff" className="blue" />
          </g>
        )}
        {stage === 'away' && amount > 0 && (
          <g className="coinact-loot">
            <Coin x={150} y={86} r={7} />
            <Coin x={168} y={80} r={7} />
            <Coin x={186} y={88} r={7} />
          </g>
        )}
      </svg>
    </div>
  );
}

export function RobSheet({ roster, me, myBank, onShift, run, cardOf, watch, watchId, onLeave, onClose }) {
  const { btns } = useCoinState(myBank, onShift, 15000);
  const act = useAct({ game: 'rob', run, cardOf, watch, watchId, onLeave });
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const c = act.card;
  const k = q.trim().toLowerCase();
  const names = roster.filter((n) => n !== me && (!k || n.toLowerCase().includes(k))).slice(0, 40);
  const wait = btns.rob.wait;
  const showScene = act.phase === 'working' || !!c;
  const stage = act.phase === 'working' ? 'sneak' : c ? (c.ok ? 'away' : 'caught') : 'idle';
  const target = c?.to || who;
  return (
    <ActSheet
      id="rob"
      title="Rob a teammate"
      line="About 1 in 3 chance to steal up to 100 coins. If you’re caught, you pay them up to 60."
      onClose={onClose}
      onTapBody={act.phase === 'reveal' ? act.skip : undefined}
      foot={
        c ? (
          <button type="button" className="btn primary arc-btn-go" onClick={onClose}>
            Done
          </button>
        ) : (
          <>
            <button type="button" className="btn arc-btn-quiet" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn primary arc-btn-go coinact-go" disabled={!who || act.busy || !btns.rob.ready} onClick={() => act.go([`@${who}`])}>
              {act.phase === 'working' ? 'Sneaking…' : !btns.rob.ready ? `In ${clockText(wait)}` : who ? `Rob ${first(who)}` : 'Pick someone'}
            </button>
          </>
        )
      }
    >
      {showScene ? (
        <>
          <RobScene stage={stage} phase={act.phase} amount={c?.amount || 0} />
          {act.phase === 'working' && <Said className="quiet">Sneaking up on {first(target)}…</Said>}
          {c && (act.phase === 'reveal' || act.phase === 'done') && (
            <Said className={`coinact-result${act.phase === 'reveal' ? ' pop' : ''}${c.ok ? '' : ' lose'}`}>
              {c.ok ? (
                <>
                  <span className="coinact-verdict away">Got away!</span>
                  <Pay n={c.amount} />
                  <span className="coinact-result-line">You took {plural(c.amount, 'coin')} from {first(c.to)}.{c.capped ? ' Capped at the most anyone can hold.' : ''}</span>
                </>
              ) : (
                <>
                  <span className="coinact-verdict caught">Caught!</span>
                  <Pay n={c.amount} sign="−" tone="lose" />
                  <span className="coinact-result-line">You paid {first(c.to)} a {c.amount}-coin fine.</span>
                </>
              )}
            </Said>
          )}
        </>
      ) : (
        <>
          {!btns.rob.ready && (
            <div className="coinact-wait-row">
              <Ring fill={ringFill(wait, COOLDOWN.rob)} size={44} stroke={4} />
              <span>The lab is watching you. Try again in {clockText(wait)}.</span>
            </div>
          )}
          {/* The exact rules (shared/casino.js rob), for whoever wants them. */}
          <details className="coinact-how">
            <summary>How it works</summary>
            <div className="coinact-odds">
              <div>
                <b className="good">{ROB_ODDS.chance}%</b> you get away with {ROB_ODDS.take}.
              </div>
              <div>
                <b className="bad">{100 - ROB_ODDS.chance}%</b> you’re caught and pay them {ROB_ODDS.fine}.
              </div>
              <div className="coinact-odds-small">Once every 3 hours. You need at least 20 coins to try, and they need at least 30.</div>
            </div>
          </details>
          <input className="input arc-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the team" aria-label="Search the team" />
          <div className="arc-people-list" role="radiogroup" aria-label="Who">
            {names.map((n) => (
              <button
                type="button"
                key={n}
                role="radio"
                aria-checked={who === n}
                className={`arc-person${who === n ? ' on' : ''}`}
                onClick={() => {
                  setWho(n);
                  if (act.phase === 'problem') act.reset();
                }}
              >
                <Avatar name={n} size={28} />
                <span className="grow">{n}</span>
                {who === n && <Icon name="check" size={18} />}
              </button>
            ))}
          </div>
        </>
      )}
      <Problem note={act.problem} />
    </ActSheet>
  );
}
