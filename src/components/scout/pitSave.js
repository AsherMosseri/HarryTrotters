// What saving a pit scout does to what's already there, with no page in it
// (tests: scripts/test-scout-page.mjs). A form remembers the saved pit scout
// it started from. If that one was changed since, or somebody saved this team
// while you were writing, yours is kept next to it: nobody's answers are ever
// written over. Only photos you took out yourself, in this form, are deleted,
// and never one another pit scout still shows.
import { cleanPit } from '../../../functions/shared/scout2.js';

const keyOf = (p) => p?.path || p?.url || '';
export const samePhoto = (a, b) => !!keyOf(a) && keyOf(a) === keyOf(b);
const has = (photos, p) => (photos || []).some((q) => samePhoto(q, p));
const photosOf = (p) => (p?.d?.photos || []).filter((x) => x && typeof x.url === 'string');
// The answers without the photos, the same words for the same answers.
const answersOf = (d) => {
  const { photos, ...rest } = cleanPit(d || {}); // eslint-disable-line no-unused-vars
  return JSON.stringify(rest);
};

// What a form remembers of the pit scout it started from (kept in its draft).
export const baseOf = (pit) => (pit?.id ? { id: pit.id, said: answersOf(pit.d), photos: photosOf(pit).map(({ path, url }) => (path ? { path } : { url })) } : null);
// A photo taken out, as the draft keeps it.
export const goneOf = ({ path, url }) => (path ? { path } : { url });

// The photos that can go from the storage: these, without the ones some other
// pit scout (not `id`) still shows.
export const loosePhotos = (photos, pits, id = '') => (photos || []).filter((p) => !pits.some((q) => q.id !== id && has(q.d?.photos, p)));

// Deletes them, if no pit scout shows them. Asked of the server right then:
// somebody may have saved one with the same photo since. Can't ask: they stay.
export async function tossPhotos(api, team, photos) {
  if (!photos?.length) return;
  try {
    const pits = await api.scoutPitsNow(team);
    if (pits) await Promise.all(loosePhotos(photos, pits).map((p) => api.deleteScoutPhoto(p)));
  } catch (e) {
    console.warn('scout photo', e);
  }
}

// pits: every saved pit scout as it is now. d, base, gone: the form's.
// sure: pits is all of them (not while they're still loading).
// → { over: the one to change, or null to save a new one, d: what's in it,
//     clash: '' | 'new' | 'changed', theirs: the one it clashed with,
//     loose: photos that may be deleted from the storage after (tossPhotos) }
export function pitSave({ pits, team, event = '', d, base = null, gone = [], mayEdit = () => true, sure = true }) {
  const live = base ? pits.find((p) => p.id === base.id) || null : null;
  let over = null;
  let clash = '';
  let theirs = null;
  if (live && answersOf(live.d) !== base.said) [clash, theirs] = ['changed', live];
  else if (live) over = mayEdit(live) ? live : null;
  else if (!base) {
    theirs = pits.filter((p) => p.team === team && (!event || p.event === event)).sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null;
    if (theirs) clash = 'new';
  }
  const mine = (d?.photos || []).filter((x) => x && typeof x.url === 'string');
  const out = gone.filter((p) => !has(mine, p));
  // One somebody else took out of it meanwhile is gone: it isn't put back.
  const photos = mine.filter((p) => !sure || !base || !has(base.photos, p) || pits.some((q) => has(q.d?.photos, p)));
  // And one somebody added meanwhile stays.
  for (const p of over ? photosOf(over) : []) if (!has(photos, p) && !has(out, p)) photos.push(p);
  const { photos: _, ...said } = cleanPit(d || {});
  return { over, d: { ...said, ...(photos.length ? { photos } : {}) }, clash, theirs, loose: sure ? loosePhotos(out, pits, over?.id) : [] };
}

// The change to a saved pit scout, answer by answer, so that a save that goes
// out late (no Wi-Fi) only touches what this person changed:
// { set: { key: value }, unset: [keys], add: [photos], take: [photos] }
export function pitPatch(was = {}, d = {}) {
  const { photos: before = [], ...a } = was;
  const { photos: after = [], ...b } = d;
  return {
    set: Object.fromEntries(Object.entries(b).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k]))),
    unset: Object.keys(a).filter((k) => !(k in b)),
    add: after.filter((p) => !has(before, p)),
    take: before.filter((p) => !has(after, p)),
  };
}

// Answers that come back (a save that was turned down, "Undo") to a form that
// has newer ones by now. What was changed in the old ones comes back wherever
// the form still has what they started from; anything else in it is newer and
// stays, also an answer or a photo that was taken out. Both: { d, base, gone }.
export function putBack(now, old) {
  if (!now || (!now.base && !now.gone?.length && !Object.keys(cleanPit(now.d || {})).length)) return old;
  // (Not one that has been deleted since: then all of theirs comes back.)
  const from = (now.base && old.base) || null;
  const was = from?.said ? JSON.parse(from.said) : {};
  const mine = cleanPit(now.d || {});
  const theirs = cleanPit(old.d || {});
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const d = { ...now.d };
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(was)])) {
    if (k === 'photos' || same(theirs[k], was[k]) || !same(mine[k], was[k])) continue;
    if (k in theirs) d[k] = theirs[k];
    else delete d[k];
  }
  const photos = (now.d?.photos || []).filter((p) => !has(old.gone, p));
  for (const p of old.d?.photos || []) if (!has(from?.photos, p) && !has(now.gone, p) && !has(photos, p)) photos.push(p);
  if (photos.length) d.photos = photos;
  else delete d.photos;
  const gone = [...(now.gone || []), ...(old.gone || [])].filter((p, i, all) => !has(photos, p) && all.findIndex((x) => samePhoto(p, x)) === i);
  return { d, base: now.base || old.base || null, gone };
}

// What's said about a clash. name(pit): who saved it, as they're called here.
export function clashText({ clash, theirs }, me, name) {
  if (clash === 'new') return theirs.by === me ? 'You also saved this team somewhere else, so this one is kept next to it.' : `${name(theirs.by)} saved this team while you were writing, so yours is kept next to theirs.`;
  if (clash === 'changed') return 'Somebody changed this pit scout while you were writing, so yours is kept next to it.';
  return '';
}
