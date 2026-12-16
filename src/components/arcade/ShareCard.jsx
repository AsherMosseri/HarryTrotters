import { arcadeGo } from './arcadeNav.js';
import { coinsText } from '../../../functions/shared/coinText.js';
import './arcade.css';
import WrappedShare from '../wrapped/WrappedShare.jsx';

// A share from the Arcade (functions/arcadeShare.js), in any chat: what was
// shared, the note the person added, and a button to the right place in the
// Arcade (a game to join, a tournament to sign up for, the game to play).
// The card is the server's, so what it says is what happened.
export function ShareBody({ m }) {
  const c = m.cmd || {};
  // Season Wrapped's cards (4.0) have their own look.
  if (c.kind === 'wrapped') return <WrappedShare m={m} />;
  const left = c.until ? Math.max(0, c.until - Date.now()) : 0;
  return (
    <div className={`arc-share arc-share-${c.kind || 'result'}${c.win ? ' won' : ''}`}>
      <span className="arc-share-art" aria-hidden="true">
        {c.icon || '🎮'}
      </span>
      <span className="arc-share-text">
        <span className="arc-share-kicker">{c.title || 'Arcade'}</span>
        <b className="arc-share-line">{c.line}</b>
        {c.note && <span className="arc-share-note">“{c.note}”</span>}
        {c.kind === 'invite' && (c.bet > 0 || left > 0) && (
          <span className="arc-share-meta">
            {c.bet > 0 ? `Bet ${coinsText(c.bet)}` : 'No bet'}
            {left > 0 ? ` · ${Math.max(1, Math.round(left / 60000))} min left` : ''}
          </span>
        )}
      </span>
      {c.open && (
        <button type="button" className="btn arc-share-btn" onClick={() => arcadeGo(c.open)}>
          {c.button || 'Open'}
        </button>
      )}
    </div>
  );
}
