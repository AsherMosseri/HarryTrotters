// localStorage keys that hold one person's data (chat read positions, unsent
// drafts, the last version seen, the coin season card) carry the person in
// the key, so a lab iPad that several people sign in on doesn't mix them up.
// The first time someone opens the app after this change, the old shared key
// is read once and moved to theirs, so nobody loses a draft or a setting.
import { personId } from './data/diff.js';

const storageOf = (storage) => {
  try {
    return storage === undefined ? globalThis.localStorage : storage;
  } catch {
    return null;
  }
};

// "chat-read" → "chat-read:jane-doe". move: false reads nothing old (Asher's
// preview of someone else must not take his own old key).
export function personalKey(key, person, { move = true, storage } = {}) {
  const id = personId(String(person || ''));
  if (!id) return key;
  const mine = `${key}:${id}`;
  const s = storageOf(storage);
  if (!move || !s) return mine;
  try {
    if (s.getItem(mine) == null) {
      const old = s.getItem(key);
      if (old != null) {
        s.setItem(mine, old);
        s.removeItem(key);
      }
    }
  } catch {
    /* storage unavailable: starts fresh */
  }
  return mine;
}
