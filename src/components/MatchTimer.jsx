import { useCallback, useEffect, useRef, useState } from 'react';
import { Overlay, CloseIcon } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { useEscape, useLocalStorage } from '../util.js';
import { AUTO_S, ENDGAME_S, MATCH_S, STOPPED, TRANSITION_S, TELEOP_S, clockText, cuesBetween, elapsed, pause, phaseAt, start } from '../matchTimer.js';
import './ftc.css';

// The practice match clock (4.0): Auto, the transition, TeleOp with Endgame,
// big enough to read across the room, with a sound at each change (made
// here with the Web Audio API) and the screen kept awake while it runs.
// Opened from the Match log and the pit screen; when time's up, "Log this
// run" opens the Match log's Log a run form (Workspace.jsx).

// Keeps the screen on while `on` (the Wake Lock API, where the browser has
// it; the lock drops when the app is hidden, so it's asked for again on return).
export function useWakeLock(on) {
  useEffect(() => {
    if (!on || typeof navigator === 'undefined' || !navigator.wakeLock?.request) return;
    let lock = null;
    let alive = true;
    const ask = () =>
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (alive) lock = l;
          else l.release().catch(() => {});
        },
        () => {},
      );
    ask();
    const back = () => document.visibilityState === 'visible' && alive && ask();
    document.addEventListener('visibilitychange', back);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', back);
      lock?.release().catch(() => {});
    };
  }, [on]);
}

// One AudioContext, made on the first tap (iPhones only allow sound after one).
let audio = null;
export function soundContext() {
  const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (!AC) return null;
  if (!audio) audio = new AC();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  return audio;
}
// A tone: type, frequency (Hz), when (s from now), length (s), loudness.
function tone(ctx, { type = 'sine', freq, at = 0, len = 0.2, gain = 0.25, to }) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.linearRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.setValueAtTime(gain, t + Math.max(0.02, len - 0.05));
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + len + 0.05);
}
// Five sounds that are easy to tell apart.
const SOUNDS = {
  // Start: three quick rising notes.
  start: (c) => [523, 659, 784].forEach((f, i) => tone(c, { type: 'triangle', freq: f, at: i * 0.14, len: 0.16 + (i === 2 ? 0.25 : 0) })),
  // End of Auto: a short low buzz.
  autoEnd: (c) => tone(c, { type: 'square', freq: 220, len: 0.7, gain: 0.16 }),
  // TeleOp starts: two bell dings.
  teleop: (c) => [0, 0.32].forEach((at) => [880, 1320].forEach((f, i) => tone(c, { type: 'sine', freq: f, at: at + i * 0.004, len: 0.28, gain: i ? 0.08 : 0.22 }))),
  // Endgame: a fast up-and-down whistle.
  endgame: (c) => [0, 0.16, 0.32, 0.48].forEach((at) => tone(c, { type: 'sine', freq: 1300, to: 1900, at, len: 0.14, gain: 0.18 })),
  // The end: a long falling buzzer.
  end: (c) => {
    tone(c, { type: 'sawtooth', freq: 180, to: 120, len: 1.3, gain: 0.12 });
    tone(c, { type: 'square', freq: 184, to: 122, len: 1.3, gain: 0.06 });
  },
};
export function playCue(cue) {
  const ctx = soundContext();
  if (ctx) SOUNDS[cue]?.(ctx);
}

const SUB = {
  ready: 'Press Start when the drivers are ready.',
  auto: 'Hands off the controllers.',
  transition: 'TeleOp starts in a moment.',
  teleop: '',
  endgame: 'Endgame. Finish strong.',
  done: 'Nice run. Log it while it’s fresh.',
};

export default function MatchTimer({ onClose, onLogRun }) {
  const [clock, setClock] = useState(STOPPED);
  const [now, setNow] = useState(() => Date.now());
  const [sound, setSound] = useLocalStorage('match-timer-sound', true);
  const ms = elapsed(clock, now);
  const p = phaseAt(ms);
  const running = clock.since != null && p.key !== 'done';
  const heard = useRef(0);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  useEscape(onClose, !running);
  useWakeLock(running);

  // Tick while running; play each sound the clock passed since the last tick.
  useEffect(() => {
    if (clock.since == null) return;
    let raf = 0;
    let iv = 0;
    const tick = () => {
      const t = Date.now();
      const e = elapsed(clock, t);
      for (const cue of cuesBetween(heard.current, e)) if (soundRef.current) playCue(cue);
      heard.current = e;
      setNow(t);
      cancelAnimationFrame(raf);
      if (e < MATCH_S * 1000) raf = requestAnimationFrame(tick);
      else clearInterval(iv);
    };
    // A steady tick even when the browser slows animation frames down.
    iv = setInterval(tick, 250);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(iv);
    };
  }, [clock]);

  const go = useCallback(() => {
    soundContext(); // allowed now: this is a tap
    const t = Date.now();
    setClock((c) => start(c, t));
    setNow(t);
  }, []);
  const stop = () => setClock((c) => pause(c, Date.now()));
  const reset = () => {
    heard.current = 0;
    setClock(STOPPED);
    setNow(Date.now());
  };
  const paused = clock.since == null && ms > 0 && p.key !== 'done';
  const sub = p.key === 'teleop' ? `Endgame in ${clockText(Math.max(0, p.left - ENDGAME_S))}` : SUB[p.key];
  // The bar under the clock: the whole match, with each period's share.
  const pct = (s) => `${(s / MATCH_S) * 100}%`;

  return (
    <Overlay>
      <div className={`mt-screen mt-${p.key}${paused ? ' mt-paused' : ''}`} role="dialog" aria-modal="true" aria-label="Practice match timer" data-tour="match-timer-screen">
        <div className="mt-top">
          <span className="mt-title">Practice match</span>
          <span className="spacer" />
          <button className="mt-icon" onClick={() => setSound(!sound)} aria-label={sound ? 'Sound on' : 'Sound off'} aria-pressed={sound} title={sound ? 'Sound on' : 'Sound off'}>
            <Icon name={sound ? 'sound' : 'soundOff'} size={22} />
          </button>
          <button className="mt-icon" onClick={onClose} aria-label="Close the timer">
            <CloseIcon />
          </button>
        </div>
        <div className="mt-main" aria-live="polite">
          <p className="mt-phase">{paused ? `${p.label} · paused` : p.label}</p>
          <p className="mt-clock mono" aria-label={`${p.left} seconds left`}>
            {clockText(p.left)}
          </p>
          <p className="mt-sub">{sub}</p>
        </div>
        <div className="mt-bar" aria-hidden="true">
          <span className="mt-seg sw-auto" style={{ width: pct(AUTO_S) }} />
          <span className="mt-seg mt-seg-gap" style={{ width: pct(TRANSITION_S) }} />
          <span className="mt-seg sw-teleop" style={{ width: pct(TELEOP_S - ENDGAME_S) }} />
          <span className="mt-seg sw-endgame" style={{ width: pct(ENDGAME_S) }} />
          <span className="mt-now" style={{ left: pct(ms / 1000) }} />
        </div>
        <div className="mt-labels" aria-hidden="true">
          <span style={{ width: pct(AUTO_S + TRANSITION_S) }}>Auto 0:30</span>
          <span style={{ width: pct(TELEOP_S - ENDGAME_S) }}>TeleOp 2:00</span>
          <span style={{ width: pct(ENDGAME_S) }}>Endgame</span>
        </div>
        <div className="mt-actions">
          {p.key === 'done' ? (
            <>
              <button className="mt-btn mt-go" onClick={onLogRun} data-tour="match-timer-log">
                Log this run
              </button>
              <button className="mt-btn" onClick={reset}>
                Again
              </button>
            </>
          ) : (
            <>
              {running ? (
                <button className="mt-btn mt-go" onClick={stop}>
                  Pause
                </button>
              ) : (
                <button className="mt-btn mt-go" onClick={go}>
                  {paused ? 'Resume' : 'Start'}
                </button>
              )}
              <button className="mt-btn" onClick={reset} disabled={ms === 0}>
                Reset
              </button>
            </>
          )}
        </div>
      </div>
    </Overlay>
  );
}
