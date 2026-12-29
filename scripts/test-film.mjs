// Who sees the film, and when (src/film/rules.js): once per person after the
// owner's press, not without 4.0, not after two weeks, never over what has to
// come first. Also what's around it: the seen record, the step in the
// browser's history, and the games and music under it (src/cover.js).
// Run: node scripts/test-film.mjs
import { readFileSync } from 'node:fs';
import { FIRST_MINUTE, SHOW_FOR, filmDue, filmOf, filmWaits, nextAt, stopped } from '../src/film/rules.js';
import { backStep } from '../src/film/backStep.js';
import { LONGEST_WAIT, ONE_ROUND, appCovered, cantWait, coverApp, holdCover } from '../src/cover.js';
import * as S from '../src/seen.js';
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
  const step = backStep(h);
  h.on(() => step.popped());
  step.open(() => closed++);
  eq([h.at, h.state.film], [1, true], 'open: one step added');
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
  eq([closed, h.at, h.state.film], [1, 1, true], 'opened again before the step back landed: still open');
  h.back();
  h.land();
  eq([closed, h.at], [2, 0], '…and back closes it');
}
{
  const h = browser();
  h.pushState({ petCity: true });
  let closed = 0;
  const step = backStep(h);
  h.on(() => step.popped());
  step.open(() => closed++);
  eq(h.state, { petCity: true, film: true }, 'on a page with a step of its own: both are there');
  h.back();
  h.land();
  eq([closed, h.state], [1, { petCity: true }], '…and back only closes the film');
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
