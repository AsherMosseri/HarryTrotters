// What somebody made on the Robot page that isn't on its way or didn't save: a
// suggestion or an idea that was turned down, one that wasn't finished when
// the page broke, and a suggestion's drawing until it's up (drawings.js). It
// waits here, whatever page you go to, and shows as Not sent or Not saved
// until it's sent or thrown away. (Only in this window: closing it asks first,
// and so does signing out, which empties it for the next person.)
import { useSyncExternalStore } from 'react';
import { holdReload, tieToPerson } from '../../leaveGuard.js';
import { countWords } from '../../robot/robotLogic.js';

let list = []; // { id, uid, kind: 'pin' | 'idea' | 'drawing', ... }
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
export const unsentOne = (id) => list.find((x) => x.id === id);
const sub = (f) => (subs.add(f), () => subs.delete(f));
export const useUnsent = (uid) => useSyncExternalStore(sub, () => list).filter((x) => x.uid === uid);

tieToPerson({
  words() {
    const some = [['pin', 'suggestion'], ['idea', 'saved idea'], ['drawing', 'drawing']]
      .map(([kind, word]) => [list.filter((x) => x.kind === kind).length, word])
      .filter(([n]) => n)
      .map(([n, word]) => countWords(n, word));
    return some.length ? `Not sent yet from the Robot page: ${some.join(', ')}.` : '';
  },
  forget: () => set([]),
});
