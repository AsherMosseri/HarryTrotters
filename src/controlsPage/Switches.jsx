import { useState } from 'react';
import { LAB_LOG_MODES } from '../controls.js';
import { Icon } from '../components/shell/icons.jsx';
import { isOff, stateOf } from './pages.js';

// The rows on a page of the owner's Controls: one switch, a group with "One by
// one" folded under it, and the few with their own kind of answer. `go` does
// the saving (ControlsPage): go.flip(item, on), go.save(patch), go.loans(on).

// state: 'on', 'off' or 'mixed' (some of a group on, some off).
export function OnOff({ state, onChange, label, disabled }) {
  return (
    <label className={`switch ctl-switch${state === 'mixed' ? ' mixed' : ''}`} title={label}>
      <input
        type="checkbox"
        checked={state === 'on'}
        ref={(el) => {
          if (el) el.indeterminate = state === 'mixed';
        }}
        disabled={disabled}
        onChange={(e) => {
          const on = e.target.checked;
          // The tap clears it, and a question that's canceled draws nothing new.
          e.target.indeterminate = state === 'mixed';
          onChange(on);
        }}
        aria-label={label}
      />
      <span />
    </label>
  );
}

function Line({ item, state, onChange, disabled, where, quiet = false }) {
  return (
    <div className="ctl-line">
      {item.icon && <Icon name={item.icon} size={18} className="ctl-line-ic" />}
      <span className="ctl-text">
        <b>{item.title}</b>
        {(where || item.hint) && <span className="ctl-hint">{where ? `In ${where}` : item.hint}</span>}
      </span>
      {state === 'off' && !quiet && <span className="ctl-off">Off</span>}
      <OnOff state={state} onChange={onChange} label={item.title} disabled={disabled} />
    </div>
  );
}

const listed = (off) => (off.length > 3 ? `${off.slice(0, 2).map((s) => s.title).join(', ')} and ${off.length - 2} more` : off.map((s) => s.title).join(', '));

function Group({ item, doc, go, ready, where }) {
  const [open, setOpen] = useState(false);
  const { all, off, state } = stateOf(doc, item);
  const noCoins = item.id === 'g-extras' && (doc.off || []).includes('coins');
  if (!all.length) return null;
  return (
    <div className={`ctl-item ctl-group${open ? ' open' : ''}`} data-item={item.id}>
      <div className="ctl-line">
        <button type="button" className="ctl-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="ctl-text">
            <b>{item.title}</b>
            {state === 'mixed' ? (
              <span className="ctl-hint">
                <span className="ctl-off">
                  {off.length} of {all.length} off
                </span>{' '}
                {listed(off)}
              </span>
            ) : (
              <span className="ctl-hint">{noCoins ? 'Off too while Jackson coins is off' : where ? `In ${where}` : item.hint}</span>
            )}
          </span>
          <span className="ctl-more">
            <span>One by one</span> <Icon name="chevronDown" size={16} />
          </span>
        </button>
        {state === 'off' && <span className="ctl-off">Off</span>}
        <OnOff state={state} onChange={(v) => go.flip(item, v)} label={`${item.title}, all ${all.length}`} disabled={!ready} />
      </div>
      {open && (
        <div className="ctl-subs" role="group" aria-label={`${item.title}, one by one`}>
          {item.items.map((s) => (
            <Line key={s.id} item={s} state={isOff(doc, s) ? 'off' : 'on'} onChange={(v) => go.flip(s, v)} disabled={!ready} />
          ))}
        </div>
      )}
    </div>
  );
}

const LOG_WORDS = {
  required: 'People have to write it when they end a shift.',
  optional: 'People are asked when they end a shift, and can skip it.',
  off: 'Nobody is asked when they end a shift.',
};

// where: said in search, in place of the few words.
export function Item({ item, doc, go, ready = true, loans, where = '' }) {
  if (item.kind === 'group') return <Group item={item} doc={doc} go={go} ready={ready} where={where} />;
  if (item.kind === 'lablog') {
    const mode = doc.labLog || 'required';
    return (
      <div className="ctl-item ctl-log" data-item={item.id}>
        <span className="ctl-text">
          <b>{item.title}</b>
          <span className="ctl-hint">{LOG_WORDS[mode]}</span>
        </span>
        <div className="segmented" role="radiogroup" aria-label="Lab log">
          {LAB_LOG_MODES.map(([v, text]) => (
            <button key={v} role="radio" aria-checked={mode === v} className={`plain-seg${mode === v ? ' on' : ''}`} disabled={!ready} onClick={() => go.save({ labLog: v })}>
              {text}
            </button>
          ))}
        </div>
      </div>
    );
  }
  let line;
  if (item.kind === 'flag') line = { state: doc[item.key] ? 'on' : 'off', onChange: (v) => go.save({ [item.key]: v }), quiet: true }; // off is how it usually is
  else if (item.kind === 'loans') {
    if (!loans) return null;
    line = { state: loans.on ? 'on' : 'off', onChange: go.loans, disabled: loans.busy };
  } else line = { state: isOff(doc, item) ? 'off' : 'on', onChange: (v) => go.flip(item, v) };
  return (
    <div className="ctl-item" data-item={item.kind === 'switch' ? `${item.key}-${item.id}` : item.id}>
      <Line item={item} where={where} disabled={!ready} {...line} />
      {item.kind === 'loans' && loans.err && (
        <p className="ctl-said ctl-item-said" role="status">
          {loans.err}
        </p>
      )}
    </div>
  );
}
