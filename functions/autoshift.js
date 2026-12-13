// Auto shifts from the daily lab check-in, and the lab location check
// (shared/autoshift.js and shared/labspot.js have the rules; demo mode runs
// the same ones).
//
// autoShiftSweep, every 5 minutes (New York time):
// - starts a shift for everyone who answered Yes for a time of day, once its
//   start has passed (start = the time's start, not the minute this ran),
//   with plannedEnd = the time's end and latestEnd 20 minutes later. The doc
//   id is the same for the same person, day and time, and every shift made
//   is written down in autoShiftLog (server only), inside the same
//   transaction, so it's made once: never twice on a retry or two
//   overlapping runs, and never again after it's cancelled or deleted.
// - ends running auto shifts whose plannedEnd has passed (end = plannedEnd),
//   with a reminder a few minutes before.
// - with the location check on: "Lunch shift started. Are you at the lab?
//   Tap to check in." when a shift starts (auto ones as they're made, ones
//   clocked in by hand at the next sweep, if still unchecked), and one
//   "Still need to check in at the lab" about 10 minutes in. Flags on the
//   shift (locAsked, locReminded) keep each one to once.
//
// labLocation (callable): the lab's spot and radius (team management), the
// location test, and each person's check for their running shift. The
// spot is kept in labSpot/current (server only); a check keeps only the
// result, the distance and the accuracy (rounded to 5 m) in
// shiftLocs/{shiftId}. Coordinates are never stored anywhere else, returned,
// or logged. Location never starts, ends or changes a shift: it only flags.

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { autoEnds, autoEndNote, autoShiftDoc, autoLabel, autoWord, endReminderNote, endReminders, planAutoShifts, busyIn } from './shared/autoshift.js';
import { CHECKS_PER_SHIFT, better, checkRecord, cleanRadius, validPoint, RADIUS_DEFAULT } from './shared/labspot.js';
import { DEFAULT_GRADE, GRADE_DEFAULTS, memberOk } from './shared/team.js';
import { teamDay, teamMidnight } from './shared/coins.js';

const MIN = 60000;
const HOUR = 60 * MIN;
// "Still need to check in" this long after the shift started.
const REMIND_AFTER = 10 * MIN;
// A shift started longer ago than this isn't asked to check in (turning the
// check on doesn't buzz everyone already at the lab).
const ASK_WITHIN = 30 * MIN;

// v4For(name): auto shifts and the location check came with 4.0
// (functions/v4.js). Until it's on for someone, the sweep makes no auto shift
// for them and never asks them to check in; running auto shifts already made
// still end as planned. The lab location settings are only for team
// management who have 4.0 (the owner, until it launches).
export function autoShiftFunctions({ db, notify, renamer, personId, timeZone, clock = { now: () => Date.now() }, v4For = async () => true }) {
  const hhmm = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  const say = (notes) => (notes.length ? notify(notes).catch((e) => logger.warn('auto shift notify', e.message)) : null);

  // People who turned shift notifications off (profiles notify.shifts =
  // 'none') still get them in the bell, without the buzz.
  async function quietFor(rename) {
    const snap = await db.collection('profiles').get();
    const off = new Set();
    for (const d of snap.docs) if (d.get('notify')?.shifts === 'none') off.add(rename(d.get('name') || ''));
    return (n) => (off.has(rename(n.to)) ? { ...n, quiet: true } : n);
  }

  // Did they already log this shift's day (after it started)? labLogs ids are
  // <day>_<person> with the day on the phone's clock: the team's day here.
  async function loggedSince(person, s) {
    const log = await db.doc(`labLogs/${teamDay(s.start)}_${personId(person)}`).get();
    return log.exists && Math.max(Number(log.get('updatedAt')) || 0, Number(log.get('at')) || 0) >= s.start;
  }

  async function gradesOf(rename) {
    const roles = await db.collection('roles').get();
    const saved = new Map(roles.docs.map((d) => [d.id, d.get('grade')]));
    // GRADE_DEFAULTS: the code's grades, until the seed has put them in roles.
    const defaults = Object.fromEntries(Object.entries(GRADE_DEFAULTS).map(([k, v]) => [rename(k), v]));
    return (name) => saved.get(personId(name)) || defaults[name] || DEFAULT_GRADE;
  }

  // One sweep (exported for the emulator tests through autoShiftSweep.run).
  async function sweep() {
    const now = clock.now();
    const day = teamDay(now);
    const rename = await renamer();
    const [teamSnap, controlsSnap, openSnap] = await Promise.all([
      db.doc('settings/team').get(),
      db.doc('settings/controls').get(),
      db.collection('shifts').where('end', '==', null).get(),
    ]);
    const team = teamSnap.data() || {};
    const checkinsOff = (controlsSnap.get('off') || []).includes('checkins');
    const labLog = controlsSnap.get('labLog') || 'required';
    const loc = team.locCheck || {};
    const locOn = !!(loc.on && loc.set);
    const notes = [];

    // ---- auto shifts that reached their planned end ----
    const open = openSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    for (const { id } of autoEnds(open, now)) {
      const ref = db.doc(`shifts/${id}`);
      const ended = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists || s.get('end') != null) return null;
        const [due] = autoEnds([{ id, ...s.data() }], now);
        if (!due) return null;
        tx.update(ref, { end: due.end, autoEndedAt: now });
        return { ...s.data(), id, end: due.end };
      });
      // 4.0: "Lunch shift done · 45 min. Tap to log it." (only by the run
      // that ended it, so it's sent once).
      if (!ended?.person) continue;
      const person = rename(ended.person);
      const four = labLog !== 'off' && (await v4For(person));
      const note = four && autoEndNote(ended, ended.end, { four, labLog, logged: await loggedSince(person, ended) });
      if (note) notes.push({ to: person, type: 'shift', ...note });
    }

    // ---- "ends at 12:35" reminders ----
    for (const s of endReminders(open, now)) {
      const ref = db.doc(`shifts/${s.id}`);
      const sent = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(ref);
        if (!fresh.exists || fresh.get('end') != null || fresh.get('endReminded')) return false;
        tx.update(ref, { endReminded: true });
        return true;
      });
      if (!sent) continue;
      const to = rename(s.person || '');
      // With 4.0 it offers the log too ("Or log it now.", and a button).
      const words = endReminderNote(s, { four: await v4For(to), labLog });
      notes.push({
        to,
        type: 'shift',
        title: `${autoLabel(s)} ends at ${hhmm(s.plannedEnd)}`,
        body: words.body,
        open: 'shift:end',
        tag: `autoend-${s.id}`,
        ...(words.actions.length && { actions: words.actions }),
      });
    }

    // ---- new auto shifts ----
    const made = [];
    if (!checkinsOff) {
      const checkins = await db.collection('checkins').where('date', '==', day).get();
      if (!checkins.empty) {
        const since = teamMidnight(day) - 12 * HOUR;
        const recent = await db.collection('shifts').where('start', '>=', since).get();
        const shifts = [...open, ...recent.docs.map((d) => ({ id: d.id, ...d.data() }))].map((s) => ({ ...s, person: rename(s.person || '') }));
        const gradeOf = await gradesOf(rename);
        const plans = planAutoShifts({
          day,
          now,
          checkins: checkins.docs.map((d) => ({ id: d.id, ...d.data() })),
          times: team.autoShiftTimes,
          gradeOf,
          rename,
          shifts,
        });
        const logged = plans.length ? await db.getAll(...plans.map((p) => db.doc(`autoShiftLog/${p.id}`))) : [];
        for (const [i, p] of plans.entries()) {
          if (logged[i].exists) continue;
          // Not on for them yet: written down as skipped, so launching 4.0
          // later the same day never makes a shift that started before it.
          if (!(await v4For(p.person))) {
            await db
              .doc(`autoShiftLog/${p.id}`)
              .create({ person: p.person, day, slot: p.slot, at: now, skipped: 'v4' })
              .catch(() => {});
            continue;
          }
          const ok = await db.runTransaction(async (tx) => {
            const logRef = db.doc(`autoShiftLog/${p.id}`);
            const log = await tx.get(logRef);
            if (log.exists) return false;
            // Their shifts right now, under every name they've gone by (they
            // may have clocked in by hand a moment ago).
            const theirs = await tx.get(db.collection('shifts').where('person', 'in', rename.aliases(p.person).slice(0, 30)));
            if (busyIn(theirs.docs.map((d) => ({ ...d.data(), person: p.person })), p.person, p.start, p.end)) return false;
            tx.create(db.doc(`shifts/${p.id}`), { ...autoShiftDoc({ ...p, day }, now), ...(locOn && { locAsked: true }) });
            tx.create(logRef, { person: p.person, day, slot: p.slot, at: now });
            return true;
          });
          if (!ok) continue;
          made.push(p.id);
          const s = { auto: p.slot };
          notes.push(
            locOn
              ? {
                  to: p.person,
                  type: 'shift',
                  title: `${autoLabel(s)} started. Are you at the lab?`,
                  body: 'Tap to check in.',
                  open: 'shift:check',
                  tag: `shift-${p.id}`,
                }
              : {
                  to: p.person,
                  type: 'shift',
                  title: `Your ${autoWord(s)} shift started`,
                  body: `Ends at ${hhmm(p.end)}. You can end it early or stay up to 20 minutes later.`,
                  open: 'shift:end',
                  tag: `shift-${p.id}`,
                },
          );
        }
      }
    }

    // ---- check in at the lab: one ask, one reminder ----
    if (locOn) {
      const running = open.filter((s) => !made.includes(s.id) && s.person);
      const checks = running.length ? await db.getAll(...running.map((s) => db.doc(`shiftLocs/${s.id}`))) : [];
      for (const [i, s] of running.entries()) {
        if (checks[i].exists) continue;
        if (!(await v4For(rename(s.person)))) continue;
        const began = Math.max(s.start || 0, Number.isFinite(s.at) ? s.at : 0);
        if (!(began >= (loc.since || Infinity))) continue;
        const ask = !s.locAsked && now - began <= ASK_WITHIN;
        const remind = !s.locReminded && now - began >= REMIND_AFTER && now - began <= 2 * HOUR;
        if (!ask && !remind) continue;
        const ref = db.doc(`shifts/${s.id}`);
        const kind = await db.runTransaction(async (tx) => {
          const [fresh, chk] = await Promise.all([tx.get(ref), tx.get(db.doc(`shiftLocs/${s.id}`))]);
          if (!fresh.exists || fresh.get('end') != null || chk.exists) return null;
          if (ask && !fresh.get('locAsked')) {
            // Asked and already 10 minutes in: the ask is the reminder too.
            tx.update(ref, { locAsked: true, ...(remind && { locReminded: true }) });
            return 'ask';
          }
          if (remind && !fresh.get('locReminded')) {
            tx.update(ref, { locReminded: true });
            return 'remind';
          }
          return null;
        });
        if (!kind) continue;
        notes.push({
          to: rename(s.person),
          type: 'shift',
          title: kind === 'ask' ? `${s.auto ? autoLabel(s) : 'Shift'} started. Are you at the lab?` : 'Still need to check in at the lab',
          body: 'Tap to check in.',
          open: 'shift:check',
          tag: `shift-${s.id}`,
        });
      }
    }

    if (notes.length) {
      const q = await quietFor(rename);
      await say(notes.map(q));
    }
    return { made, notes: notes.length };
  }

  const autoShiftSweep = onSchedule({ schedule: 'every 5 minutes', timeZone }, sweep);

  // ---------- labLocation ----------
  const fail = (msg) => ({ ok: false, note: { title: msg, body: '' } });
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

  const labLocation = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    const me = rename(member.get('name') || '');
    const admin = member.get('admin') === true;
    const input = req.data && typeof req.data === 'object' ? req.data : {};
    const action = input.action;
    const now = clock.now();
    const teamRef = db.doc('settings/team');
    const spotRef = db.doc('labSpot/current');
    const loc = (await teamRef.get()).get('locCheck') || {};
    const point = { lat: num(input.lat), lng: num(input.lng) };
    const acc = num(input.acc);

    const v4 = await v4For(me);
    if (action === 'check') {
      if (!loc.on || !loc.set || !v4) return { ok: false, off: true };
      const shiftId = typeof input.shiftId === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(input.shiftId) ? input.shiftId : '';
      if (!shiftId) return fail('That shift isn’t there.');
      const shiftRef = db.doc(`shifts/${shiftId}`);
      const checkRef = db.doc(`shiftLocs/${shiftId}`);
      const spot = (await spotRef.get()).data();
      return db.runTransaction(async (tx) => {
        const [shift, prevSnap] = await Promise.all([tx.get(shiftRef), tx.get(checkRef)]);
        if (!shift.exists || rename(shift.get('person') || '') !== me) return fail('That shift isn’t yours.');
        if (shift.get('end') != null) return fail('That shift already ended.');
        const prev = prevSnap.exists ? prevSnap.data() : null;
        const tries = (prev?.tries || 0) + 1;
        if (tries > CHECKS_PER_SHIFT) return { ok: true, result: prev.result, limited: true };
        const rec = checkRecord({ spot, point, acc, denied: input.denied === true, radius: loc.radius, now });
        if (better(rec.result, prev?.result)) {
          tx.set(checkRef, { ...rec, person: shift.get('person'), shiftId, start: shift.get('start'), tries });
          return { ok: true, result: rec.result };
        }
        tx.update(checkRef, { tries, lastAt: now });
        return { ok: true, result: prev.result, kept: true };
      });
    }

    if (!admin) return fail('Only team management can do that.');
    if (!v4) return fail('That isn’t on yet.');

    if (action === 'test') {
      const spot = (await spotRef.get()).data();
      if (!validPoint(spot)) return fail('Set the lab’s location first.');
      if (!validPoint(point)) return fail('Couldn’t read your location.');
      const rec = checkRecord({ spot, point, acc, radius: loc.radius, now });
      return { ok: true, dist: rec.dist, acc: rec.acc, result: rec.result, radius: cleanRadius(loc.radius ?? RADIUS_DEFAULT) };
    }
    if (action === 'set') {
      if (!validPoint(point)) return fail('Those coordinates aren’t right. Use “lat, lng”, like 12.3, -45.6.');
      const radius = cleanRadius(input.radius ?? loc.radius ?? RADIUS_DEFAULT);
      await spotRef.set({ lat: point.lat, lng: point.lng, by: me, at: now });
      await teamRef.set({ locCheck: { ...loc, set: true, radius, setBy: me, setAt: now, on: !!loc.on, since: loc.since || 0 } }, { merge: true });
      return { ok: true, radius, ...(Number.isFinite(acc) && { acc: Math.round(acc) }) };
    }
    if (action === 'radius') {
      const radius = cleanRadius(input.radius);
      await teamRef.set({ locCheck: { ...loc, radius } }, { merge: true });
      return { ok: true, radius };
    }
    if (action === 'on') {
      const on = input.on === true;
      if (on && !loc.set) return fail('Set the lab’s location first.');
      await teamRef.set({ locCheck: { ...loc, radius: cleanRadius(loc.radius ?? RADIUS_DEFAULT), on, since: on ? (loc.on ? loc.since : now) : loc.since || 0 } }, { merge: true });
      return { ok: true, on };
    }
    return fail('Unknown action.');
  });

  return { autoShiftSweep, labLocation, sweep };
}
