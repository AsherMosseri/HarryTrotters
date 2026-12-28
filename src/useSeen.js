import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { accountKind, deviceSeen, mergeSeen, seenPatch, usedHere } from './seen.js';

// What someone has seen, on the account and on this device together (seen.js
// has the rules). Anything the account is missing is saved a little later, in
// one write (going through the first open is one write, not one per card), or
// as soon as the app is put away. If that write never makes it, the next open
// on this device finds the account still missing it and saves it then.
const SAVE_AFTER = 8000;
const NOTHING = { seen: {}, had: false, loaded: false };

// device: deviceSeen's parts, as they are now. peopleIn, joined: the team list
// is in, and when this person first joined. newHere, setNewHere: this
// device's 'due' / 'seen' note for someone brand new.
export function useSeen({ store, person, preview = false, device, peopleIn, joined, newHere, setNewHere }) {
  const [account, setAccount] = useState(NOTHING);
  useEffect(() => {
    setAccount(NOTHING);
    // Asher looking at the app as someone else can't read their record.
    if (preview || !store.subscribeSeen) return undefined;
    let last = '';
    let first = null; // what the record had when it first came in
    return store.subscribeSeen(
      person,
      ({ seen, had, loaded }) => {
        if (loaded && first === null) first = had;
        const text = JSON.stringify([seen, loaded, had]);
        if (text === last) return;
        last = text;
        // Once the server has answered, going offline doesn't undo it.
        setAccount((prev) => ({ seen, exists: had, had: first ?? had, loaded: loaded || prev.loaded }));
      },
      (e) => console.warn('seen', e), // not loaded: nothing is shown or saved
    );
  }, [store, person, preview]);

  const text = JSON.stringify(device);
  const all = useMemo(() => mergeSeen(deviceSeen({ ...JSON.parse(text), newHere, now: Date.now() }), account.seen), [text, newHere, account.seen]);
  const who = accountKind({ loaded: account.loaded, had: account.had, seen: account.seen, mine: usedHere(device), peopleIn, joined, newHere });
  // Remember someone brand new on this device until they close the welcome:
  // the app marks their chats read right away, so a reload couldn't tell.
  useEffect(() => {
    if (who === 'new' && newHere !== 'due') setNewHere('due');
  }, [who, newHere, setNewHere]);

  const patch = account.loaded && account.exists && !preview ? seenPatch(all, account.seen) : null;
  const waiting = useRef(null);
  waiting.current = patch;
  const failed = useRef(false);
  const save = useCallback(() => {
    const p = waiting.current;
    if (!p || failed.current) return;
    waiting.current = null;
    Promise.resolve(store.saveSeen(person, p)).catch((e) => {
      failed.current = true; // refused: not over and over
      console.warn('seen', e);
    });
  }, [store, person]);
  const patchText = patch ? JSON.stringify(patch) : '';
  useEffect(() => {
    if (!patchText) return undefined;
    const t = setTimeout(save, SAVE_AFTER);
    return () => clearTimeout(t);
  }, [patchText, save]);
  useEffect(() => {
    const away = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('pagehide', save);
    };
  }, [save]);

  return { who, loaded: account.loaded, all };
}
