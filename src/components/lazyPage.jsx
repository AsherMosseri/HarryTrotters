import { lazy } from 'react';
import { chunk } from '../chunks.js';
import { Overlay } from './common.jsx';

// A page or pop-up whose code loads when it's first opened (chunks.js). If the
// code won't come, it says so there, with a way to try again, and the rest of
// the app stays up. over: it's a pop-up, not a page.
function DidntLoad({ over, onClose }) {
  const card = (
    <div className="empty-card" role="alert">
      <h2>This didn’t load</h2>
      <p className="muted">The connection dropped while it was coming in.</p>
      <button className="btn primary" onClick={() => location.reload()}>
        Try again
      </button>
      {over && onClose && (
        <button className="btn" onClick={() => onClose()}>
          Close
        </button>
      )}
    </div>
  );
  if (!over) return card;
  return (
    <Overlay>
      <div className="panel-backdrop center">
        <div className="dialog">{card}</div>
      </div>
    </Overlay>
  );
}

export function lazyPage(load, { over = false } = {}) {
  return lazy(() =>
    chunk(load).catch((e) => {
      console.error(e);
      return { default: (props) => <DidntLoad over={over} onClose={props.onClose} /> };
    }),
  );
}
