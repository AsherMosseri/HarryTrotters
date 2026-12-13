// Team management on the Roster (the person's dialog):
//   setManager({ name, on })   the owner only: makes someone team management or
//                              not (settings/managers), and their signed-in
//                              devices follow at once (members/{uid}.admin,
//                              which the rules' isManager reads). The owner is
//                              always team management. Nothing keyed by the
//                              name changes.
//   activeMode({ name, mode }) team management: someone's status, 'inactive',
//                              'active' (keep active) or '' (Automatic), in
//                              settings/team.inactive (the rules keep phones
//                              from writing it). A manager's only the owner
//                              sets (shared/roster.js modeRefusal).
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { OWNER, cleanName, isManagerName, isOwner, knownName, memberOk, nameKey, onTeam, sameName } from './shared/team.js';
import { managerChange, managersFrom, modeRefusal } from './shared/roster.js';
import { overrideEntry } from './shared/activity.js';

const OPEN = { maxInstances: 2, invoker: 'public' };

// managers: async () => team management now; forget: drops that cache after a
// change; roster: the code's starting list (only until the seed has run).
export function managerFunctions({ db, renamer, personId, managers, forget = () => {}, roster = [] }) {
  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    return { member, rename, me: rename(member.get('name') || ''), admin: member.get('admin') === true, owner: isOwner(member.data(), rename) };
  }

  const setManager = onCall(OPEN, async (req) => {
    const { rename, me, owner } = await caller(req);
    if (!owner) throw new HttpsError('permission-denied', 'Only the owner can change who’s team management.');
    const on = req.data?.on === true;
    const typed = rename(cleanName(req.data?.name).slice(0, 60));
    if (!nameKey(typed)) return { error: 'Who?' };
    if (sameName(typed, OWNER) || sameName(typed, rename(OWNER))) return { error: 'The owner is always team management.' };
    const [people, roles] = await Promise.all([db.collection('people').get(), db.collection('roles').get()]);
    const bosses = await managers();
    const team = { rename, people: people.docs.map((d) => d.data()), roles: roles.docs.map((d) => d.data()), roster, managers: bosses };
    // The team's own spelling (they may have typed it in lowercase).
    const spellings = [...bosses, ...roster, ...team.roles.filter((r) => !r?.removed).map((r) => r?.name), ...team.people.map((p) => p?.name)]
      .filter((n) => typeof n === 'string')
      .map((n) => rename(n));
    const name = knownName(typed, spellings);
    // Only someone on the team now (not removed, not waiting).
    if (!isManagerName(name, bosses) && !onTeam(name, team)) return { error: `${name} isn’t on the team.` };
    const ref = db.doc('settings/managers');
    const names = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      // Before the seed there's no doc yet: start from the list in use.
      const list = Array.isArray(snap.get('names')) ? snap.get('names') : managersFrom(null).filter((n) => !sameName(n, OWNER));
      const r = managerChange({ list: list.map((n) => rename(n)), name, on });
      if (r.error) return r;
      tx.set(ref, { names: r.names, updatedAt: FieldValue.serverTimestamp(), updatedBy: me });
      return r;
    });
    if (names.error) return { error: names.error };
    forget();
    // Their signed-in devices (any old spelling) get the powers now, or lose them.
    const devices = await db.collection('members').where('via', '==', 'password').get();
    const batch = db.batch();
    let n = 0;
    for (const d of devices.docs)
      if (sameName(rename(d.get('name') || ''), name) && d.get('pending') !== true && d.get('admin') !== on) {
        batch.update(d.ref, { admin: on });
        n++;
      }
    if (n) await batch.commit();
    return { ok: true, managers: names.names, devices: n };
  });

  const activeMode = onCall(OPEN, async (req) => {
    const { rename, me, admin, owner } = await caller(req);
    const mode = typeof req.data?.mode === 'string' ? req.data.mode : '';
    const name = rename(cleanName(req.data?.name).slice(0, 60));
    if (!nameKey(name)) return { error: 'Who?' };
    forget(); // a fresh list: who's team management decides who may set this
    const bosses = await managers();
    const why = modeRefusal({
      admin,
      owner,
      targetManager: isManagerName(name, bosses),
      targetOwner: sameName(name, OWNER) || sameName(name, rename(OWNER)),
      mode,
    });
    if (why) {
      if (!admin) throw new HttpsError('permission-denied', why);
      return { error: why };
    }
    const entry = overrideEntry(name, mode, me);
    await db.doc('settings/team').set(
      { inactive: { [personId(name)]: entry || FieldValue.delete() }, updatedAt: FieldValue.serverTimestamp(), updatedBy: me },
      { merge: true },
    );
    return { ok: true };
  });

  return { setManager, activeMode };
}
