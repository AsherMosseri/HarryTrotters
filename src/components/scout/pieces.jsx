// What the Scout page's screens (Scout2.jsx) are made of: the full-screen
// flows over the page (counting, a pit, At the table), the heading with a way
// back, a sheet, and the big answers.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { CloseIcon, Overlay } from '../common.jsx';
import { Sheet } from '../PhoneChrome.jsx';
import { useEscape, useMedia } from '../../util.js';
import { useBack } from './backSteps.js';

// The time, every so often (a match is "in 6 min", a note goes stale).
export function useNow(every = 20000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

// A screen over the whole app. head and foot stay, the middle scrolls.
export function Flow({ label, className = '', head, foot, onClose, children, scroll }) {
  const box = useRef(null);
  useBack(onClose);
  useEscape(onClose);
  // VoiceOver and the keyboard start here, not on the page behind it.
  useEffect(() => {
    const was = document.activeElement;
    box.current?.focus({ preventScroll: true });
    return () => was?.isConnected && was.focus?.({ preventScroll: true });
  }, []);
  return (
    <Overlay>
      <div className={`sq-flow ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        {head}
        <div className="sq-scroll" ref={scroll}>
          {children}
        </div>
        {foot && <div className="sq-foot">{foot}</div>}
      </div>
    </Overlay>
  );
}

// A screen's heading, with the way back.
export function Head({ title, sub, onBack, back = 'Back', right = null, className = '' }) {
  return (
    <div className={`sq-head ${className}`}>
      <button type="button" className="sq-back" onClick={onBack} aria-label={back}>
        <Icon name="left" size={24} />
      </button>
      <div className="sq-head-t">
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {right}
    </div>
  );
}

// A sheet from the bottom on a phone, a box in the middle on a wide screen.
// (steady: it stays what it opened as when the phone is turned, so a box
// that's being typed in keeps the cursor.)
export function PopUp({ title, onClose, children, className = '', steady = false }) {
  const narrow = useMedia('(max-width: 760px)');
  const [first] = useState(narrow);
  const phone = steady ? first : narrow;
  useBack(onClose);
  if (phone) {
    return (
      <Sheet title={title} onClose={onClose} className={`sq-sheet ${className}`}>
        {children}
      </Sheet>
    );
  }
  return <Box title={title} onClose={onClose} className={className}>{children}</Box>;
}
function Box({ title, onClose, children, className }) {
  useEscape(onClose);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className={`dialog sq-box ${className}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>{title}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {children}
        </div>
      </div>
    </Overlay>
  );
}

// One question with its answers as big buttons. options: [value, words, tone].
// Tapping the chosen one again takes it back.
export function Ask({ label, hint = '', options, value, onChange, off = false, many = false, cols = 0 }) {
  const on = (v) => (many ? (value || []).includes(v) : value === v);
  return (
    <div className="sq-ask" role="group" aria-label={label}>
      <span className="sq-ask-l">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <div className="sq-opts" style={{ '--n': cols || options.length }}>
        {options.map(([v, text, tone = '']) => (
          <button key={text} type="button" className={`sq-opt ${tone}${on(v) ? ' on' : ''}`} aria-pressed={on(v)} disabled={off} onClick={() => onChange(!many && on(v) ? undefined : v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
export const YES_NO_ = [
  [true, 'Yes'],
  [false, 'No'],
];

export const sideName = (a) => (a === 'red' ? 'red alliance' : a === 'blue' ? 'blue alliance' : '');
export const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
