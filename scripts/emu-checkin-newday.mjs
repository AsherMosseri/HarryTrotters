// Emulator check for the lab check-in's "New day" (4.0, Shifts → Manage → Lab
// check-in → Ask at), with the real scheduledCheckin and onCheckin:
// - New day: the day's check-in is made once, and nobody is notified (the
//   app asks each person the first time they open it)
// - at a time, and asked by hand: everyone but who asked is notified, as before
// Names are made up. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore --project demo-fixe2 "node scripts/emu-checkin-newday.mjs"
import { createRequire } from 'node:module';
import { checks } from './assert.mjs';
import { teamDay } from '../functions/shared/coins.js';

const { eq, done } = checks();
const fns = await import('../functions/index.js');
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const db = require('firebase-admin/firestore').getFirestore();

const PEOPLE = ['Pat Quinn', 'Rory Vale', 'Sam Ortiz'];
const idOf = (n) => n.toLowerCase().replace(/ /g, '-');
// Each was at the lab yesterday (people with no lab time for weeks aren't asked).
const DAY = 86400000;
for (const name of PEOPLE) {
  await db.doc(`people/${idOf(name)}`).set({ name, createdAt: Date.now() });
  await db.collection('shifts').add({ person: name, start: Date.now() - DAY, end: Date.now() - DAY + 3600000 });
}
const inbox = async () => (await Promise.all(PEOPLE.map((n) => db.collection(`inbox/${idOf(n)}/items`).get()))).map((s) => s.size);
const today = teamDay(Date.now());
const ref = db.doc(`checkins/auto-${today}`);
const created = async (r) => fns.onCheckin.run({ data: await r.get(), params: { id: r.id } });
const schedule = (s) =>
  db.doc('settings/team').set({ checkinSchedule: { on: true, mode: 'days', days: [0, 1, 2, 3, 4, 5, 6], slots: ['lunch', 'after'], question: 'Lab today?', by: PEOPLE[0], ...s } });

await schedule({ time: '00:00', newDay: true });
await fns.scheduledCheckin.run({});
const c = (await ref.get()).data();
eq([c?.date, c?.question, c?.slots, c?.quiet, c?.answers], [today, 'Lab today?', ['lunch', 'after'], true, {}], 'New day: today’s check-in is there, quiet and unanswered');
await created(ref);
eq(await inbox(), [0, 0, 0], '…and nobody is notified');
await ref.update({ 'answers.Rory Vale': { lunch: true, after: false } });
await fns.scheduledCheckin.run({});
eq([(await db.collection('checkins').get()).size, (await ref.get()).get('answers')], [1, { 'Rory Vale': { lunch: true, after: false } }], 'the next runs that day change nothing');

const hand = db.doc('checkins/by-hand');
await hand.set({ date: today, question: 'Lab today?', slots: ['after'], answers: {}, by: PEOPLE[0], at: Date.now() });
await created(hand);
eq(await inbox(), [0, 1, 1], 'asked by hand: everyone but who asked is notified');
done();
