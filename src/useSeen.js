import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HEARD_NOTHING, accountKind, deviceSeen, heard, mergeSeen, seenPatch, usedHere } from './seen.js';

// What someone has seen, on the account and on this device together (seen.js
// has the rules). Anything the account is missing is saved a little later, in
// one write, or as soon as the app is put away or someone switches user. If
// that write never makes it, the next open on this device finds the account
// still missing it and saves it then.
// The very first save and a look someone picked don't wait as long: a phone
// closed for good after a few seconds would lose them (moving to the new web
// address depends on that first save). Neither does the launch film (src/film):
// the person's other devices shouldn't play it again. Each change starts the wait again, so
// dragging a slider is still one write; whatever else is waiting goes along.
const SAVE_AFTER = 8000;
const SAVE_SOON = 1500;

// device: deviceSeen's parts, as they are now. peopleIn, joined: the team list
// is in, and when this person first joined. newHere, setNewHere: this
// device's 'due' / 'seen' note for someone brand new.
export function useSeen({ store, person, preview = false, device, peopleIn, joined, newHere, setNewHere }) {
  const [account, setAccount] = useState(HEARD_NOTHING);
  useEffect(() => {
    setAccount(HEARD_NOTHING);
    // Asher looking at the app as someone else can't read their record.
    if (preview || !store.subscribeSeen) return undefined;
    let last = '';
    return store.subscribeSeen(
      person,
      (snap) => {
        const text = JSON.stringify(snap);
        if (text === last) return;
        last = text;
        setAccount((prev) => heard(prev, snap));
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
  // After the cleanups below, so what's saved on the way out is the old person's.
  useEffect(() => {
    waiting.current = patch;
  });
  // What was refused, so it isn't sent over and over. Only that: a rename in
  // the same second refuses one save, and the next pick still has to get there.
  const refused = useRef('');
  const save = useCallback(() => {
    const p = waiting.current;
    const what = JSON.stringify([person, p]);
    if (!p || refused.current === what) return Promise.resolve();
    waiting.current = null;
    return Promise.resolve(store.saveSeen(person, p)).catch((e) => {
      refused.current = what;
      console.warn('seen', e);
    });
  }, [store, person]);
  const patchText = patch ? JSON.stringify(patch) : '';
  const soon = !!patch && (!!patch.look || !!patch.film || !Object.keys(account.seen || {}).length);
  useEffect(() => {
    if (!patchText) return undefined;
    const t = setTimeout(save, soon ? SAVE_SOON : SAVE_AFTER);
    return () => clearTimeout(t);
  }, [patchText, soon, save]);
  // Someone else's turn (or the owner's preview): what's waiting is saved
  // first, under the name it belongs to.
  useEffect(() => () => void save(), [save]);
  useEffect(() => {
    const away = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('pagehide', save);
    };
  }, [save]);

  // account: the account's part alone. saveNow: before signing out, while it's still allowed.
  return { who, loaded: account.loaded, all, account: account.seen, saveNow: save };
}
