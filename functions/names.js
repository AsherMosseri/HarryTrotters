// Display names on the server (3.12). The checks are in
// shared/displayNames.js (demo mode runs the same file); this reads and
// writes displayNames/{personId}, which the rules let nobody write directly.
//
// Callable:
//   displayName({ action: 'set', display })   pick your display name
//   displayName({ action: 'clear' })          back to just your real name
//   displayName({ action: 'clear', person })  team management: clear anyone's
// A person can change their own DAILY_CHANGES times a day (counted inside
// the transaction, so two phones can't race past it). Nothing here touches
// coins, and real names stay the keys everywhere.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { displayChange } from './shared/displayNames.js';
import { cleanName, memberOk, sameName } from './shared/team.js';

const OPEN_FN = { maxInstances: 5, invoker: 'public' };

export function nameFunctions({ db, renamer, personId, notify = async () => {} }) {
  // A person's doc, under their current name or an old one.
  async function docOf(tx, name, rename) {
    for (const n of rename.aliases(name).slice(0, 30)) {
      const ref = db.doc(`displayNames/${personId(n)}`);
      const snap = await tx.get(ref);
      if (snap.exists) return { ref, data: snap.data() };
    }
    return { ref: db.doc(`displayNames/${personId(name)}`), data: null };
  }

  // ctx: { me, admin, rename }. Returns { ok, display, changed } or { note }.
  async function run({ me, admin, rename }, input = {}) {
    const action = input?.action;
    // Everyone's real names (a display name can't be a teammate's name).
    const members = await db.collection('members').get();
    const others = [...new Set(members.docs.map((d) => rename(d.get('name') || '')).filter(Boolean))];
    // Whose: your own, or (team management clearing) the teammate typed, as the team spells it.
    const typed = action === 'clear' && input.person ? rename(cleanName(String(input.person).slice(0, 60))) : '';
    const target = typed ? others.find((n) => sameName(n, typed)) || typed : me;
    if (!target) return { note: { title: 'Whose name?', body: '' } };
    const out = await db.runTransaction(async (tx) => {
      const mine = await docOf(tx, target, rename);
      const r = displayChange(action, input, { me, target, admin, doc: mine.data, others, now: Date.now() });
      if (r.note) return r;
      if (r.doc) tx.set(mine.ref, r.doc);
      return { ok: true, display: r.doc ? r.doc.display : mine.data?.display || '', changed: !r.same };
    });
    // Team management cleared someone else's: tell them (after the write).
    if (out.ok && out.changed && target !== me)
      await notify([{ to: target, type: 'profile', icon: '🏷️', title: 'Your display name was cleared', body: 'Team management cleared it. You can pick a new one in Edit profile.', by: me }]).catch(() => {});
    return out;
  }

  const displayName = onCall(OPEN_FN, async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    const me = rename(member.get('name') || '');
    if (!me) throw new HttpsError('permission-denied', 'Sign in first.');
    return run({ me, admin: member.get('admin') === true, rename }, req.data || {});
  });

  return { displayName, run };
}
