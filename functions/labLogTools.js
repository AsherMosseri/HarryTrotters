// The Lab log page (4.0, src/components/lablog/LabLogPage.jsx): the two
// things it asks the server for. Everything else on the page reads the logs
// and #lab-log's messages, and writes comments and reactions as ordinary
// #lab-log messages under the usual message rules.
//
//   labLogTools({ action: 'thread', id })           → { ok, id } | { ok, already, id } | { note }
//   labLogTools({ action: 'nudge', person, day })   → { ok } | { ok, already } | { note }
//
// thread: a log's reactions live on one Trotbot message in #lab-log
//   (labentry-<log id>, four: true, so nobody without 4.0 sees it). It's
//   made the first time someone reacts, here, so the app can't make a fake
//   one: written in a transaction only if it isn't there, so a double tap,
//   a retry or two phones at once make one. A message someone else put
//   under that id first is replaced. It moves no coins.
// nudge: team management only. "Log what you did on Tue, Dec 15" to someone
//   who had a shift that day (15 minutes or more) and no log, in the last
//   14 days. At most once a day per log: labNudges/<log id> keeps the day it
//   was last sent (a server-only doc: no rules, so the app can't read or
//   write it), in a transaction, and only the call that wrote it sends the
//   notification.
// Both: off without 4.0 ("Coming soon.") and while the lab log is off.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { memberOk, isOwner } from './shared/team.js';
import { SOON } from './shared/v4.js';
import { LAB_CONV, LAB_LOG_START, MIN_SHIFT, entryMsgId, isDay, missingFrom, nudgeLine, validLogId } from './shared/labPage.js';
import { isTeamDay } from './shared/school.js';
import { loadTeamDays } from './teamDays.js';

const note = (title, body = '') => ({ note: { title, body } });

export function labLogFunctions({ db, renamer, personId, v4For, teamDay, notify, clock = () => Date.now() }) {
  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    const me = rename(member.get('name') || '');
    return { uid, me, rename, admin: member.get('admin') === true, owner: isOwner(member.data(), rename) };
  }

  // The log's reactions message, made if it isn't there.
  async function thread(body, who, controls) {
    const id = body.id;
    if (!validLogId(id)) throw new HttpsError('invalid-argument', 'Which log?');
    if (!who.owner && ((controls.channelsOff || []).includes(LAB_CONV) || (controls.off || []).includes('reactions')))
      return note('Not right now.', 'Reactions are off right now.');
    const log = await db.doc(`labLogs/${id}`).get();
    if (!log.exists) return note('That log is gone.');
    const ref = db.doc(`channels/${LAB_CONV}/messages/${entryMsgId(id)}`);
    return db.runTransaction(async (tx) => {
      const had = await tx.get(ref);
      if (had.exists && had.get('bot') === true && had.get('labEntry') === true && had.get('labLog') === id) return { ok: true, already: true, id: ref.id };
      tx.set(ref, {
        text: '',
        by: 'Trotbot',
        byUid: 'trotbot',
        bot: true,
        // In #lab-log's history where the log is, not as something new.
        at: Number(log.get('at')) || clock(),
        four: true,
        labEntry: true,
        labLog: id,
        mentions: [],
        taskIds: [],
        replyTo: null,
        photo: null,
        reactions: {},
      });
      return { ok: true, id: ref.id };
    });
  }

  async function nudge(body, who) {
    if (!who.admin) return note('Only team management can do that.');
    const day = String(body.day || '');
    if (!isDay(day) || typeof body.person !== 'string' || !body.person.trim()) throw new HttpsError('invalid-argument', 'Who, and which day?');
    const person = who.rename(body.person.trim());
    const now = clock();
    const today = teamDay(now);
    // The same days the missing-logs list shows: the last two weeks of team
    // days, so a break never puts a school day out of reach.
    await loadTeamDays(db);
    if (day > today || day < missingFrom(today)) return note('Too long ago.', 'Nudges are for the last two school weeks.');
    if (person === who.me) return note('That’s you.', 'Log it from the top of the Lab log.');
    const names = who.rename.aliases ? who.rename.aliases(person) : [person];
    // Logged already (under any name they've had)?
    const logs = await db.getAll(...names.slice(0, 10).map((n) => db.doc(`labLogs/${day}_${personId(n)}`)));
    if (logs.some((l) => l.exists)) return note('Already logged.', 'They logged that day.');
    // A shift that needs a log: ended, long enough, that day.
    const snap = await db.collection('shifts').where('person', 'in', names.slice(0, 10)).get();
    const shifts = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end >= LAB_LOG_START && s.end - s.start >= MIN_SHIFT && teamDay(s.start) === day)
      .sort((a, b) => a.start - b.start);
    if (!shifts.length) return note('Nothing to log.', 'No shift that day needs a log.');
    const logId = `${day}_${personId(person)}`;
    const ref = db.doc(`labNudges/${logId}`);
    const sent = await db.runTransaction(async (tx) => {
      const had = await tx.get(ref);
      if (had.exists && had.get('on') === today) return false;
      tx.set(ref, { person, day, on: today, at: now, by: who.me, count: (had.exists ? Number(had.get('count')) || 0 : 0) + 1 });
      return true;
    });
    if (!sent) return { ok: true, already: true };
    await notify([
      {
        to: person,
        type: 'shift',
        title: nudgeLine(day),
        body: 'Tap to add your lab log. It only takes a minute.',
        open: `lablog:${shifts.at(-1).id}`,
        by: who.me,
        tag: `nudge-${logId}`,
        // On a weekend, a day off or a break it waits in their inbox, with no buzz.
        quiet: !isTeamDay(today),
      },
    ]);
    return { ok: true };
  }

  const labLogTools = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
    const who = await caller(req);
    const body = req.data || {};
    if (!(await v4For(who.me))) return note(SOON);
    const controls = (await db.doc('settings/controls').get()).data() || {};
    if (!who.owner && controls.labLog === 'off') return note('The lab log is off right now.');
    if (body.action === 'thread') return thread(body, who, controls);
    if (body.action === 'nudge') return nudge(body, who);
    throw new HttpsError('invalid-argument', 'What do you want to do?');
  });

  return { labLogTools };
}
