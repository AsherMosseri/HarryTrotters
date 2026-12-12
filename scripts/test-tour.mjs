// What's new tours (src/tour/steps.js): which steps someone gets (the 4.0
// gate, Controls features, screens they can't open, owner tools), their
// order, moving through them when some are skipped, the step dots, which
// version's tour to offer after an update (with versionGate.js seen
// tracking), where the card goes, and that the 4.0 tour in src/changelog.js
// is well formed. Run: node scripts/test-tour.mjs
import * as T from '../src/tour/steps.js';
import { CHANGELOG } from '../src/changelog.js';
import { newSince, visibleLog } from '../src/versionGate.js';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ids = (steps) => steps.map((s) => s.id);

const step = (id, extra = {}) => ({ id, view: 'today', target: id, title: 'A thing', text: 'One line.', ...extra });
const tour = [
  step('a'),
  step('b', { feature: 'coins' }),
  step('c', { feature: ['coins', 'goals'] }),
  step('d', { gate: 'v4' }),
  step('e', { view: 'market:candy' }),
  step('f', { view: 'chat:arcade' }),
];

// ---------- skip rules ----------
eq(ids(T.tourSteps(tour, { four: true })), ['a', 'b', 'c', 'd', 'e', 'f'], 'everything on: every step, in order');
eq(ids(T.tourSteps(tour, { four: false })), ['a', 'b', 'c', 'e', 'f'], 'no 4.0: the gated step is left out');
eq(ids(T.tourSteps(tour, { four: false, gate: 'v4' })), [], 'no 4.0 and a gated version: nothing');
eq(ids(T.tourSteps(tour, { four: true, gate: 'v4' })).length, 6, '4.0 and a gated version: all of it');
eq(ids(T.tourSteps(tour, { four: true, gate: 'v5' })), [], 'an unknown gate is never on');
const off = (list) => (id) => !list.includes(id);
eq(ids(T.tourSteps(tour, { four: true, isOn: off(['coins']) })), ['a', 'd', 'e', 'f'], 'coins off: both coin steps go');
eq(ids(T.tourSteps(tour, { four: true, isOn: off(['goals']) })), ['a', 'b', 'd', 'e', 'f'], 'goals off: only the step that needs both');
eq(ids(T.tourSteps(tour, { four: true, canView: (v) => !v.startsWith('market') })), ['a', 'b', 'c', 'd', 'f'], 'no Market tab: its step goes');
eq(ids(T.tourSteps(tour, { four: true, canView: (v) => v !== 'chat:arcade' })), ['a', 'b', 'c', 'd', 'e'], 'no #arcade: its step goes');
eq(T.tourSteps(undefined), [], 'no tour: no steps');
eq(T.tourSteps([], { four: true }), [], 'an empty tour: no steps');

// Broken or doubled steps are dropped, not shown.
const messy = [step('x'), step('x'), { id: 'y', view: 'today', title: 'No target', text: 'x' }, step('z', { text: 'x'.repeat(91) }), step('w', { title: 'one two three four five six' }), null];
eq(ids(T.tourSteps(messy)), ['x'], 'doubles, no target, a long line, a long title and junk are left out');
eq(T.stepProblems(step('ok')), [], 'a good step has no problems');
eq(T.stepProblems({ id: 'q', view: 'today', target: [], title: 'x', text: 'y' }), ['no target'], 'an empty target list is no target');

// Owner tools never appear in a tour.
const owner = [step('ok'), step('c1', { view: 'controls' }), step('c2', { target: 'usage' }), step('c3', { view: 'market', target: 'owner-reset' }), step('c4', { target: ['coins', 'reset'] })];
eq(ids(T.tourSteps(owner, { four: true })), ['ok'], 'Controls, Usage, reset and owner- targets are never in a tour');

// ---------- targets and views ----------
eq(T.targetsOf(step('a')), ['a'], 'one target');
eq(T.targetsOf({ target: ['p', '', 'q', 3] }), ['p', 'q'], 'a list of targets, junk dropped');
eq(T.parseView('market:candy'), { page: 'market', sub: 'candy' }, 'market:candy');
eq(T.parseView('chat:arcade'), { page: 'chat', sub: 'arcade' }, 'chat:arcade');
eq(T.parseView('games'), { page: 'games', sub: '' }, 'games');
eq(T.parseView(undefined), { page: '', sub: '' }, 'nothing');

// ---------- moving through the steps ----------
eq(T.nextStep(5, 0, 1), 1, 'next');
eq(T.nextStep(5, 4, 1), -1, 'past the last: none');
eq(T.nextStep(5, 0, -1), -1, 'before the first: none');
eq(T.nextStep(5, 1, 1, new Set([2, 3])), 4, 'skips the missing ones going forward');
eq(T.nextStep(5, 4, -1, new Set([3, 2])), 1, 'and going back');
eq(T.nextStep(5, 1, 1, new Set([2, 3, 4])), -1, 'all the rest missing: the end (never stuck)');
eq(T.nextStep(3, -1, 1), 0, 'the first one from the start');
eq(T.dotsFor(5, 0), { total: 5, at: 0 }, 'dots: five, first on');
eq(T.dotsFor(5, 3, new Set([1])), { total: 4, at: 2 }, 'dots: a skipped step has no dot');
eq(T.dotsFor(5, 1, new Set([1])), { total: 4, at: 0 }, 'dots: never negative');

// ---------- which tour after an update (seen tracking stays versionGate.js) ----------
const log = [
  { version: '4.1.0', title: 'Later', items: ['x'] },
  { version: '4.0.0', title: '4.0', gate: 'v4', items: ['x'], tour: [step('a')] },
  { version: '3.12.0', title: 'Before', items: ['x'] },
];
eq(T.tourVersion(newSince(log, '3.12.0', true))?.version, '4.0.0', 'saw 3.12, has 4.0: the 4.0 tour, under the newer text-only version');
eq(T.tourVersion(newSince(log, '3.12.0', false)), null, 'saw 3.12, no 4.0: no tour (the card as before)');
eq(T.tourVersion(newSince(log, '4.0.0', true)), null, 'already saw 4.0: no tour again');
eq(T.tourVersion(newSince(log, '4.1.0', true)), null, 'up to date: nothing');
eq(T.tourVersion([{ version: '9', tour: [] }]), null, 'an empty tour is no tour');
eq(T.latestTour(visibleLog(log, true))?.version, '4.0.0', 'Help: the newest tour you can see');
eq(T.latestTour(visibleLog(log, false)), null, 'Help without 4.0: none');
eq(T.shortVersion('4.0.0'), '4.0', '4.0.0 reads 4.0');
eq(T.shortVersion('3.12.1'), '3.12.1', '3.12.1 stays');

// ---------- where the card goes ----------
const screen = { w: 820, h: 1180 };
const card = { w: 340, h: 180 };
eq(T.cardPlace({ top: 100, left: 100, width: 200, height: 40 }, card, screen).side, 'below', 'room below: below');
eq(T.cardPlace({ top: 1100, left: 100, width: 200, height: 40 }, card, screen).side, 'above', 'near the bottom: above');
eq(T.cardPlace({ top: 20, left: 10, width: 800, height: 1140 }, card, screen).side, 'over', 'a huge target: over it');
const p = T.cardPlace({ top: 100, left: 790, width: 20, height: 20 }, card, screen);
eq(p.left + card.w <= screen.w - 16 && p.left >= 16, true, 'never off the right edge');
eq(T.cardPlace({ top: 100, left: 0, width: 10, height: 20 }, card, screen).left, 16, 'never off the left edge');
eq(T.cardPlace({ top: 100, left: 0, width: 10, height: 20 }, card, { w: 390, h: 844 }, { phone: true }), { dock: 'bottom' }, 'phone, target high: docked at the bottom');
eq(T.cardPlace({ top: 700, left: 0, width: 10, height: 20 }, card, { w: 390, h: 844 }, { phone: true }), { dock: 'top' }, 'phone, target low: docked at the top');
eq(T.cardPlace({ top: 130, left: 0, width: 390, height: 650 }, card, { w: 390, h: 844 }, { phone: true }), { dock: 'bottom' }, 'phone, a tall target from the top: card at the bottom');
eq(T.cardPlace(null, card, screen).side, 'below', 'no target yet: still somewhere on screen');

// ---------- the 4.0 tour ----------
const four = CHANGELOG.find((v) => v.version === '4.0.0');
eq(Array.isArray(four?.tour), true, '4.0.0 has a tour');
for (const s of four.tour) eq(T.stepProblems(s), [], `4.0 step ${s.id} is well formed`);
eq(new Set(four.tour.map((s) => s.id)).size, four.tour.length, '4.0 step ids are all different');
eq(
  ids(four.tour),
  ['coins', 'goals', 'candy', 'board-games', 'tournaments', 'empire', 'casino-week', 'jackpot', 'auto-shifts', 'pets', 'today', 'judging', 'outreach', 'match-timer'],
  '4.0 steps in order',
);
eq(T.tourSteps(four.tour, { four: false, gate: four.gate }).length, 0, 'the 4.0 tour never shows without 4.0');
eq(T.tourSteps(four.tour, { four: true, gate: four.gate }).length, four.tour.length, 'with 4.0 and everything on: every step');
eq(
  ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['coins']) })),
  ['board-games', 'tournaments', 'empire', 'auto-shifts', 'today', 'judging', 'outreach', 'match-timer'],
  'coins off: the coin steps go',
);
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['jackpot']) })).includes('jackpot'), false, 'jackpot off: no jackpot step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['checkins']) })).includes('auto-shifts'), false, 'check-ins off: no auto shifts step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => !/^(chat|games)/.test(v) })).some((id) => ['board-games', 'tournaments', 'empire', 'casino-week', 'jackpot'].includes(id)), false, 'no chat: no #arcade steps');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => !['judging', 'outreach'].includes(v) })).some((id) => ['judging', 'outreach'].includes(id)), false, 'Judging and Outreach tabs off: no steps for them');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => v !== 'runs' })).includes('match-timer'), false, 'no Match log: no match timer step');
// Every target is on a real element somewhere in the app.
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : /\.jsx?$/.test(f) && files.push(join(d, f))));
walk(new URL('../src/components', import.meta.url).pathname);
const src = files.map((f) => readFileSync(f, 'utf8')).join('\n');
const has = (name) =>
  src.includes(`data-tour="${name}"`) ||
  new RegExp(`data-tour=\\{[^}]*'${name}'`).test(src) ||
  (name.startsWith('shelf-') && src.includes('data-tour={`shelf-${id}`}')) ||
  (name.startsWith('game-') && src.includes('data-tour={`game-${game}`}'));
for (const s of four.tour) for (const t of T.targetsOf(s)) eq(has(t), true, `data-tour="${t}" is on a real element`);

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
