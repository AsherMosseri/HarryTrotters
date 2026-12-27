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
//   shortEvents   the latest past event day with fewer than QUALS_PER_EVENT
//                 qualification matches logged

// A league meet has 5 qualification matches per team.
export const QUALS_PER_EVENT = 5;

const ms = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const num = (v) => Number(v) || 0;

// A typed label → [stage, number, game]: qualifications (0), then playoffs
// and semifinals (1), then finals (2). "Q12", "Q 12", "Qual 12", "Match 12"
// and plain "12" are all [0, 12, 0]; "P2-1" and "SF2-1" are [1, 2, 1]; "F1" is
// [2, 1, 0]. null for a label with no number like these ("scrimmage").
const STAGES = [
  [/^(?:q|quals?|qualifications?|qualifiers?|match|m)$/, 0],
  [/^(?:p|playoffs?|sf|semis?|semi-?finals?)$/, 1],
  [/^(?:f|finals?)$/, 2],
];
export function matchKey(label) {
  const m = /^\s*([a-z]+(?:-[a-z]+)?)?\s*[#.]?\s*(\d{1,4})(?:\s*-\s*(\d{1,2}))?\s*$/i.exec(String(label || ''));
  if (!m) return null;
  const word = (m[1] || 'q').toLowerCase();
  const stage = STAGES.find(([re]) => re.test(word));
  if (!stage) return null;
  return [stage[1], Number(m[2]), Number(m[3] || 0)];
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

// The latest `keep` past event days (before today, 'YYYY-MM-DD') where fewer
// than `want` qualification matches are logged: [{ date, count }], oldest
// first. An event day has a qualification match with a number, or a run
// scored from the match list (matchId); a day of matches with no number is
// someone logging practice as matches, not an event. The same match logged
// twice (or typed as "Q12" and "Qual 12") counts once; playoffs, practice runs
// and matches with no number don't count.
export function shortEvents(runs = [], today, want = QUALS_PER_EVENT, keep = 1) {
  const by = new Map();
  for (const r of runs) {
    if (!isMatch(r) || !r.date || !(r.date < today)) continue;
    const k = matchKey(r.matchNumber);
    const id = k ? (k[0] === 0 ? `Q${k[1]}` : null) : r.matchId ? `id:${r.matchId}` : null;
    if (id) by.set(r.date, (by.get(r.date) || new Set()).add(id));
  }
  return [...by]
    .filter(([, set]) => set.size < want)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-keep)
    .map(([date, set]) => ({ date, count: set.size }));
}
