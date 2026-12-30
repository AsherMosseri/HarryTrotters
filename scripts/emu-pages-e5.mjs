// Emulator check for the pages in the You menu (4.0) through the real app, the
// real rules and the real functions: Edit profile's one Save, Notifications
// (off is saved by name), Edit tabs, the password, and Switch user, also with
// Wi-Fi that stopped answering.
// Names and passwords are made up. Needs dummy FTC_API_USER and FTC_API_KEY in
// functions/.secret.local. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixe5 "node scripts/emu-pages-e5.mjs"
import { randomBytes, scryptSync } from 'node:crypto';
import { checks } from './assert.mjs';
import { db, idOf, realApp, sleep } from './real-app.mjs';

const { eq, ok, done } = checks();
const PROJECT = process.env.GCLOUD_PROJECT;
const PUSH_KEY = 'ftc32313-push-token'; // firebaseStore.js PUSH_TOKEN_KEY
const DAY = 86400000;
const now = Date.now();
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

await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: now - 40 * DAY });
const people = ['Kim Vale', 'Ola Reed', 'Rory Vale'];
for (const name of people) await db.doc(`roles/${idOf(name)}`).set({ name, title: '', subteams: ['CAD'], responsibilities: [], grade: 10 });
// Teammates who've signed in: nobody else can take their names.
for (const name of ['Kim Vale', 'Rory Vale']) await db.doc(`members/${idOf(name)}`).set({ name, via: 'password' });
// What Ola had saved before: colors with a middle one, and one chat already Off.
await db.doc('profiles/ola-reed').set({ name: 'Ola Reed', about: 'CAD', pronouns: 'they/them', theme: { a: '#111111', m: '#222222', b: '#333333' }, notify: { cad: 'none', shifts: 'none' } });

const CODE = 'emu-code-e5';
const salt = randomBytes(16).toString('hex');
await db.doc('signInGate/code').set({ salt, hash: scryptSync(CODE, salt, 32).toString('hex'), setAt: now });

const app = await realApp();
// The functions emulator, for calls the app makes to the real address.
let auth = '';
let hold = false; // Wi-Fi that takes everything and never answers
const held = [];
// The Wi-Fi is back, without opening the app again: what hung is dropped.
const release = async () => {
  hold = false;
  for (const r of held.splice(0)) await r.abort().catch(() => {});
};
let slow = 0; // or that's slow: ms before anything sent arrives
const wire = async (p) => {
  await p.route(/cloudfunctions\.net\//, async (r) => {
    const req = r.request();
    const name = new URL(req.url()).pathname.split('/').pop();
    if (req.method() === 'OPTIONS')
      return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, content-type', 'access-control-allow-methods': 'POST' } });
    auth = req.headers().authorization || auth;
    const res = await fetch(`http://127.0.0.1:5001/${PROJECT}/us-central1/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth && { authorization: req.headers().authorization }) }, body: req.postData() });
    return r.fulfill({ status: res.status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: await res.text() });
  });
  await p.route(/google\.firestore/, async (r) => {
    if (hold) return void held.push(r);
    if (slow && r.request().method() === 'POST') await sleep(slow);
    return r.fallback().catch(() => {});
  });
};
const ola = await app.open('Ola Reed', { vp: 'phone' });
await wire(ola);
const btn = (text) => `button:text-is("${text}")`;
const click = (sel, p = ola) => p.locator(sel).first().click();
const step = async (name, fn, p = ola) => {
  try {
    await fn();
  } catch (e) {
    await p.screenshot({ path: `${process.env.SHOTS || '/tmp'}/emu-e5-${name}.png` }).catch(() => {});
    ok(false, `${name}: ran to the end`, String(e).slice(0, 500));
  }
};
// The You menu (closing one of its pages goes back to it), then one of its rows.
const menu = async (text) => {
  await sleep(500); // a page that just closed is still bringing the menu back
  if (!(await ola.locator('.me4').count())) await click('.phone-top .me-btn');
  await click(`.me-list ${btn(text)}, .me4 button:has-text("${text}")`);
};
const profile = () => get('profiles/ola-reed');

await step('profile', async () => {
  await ola.go('today');
  await menu('Edit profile');
  await ola.locator('.pe4-foot').waitFor();
  // Saving something else never sends the name.
  await ola.locator('.about-input').fill('CAD and the drivetrain');
  await click(`.pe4-foot ${btn('Save')}`);
  await until(async () => (await profile()).about === 'CAD and the drivetrain');
  eq((await db.collection('displayNames').get()).size, 0, 'something else saved: the name isn’t sent, so no change is used up');
  // The name, the colors and the rest, with one Save.
  await menu('Edit profile');
  await ola.locator('.dn-row input').fill('Captain Gears');
  await click('.editor-tabs button:has-text("Style")');
  await click('[aria-label="Remove middle color"]');
  await click(`.pe4-foot ${btn('Save')}`);
  await click(btn('Change it'));
  await ola.locator('.pe4-foot').waitFor({ state: 'detached' });
  const p = await profile();
  eq([p.theme.a, p.theme.m || '', p.theme.b], ['#111111', '', '#333333'], 'the middle color is gone, the other two stay');
  eq([p.about, p.pronouns, p.notify], ['CAD and the drivetrain', 'they/them', { cad: 'none', shifts: 'none' }], 'everything else stays');
  const names = (await db.collection('displayNames').get()).docs.map((d) => d.data().display);
  eq(names, ['Captain Gears'], 'and the display name is saved');
  // The server says no: the page stays, says why, and keeps what was typed.
  await menu('Edit profile');
  await ola.locator('.dn-row input').fill('Kim Vale');
  await click(`.pe4-foot ${btn('Save')}`);
  await click(btn('Change it'));
  await ola.locator('.pe4-foot .form-error').waitFor();
  ok(/Your name didn’t change\./.test(await ola.locator('.pe4-foot .form-error').textContent()), 'a teammate’s name is refused, and it says so', await ola.locator('.pe4-foot .form-error').textContent());
  eq(await ola.locator('.dn-row input').inputValue(), 'Kim Vale', 'what they typed is still there');
  await click(`.pe4-foot ${btn('Cancel')}`);
});

await step('notifications', async () => {
  await ola.go('today');
  await menu('Notifications');
  await ola.locator('.n4-row').first().waitFor();
  eq(await ola.locator('.n4-row:has-text("#cad") .n4-now').textContent(), 'Off', 'the chat they turned off before says Off');
  await click('.n4-row:has-text("#general")');
  await click('.n4-pick button:text-is("Off")');
  ok(await until(async () => (await profile()).notify.general === 'none'), '#general off: saved as none, by name');
  eq((await profile()).notify, { cad: 'none', shifts: 'none', general: 'none' }, 'and nothing else changed');
  eq(await ola.locator('.n4-row:has-text("#general") .n4-now').textContent(), 'Off', 'its row says Off');
  await ola.locator('.n4-switch-row:has-text("Kudos") input').click({ force: true });
  ok(await until(async () => (await profile()).notify.kudos === 'none'), 'Kudos off: saved as none');
  await ola.go('today');
  await menu('Notifications');
  await ola.locator('.n4-row').first().waitFor();
  eq(await ola.locator('.n4-row:has-text("#general") .n4-now').textContent(), 'Off', 'still Off after opening the app again');
  eq(await ola.locator('.n4-switch-row:has-text("Kudos") input').isChecked(), false, 'and Kudos too');
  await click('.n4-page [aria-label=Close]');
});

await step('tabs', async () => {
  const before = await get('settings/controls');
  await menu('Edit tabs');
  const grip = ola.locator('.tabs-list li .tabs-grip').nth(1);
  await grip.focus();
  await ola.keyboard.press('ArrowUp');
  const order = await ola.locator('.tabs-list li .grow').evaluateAll((l) => l.map((x) => x.firstChild.textContent));
  await click(`.tabs-foot ${btn('Save')}`);
  const saved = await until(async () => (await profile()).tabOrder);
  ok(saved?.indexOf('board') === 0 && order[0] === 'Tasks', 'the new order is saved', JSON.stringify(saved?.slice(0, 3)));
  eq(await get('settings/controls'), before, 'and nothing changes for the team');
});

// ---------- the password ----------
const account = async (data) => {
  const res = await fetch(`http://127.0.0.1:5001/${PROJECT}/us-central1/account`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body: JSON.stringify({ data }) });
  const body = await res.json();
  return body.result ?? body;
};
const uid = await ola.evaluate(() => window.__uid);
await db.doc(`setupTickets/${uid}`).set({ name: 'Ola Reed', code: CODE, at: Date.now() });
const made = await account({ action: 'create', name: 'Ola Reed', password: 'first-pass-1' });
ok(made.ok === true, 'a first password is made', made.error || '');

await step('password', async () => {
  await ola.go('today');
  await menu('Change password');
  const field = (label) => ola.locator(`.pw-field:has(label:text-is("${label}")) input`);
  const change = async (old, pw) => {
    await field('Current password').fill(old);
    await field('New password').fill(pw);
    await field('New password again').fill(pw);
    await click(`.password-dialog ${btn('Change password')}`);
  };
  await change('not-the-one', 'second-pass-2');
  await ola.locator('.password-dialog .form-error').waitFor();
  ok(true, `a wrong current password is refused: ${await ola.locator('.password-dialog .form-error').textContent()}`);
  eq(await field('Current password').getAttribute('type'), 'password', 'never shown while typing');
  await change('first-pass-1', 'second-pass-2');
  await ola.locator('text=Password changed.').waitFor();
  await click(btn('Done'));
});

// ---------- Switch user ----------
// This device remembers whose it was, and asks for their password (or someone else).
const SIGN_IN = '.gate input[type=password]';
const signIn = async (password) => {
  await ola.locator(SIGN_IN).fill(password);
  await click(btn('Sign in as Ola'));
};
// This device gets their notifications: a token, and a subscription that
// remembers being ended (the test browser has no push of its own).
const subscribe = async () => {
  await db.doc('pushTokens/tok-ola').set({ token: 'tok-ola', uid, name: 'Ola Reed', at: Date.now() });
  await ola.evaluate((key) => {
    localStorage.setItem(key, 'tok-ola');
    navigator.serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription: async () => ({ unsubscribe: async () => sessionStorage.setItem('ended', '1') }) } });
  }, PUSH_KEY);
};
const ended = () => ola.evaluate(() => sessionStorage.getItem('ended'));
const switchNow = async () => {
  await menu('Switch user');
  await click(`.ask-actions ${btn('Switch user')}`);
};
const outAndBack = async (password) => {
  await ola.locator(SIGN_IN).waitFor();
  await signIn(password);
  await ola.locator('.app').waitFor({ timeout: 30000 });
};
await step('switch', async () => {
  await ola.go('today');
  await subscribe();
  await switchNow();
  await ola.locator(SIGN_IN).waitFor();
  ok(true, 'Switch user signs out, to the sign-in page');
  eq(await ola.locator('.switching').count(), 0, 'and its pop-up is gone');
  eq((await db.doc(`presence/${uid}`).get()).exists, false, 'they’re no longer online here');
  eq((await db.doc('pushTokens/tok-ola').get()).exists, false, 'and their notifications stop coming to this device');
  await signIn('first-pass-1');
  await ola.locator('.form-error').waitFor();
  ok((await ola.locator('.app').count()) === 0, `the old password doesn’t get in: ${await ola.locator('.form-error').first().textContent()}`);
  await outAndBack('second-pass-2');
  ok(true, 'the new one does');
});

// A change that's still on its way when they switch: signing out gives the
// device a fresh account, and what the old one hadn't sent is gone for good.
const changeGeneral = async (to) => {
  await menu('Notifications');
  await click('.n4-row:has-text("#general")');
  await click(`.n4-pick ${btn(to)}`);
  await click('.n4-page [aria-label=Close]');
};
const general = async () => (await profile()).notify?.general;
const popUp = async () => (await ola.locator('.switching').innerText()).replace(/\n+/g, ' ');
await step('switch-sending', async () => {
  await ola.go('today');
  slow = 1300;
  await changeGeneral('Off');
  await switchNow();
  await ola.locator('.app').waitFor({ state: 'detached', timeout: 40000 });
  slow = 0;
  eq(await until(async () => (await general()) === 'none'), true, 'slow Wi-Fi: a change made just before switching is saved');
  await ola.goto(ola.url());
  await outAndBack('second-pass-2');
});
await step('switch-unsent', async () => {
  await ola.go('today');
  await subscribe();
  hold = true;
  await changeGeneral('All');
  await switchNow();
  await ola.locator(`.switching ${btn('Stay signed in')}`).waitFor({ timeout: 8000 });
  const said = await popUp();
  ok(/1 change hasn’t been sent yet/.test(said) && /it’s lost/.test(said), 'Wi-Fi not answering: it says the change would be lost', said);
  await ola.screenshot({ path: `${process.env.SHOTS || '/tmp'}/emu-e5-unsent.png` });
  await sleep(12000);
  eq([await ola.locator('.app').count(), await ola.locator('.switching').count()], [1, 1], 'and doesn’t sign out by itself while it would be');
  await click(`.switching ${btn('Stay signed in')}`);
  await sleep(500);
  eq([await ola.locator('.app').count(), await ola.locator('.switching').count()], [1, 0], 'Stay signed in stays');
  eq([await ended(), await ola.evaluate((k) => localStorage.getItem(k), PUSH_KEY)], [null, 'tok-ola'], 'with their notifications still on');
  hold = false;
  await ola.goto(ola.url());
  await ola.locator('.app').waitFor({ timeout: 30000 });
  eq(await until(async () => (await general()) === 'all'), true, 'and the change is sent once the Wi-Fi is back');
  hold = true;
  await changeGeneral('Off');
  await switchNow();
  await ola.locator(`.switching ${btn('Switch anyway')}`).waitFor({ timeout: 8000 });
  await click(`.switching ${btn('Switch anyway')}`);
  await ola.locator('.app').waitFor({ state: 'detached', timeout: 5000 });
  ok(true, 'Switch anyway goes at once');
  hold = false;
  await ola.goto(ola.url());
  await outAndBack('second-pass-2');
});

// What was thrown away isn't the next person's: on the same page or after
// opening the app again, nothing is said to be waiting, and switching with
// nothing to lose finishes by itself. A few rounds: each has a new account.
const waiting = () => ola.evaluate(() => Number(localStorage.getItem('offline-unsent')) || 0);
await step('switch-count', async () => {
  for (let i = 1; i <= 4; i++) {
    await ola.go('today');
    hold = true;
    await changeGeneral(i % 2 ? 'Mentions' : 'Off');
    await switchNow();
    await click(`.switching ${btn('Switch anyway')}`);
    await ola.locator('.app').waitFor({ state: 'detached', timeout: 5000 });
    await release();
    if (i > 2) await ola.goto(ola.url());
    await outAndBack('second-pass-2');
    await sleep(3000);
    const n = await waiting();
    const from = Date.now();
    await switchNow();
    await ola.locator('.app').waitFor({ state: 'detached', timeout: 12000 });
    eq(n, 0, `round ${i}: the next person has nothing waiting, and switching finishes by itself (${Date.now() - from} ms)`);
    await outAndBack('second-pass-2');
  }
  // Counted by a tab that closed before it heard back.
  await ola.evaluate(() => localStorage.setItem('offline-unsent', '3'));
  await switchNow();
  await ola.locator('.app').waitFor({ state: 'detached', timeout: 12000 });
  ok(true, 'a count a closed tab left behind doesn’t hold it up');
  await outAndBack('second-pass-2');
});
// The shutdown screen has a Switch user too.
await step('switch-shutdown', async () => {
  await ola.go('today');
  await db.doc('settings/shutdown').set({ on: true, at: Date.now(), by: 'Kim Vale', message: 'Back soon' });
  await ola.locator('.shutdown-switch').waitFor();
  hold = true;
  await ola.locator('.shutdown-gate textarea').fill('When will it be back?');
  await click('.shutdown-gate .btn.primary');
  await click('.shutdown-switch');
  await click(`.ask-actions ${btn('Switch user')}`);
  await ola.locator(`.switching ${btn('Stay signed in')}`).waitFor({ timeout: 8000 });
  await sleep(8000);
  eq(await ola.locator('.shutdown-gate').count(), 1, 'app shut down: a message that hasn’t been sent isn’t dropped by switching');
  await click(`.switching ${btn('Stay signed in')}`);
  await release();
  await ola.goto(ola.url());
  eq(await until(async () => (await db.collection('shutdownReplies').get()).docs.map((d) => d.data().text)[0], 30000), 'When will it be back?', 'and it arrives once the Wi-Fi is back');
  await db.doc('settings/shutdown').set({ on: false });
  await ola.locator('.app').waitFor({ timeout: 30000 });
});

// Wi-Fi that takes everything and never answers.
await step('switch-slow', async () => {
  await ola.go('today');
  await subscribe();
  hold = true;
  const from = Date.now();
  await switchNow();
  await ola.locator('.switching:has-text("Signing you out")').waitFor({ timeout: 1000 });
  ok(true, 'Wi-Fi not answering: it says it’s signing out right away');
  await ola.locator('.app').waitFor({ state: 'detached', timeout: 15000 });
  ok(Date.now() - from < 11000, 'left alone, it signs out by itself', `${Date.now() - from} ms`);
  eq(await ended(), '1', 'the server never heard, so this device ends their notifications itself');
  hold = false;
  await ola.goto(ola.url());
  await outAndBack('second-pass-2');
  await ola.go('today');
  await ola.evaluate(() => sessionStorage.removeItem('ended'));
  await subscribe();
  hold = true;
  await switchNow();
  const now2 = ola.locator(`.switching ${btn('Switch now')}`);
  await now2.waitFor({ timeout: 5000 });
  await ola.screenshot({ path: `${process.env.SHOTS || '/tmp'}/emu-e5-switching.png` });
  const tapped = Date.now();
  await now2.click();
  await ola.locator('.app').waitFor({ state: 'detached', timeout: 15000 });
  ok(Date.now() - tapped < 2500, 'Switch now signs out without waiting for the rest', `${Date.now() - tapped} ms`);
  eq(await ended(), '1', 'and ends their notifications here too');
  hold = false;
  await ola.goto(ola.url());
  await ola.locator(SIGN_IN).waitFor();
  ok(true, 'and it stays signed out after opening the app again');
});

eq(ola.errors, [], 'no page errors');
await app.close();
done();
