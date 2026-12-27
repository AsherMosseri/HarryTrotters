// The Match log's order and numbers (RunsView.jsx), kept apart from the page
// so a test can check them (scripts/test-match-log.mjs).
//
//   byRunOrder    oldest first: by date, then match number (Q before P, as
//                 numbers, a playoff series game by game); a day's practice
//                 runs come before its matches, in the order they were logged.
//                 Before, a day's runs came out in the order they were typed
//                 in, so one event read Q37, Q26, Q12 and another Q16, Q23.
//   emptyRun      a run saved with no points entered (the form saves blanks as 0)
//   runAverages   the numbers on top, leaving out empty runs: two practices
//                 saved with no points pulled "Average auto" from 18 to 15
//   shortEvents   past event days with fewer than QUALS_PER_EVENT
//                 qualification matches logged

// A league meet has 5 qualification matches per team.
export const QUALS_PER_EVENT = 5;

const ms = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const num = (v) => Number(v) || 0;

// "Q12" → [0, 12, 0]; "P2-1" → [1, 2, 1]; "12" counts as Q12. null for no number.
function matchKey(label) {
  const m = /^\s*([QP])?\s*(\d{1,4})(?:\s*-\s*(\d{1,2}))?\s*$/i.exec(String(label || ''));
  if (!m) return null;
  return [m[1] && m[1].toUpperCase() === 'P' ? 1 : 0, Number(m[2]), Number(m[3] || 0)];
}
const isMatch = (r) => r?.type === 'match';

export function byRunOrder(a, b) {
  const d = String(a.date || '').localeCompare(String(b.date || ''));
  if (d) return d;
  const ka = isMatch(a) ? matchKey(a.matchNumber) : null;
  const kb = isMatch(b) ? matchKey(b.matchNumber) : null;
  // Practice runs (and matches with no number) first, then numbered matches.
  if (!ka !== !kb) return ka ? 1 : -1;
  if (ka && kb) for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  return ms(a.createdAt) - ms(b.createdAt) || String(a.id || '').localeCompare(String(b.id || ''));
}

export const runTotal = (r) => num(r?.auto) + num(r?.teleop) + num(r?.endgame);
// No points entered: Auto, TeleOp and Endgame all blank or 0.
export const emptyRun = (r) => !(num(r?.auto) || num(r?.teleop) || num(r?.endgame));

// runs: oldest first (byRunOrder). null with no runs.
export function runAverages(runs = []) {
  if (!runs.length) return null;
  const scored = runs.filter((r) => !emptyRun(r));
  const avg = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
  const recent = scored.slice(-5);
  return {
    recent: avg(recent.map(runTotal)),
    recentN: recent.length,
    best: Math.max(...runs.map(runTotal)),
    auto: avg(scored.map((r) => num(r.auto))),
    counted: scored.length,
    empty: runs.length - scored.length,
  };
}

// Past event days (before today, 'YYYY-MM-DD') where fewer than `want`
// qualification matches are logged: [{ date, count }], oldest first. The same
// match logged twice counts once; playoffs and practice runs don't count.
export function shortEvents(runs = [], today, want = QUALS_PER_EVENT) {
  const by = new Map();
  for (const r of runs) {
    if (!isMatch(r) || !r.date || !(r.date < today)) continue;
    const k = matchKey(r.matchNumber);
    if (k && k[0] === 1) continue;
    const id = k ? `Q${k[1]}` : `run:${r.id}`;
    by.set(r.date, (by.get(r.date) || new Set()).add(id));
  }
  return [...by]
    .filter(([, set]) => set.size < want)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, set]) => ({ date, count: set.size }));
}
