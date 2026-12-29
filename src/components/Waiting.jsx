import { useEffect, useState } from 'react';
import { useHeard, useStuck, useSure } from '../data/heard.js';

// A quiet stand-in for something that hasn't come in yet (data/heard.js): soft
// gray lines, no words, so nothing on the screen says "none" before it's known.
export function Quiet({ lines = 1, className = '' }) {
  return (
    <span className={`quiet-wait ${className}`} role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <i key={i} aria-hidden="true" />
      ))}
    </span>
  );
}

// Children that say there's nothing ("No tasks yet"): only once the server has
// said so. of: 'Tasks' or ['Tasks', 'Shifts'] (subscribeTasks…).
export function WhenSure({ of, lines = 1, wait, children }) {
  return useSure(of) ? children : wait === undefined ? <Quiet lines={lines} /> : wait;
}

// The same for facts shown from the last known answer: once there is one.
export function WhenHeard({ of, lines = 1, wait, children }) {
  return useHeard(of) ? children : wait === undefined ? <Quiet lines={lines} /> : wait;
}

// Sure once, sure for as long as the page is up: a list asked again on the way
// (a chat opened, a new day) doesn't put the stand-in back. A moment's wait
// first: one answer can start the next question (the chats, then what's unread).
const settled = new Set();
export function useSureOnce(of) {
  const key = String(of);
  const sure = useSure(of);
  const [, again] = useState(0);
  useEffect(() => {
    if (!sure || settled.has(key)) return undefined;
    const timer = setTimeout(() => {
      settled.add(key);
      again((n) => n + 1);
    }, 150);
    return () => clearTimeout(timer);
  }, [sure, key]);
  return settled.has(key);
}

// Nothing saved here and no answer for a good while: the placeholders stay, and
// this one line over the page says why. It goes by itself when the data comes.
export function CantReach() {
  if (!useStuck()) return null;
  return (
    <div className="cant-reach" role="status">
      <span>
        <b>Can’t reach the team’s data.</b> Some of this page hasn’t come in yet. It keeps trying, and fills in by itself.
      </span>
      <button type="button" className="btn small" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
