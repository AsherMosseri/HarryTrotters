import { useEffect, useRef, useState } from 'react';
import { Overlay } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { LOC_WORDS } from './LabCheck.jsx';
import { isTouch, useEscape } from '../util.js';

// The 4.0 first-open flow's cards (src/firstOpen.js has the order and the
// rules). Every card in the flow has the same frame as Pick your look: a card
// in the middle on an iPad, a sheet from the bottom on a phone, "Step 2 of 5"
// at the top, the main button at the bottom. Nothing here asks the phone for
// anything until its button is tapped.

// "Step 2 of 5", with a dot per step.
export function FlowStep({ step }) {
  if (!step || step.of < 2) return null;
  return (
    <span className="fo-step" aria-label={step.text}>
      <span className="fo-dots" aria-hidden="true">
        {Array.from({ length: step.of }, (_, i) => (
          <i key={i} className={i + 1 === step.n ? 'on' : i + 1 < step.n ? 'done' : ''} />
        ))}
      </span>
      <span className="fo-step-text">{step.text}</span>
    </span>
  );
}

// The frame. primary: [label, onTap]; secondary: [label, onTap] (also Escape).
export function FlowCard({ step, icon, title, sub, children, primary, secondary, busy = false, wide = false, id = 'fo-title' }) {
  const head = useRef(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  const out = secondary?.[1] || primary?.[1];
  useEscape(() => !busy && out?.());
  return (
    <Overlay>
      <div className={`lp-gate fo-gate${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="lp-card-wrap fo-card">
          <div className="lp-top fo-top">
            <FlowStep step={step} />
          </div>
          {icon && (
            <span className="fo-icon" aria-hidden="true">
              {typeof icon === 'string' ? <Icon name={icon} size={26} /> : icon}
            </span>
          )}
          <h1 id={id} tabIndex={-1} ref={head}>
            {title}
          </h1>
          {sub && <p className="muted lp-sub">{sub}</p>}
          {children}
        </div>
        <div className="lp-foot fo-foot">
          {secondary && (
            <button type="button" className="btn fo-later" disabled={busy} onClick={secondary[1]}>
              {secondary[0]}
            </button>
          )}
          <span className="lp-foot-main">
            <button type="button" className="btn primary lp-next" disabled={busy} onClick={primary[1]} autoFocus={!isTouch}>
              {primary[0]}
            </button>
          </span>
        </div>
      </div>
    </Overlay>
  );
}

const NEXT_LINES = {
  look: ['sparkle', 'Pick your look'],
  notify: ['bell', 'Notifications, if you want them'],
  locate: ['pin', 'Your location, for lab hours'],
  tour: ['flag', 'A short tour of what’s new'],
};

// Step 1 for someone upgrading: 4.0 is here, and what comes next.
export function HelloCard({ name, step, plan = [], onNext }) {
  const next = plan.filter((id) => NEXT_LINES[id]);
  return (
    <FlowCard
      step={step}
      icon={<span className="fo-badge">4.0</span>}
      title={`4.0 is here, ${String(name || '').split(' ')[0]}`}
      sub={next.length ? 'A few quick things first. Each one takes a tap or two.' : 'Everything is ready. Have a look around.'}
      primary={[next.length ? 'Let’s go' : 'Got it', onNext]}
    >
      {next.length > 0 && (
        <ol className="fo-list">
          {next.map((id) => (
            <li key={id}>
              <Icon name={NEXT_LINES[id][0]} size={18} />
              <span>{NEXT_LINES[id][1]}</span>
            </li>
          ))}
        </ol>
      )}
    </FlowCard>
  );
}

// Notifications: what they're for, then the phone asks (only on the tap).
export function NotifyCard({ step, demo = false, onTurnOn, onLater }) {
  const [busy, setBusy] = useState(false);
  return (
    <FlowCard
      step={step}
      icon="bell"
      title="Turn on notifications?"
      sub="Get a ping when someone mentions you, gives you a task, or a check-in or poll needs you."
      busy={busy}
      primary={[
        busy ? 'Turning on…' : 'Turn on notifications',
        async () => {
          setBusy(true);
          try {
            await onTurnOn();
          } finally {
            setBusy(false);
          }
        },
      ]}
      secondary={['Not now', onLater]}
    >
      <p className="muted small fo-note">
        {demo ? 'This is the demo, so nothing is turned on here.' : 'Your phone will ask next. You can change it any time in Me → Notifications.'}
      </p>
    </FlowCard>
  );
}

// The lab location check: the same words as the card a shift shows (LabCheck.jsx).
export function LocateCard({ step, onCheck, onLater }) {
  const [busy, setBusy] = useState(false);
  return (
    <FlowCard
      step={step}
      icon="pin"
      title={LOC_WORDS.title}
      sub={LOC_WORDS.body}
      busy={busy}
      primary={[
        LOC_WORDS.check,
        async () => {
          setBusy(true);
          try {
            await onCheck();
          } finally {
            setBusy(false);
          }
        },
      ]}
      secondary={[LOC_WORDS.later, onLater]}
    >
      <p className="muted small fo-note">{LOC_WORDS.note}</p>
    </FlowCard>
  );
}
