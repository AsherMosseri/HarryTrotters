import { DIFFS, INFINITE, MODES, modeLine, modeName } from '../../../functions/shared/petModes.js';
import { Icon } from '../shell/icons.jsx';

// The difficulty picker for the pet games (3.5): the six difficulties, easy
// to Impossible, and Infinite, with a line on what the picked one means for
// this game. Pet Hop and Pet Rally use it on the Pet games screen; Pet Jam
// can too (pass game="jam", and modes without Infinite until it has one).
//
// The choice is remembered on this device by the parent
// (src/petgames/modes.js: readMode / saveMode).

// A dot from green (Easy) to red (Impossible); Infinite is purple.
export const MODE_COLORS = {
  easy: '#16a34a',
  normal: '#3b82f6',
  hard: '#d97706',
  harder: '#ea580c',
  wayharder: '#dc2626',
  impossible: '#9f1239',
  infinite: '#7c3aed',
};

export default function ModePicker({ game, mode, onChange, modes = MODES, label = 'Difficulty' }) {
  const diffs = modes.filter((m) => DIFFS.includes(m));
  const inf = modes.includes(INFINITE);
  return (
    <div className="pg-modes">
      <div className="pg-mode-grid" role="radiogroup" aria-label={label}>
        {diffs.map((m) => (
          <button key={m} role="radio" aria-checked={m === mode} className={`pg-mode${m === mode ? ' on' : ''}`} style={{ '--mc': MODE_COLORS[m] }} onClick={() => onChange(m)}>
            <i className="pg-mode-dot" aria-hidden="true" />
            {modeName(m)}
          </button>
        ))}
        {inf && (
          <button role="radio" aria-checked={mode === INFINITE} className={`pg-mode inf${mode === INFINITE ? ' on' : ''}`} style={{ '--mc': MODE_COLORS.infinite }} onClick={() => onChange(INFINITE)}>
            <Icon name="infinity" size={15} />
            {modeName(INFINITE)}
          </button>
        )}
      </div>
      <p className={`pg-mode-line muted small${mode === 'impossible' ? ' brutal' : ''}`}>
        <b>{modeName(mode)}:</b> {modeLine(game, mode)}
      </p>
    </div>
  );
}

// A small label for a mode, for the game screens and boards.
export function ModeChip({ mode }) {
  return (
    <span className="pg-mode-chip" style={{ '--mc': MODE_COLORS[mode] || MODE_COLORS.normal }}>
      {modeName(mode)}
    </span>
  );
}
