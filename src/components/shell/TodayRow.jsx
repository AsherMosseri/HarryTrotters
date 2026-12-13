import { useState } from 'react';
import { Icon } from './icons.jsx';

// 4.0's Today: one line that says one fact ("Pet City · 5 h to Halfway").
// A link row opens its page (a chevron); a fold row opens in place (an
// arrow down) and shows what's folded under it.
export function TodayRow({ label, fact, tone = '', onClick, fold = false, open = false, tour, ariaLabel, children }) {
  return (
    <li className={`t4-li${open ? ' open' : ''}`}>
      <button
        type="button"
        className={`t4-row${tone ? ` ${tone}` : ''}`}
        onClick={onClick}
        aria-expanded={fold ? open : undefined}
        aria-label={ariaLabel}
        data-tour={tour}
      >
        {tone && <span className="t4-dot" aria-hidden="true" />}
        <span className="t4-row-text">
          <b>{label}</b>
          {fact ? <span className="t4-fact"> · {fact}</span> : null}
        </span>
        <Icon name={fold ? (open ? 'chevronUp' : 'chevronDown') : 'chevron'} size={16} />
      </button>
      {fold && open && children ? <div className="t4-fold">{children}</div> : null}
    </li>
  );
}

// A row that folds open in place (Goals, Before the event, Done this week…).
export function FoldRow({ startOpen = false, children, ...row }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <TodayRow {...row} fold open={open} onClick={() => setOpen(!open)}>
      {children}
    </TodayRow>
  );
}

// 4.0's "Tiles at a glance": one visual tile, one tap to its page. A number
// and its unit never split across lines.
export function Tile({ label, num = null, unit = '', sub = '', onClick, tour, ariaLabel, className = '', children }) {
  return (
    <button type="button" className={`t4-tile ${className}`} onClick={onClick} data-tour={tour} aria-label={ariaLabel}>
      <span className="tt-label">{label}</span>
      {children ? (
        <span className="tt-art" aria-hidden="true">
          {children}
        </span>
      ) : null}
      {num != null && (
        <span className="tt-num">
          {num}
          {unit ? <small>{` ${unit}`}</small> : null}
        </span>
      )}
      {sub ? <span className="tt-sub">{sub}</span> : null}
    </button>
  );
}
