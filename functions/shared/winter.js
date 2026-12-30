// Winter (4.0): the season's looks for the app, and the rules around them.
// Plain JS with no app imports, so the app, demo mode, the server and
// scripts/test-winter.mjs all use the same answers.
//
//   the season      Dec 1 to the end of February, by the device's own date
//                   (the server checks a free gear claim by the team's date,
//                   with a day to spare either side)
//   the looks       Winter (everyone on the team navy gets it by default in
//                   the season), and four holiday looks people pick for
//                   themselves: Christmas, Hanukkah, Kwanzaa, New Year
//   the levels      Subtle, Medium (the default), Full: how much decoration
//   the picker      "Pick your look": the first time someone opens the app
//                   with 4.0, then once at the start of each season
//   New Year        a countdown on Dec 31, confetti at midnight
//   reactions       the season's quick reactions in chat
//
// Days are 'YYYY-MM-DD' strings (dayOf turns a Date into the device's own).

import { seasonGearItem } from './pets.js';
import { SOON } from './v4.js';

const pad = (n) => String(n).padStart(2, '0');
// A Date as the device's own calendar day.
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const parts = (day) => {
  const m = DAY_RE.exec(String(day || ''));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};

// ---------- the season ----------
// December, January and February.
export function inSeason(day) {
  const p = parts(day);
  return !!p && (p.m === 12 || p.m === 1 || p.m === 2);
}
// Which winter a day belongs to: the year its December is in ('2026' for
// Dec 2026 through Feb 2027), or null outside the season.
export function seasonKey(day) {
  const p = parts(day);
  if (!p || !inSeason(day)) return null;
  return String(p.m === 12 ? p.y : p.y - 1);
}
// The New Year the season leads to (2027 for the 2026 winter).
export const seasonYear = (day) => (seasonKey(day) ? Number(seasonKey(day)) + 1 : null);
// The server's window for a free gear claim: the season by the team's date,
// plus Nov 30 and Mar 1, so someone a time zone away still gets in on the
// first and last day of their own season.
export function claimOpen(teamDayStr) {
  const p = parts(teamDayStr);
  if (!p) return false;
  return inSeason(teamDayStr) || (p.m === 11 && p.d === 30) || (p.m === 3 && p.d === 1);
}

// ---------- the looks ----------
// Each is a color theme in the same shape as src/nitro.js PALETTES (accent,
// colors, sidebar, tint; link and danger: [light, dark], each 4.5:1 on its
// pages, checked by scripts/test-winter.mjs), plus what its art uses.
// art: the colors the header scene and accents are drawn in.
export const LOOKS = [
  {
    id: 'winter',
    label: 'Winter',
    blurb: 'Icy blue, pines and snow',
    accent: '#1f4f8f',
    colors: ['#7fb0e0', '#c9d8ea'],
    sidebar: ['#0d1f42', '#1b3a6b'],
    tint: 14,
    link: ['#1f4f8f', '#9cc2ee'],
    danger: ['#c42424', '#f87171'],
    art: { sky: ['#0a1733', '#1d3a6a'], glow: '#9cc2ee', snow: '#eef4fb', shade: '#b9cbe3', trim: '#c9d8ea' },
    reaction: '❄️',
  },
  {
    id: 'christmas',
    label: 'Christmas',
    blurb: 'A lit tree, red, green and gold',
    accent: '#b3242f',
    colors: ['#c8343c', '#2f7d4a', '#d9a62e'],
    sidebar: ['#0f2e1f', '#3a121a'],
    tint: 9,
    link: ['#a8222c', '#f0a3a3'],
    danger: ['#b52020', '#f87171'],
    art: { sky: ['#0b1a2e', '#1a3242'], glow: '#ffd27a', snow: '#f3f6f2', shade: '#c4d3c8', trim: '#d9a62e', ground2: '#143826' },
    reaction: '🎁',
  },
  {
    id: 'hanukkah',
    label: 'Hanukkah',
    blurb: 'A hanukkiah, blue and silver',
    accent: '#1f4fb0',
    colors: ['#3d6fd6', '#b9c4d6'],
    sidebar: ['#0c2160', '#22397a'],
    tint: 14,
    link: ['#1f4fb0', '#a5bdf2'],
    danger: ['#bd2121', '#f87171'],
    art: { sky: ['#0a1a4a', '#1f3a86'], glow: '#ffd98a', snow: '#eef2fa', shade: '#b8c4dc', trim: '#c9d2e2' },
    reaction: ':dreidel:',
  },
  {
    id: 'kwanzaa',
    label: 'Kwanzaa',
    blurb: 'A kinara, red, black and green',
    accent: '#1d6b38',
    colors: ['#c0392b', '#2f8a4a', '#3b3b3b'],
    sidebar: ['#141414', '#123220'],
    tint: 9,
    link: ['#1d6b38', '#8fd1a4'],
    danger: ['#bd2121', '#f87171'],
    art: { sky: ['#14100c', '#2a1d14'], glow: '#ffcf7a', snow: '#f4efe6', shade: '#d8c9b2', trim: '#d9a62e' },
    reaction: '🕯️',
  },
  {
    id: 'newyear',
    label: 'New Year',
    blurb: 'Fireworks, gold and silver',
    accent: '#6e5413',
    colors: ['#d4a72c', '#9aa4b1'],
    sidebar: ['#0b0b10', '#26211a'],
    tint: 12,
    link: ['#7a5c10', '#e6c46a'],
    danger: ['#bf2020', '#f87171'],
    art: { sky: ['#07070c', '#1c1a26'], glow: '#f5d27a', snow: '#f3efe2', shade: '#c9c3b2', trim: '#e6c46a' },
    reaction: '🎆',
  },
];
export const LOOK_IDS = LOOKS.map((l) => l.id);
export const lookById = (id) => LOOKS.find((l) => l.id === id) || null;
// A look as a theme object (the same shape src/nitro.js presetTheme makes).
export const lookTheme = (l) => ({ accent: l.accent, colors: l.colors, sidebar: l.sidebar, tint: l.tint, link: l.link, danger: l.danger, motion: '', bg: null, show: 30, fx: null });

// ---------- how much decoration ----------
export const LEVELS = [
  { id: 'subtle', label: 'Subtle', blurb: 'Winter colors, a small scene, nothing moving', winter: 'A small scene, quiet hills behind the page, nothing moving' },
  { id: 'medium', label: 'Medium', blurb: 'A header scene on Today, frost, a little snow', winter: 'Hills and pines behind every page, snow on the cards, frost in the corners' },
  { id: 'full', label: 'Full', blurb: 'Snow behind every screen, piling up on the tab bar', winter: 'All of it, with snow falling all around and piling up while the app is open' },
];
export const LEVEL_IDS = LEVELS.map((l) => l.id);
export const DEFAULT_LEVEL = 'medium';
const levelOf = (x) => (LEVEL_IDS.includes(x) ? x : DEFAULT_LEVEL);

// Which pieces show for a level. moving: motion is allowed (not Reduce
// Motion, Animations on, not Calm chat); nothing falls without it.
export function decoFor(level, { moving = true } = {}) {
  const lv = levelOf(level);
  const medium = lv !== 'subtle';
  const full = lv === 'full';
  return {
    level: lv,
    scene: medium ? 'full' : 'small', // the Today header scene
    accents: true, // small flakes or the look's own little marks
    frost: medium, // growing out of the screen's corners
    snowHeader: medium && moving, // snow falling in the Today header
    snowAll: full && moving, // light snow over every screen
    // Winter's own world (components/winter/WinterDeco.jsx); its horizon is on every level.
    edges: medium, // snow lying on cards, the sidebar and the message box
    air: medium && moving, // snow falling behind every page
    near: full && moving, // big soft flakes in front, the piles growing, clumps sliding off
    caps: full, // snow on the tab icons
    drifts: full, // snow piling up on the bottom bar
  };
}

// ---------- which look is on ----------
// choice: this device's pick ({ look: an id or 'off', level, season }) or
// null. palette: the color theme ('' is the team navy). Outside the season,
// without 4.0, or with themes switched off (Controls), nothing: everyone is on
// their own theme again by itself. In the season, a pick made this season
// stands; with none, the team navy gets Winter (Medium), any other theme stays.
export function activeLook({ four = false, themesOn = true, day, palette = '', choice = null } = {}) {
  if (!four || !themesOn || !inSeason(day)) return null;
  const key = seasonKey(day);
  if (choice && choice.season === key) {
    if (!LOOK_IDS.includes(choice.look)) return null;
    return { look: choice.look, level: levelOf(choice.level) };
  }
  return palette ? null : { look: 'winter', level: DEFAULT_LEVEL };
}
// A pick to save: an id from LOOKS, or 'off' for "my own theme".
export const lookChoice = (look, level, day) => ({ look: LOOK_IDS.includes(look) ? look : 'off', level: levelOf(level), season: seasonKey(day) });

// ---------- Pick your look ----------
// record: what this device saved after Done or Keep ({ first, season }) or
// null. Shown the first time someone opens the app with 4.0 (any time of
// year), then once each season, from Dec 1. Never in a preview, never with
// themes switched off.
export function pickerDue({ four = false, themesOn = true, preview = false, day, record = null } = {}) {
  if (!four || !themesOn || preview) return false;
  if (!record || !record.first) return true;
  const key = seasonKey(day);
  return !!key && record.season !== key;
}
export const pickerDone = (day) => ({ first: true, season: seasonKey(day) });
// The steps the picker walks through for a look: the decoration step only
// for a look that has decoration.
export const pickerSteps = (look) => (LOOK_IDS.includes(look) ? ['look', 'level', 'mode'] : ['look', 'mode']);

// ---------- New Year ----------
const TO_MIDNIGHT = (d) => {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return next.getTime() - d.getTime();
};
// On Dec 31 (device time): how long until midnight, in words. Otherwise null.
export function newYearCountdown(now = new Date()) {
  if (now.getMonth() !== 11 || now.getDate() !== 31) return null;
  const ms = Math.max(0, TO_MIDNIGHT(now));
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const text = h > 0 ? `${h} h ${m} min` : m >= 1 ? `${m} min` : `0:${pad(sec)}`;
  return { ms, year: now.getFullYear() + 1, text, final: h === 0 && m < 1 };
}
// Jan 1 (device time): the year that just started, else null.
export const newYearDay = (now = new Date()) => (now.getMonth() === 0 && now.getDate() === 1 ? now.getFullYear() : null);
// Confetti when the device's date turns from Dec 31 to Jan 1 while the app is open.
export const midnightPassed = (before, after) => !!before && !!after && before.getMonth() === 11 && before.getDate() === 31 && newYearDay(after) === before.getFullYear() + 1;

// ---------- chat ----------
// The season's quick reactions (4.0, in the season). The dreidel has no emoji
// of its own, so it's a small drawing (src/components/chat/Message.jsx).
export const SEASON_REACTIONS = ['❄️', '🎁', ':dreidel:', '🕯️', '🎆'];
export const BUILT_IN_GLYPHS = { ':dreidel:': 'Dreidel' };
export const seasonReactions = ({ four = false, day } = {}) => (four && inSeason(day) ? SEASON_REACTIONS : []);

// ---------- free winter gear ----------
// Taking a piece (the petEvent callable's claimSeason, and demo mode): free,
// so no coins move either way, ever; nothing to pay, refund or sell. Once
// taken it's kept after the season. four: the caller has 4.0. teamDay: today
// by the team's clock (claimOpen). doc: their petUnlocks doc (or null).
// → { error } or { ok, doc } (the whole doc to write). A second claim of the
// same piece is an error and writes nothing.
export function seasonClaim({ four = false, teamDay, gear, doc = null, person = '', now = Date.now() } = {}) {
  if (!four) return { error: SOON };
  const g = seasonGearItem(String(gear || ''));
  if (!g) return { error: 'Which one?' };
  if (!claimOpen(teamDay)) return { error: 'Winter gear is back on December 1.' };
  if (doc?.gear?.[g.id]) return { error: `The ${g.name} is already yours.` };
  const key = seasonKey(teamDay) || seasonKey(shiftDay(teamDay));
  return {
    ok: true,
    item: g,
    doc: {
      ...(doc || {}),
      person: doc?.person || person,
      gear: { ...(doc?.gear || {}), [g.id]: { event: `winter-${key}`, title: 'Winter', tier: 0, at: now } },
      // Taken, not won: no "You earned…" celebration for it later.
      seen: { ...(doc?.seen || {}), [g.id]: now },
    },
  };
}
// Nov 30 counts as the next day's season and Mar 1 as the day before's.
function shiftDay(day) {
  const p = parts(day);
  if (!p) return day;
  if (p.m === 11) return `${p.y}-12-01`;
  if (p.m === 3) return `${p.y}-02-28`;
  return day;
}
