// Finished work, out loud (4.0's easier Tasks; shared/tasks.js has the words):
//
// - doneToday: every evening (8:45 PM team time) Trotbot posts one line in
//   #general naming the tasks finished that team day and who finished them
//   ("✅ Done today: Mount the new shooter (Leonard), …"). Nothing finished,
//   no post. The post's id is the day (channels/general/messages/
//   doneday-YYYY-MM-DD), created in a transaction only if it isn't there, so
//   a retried or doubled run never posts twice. Tasks moved back out of Done
//   before the post aren't in it.
// - onMilestoneDone: when a milestone is marked done, Trotbot gives it a
//   shout-out in #general, once per milestone ever (msdone-{id}): unticking
//   and ticking Done again doesn't post again.
//
// No coins anywhere here: these only read tasks and write a chat message.
// Both posts carry four: true, so only people with 4.0 see them (shared/v4.js
// v4Message; the chat notification skips everyone else too) until 4.0 is
// launched for everyone.

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { teamDay, teamMidnight } from './shared/coins.js';
import { ROSTER } from './shared/team.js';
import { doneTodayText, milestoneShout } from './shared/tasks.js';

export const DONE_CHANNEL = 'general';
const post = (text, now, extra = {}) => ({
  text,
  by: 'Trotbot',
  byUid: 'trotbot',
  bot: true,
  at: now,
  four: true,
  mentions: [],
  taskIds: [],
  replyTo: null,
  reactions: {},
  photo: null,
  ...extra,
});

export function donePostFunctions({ db, renamer, timeZone, clock = { now: () => Date.now() } }) {
  // Everyone's current names (to spot two people with the same first name).
  // People docs and the Roster (roles), plus ROSTER, the code's starting
  // list, until the seed has put it in roles.
  async function everyone(rename) {
    const [peopleSnap, rolesSnap] = await Promise.all([db.collection('people').get(), db.collection('roles').get()]);
    const people = peopleSnap.docs.map((d) => rename(d.get('name') || '')).filter(Boolean);
    const roles = rolesSnap.docs.filter((d) => d.get('removed') !== true).map((d) => rename(d.get('name') || '')).filter(Boolean);
    return [...new Set([...ROSTER.map(rename), ...people, ...roles])];
  }

  async function postDoneToday(now = clock.now()) {
    const day = teamDay(now);
    const ref = db.doc(`channels/${DONE_CHANNEL}/messages/doneday-${day}`);
    if ((await ref.get()).exists) return { ok: true, already: true, day };
    const snap = await db.collection('tasks').where('completedAt', '>=', new Date(teamMidnight(day))).get();
    const tasks = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const rename = await renamer();
    const text = doneTodayText(tasks, day, { everyone: await everyone(rename), rename });
    if (!text) return { ok: true, none: true, day };
    return db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return { ok: true, already: true, day };
      tx.set(ref, post(text, now, { kind: 'doneday', day }));
      return { ok: true, posted: true, day, text };
    });
  }

  async function shoutMilestone(id, m, now = clock.now()) {
    const ref = db.doc(`channels/${DONE_CHANNEL}/messages/msdone-${id}`);
    const rename = await renamer();
    const linked = (await db.collection('tasks').where('milestoneId', '==', id).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
    const text = milestoneShout({ id, ...m }, { everyone: await everyone(rename), rename, tasks: linked });
    return db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return { ok: true, already: true };
      tx.set(ref, post(text, now, { kind: 'msdone', milestone: id }));
      return { ok: true, posted: true, text };
    });
  }

  const doneToday = onSchedule({ schedule: '45 20 * * *', timeZone }, async () => {
    try {
      logger.info('done today', await postDoneToday());
    } catch (e) {
      logger.error('done today', e);
    }
  });

  const onMilestoneDone = onDocumentWritten('milestones/{id}', async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!after || after.done !== true || before?.done === true) return;
    try {
      await shoutMilestone(event.params.id, after);
    } catch (e) {
      logger.error('milestone shout-out', event.params.id, e);
    }
  });

  return { doneToday, onMilestoneDone, postDoneToday, shoutMilestone };
}
