// Who sees the film, and when (src/film/rules.js): once per person after the
// owner's press, not without 4.0, not after two weeks, never over what has to
// come first. Also what's around it: the seen record, the step in the
// browser's history, and the games and music under it (src/cover.js).
// Run: node scripts/test-film.mjs
import { readFileSync } from 'node:fs';
import { FIRST_MINUTE, SHOW_FOR, filmDue, filmOf, filmWaits, nextAt, stopped } from '../src/film/rules.js';
import { backStep } from '../src/film/backStep.js';
import { gearPts, meshed } from '../src/film/gears.js';
import { LOCK, PARTS_LOCKING, RT, SHELLS, T } from '../src/film/times.js';
import { LONGEST_WAIT, ONE_ROUND, appCovered, cantWait, coverApp, holdCover, inputGuard, waitForPicker } from '../src/cover.js';
import * as S from '../src/seen.js';
import { clockFixes, onClockFixed, serverNow, setServerSkew, siteTime } from '../src/serverTime.js';
import { makeControls } from '../src/controls.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const DAY = 86400000;
const NOW = Date.parse('2027-01-04T20:00:00Z');
const film = { at: NOW, by: 'Asher Mosseri' };

// ---- the switch ----
eq(filmOf({ film }), film, 'pressed');
eq([undefined, null, {}, { film: null }, { film: [] }, { film: 5 }, { film: { at: '1' } }, { film: { at: 1.5 } }, { film: { at: -1 } }].map(filmOf), Array(9).fill(null), 'never pressed, or junk: nothing');
eq(filmOf({ film: stopped('Asher Mosseri') }), null, 'stopped: nothing');
eq(nextAt(null, NOW + 0.5), NOW + 1, 'a press is a whole number (the rules want an int)');
eq(nextAt(film, NOW - 5000), NOW + 1, 'played again from a computer with a slow clock: still newer than the last one');
eq(nextAt(film, NOW + DAY), NOW + DAY, 'played again a day later');

// ---- who sees it ----
const me = { film, four: true, preview: false, known: true, here: 0, account: 0, now: NOW + 1000 };
eq(filmDue(me), true, 'pressed a second ago: plays');
eq(filmDue({ ...me, film: null }), false, 'not pressed');
eq(filmDue({ ...me, four: false }), false, 'without 4.0: never');
eq(filmDue({ ...me, preview: true }), false, 'the owner looking as someone else: no');
eq(filmDue({ ...me, known: false }), false, 'what this person has seen isn’t in yet: wait');
eq(filmDue({ ...me, here: NOW }), false, 'seen on this device');
eq(filmDue({ ...me, now: NOW + DAY }), true, 'opened the app a day later: plays');
eq(filmDue({ ...me, account: NOW, now: NOW + DAY }), false, 'seen on another device: not again');
eq(filmDue({ ...me, account: NOW, now: NOW + FIRST_MINUTE - 1 }), true, 'two devices open at the press: both play');
eq(filmDue({ ...me, here: NOW, account: NOW, now: NOW + 5000 }), false, '…once each');
eq(filmDue({ ...me, now: NOW + SHOW_FOR }), true, '14 days later: still');
eq(filmDue({ ...me, now: NOW + SHOW_FOR + 1 }), false, 'more than 14 days later: no');
eq(SHOW_FOR, 14 * DAY, '…14 days');
eq(filmDue({ ...me, now: NOW - 3600000 }), true, 'a device whose clock is an hour behind still plays it');
eq(filmDue({ ...me, film: { at: NOW + DAY, by: 'x' }, here: NOW, account: NOW, now: NOW + DAY + 1 }), true, 'played again for everyone: once more');

// ---- what comes first ----
const free = { gate: null, flow: false, tour: false, update: false, splash: false, hidden: false, busy: false };
eq(filmWaits(free), '', 'nothing in the way');
for (const [k, why] of [['flow', 'the first open'], ['tour', 'the tour'], ['update', 'the update screen'], ['splash', 'the loading screen'], ['hidden', 'the app put away'], ['busy', 'a game that can’t be paused']]) eq(filmWaits({ ...free, [k]: true }), k, `waits for ${why}`);
for (const gate of ['reset', 'welcome', 'hello', 'look', 'notify', 'locate', 'whatsnew']) eq(filmWaits({ ...free, gate }), 'gate', `waits for the ${gate} card`);
for (const gate of ['opened', 'checkin', 'poll', 'lablog', 'location', 'season']) eq(filmWaits({ ...free, gate }), '', `covers the ${gate} card, which is there again after`);

// ---- remembered on the account ----
eq(S.cleanSeen({ film: NOW }), { film: NOW }, 'seen: kept on the account');
eq(S.cleanSeen({ film: 'x' }), {}, '…a broken one isn’t');
eq(S.mergeSeen({ film: NOW }, { film: NOW + 5 }).film, NOW + 5, '…the newest from either');
eq(S.deviceSeen({ film: NOW }), { film: NOW }, '…this device’s');
eq(S.seenPatch({ film: NOW }, {}), { film: NOW }, '…sent when the account hasn’t got it');
eq(S.seenPatch({ film: NOW }, { film: NOW }), null, '…once');
eq(S.seenPatch({ film: NOW }, { film: NOW + 5 }), null, '…and never put back');

// ---- the phone's own back ----
const browser = () => {
  const stack = [null];
  let at = 0;
  let heard = () => {};
  const h = {
    get state() {
      return stack[at];
    },
    pushState(s) {
      stack.splice(at + 1, stack.length, s);
      at++;
    },
    later: [],
    back() {
      h.later.push(() => {
        at--;
        heard();
      });
    },
    land() {
      while (h.later.length) h.later.shift()();
    },
    get at() {
      return at;
    },
    on: (f) => (heard = f),
  };
  return h;
};
{
  const h = browser();
  let closed = 0;
  const step = backStep(h, 7);
  h.on(() => step.popped());
  step.open(() => closed++);
  eq([h.at, h.state.film], [1, 7], 'open: one step added');
  h.back();
  h.land();
  eq([closed, h.at], [1, 0], 'back: closes, and the app is where it was');
  step.close();
  h.land();
  eq([closed, h.at], [1, 0], '…with nothing left over');
  step.open(() => closed++);
  step.close();
  h.land();
  eq([closed, h.at], [1, 0], 'closed by its button: the step is taken out again, once');
  step.open(() => closed++);
  step.close();
  step.open(() => closed++); // React runs effects twice in dev
  h.land();
  eq([closed, h.at, h.state.film], [1, 1, 7], 'opened again before the step back landed: still open');
  h.back();
  h.land();
  eq([closed, h.at], [2, 0], '…and back closes it');
}
{
  const h = browser();
  h.pushState({ petCity: true });
  let closed = 0;
  const step = backStep(h, 7);
  h.on(() => step.popped());
  step.open(() => closed++);
  eq(h.state, { petCity: true, film: 7 }, 'on a page with a step of its own: both are there');
  h.back();
  h.land();
  eq([closed, h.state], [1, { petCity: true }], '…and back only closes the film');
}
{
  // Reloaded while it was up: the old step is on the app's own entry.
  const h = browser();
  backStep(h, 1).open(() => {});
  const step = backStep(h, 2);
  h.on(() => step.popped());
  const at = h.at;
  step.open(() => {});
  eq(h.at, at + 1, 'a step left from before a reload isn’t taken for its own: it adds one');
  step.close();
  h.land();
  eq(h.at, at, '…and goes back only over that one');
}

// ---- what's under it ----
{
  const win = new EventTarget();
  let blurs = 0;
  win.addEventListener('blur', () => blurs++);
  const a = coverApp(win);
  const b = coverApp(win);
  eq([appCovered(), blurs], [true, 1], 'covered: the games are told once, as if the window lost focus');
  a();
  a();
  eq(appCovered(), true, 'one of two gone: still covered');
  b();
  eq(appCovered(), false, 'both gone');
  const go = holdCover(NOW);
  eq([cantWait(NOW + 1), cantWait(NOW + LONGEST_WAIT)], [true, false], 'a game that can’t be paused is waited for, but not for good');
  go();
  eq(cantWait(NOW + 1), false, '…until it’s over');
  const round = holdCover(NOW, ONE_ROUND);
  eq([cantWait(NOW + 1), cantWait(NOW + ONE_ROUND)], [true, false], 'a round in a chat: a minute at most');
  round();
}

// ---- keys and taps under it ----
{
  const win = new EventTarget();
  const press = (type, more) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), more));
  const el = { isConnected: true };
  const keys = [];
  const taps = [];
  const guard = inputGuard(win);
  // A page that loaded later, listening first thing on the window like the pet games do.
  const heard = [];
  for (const t of ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'touchstart', 'touchend', 'click', 'wheel']) win.addEventListener(t, (e) => heard.push(`${t} ${e.code || e.pointerId || ''}`.trim()), true);
  const all = () => heard.splice(0);
  press('keydown', { code: 'Space' });
  press('keyup', { code: 'Space' });
  press('click');
  eq(all(), ['keydown Space', 'keyup Space', 'click'], 'nothing up: every key and tap goes through');

  press('keydown', { code: 'ArrowLeft' }); // held as it opens
  all();
  let open = guard({ el, onKey: (e) => keys.push(`${e.type} ${e.code}`), onTap: () => taps.push(1) });
  press('keydown', { code: 'ArrowLeft', repeat: true });
  press('keydown', { code: 'Space' });
  press('keypress', { code: 'Space' });
  press('keyup', { code: 'Space' });
  press('pointerdown', { pointerId: 1 });
  press('mousedown');
  press('pointerup', { pointerId: 1 });
  press('click');
  press('wheel');
  eq(all(), [], 'up: a game under it hears no key, tap or scroll');
  eq([keys, taps.length], [['keydown ArrowLeft', 'keydown Space', 'keypress Space', 'keyup Space'], 1], '…and what’s over it hears them');
  press('keyup', { code: 'ArrowLeft' });
  eq(all(), ['keyup ArrowLeft'], 'a key held since before: the game hears it let go, or it would be stuck');
  press('pointerup', { pointerId: 9 });
  eq(all(), ['pointerup 9'], '…and a finger the same');

  press('keydown', { code: 'Escape' });
  open();
  const again = Object.assign(new Event('keydown', { cancelable: true }), { code: 'Escape', repeat: true });
  win.dispatchEvent(again);
  press('keyup', { code: 'Escape' });
  eq([all(), again.defaultPrevented], [[], true], 'the key that closed it, still held: the app under it never hears it');
  press('keydown', { code: 'Escape' });
  press('keyup', { code: 'Escape' });
  eq(all(), ['keydown Escape', 'keyup Escape'], '…and the next press is the app’s');
  open = guard({ el });
  press('keydown', { code: 'KeyA' });
  open();
  press('keydown', { code: 'KeyA' }); // its keyup got lost (another window)
  press('keyup', { code: 'KeyA' });
  eq(all(), ['keydown KeyA', 'keyup KeyA'], 'a lost keyup blocks nothing');

  const first = guard({ el });
  const second = guard({ el });
  first();
  press('keydown', { code: 'KeyB' });
  eq(all(), [], 'closed and opened at once: the old one closing doesn’t open the new one');
  second();
  second();
  press('keyup', { code: 'KeyB' });
  const broken = { isConnected: true };
  guard({ el: broken });
  broken.isConnected = false; // gone without a word
  press('keydown', { code: 'KeyC' });
  eq(all(), ['keydown KeyC'], 'its page is gone: nothing stays blocked');
}
{
  // The camera, or a file picker.
  const win = new EventTarget();
  waitForPicker(win);
  const at = (type, target) => {
    const e = new Event(type);
    Object.defineProperty(e, 'target', { value: target });
    win.dispatchEvent(e);
  };
  const input = { type: 'file' };
  at('click', { type: 'button' });
  eq(cantWait(), false, 'a tap on anything else: no wait');
  at('click', input);
  eq(cantWait(), true, 'taking a photo: it waits');
  at('change', { type: 'text' });
  eq(cantWait(), true, '…until it’s taken');
  at('change', input);
  eq(cantWait(), false, 'taken');
  at('click', input);
  at('click', input);
  at('cancel', input);
  eq(cantWait(), false, 'or not');
}

// ---- a clock that's wrong ----
{
  let told = 0;
  const off = onClockFixed(() => told++);
  const real = Date.now();
  siteTime(new Date(real + 40000).toUTCString());
  eq([Math.abs(serverNow() - Date.now()) < 5, told, clockFixes()], [true, 0, 0], 'a clock 40 seconds off is left alone: a whole second isn’t exact enough to fix it');
  siteTime(null);
  siteTime('junk');
  eq([Math.abs(serverNow() - Date.now()) < 5, told], [true, 0], 'no time, or junk: nothing');
  siteTime(new Date(real - 20 * DAY).toUTCString());
  ok(Math.abs(serverNow() - (real - 20 * DAY)) < 2000, 'a clock 20 days ahead: our own site’s time is used');
  eq([told, clockFixes()], [1, 1], '…and whoever asked hears about it');
  const late = { ...me, film: { at: real - 21 * DAY, by: '' } };
  eq([filmDue({ ...late, now: Date.now() }), filmDue({ ...late, now: serverNow() })], [false, true], '…so a press from yesterday still plays');
  siteTime(new Date(real).toUTCString());
  ok(Math.abs(serverNow() - Date.now()) < 2000, 'someone set the clock right: back to it');
  siteTime(new Date(real - 8 * 3600000).toUTCString(), real - 8 * 3600000);
  ok(Math.abs(serverNow() - Date.now()) < 2000, 'an answer from before the device slept, read after it: not the time now');
  siteTime(new Date(real - 8 * 3600000).toUTCString(), Date.now() - 900);
  ok(Math.abs(serverNow() - (real - 8 * 3600000)) < 2000, 'one that came right back is used');
  siteTime(new Date(real).toUTCString(), Date.now());
  setServerSkew(Date.now() + 5000, Date.now());
  siteTime(new Date(real - 20 * DAY).toUTCString());
  ok(Math.abs(serverNow() - Date.now() - 5000) < 50, 'a timed answer from the server always wins');
  off();
}

// ---- the countdown's gears ----
{
  const [na, nb] = [24, 12];
  const [A, B] = [gearPts(na), gearPts(nb)];
  const put = (G, r, x, y) => G.map(([a, b]) => [a * Math.cos(r) - b * Math.sin(r) + x, a * Math.sin(r) + b * Math.cos(r) + y]);
  const inside = ([x, y], G) => G.reduce((c, [ax, ay], i) => {
    const [bx, by] = G.at(i - 1);
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c;
  }, false);
  const near = (p, G) => Math.min(...G.map(([ax, ay], i) => {
    const [bx, by] = G.at(i - 1);
    const k = Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    return Math.hypot(p[0] - ax - k * (bx - ax), p[1] - ay - k * (by - ay));
  }));
  let crossed = 0;
  let widest = 0;
  for (const dir of [-0.3, -1.05, 2.8, 2.09]) for (let s = 0; s <= 40; s++) {
    const rot = ((s / 40) * T.n * 2 * Math.PI) / na;
    const [x, y] = [Math.cos(dir), Math.sin(dir)].map((v) => (v * (na + nb)) / 2);
    const [a, b] = [put(A, rot, 0, 0), put(B, meshed(na, nb, rot, dir), x, y)];
    const [atA, atB] = [b.filter(([u, v]) => Math.hypot(u, v) < na / 2 + 1.6), a.filter(([u, v]) => Math.hypot(u - x, v - y) < nb / 2 + 1.6)];
    crossed += atA.filter((p) => inside(p, a)).length + atB.filter((p) => inside(p, b)).length;
    widest = Math.max(widest, Math.min(...atA.map((p) => near(p, a))));
  }
  eq(crossed, 0, 'no tooth is ever inside the other gear, all through the countdown');
  ok(widest < 0.2, `…and they stay close enough to drive each other (${widest.toFixed(2)} of a tooth size)`);
}

// ---- its times ----
{
  ok(RT.whole > T.lines && RT.whole < LOCK(0), 'every line is in place before the first piece turns solid');
  ok(LOCK(PARTS_LOCKING - 1) < RT.power && RT.power < T.hush, 'the last piece is in before the power comes on');
  eq([T.lines + 4 * T.each, T.hush < T.slam, SHELLS.every(([t]) => t > T.slam && t < T.soon)], [T.hush, true, true], 'four lines, a silence, the headline, then the fireworks');
}

// ---- nobody without 4.0 ----
{
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const doc = { film };
  eq(filmDue({ ...me, four: makeControls(doc, false, [], false).v4 }), false, 'pressed, 4.0 not on for them: nothing');
  const ws = read('src/components/Workspace.jsx');
  eq(/useFilm\(\{[\s\S]{0,400}\bfour,/.test(ws), true, 'Workspace: asks with the 4.0 gate');
  ok(!/from '\.\.\/film\/(Film|engine|score|robot3d|times)/.test(ws) && !/from '\.\/(Film|engine|score|robot3d|times)/.test(read('src/film/useFilm.jsx')), 'the film itself isn’t in the app’s first load');
  for (const f of ['src/changelog.js', 'src/updateNow.js', 'src/components/Help.jsx', 'src/help/topics.js', 'src/tour/chapters.js', 'src/tour/steps.js']) eq(/launch film|settings\/controls\.film|film\//i.test(read(f)), false, `${f}: nothing about it`);
}

done();
