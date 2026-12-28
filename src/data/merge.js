// Saves that merge (setDoc with merge: true) keep every key the save leaves
// out, inside maps too. So a map can't lose a key by just not having it
// anymore: the save has to say so, with GONE. mapChange works that out from
// what was there and what should be there now. The demo store merges with
// mergeInto, so it keeps exactly what Firestore would.
export const GONE = Symbol('gone');

const isMap = (v) => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// What to save (merged) so that `before` becomes `after`: only what's
// different, so a change someone else just made to the rest stays. null for
// no difference. (Never an empty map for one: merged, that clears the map.)
export function mapChange(before, after) {
  const was = isMap(before) ? before : {};
  const out = {};
  for (const [k, v] of Object.entries(after || {})) {
    if (v === undefined) continue;
    if (isMap(v) && isMap(was[k]) && Object.keys(v).length) {
      const inner = mapChange(was[k], v);
      if (inner) out[k] = inner;
    } else if (isMap(v) && isMap(was[k])) {
      // Emptied: each key goes by name, so one somebody just added stays.
      if (Object.keys(was[k]).length) out[k] = Object.fromEntries(Object.keys(was[k]).map((x) => [x, GONE]));
    } else if (!same(was[k], v)) out[k] = v;
  }
  for (const k of Object.keys(was)) if (after?.[k] === undefined) out[k] = GONE;
  return Object.keys(out).length ? out : null;
}

// The save with each GONE as the store's own "remove this key".
export const withRemoved = (patch, remove) =>
  Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === GONE ? remove() : isMap(v) ? withRemoved(v, remove) : v]));

// What a merge save leaves: maps are put together key by key (an empty one
// clears what's there, like Firestore's), everything else is replaced.
export function mergeInto(have, patch) {
  const out = isMap(have) ? { ...have } : {};
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === GONE) delete out[k];
    else out[k] = isMap(v) && Object.keys(v).length ? mergeInto(out[k], v) : v;
  }
  return out;
}
