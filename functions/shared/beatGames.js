// Three more rhythm games on Pet Jam's music (3.8): Beat Run, Beat Pads and
// Pit Drums. They play the same songs (shared/petjam.js), at the same six
// difficulties, timed by the same clock, and their charts come from the
// music the same way Pet Jam's do: nothing is left to chance, so a song and
// a difficulty always give the same chart on every phone and on the server
// (the score checks in shared/petgames.js need the most each chart can score).
//
// Every note is a sound you hear:
// - Beat Run: your pet runs on its own; it jumps over what's on the ground
//   on each sung note (Pet Jam's chart at that difficulty, both singers,
//   one note at a time), glides over a gap on a long held note, and ducks
//   under a drone on a snare hit where nobody sings (from Normal up).
// - Beat Pads: tap targets on a play area. Each sung note is a target:
//   time moves along a path left and right, pitch moves it up and down, a
//   long note is a slide; from Harder up a harmony is a second target.
// - Pit Drums: the band's drums (bandOf): the kick and low toms are the left
//   paw (the low drum), the snare and high tom the right paw (the high drum),
//   a crash (or a kick with a snare, from Hard up) both at once (a big hit),
//   and a snare roll is a drumroll you mash.
//
// A chart: { game, song, diff, notes, items, max, player, holds, rolls,
// seconds, rating }. notes: [{ t (seconds from the first beat), step, lane,
// kind ('tap' | 'hold' | 'roll'), hold (seconds), need (a roll's hits), src,
// midi?, x?, y?, path? }] in time order. lane: Run 0 jump, 1 duck; Pit Drums
// 0 left, 1 right (-1 for a roll: either paw); Beat Pads -1 (any tap on the
// target). Items: a tap, a hold's start and its end, a roll; 300 points each.

import { DIFFS, ITEM_MAX, MIN_LANE_GAP, POINTS, SONGS, STEPS_PER_BAR, bandOf, chartFor, layoutOf, ratingOf, songOf, starsOf, stepSeconds } from './petjam.js';

export const BEAT_GAMES = ['run', 'pads', 'drums'];
export const BEAT_NAMES = { run: 'Beat Run', pads: 'Beat Pads', drums: 'Pit Drums' };
// Which charts a best was set on (like Pet Jam's JAM_GEN): a best from a
// chart that has changed since no longer counts.
export const BEAT_GEN = 1;

// How each difficulty is charted.
// Run: gap, the least time (s) from one obstacle (or the end of a glide) to
// the next; glide, the shortest held note that becomes a gap to glide over;
// duck: which snare hits are drones to duck ('back' beats 2 and 4, 'all'
// any full snare on an eighth, or none).
export const RUN_RULES = {
  easy: { gap: 0.6, glide: 0.8, duck: null },
  normal: { gap: 0.4, glide: 0.5, duck: 'back' },
  hard: { gap: 0.3, glide: 0.42, duck: 'back' },
  harder: { gap: 0.24, glide: 0.36, duck: 'all' },
  wayharder: { gap: 0.19, glide: 0.32, duck: 'all' },
  impossible: { gap: 0.15, glide: 0.28, duck: 'all' },
  // 3.9: closer still, and a duck on every full snare, sixteenths too.
  nightmare: { gap: 0.1, glide: 0.2, duck: 'sixteenths' },
};
// Pads: gap between taps, slide (the shortest held note that is a slide),
// most (targets at once), approach (seconds a target shows before its time).
export const PAD_RULES = {
  easy: { gap: 0.5, slide: 0.7, most: 1, approach: 1.4 },
  normal: { gap: 0.25, slide: 0.45, most: 1, approach: 1.15 },
  hard: { gap: 0.18, slide: 0.38, most: 1, approach: 0.95 },
  harder: { gap: 0.15, slide: 0.32, most: 2, approach: 0.8 },
  wayharder: { gap: 0.12, slide: 0.28, most: 2, approach: 0.68 },
  impossible: { gap: 0.1, slide: 0.24, most: 2, approach: 0.56 },
  nightmare: { gap: 0.09, slide: 0.2, most: 2, approach: 0.5 },
};
// Drums: grid (only hits on every `grid` steps: 4 beats, 2 eighths, 1
// sixteenths, 0.5 32nds), lane (least time between hits on one paw), any
// (between any two hits), both ('crash': only a crash is a big hit;
// 'all': a kick with a snare too), toms, ghosts (quiet snares), roll (the
// shortest snare roll, s, that is a drumroll, and hits a second it needs).
export const DRUM_RULES = {
  easy: { grid: 4, lane: 0.5, any: 0.42, both: 'crash', toms: false, ghosts: false, roll: null },
  normal: { grid: 2, lane: 0.28, any: 0.22, both: 'crash', toms: false, ghosts: false, roll: { min: 0.3, rate: 5 } },
  hard: { grid: 1, lane: 0.19, any: 0.14, both: 'all', toms: false, ghosts: false, roll: { min: 0.25, rate: 6 } },
  harder: { grid: 1, lane: 0.15, any: 0.11, both: 'all', toms: true, ghosts: false, roll: { min: 0.22, rate: 7 } },
  wayharder: { grid: 1, lane: 0.12, any: 0.09, both: 'all', toms: true, ghosts: true, roll: { min: 0.2, rate: 8 } },
  impossible: { grid: 0.5, lane: MIN_LANE_GAP, any: 0.07, both: 'all', toms: true, ghosts: true, roll: { min: 0.18, rate: 10 } },
  // 3.9: closer hits, quicker rolls, and the hi-hat's off-beats on the right paw.
  nightmare: { grid: 0.5, lane: MIN_LANE_GAP, any: 0.05, both: 'all', toms: true, ghosts: true, roll: { min: 0.15, rate: 12 }, hats: 8 },
};
const RULES = { run: RUN_RULES, pads: PAD_RULES, drums: DRUM_RULES };
export const beatRules = (game, diff) => RULES[game]?.[diff] || null;
// The tightest any difficulty can go (after loosening, below): the least
// time between two obstacles, two taps, two hits on one paw or any two hits.
export const FLOORS = { run: 0.1, pads: 0.09, drums: { lane: MIN_LANE_GAP, any: 0.05 } };
const DUCKS = [null, 'back', 'all', 'sixteenths'];
// The hi-hat's places in a bar, in the order they join (rules.hats: how
// many): the off-beat eighths first (the last one leads into the next bar),
// then the sixteenths, then the beats.
const HAT_ORDER = [14, 6, 10, 2, 15, 7, 11, 3, 13, 5, 9, 1, 12, 4, 8, 0];

// Each difficulty is strictly harder than the one below it (more notes,
// more items, a higher rating). It starts from its own rules, never looser
// than the one below's, and if that isn't harder (a slow song with few
// notes to add), it loosens step by step, always in the same order, until
// it is: closer spacing (down to FLOORS), then more of the music (Run: a
// duck on any full snare; Pads: harmonies; Pit Drums: 32nds, toms, quiet
// snares, then the hi-hat on the right paw).
function variants(game, rules, prev) {
  const out = [];
  const k = 0.88;
  if (game === 'run') {
    const base = prev
      ? { ...rules, gap: Math.min(rules.gap, prev.gap), glide: Math.min(rules.glide, prev.glide), duck: DUCKS[Math.max(DUCKS.indexOf(rules.duck), DUCKS.indexOf(prev.duck))] }
      : { ...rules };
    out.push(base);
    if (!prev) return out;
    let r = base;
    while (r.gap * k >= FLOORS.run) out.push((r = { ...r, gap: round6(r.gap * k) }));
    for (let i = DUCKS.indexOf(r.duck) + 1; i < DUCKS.length; i++) out.push((r = { ...r, duck: DUCKS[i] }));
    out.push({ ...r, gap: FLOORS.run, glide: round6(r.glide * 0.8) });
  } else if (game === 'pads') {
    const base = prev ? { ...rules, gap: Math.min(rules.gap, prev.gap), slide: Math.min(rules.slide, prev.slide), most: Math.max(rules.most, prev.most), approach: Math.min(rules.approach, prev.approach) } : { ...rules };
    out.push(base);
    if (!prev) return out;
    let r = base;
    while (r.gap * k >= FLOORS.pads) out.push((r = { ...r, gap: round6(r.gap * k) }));
    if (r.most < 2) out.push((r = { ...r, most: 2 }));
    out.push({ ...r, gap: FLOORS.pads, slide: round6(r.slide * 0.8) });
  } else {
    const roll = (a, b) => (!a ? b : !b ? a : { min: Math.min(a.min, b.min), rate: Math.max(a.rate, b.rate) });
    const base = prev
      ? {
          ...rules,
          grid: Math.min(rules.grid, prev.grid),
          lane: Math.min(rules.lane, prev.lane),
          any: Math.min(rules.any, prev.any),
          both: rules.both === 'all' || prev.both === 'all' ? 'all' : 'crash',
          toms: rules.toms || prev.toms,
          ghosts: rules.ghosts || prev.ghosts,
          roll: roll(rules.roll, prev.roll),
          hats: Math.max(rules.hats || 0, prev.hats || 0),
        }
      : { ...rules };
    out.push(base);
    if (!prev) return out;
    let r = base;
    while (r.lane * k >= FLOORS.drums.lane || r.any * k >= FLOORS.drums.any)
      out.push((r = { ...r, lane: round6(Math.max(FLOORS.drums.lane, r.lane * k)), any: round6(Math.max(FLOORS.drums.any, r.any * k)) }));
    if (r.grid > 1) out.push((r = { ...r, grid: r.grid / 2 }));
    if (r.grid > 1) out.push((r = { ...r, grid: r.grid / 2 }));
    if (r.both !== 'all') out.push((r = { ...r, both: 'all' }));
    if (!r.toms) out.push((r = { ...r, toms: true }));
    if (!r.ghosts) out.push((r = { ...r, ghosts: true }));
    if (r.grid > 0.5) out.push((r = { ...r, grid: 0.5 }));
    for (let i = (r.hats || 0) + 1; i <= HAT_ORDER.length; i++) out.push((r = { ...r, hats: i }));
  }
  return out;
}
const harderThan = (c, prev) => !prev || (c.player > prev.player && c.items > prev.items && c.rating > prev.rating + 1e-9);

const round6 = (x) => Math.round(x * 1e6) / 1e6;
// A song of your own (3.8, src/petgames/ownSong) brings its drums and its
// length (song.own); the nine have theirs made from the song.
const bandFor = (song) => (song.own ? song.own.band : bandOf(song));
const stepsOf = (song) => (song.own ? song.own.steps : layoutOf(song).steps);

// The tune, one note a moment: Pet Jam's chart at a difficulty (both
// singers), each moment's sung note (not its harmonies), with its harmonies
// kept apart. [{ t, step, hold, midi, src, who, harm: [{ midi }] }]
function sungLine(jam) {
  const out = [];
  for (const n of jam.notes) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.t - n.t) < 1e-6 && last.who === n.who) {
      if (n.src === 'harmony') last.harm.push({ midi: n.midi });
      continue;
    }
    out.push({ t: n.t, step: n.step, hold: n.hold, midi: n.midi, src: n.src, who: n.who, harm: [] });
  }
  return out;
}

// Keeps notes at least `gap` apart (from the end of a held one), tune notes
// first: a touch is kept only where it doesn't push out a tune note.
// holdOf(n): how long n is held here (0 for a tap).
function spaced(list, gap, holdOf) {
  const kept = [];
  for (const n of list) {
    const last = kept[kept.length - 1];
    const end = last ? last.t + holdOf(last) : -Infinity;
    if (n.t - end >= gap - 1e-9) {
      kept.push(n);
      continue;
    }
    // A tune note beats the touch just before it, if the one before that leaves room.
    if (n.src === 'lead' && last && last.src !== 'lead') {
      const prev = kept[kept.length - 2];
      if (!prev || n.t - (prev.t + holdOf(prev)) >= gap - 1e-9) kept[kept.length - 1] = n;
    }
  }
  return kept;
}

// ---------- Beat Run ----------
function runChart(song, diff, rules, jam) {
  const line = sungLine(jam);
  const holdOf = (n) => (n.hold >= rules.glide - 1e-9 ? n.hold : 0);
  const jumps = spaced(line, rules.gap, holdOf).map((n) => ({ t: n.t, step: n.step, lane: 0, kind: holdOf(n) ? 'hold' : 'tap', hold: holdOf(n), src: 'sung', midi: n.midi }));
  const notes = [...jumps];
  if (rules.duck) {
    const sps = stepSeconds(song);
    // A snare hit where nobody sings: duck under a drone.
    const snares = bandFor(song).filter((e) => e.part === 'snare' && e.v >= 1 && (rules.duck === 'sixteenths' ? e.step % 1 === 0 : rules.duck === 'all' ? e.step % 2 === 0 : e.step % 8 === 4));
    for (const e of snares) {
      const t = round6(e.step * sps);
      const clear = notes.every((n) => (n.t >= t ? n.t - t >= rules.gap - 1e-9 : t - (n.t + n.hold) >= rules.gap - 1e-9));
      if (clear) notes.push({ t, step: e.step, lane: 1, kind: 'tap', hold: 0, src: 'snare' });
    }
  }
  return notes.sort((a, b) => a.t - b.t);
}

// ---------- Beat Pads ----------
// Positions on a 0-1 play area (x left to right, y top to bottom). A path
// runs left and right (bouncing at the sides), moving on with time (and at
// least a target's width each note); a note's height is its pitch (higher
// is up). A slide runs along the path for its length.
export const PAD_R = 0.055; // a target's radius, as a share of the area's width
const PAD_STEP = 2.3 * PAD_R; // the least distance from one target to the next
const PAD_SPEED = 0.42; // the path's speed, area widths a second
const PAD_EDGE = 0.08;
function padsChart(song, diff, rules, jam, range) {
  const holdOf = (n) => (n.hold >= rules.slide - 1e-9 ? n.hold : 0);
  return padsLayout(spaced(sungLine(jam), rules.gap, holdOf), rules, holdOf, range);
}
// Where each target goes, never on top of one still on the play area (from
// `approach` seconds before its time to the end of its slide, and a little
// after while it fades): the path's next spot if that's clear, else further
// along it or back the other way, else a little up or down. Always the same.
const SHOW_AFTER = 0.15; // a hit target fades out for this long
const CLEAR = 2.15 * PAD_R; // the least distance between two targets' centers
function along(pts) {
  // A target's center, or points along its slide.
  if (pts.length < 2) return pts;
  const [[x0, y0], [x1, y1]] = pts;
  return [0, 0.25, 0.5, 0.75, 1].map((f) => [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f]);
}
function walk(x, dir, d) {
  // Along the path, bouncing off the sides.
  let nx = x + dir * d;
  let nd = dir;
  if (nx > 1 - PAD_EDGE) {
    nx = 2 * (1 - PAD_EDGE) - nx;
    nd = -1;
  } else if (nx < PAD_EDGE) {
    nx = 2 * PAD_EDGE - nx;
    nd = 1;
  }
  return [round6(nx), nd];
}
function padsLayout(kept, rules, holdOf, range) {
  const [lo, hi] = range;
  const yOf = (midi) => round6(0.18 + 0.64 * (1 - (midi - lo) / Math.max(1, hi - lo)));
  const clampY = (y) => round6(Math.max(0.08, Math.min(0.92, y)));
  let x = 0.2;
  let dir = 1;
  let lastEnd = null;
  const notes = [];
  const pts = (n) => along(n.path || [[n.x, n.y]]);
  const clear = (cand, t) =>
    notes.every((o) => o.t + o.hold + SHOW_AFTER <= t - rules.approach || pts(o).every(([ax, ay]) => cand.every(([bx, by]) => Math.hypot(ax - bx, ay - by) >= CLEAR - 1e-9)));
  // A spot for a target at t with height y (and a slide of `len` from it): [x, dir, y, path end x, dir after].
  function place(t, y, d, len) {
    const tries = [];
    for (const k of [1, 1.5, 2, 2.5, 3, 4])
      for (const sd of [dir, -dir]) {
        const [cx, cd] = walk(x, sd, d * k);
        tries.push([cx, cd, y]);
      }
    for (const j of [1, -1, 2, -2, 3, -3]) {
      const [cx, cd] = walk(x, dir, d);
      tries.push([cx, cd, clampY(y + j * CLEAR)]);
    }
    let first = null;
    for (const [cx, cd, cy] of tries) {
      const [ex, ed] = len ? walk(cx, cd, len) : [cx, cd];
      const cand = along(len ? [[cx, cy], [ex, cy]] : [[cx, cy]]);
      const spot = { x: cx, y: cy, ex, ed };
      if (!first) first = spot;
      if (clear(cand, t)) return spot;
    }
    return first;
  }
  for (const n of kept) {
    const d = lastEnd == null ? 0 : Math.max(PAD_STEP, Math.min(0.3, (n.t - lastEnd) * PAD_SPEED));
    const hold = holdOf(n);
    const len = hold ? Math.max(PAD_STEP, Math.min(0.34, hold * PAD_SPEED)) : 0;
    const spot = place(n.t, yOf(n.midi), d, len);
    x = spot.ex;
    dir = spot.ed;
    const note = { t: n.t, step: n.step, lane: -1, kind: hold ? 'hold' : 'tap', hold, src: 'sung', midi: n.midi, x: spot.x, y: spot.y };
    // A slide runs along the path for its length.
    if (hold) note.path = [[spot.x, spot.y], [spot.ex, spot.y]];
    notes.push(note);
    // A harmony: a second target above or below (whichever is clear).
    if (rules.most > 1 && !hold && n.harm.length) {
      const up = n.harm[0].midi > n.midi;
      const ys = [spot.y + (up ? -1 : 1) * 2.6 * PAD_R, spot.y + (up ? 1 : -1) * 2.6 * PAD_R].map(clampY).filter((hy) => Math.abs(hy - spot.y) >= CLEAR - 1e-9);
      const hy = ys.find((v) => clear([[spot.x, v]], n.t));
      if (hy != null) notes.push({ t: n.t, step: n.step, lane: -1, kind: 'tap', hold: 0, src: 'harmony', midi: n.harm[0].midi, x: spot.x, y: hy });
    }
    lastEnd = n.t + hold;
  }
  return notes;
}

// ---------- Pit Drums ----------
// Each drum the band hits: [{ step, lane, part, v }] (lane 0 low, 1 high).
function drumHits(song, rules) {
  const out = [];
  for (const e of bandFor(song)) {
    if (e.part === 'kick') out.push({ step: e.step, lane: 0, part: 'kick', v: e.v });
    else if (e.part === 'snare') out.push({ step: e.step, lane: 1, part: 'snare', v: e.v });
    else if (e.part === 'tom') out.push({ step: e.step, lane: e.pitch === 'h' ? 1 : 0, part: 'tom', v: e.v });
    else if (e.part === 'crash') out.push({ step: e.step, lane: 2, part: 'crash', v: e.v });
    else if ((e.part === 'hat' || e.part === 'open') && rules.hats && e.step % 1 === 0 && HAT_ORDER.slice(0, rules.hats).includes(e.step % STEPS_PER_BAR)) out.push({ step: e.step, lane: 1, part: 'hat', v: 1 });
  }
  // The hi-hat only where no other drum hits (it fills in, it never turns a kick into a big hit).
  const drum = new Set(out.filter((h) => h.part !== 'hat').map((h) => h.step));
  return out.filter((h) => h.part !== 'hat' || !drum.has(h.step));
}
function drumsChart(song, diff, rules) {
  const sps = stepSeconds(song);
  const hits = drumHits(song, rules);
  // Drumrolls: four or more snare hits in a row, each a sixteenth or less apart.
  const rolls = [];
  if (rules.roll) {
    const sn = hits.filter((h) => h.part === 'snare').sort((a, b) => a.step - b.step);
    let i = 0;
    while (i < sn.length) {
      let j = i;
      while (j + 1 < sn.length && sn[j + 1].step - sn[j].step <= 1 + 1e-9) j++;
      const run = sn.slice(i, j + 1);
      const len = (run[run.length - 1].step - run[0].step + 0.5) * sps;
      if (run.length >= 4 && run.some((h) => h.step % 1) && len >= rules.roll.min - 1e-9) rolls.push({ from: run[0].step, to: run[run.length - 1].step + 0.5, count: run.length });
      i = j + 1;
    }
  }
  const inRoll = (step) => rolls.some((r) => step >= r.from - 1e-9 && step < r.to + 1e-9);
  // Each moment's hits, in the order they're kept: the big hits (a crash),
  // then the beats, the eighths, the sixteenths and last the quiet ones.
  const moments = new Map();
  for (const h of hits) {
    if (h.step % rules.grid > 1e-9) continue;
    if (h.part === 'tom' && !rules.toms) continue;
    if (h.part === 'snare' && h.v < 0.5 && !rules.ghosts) continue;
    if (inRoll(h.step)) continue;
    if (!moments.has(h.step)) moments.set(h.step, { step: h.step, lanes: new Set(), crash: false, quiet: true, parts: new Set() });
    const m = moments.get(h.step);
    if (h.part === 'crash') m.crash = true;
    else m.lanes.add(h.lane);
    m.parts.add(h.part);
    if ((h.part !== 'snare' && h.part !== 'hat') || h.v >= 0.5) m.quiet = false;
  }
  const only = (p) => m => m.parts.size === 1 && m.parts.has(p);
  const rank = (m) => (m.crash ? 0 : m.step % 4 === 0 ? 1 : m.step % 2 === 0 ? 2 : m.step % 1 === 0 ? 3 : 4) + (m.quiet ? 5 : 0) + (only('tom')(m) ? 2 : 0) + (only('hat')(m) ? 8 : 0);
  const list = [...moments.values()]
    .map((m) => {
      // A crash is both paws; a kick with a snare only from Hard up (else the snare).
      let lanes = m.crash ? [0, 1] : [...m.lanes].sort();
      if (!m.crash && lanes.length === 2 && rules.both !== 'all') lanes = [1];
      return { ...m, lanes, t: round6(m.step * sps) };
    })
    .filter((m) => m.lanes.length)
    .sort((a, b) => rank(a) - rank(b) || a.step - b.step);
  const kept = [];
  const fits = (m) =>
    kept.every((k) => {
      const dt = Math.abs(k.t - m.t);
      if (dt < 1e-9) return false;
      if (dt < rules.any - 1e-9) return false;
      return !(dt < rules.lane - 1e-9 && k.lanes.some((l) => m.lanes.includes(l)));
    }) && rollsClear(m.t);
  const rollT = rolls.map((r) => ({ t: round6(r.from * sps), end: round6(r.to * sps), ...r }));
  function rollsClear(t) {
    return rollT.every((r) => t <= r.t - rules.any - 1e-9 || t >= r.end + rules.any - 1e-9);
  }
  for (const m of list) if (fits(m)) kept.push(m);
  const notes = [];
  for (const m of kept)
    for (const lane of m.lanes) notes.push({ t: m.t, step: m.step, lane, kind: 'tap', hold: 0, src: m.crash ? 'crash' : [...m.parts].filter((p) => p !== 'crash').sort().join('+'), big: m.lanes.length > 1 || undefined });
  for (const r of rollT) {
    const len = r.end - r.t;
    // Hits it needs: the roll's rate, never more than the roll itself has.
    const need = Math.max(2, Math.min(r.count, Math.floor(len * rules.roll.rate)));
    notes.push({ t: r.t, step: r.from, lane: -1, kind: 'roll', hold: round6(len), need, src: 'roll' });
  }
  return notes.sort((a, b) => a.t - b.t || a.lane - b.lane);
}

// The lowest and highest sung note of a song (for Beat Pads' heights).
function pitchRange(song) {
  if (song.own) return song.own.range;
  const ms = layoutOf(song).melody.map((n) => n.midi);
  return [Math.min(...ms) - 2, Math.max(...ms) + 2];
}

// A game's chart for a song (any song: the nine, or one of your own, 3.8) at
// a difficulty. jam: the song's Pet Jam chart at that difficulty, when
// there is one already (made from the song otherwise).
// The difficulties are made in order (each needs the one below it), and
// kept with the song (a WeakMap: one of your own songs goes when it does).
// jamOf(diff): the song's Pet Jam chart at a difficulty (chartFor when left out).
const made = new WeakMap();
export function beatChartFor(game, song, diff, { jamOf = null } = {}) {
  if (!song || !beatRules(game, diff)) return null;
  if (!made.has(song)) made.set(song, new Map());
  const memo = made.get(song);
  const key = `${game}:${diff}`;
  if (memo.has(key)) return memo.get(key);
  const di = DIFFS.indexOf(diff);
  const below = di > 0 ? beatChartFor(game, song, DIFFS[di - 1], { jamOf }) : null;
  const seconds = stepsOf(song) * stepSeconds(song);
  const range = game === 'pads' ? pitchRange(song) : null;
  const jamAt = (d) => (game === 'drums' ? null : jamOf ? jamOf(d) : chartFor(song, d));
  const make = (jamDiff) => {
    const jam = jamAt(jamDiff);
    let chart = null;
    for (const rules of variants(game, beatRules(game, diff), below?.rules)) {
      const notes = game === 'drums' ? drumsChart(song, diff, rules) : game === 'run' ? runChart(song, diff, rules, jam) : padsChart(song, diff, rules, jam, range);
      chart = { ...finish(game, song, diff, notes, seconds), rules };
      if (harderThan(chart, below)) break;
    }
    // Still not harder: the chart below, with every bit more of the music
    // that fits at the tightest spacing.
    if (!harderThan(chart, below)) {
      const rules = { ...chart.rules, more: true };
      chart = { ...finish(game, song, diff, superset(game, song, below, rules, jam, range), seconds), rules };
    }
    return game === 'drums' ? chart : { ...chart, jamDiff };
  };
  // Run and Pads follow the tune Pet Jam sings at this difficulty (the
  // singers sing it: chart.jamDiff). Where that tune has less in it than
  // the one below's, they keep the one below's tune.
  let chart = make(diff);
  if (game !== 'drums' && below && !harderThan(chart, below) && below.jamDiff !== diff) chart = make(below.jamDiff);
  // A slow song can run out: every note of its tune (or every drum) already
  // in the chart below, at the tightest spacing. Then this one has the same
  // notes (never fewer) and is harder by how it plays (jam.js PLAY_RULES:
  // faster, tighter, a miss costs more), marked full.
  if (below && !harderThan(chart, below)) chart = { ...chart, rules: { ...chart.rules, full: true } };
  memo.set(key, chart);
  return chart;
}

// The chart below's notes, plus whatever else fits at the floors: Run and
// Pads the sung notes (tune notes first) and Run every full snare as a
// duck; Pit Drums every drum hit (the hi-hat's sixteenths last).
function superset(game, song, below, rules, jam, range) {
  const sps = stepSeconds(song);
  const fits = (list, c, gap) => list.every((n) => Math.abs(n.t - c.t) > 1e-9 && (n.t >= c.t ? n.t - (c.t + c.hold) >= gap - 1e-9 : c.t - (n.t + n.hold) >= gap - 1e-9));
  // Only what's sung at this difficulty (the singers sing this chart's tune).
  const sung = new Set((jam?.notes || []).map((n) => `${n.t.toFixed(5)}:${n.midi}`));
  const heard = (n) => sung.has(`${n.t.toFixed(5)}:${n.midi}`);
  // A glide is kept only where this tune holds that note just as long.
  const held = new Set((jam?.notes || []).map((n) => `${n.t.toFixed(5)}:${n.midi}:${n.hold.toFixed(5)}`));
  const glides = (n) => n.kind !== 'hold' || held.has(`${n.t.toFixed(5)}:${n.midi}:${n.hold.toFixed(5)}`);
  if (game === 'run') {
    const notes = below.notes.filter((n) => n.lane === 1 || (heard(n) && glides(n))).map((n) => ({ ...n }));
    const line = sungLine(jam).sort((a, b) => (a.src === 'lead' ? 0 : 1) - (b.src === 'lead' ? 0 : 1) || a.t - b.t);
    for (const n of line) {
      const c = { t: n.t, step: n.step, lane: 0, kind: 'tap', hold: 0, src: 'sung', midi: n.midi };
      if (fits(notes, c, FLOORS.run)) notes.push(c);
    }
    for (const e of bandFor(song))
      if (e.part === 'snare' && e.v >= 1 && e.step % 1 === 0) {
        const c = { t: round6(e.step * sps), step: e.step, lane: 1, kind: 'tap', hold: 0, src: 'snare' };
        if (fits(notes, c, FLOORS.run)) notes.push(c);
      }
    return notes.sort((a, b) => a.t - b.t);
  }
  if (game === 'pads') {
    const picks = [];
    for (const n of below.notes) {
      if (!heard(n)) continue;
      if (n.src === 'harmony') {
        const main = picks[picks.length - 1];
        if (main && Math.abs(main.t - n.t) < 1e-9) main.harm.push({ midi: n.midi });
      } else picks.push({ t: n.t, step: n.step, hold: n.hold, midi: n.midi, src: 'lead', harm: [] });
    }
    const line = sungLine(jam).sort((a, b) => (a.src === 'lead' ? 0 : 1) - (b.src === 'lead' ? 0 : 1) || a.t - b.t);
    for (const n of line) {
      const c = { ...n, hold: 0 };
      if (fits(picks, c, FLOORS.pads)) picks.push(c);
    }
    picks.sort((a, b) => a.t - b.t);
    return padsLayout(picks, rules, (n) => n.hold, range);
  }
  const notes = below.notes.map((n) => ({ ...n }));
  const hits = drumHits(song, { ...rules, toms: true, ghosts: true, hats: HAT_ORDER.length }).filter((h) => h.part !== 'snare' || h.v >= 0.5 || rules.ghosts);
  const rank = (h) => (h.part === 'hat' ? 1 : 0);
  hits.sort((a, b) => rank(a) - rank(b) || a.step - b.step);
  const taps = () => notes.filter((n) => n.kind !== 'roll');
  for (const h of hits) {
    const t = round6(h.step * sps);
    const lanes = h.lane === 2 ? [0, 1] : [h.lane];
    const ok =
      taps().every((n) => Math.abs(n.t - t) > 1e-9 && (Math.abs(n.t - t) >= FLOORS.drums.any - 1e-9 || false) && (Math.abs(n.t - t) >= FLOORS.drums.lane - 1e-9 || !lanes.includes(n.lane))) &&
      notes.filter((n) => n.kind === 'roll').every((r) => t <= r.t - FLOORS.drums.any || t >= r.t + r.hold + FLOORS.drums.any);
    if (ok) for (const lane of lanes) notes.push({ t, step: h.step, lane, kind: 'tap', hold: 0, src: h.part, big: lanes.length > 1 || undefined });
  }
  return notes.sort((a, b) => a.t - b.t || a.lane - b.lane);
}
// Counts, the most points and how hard it is, for a chart's notes.
export function finish(game, song, diff, notes, seconds) {
  const holds = notes.filter((n) => n.kind === 'hold').length;
  const rolls = notes.filter((n) => n.kind === 'roll').length;
  const items = notes.length + holds;
  const rating = ratingOf(
    notes.filter((n) => n.kind !== 'roll'),
    seconds,
  );
  return { game, song: song.id, diff, notes, player: notes.length, holds, rolls, items, max: items * ITEM_MAX, seconds, rating: round6(rating + rolls * 0.02) };
}

export const beatChartOf = (game, songId, diff) => beatChartFor(game, songOf(songId), diff);
export const beatStars = (chart) => starsOf(chart);

// ---------- scores ----------
// The same level numbers as Pet Jam's: song × 10 + the difficulty's place.
export const beatLevel = (songId, diff) => songId * 10 + DIFFS.indexOf(diff);
export function beatOfLevel(level) {
  if (!Number.isInteger(level)) return null;
  const song = songOf(Math.floor(level / 10));
  const diff = DIFFS[level % 10];
  return song && diff ? { song: song.id, diff } : null;
}
export const BEAT_LEVELS = SONGS.flatMap((s) => DIFFS.map((d) => beatLevel(s.id, d)));
export function beatMax(game, level) {
  const j = beatOfLevel(level);
  return j && BEAT_GAMES.includes(game) ? beatChartOf(game, j.song, j.diff).max : 0;
}
// A best set on generation `gen` still counts.
export const beatFits = (level, gen) => BEAT_LEVELS.includes(level) && Number.isInteger(gen) && gen >= BEAT_GEN;

// Points for a drumroll by how many of the hits it needs you made.
export function rollPoints(hits, need) {
  if (hits >= need) return POINTS.perfect;
  if (hits * 2 >= need) return POINTS.great;
  if (hits > 0) return POINTS.good;
  return 0;
}
export { STEPS_PER_BAR };
