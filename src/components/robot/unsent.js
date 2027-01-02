// What somebody made on the Robot page that didn't save: a suggestion or an
// idea that was turned down, or one that wasn't finished when the page broke.
// It waits here with its words, drawing and moves, and shows as Not sent or
// Not saved, until it's sent or thrown away. (Only in this window: closing it
// asks first.)
import { useSyncExternalStore } from 'react';
import { holdReload } from '../../leaveGuard.js';

let list = []; // { id, uid, kind: 'pin' | 'idea', ... }
let free = null;
const subs = new Set();
function set(next) {
  list = next;
  if (list.length) free ||= holdReload();
  else free = free?.() || null;
  for (const f of subs) f();
}
export const keepUnsent = (item) => set([item, ...list.filter((x) => x.id !== item.id)]);
export const dropUnsent = (id) => list.some((x) => x.id === id) && set(list.filter((x) => x.id !== id));
const sub = (f) => (subs.add(f), () => subs.delete(f));
export const useUnsent = (uid) => useSyncExternalStore(sub, () => list).filter((x) => x.uid === uid);
