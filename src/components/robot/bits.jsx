// What the Robot page's panels are made of (Robot2.jsx).
import { useEffect, useRef } from 'react';
import { Icon } from '../shell/icons.jsx';
import { CloseIcon } from '../common.jsx';

// A card over the robot: along the bottom of a phone, at the side of a wide
// screen. box: Robot2 measures it, so the robot keeps to the room that's left.
export function Panel({ label, title = label, sub = null, onClose, close = 'Close', onBack = null, right = null, foot = null, className = '', box, children, focus = true }) {
  const here = useRef(null);
  // VoiceOver and the keyboard go on from here, and back after.
  useEffect(() => {
    if (!focus) return undefined;
    const was = document.activeElement;
    here.current?.focus({ preventScroll: true });
    const el = here.current;
    return () => {
      const left = document.activeElement;
      if (was?.isConnected && (!left || left === document.body || el?.contains(left))) was.focus?.({ preventScroll: true });
    };
  }, [focus]);
  return (
    <section
      className={`rb-panel ${className}`}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      ref={(el) => {
        here.current = el;
        box?.(el);
      }}
    >
      <div className="rb-head">
        {onBack && (
          <button type="button" className="rb-back" onClick={onBack} aria-label="Back">
            <Icon name="left" size={22} />
          </button>
        )}
        <div className="rb-head-t">
          <h2>{title}</h2>
          {sub}
        </div>
        {right}
        <button type="button" className="rb-x" onClick={onClose} aria-label={close}>
          <CloseIcon />
        </button>
      </div>
      <div className="rb-body">{children}</div>
      {foot && <div className="rb-foot">{foot}</div>}
    </section>
  );
}

// One of a few: [id, words].
export function Pick({ label, options, value, onChange, className = '', off = [] }) {
  return (
    <div className={`rb-pick ${className}`} role="radiogroup" aria-label={label} style={{ '--n': options.length }}>
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} className={value === id ? 'on' : ''} disabled={off.includes(id)} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Tile({ icon, children, on, ...rest }) {
  return (
    <button type="button" className={`rb-tile${on ? ' on' : ''}`} aria-pressed={on} {...rest}>
      <Icon name={icon} size={22} />
      <span>{children}</span>
    </button>
  );
}

export const dateOf = (ms, short = false) => new Date(ms || 0).toLocaleDateString('en-US', { month: short ? 'short' : 'long', day: 'numeric', ...(new Date(ms || 0).getFullYear() === new Date().getFullYear() || short ? {} : { year: 'numeric' }) });
