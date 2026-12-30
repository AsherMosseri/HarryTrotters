// Emulator check for the owner's Ads page and coin settings through the real
// app and the real rules: every ad change saves right away (and a tab's own
// amount really goes away), an ad you're writing only with its Save, and the
// coin settings (Controls → Coins and Arcade → Coin tools) send only what was changed.
// Names are made up, except the owner's (src/config.js). Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-fixe6 "node scripts/emu-pages-e6.mjs"
import { checks } from './assert.mjs';
import { REQUESTS_TO } from '../src/config.js';
import { db, idOf, realApp, sleep } from './real-app.mjs';

const { eq, ok, done } = checks();
const get = async (path) => (await db.doc(path).get()).data();
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  let got = await fn();
  while (!got && Date.now() < end) {
    await sleep(200);
    got = await fn();
  }
  return got;
};
const people = [REQUESTS_TO, 'Kim Vale', 'Ola Reed'];
for (const name of people) await db.doc(`roles/${idOf(name)}`).set({ name, title: '', subteams: ['CAD'], responsibilities: [], grade: 10 });
await db.doc('settings/team').set({
  hiddenTabs: [],
  ads: { everyone: false, people: ['Kim Vale'], pages: { all: 1, team: 3 }, custom: [] },
  // perHour is from before 3.0: it still prices the old days, so it has to stay.
  coins: { perHour: 4, perTask: 20, prices: { hour: 9, week: 100 }, weekly: { prize: 'Pick the music', coins: 50 } },
});
const app = await realApp();
const p = await app.open(REQUESTS_TO, { vp: 'phone', manager: true });
const ads = async () => (await get('settings/team')).ads;
const coins = async () => (await get('settings/team')).coins;
const step = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    await p.screenshot({ path: `${process.env.SHOTS || '/tmp'}/emu-e6-${name}.png` }).catch(() => {});
    ok(false, `${name}: ran to the end`, String(e).slice(0, 500));
  }
};
const controls = async () => {
  await p.go('today');
  await p.locator('.phone-top .me-btn').first().click();
  await p.locator('.me4 button:has-text("Controls"), .me-list button:has-text("Controls")').first().click();
  await p.locator('.controls-page').waitFor();
};

await step('ads', async () => {
  await controls();
  await p.locator('.controls-page [data-page=ads]').click();
  await p.waitForTimeout(420); // a tap in a page's first 350 ms doesn't count
  await p.locator('.controls-page [data-page=adsettings]').click();
  const page = p.locator('[role=dialog][aria-label="Ads"]');
  await page.locator('.ads-people .chip:has-text("Ola Reed")').click();
  ok(await until(async () => (await ads()).people.length === 2), 'someone picked: saved, with no Save to press');
  eq((await ads()).people, ['Kim Vale', 'Ola Reed'], 'and who was there stays');
  await page.locator('[role=tab]:has-text("How many")').click();
  await page.locator('.ads-presets button:has-text("Chaos")').click();
  ok(await until(async () => (await ads()).chatEvery === 5), 'Chaos: saved');
  eq((await ads()).pages, { all: 3 }, 'and a tab’s own amount is gone from the server too');
  eq((await ads()).people, ['Kim Vale', 'Ola Reed'], 'who sees them stays');
  await p.locator('.toast button:has-text("Undo")').click();
  ok(await until(async () => (await ads()).chatEvery === 10), 'Undo: back');
  eq((await ads()).pages, { all: 1, team: 3 }, 'with that tab’s own amount');
  // Two quick taps: the second doesn't undo the first.
  await page.locator('[role=tab]:has-text("Who")').click();
  await page.locator('.ads-people').evaluate((el) => [...el.querySelectorAll('.chip')].filter((c) => /Kim|Ola/.test(c.textContent)).forEach((c) => c.click()));
  ok(await until(async () => (await ads()).people.length === 0), 'two at once: both saved', (await ads()).people);
  // An ad: only with its own Save.
  await page.locator('[role=tab]:text-is("Ads")').click();
  await page.locator('.ads-new').click();
  await p.locator('.ad-editor-page input[placeholder="Torque Juice"]').fill('Torque Tea');
  await p.locator('.ad-editor-page input[placeholder^="Now with"]').fill('Steeped for 40 amps');
  await sleep(800);
  eq((await ads()).custom, [], 'an ad being written isn’t saved yet');
  await p.locator('.ad-editor-page .btn.primary').click();
  ok(await until(async () => (await ads()).custom.length === 1), 'Add ad: saved');
  eq([(await ads()).custom[0].brand, 'isNew' in (await ads()).custom[0]], ['Torque Tea', false], 'the ad, and nothing extra');
  eq((await coins()).perTask, 20, 'the coin settings weren’t touched');
});

await step('coins', async () => {
  await controls();
  await p.locator('.controls-page [data-page=coins]').click();
  await p.waitForTimeout(420); // a tap in a page's first 350 ms doesn't count
  await p.locator('.controls-page [data-page=cointools]').click();
  await p.waitForTimeout(420);
  await p.locator('.cmd-fold-btn:has-text("Prices to stop ads")').click();
  const week = p.locator('input[aria-label="No ads for a week"]');
  eq(await week.inputValue(), '100', 'the price they set before');
  await week.fill('90');
  await sleep(600);
  eq((await coins()).prices, { hour: 9, week: 100 }, 'typed isn’t saved');
  await p.locator('.ct-save .btn.primary').click();
  ok(await until(async () => (await coins()).prices.week === 90), 'Save: saved');
  await p.locator('.ct-save:has-text("Saved")').waitFor();
  eq(await coins(), { perHour: 4, perTask: 20, prices: { hour: 9, week: 90 }, weekly: { prize: 'Pick the music', coins: 50 } }, 'only that; everything else as it was');
  await p.locator('.cmd-fold-btn:has-text("Weekly casino")').click();
  await p.locator('input[aria-label="Coin prize"]').fill('0');
  await p.locator('.ct-prize input').fill('');
  await p.locator('.ct-save .btn.primary').click();
  ok(await until(async () => (await coins()).weekly.coins === 0), 'a 0 is saved');
  eq((await coins()).weekly, { prize: '', coins: 0 }, 'and an emptied prize');
});

await step('give', async () => {
  await p.locator('.ct-give select').selectOption('Kim Vale');
  await p.locator('.ct-give input[aria-label=Coins]').fill('25');
  await p.locator('.ct-give input[aria-label=Why]').fill('Helped at the open house');
  await p.locator('.ct-give .btn.primary').click();
  const lines = await until(async () => {
    const d = (await db.collection('coins').get()).docs.map((x) => x.data()).filter((x) => x.type === 'grant');
    return d.length ? d : null;
  });
  eq(lines?.map((x) => [x.to, x.amount, x.note]), [['Kim Vale', 25, 'Helped at the open house']], 'given once, right away');
  eq(await p.locator('.ct-give input[aria-label=Coins]').inputValue(), '', 'and the box is empty again');
});
eq(p.errors, [], 'no errors on the page');
await app.close();
done();
