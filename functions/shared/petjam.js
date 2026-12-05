// Pet Jam (3.4): a four-lane rhythm sing-off between your pet and a rival
// (a teammate's pet or Trotbot). Everything here is plain data and math, so
// the phone and the server (petgames.js cleanScore) agree: the songs, written
// as code (tempo, key, chords, drums, bass and the lead melody), the charts
// made from each melody, the points and the grades.
//
// All the music is our own and is played by the phone's synth
// (src/petgames/jamAudio.js); nothing is recorded or sampled.
//
// A melody phrase is space-separated tokens, one per step: a scale degree
// 1-7 (^ an octave up, v an octave down), "-" to hold the note before, "."
// for a rest. "8:" at the start makes each token an eighth note; otherwise
// each is a sixteenth. "|" is just a bar line for reading.
//
// A song's form is blocks of [who, phrase or bars, chords]: "r" the rival
// sings, "p" you sing, "n" the band plays alone for that many bars.
// Charts are made only from the melody (no randomness), so a song and a
// difficulty always give the same notes.

import { DIFFS, MODE_NAMES } from './petModes.js';
import { hashSeed, seeded } from './rng.js';

export { DIFFS };
export const LANES = 4;
// The six difficulties (3.5; Easy, Normal and Hard since 3.4).
export const DIFF_NAMES = Object.fromEntries(DIFFS.map((d) => [d, MODE_NAMES[d]]));
// A number from 0 to 1, the same on every device for the same text.
export function rand01(text) {
  const r = seeded(hashSeed(text));
  return () => r.next() / 2 ** 32;
}
export const STEPS_PER_BEAT = 4;
export const STEPS_PER_BAR = 16;
export const COUNT_IN_BEATS = 4;

// Points for each judged item (a note, or the end of a hold).
export const POINTS = { perfect: 300, great: 200, good: 100, miss: 0 };
export const ITEM_MAX = POINTS.perfect;

// Scales as semitones from the key's root.
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

// ---------- the songs ----------
// root: the lead's key note (MIDI). chords: scale degrees, one a bar.
// drums/bass: one bar of 16 steps each (x a hit; for bass R root, F fifth,
// O octave, "-" hold, "." rest). style picks the band's sounds.
export const SONGS = [
  {
    id: 1,
    slug: 'bench',
    name: 'Bench Warmup',
    mood: 'Chill',
    place: 'The lab bench',
    blurb: 'A slow, sunny groove while the solder cools.',
    stage: 'bench',
    style: 'lofi',
    bpm: 90,
    root: 65, // F
    scale: 'major',
    sevenths: true,
    drums: {
      main: { k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      soft: { k: 'x.........x.....', s: '................', h: '..x...x...x...x.' },
    },
    bass: 'R-----R-F-----O-',
    phrases: {
      a: '8: 3 - 5 . 6 5 3 - | 2 - 3 . 1 - - .',
      a2: '8: 3 - 5 . 6 5 ^1 - | 7 - 6 . 5 - - .',
      b: '8: 6 . 6 5 6 - ^1 . | ^2 - ^1 6 5 - - .',
      b2: '8: 6 . 6 5 6 - 5 . | 3 - 2 1 2 - - .',
      c: '8: 1 2 3 5 . 3 5 6 | 5 - 3 - 2 - . .',
      c2: '8: 1 2 3 5 . 6 ^1 ^2 | ^1 - 6 - 5 - . .',
      d: '8: ^1 - 6 5 6 - 5 3 | 2 - 3 5 1 - - -',
    },
    form: [
      ['n', 2, [1, 6]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [4, 5]],
      ['r', 'b', [4, 5]],
      ['p', 'b2', [1, 6]],
      ['r', 'c', [1, 6]],
      ['p', 'c2', [4, 5]],
      ['n', 2, [4, 5]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [4, 5]],
      ['r', 'b', [4, 5]],
      ['p', 'b2', [1, 6]],
      ['r', 'c', [1, 6]],
      ['p', 'd', [4, 1]],
      ['n', 2, [1, 1]],
    ],
  },
  {
    id: 2,
    slug: 'pit',
    name: 'Pit Crew',
    mood: 'Upbeat',
    place: 'The pit',
    blurb: 'Fresh batteries, quick fixes, bouncy bass.',
    stage: 'pit',
    style: 'funk',
    bpm: 118,
    root: 67, // G
    scale: 'mixolydian',
    drums: {
      main: { k: 'x..x..x...x..x..', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx', o: '..............x.' },
      soft: { k: 'x.........x.....', s: '................', h: 'x.x.x.x.x.x.x.x.' },
    },
    bass: 'R..R..O.R.F.R..O',
    phrases: {
      a: '1 . 1 . 3 . 5 - 4 . 3 . 1 . . . | v7 . 1 . 2 . 3 - 2 . 1 . . . . .',
      a2: '1 . 1 . 3 . 5 - 6 . 5 . 3 . . . | 4 . 3 . 2 . 4 - 3 . 1 . . . . .',
      b: '5 . 5 6 5 . 3 . 4 - 3 . 1 . . . | 1 . 3 . 5 . ^1 - 7 . 5 . . . . .',
      b2: '5 . 5 6 5 . 3 . 4 - 3 . 4 . 5 . | 6 . 5 . 4 . 3 - 2 . 1 . . . . .',
      c: '3 3 . 3 . 2 3 . 5 . . 3 . 2 1 . | 3 3 . 3 . 2 3 . v7 . . 1 . . . .',
      c2: '5 5 . 5 . 4 5 . ^1 . . 7 . 5 4 . | 3 3 . 3 . 2 3 . 2 . . 1 . . . .',
      d: '1 . 3 . 5 . ^1 . 7 . 5 . 4 . 3 . | 2 . 4 . 3 . 2 . 1 - - - - . . .',
    },
    form: [
      ['n', 2, [1, 7]],
      ['r', 'a', [1, 7]],
      ['p', 'a2', [4, 1]],
      ['r', 'b', [1, 4]],
      ['p', 'b2', [4, 1]],
      ['r', 'c', [1, 7]],
      ['p', 'c2', [4, 1]],
      ['n', 2, [4, 5]],
      ['r', 'a', [1, 7]],
      ['p', 'a2', [4, 1]],
      ['r', 'c', [1, 7]],
      ['p', 'c2', [4, 1]],
      ['r', 'b', [1, 4]],
      ['p', 'b2', [4, 1]],
      ['r', 'c', [1, 7]],
      ['p', 'c2', [4, 1]],
      ['r', 'a', [1, 7]],
      ['p', 'd', [4, 1]],
      ['n', 2, [1, 1]],
    ],
  },
  {
    id: 3,
    slug: 'field',
    name: 'Match Day',
    mood: 'Fast',
    place: 'The competition field',
    blurb: 'Queue up, lights on, go go go.',
    stage: 'field',
    style: 'rock',
    bpm: 156,
    root: 64, // E
    scale: 'minor',
    drums: {
      main: { k: 'x.x...x.x.x...x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      soft: { k: 'x.......x.......', s: '................', h: 'x...x...x...x...' },
    },
    bass: 'R-R-R-R-R-R-F-O-',
    phrases: {
      a: '8: 1 1 3 1 5 - 4 3 | 2 2 3 2 v7 - . .',
      a2: '8: 1 1 3 1 5 - 6 5 | 4 3 2 3 1 - . .',
      b: '8: 5 5 6 5 3 - 1 3 | 4 4 5 4 2 - . .',
      b2: '8: 5 5 6 5 ^1 - 7 6 | 5 4 3 2 1 - . .',
      c: '8: ^1 7 6 5 6 5 4 3 | 4 3 2 1 v7 1 2 .',
      c2: '8: 3 4 5 6 7 6 5 3 | 4 5 6 7 ^1 - . .',
      d: '8: ^1 - 7 - 6 - 5 - | 6 5 4 3 1 - - -',
    },
    form: [
      ['n', 4, [1, 6, 3, 7]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [3, 7]],
      ['r', 'b', [1, 6]],
      ['p', 'b2', [3, 7]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [3, 7]],
      ['r', 'c', [6, 7]],
      ['p', 'c2', [6, 7]],
      ['n', 4, [1, 6, 3, 7]],
      ['r', 'b', [1, 6]],
      ['p', 'b2', [3, 7]],
      ['r', 'c', [6, 7]],
      ['p', 'c2', [6, 7]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [3, 7]],
      ['r', 'b', [1, 6]],
      ['p', 'b2', [3, 7]],
      ['r', 'c', [6, 7]],
      ['p', 'c2', [6, 7]],
      ['r', 'c', [6, 7]],
      ['p', 'd', [6, 1]],
      ['n', 2, [1, 1]],
    ],
  },
  {
    id: 4,
    slug: 'night',
    name: 'Night Shift',
    mood: 'Spooky',
    place: 'The lab at night',
    blurb: 'Just one more test run. Did that robot just blink?',
    stage: 'night',
    style: 'spooky',
    bpm: 100,
    root: 69, // A
    scale: 'harmonic',
    drums: {
      main: { k: 'x.........x.....', s: '........x.......', h: '..x...x...x...x.' },
      soft: { k: 'x...............', s: '................', h: '......x.......x.' },
    },
    bass: 'R-------F-------',
    phrases: {
      a: '8: 5 - 6 5 ^1 - 7 - | 6 5 3 - 2 1 . .',
      a2: '8: 5 - 6 5 ^1 - ^2 - | ^3 ^2 7 - ^1 - . .',
      b: '1 . 3 . 5 . 7 - - . 6 . 5 . 3 . | 4 . 6 . ^1 . 7 - - . 6 . 5 - - .',
      b2: '1 . 3 . 5 . 7 - - . ^1 . ^2 . 7 . | 6 . 4 . 2 . v7 - - . 1 - - - . .',
      c: '8: 3 . 3 2 3 . 5 . | v7 - 1 - 2 - . .',
      c2: '8: 3 . 3 4 5 . 6 . | 7 - 6 - 5 - . .',
      d: '8: ^1 7 6 5 4 3 2 1 | v7 - - - 1 - - -',
    },
    form: [
      ['n', 4, [1, 6, 4, 5]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [4, 5]],
      ['r', 'b', [1, 4]],
      ['p', 'b2', [6, 5]],
      ['r', 'c', [1, 6]],
      ['p', 'c2', [4, 5]],
      ['n', 2, [6, 5]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [4, 5]],
      ['r', 'b', [1, 4]],
      ['p', 'b2', [6, 5]],
      ['r', 'c', [1, 6]],
      ['p', 'd', [4, 5]],
      ['n', 2, [1, 1]],
    ],
  },
  {
    id: 5,
    slug: 'server',
    name: 'Overclock',
    mood: 'Boss',
    place: 'Trotbot’s server room',
    blurb: 'Trotbot has been practicing. All night. In the server room.',
    stage: 'server',
    style: 'edm',
    bpm: 140,
    root: 60, // C
    scale: 'phrygian',
    boss: true,
    drums: {
      main: { k: 'x...x...x...x...', s: '....x.......x...', h: 'xx.xxx.xxx.xxx.x', o: '..x...x...x...x.' },
      soft: { k: 'x...x...x...x...', s: '................', h: '..x...x...x...x.' },
    },
    bass: '..R-..R-..R-..O-',
    arp: true,
    phrases: {
      a: '1 . 1 . ^1 . 1 . 7 . 1 . 5 . 6 . | 1 . 1 . ^1 . 1 . 2 . 1 . v7 . . .',
      a2: '1 . 1 . ^1 . 1 . 7 . 1 . 5 . 6 . | 5 . 4 . 3 . 4 . 2 - - . 1 . . .',
      b: '5 5 . 5 6 . 5 . 3 . 4 . 2 . 1 . | 5 5 . 5 ^2 . ^1 . 7 . 6 . 5 . . .',
      b2: '5 5 . 5 6 . 5 . 3 . 4 . 5 . 6 . | 7 7 . 7 ^1 . 7 . 6 . 5 . 4 . . .',
      c: '^1 7 ^1 . 5 . 3 . ^1 7 ^1 . 6 . 4 . | 3 4 5 . 2 . v7 . 1 - - - . . . .',
      c2: '1 2 3 . 5 . 3 . 1 2 3 . 6 . 4 . | 5 6 7 . ^1 . ^2 . ^1 - - - . . . .',
      d: '5 . . 5 . . 5 . 6 . 5 . 4 . 3 . | 2 . . 2 . . 2 . 3 . 2 . 1 . . .',
      d2: '5 . . 5 . . 5 . 6 . 7 . ^1 . ^2 . | ^3 . . ^2 . . ^1 . 7 . 5 . ^1 - - -',
    },
    form: [
      ['n', 4, [1, 2, 1, 7]],
      ['r', 'a', [1, 2]],
      ['p', 'a2', [1, 7]],
      ['r', 'b', [6, 7]],
      ['p', 'b2', [6, 7]],
      ['r', 'c', [1, 2]],
      ['p', 'c2', [6, 7]],
      ['n', 4, [1, 2, 6, 7]],
      ['r', 'd', [1, 7]],
      ['p', 'd2', [6, 7]],
      ['r', 'a', [1, 2]],
      ['p', 'a2', [1, 7]],
      ['r', 'c', [1, 2]],
      ['p', 'c2', [6, 7]],
      ['r', 'b', [6, 7]],
      ['p', 'b2', [6, 7]],
      ['r', 'd', [1, 7]],
      ['p', 'd2', [1, 1]],
      ['n', 2, [1, 1]],
    ],
  },
];

export const SONG_IDS = SONGS.map((s) => s.id);
export const songOf = (id) => SONGS.find((s) => s.id === id) || null;

// ---------- reading the music ----------
const secPerStep = (song) => 60 / (song.bpm * STEPS_PER_BEAT);

// A scale degree (1-based, can go past 7 or below 1) to a MIDI note.
export function degreeToMidi(song, degree, octave = 0) {
  const sc = SCALES[song.scale] || SCALES.major;
  const d = degree - 1;
  const oct = Math.floor(d / 7);
  const idx = ((d % 7) + 7) % 7;
  return song.root + sc[idx] + 12 * (oct + octave);
}

// A phrase string to notes: [{ step, len, degree, midi }] (steps from the
// phrase's start) and its length in steps.
export function parsePhrase(song, text) {
  let res = 1;
  let body = text.trim();
  if (body.startsWith('8:')) {
    res = 2;
    body = body.slice(2);
  }
  const notes = [];
  let step = 0;
  let cur = null;
  for (const tok of body.split(/\s+/)) {
    if (!tok || tok === '|') continue;
    if (tok === '-') {
      if (cur) cur.len += res;
    } else if (tok === '.') {
      cur = null;
    } else {
      const m = /^([\^v]*)([1-7])$/.exec(tok);
      if (!m) throw new Error(`Bad melody token "${tok}" in ${song.slug}`);
      const shift = [...m[1]].reduce((n, c) => n + (c === '^' ? 1 : -1), 0);
      const degree = Number(m[2]) + 7 * shift;
      cur = { step, len: res, degree, midi: degreeToMidi(song, degree) };
      notes.push(cur);
    }
    step += res;
  }
  return { notes, steps: step };
}

// The whole song laid out: blocks with their start steps and bars, every
// melody note with its singer, and the song's length.
// { blocks: [{ who, start, bars, chords, notes }], melody: [{ who, step, len, midi, degree, block }], steps, bars }
// (A part of Infinite, song.fresh, keeps its layout on itself instead, so
// an endless song doesn't fill the cache.)
const layoutCache = new Map();
export function layoutOf(song) {
  if (song.fresh) return song.layout || (song.layout = makeLayout(song));
  if (!layoutCache.has(song.id)) layoutCache.set(song.id, makeLayout(song));
  return layoutCache.get(song.id);
}
function makeLayout(song) {
  const blocks = [];
  const melody = [];
  let at = 0;
  song.form.forEach(([who, what, chords], i) => {
    let bars;
    let notes = [];
    if (who === 'n') bars = what;
    else {
      const p = parsePhrase(song, song.phrases[what]);
      bars = Math.ceil(p.steps / STEPS_PER_BAR);
      notes = p.notes.map((n) => ({ ...n, step: at + n.step, who, block: i }));
      melody.push(...notes);
    }
    blocks.push({ who, start: at, bars, chords: chords || [1], phrase: who === 'n' ? null : what, notes });
    at += bars * STEPS_PER_BAR;
  });
  return { blocks, melody, steps: at, bars: at / STEPS_PER_BAR };
}

// The chord (scale degree) for a step of the song.
export function chordAt(song, step) {
  const { blocks } = layoutOf(song);
  let b = blocks[0];
  for (const x of blocks) if (x.start <= step) b = x;
  const bar = Math.floor((step - b.start) / STEPS_PER_BAR);
  return b.chords[bar % b.chords.length];
}

// Seconds from the first beat to the end of the last bar (at normal speed).
export const songSeconds = (song) => layoutOf(song).steps * secPerStep(song);
export const stepSeconds = secPerStep;

// ---------- charts ----------
// How each difficulty makes its chart from the melody.
//
// Easy, Normal and Hard (3.4) thin it: notes only on this grid (in steps),
// at least `gap` seconds apart, a hold when a note is at least `hold`
// seconds long; Hard also doubles the first note of each bar (a "jump").
// Easy always has clearly fewer notes than Normal: where the two came out
// too close (slow songs of mostly quarter notes, like Bench Warmup), Easy's
// gap grows until it has at most EASY_SHARE of Normal's notes.
//
// Harder and up (3.5) keep every melody note and add notes of their own in
// between (fill), which your pet sings too: pickups and passing notes, with
// a triplet now and then (Harder); runs of sixteenths and quick triplets
// (Way harder); every sixteenth, 32nd rolls across the lanes into the bar
// and three-note chords (Impossible). They also double more notes (every
// half bar, then every beat) and hold more and longer notes.
//
// Whatever the difficulty, a lane never gets a note sooner than
// MIN_LANE_GAP after the one before it ends, so a perfect player can always
// hit everything (a fast repeat moves to the next free lane instead).
export const MIN_LANE_GAP = 0.09;
export const EASY_SHARE = 0.75;
const DIFF_RULES = {
  easy: { grid: 4, gap: 0.6, hold: 0.75, jumps: false },
  normal: { grid: 2, gap: 0.36, hold: 0.4, jumps: false },
  hard: { grid: 1, gap: 0.09, hold: 0.35, jumps: true },
  // fill: how much is added; every: a jump on notes this many steps apart
  // (8: each half bar, 4: each beat); trip: the chance of a triplet in a
  // beat; trim: steps cut off the end of a hold; chord: a three-note chord
  // on each bar; roll: 32nd rolls into the next bar; under: taps in the
  // other lanes while you hold a note, this many steps apart.
  harder: { fill: 1, hold: 0.3, trim: 1, every: 8, trip: 0.3 },
  wayharder: { fill: 2, hold: 0.26, trim: 1, every: 4, trip: 0.35, under: 4 },
  impossible: { fill: 3, hold: 0.22, trim: 0.5, every: 4, trip: 0.45, chord: true, roll: true, under: 2 },
};
export const diffRules = (diff) => DIFF_RULES[diff] || null;

// Melody notes of one block to lanes: the block's distinct pitches, low to
// high, spread over the four lanes (a higher note is never in a lower lane).
// With more than four pitches, each lane gets about a quarter of the notes.
function lanesFor(notes) {
  const count = new Map();
  for (const n of notes) count.set(n.midi, (count.get(n.midi) || 0) + 1);
  const pitches = [...count.keys()].sort((a, b) => a - b);
  const k = pitches.length;
  const laneOf = new Map();
  let before = 0;
  for (let i = 0; i < k; i++) {
    const p = pitches[i];
    const c = count.get(p);
    let l;
    if (k === 1) l = 1;
    else if (k <= LANES) l = Math.round((i * (LANES - 1)) / (k - 1));
    else l = Math.min(LANES - 1, Math.floor(((before + c / 2) / notes.length) * LANES));
    laneOf.set(p, l);
    before += c;
  }
  return (n) => laneOf.get(n.midi);
}

// Easy to Hard (3.4): a block's notes, thinned. Unchanged since 3.4, so
// those charts (and the bests on them) stay the same.
function thinBlock(b, rules, sps) {
  const out = [];
  const kept = [];
  let lastT = -Infinity;
  for (const n of b.notes) {
    if (n.step % rules.grid !== 0) continue;
    const t = n.step * sps;
    if (t - lastT < rules.gap - 1e-9) continue;
    lastT = t;
    kept.push({ ...n, t });
  }
  // Lanes from the notes this difficulty keeps.
  const lane = lanesFor(kept);
  for (const n of kept) {
    const dur = n.len * sps;
    const hold = dur >= rules.hold - 1e-9 ? (n.len - Math.max(1, Math.min(2, n.len / 4))) * sps : 0;
    const l = lane(n);
    out.push({ who: b.who, lane: l, step: n.step, len: n.len, t: n.t, hold: round6(hold), midi: n.midi });
    if (rules.jumps && n.step % STEPS_PER_BAR === 0) {
      const other = LANES - 1 - l !== l ? LANES - 1 - l : (l + 2) % LANES;
      out.push({ who: b.who, lane: other, step: n.step, len: n.len, t: n.t, hold: 0, midi: n.midi, jump: true });
    }
  }
  return { notes: out, voice: b.notes.map((n) => ({ who: b.who, step: n.step, len: n.len, midi: n.midi })) };
}

// Where Harder and up add notes between two melody notes: steps (whole for
// sixteenths, halves for 32nds, thirds for triplets) from `from` (the first
// free step after the note at `at`) up to, not including, `to` (the next
// melody note). kind: 'fill', or 'roll' for a 32nd roll.
function fillSteps(at, from, to, rules, R) {
  const out = [];
  const add = (step, kind = 'fill') => out.push({ step, kind });
  const span = to - from;
  if (span <= 0) return out;
  if (rules.fill === 1) {
    // A triplet across the beat, or an eighth on the way and a pickup.
    if (at % 4 === 0 && from === at + 1 && to - at >= 4 && R() < rules.trip) {
      add(at + 4 / 3);
      add(at + 8 / 3);
      if (to - at >= 6) add(to - 1);
      return out;
    }
    // Two sixteenths where there was an eighth, now and then.
    if (to - at === 2 && from === at + 1) {
      if (R() < 0.35) add(at + 1);
      return out;
    }
    const eighth = Math.ceil(from / 2) * 2;
    if (to - at >= 6 && eighth < to - 2) add(eighth);
    if (to - at >= 3) add(to - 1);
    return out;
  }
  if (rules.fill === 2) {
    // Way harder: eighths, a sixteenth pickup into each note, now and then a
    // triplet across the beat; a long rest only gets a run into the next note.
    let start = span > 8 ? to - 4 : from;
    if (start === at + 1 && at % 4 === 0 && to - at >= 4 && R() < rules.trip) {
      add(at + 4 / 3);
      add(at + 8 / 3);
      start = at + 4;
    }
    for (let s = start; s < to; s++) {
      if (s % 4 === 0 && s + 3 < to && R() < rules.trip * 0.6) {
        add(s);
        add(s + 4 / 3);
        add(s + 8 / 3);
        s += 3;
        continue;
      }
      if (s % 2 === 0 || (s === to - 1 && (to - at >= 3 || R() < 0.5))) add(s);
    }
    return out;
  }
  // Impossible: every sixteenth, quick triplets (three notes where two
  // sixteenths were) and a 32nd roll into a bar line.
  const start = span > 12 ? to - 8 : from;
  const rollAt = rules.roll ? Math.floor(to / STEPS_PER_BAR) * STEPS_PER_BAR : -1;
  const roll = rollAt > 0 && rollAt === to && rollAt - 2 >= start && R() < 0.75;
  for (let s = start; s < to; s++) {
    if (roll && s >= rollAt - 2) {
      add(s, 'roll');
      add(s + 0.5, 'roll');
      continue;
    }
    // A quick triplet: three notes where two sixteenths were.
    if (s % 2 === 0 && s + 1 < to && !(roll && s + 1 >= rollAt - 2) && R() < rules.trip * 0.5) {
      add(s);
      add(s + 2 / 3);
      add(s + 4 / 3);
      s++;
      continue;
    }
    add(s);
  }
  return out;
}

// The scale degrees for `m` added notes between degrees d0 and d1: a step
// at a time toward d1, or a run that lands one step from it.
function pathDegrees(d0, d1, m, R) {
  const out = [];
  const dist = d1 - d0;
  if (Math.abs(dist) > m) {
    for (let j = 0; j < m; j++) out.push(d0 + Math.round((dist * (j + 1)) / (m + 1)));
    return out;
  }
  let dir = Math.sign(dist) || (R() < 0.5 ? 1 : -1);
  // Stay in a singable range (about two octaves around the key).
  if (d1 - dir * m < -5 || d1 - dir * m > 15) dir = -dir;
  for (let j = 0; j < m; j++) out.push(d1 - dir * (m - j));
  return out;
}

// Harder and up (3.5): a block's melody with notes added, then lanes that
// keep MIN_LANE_GAP, jumps and chords.
function fillBlock(song, b, rules, sps, R) {
  const mel = b.notes;
  const items = [];
  for (let i = 0; i < mel.length; i++) {
    const a = mel[i];
    const nb = mel[i + 1];
    const isHold = a.len * sps >= rules.hold - 1e-9;
    const head = { step: a.step, len: a.len, degree: a.degree, midi: a.midi, hold: isHold, mel: true };
    items.push(head);
    // Taps on the beat (or eighth) in other lanes while you hold.
    if (isHold && rules.under) {
      const end = a.step + a.len - rules.trim;
      for (let s = a.step + rules.under; s < end - 0.5; s += rules.under) {
        const d = a.degree + (((s - a.step) / rules.under) % 2 ? 4 : 2);
        items.push({ step: s, len: rules.under, degree: d, midi: degreeToMidi(song, d), hold: false, under: true });
      }
    }
    if (!nb) continue;
    const from = a.step + (isHold ? a.len : 1);
    const pos = fillSteps(a.step, from, nb.step, rules, R);
    if (!pos.length) continue;
    if (!isHold) head.len = pos[0].step - a.step;
    const degs = pathDegrees(a.degree, nb.degree, pos.length, R);
    pos.forEach((p, j) => {
      const next = j + 1 < pos.length ? pos[j + 1].step : nb.step;
      items.push({ step: p.step, len: next - p.step, degree: degs[j], midi: degreeToMidi(song, degs[j]), hold: false, roll: p.kind === 'roll' });
    });
  }
  const pitchLane = lanesFor(items);
  // A roll sweeps across the lanes, one way or the other.
  let rollDir = 1;
  let rollIdx = 0;
  const busy = [-Infinity, -Infinity, -Infinity, -Infinity];
  const notes = [];
  const voice = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const t = it.step * sps;
    const taken = new Set();
    const free = (l) => !taken.has(l) && busy[l] <= t + 1e-9;
    let want;
    if (it.roll) {
      if (!items[i - 1]?.roll) {
        rollDir = R() < 0.5 ? 1 : -1;
        rollIdx = 0;
      }
      want = rollDir > 0 ? rollIdx % LANES : LANES - 1 - (rollIdx % LANES);
      rollIdx++;
    } else want = pitchLane(it);
    // The nearest free lane to the one it wants.
    const order = [0, 1, 2, 3].sort((x, y) => Math.abs(x - want) - Math.abs(y - want) || (it.degree >= (items[i - 1]?.degree ?? 0) ? y - x : x - y));
    const lane = order.find(free);
    if (lane == null) {
      if (it.mel) voice.push({ who: b.who, step: it.step, len: it.len, midi: it.midi });
      continue;
    }
    const hold = it.hold ? round6(Math.max(0, it.len - rules.trim) * sps) : 0;
    const len = round6(it.len);
    notes.push({ who: b.who, lane, step: round6(it.step), len, t: round6(t), hold, midi: it.midi, ...(it.mel ? {} : { orn: true }) });
    if (!it.under) voice.push({ who: b.who, step: round6(it.step), len, midi: it.midi });
    taken.add(lane);
    busy[lane] = t + hold + MIN_LANE_GAP;
    // Doubles on the beat (or half bar), and a chord on each bar.
    const whole = Math.abs(it.step - Math.round(it.step)) < 1e-9;
    if (!whole || it.roll) continue;
    const s = Math.round(it.step);
    const extra = rules.chord && s % STEPS_PER_BAR === 0 ? 2 : s % rules.every === 0 ? 1 : 0;
    for (let e = 0; e < extra; e++) {
      const far = [0, 1, 2, 3].sort((x, y) => Math.abs(y - lane) - Math.abs(x - lane) || x - y);
      const other = far.find((l) => l !== lane && free(l));
      if (other == null) break;
      notes.push({ who: b.who, lane: other, step: s, len, t: round6(t), hold: 0, midi: it.midi, jump: true });
      taken.add(other);
      busy[other] = t + MIN_LANE_GAP;
    }
  }
  return { notes, voice };
}

// A song's chart at a difficulty, from any song (the five, or a part of
// Infinite: shared/petjamInf.js). salt: changes the added notes' choices.
// { song, diff, notes, voice, player, holds, items, max, nps, seconds }.
// notes: [{ who: 'p' | 'r', lane, step, t, hold (seconds, 0 for a tap), len (steps), midi, jump?, orn? }],
// sorted by time then lane; orn: a note Harder and up added. voice: what
// the singers sing ({ who, step, len, midi }). Times are seconds from the
// first beat at normal speed. Only your notes ("p") are scored: items is
// your notes plus your holds' ends, max is items × 300.
export function chartFor(song, diff, { salt = '' } = {}) {
  let rules = DIFF_RULES[diff];
  if (!song || !rules) return null;
  let chart = buildChart(song, diff, rules, salt);
  if (diff === 'easy') {
    const cap = Math.floor(buildChart(song, 'normal', DIFF_RULES.normal, salt).player * EASY_SHARE);
    while (chart.player > cap && rules.gap < 4) {
      rules = { ...rules, gap: round6(rules.gap + 0.15) };
      chart = buildChart(song, diff, rules, salt);
    }
  }
  return chart;
}
function buildChart(song, diff, rules, salt) {
  const sps = secPerStep(song);
  const { blocks, steps } = layoutOf(song);
  const notes = [];
  const voice = [];
  blocks.forEach((b, i) => {
    if (b.who === 'n') return;
    const part = rules.fill ? fillBlock(song, b, rules, sps, rand01(`${song.id}:${diff}:${i}${salt}`)) : thinBlock(b, rules, sps);
    notes.push(...part.notes);
    voice.push(...part.voice);
  });
  notes.sort((a, b) => a.t - b.t || (a.who === b.who ? 0 : a.who === 'r' ? -1 : 1) || a.lane - b.lane);
  voice.sort((a, b) => a.step - b.step);
  const mine = notes.filter((n) => n.who === 'p');
  const holds = mine.filter((n) => n.hold > 0).length;
  const items = mine.length + holds;
  // Your notes a second over the parts where you sing.
  const singing = blocks.filter((b) => b.who === 'p').reduce((s, b) => s + b.bars * STEPS_PER_BAR * sps, 0);
  return {
    song: song.id,
    diff,
    notes,
    voice,
    player: mine.length,
    holds,
    items,
    max: items * ITEM_MAX,
    nps: singing ? mine.length / singing : 0,
    seconds: steps * sps,
  };
}

const chartCache = new Map();
export function chartOf(songId, diff) {
  const key = `${songId}:${diff}`;
  if (!chartCache.has(key)) chartCache.set(key, chartFor(songOf(songId), diff));
  return chartCache.get(key);
}
const round6 = (x) => Math.round(x * 1e6) / 1e6;

// 1 to 5 stars from how busy your part is.
export function starsOf(chart) {
  if (!chart) return 0;
  return Math.max(1, Math.min(5, Math.round(chart.nps * 1.1 + 0.3)));
}

// ---------- scores ----------
// A board level for a song and difficulty: song × 10 + the difficulty's
// place (0 Easy … 5 Impossible, shared/petModes.js).
export const jamLevel = (songId, diff) => songId * 10 + DIFFS.indexOf(diff);
export function jamOfLevel(level) {
  if (!Number.isInteger(level)) return null;
  const song = songOf(Math.floor(level / 10));
  const diff = DIFFS[level % 10];
  return song && diff ? { song: song.id, diff } : null;
}
export const JAM_LEVELS = SONGS.flatMap((s) => DIFFS.map((d) => jamLevel(s.id, d)));
// The most a song and difficulty can score (every item Perfect).
export function jamMax(level) {
  const j = jamOfLevel(level);
  return j ? chartOf(j.song, j.diff).max : 0;
}

// Which charts a best was set on. 3.4's are generation 1; 3.5 (JAM_GEN 2)
// made Easy lighter on the songs where it was as busy as Normal, so a best
// from before on one of those levels no longer fits and is dropped (never
// capped or moved). Every other 3.4 chart is the same, and its bests stay.
// The server stores each best with the generation it was set on (v); a
// phone's own copy marks the whole record (jamV).
export const JAM_GEN = 2;
export const JAM_CHANGED = Object.freeze(
  SONGS.filter((s) => chartOf(s.id, 'easy').player < buildChart(s, 'easy', DIFF_RULES.easy, '').player).map((s) => jamLevel(s.id, 'easy')),
);
// The generation a level's chart was last changed in.
export const jamGenOf = (level) => (JAM_CHANGED.includes(level) || level % 10 >= 3 ? 2 : 1);
// A best set on generation `gen` still counts on this level.
export const jamFits = (level, gen = 1) => JAM_LEVELS.includes(level) && (Number.isInteger(gen) ? gen : 1) >= jamGenOf(level);

// Grades by the share of the most points: S+ only for every item Perfect.
export const GRADES = [
  ['S+', 1],
  ['S', 0.95],
  ['A', 0.9],
  ['B', 0.8],
  ['C', 0.7],
  ['D', 0],
];
export function gradeOf(score, max) {
  if (!(max > 0) || !(score >= 0)) return 'D';
  const r = score / max;
  for (const [g, min] of GRADES) if (r >= min - 1e-12) return g;
  return 'D';
}
export const jamGrade = (level, score) => gradeOf(score, jamMax(level));
// Accuracy as a percent with two decimals (100.00 for all Perfect).
export const accuracyOf = (score, max) => (max > 0 ? Math.floor((score / max) * 10000) / 100 : 0);
// m:ss
export function clockText(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
