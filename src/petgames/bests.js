// The pet games' bests on this device (3.2), one record a person:
// { hop: score, rally: { [level]: ms }, jam: { [song level]: score } }, and
// since 3.5 the other difficulties and Infinite: { hopBy: { [mode]: score },
// rallyBy: { [mode]: { [level]: ms } }, inf: { [game]: { best, ms, seed } } }
// (hop and rally are Normal); since 3.6 stack and catch: { [mode]: { best, ms } }
// and putt: { [mode]: { [hole]: strokes } }; since 3.11 defense: { [mode]:
// { [map]: { score, stars, ms } } }. The server keeps them too, for the team boards
// (functions/petgames.js); this copy works offline and right away.
import { mergeBests } from '../../functions/shared/petgames.js';
import { personId } from '../data/diff.js';

export const localKey = (name) => `pet-games-v1-${personId(name || '')}`;
export function readLocal(name) {
  try {
    return mergeBests(JSON.parse(localStorage.getItem(localKey(name)) || 'null'));
  } catch {
    return mergeBests();
  }
}
// A finished game: keeps the better of the old best and this one. mode: a
// difficulty or 'infinite' (Normal when left out); extra: Infinite's { ms, seed }
// (and Pet Stack's and Pet Catch's ms at every difficulty, Pet Defense's { stars, ms }).
export function recordLocal(name, game, level, value, mode = 'normal', extra = {}) {
  const cur = readLocal(name);
  const k = String(level);
  let next = cur;
  if (mode === 'infinite') {
    const had = cur.inf[game];
    if (!had || value > had.best) next = { ...cur, inf: { ...cur.inf, [game]: { best: value, ms: extra.ms, ...(extra.seed != null ? { seed: extra.seed } : {}) } } };
  } else if (game === 'jam') next = { ...cur, jam: { ...cur.jam, [k]: Math.max(cur.jam[k] || 0, value) } };
  // 3.8: Beat Run, Beat Pads, Pit Drums: a best for each song and difficulty (like Pet Jam).
  else if (game === 'run' || game === 'pads' || game === 'drums') next = { ...cur, [game]: { ...cur[game], [k]: Math.max(cur[game][k] || 0, value) } };
  else if (game === 'stack' || game === 'catch') {
    // 3.6: { best, ms } for each difficulty (the server checks one against the other).
    const had = cur[game][mode];
    if (!had || value > had.best) next = { ...cur, [game]: { ...cur[game], [mode]: { best: value, ms: extra.ms } } };
  } else if (game === 'putt') {
    const at = cur.putt[mode] || {};
    next = { ...cur, putt: { ...cur.putt, [mode]: { ...at, [k]: Math.min(at[k] ?? Infinity, value) } } };
  } else if (game === 'defense') {
    // 3.11: the best score for each map and difficulty (with its time), and the most stars.
    const at = cur.defense[mode] || {};
    const had = at[k];
    const up = !had || value > had.score;
    const rec = { score: up ? value : had.score, stars: Math.max(extra.stars || 0, had?.stars || 0), ...((up ? extra.ms : had.ms) != null ? { ms: up ? extra.ms : had.ms } : {}) };
    next = { ...cur, defense: { ...cur.defense, [mode]: { ...at, [k]: rec } } };
  } else if (game === 'hop') next = mode === 'normal' ? { ...cur, hop: Math.max(cur.hop || 0, value) } : { ...cur, hopBy: { ...cur.hopBy, [mode]: Math.max(cur.hopBy[mode] || 0, value) } };
  else if (mode === 'normal') next = { ...cur, rally: { ...cur.rally, [k]: Math.min(cur.rally[k] ?? Infinity, value) } };
  else {
    const at = cur.rallyBy[mode] || {};
    next = { ...cur, rallyBy: { ...cur.rallyBy, [mode]: { ...at, [k]: Math.min(at[k] ?? Infinity, value) } } };
  }
  try {
    localStorage.setItem(localKey(name), JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
  return next;
}
