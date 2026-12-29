import './you.css';
import { Overlay } from './common.jsx';

// While Switch user is working (src/switchUser.js): it can take a while on
// slow Wi-Fi, so it says what it's doing, and after some seconds offers to
// stop waiting. state: 'busy' | 'slow' | 'failed'.
export function SwitchingUser({ state, onHurry, onAgain, onClose }) {
  const failed = state === 'failed';
  return (
    <Overlay>
      <div className="panel-backdrop center ask-backdrop">
        <div className="dialog ask switching" role="alertdialog" aria-modal="true" aria-label="Switch user" aria-live="polite">
          <h2>
            {!failed && <span className="switching-spin" aria-hidden="true" />}
            {failed ? 'That didn’t work' : 'Signing you out…'}
          </h2>
          <p className="muted">
            {failed
              ? 'You’re still signed in. Check the Wi-Fi and try again.'
              : state === 'slow'
                ? 'The Wi-Fi is slow, so this is taking a while. You can keep waiting, or go now.'
                : 'Saving your last changes first.'}
          </p>
          {state !== 'busy' && (
            <div className="ask-actions">
              {failed && (
                <button className="btn" onClick={onClose}>
                  Stay signed in
                </button>
              )}
              <button className="btn primary" onClick={failed ? onAgain : onHurry}>
                {failed ? 'Try again' : 'Switch now'}
              </button>
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}
