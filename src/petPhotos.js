// Photos of real pets in the app (functions/petphotos.js, checks in
// functions/shared/petphotos.js). Everyone reads the approved photos; you read
// your own waiting and answered one; team management reads all of them. The
// device uploads the small PNG sticker itself and the pet callable checks it,
// so nothing here decides what shows.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { noteFor } from './connection.js';

// on: Controls' Photos switch (off hides the whole feature).
// renames: old name -> new name, to find a photo made under an old name.
export function usePetPhotos(store, { actor, rename, renames, on, run }) {
  const [rawLive, setLive] = useState([]);
  const [rawReq, setReq] = useState([]);
  const names = useMemo(() => [actor.name, ...Object.keys(renames || {}).filter((k) => k !== actor.name && rename(k) === actor.name)].slice(0, 10), [actor.name, renames, rename]);
  const nameKey = names.join('|');
  useEffect(() => {
    if (!on) return setLive([]);
    return store.subscribePetPhotos?.(setLive);
  }, [store, on]);
  useEffect(() => {
    if (!on || actor.preview) return setReq([]);
    return store.subscribePetPhotoRequests?.(actor, names, setReq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, on, actor.name, actor.admin, actor.preview, nameKey]);

  // Under people's current names (docs keep the name they were made with).
  // One photo per pet (3.9.2): `live` holds each person's first-pet (and
  // profile) photo; `petLive` the other pets' own, by "name|born".
  const renamed = useMemo(() => rawLive.map((p) => ({ ...p, by: rename(p.by || '') })), [rawLive, rename]);
  const live = useMemo(() => new Map(renamed.filter((p) => !p.pet).map((p) => [p.by, p])), [renamed]);
  const petLive = useMemo(() => new Map(renamed.filter((p) => p.pet).map((p) => [`${p.by}|${p.pet}`, p])), [renamed]);
  const requests = useMemo(() => rawReq.filter((r) => r.status && r.status !== 'removed').map((r) => ({ ...r, by: rename(r.by || '') })), [rawReq, rename]);
  const mine = requests.find((r) => r.by === actor.name && !r.pet) || null;
  // Your latest photo for one pet: its own slot, else (your first pet) the first-pet one.
  const mineFor = useCallback(
    (pet, lead = true) => {
      const own = pet?.adoptedAt ? requests.find((r) => r.by === actor.name && r.pet === pet.adoptedAt) : null;
      return own || (lead || !pet ? mine : null);
    },
    [requests, actor.name, mine],
  );
  // Team management's list: photos waiting for an answer, oldest first.
  const waiting = useMemo(() => requests.filter((r) => r.status === 'pending').sort((a, b) => a.at - b.at), [requests]);
  // Photos showing now, each with a newer one that is waiting, for the review list.
  const showing = useMemo(() => [...renamed].sort((a, b) => a.by.localeCompare(b.by) || (a.pet || 0) - (b.pet || 0)), [renamed]);

  // Cut-out PNG in, the server's answer out ({ ok } or { note }).
  const submit = useCallback(
    async (blob, caption, born = 0) => {
      try {
        const up = await store.uploadPetPhoto(blob, actor);
        return await run('pet', { action: 'submitPhoto', ...up, caption, ...(born ? { born } : {}) });
      } catch (e) {
        return { note: noteFor(e, 'That photo didn’t go through') };
      }
    },
    [store, actor, run],
  );
  const remove = useCallback((born = 0) => run('pet', { action: 'removePhoto', ...(born ? { born } : {}) }), [run]);
  const decide = useCallback((id, decision, note = '') => run('pet', { action: 'photoDecide', id, decision, note }), [run]);

  return useMemo(
    () => ({
      on,
      live,
      of: (name) => (on ? live.get(name) || null : null),
      // A pet's own photo, else (their first pet) the first-pet one.
      ofPet: (name, pet, lead = true) => {
        if (!on) return null;
        const own = pet?.adoptedAt ? petLive.get(`${name}|${pet.adoptedAt}`) : null;
        return own || (lead ? live.get(name) || null : null);
      },
      mine,
      mineFor,
      waiting,
      showing,
      submit,
      remove,
      decide,
    }),
    [on, live, petLive, mine, mineFor, waiting, showing, submit, remove, decide],
  );
}
