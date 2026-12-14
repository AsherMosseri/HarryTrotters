import { useEffect, useRef, useState } from 'react';
import { midnightPassed, newYearCountdown, newYearDay } from '../../../functions/shared/winter.js';
import { useWinter } from '../../winter.js';
import { celebrate } from '../../motion.js';

// New Year (4.0, in the season): on Dec 31 Today's band counts down to
// midnight by the device's clock, and on Jan 1 it says Happy New Year. The
// countdown is for everyone with 4.0 (it's the date, not decoration).
export default function NewYearLine() {
  const w = useWinter();
  const [now, setNow] = useState(() => new Date());
  const ny = w.four && w.season ? newYearCountdown(now) : null;
  const day = w.four && w.season ? newYearDay(now) : null;
  const fast = !!ny;
  useEffect(() => {
    if (!w.four || !w.season) return undefined;
    const t = setInterval(() => setNow(new Date()), fast ? 1000 : 30000);
    return () => clearInterval(t);
  }, [w.four, w.season, fast]);
  if (ny)
    return (
      <p className={`ws-ny${ny.final ? ' final' : ''}`} role="timer" aria-live={ny.final ? 'polite' : 'off'}>
        <span aria-hidden="true" className="ws-ny-spark" />
        New Year in <b className="mono">{ny.text}</b>
      </p>
    );
  if (day)
    return (
      <p className="ws-ny">
        <span aria-hidden="true" className="ws-ny-spark" />
        Happy New Year! Welcome to <b>{day}</b>.
      </p>
    );
  return null;
}

// Confetti when the clock passes midnight into Jan 1 while the app is open
// (anywhere in it). celebrate() is skipped when Celebrations or Animations
// are off, and with Reduce Motion (motion.js).
export function useNewYearMidnight(on) {
  const prev = useRef(null);
  useEffect(() => {
    if (!on) return undefined;
    prev.current = new Date();
    const t = setInterval(() => {
      const n = new Date();
      if (midnightPassed(prev.current, n)) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        [0.25, 0.5, 0.75].forEach((x, i) => setTimeout(() => celebrate({ x: w * x, y: h * (0.3 + 0.08 * i), count: 26 }), i * 260));
        setTimeout(() => celebrate({ x: w / 2, y: h * 0.22, count: 30 }), 900);
      }
      prev.current = n;
    }, 1000);
    return () => clearInterval(t);
  }, [on]);
}
