import './you.css';
import { useSync } from '../connection.js';
import { Overlay } from './common.jsx';

// While Switch user is working (src/switchUser.js): it can take a while on
// slow Wi-Fi, so it says what it's doing, and after some seconds offers to
// stop waiting. Changes that haven't been sent would be lost: it counts them,
// and staying is the main button. state: 'busy' | 'slow' | 'unsent' | 'going' | 'failed'.
export function SwitchingUser({ state, onHurry, onAgain, onStay, onClose }) {
  const failed = state === 'failed';
  const unsent = state === 'unsent';
  const { pending } = useSync();
  const one = pending === 1;
  return (
    <Overlay>
      <div className="panel-backdrop center ask-backdrop">
        <div className="dialog ask switching" role="alertdialog" aria-modal="true" aria-label="Switch user" aria-live="polite">
          <h2>
            {!failed && <span className="switching-spin" aria-hidden="true" />}
            {failed ? 'That didn’t work' : unsent ? 'Still sending your changes' : 'Signing you out…'}
          </h2>
          <p className="muted">
            {failed
              ? 'You’re still signed in. Check the Wi-Fi and try again.'
              : unsent
                ? `${one ? '1 change hasn’t' : `${pending} changes haven’t`} been sent yet. You’ll be signed out as soon as ${one ? 'it is' : 'they are'}. If you switch now, ${one ? 'it’s' : 'they’re'} lost.`
                : state === 'slow'
                  ? 'Your changes are saved. The Wi-Fi is slow, so the rest is taking a while.'
                  : state === 'going'
                    ? 'One moment.'
                    : 'Saving your last changes first.'}
          </p>
          {state !== 'busy' && state !== 'going' && (
            <div className="ask-actions">
              {failed && (
                <button className="btn" onClick={onClose}>
                  Stay signed in
                </button>
              )}
              <button className={unsent ? 'btn danger' : 'btn primary'} onClick={failed ? onAgain : onHurry}>
                {failed ? 'Try again' : unsent ? 'Switch anyway' : 'Switch now'}
              </button>
              {unsent && (
                <button className="btn primary" onClick={onStay}>
                  Stay signed in
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}
