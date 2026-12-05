// The robot wishlist on the server. index.js makes these with its database,
// notify() and renamer (wishlistFunctions) and exports them.
//
// - onWish: the person who added a wish hears when team management approves
//   it, orders it, it arrives (Got it) or it's set to Not now. A new wish
//   doesn't notify anyone. One notification per change: a fixed claim doc
//   (wishNews), so a retried run can't send it twice.
// - onWishPart: a part made from a wish ("Add to Parts") that's ordered or
//   arrives moves the wish along (Ordered, Got it). Teammates who mark parts
//   can't change a wish's status themselves (firestore.rules), so the
//   server does it, in a transaction.
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { wishNews, wishStatusFromPart } from './shared/wishlist.js';

export function wishlistFunctions({ db, notify, renamer }) {
  const onWish = onDocumentWritten('wishes/{id}', async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!before || !after) return;
    const rename = await renamer();
    const note = wishNews(before, after, rename);
    if (!note) return;
    try {
      await db.doc(`wishNews/${event.params.id}_${after.status}_${Number(after.statusAt) || 0}`).create({ at: Date.now() });
    } catch (e) {
      if (e.code === 6 || /already exists/i.test(e.message || '')) return;
      throw e;
    }
    await notify([{ ...note, open: `wish:${event.params.id}` }]);
  });

  const onWishPart = onDocumentWritten('parts/{id}', async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    const wishId = after?.wishId;
    if (!wishId || typeof wishId !== 'string' || wishId.includes('/') || before?.status === after.status) return;
    const ref = db.doc(`wishes/${wishId}`);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || snap.get('partId') !== event.params.id) return;
      const next = wishStatusFromPart(snap.get('status'), after.status);
      if (!next) return;
      tx.update(ref, { status: next, statusBy: String(after.updatedBy || ''), statusAt: Date.now(), reason: '' });
    });
  });

  return { onWish, onWishPart };
}
