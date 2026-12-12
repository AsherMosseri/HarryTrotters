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
//     gate: 'v4',                optional: only for people with 4.0 (a tour on
//                                a gated version gets the version's gate too)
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
// The step dots: one per step that hasn't been skipped; which one is on.
export function dotsFor(count, at, skipped = new Set()) {
  const shown = [];
  for (let j = 0; j < count; j++) if (!skipped.has(j)) shown.push(j);
  return { total: shown.length, at: Math.max(0, shown.indexOf(at)) };
}

// Where the card goes, next to the target (all in CSS pixels).
// phone: dock to the bottom, or the top when the target starts low on the
// screen (a tall target that starts high keeps the card at the bottom, so its
// top, usually the point, stays in view).
// Otherwise below the target when it fits, else above, else over the middle.
export function cardPlace(rect, card, screen, { phone = false, gap = 12, margin = 16 } = {}) {
  const r = rect || { top: screen.h / 2, left: screen.w / 2, width: 0, height: 0 };
  if (phone) {
    const low = r.top > screen.h * 0.5;
    return { dock: low ? 'top' : 'bottom' };
  }
  const w = Math.min(card.w, screen.w - margin * 2);
  const left = Math.round(Math.min(Math.max(margin, r.left + r.width / 2 - w / 2), screen.w - margin - w));
  const below = r.top + r.height + gap;
  if (below + card.h <= screen.h - margin) return { top: Math.round(below), left, side: 'below' };
  const above = r.top - gap - card.h;
  if (above >= margin) return { top: Math.round(above), left, side: 'above' };
  return { top: Math.round(Math.max(margin, screen.h - margin - card.h)), left, side: 'over' };
}
