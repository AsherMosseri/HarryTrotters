// Kudos (4.0) on the server: the only way a kudos is written or taken back
// (shared/kudos.js has the rules and says where they live).
//
//   kudos({ action: 'send', to, text })  → { ok, id, kudos } | { ok, already: true, id } | { note }
//   kudos({ action: 'remove', id })      → { ok, id } | { ok, already: true, id } | { note }
//
// send: the sender has 4.0, the teammate is on the team now (team.js onTeam:
//   the Roster, anyone who signed in, team management, minus people
//   removed), not the sender, and the line is 1 to 140 characters (newlines
//   become spaces). One per teammate per team day, and 10 a day in all
//   (kudosDays counts the day, taken back ones too). The id is the day, the
//   sender and the teammate, written in a transaction only if it isn't
//   there, so a double tap, a retry or two phones at once give one kudos and
//   one notification. The notification goes to the teammate only if they
//   have 4.0 and haven't switched Kudos off (Me → Notifications,
//   profiles notify.kudos).
// remove: whoever gave it, or team management (moderation). The teammate's
//   notification about it goes too.
// No coins, no XP, no shop: nothing here touches the bank or any reward.
// Without 4.0 both say "Coming soon."

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { memberOk, isOwner } from './shared/team.js';
import { SOON } from './shared/v4.js';
import { kudosDayId, kudosDoc, kudosId, kudosNote, removeCheck, sendCheck, sentAfter, validKudosId } from './shared/kudos.js';

const note = (title, body = '') => ({ note: { title, body } });

// notifyOn(name, rename): their Kudos notifications aren't switched off.
export function kudosFunctions({ db, renamer, personId, v4For, teamDay, notify, managers, notifyOn = async () => true, clock = () => Date.now() }) {
  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    const me = rename(member.get('name') || '');
    return { uid, me, rename, admin: member.get('admin') === true, owner: isOwner(member.data(), rename) };
  }

  // Who's on the team now (team.js onTeam reads these).
  async function team(rename) {
    const [roles, people, bosses] = await Promise.all([db.collection('roles').get(), db.collection('people').get(), managers()]);
    return { rename, roles: roles.docs.map((d) => d.data()), people: people.docs.map((d) => d.data()), managers: bosses };
  }

  async function send(body, who) {
    if (typeof body.to !== 'string' || typeof body.text !== 'string') throw new HttpsError('invalid-argument', 'Who, and what did they do?');
    const now = clock();
    const day = teamDay(now);
    const roster = await team(who.rename);
    // Checked once here (who, the line), and again in the transaction with the day's count.
    const pre = sendCheck({ me: who.me, to: body.to.slice(0, 80), text: body.text.slice(0, 2000), four: true, team: roster, sent: [] });
    if (pre.error) return note(pre.error, pre.body);
    const id = kudosId(day, who.me, pre.to);
    const ref = db.doc(`kudos/${id}`);
    const dayRef = db.doc(`kudosDays/${kudosDayId(day, who.me)}`);
    const r = await db.runTransaction(async (tx) => {
      const [had, log] = await Promise.all([tx.get(ref), tx.get(dayRef)]);
      if (had.exists) return { ok: true, already: true, id };
      const sent = log.exists ? log.get('to') || [] : [];
      const c = sendCheck({ me: who.me, to: pre.to, text: pre.text, four: true, team: roster, sent });
      if (c.error) return note(c.error, c.body);
      const k = kudosDoc({ to: c.to, from: who.me, text: c.text, at: now });
      tx.set(ref, k);
      tx.set(dayRef, { to: sentAfter(sent, c.toKey), at: now });
      return { ok: true, id, kudos: { id, ...k } };
    });
    if (r.kudos && (await v4For(r.kudos.to)) && (await notifyOn(r.kudos.to, who.rename))) await notify([kudosNote({ id, from: who.me, to: r.kudos.to, text: r.kudos.text })]);
    return r;
  }

  async function remove(body, who) {
    if (!validKudosId(body.id)) throw new HttpsError('invalid-argument', 'Which kudos?');
    const ref = db.doc(`kudos/${body.id}`);
    const r = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { ok: true, already: true, id: body.id };
      const stop = removeCheck({ kudos: snap.data(), me: who.me, admin: who.admin, rename: who.rename });
      if (stop) return note(stop.error, stop.body);
      tx.delete(ref);
      return { ok: true, id: body.id, to: who.rename(snap.get('to') || '') };
    });
    // Its notification goes too (the inbox item; a push already shown stays).
    if (r.to) {
      const items = await db.collection('inbox').doc(personId(r.to)).collection('items').where('kudos', '==', body.id).get();
      await Promise.all(items.docs.map((d) => d.ref.delete()));
      delete r.to;
    }
    return r;
  }

  const kudos = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
    const who = await caller(req);
    const body = req.data || {};
    if (!(await v4For(who.me))) return note(SOON);
    if (body.action === 'send') return send(body, who);
    if (body.action === 'remove') return remove(body, who);
    throw new HttpsError('invalid-argument', 'Send or remove?');
  });

  return { kudos, send, remove };
}
