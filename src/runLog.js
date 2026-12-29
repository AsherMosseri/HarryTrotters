// The Match log's order and numbers (RunsView.jsx), kept apart from the page
// so a test can check them (scripts/test-match-log.mjs).
//
//   byRunOrder    oldest first: by date, then match number (Q before P, as
//                 numbers, a playoff series game by game); a day's practice
//                 runs come before its matches, in the order they were logged.
//                 Before, a day's runs came out in the order they were typed
//                 in, so one event read Q37, Q26, Q12 and another Q16, Q23.
//   runPoints     the form's three boxes as numbers, and whether any was filled
//                 in (scored), so a real 0 isn't taken for a blank run
//   pointBoxes    a run's points as the form's boxes show them (padBoxes: the
//                 pit screen's)
//   emptyRun      a run saved with no points entered
//   runAverages   the numbers on top, leaving out empty runs: two practices
//                 saved with no points pulled "Average auto" from 18 to 15
//   chartRuns     the latest runs with points, for the chart (a run with none
//                 left a blank gap); chartLabels: the words under its bars
//   shortEvents   the latest past event day with fewer than QUALS_PER_EVENT
//                 qualification matches logged

import { teamDay } from '../functions/shared/coins.js';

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
const dayAfter = (day, n) => {
  const at = Date.parse(`${day}T12:00:00Z`);
  return at ? new Date(at + n * 86400000).toISOString().slice(0, 10) : '';
};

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
// No points entered: Auto, TeleOp and Endgame all blank or 0. Blanks and typed
// 0s are both saved as 0, so the Match log and the pit screen say which
// (scored); a run from before that has no scored and stays blank, unless the
// score is an official one. Someone clearing an official score is still
// clearing it: a save merges, so source stays, and scored is what they did.
export function emptyRun(r) {
  if (runTotal(r) > 0) return false;
  if (typeof r?.scored === 'boolean') return !r.scored;
  return r?.source !== 'official';
}
const BOXES = ['auto', 'teleop', 'endgame'];
export function runPoints(form) {
  const text = BOXES.map((k) => String(form?.[k] ?? '').trim());
  const [auto, teleop, endgame] = text.map((v) => Math.max(0, parseInt(v, 10) || 0));
  return { auto, teleop, endgame, scored: text.some(Boolean) };
}
// A run saved with no points opens with blank boxes, not three 0s: saving a
// note on it would turn those into a real 0.
export const pointBoxes = (run) => Object.fromEntries(BOXES.map((k) => [k, emptyRun(run) ? '' : (run?.[k] ?? '')]));

// The pit screen's boxes (words) for a match's saved score (match.ours): blank
// again if it was saved with no points, or Update would turn that into a 0.
export const padBoxes = (ours) => {
  const boxes = ours ? pointBoxes({ ...ours, source: ours.official ? 'official' : '' }) : {};
  return Object.fromEntries(BOXES.map((k) => [k, String(boxes[k] ?? '')]));
};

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

// ---------- the chart ----------
export const chartRuns = (runs = [], max = 20) => runs.filter((r) => !emptyRun(r)).slice(-max);

// Under each bar: the match ("Q8"), and its date once, under the first run of
// that day. band: how wide one run's column is, in px. A label with no room
// beside the last one is left out.
const STAGE = ['Q', 'P', 'F'];
const shortLabel = (r) => {
  if (!isMatch(r)) return '';
  const k = matchKey(r.matchNumber);
  return k ? `${STAGE[k[0]]}${k[1]}${k[2] ? `-${k[2]}` : ''}` : String(r.matchNumber || '').slice(0, 6);
};
export function chartLabels(runs = [], band = 40) {
  let runEnd = -Infinity;
  let dayEnd = -Infinity;
  return runs.map((r, i) => {
    const x = i * band;
    let run = shortLabel(r);
    const half = run.length * 3.5 + 2;
    if (run && x - half < runEnd) run = '';
    if (run) runEnd = x + half;
    let day = i && runs[i - 1].date === r.date ? '' : r.date || '';
    if (day && x - 24 < dayEnd) day = '';
    if (day) dayEnd = x + 24;
    return { run, day };
  });
}

// The latest `keep` past event days (before today, 'YYYY-MM-DD') where fewer
// than `want` qualification matches are logged: [{ date, count }], oldest
// first. An event day has a qualification match with a number, or a run
// scored from the match list (matchId); a day of matches with no number is
// someone logging practice as matches, not an event. The same match logged
// twice (or typed as "Q12" and "Qual 12") counts once; playoffs, practice runs
// and matches with no number don't count.
//
// Only a league meet has 5, so nothing is said about an event the match list
// (matches) shows with another number of qualification matches or with some
// still to play, or one that ran over two days in a row.
export function shortEvents(runs = [], today, want = QUALS_PER_EVENT, keep = 1, matches = []) {
  const by = new Map();
  for (const r of runs) {
    if (!isMatch(r) || !r.date || !(r.date < today)) continue;
    const k = matchKey(r.matchNumber);
    const id = k ? (k[0] === 0 ? `Q${k[1]}` : null) : r.matchId ? `id:${r.matchId}` : null;
    if (id) by.set(r.date, (by.get(r.date) || new Set()).add(id));
  }
  const listed = matches.filter((m) => m?.time && matchKey(m.label)?.[0] === 0).map((m) => ({ event: m.event || '', day: teamDay(m.time) }));
  const otherKind = (date) => {
    if (by.has(dayAfter(date, 1)) || by.has(dayAfter(date, -1))) return true;
    const events = new Set(listed.filter((m) => m.day === date).map((m) => m.event));
    // (Typed-in matches have no event: only that day's count together.)
    return [...events].some((e) => {
      const its = listed.filter((m) => m.event === e && (e || m.day === date));
      return its.length !== want || its.some((m) => m.day >= today);
    });
  };
  return [...by]
    .filter(([date, set]) => set.size < want && !otherKind(date))
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-keep)
    .map(([date, set]) => ({ date, count: set.size }));
}
