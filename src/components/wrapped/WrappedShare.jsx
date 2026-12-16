// A Season Wrapped card in chat (4.0): someone's card (their title and top
// numbers) or Trotbot's post when it opens. The server builds the card from
// the stored numbers (functions/wrapped.js), so what it says is what happened.
// "Watch yours" opens your own story.
import { rangeText } from '../../../functions/shared/wrapped.js';
import { wrappedGo } from './wrappedNav.js';
import './wrappedBits.css';

export default function WrappedShare({ m }) {
  const c = m.cmd || {};
  const stats = Array.isArray(c.stats) ? c.stats.slice(0, 4) : [];
  return (
    <div className={`wr-share${c.news ? ' news' : ''}`}>
      <div className="wr-share-top">
        <span className="wr-share-emoji" aria-hidden="true">
          {c.icon || '🎁'}
        </span>
        <span>
          <span className="wr-share-k">{c.title || 'Season Wrapped'}</span>
          <b className="wr-share-line">{c.line}</b>
        </span>
      </div>
      {stats.length > 0 && (
        <div className="wr-share-stats">
          {stats.map((s) => (
            <span key={s.label}>
              <span aria-hidden="true">{s.icon}</span>
              <b>{s.value}</b>
              <small>{s.label}</small>
            </span>
          ))}
        </div>
      )}
      {c.from && c.to && <small className="wr-share-dates">{rangeText(c.from, c.to)}</small>}
      <button type="button" className="btn wr-share-btn" onClick={() => wrappedGo()}>
        🎁 {c.button || 'Watch yours'}
      </button>
    </div>
  );
}
