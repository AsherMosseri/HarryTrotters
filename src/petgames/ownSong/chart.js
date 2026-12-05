// Play your own song (3.8): charts for a song from this device, made from
// its analysis (analyze.js), never at random, so the same file always
// gets the same charts.
//
// - The beat grid: song time 0 is a bar's first beat at or just before the
//   song starts, so steps (sixteenths) line up with the beats like the
//   built-in songs.
// - Notes go only where something clearly starts (an onset), snapped to
//   the beats on Easy, the eighths on Normal (and the strongest sixteenths
//   from Hard), every sixteenth from Harder. Each difficulty keeps every
//   note of the one below and adds more, closer together.
// - A part that comes back (the same sound a whole number of bars later)
//   is charted exactly like the first time.
// - Lanes follow the tune: higher goes right, the same note stays in its
//   lane, with one map for each two bars. Long notes are holds; two at
//   once only on the hardest hits, from Harder.
// - Pet Jam's rules for what a hand can do: MIN_LANE_GAP, JACK_MAX.
import { DIFFS, ITEM_MAX, JACK_FAST, JACK_MAX, MIN_LANE_GAP, STEPS_PER_BAR, STEPS_PER_BEAT, ratingOf } from '../../../functions/shared/petjam.js';
import { PITCH_EVERY, frameAt, frameTime, novelty } from './analyze.js';

// grid: 4 beats, 2 eighths, 1 sixteenths. strong: the least onset (a share
// of the song's strong ones). fine: on Hard, a sixteenth needs this much.
// gap: the least time between notes. hold: the shortest hold (0 none).
// dbl: two at once on a beat this strong (none below Harder).
export const OWN_RULES = {
  easy: { grid: 4, strong: 0.5, gap: 0.42, hold: 0, most: 1 },
  normal: { grid: 2, strong: 0.4, gap: 0.2, hold: 0.5, most: 1 },
  hard: { grid: 2, strong: 0.3, gap: 0.14, hold: 0.42, most: 1, fine: 0.7 },
  harder: { grid: 1, strong: 0.25, gap: 0.11, hold: 0.36, most: 2, dbl: 0.95 },
  wayharder: { grid: 1, strong: 0.18, gap: 0.095, hold: 0.3, most: 2, dbl: 0.85 },
  impossible: { grid: 1, strong: 0.12, gap: MIN_LANE_GAP, hold: 0.26, most: 3, dbl: 0.75 },
  // 3.9: softer sounds too, shorter holds, and more two at once.
  nightmare: { grid: 1, strong: 0.07, gap: MIN_LANE_GAP, hold: 0.22, most: 3, dbl: 0.6 },
};
// Below this, there's not much beat to follow (findGrid's beatiness).
export const WEAK_BEAT = 3;
// Each part's first beat repeats this exactly (chroma, and onsets).
const SAME_CHROMA = 0.9;
const SAME_HITS = 0.16;

const round6 = (x) => Math.round(x * 1e6) / 1e6;

// The song as Pet Jam sees it: { bpm, beat0 } (the grid, maybe nudged),
// name, and the analysis. Returns { song, charts(diff) }.
export function ownSong(feats, { name = 'Your song', hash = '', bpm = feats.grid.bpm, beat0 = feats.grid.beat0 } = {}) {
  const spb = 60 / bpm;
  const sps = spb / STEPS_PER_BEAT;
  const bar = spb * 4;
  // Song time 0: a bar's start at or before the file's start (file time = t + lead).
  const lead = round6(beat0 - bar * Math.ceil(beat0 / bar - 1e-6));
  const steps = Math.ceil((feats.seconds - lead) / sps);
  const beats = Math.ceil(steps / STEPS_PER_BEAT);
  const st = stepFeatures(feats, { sps, lead, steps });
  const copy = repeatsOf(feats, st, { spb, lead, beats });
  const band = bandOf(st, copy);
  const pitched = st.pitch.filter((p) => p > 0).sort((a, b) => a - b);
  const range = pitched.length ? [pitched[Math.floor(pitched.length * 0.05)] - 2, pitched[Math.floor(pitched.length * 0.95)] + 2] : [55, 79];
  const song = {
    id: 'own',
    own: { hash, band, steps, range, lead, copy, weak: feats.grid.beatiness < WEAK_BEAT },
    name,
    bpm: round6(bpm),
    beat0,
    stage: bpm >= 160 ? 'glitch' : bpm >= 135 ? 'strobe' : bpm >= 108 ? 'night' : 'bench',
    style: 'own',
    mood: 'Yours',
    seconds: round6(steps * sps),
  };
  const charts = new Map();
  const chartAt = (diff) => {
    if (!charts.has(diff)) {
      const di = DIFFS.indexOf(diff);
      const below = di > 0 ? chartAt(DIFFS[di - 1]) : null;
      charts.set(diff, makeChart(song, st, copy, diff, below));
    }
    return charts.get(diff);
  };
  return { song, chart: chartAt };
}

// ---------- what happens on each sixteenth ----------
// For each step: on (how strong an onset, about 0-1.5), lo/md/hi (the same,
// for the low, middle and high sounds), pitch (MIDI, 0 none, of the note
// that starts there), sus (how long that note lasts, seconds).
function stepFeatures(feats, { sps, lead, steps }) {
  const o = novelty(feats);
  const bands = { lo: novelty(feats, 'lo'), md: novelty(feats, 'md'), hi: novelty(feats, 'hi') };
  const n = o.length;
  const on = new Float32Array(steps);
  const at = new Int32Array(steps).fill(-1);
  // Each peak in the onsets goes to its nearest sixteenth (the strongest
  // one there wins).
  for (let f = 2; f < n - 2; f++) {
    const v = o[f];
    if (v <= 0 || v < o[f - 1] || v < o[f - 2] || v <= o[f + 1] || v <= o[f + 2]) continue;
    const s = Math.round((frameTime(feats, f) - lead) / sps);
    if (s < 0 || s >= steps) continue;
    if (v > on[s]) {
      on[s] = v;
      at[s] = f;
    }
  }
  const strong = percentile(on.filter((v) => v > 0), 0.9) || 1;
  const sc = {};
  for (const b of ['lo', 'md', 'hi']) {
    const peaks = [];
    for (let s = 0; s < steps; s++) if (at[s] >= 0) peaks.push(peakNear(bands[b], at[s]));
    sc[b] = percentile(peaks, 0.9) || 1;
  }
  const lo = new Float32Array(steps);
  const md = new Float32Array(steps);
  const hi = new Float32Array(steps);
  const pitch = new Float32Array(steps);
  const sus = new Float32Array(steps);
  for (let s = 0; s < steps; s++) {
    if (at[s] < 0) continue;
    lo[s] = Math.min(1.5, peakNear(bands.lo, at[s]) / sc.lo);
    md[s] = Math.min(1.5, peakNear(bands.md, at[s]) / sc.md);
    hi[s] = Math.min(1.5, peakNear(bands.hi, at[s]) / sc.hi);
    // All of it, or the middle sounds alone (where a tune mostly is).
    on[s] = Math.min(1.5, Math.max(on[s] / strong, 0.85 * md[s]));
  }
  // The note that starts at each onset: the middle pitch just after it,
  // and how long the pitch then holds (until it moves, or the next onset).
  const pt = (p) => frameTime(feats, p * PITCH_EVERY);
  const pf = feats.pitch.length;
  for (let s = 0; s < steps; s++) {
    if (at[s] < 0) continue;
    const t = s * sps + lead;
    // (the note's start: until just before the next onset that's strong in
    // the middle sounds, or four seconds)
    let nextOn = t + 4;
    for (let k = s + 1; k < Math.min(steps, s + 64); k++)
      if (on[k] >= 0.2) {
        nextOn = k * sps + lead;
        break;
      }
    const p0 = Math.max(0, Math.ceil(frameAt(feats, t + 0.03) / PITCH_EVERY));
    const p1 = Math.min(pf - 1, Math.floor(frameAt(feats, Math.min(t + 0.16, nextOn)) / PITCH_EVERY));
    const got = [];
    for (let p = p0; p <= p1; p++) if (feats.pitch[p]) got.push(feats.pitch[p] / 2);
    if (got.length < 2) continue;
    got.sort((a, b) => a - b);
    const m = Math.round(got[got.length >> 1]);
    pitch[s] = m;
    let p = p1 + 1;
    let miss = 0;
    while (p < pf && pt(p) < t + 4) {
      const q = feats.pitch[p] / 2;
      if (q && Math.abs(q - m) <= 0.75) miss = 0;
      else if (++miss > 1) break;
      p++;
    }
    sus[s] = Math.max(0, pt(p - 1 - miss) - t);
  }
  return { steps, sps, lead, on, lo, md, hi, pitch, sus };
}
function peakNear(a, f) {
  let m = 0;
  for (let d = -2; d <= 2; d++) m = Math.max(m, a[f + d] || 0);
  return m;
}
function percentile(arr, p) {
  if (!arr.length) return 0;
  const a = Float32Array.from(arr).sort();
  return a[Math.min(a.length - 1, Math.floor(a.length * p))];
}

// ---------- parts that come back ----------
// copy[beat]: the earlier beat this one is a copy of (a whole number of
// bars before, the same chroma and the same hits, and a beat next to it
// the same too), or -1. Copies of copies point to the first time.
function repeatsOf(feats, st, { spb, lead, beats }) {
  const chroma = [];
  const pf = feats.pitch.length;
  for (let i = 0; i < beats; i++) {
    const v = new Float32Array(12);
    const p0 = Math.max(0, Math.ceil(frameAt(feats, i * spb + lead) / PITCH_EVERY));
    const p1 = Math.min(pf - 1, Math.floor(frameAt(feats, (i + 1) * spb + lead) / PITCH_EVERY));
    for (let p = p0; p <= p1; p++) for (let c = 0; c < 12; c++) v[c] += feats.chroma[p * 12 + c];
    let m = 0;
    for (let c = 0; c < 12; c++) m += v[c] * v[c];
    m = Math.sqrt(m) || 1;
    for (let c = 0; c < 12; c++) v[c] /= m;
    chroma.push(v);
  }
  const hits = (i, k) => {
    let d = 0;
    for (let s = 0; s < STEPS_PER_BEAT; s++) {
      const a = i * STEPS_PER_BEAT + s;
      const b = k * STEPS_PER_BEAT + s;
      d += Math.abs(Math.min(1, st.on[a] || 0) - Math.min(1, st.on[b] || 0)) + 0.5 * (Math.abs(Math.min(1, st.lo[a] || 0) - Math.min(1, st.lo[b] || 0)) + Math.abs(Math.min(1, st.hi[a] || 0) - Math.min(1, st.hi[b] || 0)));
      if ((st.pitch[a] > 0) !== (st.pitch[b] > 0) || (st.pitch[a] > 0 && Math.abs(st.pitch[a] - st.pitch[b]) > 0.5)) d += 0.25;
    }
    return d / (STEPS_PER_BEAT * 2);
  };
  const same = (i, k) => {
    if (i < 0 || k < 0 || i >= beats) return false;
    let c = 0;
    for (let j = 0; j < 12; j++) c += chroma[i][j] * chroma[k][j];
    return c >= SAME_CHROMA && hits(i, k) <= SAME_HITS;
  };
  const copy = new Int32Array(beats).fill(-1);
  for (let i = 4; i < beats; i++) {
    // Nearest first (the same bar again), then further back.
    for (let L = 4; L <= i; L += 4) {
      const k = i - L;
      if (!same(i, k)) continue;
      if (!same(i - 1, k - 1) && !same(i + 1, k + 1)) continue;
      copy[i] = copy[k] >= 0 ? copy[k] : k;
      break;
    }
  }
  return copy;
}

// ---------- the drums, for Pit Drums and Beat Run ----------
// Like Pet Jam's bands: [{ step, part, v }], the kick from the low sounds,
// the snare from the high and middle ones, a crash on a bar's first beat
// when everything hits hard; the hi-hat the rest of the highs.
function bandOf(st, copy) {
  const out = [];
  const beatsOf = (b) => {
    const ev = [];
    for (let k = 0; k < STEPS_PER_BEAT; k++) {
      const s = b * STEPS_PER_BEAT + k;
      if (s >= st.steps || st.on[s] < 0.12) continue;
      const lo = st.lo[s];
      const hi = Math.max(st.hi[s], 0.8 * st.md[s]);
      if (s % STEPS_PER_BAR === 0 && lo >= 0.9 && hi >= 0.9 && st.on[s] >= 1) ev.push({ k, part: 'crash', v: 1 });
      if (lo >= 0.45 && lo >= hi * 0.8) ev.push({ k, part: 'kick', v: lo >= 0.7 ? 1 : 0.4 });
      else if (hi >= 0.45 && st.md[s] >= 0.3) ev.push({ k, part: 'snare', v: hi >= 0.65 ? 1 : 0.4 });
      else if (st.hi[s] >= 0.25) ev.push({ k, part: 'hat', v: 1 });
    }
    return ev;
  };
  const memo = new Map();
  for (let b = 0; b < copy.length; b++) {
    const src = copy[b] >= 0 ? copy[b] : b;
    if (!memo.has(src)) memo.set(src, beatsOf(src));
    for (const e of memo.get(src)) out.push({ step: b * STEPS_PER_BEAT + e.k, part: e.part, v: e.v });
  }
  return out;
}

// ---------- the Pet Jam chart ----------
// Harder than the one below: more notes, more to do, and a higher rating.
const harderThan = (c, prev) => !prev || (c.player > prev.player && c.items > prev.items && c.rating > prev.rating + 1e-6);
// The chart at a difficulty: its rules, or with fewer holds (a hold
// takes the place of the notes under it) when that's what makes it harder
// than the one below. If nothing does, the song has run out (every onset
// is in already): the one with the most, marked full (harder by how it
// plays: jam.js PLAY_RULES).
function makeChart(song, st, copy, diff, below) {
  const R = OWN_RULES[diff];
  let best = null;
  for (const rules of [R, { ...R, hold: R.hold * 1.5 }, { ...R, hold: 0 }]) {
    const c = chartWith(song, st, copy, diff, below, rules);
    if (harderThan(c, below)) return c;
    if (!best || c.items > best.items) best = c;
  }
  return { ...best, rules: { ...best.rules, full: true } };
}
function chartWith(song, st, copy, diff, below, R) {
  const { sps, steps } = st;
  const beats = copy.length;
  const keepBelow = new Set(below ? below.notes.filter((n) => !n.jump).map((n) => n.step) : []);
  const belowSteps = [...keepBelow].sort((a, b) => a - b);
  // The next note from below after step s (a new note leaves it room).
  const nextBelow = (s) => {
    let lo = 0;
    let hi = belowSteps.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (belowSteps[m] <= s) lo = m + 1;
      else hi = m;
    }
    return belowSteps[lo] ?? Infinity;
  };
  // 1. When: beat by beat, the notes below, then the strongest onsets that
  // fit; a note that sings on (from Normal) is a hold, and nothing else
  // starts until it ends. A copied beat takes its first time's notes.
  const picked = new Map(); // beat -> [[step offset, hold]]
  const times = []; // [step, hold], in order
  // A new note: a different pitch, starting in the middle sounds.
  const fresh = (s, from) => st.pitch[s] > 0 && Math.abs(st.pitch[s] - st.pitch[from]) >= 1 && st.md[s] >= 0.4;
  const ok = (s) => {
    const last = times[times.length - 1];
    if (!last) return true;
    const dt = (s - last[0]) * sps;
    if (dt < R.gap - 1e-6) return false;
    // During a hold, only a new note (the hold then ends before it).
    return !last[1] || dt - last[1] >= R.gap - 1e-6 || fresh(s, last[0]);
  };
  const holdFor = (s) => (R.hold && st.pitch[s] > 0 && st.md[s] >= 0.4 && st.sus[s] >= R.hold ? round6(Math.min(st.sus[s], 4)) : 0);
  for (let b = 0; b < beats; b++) {
    const src = copy[b];
    const base = b * STEPS_PER_BEAT;
    let mine;
    if (src >= 0 && picked.has(src)) {
      mine = [];
      for (const [k, h] of picked.get(src))
        if (ok(base + k)) {
          mine.push([k, h]);
          times.push([base + k, h]);
        }
    } else {
      const cands = [];
      for (let k = 0; k < STEPS_PER_BEAT; k++) {
        const s = base + k;
        if (s >= steps) break;
        const was = keepBelow.has(s);
        const v = st.on[s];
        const onGrid = s % R.grid === 0 || (R.fine && v >= R.fine);
        if (was || (onGrid && v >= R.strong)) cands.push({ k, v: was ? 9 + v : v });
      }
      // The strongest first (the notes below first of all)...
      const take = [];
      for (const c of cands.sort((x, y) => y.v - x.v || x.k - y.k)) {
        const s = base + c.k;
        if (take.some((k) => Math.abs(k - c.k) * sps < R.gap - 1e-6)) continue;
        if (c.v < 9 && (nextBelow(s) - s) * sps < R.gap - 1e-6) continue;
        take.push(c.k);
      }
      // ...then in order, each one checked against the last.
      mine = [];
      for (const k of take.sort((x, y) => x - y))
        if (ok(base + k)) {
          const h = holdFor(base + k);
          mine.push([k, h]);
          times.push([base + k, h]);
        }
      picked.set(b, mine);
    }
  }
  // 2. A hold ends in time for the next note (or is a tap).
  const notes = times.map(([s, h], i) => {
    const next = times[i + 1]?.[0] ?? steps;
    let hold = h ? round6(Math.min(h, (next - s) * sps - Math.max(R.gap, MIN_LANE_GAP))) : 0;
    if (hold < R.hold) hold = 0;
    return { s, hold };
  });
  // 3. Lanes, from the tune.
  const lanes = lanesOf(notes, st, copy, R);
  // 4. Two at once, on the hardest beats.
  const out = [];
  // (a drum hit with no pitch of its own: the tune's last note, for Beat Pads' heights)
  let lastMidi = Math.round((song.own.range[0] + song.own.range[1]) / 2);
  notes.forEach((n, i) => {
    const t = round6(n.s * sps);
    const lane = lanes[i];
    if (lane < 0) return;
    const pitched = st.pitch[n.s] > 0;
    if (pitched) lastMidi = st.pitch[n.s];
    out.push({ who: 'p', lane, step: n.s, len: n.hold ? Math.max(1, Math.round(n.hold / sps)) : 1, t, hold: n.hold, midi: lastMidi, src: pitched ? 'lead' : 'drum' });
  });
  if (R.dbl) {
    // (a copied beat: as its first time)
    const srcOf = (step) => {
      const b = copy[Math.floor(step / STEPS_PER_BEAT)];
      return b >= 0 ? b * STEPS_PER_BEAT + (step % STEPS_PER_BEAT) : -1;
    };
    const strongAt = (k) => st.on[k] >= R.dbl && st.lo[k] >= 0.6 && Math.max(st.hi[k], st.md[k]) >= 0.6;
    const byLane = [0, 1, 2, 3].map((l) => out.filter((n) => n.lane === l).map((n) => [n.t, n.t + n.hold]));
    // Room in lane l at t: its gap both ways, and no fourth quick one in a row.
    const room = (l, t) => {
      const list = byLane[l];
      if (!list.every(([a, e]) => t - e >= MIN_LANE_GAP - 1e-6 || a - t >= MIN_LANE_GAP - 1e-6)) return false;
      const ts = list.map(([a]) => a).concat(t).sort((x, y) => x - y);
      const i = ts.indexOf(t);
      let run = 1;
      for (let k = i; k > 0 && ts[k] - ts[k - 1] < JACK_FAST; k--) run++;
      for (let k = i; k + 1 < ts.length && ts[k + 1] - ts[k] < JACK_FAST; k++) run++;
      return run <= JACK_MAX;
    };
    const dblAt = new Map(); // step -> the second lane
    const adds = [];
    for (const n of out) {
      if (n.step % STEPS_PER_BEAT || n.hold) continue;
      const src = srcOf(n.step);
      let want;
      if (src >= 0) want = dblAt.has(src) ? [dblAt.get(src)] : [];
      else want = strongAt(n.step) ? [3 - n.lane, n.lane < 2 ? n.lane + 2 : n.lane - 2].filter((l) => l !== n.lane) : [];
      for (const l of want) {
        const during = out.some((m) => m.hold && m.t < n.t && m.t + m.hold > n.t - MIN_LANE_GAP + 1e-6);
        if (during || !room(l, n.t)) continue;
        adds.push({ ...n, lane: l, jump: true, src: 'accent' });
        byLane[l].push([n.t, n.t]);
        dblAt.set(n.step, l);
        break;
      }
    }
    out.push(...adds);
    out.sort((a, b) => a.t - b.t || (a.jump ? 1 : 0) - (b.jump ? 1 : 0) || a.lane - b.lane);
  }
  return { ...finish(song, diff, out, steps * sps), rules: R };
}

// Which lane each note goes in: for each two bars, the notes' pitches in
// order, low to high across the lanes (the same note, the same lane); a
// drum hit with no pitch goes by its sound (low on the left). Then Pet
// Jam's hand rules: never a lane again sooner than MIN_LANE_GAP after
// its last note ends, and at most JACK_MAX quick ones in a row.
function lanesOf(notes, st, copy, R) {
  const { sps } = st;
  const lanes = new Array(notes.length).fill(1);
  const span = STEPS_PER_BAR * 2;
  const laneByStep = new Map();
  const state = [0, 1, 2, 3].map(() => ({ end: -Infinity, t: -Infinity, run: 0 }));
  let i = 0;
  while (i < notes.length) {
    const w = Math.floor(notes[i].s / span);
    let j = i;
    while (j < notes.length && Math.floor(notes[j].s / span) === w) j++;
    // This window's pitch map.
    const ps = [...new Set(notes.slice(i, j).map((n) => st.pitch[n.s]).filter((p) => p > 0))].sort((a, b) => a - b);
    const k = ps.length;
    const laneOfPitch = (p) => {
      const r = ps.indexOf(p);
      if (k <= 4) return Math.max(0, Math.min(3, Math.round(((r + 0.5) / k) * 4 - 0.5)));
      return Math.min(3, Math.floor((r * 4) / k));
    };
    let alt = 0;
    for (let x = i; x < j; x++) {
      const n = notes[x];
      const b = Math.floor(n.s / STEPS_PER_BEAT);
      const src = copy[b];
      const t = n.s * sps;
      let lane;
      const firstTime = src >= 0 ? laneByStep.get(src * STEPS_PER_BEAT + (n.s % STEPS_PER_BEAT)) : undefined;
      if (firstTime != null) lane = firstTime;
      else if (st.pitch[n.s] > 0) lane = laneOfPitch(st.pitch[n.s]);
      else {
        // No tune: low sounds left, high sounds right, taking turns.
        const low = st.lo[n.s] >= Math.max(st.hi[n.s], st.md[n.s]);
        lane = (low ? 0 : 2) + (alt++ % 2);
      }
      // The hand rules.
      const ok = (l) => t - state[l].end >= MIN_LANE_GAP - 1e-6 && !(t - state[l].t < JACK_FAST && state[l].run >= JACK_MAX);
      if (!ok(lane)) {
        const prev = x > 0 ? lanes[x - 1] : lane;
        const order = [lane + 1, lane - 1, lane + 2, lane - 2, lane + 3, lane - 3].filter((l) => l >= 0 && l < 4);
        // Toward where the tune is going, if it's going anywhere.
        const dir = st.pitch[n.s] && x > 0 && st.pitch[notes[x - 1].s] ? Math.sign(st.pitch[n.s] - st.pitch[notes[x - 1].s]) : 0;
        order.sort((a, c) => (dir ? (Math.sign(a - prev) === dir ? 0 : 1) - (Math.sign(c - prev) === dir ? 0 : 1) : 0));
        lane = order.find(ok) ?? -1; // (no lane has room: left out)
      }
      lanes[x] = lane;
      laneByStep.set(n.s, lane);
      if (lane < 0) continue;
      const S = state[lane];
      S.run = t - S.t < JACK_FAST ? S.run + 1 : 1;
      S.t = t;
      S.end = t + n.hold;
    }
    i = j;
  }
  return lanes;
}

export function finish(song, diff, notes, seconds) {
  const holds = notes.filter((n) => n.hold > 0).length;
  const items = notes.length + holds;
  return {
    song: song.id,
    diff,
    own: true,
    notes,
    voice: [],
    player: notes.length,
    holds,
    items,
    max: items * ITEM_MAX,
    nps: seconds ? notes.length / seconds : 0,
    rating: ratingOf(notes, seconds),
    seconds: round6(seconds),
  };
}
