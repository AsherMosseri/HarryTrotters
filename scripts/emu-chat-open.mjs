// Emulator check for the first time someone opens Chat (4.0) on a new device,
// through the real app on a slow connection: the channels' newest messages
// come in after the list does, and no chat may sit under Older until its own
// is known, or jump out of it one by one.
// Names are made up. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-fixe2 "node scripts/emu-chat-open.mjs"
import { checks } from './assert.mjs';
import { db, realApp, sleep } from './real-app.mjs';
import { CHANNELS } from '../src/config.js';

const { eq, ok, done } = checks();
const DAY = 86400000;
await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: Date.now() - 40 * DAY });
// Every channel has something from this week, but one that's been quiet for 40 days.
const QUIET = CHANNELS.find((c) => !['general', 'announcements', 'arcade', 'lab-log'].includes(c.id)).id;
for (const [i, c] of CHANNELS.entries())
  await db.collection(`channels/${c.id}/messages`).add({ text: `Hello ${c.id}`, by: 'Rory Vale', byUid: 'rory', at: Date.now() - (c.id === QUIET ? 40 : 1) * DAY - i * 60000 });

const app = await realApp();
const p = await app.open('Kim Vale', { vp: 'phone' });
await p.go('today');
const net = await p.context().newCDPSession(p);
await net.send('Network.enable');
await net.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: -1, uploadThroughput: -1 });
// What the list looks like, every time it changes.
await p.evaluate(() => {
  window.__seen = [];
  const look = () => {
    const rows = [...document.querySelectorAll('.c4-row .c4-name')].map((x) => x.textContent);
    const older = [...document.querySelectorAll('.c4-fold b')].map((x) => x.textContent).find((t) => t.startsWith('Older')) || '';
    if (document.querySelector('.c4-rows')?.innerText.includes('Nothing here yet')) window.__empty = true;
    const now = JSON.stringify([older, rows]);
    if ((rows.length || older) && window.__seen.at(-1) !== now) window.__seen.push(now);
    requestAnimationFrame(look);
  };
  look();
});
try {
  await p.locator('.bottom-nav button:has-text("Chat")').click();
  await p.locator('.c4-row').first().waitFor();
  await sleep(5000);
  const seen = (await p.evaluate(() => window.__seen)).map((x) => JSON.parse(x));
  if (process.env.VERBOSE === '1') console.log(seen.map(([o, r]) => `${o || '-'} | ${r.join(' ')}`).join('\n'));
  const olders = [...new Set(seen.map(([o]) => o))];
  eq(olders.filter((o) => o && o !== 'Older (1)'), [], 'Older never had more than the one chat that’s really quiet');
  eq(seen.at(-1)[0], 'Older (1)', '…and has that one in the end');
  ok(seen.length <= 3, 'the list settles in one go, not row by row', seen.length);
  ok(!(await p.evaluate(() => window.__empty)), 'no chat says “Nothing here yet” before its newest message is in');
  ok(!p.errors.length, 'no errors on the page', p.errors);

  // With no internet the first time: this device has no messages, which
  // doesn't make every chat a quiet one. Older fills in once it's back.
  const q = await app.open('Ola Reed', { vp: 'phone' });
  await q.go('today');
  await q.context().setOffline(true);
  await sleep(800);
  await q.locator('.bottom-nav button:has-text("Chat")').click();
  await sleep(3000);
  const folds = () => q.locator('.c4-fold b').allInnerTexts();
  const rows = () => q.locator('.c4-row .c4-name').count();
  const offline = await rows();
  eq([await folds(), offline >= CHANNELS.length - 2], [[], true], 'first open with no internet: every chat in the list, none under Older');
  await q.context().setOffline(false);
  await q.locator('.c4-fold').waitFor({ timeout: 40000 }).catch(() => {});
  await sleep(3000);
  eq([await folds(), await rows()], [['Older (1)'], offline - 1], '…and only the quiet one goes there once it’s back');
} catch (e) {
  await p.screenshot({ path: process.env.SHOT || '/tmp/emu-chat-open.png' }).catch(() => {});
  ok(false, 'ran to the end', String(e).slice(-400));
}
await app.close();
done();
