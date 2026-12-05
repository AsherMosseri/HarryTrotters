// Pet games' best scores and the team boards (3.2): Pet Hop and Pet Rally on
// the pet screen. The games run on each phone, so a best score is whatever
// the phone says; the server (functions/petgames.js) only keeps it sane:
// a whole number in range, a Rally time no faster than the car can drive,
// and Rally levels in order. Pet Jam (3.4) keeps a best score for each song
// and difficulty (level = song × 10 + difficulty, petjam.js), no more than
// that chart can score. The boards are just for fun: they pay nothing, and
// the games never touch coins or a pet's food, fun or level.
// 3.5: a best for each difficulty and for Infinite (shared/petModes.js);
// the ones from before count as Normal. An Infinite score comes with the
// run's time, so it can't be more than that time allows. Pet Jam's new
// difficulties are new levels (song × 10 + 3, 4, 5); its Infinite is in
// inf.jam like the others'. A Jam best is stored with the chart generation
// it was set on (v, shared/petjam.js JAM_GEN): a best from a chart that has
// changed since no longer counts and drops off the board.
//
//   petGames/{personId}  { person, hop: { best, at }, rally: { [level]: { ms, at } }, jam: { [level]: { score, at, v } },
//                          hopBy, rallyBy, inf (3.5: see scoreAfter) }
//   (written only by the server; everyone on the team reads them)

import { RALLY_COUNT, RALLY_LENGTHS, RALLY_MODES, rallyLength } from './petRally.js';
import { JAM_GEN, JAM_LEVELS, POINTS, jamFits, jamMax } from './petjam.js';
import { JAM_INF_ITEMS_EXTRA, JAM_INF_ITEMS_PER_SEC } from './petjamInf.js';
import { DIFFS, INFINITE, MODES, diffIndex, isDiff } from './petModes.js';

export { DIFFS, INFINITE, MODES } from './petModes.js';
export const GAMES = ['hop', 'rally', 'jam'];
// Every Pet Jam score is made of these steps (Good is the smallest).
export const JAM_STEP = POINTS.good;
export const HOP_MAX = 999;
export const RALLY_MAX_MS = 10 * 60 * 1000;
// Faster than the car can go, even downhill: a time under this is not real.
export const RALLY_TOP_SPEED = 30;
// At a difficulty, the car's top speed changes a little (RALLY_MODES spinMax).
const topSpeed = (mode) => (RALLY_TOP_SPEED * (RALLY_MODES[mode] || RALLY_MODES.normal).spinMax) / RALLY_MODES.normal.spinMax;
export const rallyMinMs = (level, mode = 'normal') =>
  mode === 'normal' ? Math.ceil(((RALLY_LENGTHS[level - 1] || 0) / RALLY_TOP_SPEED) * 1000) : Math.ceil((rallyLength(level, mode) / topSpeed(mode)) * 1000);
export const BOARD_SIZE = 10;

// Infinite (3.5): a run's score with how long it took (ms), so the server can
// tell if it's possible. Pet Hop: gaps passed; Pet Rally: meters, on the
// track from `seed`; Pet Jam: points, on the endless song from `seed`.
export const INF_MAX_MS = 3 * 60 * 60 * 1000;
export const INF_RALLY_MAX = 100000;
// The most gaps a second at Infinite's fastest (Pet Hop: 56 units/s, 40 apart), with room.
export const HOP_GAPS_PER_SEC = 1.6;
export const infHopMax = (ms) => Math.min(HOP_MAX, Math.floor((ms / 1000) * HOP_GAPS_PER_SEC) + 2);
export const infRallyMax = (ms) => Math.min(INF_RALLY_MAX, Math.floor((ms / 1000) * RALLY_TOP_SPEED) + 10);
// Pet Jam: at most JAM_INF_ITEMS_PER_SEC notes a second (all Perfect), with a few extra.
export const infJamMax = (ms) => (Math.floor((ms / 1000) * JAM_INF_ITEMS_PER_SEC) + JAM_INF_ITEMS_EXTRA) * POINTS.perfect;
export const INF_JAM_MAX = infJamMax(INF_MAX_MS);
const INF_TOP = { hop: HOP_MAX, rally: INF_RALLY_MAX, jam: INF_JAM_MAX };
const INF_CHECKS = {
  hop: (v, ms) => v <= infHopMax(ms),
  rally: (v, ms) => v <= infRallyMax(ms),
  jam: (v, ms) => v % JAM_STEP === 0 && v <= infJamMax(ms),
};
// The games whose Infinite is played on a track or song from a seed.
const SEEDED = ['rally', 'jam'];

const note = (title, body = '') => ({ note: { title, body } });
const whole = (v) => typeof v === 'number' && Number.isInteger(v);
const SEED_MAX = 2 ** 32 - 1;

// A reported score, checked: { game, mode, level, value, ms?, seed? } or
// { note }. mode: a difficulty or 'infinite' (shared/petModes.js); left
// out, it's Normal (how every score was sent before 3.5).
export function cleanScore(input = {}) {
  const game = input.game;
  if (!GAMES.includes(game)) return note('Which game?');
  const mode = input.mode == null ? 'normal' : input.mode;
  if (!MODES.includes(mode)) return note('Which difficulty?');
  const value = input.value;
  if (!whole(value)) return note('That score isn’t a number.');
  if (mode === INFINITE) {
    if (!INF_CHECKS[game]) return note('That game has no Infinite yet.');
    const ms = input.ms;
    if (!whole(ms) || ms < 1000 || ms > INF_MAX_MS) return note('How long was that run?');
    if (value < 1 || value > INF_TOP[game] || !INF_CHECKS[game](value, ms)) return note('That score is out of range.');
    if (SEEDED.includes(game)) {
      if (!whole(input.seed) || input.seed < 1 || input.seed > SEED_MAX) return note(game === 'jam' ? 'Which song?' : 'Which track?');
      return { game, mode, level: 0, value, ms, seed: input.seed };
    }
    return { game, mode, level: 0, value, ms };
  }
  if (game === 'hop') {
    if (value < 1 || value > HOP_MAX) return note('That score is out of range.');
    return { game, mode, level: 0, value };
  }
  const level = input.level;
  if (game === 'jam') {
    // Pet Jam keeps its difficulty in the level (song × 10 + difficulty),
    // so a score is sent without a mode (a mode sent along is not used).
    if (!whole(level) || !JAM_LEVELS.includes(level)) return note('Which song?');
    if (value < JAM_STEP || value > jamMax(level) || value % JAM_STEP !== 0) return note('That score is out of range.');
    return { game, mode: 'normal', level, value };
  }
  if (!whole(level) || level < 1 || level > RALLY_COUNT) return note('Which level?');
  if (value < rallyMinMs(level, mode) || value > RALLY_MAX_MS) return note('That time is out of range.');
  return { game, mode, level, value };
}

// A person's Rally times at one difficulty, from their doc (Normal is
// `rally`, as before 3.5; the others are under `rallyBy`).
const rallyOf = (doc, mode) => (mode === 'normal' ? doc?.rally : doc?.rallyBy?.[mode]) || {};
// Level n is open at a difficulty once level n − 1 is cleared there, or at
// any harder one.
export function rallyOpen(rallyByMode, level, mode) {
  if (level <= 1) return true;
  const k = String(level - 1);
  return DIFFS.some((m) => diffIndex(m) >= diffIndex(mode) && rallyByMode[m]?.[k] != null);
}

// A person's doc after a score: { doc, better } (better: it was a new best),
// or { note } (Rally levels go in order: level n needs level n − 1 cleared).
//   { person, hop, rally, jam, hopBy: { [mode]: { best, at } },
//     rallyBy: { [mode]: { [level]: { ms, at } } }, inf: { hop: { best, ms, at }, rally: { best, ms, seed, at } } }
// Normal stays in hop and rally (so bests from before 3.5 are Normal ones).
export function scoreAfter(doc, score, { me, now = Date.now() }) {
  const d = { person: me, hop: doc?.hop || null, rally: { ...(doc?.rally || {}) }, jam: { ...(doc?.jam || {}) } };
  if (doc?.hopBy) d.hopBy = { ...doc.hopBy };
  if (doc?.rallyBy) d.rallyBy = { ...doc.rallyBy };
  if (doc?.inf) d.inf = { ...doc.inf };
  const mode = score.mode || 'normal';
  if (mode === INFINITE) {
    const had = d.inf?.[score.game];
    if (had && had.best >= score.value) return { doc: d, better: false };
    const rec = { best: score.value, ms: score.ms, at: now };
    if (score.seed != null) rec.seed = score.seed;
    return { doc: { ...d, inf: { ...(d.inf || {}), [score.game]: rec } }, better: true };
  }
  if (score.game === 'jam') {
    const k = String(score.level);
    const had = d.jam[k];
    // A best from a chart that has changed since doesn't count (it's replaced).
    if (had && had.score >= score.value && jamFits(score.level, had.v)) return { doc: d, better: false };
    return { doc: { ...d, jam: { ...d.jam, [k]: { score: score.value, at: now, v: JAM_GEN } } }, better: true };
  }
  if (score.game === 'hop') {
    const had = mode === 'normal' ? d.hop : d.hopBy?.[mode];
    if (had && had.best >= score.value) return { doc: d, better: false };
    const rec = { best: score.value, at: now };
    return { doc: mode === 'normal' ? { ...d, hop: rec } : { ...d, hopBy: { ...(d.hopBy || {}), [mode]: rec } }, better: true };
  }
  const k = String(score.level);
  const byMode = Object.fromEntries(DIFFS.map((m) => [m, rallyOf(d, m)]));
  if (!rallyOpen(byMode, score.level, mode)) return note('Clear the level before it first.');
  const had = byMode[mode][k];
  if (had && had.ms <= score.value) return { doc: d, better: false };
  const next = { ...byMode[mode], [k]: { ms: score.value, at: now } };
  return { doc: mode === 'normal' ? { ...d, rally: next } : { ...d, rallyBy: { ...(d.rallyBy || {}), [mode]: next } }, better: true };
}

// The best of a phone's own record and the server's, for one person:
// { hop, rally: { [level]: ms }, jam: { [level]: score }, jamV, hopBy: { [mode]: best },
//   rallyBy: { [mode]: { [level]: ms } }, inf: { hop: { best, ms }, rally: { best, ms, seed }, jam: { best, ms, seed } } }.
// hop and rally are Normal (and everything from before 3.5). Jam bests from
// a chart that has changed since are left out: the server's carry their
// generation (v), a phone's plain numbers the record's (jamV, missing
// before 3.5); what comes out is all on today's charts (jamV: JAM_GEN).
export function mergeBests(...docs) {
  const out = { hop: 0, rally: {}, jam: {}, jamV: JAM_GEN, hopBy: {}, rallyBy: {}, inf: {} };
  const keepRally = (into, rally) => {
    for (const [k, v] of Object.entries(rally || {})) {
      const ms = typeof v === 'number' ? v : v?.ms;
      if (!whole(ms) || Number(k) < 1 || Number(k) > RALLY_COUNT) continue;
      if (!into[k] || ms < into[k]) into[k] = ms;
    }
  };
  for (const d of docs) {
    if (!d) continue;
    const hop = typeof d.hop === 'number' ? d.hop : d.hop?.best;
    if (whole(hop) && hop > out.hop) out.hop = Math.min(hop, HOP_MAX);
    keepRally(out.rally, d.rally);
    for (const [k, v] of Object.entries(d.jam || {})) {
      const sc = typeof v === 'number' ? v : v?.score;
      const gen = typeof v === 'number' ? d.jamV : v?.v;
      if (!whole(sc) || sc <= 0 || !jamFits(Number(k), gen)) continue;
      const capped = Math.min(sc, jamMax(Number(k)));
      if (!out.jam[k] || capped > out.jam[k]) out.jam[k] = capped;
    }
    for (const [m, v] of Object.entries(d.hopBy || {})) {
      const b = typeof v === 'number' ? v : v?.best;
      if (!isDiff(m) || m === 'normal' || !whole(b) || b <= 0) continue;
      out.hopBy[m] = Math.max(out.hopBy[m] || 0, Math.min(b, HOP_MAX));
    }
    for (const [m, r] of Object.entries(d.rallyBy || {})) {
      if (!isDiff(m) || m === 'normal') continue;
      keepRally((out.rallyBy[m] ||= {}), r);
    }
    for (const g of Object.keys(INF_CHECKS)) {
      const v = d.inf?.[g];
      if (!v || !whole(v.best) || v.best <= 0 || !whole(v.ms)) continue;
      if (!out.inf[g] || v.best > out.inf[g].best) out.inf[g] = { best: v.best, ms: v.ms, ...(v.seed != null ? { seed: v.seed } : {}) };
    }
  }
  return out;
}
// A person's bests at one mode, from mergeBests: Pet Hop's best (a number),
// Pet Rally's times ({ [level]: ms }), or for Infinite { best, ms, seed }.
export function bestsAt(bests, game, mode = 'normal') {
  if (mode === INFINITE) return bests?.inf?.[game] || null;
  if (game === 'hop') return (mode === 'normal' ? bests?.hop : bests?.hopBy?.[mode]) || 0;
  return (mode === 'normal' ? bests?.rally : bests?.rallyBy?.[mode]) || {};
}
// Every difficulty's Rally times from mergeBests: { [mode]: { [level]: ms } }.
export const rallyByMode = (bests) => Object.fromEntries(DIFFS.map((m) => [m, bestsAt(bests, 'rally', m)]));
// How many Rally levels in a row are cleared (level n unlocks n + 1).
export function rallyCleared(rally = {}) {
  let n = 0;
  while (n < RALLY_COUNT && rally[String(n + 1)] != null) n++;
  return n;
}

// The team board for a game from everyone's docs, under current names:
// hop: [{ name, best }] highest first; rally: [{ name, cleared, total }],
// most levels first, then the fastest total time over those levels;
// jam (one song and difficulty: level): [{ name, best }] highest first;
// Infinite (mode: 'infinite'): [{ name, best, ms }] farthest first (gaps,
// meters or points; ms: how long the run lasted). mode: the difficulty
// (Normal when left out; Pet Jam's is in the level). Ties go to whoever
// got there first.
export function boardOf(docs, game, { rename = (n) => n, size = BOARD_SIZE, level = 0, mode = 'normal' } = {}) {
  const rows = [];
  const seen = new Set();
  for (const d of docs || []) {
    const name = rename(d.person || '');
    if (!name || seen.has(name)) continue;
    seen.add(name);
    if (mode === INFINITE) {
      const v = mergeBests({ inf: d.inf }).inf[game];
      if (v) rows.push({ name, best: v.best, ms: v.ms, at: d.inf[game].at || 0 });
      continue;
    }
    if (game === 'jam') {
      const v = d.jam?.[String(level)];
      const best = v?.score;
      if (whole(best) && best > 0 && jamFits(level, v.v)) rows.push({ name, best: Math.min(best, jamMax(level)), at: v.at || 0 });
      continue;
    }
    if (game === 'hop') {
      const v = mode === 'normal' ? d.hop : d.hopBy?.[mode];
      const best = v?.best;
      if (whole(best) && best > 0) rows.push({ name, best: Math.min(best, HOP_MAX), at: v.at || 0 });
      continue;
    }
    const raw = rallyOf(d, mode);
    const r = mergeBests({ rally: raw }).rally;
    const cleared = rallyCleared(r);
    if (!cleared) continue;
    let total = 0;
    let at = 0;
    for (let i = 1; i <= cleared; i++) {
      total += r[String(i)];
      at = Math.max(at, raw[String(i)]?.at || 0);
    }
    rows.push({ name, cleared, total, at });
  }
  if (game === 'hop' || game === 'jam' || mode === INFINITE) rows.sort((a, b) => b.best - a.best || a.at - b.at || a.name.localeCompare(b.name));
  else rows.sort((a, b) => b.cleared - a.cleared || a.total - b.total || a.at - b.at || a.name.localeCompare(b.name));
  return rows.slice(0, size);
}

// 12.34 s, or 1:02.50.
export function rallyTime(ms) {
  if (!Number.isFinite(ms)) return '–';
  const cs = Math.round(ms / 10);
  const m = Math.floor(cs / 6000);
  const s = (cs - m * 6000) / 100;
  return m ? `${m}:${s.toFixed(2).padStart(5, '0')}` : `${s.toFixed(2)} s`;
}
