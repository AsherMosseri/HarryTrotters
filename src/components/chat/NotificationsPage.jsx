// 4.0's one Notifications page (Me → Notifications): this device's phone
// notifications, shift notifications, Kudos, and every channel and direct message
// with its own All / Mentions / Off switch, in one list. Each switch is the
// same setting as that chat's "…" → Notifications, so both always agree.
import { useState } from 'react';
import { useEscape } from '../../util.js';
import { CloseIcon, Overlay } from '../common.jsx';
import { PushRow } from '../Inbox.jsx';
import { ConvPic, nameOf } from './ChatHome.jsx';
import './chat4.css';

const LEVELS = [
  ['all', 'All', 'every message'],
  ['mentions', 'Mentions', 'only when someone @mentions you or your subteam'],
  ['none', 'Off', 'nothing (muted)'],
];

function LevelRow({ conv, actor, levelOf, setLevel }) {
  const { value, isDefault } = levelOf(conv);
  const name = nameOf(conv);
  return (
    <li className="n4-row">
      <ConvPic conv={conv} actor={actor} size={32} />
      <span className="n4-name">
        <b>{name}</b>
        {isDefault && <span className="muted tiny">Default</span>}
      </span>
      <span className="seg n4-seg" role="radiogroup" aria-label={`Notifications for ${name}`}>
        {LEVELS.map(([v, label, hint]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            className={value === v ? 'on' : ''}
            title={`${label}: ${hint}`}
            onClick={() => value !== v && setLevel(conv, v)}
          >
            {label}
          </button>
        ))}
      </span>
    </li>
  );
}

export default function NotificationsPage({ actor, convs, levelOf, setLevel, pushStatus, onEnablePush, onDisablePush, shiftsOn, shiftNotes, setShiftNotes, kudosNotes = true, setKudosNotes, onClose }) {
  useEscape(onClose);
  const [busy, setBusy] = useState(false);
  const run = (fn) => async () => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const channels = convs.channels;
  const dms = convs.dms;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog ads-settings n4-page" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Notifications" data-tour="notify-page">
          <div className="panel-head">
            <h2>Notifications</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="ads-body n4-body">
            <section className="n4-sec">
              <h3>This device</h3>
              <PushRow status={pushStatus} busy={busy} onEnable={run(onEnablePush)} onDisable={run(onDisablePush)} />
            </section>
            {shiftsOn && (
              <section className="n4-sec">
                {/* A switch, like the app's other on/off settings (it was a small native checkbox). */}
                <label className="shift-notes-toggle n4-toggle n4-switch-row">
                  <span className="grow">
                    Shift notifications
                    <span className="muted small block">When a shift of yours starts, a few minutes before it ends, and to check in at the lab.</span>
                  </span>
                  <span className="switch">
                    <input type="checkbox" checked={shiftNotes} onChange={(e) => setShiftNotes(e.target.checked)} />
                    <span />
                  </span>
                </label>
              </section>
            )}
            {setKudosNotes && (
              <section className="n4-sec">
                <label className="shift-notes-toggle n4-toggle n4-switch-row">
                  <span className="grow">
                    Kudos
                    <span className="muted small block">When a teammate gives you kudos. They still show on your profile.</span>
                  </span>
                  <span className="switch">
                    <input type="checkbox" checked={kudosNotes} onChange={(e) => setKudosNotes(e.target.checked)} />
                    <span />
                  </span>
                </label>
              </section>
            )}
            <section className="n4-sec">
              <h3>Channels</h3>
              <p className="muted small">All: every message. Mentions: only when someone @mentions you or your subteam. Off: nothing.</p>
              <ul className="n4-list">
                {channels.map((c) => (
                  <LevelRow key={c.key} conv={c} actor={actor} levelOf={levelOf} setLevel={setLevel} />
                ))}
              </ul>
            </section>
            {dms.length > 0 && (
              <section className="n4-sec">
                <h3>Direct messages</h3>
                <ul className="n4-list">
                  {dms.map((c) => (
                    <LevelRow key={c.key} conv={c} actor={actor} levelOf={levelOf} setLevel={setLevel} />
                  ))}
                </ul>
              </section>
            )}
            <p className="muted small">You can also change one chat from its “…” menu → Notifications. It’s the same setting.</p>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
