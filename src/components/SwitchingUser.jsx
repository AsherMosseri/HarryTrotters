import './you.css';
import { useRef, useState } from 'react';
import { useCantWait } from '../cover.js';
import { isOnline, onConnection, pendingCount, useSync } from '../connection.js';
import { heldBack, lostOnLeave } from '../leaveGuard.js';
import { switchUser } from '../switchUser.js';
import { Overlay } from './common.jsx';
import { confirmDialog } from './Dialogs.jsx';

// While Switch user is working (src/switchUser.js): it can take a while on
// slow Wi-Fi, so it says what it's doing, and after some seconds offers to
// stop waiting. Changes that haven't been sent would be lost: it counts them,
// and staying is the main button. state: 'busy' | 'slow' | 'unsent' | 'going' | 'failed'.
function SwitchingUser({ state, onHurry, onAgain, onStay, onClose }) {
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

// Every Switch user button. saveNow: what's still to be saved on this page.
// Returns [ask, popUp]: ask() asks first, then does it; popUp goes on the page.
export function useSwitchUser({ store, actor, saveNow = async () => {} }) {
  const [state, setState] = useState(null);
  const run = useRef(null);
  // Someone on their way out: what covers the app waits for the next person.
  useCantWait(!!state && state !== 'failed');
  const go = () => {
    if (actor.preview) return store.leave(); // looking as a teammate: there's nobody to sign out
    // Anything counted as waiting: one more small write, and once that's
    // through the count is right (connection.js heardFromServer).
    if (pendingCount()) store.setPresence(actor, { at: Date.now() }).catch(() => {});
    run.current = switchUser({
      saveNow,
      leave: (o) => store.leave(o),
      onState: setState,
      pending: pendingCount,
      onPending: onConnection,
      offline: () => !isOnline(),
    });
    return run.current.done;
  };
  // (A page with something that isn't saved asks about that too.)
  const ask = async () => {
    const lost = !actor.preview && lostOnLeave();
    const yes = await confirmDialog({
      title: 'Switch user?',
      body: lost ? `${lost} If you switch now, you lose it.` : 'You’ll sign in again with a name and password.',
      okLabel: lost ? 'Switch anyway' : 'Switch user',
      danger: !!lost,
    });
    return yes && (heldBack('', go) || go());
  };
  return [
    ask,
    state && <SwitchingUser state={state} onHurry={() => run.current?.hurry()} onStay={() => run.current?.cancel()} onAgain={go} onClose={() => setState(null)} />,
  ];
}
