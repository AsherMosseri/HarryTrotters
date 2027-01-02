import { useEffect, useState } from 'react';
import { newYearCountdown, newYearDay } from '../../../functions/shared/winter.js';
import { useWinter } from '../../winter.js';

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
        <span>
          Happy New Year! Welcome to <b>{day}</b>.
        </span>
      </p>
    );
  return null;
}
