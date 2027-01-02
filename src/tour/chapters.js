// 4.0's tour in parts, so nobody sits through 34 stops. No React here, so the
// test (scripts/test-chapters.mjs) runs it in node.
// - startSteps: about four stops for the biggest changes, offered once at the
//   end of the first open (and by "Show me what's new" in the version log)
// - tipsFor: everything else is one small tip the first time a page is opened
//   (PageTip.jsx)
// - chaptersOf: the whole tour, by page, only from Help
// The stops themselves stay in src/changelog.js; this only says which go where.
import { overlaps, parseView } from './steps.js';

// The biggest changes first; the first START_MAX of them this person can see.
export const START_IDS = ['today', 'tasks-mine', 'chat-list', 'arcade', 'lablog-page', 'auto-shifts', 'task-circle'];
export const START_MAX = 4;
const list = (x) => (Array.isArray(x) ? x : []);

// A version can say which stops start it (`start: [ids]` in the changelog).
// Another version's tour is short enough to run whole.
export function startSteps(entry, steps) {
  const named = list(entry?.start);
  if (!named.length && entry?.version !== '4.0.0') return steps;
  const want = named.length ? named : START_IDS;
  const out = want.map((id) => steps.find((s) => s.id === id)).filter(Boolean);
  return out.length ? out.slice(0, named.length || START_MAX) : steps;
}

// Words that differ from the version log's. The log lists the new coin season
// as a change; a tour or a tip only says where your coins are.
const WORDS = {
  '4.0.0': {
    coins: { tile: 'Your coins', title: 'Your coins', text: 'Your coins are always up here. Tap them to see what they’re from.' },
    // (Scout was made over after these were written.)
    'scout-match': { tile: 'Scout a match', title: 'Scout a match', text: 'Tap the robot you want to watch, then tap once for each thing it scores.' },
    'scout-pit': { title: 'Pit scouting', text: 'Find a team by number, name or a picture of their sign. Then five quick questions.' },
  },
};
export const cleanTour = (entry, steps) => steps.map((s) => ({ ...s, ...WORDS[entry?.version]?.[s.id] }));

const CHAPTERS = [
  ['today', 'Today', ['today']],
  ['tasks', 'Tasks', ['tasks', 'milestones', 'board', 'table']],
  ['chat', 'Chat', ['chat']],
  ['shifts', 'Shifts', ['shifts', 'lablog']],
  ['more', 'More', null], // everything else
];
export function chaptersOf(steps) {
  const chapterOf = (s) => CHAPTERS.find(([, , pages]) => !pages || pages.includes(parseView(s.view).page))[0];
  return CHAPTERS.map(([id, label]) => ({ id, label, steps: steps.filter((s) => chapterOf(s) === id) })).filter((c) => c.steps.length);
}

// The page a tip is for → the stops it can be, best first: the first one that's
// on for this person and on the screen when the page opens.
export const TIPS = {
  today: ['checkin-today', 'lab-log', 'goals'],
  tasks: ['quick-add', 'task-circle'],
  chat: ['chat-swipe', 'chat-notify'],
  shifts: ['auto-shifts'],
  lablog: ['lablog-page'],
  arcade: ['jackpot', 'board-games', 'casino-week', 'tournaments'],
  market: ['candy', 'pets', 'cat-gear'],
  judging: ['judging'],
  outreach: ['outreach'],
  runs: ['match-timer'],
  scout: ['scout-match', 'scout-needs', 'scout-partner', 'scout-compare'],
};
// A tip sits beside a thing, so a stop about a whole page points at part of it.
const TIP_TARGET = { 'lablog-page': 'lablog-tabs', 'scout-match': 'scout-robots' };

// seen: { start, [page]: when }. start is when this person's tips began (the
// end of their first open, or "Show the page tips again" in Help); without it
// there are none, so someone who already went through everything gets nothing.
export function tipsFor(page, steps, seen) {
  if (!seen?.start || seen[page] >= seen.start) return [];
  return list(TIPS[page])
    .map((id) => steps.find((s) => s.id === id))
    .filter(Boolean)
    .map((s) => (TIP_TARGET[s.id] ? { ...s, target: TIP_TARGET[s.id] } : s));
}

// Where a tip goes: under what it's about, or above it, or beside it; never on
// it, never on a box you type in (blocks), and never at all when there's no
// room. All in CSS pixels; screen is the part of the page no bar covers.
export function tipPlace(target, card, screen, blocks = [], { gap = 8, margin = 12 } = {}) {
  const top = screen.top + margin;
  const bottom = screen.top + screen.h - margin;
  const left = screen.left + margin;
  const right = screen.left + screen.w - margin;
  const seen = Math.min(target.top + target.height, screen.top + screen.h) - Math.max(target.top, screen.top);
  if (seen < Math.min(24, target.height)) return null;
  const width = Math.min(card.w, right - left);
  const x = Math.round(Math.min(Math.max(left, target.left + target.width / 2 - width / 2), right - width));
  const y = Math.round(Math.min(Math.max(top, target.top + target.height / 2 - card.h / 2), bottom - card.h));
  const spots = [
    { side: 'below', top: Math.round(target.top + target.height + gap), left: x },
    { side: 'above', top: Math.round(target.top - gap - card.h), left: x },
    { side: 'right', top: y, left: Math.round(target.left + target.width + gap) },
    { side: 'left', top: y, left: Math.round(target.left - gap - width) },
  ];
  const fits = (s) => {
    const box = { top: s.top, left: s.left, width, height: card.h };
    return s.top >= top && s.top + card.h <= bottom && s.left >= left && s.left + width <= right && ![target, ...blocks].some((b) => overlaps(box, b));
  };
  const spot = spots.find(fits);
  return spot ? { ...spot, width } : null;
}

// Where you are in it: a dot per stop while they fit on one line, else one bar.
export const dotsOrBar = (count) => (count > 10 ? 'bar' : 'dots');
