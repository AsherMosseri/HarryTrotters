// Emulator check for the launch film (src/film) through the real app, the real
// firestore.rules and the real store: the owner presses, everyone with the app
// open sees it at once and anyone else once; nobody else can press; what was
// being typed is still there after. Also the rules on their own, and a site
// that's live a few minutes before its rules.
// Names are made up (but the owner's: the rules know it). Needs dummy
// FTC_API_USER and FTC_API_KEY in functions/.secret.local. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-film "node scripts/emu-film.mjs"
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REQUESTS_TO as OWNER } from '../src/config.js';
import { checks } from './assert.mjs';
import { db, idOf, realApp, sleep } from './real-app.mjs';

const { eq, ok, done } = checks();
const PROJECT = process.env.GCLOUD_PROJECT;
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const DAY = 86400000;
const controls = async () => (await db.doc('settings/controls').get()).data();
const seenOf = async (name) => (await db.doc(`chatReads/${idOf(name)}`).get()).data()?.seen?.film || 0;
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  let got = await fn();
  while (!got && Date.now() < end) {
    await sleep(50);
    got = await fn();
  }
  return got;
};
const setRules = async (content) => {
  const res = await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });
  if (!res.ok) throw new Error(`rules: ${await res.text()}`);
};
const RULES = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
// The rules as they were: controls has no film.
const BEFORE = RULES.replace(", 'film', ", ', ').replace(/\n.*filmOk\(request[^\n]*/, '');
eq(BEFORE.includes("'film'"), false, '(the old rules don’t know it)');

await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: Date.now() - 40 * DAY, off: ['dms'], by: OWNER, updatedAt: 1 });
for (const name of [OWNER, 'Ola Reed', 'Sam Ortiz', 'Rory Vale', 'Kim Vale']) await db.doc(`roles/${idOf(name)}`).set({ name, title: '', subteams: ['CAD'], responsibilities: [], grade: 10 });

// A chat long enough to scroll.
for (let i = 0; i < 40; i++) await db.doc(`channels/general/messages/m${i}`).set({ by: i % 2 ? 'Kim Vale' : 'Sam Ortiz', text: `Message ${i}`, at: Date.now() - (60 - i) * 60000, mentions: [], taskIds: [], reactions: {} });

// A build, so how fast it plays is what a phone gets. (Film.jsx has its test
// handle, window.__film, only in dev and in a build that asks for it.)
process.env.VITE_FILM_TEST = '1';
const DIST = mkdtempSync(join(tmpdir(), 'film-'));
// No 3D here (it plays with the backup picture): three devices drawing it
// without a graphics card on one computer say nothing about a phone.
const app = await realApp({ built: DIST, args: ['--disable-gpu', '--disable-software-rasterizer'] });
const boss = await app.open(OWNER, { manager: true });
const ola = await app.open('Ola Reed', { vp: 'phone' });
const sam = await app.open('Sam Ortiz', { manager: true });
const up = (p) => p.locator('.fm').count();
const playing = (p) => p.evaluate(() => (window.__film?.state.mode === 'play' && window.__film.state.time > 0 ? window.__film.state.time : 0));
const plays = (p, ms) => until(() => playing(p), ms);
const close = async (p) => {
  await p.keyboard.press('Escape');
  await until(async () => !(await up(p)));
};
const box = boss.locator('.ctl-film');
const openControls = async () => {
  await boss.locator('.me-chip').first().click();
  await boss.locator('button:text-is("Controls")').first().click();
  await boss.locator('.controls-page [data-page=launch]').click(); // the card on top, or its row
  await boss.waitForTimeout(420); // a tap in a page's first 350 ms doesn't count
  await box.scrollIntoViewIfNeeded();
};
const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/emu-film-${name}.png` });
const press = async (what = /^Play it/) => {
  // Still asking, after a press that didn't go through.
  if (!(await box.locator('.cs-reset-box').count())) await box.locator('button', { hasText: /for everyone…/ }).click();
  await box.locator('.cs-reset-box .btn.primary', { hasText: what }).click();
  return Date.now();
};

// ---------- the site is live, its rules aren't yet ----------
await boss.go('today');
await ola.go('chat');
await sam.go('tasks');
await setRules(BEFORE);
await openControls();
const was = await controls();
await press();
ok(await until(() => box.locator('[role=status]').innerText().then((t) => /didn’t play for anyone.*Try again/.test(t), () => false)), 'rules not in yet: the box says it didn’t go through, and to try again');
await sleep(1500);
eq(await controls(), was, '…nothing was saved');
eq([await up(boss), await up(ola), await up(sam)], [0, 0, 0], '…and it played nowhere, not here either');
await setRules(RULES);

// ---------- two people open, one typing ----------
await ola.locator('.c4-row-main', { hasText: 'general' }).first().click();
const words = 'Bringing the spare battery tomorrow';
const input = ola.locator('textarea').last();
await input.waitFor();
await sleep(1500);
await ola.evaluate(() => {
  const list = [...document.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 300 && /auto|scroll/.test(getComputedStyle(x).overflowY) && x.textContent.includes('Message 39'));
  list.scrollTop -= 400;
});
await sleep(500);
await input.fill(words);
await input.evaluate((el) => el.setSelectionRange(9, 12));
const place = () => ola.evaluate(() => [document.activeElement.tagName, document.activeElement.selectionStart, document.activeElement.selectionEnd, ...[...document.querySelectorAll('*')].filter((x) => x.scrollTop > 0 && !x.closest('.fm')).map((x) => `${x.className}:${Math.round(x.scrollTop)}`)]);
await sleep(500);
const before = await place();
await shot(ola, 'typing-before');
const t0 = await press();
const covered = Promise.all([ola, sam, boss].map(async (p) => ((await until(() => up(p), 15000)) ? Date.now() - t0 : null)));
const [a, b, c] = await Promise.all([ola, sam, boss].map(async (p) => ((await plays(p, 15000)) ? Date.now() - t0 : null)));
console.log(`  from the press until it’s over the app: ${(await covered).join(' ms, ')} ms`);
console.log(`  from the press to the picture: ${a} ms, ${b} ms, the owner’s ${c} ms`);
ok(a !== null && a < 2000, 'typing in a chat: it plays within 2 seconds');
ok(b !== null && b < 2000, 'on another page: within 2 seconds');
ok(c !== null, 'the owner’s own device too');
const film = (await controls()).film;
ok(Number.isInteger(film?.at) && Math.abs(film.at - t0) < 5000 && film.by === OWNER, 'the switch: when, and who');
eq((await controls()).off, ['dms'], 'the other switches are as they were');
await ola.keyboard.type('zzz');
ok(await until(async () => (await seenOf('Ola Reed')) === film.at, 5000), 'marked on the account when it starts, not when it ends');
await close(ola);
eq(await input.inputValue(), words, 'closed: the words are all there, and nothing typed at the film is');
eq(await place(), before, '…the cursor and the scroll too');
await shot(ola, 'typing-after');
await close(sam);
await close(boss);
ok(await box.isVisible(), 'the owner is back in Controls');
eq(/Played for everyone just now/.test(await box.innerText()), true, 'the box says when');

// ---------- opened later: once ----------
const rory = await app.open('Rory Vale', { vp: 'phone' });
// (evaluate, not a locator: real-app.mjs closes that card before any of those.)
ok(await until(() => rory.evaluate(() => !!document.querySelector('.lp-gate')), 20000), 'opened later, with Pick your look still to do…');
await sleep(1500);
eq(await rory.evaluate(() => !!document.querySelector('.fm')), false, '…it waits for that');
await rory.evaluate(() => [...document.querySelectorAll('.lp-gate button')].filter((b) => /^Keep /.test(b.textContent)).at(-1).click());
ok(!!(await plays(rory, 10000)), '…and then it plays');
await close(rory);
ok(await until(async () => (await seenOf('Rory Vale')) === film.at, 6000), '…and it’s on the account');
await rory.reload();
await rory.locator('.app').waitFor();
await sleep(4000);
eq(await up(rory), 0, 'opened again: not again');
// Another device of theirs: nothing on it, but the account knows.
const older = film.at - 2 * 60000;
const forget = async (p) => {
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('film-seen')).forEach((k) => localStorage.removeItem(k)));
  await p.reload();
  await p.locator('.app').waitFor();
};
await db.doc('settings/controls').update({ film: { at: older, by: OWNER } });
await db.doc(`chatReads/${idOf('Rory Vale')}`).update({ 'seen.film': older });
await forget(rory);
await sleep(4000);
eq(await up(rory), 0, 'their other device: the account says they’ve seen it');
// Two weeks.
await db.doc(`chatReads/${idOf('Rory Vale')}`).update({ 'seen.film': 1 });
await db.doc('settings/controls').update({ film: { at: Date.now() - 14 * DAY - 60000, by: OWNER } });
await forget(rory);
await sleep(4000);
eq(await up(rory), 0, 'first opened more than 14 days later: no');
await db.doc('settings/controls').update({ film: { at: Date.now() - 13 * DAY, by: OWNER } });
ok(!!(await plays(rory, 10000)), '13 days later: yes');
await close(rory);
// A device whose clock is 20 days ahead, a day after the press.
await rory.addInitScript(() => {
  const Real = Date;
  const ahead = 20 * 86400000 * (localStorage.getItem('clock-ahead') ? 1 : 0);
  window.Date = class extends Real {
    constructor(...a) {
      super(...(a.length ? a : [Real.now() + ahead]));
    }
    static now() {
      return Real.now() + ahead;
    }
  };
});
await db.doc(`chatReads/${idOf('Rory Vale')}`).update({ 'seen.film': 1 });
await db.doc('settings/controls').update({ film: { at: Date.now() - DAY, by: OWNER } });
await rory.route('**/version.json*', (r) => r.abort());
await rory.evaluate(() => localStorage.setItem('clock-ahead', '1'));
await forget(rory);
await sleep(3000);
eq(await up(rory), 0, 'a clock 20 days ahead, and our own site not reached yet: it can’t know');
await rory.unroute('**/version.json*');
await rory.evaluate(() => window.dispatchEvent(new Event('online')));
ok(!!(await plays(rory, 10000)), '…once the site says what time it is: it plays');
await close(rory);
await rory.evaluate(() => localStorage.removeItem('clock-ahead'));

// ---------- without 4.0 ----------
await db.doc('settings/controls').update({ v4Live: false, film: { at: Date.now(), by: OWNER } });
await rory.reload();
await rory.locator('.app').waitFor();
await sleep(4000);
eq(await up(rory), 0, 'without 4.0: nothing');
eq(await box.locator('button', { hasText: /for everyone…/ }).isDisabled(), true, 'the press is off until 4.0 is live');
ok(/Launch 4.0 for everyone first/.test(await box.innerText()), '…and says why');
if (await up(boss)) await close(boss); // the owner always has 4.0
await db.doc('settings/controls').update({ v4Live: true, film });

// ---------- the update screen, and a device put away ----------
await sleep(1000);
for (const p of [ola, sam, boss, rory]) if (await up(p)) await close(p);
const found = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('update-found', { detail: { version: 'other', code: 'other', plain: true } })));
const updateUp = (p) => p.evaluate(() => [...document.querySelectorAll('button')].some((x) => /^(Update|Refresh)/.test(x.textContent.trim()) && x.getBoundingClientRect().width > 0));
await sam.evaluate(() => {
  let hidden = true;
  Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
  Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible'), configurable: true });
  window.__back = () => {
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
  };
});
await found(rory);
ok(await until(() => updateUp(rory), 5000), '(an update screen is up)');
await press(/^Play it again/);
ok(!!(await plays(ola, 10000)), 'played again: once more for someone who had seen it');
eq((await controls()).film.at > film.at, true, '…a newer press');
await found(ola);
await sleep(700);
eq([await up(ola), await updateUp(ola)], [1, false], 'an update in the middle waits');
eq([await up(rory), await up(sam)], [0, 0], 'not over the update screen, and not on a device put away');
await sam.evaluate(() => window.__back());
const from = await plays(sam, 5000);
ok(from > 0 && from < 1.5, 'back: from the start');
await close(sam);
await close(ola);
ok(await until(() => updateUp(ola), 3000), '…then the update screen comes');

// ---------- stop showing it ----------
if (await until(() => up(boss), 3000)) await close(boss);
await box.locator('button', { hasText: 'Stop showing it' }).click();
ok(await until(async () => (await controls()).film.at === 0), 'Stop showing it: off');
const kim = await app.open('Kim Vale');
await kim.locator('.app').waitFor();
await sleep(5000);
eq(await up(kim), 0, 'someone who hasn’t seen it doesn’t any more');
for (const [name, p] of Object.entries({ boss, ola, sam, rory, kim })) eq(p.errors, [], `${name}: no errors`);

// ---------- the rules by themselves ----------
const uid = async (p) => p.evaluate(() => window.__uid);
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const token = (id) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: id, user_id: id, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: 0, exp: 4e9, auth_time: 0, firebase: { sign_in_provider: 'password', identities: {} } })}.`;
const val = (v) =>
  typeof v === 'string' ? { stringValue: v }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : v === null ? { nullValue: null }
  : Array.isArray(v) ? { arrayValue: { values: v.map(val) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x)])) } };
// Only the fields named are written, as the app's own saves do.
const write = async (id, data) => {
  const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join('&');
  const res = await fetch(`http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/settings/controls?${mask}`, { method: 'PATCH', headers: { authorization: `Bearer ${token(id)}`, 'content-type': 'application/json' }, body: JSON.stringify({ fields: val(data).mapValue.fields }) });
  return res.status;
};
const [owner, manager, member] = await Promise.all([uid(boss), uid(sam), uid(ola)]);
const f = { at: 1767571200000, by: OWNER };
eq(await write(owner, { film: f, by: OWNER, updatedAt: 2 }), 200, 'the owner can press');
eq(await write(owner, { film: { at: 0, by: OWNER }, by: OWNER, updatedAt: 3 }), 200, '…stop');
eq(await write(owner, { film: { ...f, at: f.at + 1 }, by: OWNER, updatedAt: 4 }), 200, '…and play again');
eq([await write(manager, { film: f }), await write(member, { film: f })], [403, 403], 'a manager and a member can’t');
const bad = { 'an extra key': { ...f, x: 1 }, 'only at': { at: 1 }, 'only by': { by: OWNER }, 'at as text': { at: '1', by: OWNER }, 'at with a fraction': { at: 1.5, by: OWNER }, 'by as a number': { at: 1, by: 1 }, 'at as null': { at: null, by: OWNER }, text: 'now', 'a number': 1, 'a list': [1], nothing: null };
for (const [what, film] of Object.entries(bad)) eq(await write(owner, { film }), 403, `refused: ${what}`);
const others = { off: ['polls'], tabsOff: ['scout'], channelsOff: ['parts'], labLog: 'required', applyToMe: true, checkinPopup: true, v4Live: false, v4LiveAt: 5 };
for (const [k, v] of Object.entries(others)) eq(await write(owner, { [k]: v, by: OWNER, updatedAt: 6 }), 200, `with film set, ${k} still saves`);
eq((await controls()).film, { ...f, at: f.at + 1 }, 'saves from today’s app, which doesn’t know film, leave it alone');

await app.close();
rmSync(DIST, { recursive: true, force: true });
done();
process.exit();
