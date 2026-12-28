// Emulator check for the school calendar on the server (fix batch C), with
// the real handlers against the Firestore emulator and fixed clocks:
// - streak milestones (functions/life.js onShiftEnded): a weekly streak
//   across winter break pays its 4-week milestone once, keyed by its first
//   week, and a daily streak across the break its 5-day one; again pays
//   nothing more; a Saturday shift adds to the daily streak and pays its
//   5-day milestone once
// - the Sunday recap (weeklyRecap): a break week with nothing in it posts and
//   writes nothing; a break week with lab time posts without "vs last week";
//   the first week back compares with the last school week; a meet day
//   (settings/team.teamDays) makes the break week a team week again
// - due-day reminders (functions/dueSoon.js): none on a weekend or in the
//   break; the last school day before the break covers everything due
//   through the first day back
// - an exam week (Jun 2027): a run goes on across it and pays each milestone
//   once, no recap when nothing happened, no due reminders
// - lab log nudges (functions/labLogTools.js): a shift from before the break
//   can still be nudged on the first day back, and a nudge on a day off has
//   no buzz (quiet)
// - the rules: team management can save settings/team.teamDays, one day at a
//   time, from today to 400 days ahead, 200 days a list at most; a day
//   already past can't be added or taken out; a teammate can't, and a bad
//   shape is refused
// Names are made up. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixc "node scripts/emu-school-days.mjs"
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { lifeClock, lifeFunctions } from '../functions/life.js';
import { labLogFunctions } from '../functions/labLogTools.js';
import { v4Functions } from '../functions/v4.js';
import { dueSoonNotes } from '../functions/dueSoon.js';
import { teamDay, teamMidnight } from '../functions/shared/coins.js';
import { addDay } from '../functions/shared/streaks.js';
import { setTeamDays } from '../functions/shared/school.js';
import { forgetTeamDays } from '../functions/teamDays.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: adminApp } = require('firebase-admin/app');
const { getFirestore: adminDb } = require('firebase-admin/firestore');
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-fixc';
const db = adminDb(adminApp({ projectId: PROJECT }, 'admin'));

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const HOUR = 3600000;
// hh:00 New York time on a team day.
const at = (day, hh) => teamMidnight(day) + hh * HOUR;
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const rename = Object.assign((n) => n, { aliases: (n) => [n] });
const renamer = async () => rename;
const OWNER = 'Asher Mosseri';
const RORY = 'Rory Vale';
const SAM = 'Sam Ortiz';
const MGR = 'Pat Quinn';

const clearCollection = async (name) => {
  const snap = await db.collection(name).get();
  await Promise.all(snap.docs.map((d) => d.ref.delete()));
};
const setTeam = async (teamDays) => {
  await db.doc('settings/team').set(teamDays ? { teamDays } : {});
  // The server reads them at most once a minute; a test changes them sooner.
  setTeamDays(null);
  forgetTeamDays();
};

// ---------- streak milestones across winter break ----------
{
  await setTeam(null);
  const life = lifeFunctions({ db, renamer });
  const days = ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2027-01-04', '2027-01-05'];
  for (const d of days) await db.collection('shifts').doc(`rory-${d}`).set({ person: RORY, start: at(d, 16), end: at(d, 17.5) });
  lifeClock.now = () => at('2027-01-05', 18);
  const last = { person: RORY, start: at('2027-01-05', 16), end: at('2027-01-05', 17.5) };
  const event = { data: { before: { data: () => ({ ...last, end: null }) }, after: { data: () => last } } };
  await life.onShiftEnded.run(event);
  const keys = (await db.collection('awardKeys').get()).docs.map((d) => d.id).sort();
  eq(keys, ['streak-daily-5-rory-vale-2026-12-15', 'streak-weekly-4-rory-vale-2026-11-30'], 'the 5-day and 4-week milestones across the break, keyed by where each started');
  const paid = async () =>
    (await db.collection('coins').where('person', '==', RORY).where('source', '==', 'streak').get()).docs.map((d) => d.get('amount')).sort();
  eq(await paid(), [3, 3], 'paid once each (3 coins, the table unchanged)');
  await life.onShiftEnded.run(event);
  lifeClock.now = () => at('2027-01-06', 18);
  await db.collection('shifts').doc('rory-2027-01-06').set({ person: RORY, start: at('2027-01-06', 16), end: at('2027-01-06', 17) });
  await life.onShiftEnded.run(event);
  eq(await paid(), [3, 3], 'the same milestones never pay again (same start, same keys)');
  await clearCollection('shifts');
}

// ---------- a weekend shift adds to the daily streak ----------
// Tess comes Tue Jan 12 to Fri Jan 15 2027 (4 days), then Saturday Jan 16:
// that shift ending pays the 5-day milestone (shared/streaks.js dayAdds),
// keyed from Tuesday, and later shifts don't pay it again.
{
  await setTeam(null);
  const TESS = 'Tess Lund';
  const life = lifeFunctions({ db, renamer });
  const end = async (d, h = 16) => {
    const s = { person: TESS, start: at(d, h), end: at(d, h + 2) };
    await db.collection('shifts').doc(`tess-${d}`).set(s);
    lifeClock.now = () => at(d, h + 2.5);
    await life.onShiftEnded.run({ data: { before: { data: () => ({ ...s, end: null }) }, after: { data: () => s } } });
  };
  const tessKeys = async () => (await db.collection('awardKeys').get()).docs.map((d) => d.id).filter((id) => id.startsWith('streak-daily') && id.includes('tess-lund')).sort();
  const tessPaid = async () => (await db.collection('coins').where('person', '==', TESS).where('source', '==', 'streak').get()).docs.map((d) => d.get('amount')).sort();
  for (const d of ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']) await end(d);
  eq(await tessKeys(), [], 'Tue to Fri: 4 days, no daily milestone yet');
  await end('2027-01-16', 10);
  eq(await tessKeys(), ['streak-daily-5-tess-lund-2027-01-12'], 'the Saturday shift makes 5: the 5-day milestone, keyed from Tuesday');
  eq(await tessPaid(), [3], 'paid once (3 coins, the table unchanged)');
  await end('2027-01-17', 10);
  await end('2027-01-19');
  eq(await tessKeys(), ['streak-daily-5-tess-lund-2027-01-12'], 'Sunday and Tuesday shifts: the same key, nothing paid again');
  eq(await tessPaid(), [3], 'still paid once');
  await clearCollection('shifts');
}

// ---------- a failed settings/team read never pays with another calendar ----------
// Kai's run starts on a Saturday team management made a meet day. If the
// server can't read team days it must not pay that run under the school
// calendar's start (another key): with no good copy yet it pays nothing
// (the next shift end pays), and with one it keeps using that.
{
  const KAI = 'Kai Moss';
  const down = new Proxy(db, {
    get(t, k) {
      if (k === 'doc') return (path) => (path === 'settings/team' ? { get: async () => Promise.reject(new Error('settings are down')) } : t.doc(path));
      const v = t[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  await setTeam({ meet: ['2026-10-10'], off: [] });
  forgetTeamDays(true);
  const days = ['2026-10-10', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16'];
  for (const d of days) await db.collection('shifts').doc(`kai-${d}`).set({ person: KAI, start: at(d, 15), end: at(d, 17) });
  lifeClock.now = () => at('2026-10-16', 18);
  const last = { person: KAI, start: at('2026-10-16', 15), end: at('2026-10-16', 17) };
  const event = { data: { before: { data: () => ({ ...last, end: null }) }, after: { data: () => last } } };
  const kaiKeys = async () => (await db.collection('awardKeys').get()).docs.map((d) => d.id).filter((id) => id.includes('kai-moss')).sort();
  await lifeFunctions({ db: down, renamer }).onShiftEnded.run(event);
  eq(await kaiKeys(), [], 'team days unreadable and never read: no streak coins this time');
  await db.doc('members/u-kai').set({ name: KAI, via: 'password' });
  let r;
  try {
    r = await lifeFunctions({ db: down, renamer }).claimBingo.run({ auth: { uid: 'u-kai' }, data: {} });
  } catch (e) {
    r = { threw: e.code };
  }
  eq(r?.threw, 'unavailable', 'bingo answers "try again" instead of paying with another calendar');
  await lifeFunctions({ db, renamer }).onShiftEnded.run(event);
  eq(await kaiKeys(), ['streak-daily-5-kai-moss-2026-10-10'], 'read fine: the 5-day milestone pays, keyed from the meet Saturday');
  forgetTeamDays();
  await lifeFunctions({ db: down, renamer }).onShiftEnded.run(event);
  eq(await kaiKeys(), ['streak-daily-5-kai-moss-2026-10-10'], 'unreadable again: the last good copy is used, no second key (no -10-12)');
  r = await lifeFunctions({ db: down, renamer }).claimBingo.run({ auth: { uid: 'u-kai' }, data: {} }).catch((e) => ({ threw: e.code }));
  eq(!!r?.squares, true, 'and bingo answers from the last good copy');
  await setTeam(null);
  await clearCollection('shifts');
}

// ---------- the Sunday recap over breaks ----------
{
  const life = lifeFunctions({ db, renamer });
  await setTeam(null);
  await db.doc('people/p-rory').set({ name: RORY });
  const recapOf = async (week) => ({ state: (await db.doc(`recaps/${week}`).get()).data() || null, msg: (await db.doc(`channels/general/messages/recap-${week}`).get()).data() || null });
  // Dec 14 week: 4 hours.
  await db.collection('shifts').doc('r-1215').set({ person: RORY, start: at('2026-12-15', 16), end: at('2026-12-15', 20) });
  // Week of Dec 21, nothing: quiet.
  lifeClock.now = () => at('2026-12-27', 18);
  await life.weeklyRecap.run({});
  let r = await recapOf('2026-12-21');
  eq([r.state, r.msg], [null, null], 'a break week with nothing in it: no post, nothing written');
  // Week of Dec 28 with a shift: posts, no comparison.
  await db.collection('shifts').doc('r-1229').set({ person: RORY, start: at('2026-12-29', 10), end: at('2026-12-29', 12) });
  lifeClock.now = () => at('2027-01-03', 18);
  await life.weeklyRecap.run({});
  r = await recapOf('2026-12-28');
  eq([r.state?.status, r.msg?.cmd?.vs?.length, /over the break/.test(r.msg?.cmd?.intro || '')], ['posted', 0, true], 'a break week with lab time posts, with no vs-last-week numbers');
  // First week back: compares with the week of Dec 14 (4 h), not the break.
  await db.collection('shifts').doc('r-0105').set({ person: RORY, start: at('2027-01-05', 16), end: at('2027-01-05', 18) });
  lifeClock.now = () => at('2027-01-10', 18);
  await life.weeklyRecap.run({});
  r = await recapOf('2027-01-04');
  const hours = r.msg?.cmd?.vs?.find((v) => v.id === 'hours');
  eq([r.state?.status, hours?.now, hours?.last, r.msg?.cmd?.vsLabel], ['posted', 2, 4, 'the week of Dec 14'], 'first week back: against the last school week');
  // Spring break week (Mar 22) with a meet day set: a team week, so it posts even when quiet.
  await setTeam({ meet: ['2027-03-24'], off: [] });
  lifeClock.now = () => at('2027-03-28', 18);
  await life.weeklyRecap.run({});
  r = await recapOf('2027-03-22');
  eq(r.state?.status, 'posted', 'a break week with a meet day is a team week: the recap posts');
  await setTeam(null);
  await clearCollection('shifts');
}

// ---------- an exam week (Jun 1-4 2027, shared/school.js EXAM_WEEKS) ----------
// Uma comes on two days of the weeks of May 10 and 17, every day of the week
// of May 24, not at all in exam week, and again on the first day of school in
// August: one run, so each milestone pays once, keyed by where it started.
{
  await setTeam(null);
  const UMA = 'Uma Frost';
  const life = lifeFunctions({ db, renamer });
  const end = async (d) => {
    const s = { person: UMA, start: at(d, 16), end: at(d, 18) };
    await db.collection('shifts').doc(`uma-${d}`).set(s);
    lifeClock.now = () => at(d, 18.5);
    await life.onShiftEnded.run({ data: { before: { data: () => ({ ...s, end: null }) }, after: { data: () => s } } });
  };
  const umaKeys = async () => (await db.collection('awardKeys').get()).docs.map((d) => d.id).filter((id) => id.startsWith('streak-') && id.includes('uma-frost')).sort();
  for (const d of ['2027-05-11', '2027-05-13', '2027-05-18', '2027-05-20', '2027-05-24', '2027-05-25', '2027-05-26', '2027-05-27', '2027-05-28']) await end(d);
  eq(await umaKeys(), ['streak-daily-5-uma-frost-2027-05-24'], 'before the exam week: the 5-day milestone');
  await end('2027-08-25');
  eq(await umaKeys(), ['streak-daily-5-uma-frost-2027-05-24', 'streak-weekly-4-uma-frost-2027-05-10'], 'first day back: the weekly run went on across the exam week (4 weeks), and the 5-day one isn’t paid again');
  const paid = (await db.collection('coins').where('person', '==', UMA).where('source', '==', 'streak').get()).docs.map((d) => d.get('amount')).sort();
  eq(paid, [3, 3], 'paid once each (the table unchanged)');
  await clearCollection('shifts');
  lifeClock.now = () => at('2027-06-06', 18);
  await life.weeklyRecap.run({});
  eq((await db.doc('recaps/2027-05-31').get()).exists, false, 'nothing happened in the exam week: no recap');
  await db.collection('tasks').doc('Exam task').set({ title: 'Exam task', status: 'todo', assignees: [SAM], dueDate: '2027-06-03' });
  eq((await dueSoonNotes({ db, rename, now: at('2027-06-02', 7.5) })).length, 0, 'no due reminders in it');
  eq((await dueSoonNotes({ db, rename, now: at('2027-05-28', 7.5) })).length, 1, 'the Friday before mentions what’s due in it');
  await clearCollection('tasks');
}

// ---------- due-day reminders ----------
{
  await setTeam(null);
  const task = (id, dueDate, extra = {}) => db.collection('tasks').doc(id).set({ title: id, status: 'todo', assignees: [SAM], dueDate, ...extra });
  await task('Sat task', '2026-12-19');
  await task('Break task', '2026-12-23');
  await task('Back task', '2027-01-04');
  await task('Later task', '2027-01-05');
  await task('Done task', '2026-12-22', { status: 'done' });
  const notes = async (day) => dueSoonNotes({ db, rename, now: at(day, 7.5) });
  const fri = await notes('2026-12-18');
  eq(fri.map((n) => [n.to, n.title]), [[SAM, '3 tasks due by Mon, Jan 4']], 'last school day before the break: everything due through Jan 4, one note');
  eq(fri[0]?.body, 'Sat task · Break task (Wed, Dec 23) · Back task (Mon, Jan 4)', 'tomorrow’s by name, the rest with their days');
  eq((await notes('2026-12-19')).length, 0, 'Saturday: no reminders');
  eq((await notes('2026-12-28')).length, 0, 'in the break: no reminders');
  eq((await notes('2027-01-04')).map((n) => n.title), ['Due tomorrow'], 'back at school: tomorrow again');
  await clearCollection('tasks');
}

// ---------- lab log nudges ----------
{
  await setTeam(null);
  let now = at('2027-01-04', 12);
  const v4 = v4Functions({ db, owner: OWNER, clock: { now: () => now } });
  const sent = [];
  const notify = async (list) => sent.push(...list);
  const { labLogTools } = labLogFunctions({ db, renamer, personId, v4For: v4.v4For, teamDay, notify, clock: () => now });
  await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: at('2026-12-01', 12), off: [] });
  await db.doc('members/u-mgr').set({ name: MGR, via: 'password', admin: true });
  await db.doc('shifts/s-1218').set({ person: SAM, start: at('2026-12-18', 15), end: at('2026-12-18', 17) });
  const nudge = (day) => labLogTools.run({ auth: { uid: 'u-mgr' }, data: { action: 'nudge', person: SAM, day } });
  let r = await nudge('2026-12-18');
  eq([r?.ok === true, sent.length, sent[0]?.quiet], [true, 1, false], 'Jan 4: a shift from Dec 18 can still be nudged, with a buzz on a school day');
  await db.doc('shifts/s-1217').set({ person: SAM, start: at('2026-12-17', 15), end: at('2026-12-17', 17) });
  now = at('2026-12-26', 12);
  r = await nudge('2026-12-17');
  eq([r?.ok === true, sent.at(-1)?.quiet], [true, true], 'on a break day the nudge waits in the inbox, no buzz');
  await clearCollection('shifts');
}

// ---------- the rules: settings/team.teamDays ----------
{
  const app = initializeApp({ projectId: PROJECT, apiKey: 'demo' }, 'client');
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const fs = getFirestore(app);
  connectFirestoreEmulator(fs, '127.0.0.1', 8080);
  const { user } = await signInAnonymously(auth);
  const tryWrite = async (data) => {
    try {
      await setDoc(doc(fs, 'settings/team'), data, { merge: true });
      return 'ok';
    } catch (e) {
      return e.code || String(e);
    }
  };
  await db.doc('settings/team').set({});
  await db.doc(`members/${user.uid}`).set({ name: SAM, via: 'password' });
  // Days around the real today (the rules go by the server's clock).
  const today = teamDay(Date.now());
  const day = (n) => addDay(today, n);
  const td = (meet, off) => ({ teamDays: { meet, off, by: MGR, at: Date.now() } });
  eq(await tryWrite(td([day(15)], [])), 'permission-denied', 'a teammate can’t set team days');
  await db.doc(`members/${user.uid}`).set({ name: MGR, via: 'password', admin: true });
  eq(await tryWrite(td([day(15)], [])), 'ok', 'team management can add a day coming up');
  eq(await tryWrite(td([day(15)], [day(14)])), 'ok', 'and another, one at a time');
  eq(await tryWrite(td([day(15)], [day(14), day(0)])), 'ok', 'today is fine');
  eq(await tryWrite(td([day(15)], [day(14), day(0), day(-5)])), 'permission-denied', 'a day already past can’t be added (streak milestones were paid by it)');
  eq(await tryWrite(td([day(15), day(20), day(21)], [day(14), day(0)])), 'permission-denied', 'two days at once are refused');
  await db.doc('settings/team').set({ teamDays: { meet: [day(-6), day(15)], off: [day(14), day(0)] } });
  eq(await tryWrite(td([day(15)], [day(14), day(0)])), 'permission-denied', 'a day already past can’t be taken out (streaks counted it)');
  eq(await tryWrite(td([day(-6)], [day(14), day(0)])), 'ok', 'a day coming up can be taken out');
  // A year or so ahead at most (no 9999-12-31), and 200 days in a list at most.
  // (The rules count from UTC today, which can be a day past New York's.)
  eq(await tryWrite(td([day(-6), day(402)], [day(14), day(0)])), 'permission-denied', 'a day more than 400 days ahead is refused');
  eq(await tryWrite(td([day(-6), '9999-12-31'], [day(14), day(0)])), 'permission-denied', 'so is 9999-12-31');
  eq(await tryWrite(td([day(-6), day(398)], [day(14), day(0)])), 'ok', 'a day 398 days ahead is fine');
  const many = Array.from({ length: 200 }, (_, i) => day(20 + i)).sort();
  await db.doc('settings/team').set({ teamDays: { meet: [day(-6)], off: many } });
  eq(await tryWrite(td([day(-6)], [...many, day(250)].sort())), 'permission-denied', 'a 201st day in a list is refused');
  eq(await tryWrite(td([day(-6), day(5)], many)), 'ok', 'the other list still takes one');
  eq(await tryWrite(td([day(-6), day(5)], many.slice(1))), 'ok', 'and a day coming up can still be taken out of a full list');
  eq(await tryWrite({ teamDays: { meet: 'soon' } }), 'permission-denied', 'a bad shape is refused');
  eq(await tryWrite({ teamDays: { meet: [day(-6), day(5)], off: many.slice(1), extra: 1 } }), 'permission-denied', 'extra keys are refused');
  eq(await tryWrite({ shiftGoal: 40 }), 'ok', 'other team settings still save with team days there');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
