// The lab check-in's notification and its one-tap answers (4.0).
//
// A new check-in tells everyone (index.js onCheckin). With 4.0 the
// notification is personal: it asks "Going to the lab today?" with your usual
// under it ("You usually go at lunch", shared/checkin.js usualAnswer, from your own past
// answers on that weekday) and opens Today's check-in card. Where the phone
// shows buttons on notifications (Android, computers; iPhone doesn't), it
// has "Yes, lunch" and "No". The service worker (public/sw.js)
// sends a button's tap here, to checkinAct, with a one-time token made for
// that person and that check-in (no sign-in in a notification). Only a hash
// of the token is kept (checkinActs/<hash>, server only), and it ends with
// the check-in's day.
//
// checkinAct answers in a transaction, the same way the app does (the
// person's answers.<name> on the check-in), and the same answer twice
// changes nothing: a double tap, or a tap on two devices, is one answer.
// Without 4.0 the notification is as it was, with no buttons.

import { createHash, randomBytes } from 'node:crypto';
import { onCall } from 'firebase-functions/v2/https';
import { FieldPath } from 'firebase-admin/firestore';
import { USUAL_WEEKS, actAnswer, addDays, answerIn, checkinNote, sameAnswer, usualAnswer, usualFor, usualWords } from './shared/checkin.js';
import { teamMidnight } from './shared/coins.js';

export const tokenHash = (token) => createHash('sha256').update(String(token)).digest('hex');
const DAY_RE = /^\d{4}-\d\d-\d\d$/;

// actUrl(): where a notification button posts (this project's checkinAct).
export function checkinFunctions({ db, renamer, v4For = async () => true, clock = { now: () => Date.now() }, actUrl = () => '' }) {
  // Check-ins in the weeks before `day` (for the usual answer).
  async function pastCheckins(day, tx = null) {
    if (!DAY_RE.test(day || '')) return [];
    const q = db.collection('checkins').where('date', '>=', addDays(day, -USUAL_WEEKS * 7)).where('date', '<', day);
    const snap = tx ? await tx.get(q) : await q.get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  // The notification for each person (onCheckin sends them). c: the check-in;
  // people: current names; by: who asked (current name).
  async function notesFor(c, id, people, by, rename) {
    const four = new Map(await Promise.all(people.map(async (p) => [p, !!(await v4For(p))])));
    const past = [...four.values()].some(Boolean) ? await pastCheckins(c.date) : [];
    const url = actUrl();
    const now = clock.now();
    const exp = DAY_RE.test(c.date || '') ? teamMidnight(addDays(c.date, 1)) : now + 12 * 3600000;
    const batch = db.batch();
    let tokens = 0;
    const notes = people.map((to) => {
      const usual = four.get(to) ? usualFor(c, usualAnswer(to, c.date, past, { rename })) : null;
      const n = checkinNote({ id, by, question: c.question, usual, four: four.get(to) });
      let actions = [];
      if (n.actions.length && url) {
        const token = randomBytes(18).toString('base64url');
        batch.set(db.doc(`checkinActs/${tokenHash(token)}`), { checkin: id, person: to, exp, at: now });
        tokens++;
        actions = n.actions.map((a) => ({ ...a, post: { url, body: { token, act: a.id } } }));
      }
      return { to, type: 'checkin', title: n.title, body: n.body, open: n.open, by, ...(actions.length && { actions }) };
    });
    if (tokens) await batch.commit();
    return notes;
  }

  const fail = (title, body = 'Open the app to answer.') => ({ ok: false, title, body });

  // A notification button: { token, act: 'yes' | 'no' }. Says what was saved,
  // for the service worker's "Saved" notification.
  async function act(input) {
    const token = typeof input?.token === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(input.token) ? input.token : '';
    const what = input?.act === 'yes' || input?.act === 'no' ? input.act : '';
    if (!token || !what) return fail('Couldn’t answer from here');
    const now = clock.now();
    const rename = await renamer();
    const controls = (await db.doc('settings/controls').get()).data() || {};
    if ((controls.off || []).includes('checkins')) return fail('Lab check-ins are off');
    const tokenRef = db.doc(`checkinActs/${tokenHash(token)}`);
    const first = await tokenRef.get();
    if (!first.exists) return fail('Couldn’t answer from here');
    const person = rename(first.get('person') || '');
    if (!person || !(await v4For(person))) return fail('Couldn’t answer from here');
    return db.runTransaction(async (tx) => {
      const t = await tx.get(tokenRef);
      if (!t.exists || !(Number(t.get('exp')) > now)) return fail('That check-in is over');
      const ref = db.doc(`checkins/${t.get('checkin')}`);
      const snap = await tx.get(ref);
      if (!snap.exists) return fail('That check-in was taken back', '');
      const c = { id: snap.id, ...snap.data() };
      const usual = what === 'yes' ? usualAnswer(person, c.date, await pastCheckins(c.date, tx), { rename }) : null;
      const existing = answerIn(c, person, rename);
      const answer = actAnswer(c, usual, what, existing);
      if (!answer) return fail('Couldn’t answer from here');
      const words = usualWords(answer);
      const reply = { ok: true, title: words ? `Going ${words.replace(/^lunch/, 'at lunch')}` : 'Not going today', body: 'Saved. You can change it on Today.' };
      if (existing && sameAnswer(c, existing, answer)) return { ...reply, same: true };
      tx.update(ref, new FieldPath('answers', person), { ...answer, at: now });
      return reply;
    });
  }

  // No sign-in: the token is the proof (see the top of this file).
  const checkinAct = onCall({ maxInstances: 5, invoker: 'public' }, (req) => act(req.data));

  return { notesFor, checkinAct, act };
}
