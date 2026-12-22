// What's new tours (src/tour/steps.js): which steps someone gets (the 4.0
// gate, Controls features, screens they can't open, owner tools), their
// order, moving through them when some are skipped, the step dots, which
// version's tour to offer after an update (with versionGate.js seen
// tracking), where the card goes, and that the 4.0 tour in src/changelog.js
// is well formed. At the 4.0 launch, check the 4.0 section still fits (with
// test-v4-gate's real-log checks). Run: node scripts/test-tour.mjs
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
eq(T.dotsFor(5, 3), { total: 5, at: 3 }, 'dots: a skipped step keeps its dot, so the count never changes mid-tour');
eq(T.dotsFor(5, -1), { total: 5, at: 0 }, 'dots: never negative');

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
const phoneScr = { w: 390, h: 844 };
eq(T.cardPlace({ top: 100, left: 0, width: 10, height: 20 }, card, phoneScr, { phone: true }), { dock: 'bottom', top: 844 - 12 - 180, left: 12, width: 366 }, 'phone, target high: docked at the bottom, 12 px from the edges');
eq(T.cardPlace({ top: 700, left: 0, width: 10, height: 20 }, card, phoneScr, { phone: true }), { dock: 'top', top: 12, left: 12, width: 366 }, 'phone, target low: docked at the top');
eq(T.cardPlace({ top: 130, left: 0, width: 390, height: 650 }, card, phoneScr, { phone: true }).dock, 'bottom', 'phone, a tall target from the top: card at the bottom');
eq(T.cardPlace({ top: 100, left: 0, width: 10, height: 20 }, card, { ...phoneScr, insetBottom: 34 }, { phone: true }).top, 844 - 42 - 180, 'phone: clear of the home bar');
eq(T.cardPlace({ top: 700, left: 0, width: 10, height: 20 }, card, { ...phoneScr, insetTop: 47 }, { phone: true }).top, 55, 'phone: clear of the notch');
eq(T.cardPlace({ top: 100, left: 0, width: 10, height: 20 }, card, { ...phoneScr, top: 40 }, { phone: true }).top, 40 + 844 - 12 - 180, 'phone: follows the visible part of the page (visualViewport)');
eq(T.cardPlace(null, card, screen).side, 'below', 'no target yet: still somewhere on screen');
// Beside, when neither below nor above fits (a tall target on an iPad).
const tallLeft = { top: 100, left: 20, width: 300, height: 1000 };
const beside = T.cardPlace(tallLeft, card, screen);
eq(beside.side, 'right', 'a tall target on the left: the card beside it, on the right');
eq(T.overlaps(tallLeft, { top: beside.top, left: beside.left, width: card.w, height: card.h }), false, 'and not over it');
eq(T.cardPlace({ top: 100, left: 480, width: 300, height: 1000 }, card, screen).side, 'left', 'a tall target on the right: on the left');
// The card never covers the target when anything else fits.
for (const r of [{ top: 50, left: 30, width: 200, height: 40 }, { top: 1000, left: 500, width: 280, height: 100 }, { top: 400, left: 100, width: 600, height: 300 }]) {
  const pl = T.cardPlace(r, card, screen);
  eq(T.overlaps(r, { top: pl.top, left: pl.left, width: card.w, height: card.h }), false, `the card doesn't cover a target at ${r.top},${r.left}`);
}

// ---------- scrolling a step into view ----------
const band = { start: 100, end: 500 };
eq(T.planScroll(200, 300, band), 0, 'already inside: no scroll');
eq(T.planScroll(600, 700, band), 200, 'below: the least scroll that brings it in');
eq(T.planScroll(20, 80, band), -80, 'above (under a header): scrolls back');
eq(T.planScroll(600, 1200, band), 500, 'taller than the band: its top at the top');
eq(T.planScroll(600, 700, band, { back: 0, fwd: 50 }), 50, 'never past the end of the page');
eq(T.planScroll(20, 80, band, { back: 30, fwd: 0 }), -30, 'never past the top');
eq(T.planScroll(200, 300, band, undefined, { center: true }), -50, 'centered: its middle at the band’s middle, even when it was already inside');
eq(T.planScroll(600, 700, band, undefined, { center: true }), 350, 'centered: from below');
eq(T.planScroll(600, 1200, band, undefined, { center: true }), 500, 'centered, but taller than the band: its top at the top');
eq(T.planScroll(200, 300, band, { back: 10, fwd: 0 }, { center: true }), -10, 'centered as far as the page can scroll');
eq(T.spreadScroll(120, [{ back: 0, fwd: 50 }, { back: 0, fwd: 500 }]), [50, 70], 'the inner box first, the rest to the outer one');
eq(T.spreadScroll(-40, [{ back: 100, fwd: 0 }]), [-40], 'back up');
// A phone: Today's goals below the fold, a 70 px header, a card docked at the bottom.
const ph = { w: 390, h: 664 };
const goals = T.planStep({ rect: { top: 700, left: 10, width: 370, height: 260 }, card: { w: 366, h: 170 }, screen: ph, area: { top: 130, left: 0, right: 390, bottom: 605 }, rooms: { y: [{ back: 0, fwd: 2000 }] }, phone: true });
eq(goals.fits, true, 'phone: the goals card fits above the docked card');
eq(goals.place.dock, 'bottom', 'phone: card at the bottom');
eq(goals.rect.top >= 138 && goals.rect.top + goals.rect.height <= 664 - 12 - 170 - 12, true, 'phone: below the header with room, above the card');
eq(goals.scrollY[0] > 0, true, 'phone: by scrolling the page down');
eq(Math.abs(goals.rect.top + goals.rect.height / 2 - (138 + (664 - 12 - 170 - 12)) / 2) <= 1, true, 'phone: centered between the header and the card');
// Already on screen but hugging the header: it moves to the middle too.
const hug = T.planStep({ rect: { top: 132, left: 10, width: 370, height: 60 }, card: { w: 366, h: 170 }, screen: ph, area: { top: 130, left: 0, right: 390, bottom: 605 }, rooms: { y: [{ back: 500, fwd: 500 }] }, phone: true });
eq(hug.rect.top > 200 && hug.scrollY[0] < 0, true, 'phone: a target right under the header is brought down to the middle');
// At the very top of a page (nothing to scroll back): it stays, with air.
const topOfPage = T.planStep({ rect: { top: 140, left: 10, width: 370, height: 60 }, card: { w: 366, h: 170 }, screen: ph, area: { top: 130, left: 0, right: 390, bottom: 605 }, rooms: { y: [{ back: 0, fwd: 500 }] }, phone: true });
eq([topOfPage.scrollY[0], topOfPage.fits], [0, true], 'phone: at the top of a page it stays where it is');
// Under a sticky header (the area starts below it): it's scrolled back out from under.
const under = T.planStep({ rect: { top: 140, left: 10, width: 200, height: 40 }, card: { w: 340, h: 180 }, screen: { w: 820, h: 1180 }, area: { top: 200, left: 0, right: 820, bottom: 1180 }, rooms: { y: [{ back: 500, fwd: 500 }] } });
eq(under.rect.top >= 208, true, 'under a sticky bar: moved below it, with air');
eq(under.place.side, 'below', 'and the card below it');
// The last thing on a page that can't scroll further: the card goes on top instead.
const low = T.planStep({ rect: { top: 530, left: 10, width: 370, height: 60 }, card: { w: 366, h: 170 }, screen: ph, area: { top: 130, left: 0, right: 390, bottom: 605 }, rooms: { y: [{ back: 800, fwd: 0 }] }, phone: true });
eq([low.fits, low.place.dock, low.scrollY[0]], [true, 'top', 0], 'phone: at the end of the page, the card docks at the top');
// Too tall for any band: its top shows, below the header.
const tall = T.planStep({ rect: { top: 300, left: 0, width: 390, height: 900 }, card: { w: 366, h: 170 }, screen: ph, area: { top: 130, left: 0, right: 390, bottom: 605 }, rooms: { y: [{ back: 0, fwd: 3000 }] }, phone: true });
eq([tall.fits, tall.place.dock, tall.rect.top], [false, 'bottom', 138], 'a target taller than the room: its top in view, the card at the bottom');
// Sideways: a shelf tab off the right edge of its row.
const tab = T.planStep({ rect: { top: 200, left: 420, width: 80, height: 36 }, card: { w: 366, h: 170 }, screen: ph, area: { top: 130, left: 0, right: 390, bottom: 605 }, rooms: { x: [{ back: 0, fwd: 300 }] }, phone: true });
eq(tab.rect.left + tab.rect.width <= 382, true, 'a tab off the side: scrolled into its row');

// ---------- the welcome sheet's tiles ----------
const tiles = T.welcomeTiles([step('a', { icon: '🍬', tile: 'Candy' }), step('b')]);
eq(tiles.map((t) => [t.icon, t.label]), [['🍬', 'Candy'], ['✨', 'A thing']], 'a tile per stop: its icon and short name (or its title)');
const many = T.welcomeTiles(Array.from({ length: 14 }, (_, i) => step(`s${i}`)));
eq([many.length, many.at(-1).icon, many.at(-1).more], [8, '+7', true], 'fourteen stops: seven tiles and +7 more');
eq(T.welcomeTiles(Array.from({ length: 8 }, (_, i) => step(`s${i}`))).length, 8, 'eight stops: all eight');
eq([many[2].index, many.at(-1).index], [2, 0], 'a tile starts the tour at its stop; +N more starts at the beginning');
// The picture-first welcome: stops with a picture, the ones marked pic first, in the tour's order.
const pstep = (id, pic) => step(id, pic ? { pic: true } : {});
const ten = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((id) => pstep(id, ['c', 'h', 'j'].includes(id)));
const drawn = new Set(['a', 'b', 'c', 'e', 'h', 'j']);
let pt = T.pictureTiles(ten, (id) => drawn.has(id));
eq([pt.tiles.map((t) => [t.key, t.index]), pt.more], [[['a', 0], ['c', 2], ['h', 7], ['j', 9]], 6], 'four pictures: the pic stops first, filled from the rest, in tour order; 6 more');
pt = T.pictureTiles(ten, (id) => id === 'h' || id === 'b');
eq([pt.tiles.map((t) => t.key), pt.more], [['b', 'h'], 8], 'two pictures are enough');
eq(T.pictureTiles(ten, (id) => id === 'h'), { tiles: [], more: 0 }, 'one picture: none (the icon tiles instead)');
eq(T.pictureTiles(ten, () => false).tiles, [], 'no pictures');
eq(T.pictureTiles([null, pstep('a'), pstep('b')], () => true).tiles.map((t) => t.index), [1, 2], 'indexes are the steps’ own, holes and all');
eq(T.pictureTiles(ten, () => true, 0).tiles, [], 'a max of 0: none');

// ---------- the 4.0 tour ----------
const four = CHANGELOG.find((v) => v.version === '4.0.0');
eq(Array.isArray(four?.tour), true, '4.0.0 has a tour');
for (const s of four.tour) eq(T.stepProblems(s), [], `4.0 step ${s.id} is well formed`);
for (const s of four.tour) eq(!!s.icon && !!s.tile && s.tile.length <= 14, true, `4.0 step ${s.id} has a welcome tile (an icon, a short name)`);
eq(new Set(four.tour.map((s) => s.id)).size, four.tour.length, '4.0 step ids are all different');
eq(
  ids(four.tour),
  ['coins', 'goals', 'today', 'winter', 'lab-log', 'checkin-today', 'tasks-mine', 'quick-add', 'task-circle', 'auto-shifts', 'pets', 'winter-gear', 'cat-gear', 'candy', 'chat-list', 'chat-swipe', 'chat-notify', 'lablog-page', 'arcade', 'casino-week', 'jackpot', 'board-games', 'tournaments', 'cat-cup', 'empire', 'judging', 'outreach', 'match-timer', 'scout-match', 'scout-automap', 'scout-pit', 'scout-needs', 'scout-compare', 'scout-partner'],
  '4.0 steps in order, grouped by screen (Today, Tasks, Shifts, Market, Chat, the Arcade, the FTC tools, Scout)',
);
eq(T.tourSteps(four.tour, { four: false, gate: four.gate }).length, 0, 'the 4.0 tour never shows without 4.0');
eq(T.tourSteps(four.tour, { four: true, gate: four.gate }).length, four.tour.length, 'with 4.0 and everything on: every step');
eq(
  ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['coins']) })),
  ['today', 'winter', 'lab-log', 'checkin-today', 'tasks-mine', 'quick-add', 'task-circle', 'auto-shifts', 'chat-list', 'chat-swipe', 'chat-notify', 'lablog-page', 'arcade', 'board-games', 'tournaments', 'cat-cup', 'empire', 'judging', 'outreach', 'match-timer', 'scout-match', 'scout-automap', 'scout-pit', 'scout-needs', 'scout-compare', 'scout-partner'],
  'coins off: the coin steps go',
);
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['jackpot']) })).includes('jackpot'), false, 'jackpot off: no jackpot step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['checkins']) })).includes('auto-shifts'), false, 'check-ins off: no auto shifts step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['checkins']) })).includes('checkin-today'), false, 'check-ins off: no one-tap check-in step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => !/^(chat|games|arcade)/.test(v) })).some((id) => ['arcade', 'board-games', 'tournaments', 'cat-cup', 'empire', 'casino-week', 'jackpot', 'chat-list', 'chat-swipe', 'chat-notify'].includes(id)), false, 'no chat (so no Arcade): no chat or Arcade steps');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => v !== 'arcade' })).some((id) => ['arcade', 'board-games', 'tournaments', 'cat-cup', 'empire', 'casino-week', 'jackpot'].includes(id)), false, 'Arcade off: no Arcade steps');
eq(four.tour.filter((s) => /chat:arcade|^games$/.test(s.view)).map((s) => s.id), [], 'no step opens #arcade or the old games picker (they are in the Arcade)');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => v !== 'lablog' })).includes('lablog-page'), false, 'Lab log off: no Lab log step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => !['judging', 'outreach'].includes(v) })).some((id) => ['judging', 'outreach'].includes(id)), false, 'Judging and Outreach tabs off: no steps for them');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => v !== 'runs' })).includes('match-timer'), false, 'no Match log: no match timer step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => !v.startsWith('scout') })).some((id) => id.startsWith('scout-')), false, 'Scout tab off: no Scout steps');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => !v.startsWith('tasks') })).some((id) => ['tasks-mine', 'quick-add', 'task-circle'].includes(id)), false, 'Tasks off: no Tasks steps');
// Winter (4.0): the two winter steps need 'winter' (Workspace: in season, themes on); the gear one needs coins too.
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['winter']) })).some((id) => id.startsWith('winter')), false, 'out of season: no winter steps');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['coins']) })).includes('winter-gear'), false, 'coins off: no winter gear step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['coins']) })).includes('cat-gear'), false, 'coins off: no cat gear step');
eq(ids(T.tourSteps(four.tour, { four: true, gate: four.gate, isOn: off(['petBattles']) })).includes('cat-cup'), false, 'pet battles off: no Cat Cup step');
// The Cat Cup's own row is only there while a cup runs: the Tournaments card (always there) stands in, so the stop never drops out.
eq(T.targetsOf(four.tour.find((s) => s.id === 'cat-cup')), ['cat-cup', 'tournaments'], 'Cat Cup falls back to the Tournaments card when no cup is running');
eq(ids(T.tourSteps(four.tour, { four: false, gate: four.gate })).length, 0, 'no 4.0: no 4.0 steps, winter ones included');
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
// The welcome sheet's pictures: every stop marked pic has one (TourPreviews.jsx).
const previews = readFileSync(new URL('../src/tour/TourPreviews.jsx', import.meta.url), 'utf8');
const drawnIds = new Set([...previews.matchAll(/^ {2}(?:'([a-z-]+)'|([a-z]+)): \(\) =>/gm)].map((m) => m[1] || m[2]));
const featured = four.tour.filter((s) => s.pic).map((s) => s.id);
eq(featured, ['today', 'lab-log', 'task-circle', 'board-games'], '4.0 features four stops on the welcome sheet');
for (const id of featured) eq(drawnIds.has(id), true, `the welcome sheet has a picture for ${id}`);
eq(T.pictureTiles(four.tour, (id) => drawnIds.has(id)).tiles.map((t) => t.key), featured, 'with everything on, the four featured stops are the pictures');
eq(T.pictureTiles(T.tourSteps(four.tour, { four: true, gate: four.gate, canView: (v) => !/^(chat|games|arcade)/.test(v) }), (id) => drawnIds.has(id)).tiles.length, 4, 'no chat: another stop with a picture fills in');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
