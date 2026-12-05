// Pet Jam's Infinite (3.5): one endless song, made from a seed, played until
// you run out of breath. It is built a part at a time, each part in the
// style of one of the nine songs (its band, drums, bass and chords) with a
// new melody: band bars, then the rival sings and you answer, twice. Each
// part moves on to another song's style and key, a little faster than the
// last, and its chart gets busier: two parts at each difficulty, Easy to
// Impossible, then Impossible getting faster still. A part is charted like
// the nine songs (petjam.js chartFor, 3.7): its notes are what the singers
// sing (its new tune, with the difficulty's vocal touches locked to its
// style's drums), and its style's band plays underneath.
//
// Everything comes from the seed (no Math.random), so the same seed always
// gives the same song on any device, and the server can trust the most a
// second can score (JAM_INF_ITEMS_PER_SEC, checked in scripts/test-petjam.mjs).

import { DIFFS, SONGS, STEPS_PER_BAR, chartFor, rand01 } from './petjam.js';

// Parts in a row at each difficulty, and how the tempo climbs: part k plays
// at its song's tempo × (TEMPO_START + TEMPO_STEP × k), up to TEMPO_TOP and
// never past BPM_TOP.
export const PARTS_PER_DIFF = 2;
export const TEMPO_START = 0.85;
export const TEMPO_STEP = 0.04;
export const TEMPO_TOP = 1.5;
export const BPM_TOP = 200;
// Each round of the nine styles moves the key a little (semitones).
const KEY_SHIFTS = [0, 2, -3, 5, -2, 3, -5, 1, 4, -1];
// The most your notes (and hold ends) can come to in a second, on average
// from the start of a run, with room, and a few extra for a burst right at
// the start. The server's score check: shared/petgames.js infJamMax.
export const JAM_INF_ITEMS_PER_SEC = 12;
export const JAM_INF_ITEMS_EXTRA = 40;

// The nine songs in an order from the seed; each round of nine starts one
// later, so a style never plays twice in a row.
function orderOf(seed) {
  const R = rand01(`jam-inf:${seed}:order`);
  const order = SONGS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// Part k's plan: { k, song (one of the nine), level (a difficulty), bpm, root, bars }.
export function infPlan(seed, k, order = orderOf(seed)) {
  const n = SONGS.length;
  const round = Math.floor(k / n);
  const song = SONGS[order[(k + round) % n]];
  const level = DIFFS[Math.min(DIFFS.length - 1, Math.floor(k / PARTS_PER_DIFF))];
  const bpm = Math.min(BPM_TOP, Math.round(song.bpm * Math.min(TEMPO_TOP, TEMPO_START + TEMPO_STEP * k)));
  const root = song.root + KEY_SHIFTS[round % KEY_SHIFTS.length];
  const intro = k === 0 ? 2 : 1;
  return { k, song, level, bpm, root, intro, bars: intro + 8 };
}
const secondsOf = (plan) => (plan.bars * STEPS_PER_BAR * 60) / (plan.bpm * 4);

// ---------- a new melody in a song's style ----------
// A degree as a melody token (8 → ^1, 0 → v7).
function token(d) {
  const oct = Math.floor((d - 1) / 7);
  const base = (((d - 1) % 7) + 7) % 7 + 1;
  return (oct > 0 ? '^'.repeat(oct) : 'v'.repeat(-oct)) + base;
}
// The song's phrase `text` with the same rhythm and new notes: a walk
// around the chord that ends on a chord note. like: degrees to echo for the
// first half (your answer to the rival).
function rewrite(text, chords, R, like = null, shift = 0) {
  const toks = text.trim().split(/\s+/);
  const eighths = toks[0] === '8:';
  const res = eighths ? 2 : 1;
  const notesAt = [];
  let step = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === '8:' || t === '|') continue;
    if (t !== '-' && t !== '.') notesAt.push({ i, step });
    step += res;
  }
  const total = step;
  const out = [...toks];
  const degs = [];
  const home = (c) => (c > 5 ? c - 7 : c);
  let d = home(chords[0]) + [0, 2, 4][Math.floor(R() * 3)];
  notesAt.forEach((n, j) => {
    const bar = Math.floor(n.step / STEPS_PER_BAR);
    const chord = home(chords[bar % chords.length]);
    const last = j === notesAt.length - 1;
    if (like && j < like.length && n.step < total / 2) d = like[j] + shift;
    else if (last) {
      // End on the nearest note of the chord.
      const tones = [chord, chord + 2, chord + 4, chord + 7].sort((a, b) => Math.abs(a - d) - Math.abs(b - d));
      d = tones[0];
    } else if (j > 0) {
      const r = R();
      d += r < 0.34 ? 1 : r < 0.68 ? -1 : r < 0.8 ? 2 : r < 0.92 ? -2 : [chord, chord + 2, chord + 4][Math.floor(R() * 3)] - d;
    }
    while (d > 12) d -= 7;
    while (d < -1) d += 7;
    degs.push(d);
    out[n.i] = token(d);
  });
  return { text: out.join(' '), degrees: degs };
}

// Part k as a song of its own: { k, plan, song, start (seconds from the
// first beat), seconds, chart }. The chart's notes and voice are at the
// part's own time (add start). start: where the part begins (from infStarts).
export function infPart(seed, k, start = 0, order = orderOf(seed)) {
  const plan = infPlan(seed, k, order);
  const base = plan.song;
  const R = rand01(`jam-inf:${seed}:${k}`);
  const keys = Object.keys(base.phrases);
  const sung = base.form.filter((f) => f[0] !== 'n');
  const phrases = {};
  const form = [['n', plan.intro, sung[0][2]]];
  for (let p = 0; p < 2; p++) {
    const [, , chords] = sung[Math.floor(R() * sung.length)];
    const a = keys[Math.floor(R() * keys.length)];
    // Your answer has the rhythm of the phrase that answers it in the song (a → a2), if there is one.
    const b = base.phrases[`${a.replace(/2$/, '')}2`] ? `${a.replace(/2$/, '')}2` : a;
    const call = rewrite(base.phrases[a], chords, R);
    const answer = rewrite(base.phrases[b], chords, R, call.degrees, R() < 0.5 ? 0 : 2);
    phrases[`c${p}`] = call.text;
    phrases[`a${p}`] = answer.text;
    form.push(['r', `c${p}`, chords], ['p', `a${p}`, chords]);
  }
  // Every phrase of the nine songs is two bars.
  const song = {
    ...base,
    id: `inf:${seed}:${k}`,
    fresh: true,
    bpm: plan.bpm,
    root: plan.root,
    boss: false,
    phrases,
    form,
  };
  const chart = chartFor(song, plan.level, { salt: `:inf${seed}` });
  return { k, plan, song, start, seconds: chart.seconds, chart };
}

// An endless song: parts made as they're needed. track.upTo(t) makes sure
// every part that starts by song time t exists; track.parts lists them
// (each with beat0, the beats before it); track.at(t) is the part playing at t.
export function infTrack(seed) {
  const order = orderOf(seed);
  const parts = [];
  let end = 0;
  let beats = 0;
  const add = () => {
    const p = infPart(seed, parts.length, end, order);
    p.beat0 = beats;
    parts.push(p);
    end += p.seconds;
    beats += p.plan.bars * 4;
    return p;
  };
  return {
    seed,
    parts,
    get end() {
      return end;
    },
    upTo(t) {
      const made = [];
      while (end <= t || !parts.length) made.push(add());
      return made;
    },
    at(t) {
      if (!parts.length) add();
      let lo = 0;
      for (let i = parts.length - 1; i >= 0; i--)
        if (parts[i].start <= t) {
          lo = i;
          break;
        }
      return parts[lo];
    },
  };
}
// Where part k starts (seconds), without making the notes.
export function infStart(seed, k) {
  const order = orderOf(seed);
  let s = 0;
  for (let j = 0; j < k; j++) s += secondsOf(infPlan(seed, j, order));
  return s;
}
