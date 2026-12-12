// Judge interview practice and the outreach log on the server. Every change
// to judging/*, judgeRuns/* and outreach/* comes through the ftcTools callable
// (the rules let the team read them and nobody write them), so the checks
// in functions/shared/ftc.js planFtc can't be skipped.
//
// Callable ftcTools({ action, ...data }), the actions in shared/ftc.js:
//   question, removeQuestion, order, settings   team management
//   run, removeRun                              practice runs
//   outreach, removeOutreach                    the outreach log
// Came with 4.0: nobody without it (functions/v4.js v4For) changes anything.
// No coins.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { memberOk } from './shared/team.js';
import { SOON } from './shared/v4.js';
import { QUESTION_ACTIONS, planFtc, targetPath } from './shared/ftc.js';

const OPEN = { maxInstances: 5, invoker: 'public' };

export function ftcFunctions({ db, renamer, v4For, clock = { now: () => Date.now() } }) {
  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    return { me: rename(member.get('name') || ''), admin: member.get('admin') === true, rename };
  }

  const ftcTools = onCall(OPEN, async (req) => {
    const body = req.data && typeof req.data === 'object' ? req.data : {};
    const { action, ...data } = body;
    const { me, admin, rename } = await caller(req);
    if (!(await v4For(me))) throw new HttpsError('failed-precondition', SOON);
    const newId = db.collection('outreach').doc().id;
    const now = clock.now();
    const bank = QUESTION_ACTIONS.includes(action);
    const path = targetPath(action, data);
    const plan = await db.runTransaction(async (tx) => {
      const [judging, target] = await Promise.all([
        bank ? tx.get(db.collection('judging')) : null,
        path ? tx.get(db.doc(path)) : null,
      ]);
      const docs = judging ? judging.docs.filter((d) => d.id !== 'settings').map((d) => ({ id: d.id, ...d.data() })) : [];
      const settings = judging?.docs.find((d) => d.id === 'settings')?.data() || null;
      // Whose it is, under their current name (a renamed teammate still owns theirs).
      const t = target?.exists ? { ...target.data(), by: rename(target.get('by') || '') } : null;
      const p = planFtc(action, data, { me, admin, now, newId, settings, questions: docs, target: t });
      if (p.error) return p;
      for (const w of p.writes) {
        if (w.remove) tx.delete(db.doc(w.path));
        else tx.set(db.doc(w.path), w.data);
      }
      return p;
    });
    if (plan.error) throw new HttpsError('invalid-argument', plan.error);
    return { ok: true, ...plan.result };
  });

  return { ftcTools };
}
