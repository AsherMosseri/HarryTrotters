// Emulator check for New Year's (src/newyear) through the real app and store:
// somebody without 4.0 gets it, sees nothing else from 4.0, and gets it when
// they open the app with no connection too. Names are made up. Run inside:
//   npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-newyear "node scripts/emu-new-year.mjs"
import { checks } from './assert.mjs';
import { db, realApp, sleep } from './real-app.mjs';

const { eq, ok, done } = checks();
await db.doc('settings/controls').set({ v4Live: false, updatedAt: 1 });
const app = await realApp();
const p = await app.open('Ola Reed', { vp: 'phone' });
await p.go('home');
const up = () => p.locator('.ny').count();
const comes = (ms = 25000) => p.waitForSelector('.ny', { timeout: ms }).then(() => true, () => false);
eq(await up(), 0, 'today: nothing');
const looks = await p.evaluate(() => document.querySelector('.app').className);

// From here on this device's clock says January 1 (nobody corrects it: the site's
// own time isn't there).
await p.context().route('**/version.json*', (r) => r.abort());
await p.context().addInitScript(() => {
  const Real = Date;
  const off = Real.parse('2027-01-01T18:00:00Z') - Real.now();
  window.Date = class extends Real {
    constructor(...a) {
      super(...(a.length ? a : [Real.now() + off]));
    }
    static now() {
      return Real.now() + off;
    }
  };
});
await p.reload();
ok(await comes(), 'January 1, without 4.0: it plays');
await sleep(4500);
eq((await p.locator('.ny-year').textContent()).trim(), '2027', 'the year');
await p.locator('.ny-close').click();
await sleep(400);
eq(await up(), 0, 'closed');
eq(await p.evaluate(() => document.querySelector('.app').className), looks, 'the app under it is the same as before: nothing from 4.0');
await p.reload();
await p.locator('.app').waitFor();
await sleep(11000);
eq(await up(), 0, 'opened again: not again');

// No connection to anything but the app's own files.
const forget = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('new-year-seen')).forEach((k) => localStorage.removeItem(k)));
await forget();
const ports = [process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST].map((h) => h.split(':').at(-1)).concat('5001');
await p.context().route((u) => ports.includes(u.port), (r) => r.abort());
await p.reload();
ok(await comes(40000), 'opened with no connection: it plays');
await p.locator('.ny-close').click();
await sleep(300);
eq(await up(), 0, '…and closes');
eq(p.errors, [], 'no errors');
await app.close();
done('New Year with the real store');
