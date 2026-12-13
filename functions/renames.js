// Renames on the Roster (team management): renamePerson({ from, to, role }).
// settings/names is written only here (firestore.rules), so nobody can map
// themselves or anyone else onto a manager's name or another person's
// (shared/team.js renameCheck has the rules). Then, like the app's old batch,
// assignee lists, milestone owners and DMs follow the new name, and the
// Roster entry moves to it. onRename (index.js) moves what's stored under
// the old name's id (notifications, password, notes…).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { MANAGER_NAMES, ROSTER, cleanName, memberOk, renameCheck } from './shared/team.js';

const OPEN = { maxInstances: 2, invoker: 'public' };
// A Roster entry's own fields (the dialog's), never who or when.
const roleOf = (role) => {
  if (!role || typeof role !== 'object' || Array.isArray(role)) return {};
  const { name: _n, removed: _r, updatedAt: _u, updatedBy: _b, ...rest } = role;
  return JSON.stringify(rest).length <= 5000 ? rest : {};
};

// managers: async () => team management now (index.js teamManagers).
export function renameFunctions({ db, renamer, personId, builtins = {}, managers = async () => MANAGER_NAMES }) {
  const namesRef = db.doc('settings/names');

  // Everyone's current names. ROSTER: the code's starting list (until the seed).
  async function teamNames(rename, bosses) {
    const [people, roles, accounts] = await Promise.all([db.collection('people').get(), db.collection('roles').get(), db.collection('accounts').get()]);
    const all = [
      ...bosses,
      ...ROSTER,
      ...people.docs.map((d) => d.get('name')),
      ...roles.docs.map((d) => d.get('name')),
      ...accounts.docs.map((d) => d.get('name')),
    ];
    return [...new Set(all.filter(Boolean).map((n) => rename(String(n))))];
  }

  // Lists of names (assignees, owners, people) with the old name swapped.
  async function swapAll(from, to) {
    const swap = (list) => [...new Set(list.map((n) => (n === from ? to : n)))];
    const [tasks, milestones, dms] = await Promise.all([
      db.collection('tasks').where('assignees', 'array-contains', from).get(),
      db.collection('milestones').where('owners', 'array-contains', from).get(),
      db.collection('dms').where('people', 'array-contains', from).get(),
    ]);
    const writes = [
      ...tasks.docs.map((d) => [d.ref, { assignees: swap(d.get('assignees') || []) }]),
      ...milestones.docs.map((d) => [d.ref, { owners: swap(d.get('owners') || []) }]),
      ...dms.docs.map((d) => [d.ref, { people: swap(d.get('people') || []) }]),
    ];
    for (let i = 0; i < writes.length; i += 400) {
      const batch = db.batch();
      for (const [ref, patch] of writes.slice(i, i + 400)) batch.update(ref, patch);
      await batch.commit();
    }
    return writes.length;
  }

  const renamePerson = onCall(OPEN, async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    if (member.get('admin') !== true) throw new HttpsError('permission-denied', 'Only team management can rename people.');
    const rename0 = await renamer();
    const by = rename0(member.get('name') || '');
    const bosses = await managers();
    const names = await teamNames(rename0, bosses);
    const fromRef = db.doc(`roles/${personId(cleanName(req.data?.from)) || 'nobody'}`);
    const out = await db.runTransaction(async (tx) => {
      const [snap, oldRole] = await Promise.all([tx.get(namesRef), tx.get(fromRef)]);
      const renames = { ...builtins, ...(snap.get('renames') || {}) };
      // The renames as they are in this transaction (someone may have just renamed).
      const all = { ...renames };
      const rename = (n) => {
        let x = n;
        for (let i = 0; i < 10 && all[x] && all[x] !== x; i++) x = all[x];
        return x;
      };
      const r = renameCheck({ from: req.data?.from, to: req.data?.to, names: names.map(rename), renames, rename, managers: bosses });
      if (r.error) return r;
      const patch = { renames: r.renames, updatedAt: FieldValue.serverTimestamp(), updatedBy: by };
      if (snap.exists) tx.update(namesRef, patch);
      else tx.set(namesRef, patch);
      // The Roster entry moves to the new name.
      const role = { ...(oldRole.exists ? oldRole.data() : {}), ...roleOf(req.data?.role) };
      if (personId(r.from) !== personId(r.to)) tx.delete(db.doc(`roles/${personId(r.from)}`));
      tx.set(db.doc(`roles/${personId(r.to)}`), { ...role, name: r.to, removed: false, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
      return r;
    });
    if (out.error) return { error: out.error };
    const moved = await swapAll(out.from, out.to);
    return { ok: true, from: out.from, to: out.to, moved };
  });

  return { renamePerson };
}
