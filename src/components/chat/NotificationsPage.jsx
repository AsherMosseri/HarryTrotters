// 4.0's one Notifications page (Me → Notifications): this device's phone
// notifications, shift notifications, Kudos, and every channel and direct message
// with its own All / Mentions / Off, in one list. Each is the same setting as that chat's "…" → Notifications, so both always agree.
import { useState } from 'react';
import { levelHint, levelWord, levelsFor } from '../../notifyLevels.js';
import { useEscape } from '../../util.js';
import { CloseIcon, Overlay } from '../common.jsx';
import { PushRow } from '../Inbox.jsx';
import { Icon } from '../shell/icons.jsx';
import { ConvPic, nameOf } from './ChatHome.jsx';
import './chat4.css';

// One chat: its name and what it's on. Tapping it opens the choices under it,
// so the list isn't nineteen three-way switches at once.
function LevelRow({ conv, actor, levelOf, setLevel, open, onOpen }) {
  const { value, isDefault } = levelOf(conv);
  const name = nameOf(conv);
  return (
    <li className={`n4-item${open ? ' open' : ''}`}>
      <button type="button" className="n4-row" aria-expanded={open} onClick={onOpen}>
        <ConvPic conv={conv} actor={actor} size={32} />
        <b className="n4-name">{name}</b>
        <span className="n4-now">{levelWord(conv, actor.name, value)}</span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} />
      </button>
      {open && (
        <div className="n4-pick">
          <div className="seg seg-tabs n4-seg" role="radiogroup" aria-label={`Notifications for ${name}`}>
            {levelsFor(conv, actor.name).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => value !== v && setLevel(conv, v)}>
                {label}
              </button>
            ))}
          </div>
          <p className="muted tiny">
            {levelHint(value)}
            {isDefault && ' This is how it starts for everyone.'}
          </p>
        </div>
      )}
    </li>
  );
}

const SwitchRow = ({ title, on, onChange, children }) => (
  <label className="n4-switch-row">
    <span className="grow">
      <b>{title}</b>
      <span className="muted small block">{children}</span>
    </span>
    <span className="switch">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </span>
  </label>
);

export default function NotificationsPage({ actor, convs, levelOf, setLevel, pushStatus, onEnablePush, onDisablePush, shiftsOn, shiftNotes, setShiftNotes, kudosNotes = true, setKudosNotes, onClose }) {
  useEscape(onClose);
  const [busy, setBusy] = useState(false);
  const [openKey, setOpenKey] = useState(''); // the chat whose choices show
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
            {(shiftsOn || setKudosNotes) && (
              <section className="n4-sec">
                <h3>About you</h3>
                {shiftsOn && (
                  <SwitchRow title="Shift notifications" on={shiftNotes} onChange={setShiftNotes}>
                    When a shift of yours starts, a few minutes before it ends, and to check in at the lab.
                  </SwitchRow>
                )}
                {setKudosNotes && (
                  <SwitchRow title="Kudos" on={kudosNotes} onChange={setKudosNotes}>
                    When a teammate gives you kudos. They still show on your profile.
                  </SwitchRow>
                )}
              </section>
            )}
            <section className="n4-sec">
              <h3>Channels</h3>
              <p className="muted small">Tap one to change it.</p>
              <ul className="n4-list">
                {channels.map((c) => (
                  <LevelRow key={c.key} conv={c} actor={actor} levelOf={levelOf} setLevel={setLevel} open={openKey === c.key} onOpen={() => setOpenKey(openKey === c.key ? '' : c.key)} />
                ))}
              </ul>
            </section>
            {dms.length > 0 && (
              <section className="n4-sec">
                <h3>Direct messages</h3>
                <ul className="n4-list">
                  {dms.map((c) => (
                    <LevelRow key={c.key} conv={c} actor={actor} levelOf={levelOf} setLevel={setLevel} open={openKey === c.key} onOpen={() => setOpenKey(openKey === c.key ? '' : c.key)} />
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
