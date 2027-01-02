// What the Robot page's panels are made of (Robot2.jsx).
import { useEffect, useRef } from 'react';
import { Icon } from '../shell/icons.jsx';
import { CloseIcon, Overlay } from '../common.jsx';
import { useEscape } from '../../util.js';
import { useBack } from '../scout/backSteps.js';
import { Head } from '../scout/pieces.jsx';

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
        <div className="rb-head-r">
          {right}
          <button type="button" className="rb-x" onClick={onClose} aria-label={close}>
            <CloseIcon />
          </button>
        </div>
      </div>
      <div className="rb-body">{children}</div>
      {foot && <div className="rb-foot">{foot}</div>}
    </section>
  );
}

// Where a suggestion is written: a card beside the robot, or over everything
// where that would leave no room for the words. It's the same form in the same
// place either way and only its looks change, so what you're typing in is never
// taken away from under you.
export function Writing({ beside, label, sub, onClose, foot, box, children }) {
  const here = useRef(null);
  useBack(onClose);
  useEscape(onClose);
  useEffect(() => {
    const was = document.activeElement;
    here.current?.focus({ preventScroll: true });
    return () => was?.isConnected && was.focus?.({ preventScroll: true });
  }, []);
  return (
    <Overlay>
      <div
        className={beside ? 'rb-flow rb-panel tall' : 'rb-flow sq-flow'}
        role="dialog"
        aria-modal={!beside}
        aria-label={label}
        tabIndex={-1}
        ref={(el) => {
          here.current = el;
          box(el);
        }}
      >
        {beside ? (
          <div className="rb-head">
            <div className="rb-head-t">
              <h2>{label}</h2>
              <p>{sub}</p>
            </div>
            <button type="button" className="rb-x" onClick={onClose} aria-label="Cancel">
              <CloseIcon />
            </button>
          </div>
        ) : (
          <Head title={label} sub={sub} onBack={onClose} />
        )}
        <div className={beside ? 'rb-body' : 'sq-scroll'}>{children}</div>
        <div className={beside ? 'rb-foot' : 'sq-foot'}>{foot}</div>
      </div>
    </Overlay>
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

// When a version, or the whole page, won't show.
export function Trouble({ error, isManager, onRetry, onVersions, children }) {
  const code = error.code;
  const [title, body] = {
    offline: ['You’re offline', 'This version isn’t on this device yet. It opens once you’re connected.'],
    'cut-off': ['The connection dropped', 'The robot was still coming in.'],
    gone: ['The file is missing', 'This version’s file isn’t there anymore.'],
    unreadable: ['This file couldn’t be opened', 'It may have been saved wrong. Export it again from Onshape as GLTF and add it as a new version.'],
    page: ['This didn’t load', 'The connection dropped while it was coming in.'],
    'download-blocked': ['The robot couldn’t download', isManager ? 'If your Wi-Fi is working, the robot’s storage needs a setting that’s turned on once. The steps are below.' : 'Check your Wi-Fi and try again. If it keeps happening, tell team management.'],
  }[code] || ['The robot couldn’t download', 'Check your connection and try again.'];
  return (
    <div className="rb-msg" role="alert">
      <h2>{title}</h2>
      <p>{body}</p>
      {children}
      <div className="rb-acts">
        <button type="button" className="rb-btn main" onClick={onRetry}>
          Try again
        </button>
        {onVersions && (
          <button type="button" className="rb-btn" onClick={onVersions}>
            Pick another version
          </button>
        )}
      </div>
      {code === 'download-blocked' && isManager && (
        <details className="rb-steps-box">
          <summary>How to turn it on</summary>
          <p>Open console.cloud.google.com, pick the ftc-32313-tasks project, tap the Cloud Shell button (top right, the &gt;_ icon), then paste these two lines:</p>
          <pre className="code">
            {`echo '[{"origin":["https://ashermosseri.github.io","https://harrytrotters.vercel.app"],"method":["GET"],"maxAgeSeconds":3600}]' > cors.json
gcloud storage buckets update gs://ftc-32313-tasks.firebasestorage.app --cors-file=cors.json`}
          </pre>
          <p>Then reload this page.</p>
        </details>
      )}
    </div>
  );
}
