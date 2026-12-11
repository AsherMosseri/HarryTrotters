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
// 3.6: Pet Stack and Pet Catch (a best score for each difficulty, sent with
// how long the run took, so it can't be more than that time allows) and Pet
// Putt (the fewest strokes for each hole and difficulty; holes open in
// order, like Rally's levels), each with Infinite too.
// 3.8: Beat Run, Beat Pads and Pit Drums (shared/beatGames.js) keep a best
// score for each song and difficulty like Pet Jam (level = song × 10 +
// difficulty), no more than that chart can score, with the chart
// generation it was set on (v, BEAT_GEN). Songs of your own stay on your
// phone: they never come here.
// 3.11: Pet Defense (shared/petDefense.js) keeps a best for each map and
// difficulty: the score, the stars and how long it took (game time), no
// more than that map can score and no faster than its waves can come;
// maps open in order like Putt's holes. Its Infinite is waves cleared.
//
//   petGames/{personId}  { person, hop: { best, at }, rally: { [level]: { ms, at } }, jam: { [level]: { score, at, v } },
//                          hopBy, rallyBy, inf (3.5: see scoreAfter),
//                          stack, catch: { [mode]: { best, ms, at } }, putt: { [mode]: { [hole]: { s, at } } } (3.6),
//                          run, pads, drums: { [level]: { score, at, v } } (3.8),
//                          defense: { [mode]: { [map]: { score, stars, ms, at } } } (3.11) }
//   (written only by the server; everyone on the team reads them)

import { RALLY_COUNT, RALLY_LENGTHS, RALLY_MODES, rallyLength } from './petRally.js';
import { JAM_GEN, JAM_LEVELS, POINTS, jamFits, jamMax } from './petjam.js';
import { JAM_INF_ITEMS_EXTRA, JAM_INF_ITEMS_PER_SEC } from './petjamInf.js';
import { DIFFS, INFINITE, MODES, diffIndex, isDiff } from './petModes.js';
import { STACK_MAX, stackMax } from './petStack.js';
import { CATCH_MAX, catchMax } from './petCatch.js';
import { PUTT_COUNT, PUTT_INF_MAX, puttInfMax, puttKeptMax, puttMaxStrokes } from './petPutt.js';
import { BEAT_GAMES, BEAT_GEN, BEAT_LEVELS, beatFits, beatMax } from './beatGames.js';
import { DEF_COUNT, DEF_INF_MAX, LIFE_PTS, defInfMax, defMax, defMin, defMinMs } from './petDefense.js';

export { DIFFS, INFINITE, MODES } from './petModes.js';
export const GAMES = ['hop', 'rally', 'jam', 'stack', 'catch', 'putt', ...BEAT_GAMES, 'defense'];
export { BEAT_GAMES };
// The 3.6 games: a best score a difficulty (stack, catch), or strokes a hole (putt).
export const SCORE_GAMES = ['stack', 'catch'];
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
// The most gaps a second at Infinite's fastest (Pet Hop: 68 units/s, 37
// apart since 3.9's Nightmare; 56 and 40 before), with room.
export const HOP_GAPS_PER_SEC = 2;
export const infHopMax = (ms) => Math.min(HOP_MAX, Math.floor((ms / 1000) * HOP_GAPS_PER_SEC) + 2);
export const infRallyMax = (ms) => Math.min(INF_RALLY_MAX, Math.floor((ms / 1000) * RALLY_TOP_SPEED) + 10);
// Pet Jam: at most JAM_INF_ITEMS_PER_SEC notes a second (all Perfect), with a few extra.
export const infJamMax = (ms) => (Math.floor((ms / 1000) * JAM_INF_ITEMS_PER_SEC) + JAM_INF_ITEMS_EXTRA) * POINTS.perfect;
export const INF_JAM_MAX = infJamMax(INF_MAX_MS);
const INF_TOP = { hop: HOP_MAX, rally: INF_RALLY_MAX, jam: INF_JAM_MAX, stack: STACK_MAX, catch: CATCH_MAX, putt: PUTT_INF_MAX, defense: DEF_INF_MAX };
const INF_CHECKS = {
  hop: (v, ms) => v <= infHopMax(ms),
  rally: (v, ms) => v <= infRallyMax(ms),
  jam: (v, ms) => v % JAM_STEP === 0 && v <= infJamMax(ms),
  // 3.6: parts stacked, points, holes sunk.
  stack: (v, ms) => v <= stackMax(ms),
  catch: (v, ms) => v <= catchMax(INFINITE, ms),
  putt: (v, ms) => v <= puttInfMax(ms),
  // 3.11: waves cleared.
  defense: (v, ms) => v <= defInfMax(ms),
};
// The games whose Infinite is played on a track, song, waves or holes from a seed.
const SEEDED = ['rally', 'jam', 'catch', 'putt'];
const SEED_NOTE = { rally: 'Which track?', jam: 'Which song?', catch: 'Which run?', putt: 'Which course?' };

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
      if (!whole(input.seed) || input.seed < 1 || input.seed > SEED_MAX) return note(SEED_NOTE[game]);
      return { game, mode, level: 0, value, ms, seed: input.seed };
    }
    return { game, mode, level: 0, value, ms };
  }
  if (game === 'hop') {
    if (value < 1 || value > HOP_MAX) return note('That score is out of range.');
    return { game, mode, level: 0, value };
  }
  if (SCORE_GAMES.includes(game)) {
    // Sent with how long the run took: no more than that time allows.
    const ms = input.ms;
    if (!whole(ms) || ms < 1000 || ms > INF_MAX_MS) return note('How long was that run?');
    if (value < 1 || value > (game === 'stack' ? stackMax(ms) : catchMax(mode, ms))) return note('That score is out of range.');
    return { game, mode, level: 0, value, ms };
  }
  const level = input.level;
  if (game === 'putt') {
    if (!whole(level) || level < 1 || level > PUTT_COUNT) return note('Which hole?');
    if (value < 1 || value > puttMaxStrokes(level, mode)) return note('That score is out of range.');
    return { game, mode, level, value };
  }
  if (game === 'defense') {
    // 3.11: a won map, with its stars and how long it took (game time).
    if (!whole(level) || level < 1 || level > DEF_COUNT) return note('Which map?');
    const stars = input.stars;
    if (!whole(stars) || stars < 1 || stars > 3) return note('How many stars?');
    const ms = input.ms;
    if (!whole(ms) || ms < defMinMs(level, mode) || ms > INF_MAX_MS) return note('How long was that game?');
    if (value % 5 !== 0 || value < defMin(mode, stars) || value > defMax(level, mode, stars)) return note('That score is out of range.');
    return { game, mode, level, value, stars, ms };
  }
  if (BEAT_GAMES.includes(game)) {
    // 3.8: like Pet Jam, the difficulty is in the level.
    if (!whole(level) || !BEAT_LEVELS.includes(level)) return note('Which song?');
    if (value < JAM_STEP || value > beatMax(game, level) || value % JAM_STEP !== 0) return note('That score is out of range.');
    return { game, mode: 'normal', level, value };
  }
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
// any harder one. (Pet Putt's holes open the same way: puttOpen.)
export function rallyOpen(rallyByMode, level, mode) {
  if (level <= 1) return true;
  const k = String(level - 1);
  return DIFFS.some((m) => diffIndex(m) >= diffIndex(mode) && rallyByMode[m]?.[k] != null);
}
export const puttOpen = rallyOpen;
// A person's Putt strokes at one difficulty, from their doc.
const puttOf = (doc, mode) => doc?.putt?.[mode] || {};
// 3.11: Pet Defense's maps open the same way (map n once map n − 1 is won).
export const defenseOpen = rallyOpen;
const defenseOf = (doc, mode) => doc?.defense?.[mode] || {};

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
  for (const g of ['stack', 'catch', 'putt', ...BEAT_GAMES, 'defense']) if (doc?.[g]) d[g] = { ...doc[g] };
  const mode = score.mode || 'normal';
  if (mode === INFINITE) {
    const had = d.inf?.[score.game];
    if (had && had.best >= score.value) return { doc: d, better: false };
    const rec = { best: score.value, ms: score.ms, at: now };
    if (score.seed != null) rec.seed = score.seed;
    return { doc: { ...d, inf: { ...(d.inf || {}), [score.game]: rec } }, better: true };
  }
  if (BEAT_GAMES.includes(score.game)) {
    const k = String(score.level);
    const had = d[score.game]?.[k];
    if (had && had.score >= score.value && beatFits(score.level, had.v)) return { doc: d, better: false };
    return { doc: { ...d, [score.game]: { ...(d[score.game] || {}), [k]: { score: score.value, at: now, v: BEAT_GEN } } }, better: true };
  }
  if (score.game === 'jam') {
    const k = String(score.level);
    const had = d.jam[k];
    // A best from a chart that has changed since doesn't count (it's replaced).
    if (had && had.score >= score.value && jamFits(score.level, had.v)) return { doc: d, better: false };
    return { doc: { ...d, jam: { ...d.jam, [k]: { score: score.value, at: now, v: JAM_GEN } } }, better: true };
  }
  if (SCORE_GAMES.includes(score.game)) {
    const had = d[score.game]?.[mode];
    if (had && had.best >= score.value) return { doc: d, better: false };
    return { doc: { ...d, [score.game]: { ...(d[score.game] || {}), [mode]: { best: score.value, ms: score.ms, at: now } } }, better: true };
  }
  if (score.game === 'putt') {
    const k = String(score.level);
    const by = Object.fromEntries(DIFFS.map((m) => [m, puttOf(d, m)]));
    if (!puttOpen(by, score.level, mode)) return note('Sink the hole before it first.');
    const had = by[mode][k];
    if (had && had.s <= score.value) return { doc: d, better: false };
    return { doc: { ...d, putt: { ...(d.putt || {}), [mode]: { ...by[mode], [k]: { s: score.value, at: now } } } }, better: true };
  }
  if (score.game === 'defense') {
    const k = String(score.level);
    const by = Object.fromEntries(DIFFS.map((m) => [m, defenseOf(d, m)]));
    if (!defenseOpen(by, score.level, mode)) return note('Win the map before it first.');
    const had = by[mode][k];
    // The best score, and the most stars (kept even if a later game scores more with fewer).
    if (had && had.score >= score.value && had.stars >= score.stars) return { doc: d, better: false };
    const up = !had || score.value > had.score;
    const rec = { score: up ? score.value : had.score, stars: Math.max(score.stars, had?.stars || 0), ms: up ? score.ms : had.ms, at: now };
    return { doc: { ...d, defense: { ...(d.defense || {}), [mode]: { ...by[mode], [k]: rec } } }, better: true };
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
// 3.6: stack, catch: { [mode]: { best, ms } }; putt: { [mode]: { [hole]: strokes } }.
export function mergeBests(...docs) {
  const out = { hop: 0, rally: {}, jam: {}, jamV: JAM_GEN, hopBy: {}, rallyBy: {}, inf: {}, stack: {}, catch: {}, putt: {}, run: {}, pads: {}, drums: {}, beatV: BEAT_GEN, defense: {} };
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
    // 3.8: the beat games, like Pet Jam (a phone's plain numbers carry the record's beatV).
    for (const g of BEAT_GAMES)
      for (const [k, v] of Object.entries(d[g] || {})) {
        const sc = typeof v === 'number' ? v : v?.score;
        const gen = typeof v === 'number' ? d.beatV : v?.v;
        if (!whole(sc) || sc <= 0 || !beatFits(Number(k), gen)) continue;
        const capped = Math.min(sc, beatMax(g, Number(k)));
        if (!out[g][k] || capped > out[g][k]) out[g][k] = capped;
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
    for (const g of SCORE_GAMES) {
      for (const [m, v] of Object.entries(d[g] || {})) {
        const b = v?.best;
        if (!isDiff(m) || !whole(b) || b <= 0 || !whole(v.ms)) continue;
        if (!out[g][m] || b > out[g][m].best) out[g][m] = { best: b, ms: v.ms };
      }
    }
    for (const [m, holes] of Object.entries(d.putt || {})) {
      if (!isDiff(m) || !holes || typeof holes !== 'object') continue;
      for (const [k, v] of Object.entries(holes)) {
        const n = Number(k);
        const sc = typeof v === 'number' ? v : v?.s;
        if (!whole(sc) || sc < 1 || !whole(n) || n < 1 || n > PUTT_COUNT || sc > puttKeptMax(n, m)) continue;
        const into = (out.putt[m] ||= {});
        if (!into[k] || sc < into[k]) into[k] = sc;
      }
    }
    // 3.11: Pet Defense: the best score and the most stars for each map.
    for (const [m, maps] of Object.entries(d.defense || {})) {
      if (!isDiff(m) || !maps || typeof maps !== 'object') continue;
      for (const [k, v] of Object.entries(maps)) {
        const n = Number(k);
        const sc = v?.score;
        const st = v?.stars;
        if (!whole(n) || n < 1 || n > DEF_COUNT || !whole(sc) || sc < LIFE_PTS || sc > defMax(n, m, 3) || !whole(st) || st < 1 || st > 3) continue;
        const into = (out.defense[m] ||= {});
        const had = into[k];
        const up = !had || sc > had.score;
        // The time goes with the best score (the server checks one against the other).
        const ms = up ? (whole(v.ms) ? v.ms : undefined) : had.ms;
        into[k] = { score: up ? sc : had.score, stars: Math.max(st, had?.stars || 0), ...(ms != null ? { ms } : {}) };
      }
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
// 3.6: Pet Stack and Pet Catch: { best, ms } or null; Pet Putt: { [hole]: strokes }.
export function bestsAt(bests, game, mode = 'normal') {
  if (mode === INFINITE) return bests?.inf?.[game] || null;
  // 3.8: a beat game's bests for every song and difficulty: { [level]: score }.
  if (BEAT_GAMES.includes(game)) return bests?.[game] || {};
  if (SCORE_GAMES.includes(game)) return bests?.[game]?.[mode] || null;
  if (game === 'putt') return bests?.putt?.[mode] || {};
  // 3.11: { [map]: { score, stars, ms } }.
  if (game === 'defense') return bests?.defense?.[mode] || {};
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
// Every difficulty's Putt strokes from mergeBests: { [mode]: { [hole]: strokes } }.
export const puttByMode = (bests) => Object.fromEntries(DIFFS.map((m) => [m, bestsAt(bests, 'putt', m)]));
// Every difficulty's Pet Defense bests from mergeBests: { [mode]: { [map]: { score, stars } } }.
export const defenseByMode = (bests) => Object.fromEntries(DIFFS.map((m) => [m, bestsAt(bests, 'defense', m)]));
// How many Putt holes in a row are sunk (hole n opens n + 1).
export function puttCleared(holes = {}) {
  let n = 0;
  while (n < PUTT_COUNT && holes[String(n + 1)] != null) n++;
  return n;
}

// The team board for a game from everyone's docs, under current names:
// hop: [{ name, best }] highest first; rally: [{ name, cleared, total }],
// most levels first, then the fastest total time over those levels;
// jam (one song and difficulty: level): [{ name, best }] highest first;
// stack, catch (3.6): [{ name, best, ms }] highest first; putt: [{ name,
// cleared, total }], most holes first, then the fewest strokes over them;
// Infinite (mode: 'infinite'): [{ name, best, ms }] farthest first (gaps,
// meters or points; ms: how long the run lasted). defense (3.11, one map
// and difficulty: level): [{ name, best, stars }] highest first. mode: the difficulty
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
    if (BEAT_GAMES.includes(game)) {
      const v = d[game]?.[String(level)];
      const best = v?.score;
      if (whole(best) && best > 0 && beatFits(level, v.v)) rows.push({ name, best: Math.min(best, beatMax(game, level)), at: v.at || 0 });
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
    if (SCORE_GAMES.includes(game)) {
      const v = mergeBests({ [game]: { [mode]: d[game]?.[mode] } })[game][mode];
      if (v) rows.push({ name, best: v.best, ms: v.ms, at: d[game][mode].at || 0 });
      continue;
    }
    if (game === 'defense') {
      const v = mergeBests({ defense: { [mode]: { [level]: d.defense?.[mode]?.[String(level)] } } }).defense[mode]?.[String(level)];
      if (v) rows.push({ name, best: v.score, stars: v.stars, at: d.defense[mode][String(level)].at || 0 });
      continue;
    }
    if (game === 'putt') {
      const raw = puttOf(d, mode);
      const p = mergeBests({ putt: { [mode]: raw } }).putt[mode] || {};
      const cleared = puttCleared(p);
      if (!cleared) continue;
      let total = 0;
      let at = 0;
      for (let i = 1; i <= cleared; i++) {
        total += p[String(i)];
        at = Math.max(at, raw[String(i)]?.at || 0);
      }
      rows.push({ name, cleared, total, at });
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
  if (game === 'hop' || game === 'jam' || game === 'defense' || BEAT_GAMES.includes(game) || SCORE_GAMES.includes(game) || mode === INFINITE) rows.sort((a, b) => b.best - a.best || a.at - b.at || a.name.localeCompare(b.name));
  // Rally (time) and Putt (strokes): most cleared, then the lowest total.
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
