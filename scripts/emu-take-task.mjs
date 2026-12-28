// Emulator check for Take it (Tasks → Mine → a team task nobody has) through
// the real app, when two people want the same one: the first keeps it, the
// second is told someone just took it and sees who. Team management can't
// replace the first one either, though the rules would let them.
// Names are made up. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-fixe2 "node scripts/emu-take-task.mjs"
import { createRequire } from 'node:module';
import { checks } from './assert.mjs';
import { db, realApp, sleep } from './real-app.mjs';

const { FieldValue } = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin/firestore');
const { eq, ok, done } = checks();
await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: Date.now() - 40 * 86400000 });
const free = (id) =>
  db.doc(`tasks/${id}`).set({ title: `Free ${id}`, status: 'todo', priority: 'medium', assignees: [], subteam: '', description: '', createdBy: 'Rory Vale', createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
const on = async (id) => (await db.doc(`tasks/${id}`).get()).get('assignees');

const app = await realApp();
const sam = await app.open('Sam Ortiz');
const kim = await app.open('Kim Vale');
const pat = await app.open('Pat Quinn', { manager: true });
const toasts = (p) => p.locator('.toast').allInnerTexts();
const row = (p, id) => p.locator(`.tk-grab:has-text("Free ${id}")`);
// A slow connection: what someone else just did isn't on this screen yet.
const slow = async (p, latency = 1500) => {
  p.net ||= await p.context().newCDPSession(p);
  await p.net.send('Network.enable');
  await p.net.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 });
};
async function together(id, first, second) {
  await free(id);
  for (const p of [first, second]) await p.go('board');
  await slow(second);
  await row(second, id).locator('.tk-take').waitFor();
  await row(first, id).locator('.tk-take').click();
  while (!(await on(id)).length) await sleep(10);
  await row(second, id).locator('.tk-take').click();
  await sleep(700);
  await second.locator('.toast').first().waitFor({ timeout: 9000 }).catch(() => {});
  await slow(second, 0);
}

try {
  await together('one', sam, kim);
  eq([await on('one'), await toasts(kim)], [['Sam Ortiz'], ['Someone just took this one.']], 'two members: the first has it, the second is told');
  await sleep(4000);
  eq([await row(kim, 'one').locator('.tk-take').count(), (await row(kim, 'one').innerText()).includes('Sam')], [0, true], '…and their row shows who has it, with no Take it');
  await db.doc('tasks/one').delete();

  // Sam has one now, so it's Kim's turn to be first.
  await together('two', kim, pat);
  await sleep(4000);
  eq([await on('two'), await toasts(pat)], [['Kim Vale'], ['Someone just took this one.']], 'team management second: they don’t replace who got it');
  const log = (await db.collection('tasks/two/activity').get()).docs.map((d) => d.get('by'));
  eq(log, ['Kim Vale'], '…and the task’s history has only the one who took it');
  await db.doc('tasks/two').delete();

  // The narrowest case: someone's save lands after this one looked and before
  // it saves. The rules refuse a member then; team management tries again.
  for (const [who, p] of [['a member', sam], ['team management', pat]]) {
    const id = `held-${who.at(-1)}`;
    await free(id);
    await p.go('board');
    await row(p, id).locator('.tk-take').waitFor();
    let held = 0;
    await p.context().route(/documents:commit/, async (r) => {
      if (!held++) await db.doc(`tasks/${id}`).update({ assignees: ['Lee Moss'] });
      await r.continue();
    });
    await row(p, id).locator('.tk-take').click();
    await p.locator('.toast').first().waitFor({ timeout: 9000 }).catch(() => {});
    eq([held > 0, await on(id), await toasts(p)], [true, ['Lee Moss'], ['Someone just took this one.']], `beaten between looking and saving, ${who}: told the same, nobody replaced`);
    await p.context().unroute(/documents:commit/);
    await db.doc(`tasks/${id}`).delete();
  }

  // The connection drops just as it saves, and comes right back: it looks again
  // instead of adding them beside whoever got there.
  await free('drop');
  await sam.go('board');
  await row(sam, 'drop').locator('.tk-take').waitFor();
  let dropped = 0;
  await sam.context().route(/documents:commit/, async (r) => {
    if (!dropped++) await db.doc('tasks/drop').update({ assignees: ['Lee Moss'] });
    await r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE', message: 'gone' } }) });
  });
  await row(sam, 'drop').locator('.tk-take').click();
  await sam.locator('.toast').first().waitFor({ timeout: 15000 }).catch(() => {});
  await sleep(1500);
  eq([dropped > 0, await on('drop'), await toasts(sam)], [true, ['Lee Moss'], ['Someone just took this one.']], 'the connection dropped while saving: told the same, and not added beside them');
  await sam.context().unroute(/documents:commit/);
  await db.doc('tasks/drop').delete();

  // With no internet it waits, and adds them when it's back.
  await free('three');
  await pat.go('board');
  await row(pat, 'three').locator('.tk-take').waitFor();
  await pat.context().setOffline(true);
  await sleep(500);
  await row(pat, 'three').locator('.tk-take').click();
  await db.doc('tasks/three').update({ assignees: ['Sam Ortiz'] });
  await sleep(500);
  await pat.context().setOffline(false);
  await sleep(12000);
  eq(await on('three'), ['Sam Ortiz', 'Pat Quinn'], 'taken with no internet, by someone else meanwhile: added, never replaced');
  await db.doc('tasks/three').delete();

  await free('four');
  await kim.go('board');
  await row(kim, 'four').locator('.tk-take').click();
  await sleep(4000);
  eq([await on('four'), await toasts(kim)], [['Kim Vale'], []], 'nobody else: it’s yours, no message');
  ok(![sam, kim, pat].some((p) => p.errors.length), 'no errors on the pages', [sam, kim, pat].flatMap((p) => p.errors));
} catch (e) {
  for (const [i, p] of [sam, kim, pat].entries()) await p.screenshot({ path: (process.env.SHOT || '/tmp/emu-take-task.png').replace('.png', `-${i}.png`) }).catch(() => {});
  ok(false, 'ran to the end', String(e).slice(-500));
}
await app.close();
done();
