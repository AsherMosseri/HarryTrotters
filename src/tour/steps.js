// "What's new" tours: the step logic, with no React and no imports, so the
// tests (scripts/test-tour.mjs) can run it in node. The engine (Tour.jsx)
// shows the steps; Workspace.jsx opens the screens.
//
// A version in src/changelog.js can have `tour: [step, ...]`. After updating,
// people with a tour waiting see a small welcome sheet (TourWelcome.jsx)
// instead of the text card, and the tour can be replayed from the version
// log and Help. A step:
//   {
//     id: 'candy',               unique in its tour
//     view: 'market:pets',       the screen to open (see VIEWS below)
//     target: 'shelf-candy',     a data-tour="…" attribute on the real element,
//                                or a list of them: the first one on screen wins
//     title: 'Candy shop',       2–5 words
//     text: 'Spend coins on…',   one short line (90 characters at most)
//     try: 'Tap it to open',     optional: the tap goes through to the real
//                                control, then the tour moves on
//     feature: 'coins',          optional: a Controls feature id (or a list):
//                                skipped when it's off for this person
//     icon: '🍬', tile: 'Candy', optional: the welcome sheet's tile for the step
//                                (an emoji and a name of 14 characters at most)
//     gate: 'v4',                optional: only for people with 4.0 (a tour on
//                                a gated version gets the version's gate too)
//     pic: true,                 optional: put this stop's small picture on the
//                                welcome sheet first (TourPreviews.jsx draws
//                                one for many stops; tapping it starts the
//                                tour right there)
//   }
// A step whose screen isn't open to this person (a tab or channel turned off),
// or whose target isn't on the screen when it gets there (no data, a feature
// off), is skipped quietly.
//
// Views (Workspace.jsx tourNav), the same ids the app's navigation uses:
//   'today', 'shifts', 'market', 'parts', … any tab id (VIEWS in Workspace.jsx)
//   'market:<shelf>'   the Market on a shelf: pets, candy, perks, extras, games
//   'chat:<channel>'   a chat channel, like 'chat:arcade'
//   'games'            the Board games picker over #arcade (what the button opens)
//
// Adding a step later (judging practice, outreach log, match timer, Scout
// partner…): put data-tour="something" on the real element, then add an entry
// to the version's `tour` list. Nothing else changes.

// Owner tools never appear in a tour, whoever is watching it.
export const OWNER_ONLY = ['controls', 'usage', 'reset', 'coin-reset', 'season-reset', 'shutdown', 'ads', 'preview'];
export const MAX_TEXT = 90;
export const MAX_TITLE_WORDS = 5;

const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);
export const targetsOf = (step) => list(step?.target).filter((t) => typeof t === 'string' && t);
// 'market:candy' → { page: 'market', sub: 'candy' }; 'games' → { page: 'games', sub: '' }.
export function parseView(view) {
  const [page, ...rest] = String(view || '').split(':');
  return { page, sub: rest.join(':') };
}
const ownerOnly = (step) => {
  const { page, sub } = parseView(step.view);
  return [page, sub, ...targetsOf(step)].some((x) => OWNER_ONLY.includes(x) || /^owner-/.test(x));
};

// Is a step well formed (a view, a target, a short title and line)?
export function stepProblems(step) {
  const out = [];
  if (!step || typeof step !== 'object') return ['not a step'];
  if (!step.id) out.push('no id');
  if (!step.view) out.push('no view');
  if (!targetsOf(step).length) out.push('no target');
  const words = String(step.title || '').trim().split(/\s+/).filter(Boolean).length;
  if (words < 1 || words > MAX_TITLE_WORDS) out.push(`title has ${words} words`);
  if (!step.text || String(step.text).length > MAX_TEXT) out.push(`text is ${String(step.text || '').length} characters`);
  if (ownerOnly(step)) out.push('owner tool');
  return out;
}

// The steps this person gets, in order. ctx:
//   four: 4.0 is on for them; gate: the version's gate (a gated version's
//   steps all need it); isOn(id): a Controls feature is on; canView(view): the
//   screen is open to them (tab and channel on).
export function tourSteps(tour, { four = false, gate = '', isOn = () => true, canView = () => true } = {}) {
  const seen = new Set();
  return list(tour).filter((s) => {
    if (stepProblems(s).length || seen.has(s.id)) return false;
    seen.add(s.id);
    for (const g of [gate, s.gate]) if (g && !(g === 'v4' && four)) return false;
    if (!list(s.feature).every((f) => isOn(f))) return false;
    return !!canView(s.view);
  });
}

// The version whose tour to offer after an update: among the versions that
// are new to this person (versionGate.js newSince, newest first), the newest
// one with a tour. null: show the text card as before.
export const tourVersion = (versions = []) => list(versions).find((v) => list(v?.tour).length > 0) || null;
// The newest version (as this person sees the log) that has a tour, for Help's
// "Show me what's new".
export const latestTour = (log = []) => tourVersion(log);
// '4.0.0' → '4.0'; '3.12.1' stays.
export const shortVersion = (v = '') => String(v).replace(/^(\d+\.\d+)\.0$/, '$1');

// Moving through the steps. present(i): step i's target was found (or not
// tried yet). From i going dir (+1 or -1), the next step to try, or -1 when
// there's none that way.
export function nextStep(count, i, dir, skipped = new Set()) {
  for (let j = i + dir; j >= 0 && j < count; j += dir) if (!skipped.has(j)) return j;
  return -1;
}
// The step dots: one per step, which one is on. A step skipped on the way
// (its element never showed up) keeps its dot and its number, so "N of M"
// never changes under you mid-tour; the tour just goes past it.
export function dotsFor(count, at) {
  return { total: Math.max(0, count), at: Math.max(0, Math.min(count - 1, at)) };
}

// Where the card goes, next to the target (all in CSS pixels; the screen is
// the visible part of the page: visualViewport, so the iOS toolbars and the
// keyboard are left out). screen: { w, h, top, left, insetTop, insetBottom }.
// phone: docked across the bottom, or the top when the target can't sit above
// a bottom card (a tall target that starts high keeps the card at the bottom,
// so its top, usually the point, stays in view).
// Otherwise below the target when it fits, else above, else beside it, else
// over the bottom of the screen (only when nothing else fits).
// Returns { top, left, width } plus dock ('bottom' | 'top') or side.
export function cardPlace(rect, card, screen, { phone = false, gap = 12, margin = 16 } = {}) {
  const sTop = screen.top || 0;
  const sLeft = screen.left || 0;
  const sBottom = sTop + screen.h;
  const sRight = sLeft + screen.w;
  const r = rect || { top: sTop + screen.h / 2, left: sLeft + screen.w / 2, width: 0, height: 0 };
  const rBottom = r.top + r.height;
  if (phone) {
    const width = screen.w - 24;
    const bottomY = sBottom - Math.max(12, (screen.insetBottom || 0) + 8) - card.h;
    const topY = sTop + Math.max(12, (screen.insetTop || 0) + 8);
    const below = rBottom + gap <= bottomY;
    const above = r.top - gap >= topY + card.h;
    const dock = below || (!above && r.top < sTop + screen.h / 2) ? 'bottom' : 'top';
    return { dock, top: Math.round(dock === 'bottom' ? bottomY : topY), left: sLeft + 12, width };
  }
  const w = Math.min(card.w, screen.w - margin * 2);
  const left = Math.round(Math.min(Math.max(sLeft + margin, r.left + r.width / 2 - w / 2), sRight - margin - w));
  const fitTop = (y) => Math.round(Math.min(Math.max(sTop + margin, y), sBottom - margin - card.h));
  if (rBottom + gap + card.h <= sBottom - margin) return { top: Math.round(rBottom + gap), left, width: w, side: 'below' };
  if (r.top - gap - card.h >= sTop + margin) return { top: Math.round(r.top - gap - card.h), left, width: w, side: 'above' };
  if (r.left + r.width + gap + w <= sRight - margin) return { top: fitTop(r.top), left: Math.round(r.left + r.width + gap), width: w, side: 'right' };
  if (r.left - gap - w >= sLeft + margin) return { top: fitTop(r.top), left: Math.round(r.left - gap - w), width: w, side: 'left' };
  return { top: fitTop(sBottom - margin - card.h), left, width: w, side: 'over' };
}

// How far to scroll one way (y or x) so a target fits a band. Positive:
// scroll forward (the content moves up or left). room: how far the box can
// scroll back and forward.
//   center: true  the target's middle at the band's middle (up and down: it's
//                 clearly the thing on screen, never hugging a bar or the card)
//   center: false the least movement that puts it inside (sideways, in a row)
// A target bigger than the band gets its start at the band's start.
export function planScroll(start, end, band, room = { back: Infinity, fwd: Infinity }, { center = false } = {}) {
  let want = 0;
  if (end - start > band.end - band.start) want = start - band.start;
  else if (center) want = (start + end) / 2 - (band.start + band.end) / 2;
  else if (start < band.start) want = start - band.start;
  else if (end > band.end) want = end - band.end;
  return Math.round(Math.max(-(room.back || 0), Math.min(room.fwd || 0, want)));
}
// Spread one scroll over the scroll boxes the target is in, innermost first:
// each takes what it can, the rest goes to the next one out.
export function spreadScroll(want, rooms = []) {
  let left = want;
  return rooms.map((room) => {
    const d = Math.max(-(room.back || 0), Math.min(room.fwd || 0, left));
    left -= d;
    return d;
  });
}

// One step's plan: how far to scroll each box, where the target will be,
// and where the card goes, so the target sits fully inside `area` (the part
// of the screen no bar covers, from the engine), centered in the room
// between the bars and the card when the boxes can scroll that far (at least
// `air` from every edge), and the card doesn't cover it. rect: the target with its padding. rooms: { y: [..],
// x: [..] }, innermost box first. Tries the card's spots in order (phone:
// bottom, then top; otherwise below, above, beside) and takes the first one
// the target fits next to after scrolling; when none fits (a target taller
// than the room), the first spot with the target's top in view.
export function planStep({ rect, card, screen, area, rooms = {}, phone = false, air = 8, gap = 12, margin = 16 }) {
  const sTop = screen.top || 0;
  const sBottom = sTop + screen.h;
  const ry = rooms.y || [];
  const rx = rooms.x || [];
  const total = (list) => list.reduce((a, r) => ({ back: a.back + (r.back || 0), fwd: a.fwd + (r.fwd || 0) }), { back: 0, fwd: 0 });
  const bands = [];
  if (phone) {
    const bottomY = sBottom - Math.max(12, (screen.insetBottom || 0) + 8) - card.h;
    const topY = sTop + Math.max(12, (screen.insetTop || 0) + 8);
    bands.push({ top: area.top + air, bottom: Math.min(area.bottom - air, bottomY - gap) });
    bands.push({ top: Math.max(area.top + air, topY + card.h + gap), bottom: area.bottom - air });
  } else {
    bands.push({ top: area.top + air, bottom: Math.min(area.bottom - air, sBottom - margin - card.h - gap) });
    bands.push({ top: Math.max(area.top + air, sTop + margin + card.h + gap), bottom: area.bottom - air });
    bands.push({ top: area.top + air, bottom: area.bottom - air });
  }
  const dx = planScroll(rect.left, rect.left + rect.width, { start: area.left + air, end: area.right - air }, total(rx));
  const tries = bands.map((b) => {
    const dy = planScroll(rect.top, rect.top + rect.height, { start: b.top, end: b.bottom }, total(ry), { center: true });
    const top = rect.top - dy;
    return { dy, fits: top >= b.top - 1 && top + rect.height <= b.bottom + 1 };
  });
  const pick = tries.find((t) => t.fits) || tries[0];
  const moved = { top: rect.top - pick.dy, left: rect.left - dx, width: rect.width, height: rect.height };
  return {
    scrollY: spreadScroll(pick.dy, ry),
    scrollX: spreadScroll(dx, rx),
    rect: moved,
    fits: !!pick.fits,
    place: cardPlace(moved, card, screen, { phone, gap, margin }),
  };
}

// Do two boxes overlap (by more than `tol` pixels)?
export const overlaps = (a, b, tol = 1) =>
  !!a && !!b && a.left + a.width - tol > b.left && b.left + b.width - tol > a.left && a.top + a.height - tol > b.top && b.top + b.height - tol > a.top;

// The welcome sheet's tiles: one per stop (its `icon` and short `tile` name,
// or its title), at most eight; past that, seven and a "+N more" tile.
// Each tile has the step's index (tapping it starts the tour there; the
// "+N more" tile starts at the beginning).
export const MAX_TILES = 8;
export function welcomeTiles(steps = []) {
  const all = list(steps)
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => s && s.id)
    .map(({ s, index }) => ({ key: s.id, icon: s.icon || '✨', label: s.tile || s.title, index }));
  if (all.length <= MAX_TILES) return all;
  const rest = all.length - (MAX_TILES - 1);
  return [...all.slice(0, MAX_TILES - 1), { key: 'more', icon: `+${rest}`, label: 'more', more: true, index: 0 }];
}

// The picture-first welcome: up to `max` stops that have a picture (has(id)),
// the ones marked `pic` first, shown in the tour's order. → { tiles: [{ key,
// label, index }], more: how many other stops the tour has }. Fewer than two
// pictures: no tiles (the sheet shows the icon tiles instead).
export const MAX_PICTURES = 4;
export function pictureTiles(steps = [], has = () => false, max = MAX_PICTURES) {
  const all = list(steps)
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => s && s.id && has(s.id));
  const picked = [...all.filter(({ s }) => s.pic), ...all.filter(({ s }) => !s.pic)]
    .slice(0, Math.max(0, max))
    .sort((a, b) => a.index - b.index)
    .map(({ s, index }) => ({ key: s.id, label: s.tile || s.title, index }));
  if (picked.length < 2) return { tiles: [], more: 0 };
  return { tiles: picked, more: list(steps).filter((s) => s && s.id).length - picked.length };
}
