import { useEffect, useRef } from 'react';
import { Overlay } from '../components/common.jsx';
import { shortVersion } from './steps.js';
import './tour.css';

// After updating to a version with a tour: a small sheet instead of the text
// "What's new" card. Start tour runs it; Later and the list both count as seen
// (the tour stays in the version log and Help).
export default function TourWelcome({ version, stops, onStart, onLater, onList }) {
  const start = useRef(null);
  useEffect(() => start.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onLater();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onLater]);
  const v = shortVersion(version.version);
  return (
    <Overlay>
      <div className="panel-backdrop center tour-welcome-backdrop" onClick={onLater}>
        <div className="dialog tour-welcome" role="dialog" aria-labelledby="tw-title" aria-describedby="tw-text" onClick={(e) => e.stopPropagation()}>
          <div className="whats-new-badge">v{v}</div>
          <h2 id="tw-title">{v} is here</h2>
          <p id="tw-text" className="muted">
            A quick look at what’s new, right where it is. {stops} stops, about a minute.
          </p>
          <button type="button" className="btn primary tour-start" ref={start} onClick={onStart}>
            Start tour
          </button>
          <div className="row gap tour-welcome-more">
            <button type="button" className="link-btn small" onClick={onList}>
              Read the list instead
            </button>
            <span className="spacer" />
            <button type="button" className="btn" onClick={onLater}>
              Later
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
