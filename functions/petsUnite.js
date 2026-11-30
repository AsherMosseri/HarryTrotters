// Pets kept under more than one of a person's names (a pets doc's id follows
// the name it was made under): the server finds the first one, the app could
// show another, so feeding one copy looked like it didn't go through. This
// moves them all into the doc of the person's current name, every pet once
// (shared/pets.js mergePetDocs), in one transaction. Nothing to do (no reads
// beyond the docs themselves) for anyone with a single doc.
import { mergePetDocs } from './shared/pets.js';

export async function unitePets(db, personId, aliases) {
  const ids = [...new Set((aliases || []).slice(0, 30).map(personId))];
  if (ids.length < 2) return false;
  return db.runTransaction(async (tx) => {
    const refs = ids.map((id) => db.doc(`pets/${id}`));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const have = snaps.filter((x) => x.exists);
    if (have.length < 2) return false;
    tx.set(refs[0], mergePetDocs(aliases[0], have.map((x) => x.data())));
    for (const x of have) if (x.ref.path !== refs[0].path) tx.delete(x.ref);
    return true;
  });
}
