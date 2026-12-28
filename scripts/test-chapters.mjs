// 4.0's tour in parts (src/tour/chapters.js): about four stops at the start,
// the whole thing in chapters by page (only from Help), one small tip the
// first time a page is opened, and nothing owner-only or about the coin reset
// in any of it. Run: node scripts/test-chapters.mjs
import { CHANGELOG } from '../src/changelog.js';
import { readFileSync, readdirSync } from 'node:fs';
import * as C from '../src/tour/chapters.js';
import { overlaps, stepProblems, tourSteps } from '../src/tour/steps.js';

let pass = 0;
let fail = 0;
const eq = (got, want, what) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else {
    fail++;
    console.log(`FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const ids = (list) => list.map((s) => s.id);
const v4 = CHANGELOG.find((v) => v.version === '4.0.0');
const all = C.cleanTour(v4, tourSteps(v4.tour, { four: true, gate: v4.gate }));

// ---- the start ----
eq(ids(C.startSteps(v4, all)), ['today', 'tasks-mine', 'chat-list', 'arcade'], 'four stops for the biggest changes');
eq(ids(C.startSteps(v4, all.filter((s) => s.id !== 'arcade'))), ['today', 'tasks-mine', 'chat-list', 'lablog-page'], 'one turned off: the next biggest takes its place');
eq(ids(C.startSteps({ version: '4.1.0' }, all.slice(0, 7))), ids(all.slice(0, 7)), 'another version’s tour starts whole, as before');
eq(ids(C.startSteps({ ...v4, start: ['goals', 'pets'] }, all)), ['goals', 'pets'], 'a version can name its own');

// ---- chapters ----
const ch = C.chaptersOf(all);
eq(ch.map((c) => c.label), ['Today', 'Tasks', 'Chat', 'Shifts', 'More'], 'by page');
eq(ch.reduce((n, c) => n + c.steps.length, 0), all.length, 'every stop is in one chapter');
eq(ids(ch[2].steps), ['chat-list', 'chat-swipe', 'chat-notify'], 'Chat');
eq(ids(ch[3].steps), ['auto-shifts', 'lablog-page'], 'Shifts has the Lab log');
eq(C.chaptersOf(all.filter((s) => !s.view.startsWith('chat'))).map((c) => c.label), ['Today', 'Tasks', 'Shifts', 'More'], 'an empty chapter isn’t listed');

// ---- words ----
eq(all.flatMap(stepProblems), [], 'every stop is still well formed');
const words = JSON.stringify(all);
eq(/start(s)? at 100|coin season|fresh coin|reset/i.test(words), false, 'nothing about the coin reset');
eq(/Shutdown|\bControls\b|Launch 4\.0|\bUsage\b|\bAds\b|Reverse/.test(words + JSON.stringify(C.TIPS)), false, 'nothing about the owner’s tools');
eq(/start(s)? here|starts at/i.test(readFileSync(new URL('../src/tour/TourPreviews.jsx', import.meta.url), 'utf8')), false, 'nor in the pictures');

// ---- one tip per page ----
const pages = Object.keys(C.TIPS);
eq(['today', 'tasks', 'chat', 'shifts', 'lablog', 'arcade', 'market', 'judging', 'outreach', 'runs', 'scout'].filter((p) => !pages.includes(p)), [], 'each page has one');
eq(Object.values(C.TIPS).flat().filter((id) => !v4.tour.some((s) => s.id === id)), [], 'every tip is a real stop');
const T0 = 1000;
eq(ids(C.tipsFor('tasks', all, { start: T0 })), ['quick-add', 'task-circle'], 'Tasks: the first of these that’s on screen');
eq(C.tipsFor('tasks', all, {}), [], 'nobody gets tips before their first open is done (or if they finished the old long tour)');
eq(C.tipsFor('tasks', all, { start: T0, tasks: T0 + 5 }), [], 'seen: not again');
eq(C.tipsFor('tasks', all, { start: T0 + 9, tasks: T0 + 5 }).length, 2, '“Show the page tips again” starts them over');
eq(C.tipsFor('roster', all, { start: T0 }), [], 'a page without one');
eq(ids(C.tipsFor('arcade', all.filter((s) => s.id !== 'jackpot'), { start: T0 })).includes('jackpot'), false, 'a feature that’s off never has a tip');
eq(C.START_IDS.filter((id) => Object.values(C.TIPS).flat().includes(id) && C.START_IDS.indexOf(id) < C.START_MAX), [], 'a tip never repeats a stop from the start');

// ---- where a tip goes ----
const screen = { top: 47, left: 0, w: 390, h: 700 };
const card = { w: 300, h: 120 };
const at = (target, blocks = []) => C.tipPlace(target, card, screen, blocks);
const low = { top: 640, left: 20, width: 350, height: 60 };
const high = { top: 60, left: 20, width: 350, height: 60 };
for (const [name, r] of [['low', low], ['high', high], ['small', { top: 300, left: 340, width: 40, height: 40 }]]) {
  const p = at(r);
  eq(!!p && !overlaps({ ...p, width: p.width, height: card.h }, r), true, `${name}: next to it, never over it`);
}
eq(at({ top: 40, left: 0, width: 390, height: 720 }), null, 'something as big as the screen: no room beside it, so no tip');
eq(at({ top: 800, left: 0, width: 390, height: 50 }), null, 'off the screen: no tip');
eq(at(high, [{ top: 150, left: 20, width: 350, height: 44 }]), null, 'it would land on a box you type in: no tip');

// ---- never over something that's open ----
// Every kind of pop-up in the app is one PageTip.jsx waits for. A new kind of
// role, or a new small menu in chat, has to be added there.
{
  const root = new URL('../src/', import.meta.url);
  const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.jsx'));
  const all = files.map((f) => readFileSync(new URL(f, root), 'utf8')).join('\n');
  const busy = /const BUSY = \[([\s\S]*?)\]\.join/.exec(readFileSync(new URL('tour/PageTip.jsx', root), 'utf8'))?.[1] || '';
  const roles = [...new Set([...all.matchAll(/role="(dialog|alertdialog|menu|listbox)"/g)].map((m) => m[1]))].sort();
  eq(roles.filter((r) => !busy.includes(`[role="${r}"]`)), [], `a tip waits for every ${roles.join(', ')}`);
  const loose = ['composer-more', 'suggest', 'emoji-picker', 'gif-picker', 'picker-scrim', 'floating-picker', 'offline-tag-note', 'photo-viewer'];
  eq(loose.filter((c) => !new RegExp(`["\`' ]${c}\\b`).test(all)), [], 'the ones without a role are still called that');
  eq(loose.filter((c) => !busy.includes(`.${c}`)), [], '…and a tip waits for them');
}

// ---- the count never wraps ----
eq(C.dotsOrBar(4), 'dots', 'a few stops: dots');
eq(C.dotsOrBar(24), 'bar', 'many: one bar');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
