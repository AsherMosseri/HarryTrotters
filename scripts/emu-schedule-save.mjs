// Emulator check for the lab check-in schedule (settings/team.checkinSchedule)
// through the real app: what's in Firestore after a save is what the screen
// showed. Saves there are merges, so a key that's only left out stays:
// - New day, then a set time: not New day anymore (with and without 4.0)
// - "Turn back on" for a time that's not available, on the schedule's line and
//   in the form
// - what the form doesn't know about, and what someone else just changed, stays
// Names are made up. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-fixe2 "node scripts/emu-schedule-save.mjs"
import { checks } from './assert.mjs';
import { db, realApp, sleep } from './real-app.mjs';
import { teamDay } from '../functions/shared/coins.js';
import { addDays } from '../functions/shared/checkin.js';

const { eq, ok, done } = checks();
const team = db.doc('settings/team');
const today = teamDay(Date.now());
const [d1, d2] = [addDays(today, 1), addDays(today, 2)];
const BASE = { on: true, mode: 'days', days: [0, 1, 2, 3, 4, 5, 6], time: '07:00', slots: ['lunch', 'after'], question: 'Lab today?', skip: [], off: {}, by: 'Rory Vale' };
const start = (s = {}) => team.set({ checkinSchedule: { ...BASE, ...s }, shiftGoal: 20 });
const saved = async (...keys) => {
  await sleep(1500);
  const s = (await team.get()).get('checkinSchedule') || {};
  return keys.length === 1 ? s[keys[0]] : keys.map((k) => s[k]);
};
const v4 = (on) => db.doc('settings/controls').set({ v4Live: on, ...(on && { v4LiveAt: Date.now() - 40 * 86400000 }) });

await v4(true);
await start();
const app = await realApp();
const p = await app.open('Pat Quinn', { manager: true });
const openForm = async () => {
  await p.locator('.s4-manage button').first().click();
  await p.locator('.row-menu-pop button:has-text("Lab check-in")').click();
  await p.locator('.shift-dialog').waitFor();
};
const more = () => p.locator('.shift-dialog button:has-text("More options")').click();
const save = () => p.locator('button:has-text("Save schedule")').click();
const askAt = () => p.locator('.ci-ask .plain-seg.on').innerText();

// Each part starts from its own schedule, so one that fails doesn't hide the rest.
const part = async (name, f) => {
  try {
    await f();
  } catch (e) {
    await p.screenshot({ path: process.env.SHOT || '/tmp/emu-schedule-save.png' }).catch(() => {});
    ok(false, `${name}: ran to the end`, String(e).slice(0, 300));
  }
};
const offs = { [d1]: { lunch: 'Teacher meeting', after: 'Closed' }, [d2]: { after: '' } };
const without = { [d1]: { after: 'Closed' }, [d2]: { after: '' } }; // the first one back on
const line = p.locator('.checkin-schedule .ci-off-line');

await part('New day, then a set time', async () => {
  await p.go('shifts');
  await openForm();
  await p.locator('.plain-seg:has-text("New day")').click();
  await save();
  eq(await saved('time', 'newDay'), ['00:00', true], 'New day → Save: New day is on');
  await openForm();
  await p.locator('.plain-seg:has-text("A set time")').click();
  await p.locator('input[aria-label="Ask at"]').fill('09:00');
  await save();
  eq(await saved('time', 'newDay'), ['09:00', false], 'then A set time 9:00 → Save: asked at 9:00, New day is off');
  await openForm();
  eq(await askAt(), 'A set time', '…and that’s what the form shows when it’s opened again');
});

await part('Turn back on, on the schedule’s line', async () => {
  await start({ off: offs });
  await p.go('shifts');
  await openForm();
  await more();
  await line.filter({ hasText: 'Teacher meeting' }).waitFor(); // not the offline copy's from before
  eq(await line.count(), 3, 'the schedule’s line lists the three times off');
  await line.first().locator('button').click();
  eq(await saved('off'), without, 'its Turn back on: that time is saved as back on, the others stay off');
  await line.first().locator('button').click();
  await sleep(1500);
  eq(await line.count(), 1, '…the day’s other time too, and the line shows the one that’s left');
});

await part('Turn back on, in the form', async () => {
  await start({ off: offs, sentOn: 'x1' });
  await p.go('shifts');
  await openForm();
  await more();
  const inForm = p.locator('.ci-more > .fields .ci-off-line');
  await inForm.filter({ hasText: 'Teacher meeting' }).waitFor();
  await inForm.first().locator('button').click();
  eq(await inForm.count(), 2, 'in the form, Turn back on takes it off the list');
  await save();
  const [off, sentOn, question] = await saved('off', 'sentOn', 'question');
  eq(off, without, '…and Save saves it');
  eq([sentOn, question, (await team.get()).get('shiftGoal')], ['x1', 'Lab today?', 20], 'what the form doesn’t know about stays, on the schedule and beside it');
});

await part('Someone else saves at the same moment', async () => {
  await start({ off: offs });
  await p.go('shifts');
  await openForm();
  await more();
  await line.filter({ hasText: 'Teacher meeting' }).waitFor(); // not the offline copy's from before
  const d3 = addDays(today, 3);
  await p.context().setOffline(true);
  await line.first().locator('button').click();
  await team.update({ 'checkinSchedule.question': 'Coming in?', [`checkinSchedule.off.${d3}`]: { lunch: 'Field trip' } });
  await sleep(500);
  await p.context().setOffline(false);
  await p.waitForFunction(() => navigator.onLine);
  await sleep(12000);
  eq(await saved('off', 'question'), [{ ...without, [d3]: { lunch: 'Field trip' } }, 'Coming in?'], 'Turn back on while someone else saves: both changes are kept');
});

await part('Without 4.0', async () => {
  await v4(false);
  await start({ time: '00:00', newDay: true, off: offs });
  await p.go('shifts');
  await line.filter({ hasText: 'Teacher meeting' }).waitFor(); // not the offline copy's from before
  await line.first().locator('button').click();
  eq(await saved('off'), without, 'without 4.0: Turn back on on the Shifts tab is saved');
  await p.locator('.checkin-schedule button:has-text("Edit")').click();
  await p.locator('#ci-time').fill('08:15');
  await save();
  eq(await saved('time', 'newDay'), ['08:15', false], 'without 4.0: the time they picked, not New day');
  await p.locator('.checkin-schedule button:has-text("Stop")').click();
  await p.locator('.checkin-schedule .btn.danger').click();
  eq(await saved('on', 'time'), [false, '08:15'], 'Stop only stops it');
});
ok(!p.errors.length, 'no errors on the page', p.errors);
await app.close();
done();
