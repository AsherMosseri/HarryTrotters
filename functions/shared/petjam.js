// Pet Jam (3.4): a four-lane rhythm sing-off between your pet and a rival
// (a teammate's pet or Trotbot). Everything here is plain data and math, so
// the phone and the server (petgames.js cleanScore) agree: the songs, written
// as code (tempo, key, chords, drums, bass and the lead melody), the band as
// plain data, the charts made from the music, the points and the grades.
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
// Charts are made from the lead and the band (3.6, no randomness), so a song
// and a difficulty always give the same notes.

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
// O octave, "-" hold, "." rest); drums can also have a pickup and a fill bar
// (bandOf). style picks the band's sounds.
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
      main: { k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.xxx.x.x.x.' },
      soft: { k: 'x.........x.....', s: '................', h: '..x...x...x...x.' },
      // The last bar of your answer: snare, then down the toms.
      fill: { k: 'x.....x.........', s: '....x.......x...', h: 'x.x.x.xxx.x.....', t: '.............hml' },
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
      // The last bar of the rival's call: a snare run into your answer.
      pickup: { k: 'x..x..x...x.x...', s: '....x.......xxxx', h: 'x.xxx.xxx.xx....' },
      // The last bar of your answer: snare and toms, high to low.
      fill: { k: 'x..x..x...x.....', s: '....x.....x.x...', h: 'x.xxx.xxx.......', t: '...........h.hml' },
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
      main: { k: 'x.x...x.x.x...x.', s: '....x.......x...', h: 'x.x.x.xxx.x.x.xx' },
      soft: { k: 'x.......x.......', s: '................', h: 'x...x...x...x...' },
      pickup: { k: 'x.x...x.x...x...', s: '....x.......xxxx', h: 'x.x.x.x.x.x.....' },
      // 32 marks: a 32nd-note tom run down to the next call.
      fill: { k: 'x.x...x.x.......', s: '........x.......x...x.x.........', h: 'x.x.x.x.x.......', t: '........................hhmmmlll' },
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
      main: { k: 'x.........x.....', s: '........x.......', h: '..x...x.x.x...xx' },
      soft: { k: 'x...............', s: '................', h: '......x.......x.' },
      fill: { k: 'x.........x.....', s: '........x.......', h: '..x...x.........', t: '...........l..mh' },
    },
    // A creeping bass: the root, then a step up to the fifth.
    bass: 'R-----R-F-----F.',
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
      // A 32nd-note snare roll into your answer, and toms into the next call.
      pickup: { k: 'x...x...x...x...', s: '........x.......x.......xxxxxxxx', h: 'xx.xxx.xxx......', o: '..x...x...x.....' },
      fill: { k: 'x...x...x.......', s: '....x...........', h: 'xx.xxx.x........', t: '........hhmmllll' },
    },
    // Busier than the others: an octave bounce on the off-beats.
    bass: '..RO.RRO..RO.RFO',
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

// ---------- the band ----------
// Everything the band plays in a song, as plain data (3.6). The phone's synth
// plays exactly this list (src/petgames/jamAudio.js) and the charts are made
// from it, so every note you press is a sound you hear.
//
// A drum pattern is one bar: 16 marks (sixteenths) or 32 (32nds). A song
// can have a `pickup` bar (the last bar of each rival call) and a `fill` bar
// (the last bar of each of your answers) that play instead of the usual
// bar; t is toms there (h high, m middle, l low).
//
// bandOf(song): [{ step, part, ... }] in step order (steps can be halves in
// a fill). part: 'kick', 'snare', 'hat', 'open' (an open hat), 'crash' and
// 'tom' (pitch h/m/l) with v (loudness, 1 the usual); 'bass' { midi, len
// (steps), tone R/F/O }; 'chord' { midis, len, kind keys/stab/pad/power }; and
// 'arp' or 'bell' { midi, len, v } (single notes of the chord, played as a
// pattern).
const CRASH_STYLES = ['funk', 'rock', 'edm'];
const bandCache = new Map();
export function bandOf(song) {
  if (song.fresh) return song.band || (song.band = makeBand(song));
  if (!bandCache.has(song.id)) bandCache.set(song.id, makeBand(song));
  return bandCache.get(song.id);
}
// A pattern's hits: [[step in the bar, mark]].
function hitsOf(pat) {
  if (!pat) return [];
  const k = pat.length === 32 ? 0.5 : 1;
  const out = [];
  for (let i = 0; i < pat.length; i++) if (pat[i] !== '.') out.push([i * k, pat[i]]);
  return out;
}
function makeBand(song) {
  const ev = [];
  const style = song.style;
  const { blocks } = layoutOf(song);
  for (const blk of blocks) {
    const soft = blk.who === 'n';
    for (let bar = 0; bar < blk.bars; bar++) {
      const s0 = blk.start + bar * STEPS_PER_BAR;
      const chord = chordAt(song, s0);
      const special = !soft && bar === blk.bars - 1 ? song.drums[blk.who === 'p' ? 'fill' : 'pickup'] : null;
      const pat = special || song.drums[soft ? 'soft' : 'main'];
      const add = (part, at, extra = {}) => ev.push({ step: s0 + at, part, ...extra });
      for (const [i] of hitsOf(pat.k)) add('kick', i, { v: 1 });
      // A snare run into the next phrase grows louder.
      for (const [i] of hitsOf(pat.s)) add('snare', i, { v: special && i >= 12 ? round6(0.5 + (i - 12) / 8) : 1 });
      for (const [i] of hitsOf(pat.h)) add('hat', i, { v: i % 4 === 0 ? 1 : 0.62 });
      for (const [i] of hitsOf(pat.o)) add('open', i, { v: 1 });
      for (const [i, c] of hitsOf(pat.t)) add('tom', i, { pitch: c, v: 1 });
      if (bar === 0 && !soft && CRASH_STYLES.includes(style)) add('crash', 0, { v: style === 'funk' ? 0.66 : 1 });
      // Bass: R the chord's root, F its fifth, O the root an octave up; "-" holds.
      const root = degreeToMidi(song, chord, -2);
      const fifth = degreeToMidi(song, chord + 4, -2);
      for (let i = 0; i < STEPS_PER_BAR; i++) {
        const ch = song.bass[i];
        if (!'RFO'.includes(ch)) continue;
        if (soft && style !== 'lofi' && style !== 'spooky' && i % 8 !== 0) continue;
        let len = 1;
        while (i + len < STEPS_PER_BAR && song.bass[i + len] === '-') len++;
        add('bass', i, { midi: ch === 'R' ? root : ch === 'F' ? fifth : root + 12, len, tone: ch });
      }
      // Chords, in the style's own way.
      const tones = [chord, chord + 2, chord + 4, ...(song.sevenths ? [chord + 6] : [])].map((d) => degreeToMidi(song, d, -1));
      if (style === 'lofi') {
        add('chord', 0, { kind: 'keys', midis: tones, len: 6.4 });
        add('chord', 6, { kind: 'keys', midis: tones, len: 8 });
      } else if (style === 'funk') {
        for (const i of [2, 5, 10, 13]) if (!soft || i === 2) add('chord', i, { kind: 'stab', midis: tones, len: 1.2 });
      } else if (style === 'rock') {
        if (!soft || bar % 2 === 0) add('chord', 0, { kind: 'power', midis: [root + 12, fifth + 12, root + 24], len: soft ? 32 : 16 });
      } else if (style === 'spooky') {
        if (bar % 2 === 0 || blk.bars === 1) add('chord', 0, { kind: 'pad', midis: tones, len: 16 * Math.min(2, blk.bars - bar) });
        const order = [0, 1, 2, 1, 2, 3 % tones.length, 2, 1];
        for (let i = 0; i < 8; i++) if (!soft || i % 2 === 0) add('bell', i * 2, { midi: tones[order[i] % tones.length] + 12, len: 2, v: i === 0 ? 1 : 0.62 });
      } else if (style === 'edm') {
        add('chord', 0, { kind: 'pad', midis: tones, len: 16 });
        if (!soft || bar % 2 === 1) {
          const order = [0, 1, 2, 3, 2, 1];
          for (let i = 0; i < STEPS_PER_BAR; i++) add('arp', i, { midi: tones[order[i % order.length] % tones.length] + 12, len: 0.9 });
        }
      }
    }
  }
  return ev.sort((a, b) => a.step - b.step);
}

// ---------- charts ----------
// A chart is made from the music itself (3.6): the lead (what the singers
// sing) and the band (bandOf). Every note lines up with a sound at that
// moment, and the harder difficulties pull in more of the music instead of
// making notes up:
//   Easy: the lead's main notes, on the beat, one at a time; long ones held.
//   Normal: the lead's whole rhythm in eighths, sustained notes held.
//   Hard: every lead note (sixteenths too), and a second note where the
//     music accents one (a crash, kick and snare together, a new chord, the
//     start of a phrase).
//   Harder: + the kick, snare and tom hits between the lead's notes, in
//     their own lanes (kick left, snare right, toms high to low).
//   Way harder: + closer drum hits, the bass line, and drum taps while you
//     hold a note.
//   Impossible: everything: hats, 32nd fills, and three-note chords on the
//     band's chord hits.
// Lanes follow the music: the lead's notes move right as it goes up, left as
// it goes down, stay put on a repeated note and jump further on a leap; the
// same phrase is charted the same way each time, and your answer echoes the
// rival's call. Nothing is random (a seeded tie-break at most), so a song and
// a difficulty always give the same chart.
//
// Whatever the difficulty, a lane never gets a note sooner than
// MIN_LANE_GAP after the one before it ends, so a perfect player can always
// hit everything, and a lane is never asked for more than three quick
// presses in a row.
export const MIN_LANE_GAP = 0.09;
export const EASY_SHARE = 0.75;
// Quicker than this (seconds) in one lane is a "jack"; at most JACK_MAX in a row.
export const JACK_FAST = 0.22;
export const JACK_MAX = 3;
// lead: which lead notes ('beats', 'eighths' or 'all'); gap: Easy's
// shortest time between notes; hold: a lead note at least this long
// (seconds) is a hold; accents: a second note on the music's accents;
// drums: the band's drums that get notes between the lead's, at least `near`
// steps from a lead note; withLead: the parts that can also come right with
// a lead note ('all', or a list); under: drum taps while you hold; bass;
// hats: hats where nothing else is pressed a sixteenth either side;
// chords: three-note chords on the first chord hit of a bar (two notes on
// the others); fine: 32nds; most: the most notes at once (holds count),
// more: notes at once between the lead's notes.
const DIFF_RULES = {
  easy: { lead: 'beats', gap: 0.55, hold: 0.7, most: 1 },
  normal: { lead: 'eighths', hold: 0.4, most: 1 },
  hard: { lead: 'all', hold: 0.35, accents: true, most: 2 },
  harder: { lead: 'all', hold: 0.3, accents: true, drums: ['kick', 'snare', 'tom'], near: 1, most: 2, more: 1 },
  wayharder: { lead: 'all', hold: 0.26, accents: true, drums: ['crash', 'kick', 'snare', 'tom'], near: 1, withLead: ['snare'], under: true, bass: true, most: 2, more: 1 },
  impossible: {
    lead: 'all',
    hold: 0.22,
    accents: true,
    drums: ['crash', 'kick', 'snare', 'tom', 'open'],
    near: 1,
    withLead: ['chord', 'crash', 'kick', 'snare'],
    under: true,
    hats: true,
    bass: true,
    chords: true,
    fine: true,
    most: 3,
    more: 1,
  },
};
export const diffRules = (diff) => DIFF_RULES[diff] || null;
// Which band part speaks first when several play at once.
// (Toms only play in fills, and lead the way there.)
const PRIORITY = ['chord', 'crash', 'tom', 'kick', 'snare', 'bass', 'open', 'hat', 'bell', 'arp'];
// The lanes each drum likes: kick on the left, snare on the right, toms
// from high (right) to low (left), hats trading between the middle two.
const PART_LANES = { kick: [0, 1], snare: [3, 2], crash: [3, 0], open: [2, 1], h: [2, 3], m: [1, 2], l: [0, 1] };

// The lead notes a difficulty keeps from a phrase (each { ...note, t }).
function leadPick(notes, rules, sps) {
  if (rules.lead === 'all') return notes.map((n) => ({ ...n, t: n.step * sps }));
  if (rules.lead === 'eighths') return notes.filter((n) => n.step % 2 === 0).map((n) => ({ ...n, t: n.step * sps }));
  // Easy: notes on the beat (or long ones on an eighth), well apart.
  const out = [];
  let last = -Infinity;
  for (const n of notes) {
    const t = n.step * sps;
    const main = n.step % 4 === 0 || (n.step % 2 === 0 && n.len * sps >= 0.5);
    if (!main || t - last < rules.gap - 1e-9) continue;
    out.push({ ...n, t });
    last = t;
  }
  return out;
}

// How long (seconds) a kept lead note is held: only long ones, ending a
// little before the note does and always clear of the next one.
function holdOf(n, next, rules, sps) {
  if (n.len < 3 || n.len * sps < rules.hold - 1e-9) return 0;
  let h = (n.len - Math.max(1, Math.min(2, n.len / 4))) * sps;
  if (next) h = Math.min(h, next.t - n.t - MIN_LANE_GAP - 0.02);
  return h >= 0.15 ? round6(h) : 0;
}

// What moving from one lead note to the next costs in lanes: dd the change
// in scale steps, dl in lanes, from lane `from`. Up is right, down is left,
// a repeat stays, a leap goes further; at the edge a run can wrap round.
function moveCost(dd, dl, from) {
  if (dd === 0) return dl === 0 ? 0 : Math.abs(dl) === 1 ? 1.2 : 4;
  if (dl === 0) return 5;
  if (Math.sign(dl) !== Math.sign(dd)) return (dd > 0 ? from === LANES - 1 : from === 0) && Math.abs(dl) >= 2 ? 3.5 : 8;
  const want = Math.abs(dd) === 1 ? 1 : Math.abs(dd) === 2 ? 1.5 : Math.abs(dd) <= 4 ? 2 : 3;
  return 0.6 * Math.abs(Math.abs(dl) - want);
}

// The lanes for one phrase's kept lead notes (each { step (from the
// phrase's start), t, hold, degree }): the cheapest path by moveCost, plus a
// pull toward where the note sits in the phrase's range, a pull toward the
// call's lane at the same spot (echo: { step: lane }), and a tiny seeded
// tie-break. Never two notes in a lane closer than MIN_LANE_GAP, never more
// than JACK_MAX quick ones in a row.
function leadLanes(notes, echo, seedText) {
  const n = notes.length;
  if (!n) return [];
  const degs = notes.map((x) => x.degree);
  const lo = Math.min(...degs);
  const hi = Math.max(...degs);
  const anchor = (x) => (hi > lo ? ((x.degree - lo) / (hi - lo)) * (LANES - 1) : 1.5);
  const R = rand01(seedText);
  // Echo where the answer sings the call's tune: the same note (moved by
  // the same amount as where they first meet) coming from the same note.
  const met = notes.find((x) => echo?.[x.step]);
  const shift = met ? met.degree - echo[met.step].degree : 0;
  const match = (i) => echo?.[notes[i].step] && echo[notes[i].step].degree + shift === notes[i].degree;
  const echoed = notes.map((x, i) => match(i) && (i === 0 || (match(i - 1) && echo[x.step].prev === notes[i - 1].step)));
  const own = (i, l) => {
    const x = notes[i];
    const off = echoed[i] && echo[x.step].lane !== l ? 2 : 0;
    return 0.25 * Math.abs(l - anchor(x)) + off + R() * 1e-3;
  };
  // State: lane × quick notes in a row there (1..JACK_MAX).
  const S = LANES * JACK_MAX;
  const cost = [];
  const back = [];
  const first = new Array(S).fill(Infinity);
  for (let l = 0; l < LANES; l++) first[l * JACK_MAX] = own(0, l);
  cost.push(first);
  back.push(new Array(S).fill(-1));
  for (let i = 1; i < n; i++) {
    const a = notes[i - 1];
    const b = notes[i];
    const row = new Array(S).fill(Infinity);
    const from = new Array(S).fill(-1);
    const mine = [0, 1, 2, 3].map((l) => own(i, l));
    for (let ps = 0; ps < S; ps++) {
      const c0 = cost[i - 1][ps];
      if (c0 === Infinity) continue;
      const pl = Math.floor(ps / JACK_MAX);
      const run = (ps % JACK_MAX) + 1;
      for (let l = 0; l < LANES; l++) {
        let nrun = 1;
        let c = c0 + moveCost(b.degree - a.degree, l - pl, pl) + mine[l];
        if (l === pl) {
          if (b.t - (a.t + a.hold) < MIN_LANE_GAP - 1e-9) continue;
          if (b.t - a.t < JACK_FAST) {
            nrun = run + 1;
            if (nrun > JACK_MAX) continue;
            if (nrun > 2) c += 1.5;
          }
        }
        const s = l * JACK_MAX + nrun - 1;
        if (c < row[s]) {
          row[s] = c;
          from[s] = ps;
        }
      }
    }
    cost.push(row);
    back.push(from);
  }
  let s = 0;
  for (let k = 1; k < S; k++) if (cost[n - 1][k] < cost[n - 1][s]) s = k;
  const lanes = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    lanes[i] = Math.floor(s / JACK_MAX);
    s = back[i][s];
  }
  return lanes;
}

// One singer's block charted on its own (blocks of the same singer are
// always apart, so a block never depends on the one before): its lead notes
// with their lanes, then the accents and the band's parts around them.
// lead: the lanes of this phrase's lead (from leadFor); band: the band's
// events in the block. Returns the block's notes.
function chartBlock(song, b, rules, sps, lead, band) {
  const notes = [];
  // Each lane's notes so far ([t, end]) to keep them apart.
  const used = [[], [], [], []];
  const free = (l, t, hold = 0) => used[l].every(([s, e]) => t >= e + MIN_LANE_GAP - 1e-9 || t + hold + MIN_LANE_GAP <= s + 1e-9);
  // Not a fourth quick press in a row in one lane.
  const jackOk = (l, t) => {
    const before = used[l].filter(([s]) => s < t - 1e-9).sort((x, y) => y[0] - x[0]);
    const after = used[l].filter(([s]) => s > t + 1e-9).sort((x, y) => x[0] - y[0]);
    let run = 1;
    let at = t;
    for (const [s] of before) {
      if (at - s >= JACK_FAST) break;
      run++;
      at = s;
    }
    at = t;
    for (const [s] of after) {
      if (s - at >= JACK_FAST) break;
      run++;
      at = s;
    }
    return run <= JACK_MAX;
  };
  const place = (lane, step, t, hold, src, extra = {}) => {
    notes.push({ who: b.who, lane, step: round6(step), len: extra.len ?? 1, t: round6(t), hold, ...(extra.midi != null ? { midi: extra.midi } : {}), src });
    used[lane].push([t, t + hold]);
  };
  // How many notes are pressed or held at time t.
  const busyAt = (t) => notes.filter((n) => Math.abs(n.t - t) < 1e-6 || (n.hold > 0 && n.t < t - 1e-6 && n.t + n.hold > t - 1e-6)).length;
  // 1. The lead.
  lead.forEach((x) => place(x.lane, x.step, x.t, x.hold, 'lead', { len: x.len, midi: x.midi }));
  const onsets = lead.map((x) => x.step);
  const holdAt = (t) => lead.some((x) => x.hold > 0 && x.t < t - 1e-6 && x.t + x.hold > t - 1e-6);
  // The band, step by step.
  const atStep = new Map();
  for (const e of band) {
    if (!atStep.has(e.step)) atStep.set(e.step, []);
    atStep.get(e.step).push(e);
  }
  const usedEv = new Set();
  // 2. Accents: a second note with a lead note where the music leans in.
  if (rules.accents) {
    const firstStep = lead.length ? lead[0].step : -1;
    for (const x of lead) {
      const evs = atStep.get(x.step) || [];
      const has = (p) => evs.some((e) => e.part === p);
      const newChord = x.step % STEPS_PER_BAR === 0 && x.step >= STEPS_PER_BAR && chordAt(song, x.step) !== chordAt(song, x.step - STEPS_PER_BAR);
      const accent = has('crash') || (has('kick') && has('snare')) || (newChord && has('chord')) || x.step === firstStep;
      // (On Impossible a chord hit is a three-note chord instead, below.)
      if (!accent || (rules.chords && has('chord'))) continue;
      const src = PRIORITY.map((p) => evs.find((e) => e.part === p)).find(Boolean);
      if (!src || busyAt(x.t) >= rules.most) continue;
      const order = [LANES - 1 - x.lane, ...[0, 1, 2, 3].sort((p, q) => Math.abs(q - x.lane) - Math.abs(p - x.lane) || p - q)];
      const lane = order.find((l) => l !== x.lane && free(l, x.t) && jackOk(l, x.t));
      if (lane == null) continue;
      place(lane, x.step, x.t, 0, src.part);
      usedEv.add(src);
    }
  }
  // 3. The band's own parts between (and, on Impossible, with) the lead's notes.
  if (rules.drums) {
    const steps = [...atStep.keys()].sort((p, q) => p - q);
    // Bass lanes from the block's bass line: low left, high right.
    const bassMidis = band.filter((e) => e.part === 'bass').map((e) => e.midi);
    const blo = Math.min(...bassMidis);
    const bhi = Math.max(...bassMidis);
    const bassLane = (m) => (bhi > blo ? Math.round(((m - blo) / (bhi - blo)) * (LANES - 1)) : 0);
    const arps = band.filter((e) => e.part === 'bell' || e.part === 'arp').map((e) => e.midi);
    const alo = Math.min(...arps);
    const ahi = Math.max(...arps);
    let prevChord = null;
    let prevChordBar = -1;
    // A bass note that moves (a new pitch) speaks before the kick.
    const moving = new Set();
    let lastBass = null;
    for (const e of band) {
      if (e.part !== 'bass') continue;
      if (e.midi !== lastBass) moving.add(e);
      lastBass = e.midi;
    }
    // Hats trade between the middle lanes, counted from each bar's start.
    const hatOrd = new Map();
    let bar = -1;
    let ord = 0;
    for (const e of band) {
      if (e.part !== 'hat') continue;
      const nb = Math.floor(e.step / STEPS_PER_BAR);
      if (nb !== bar) [bar, ord] = [nb, 0];
      hatOrd.set(e, ord++);
    }
    for (const step of steps) {
      if (!rules.fine && step % 1) continue;
      const t = step * sps;
      const near = onsets.reduce((m, s) => Math.min(m, Math.abs(s - step)), Infinity);
      const withLead = near < 1e-9;
      if (withLead ? !rules.withLead : near < rules.near - 1e-9) continue;
      const holding = holdAt(t);
      if (holding && !rules.under) continue;
      const evs = atStep.get(step).filter((e) => !usedEv.has(e) && (!withLead || rules.withLead === 'all' || rules.withLead.includes(e.part)));
      const leadHere = notes.find((n) => n.src === 'lead' && Math.abs(n.t - t) < 1e-6);
      // Chords on the band's chord hits (Impossible): three notes on a bar's
      // first, two on the others, shaped by where the chord moves.
      const chordEv = rules.chords && evs.find((e) => e.part === 'chord');
      if (chordEv) {
        const rootUp = prevChord != null && chordEv.midis[0] > prevChord;
        const firstInBar = prevChordBar !== Math.floor(step / STEPS_PER_BAR);
        prevChord = chordEv.midis[0];
        prevChordBar = Math.floor(step / STEPS_PER_BAR);
        const full = firstInBar ? [[0, 1, 2], [1, 2, 3]] : [[1, 2], [0, 1], [2, 3]];
        const shapes = leadHere ? full.filter((sh) => sh.includes(leadHere.lane)) : rootUp ? [...full].reverse() : full;
        for (const sh of shapes) {
          const want = sh.filter((l) => !leadHere || l !== leadHere.lane);
          if (busyAt(t) + want.length > rules.most) continue;
          if (!want.every((l) => free(l, t) && jackOk(l, t))) continue;
          for (const l of want) place(l, step, t, 0, 'chord');
          usedEv.add(chordEv);
          break;
        }
      }
      // Then the drums and bass, most important first.
      const accent = evs.some((e) => e.part === 'crash') || (evs.some((e) => e.part === 'kick') && evs.some((e) => e.part === 'snare'));
      const room = withLead ? rules.most : Math.min(rules.most, (accent ? 2 : rules.more) + (holding ? 1 : 0));
      // Hats (and the band's arpeggio) only fill the holes: nothing else pressed with them.
      const hatOk = rules.hats && !notes.some((n) => Math.abs(n.t - t) < 1e-6);
      const rank = (e) => (moving.has(e) ? PRIORITY.indexOf('kick') - 0.5 : PRIORITY.indexOf(e.part));
      const cands = evs
        .filter((e) => (rules.drums.includes(e.part) || (rules.bass && e.part === 'bass') || (hatOk && ['hat', 'bell', 'arp'].includes(e.part))) && !usedEv.has(e))
        .sort((p, q) => rank(p) - rank(q));
      // Near its own lane, k: from 0 (left) to 3 (right).
      const around = (k) => [k, k + 1, k - 1].filter((l) => l >= 0 && l < LANES);
      for (const e of cands) {
        if (busyAt(t) >= room) break;
        // A bass note that stays put only where no drum speaks.
        if (e.part === 'bass' && !moving.has(e) && notes.some((n) => Math.abs(n.t - t) < 1e-6 && n.src !== 'lead')) continue;
        let prefs;
        if (e.part === 'bass') prefs = around(bassLane(e.midi));
        else if (e.part === 'hat') prefs = hatOrd.get(e) % 2 ? [2, 1] : [1, 2];
        // The band's arpeggio climbs and falls across the lanes with its notes.
        else if (e.part === 'bell' || e.part === 'arp') prefs = around(Math.round(((e.midi - alo) / Math.max(1, ahi - alo)) * (LANES - 1)));
        else prefs = PART_LANES[e.part === 'tom' ? e.pitch : e.part];
        const lane = prefs.find((l) => free(l, t) && jackOk(l, t) && !notes.some((n) => n.lane === l && Math.abs(n.t - t) < 1e-6));
        if (lane == null) continue;
        place(lane, step, t, 0, e.part, e.part === 'bass' ? { midi: e.midi } : {});
        usedEv.add(e);
      }
    }
  }
  return notes;
}

// A song's chart at a difficulty, from any song (the five, or a part of
// Infinite: shared/petjamInf.js). salt: changes the seeded tie-breaks.
// { song, diff, notes, voice, player, holds, items, max, nps, rating, seconds }.
// notes: [{ who: 'p' | 'r', lane, step, t, hold (seconds, 0 for a tap), len
// (steps), src (what you hear: 'lead', or the band's part), midi (lead and
// bass), jump? (not the only note at its time) }], sorted by time then lane.
// voice: what the singers sing ({ who, step, len, midi }): always the lead,
// whatever the difficulty. Times are seconds from the first beat at normal
// speed. Only your notes ("p") are scored: items is your notes plus your
// holds' ends, max is items × 300. rating: how hard it is (ratingOf).
export function chartFor(song, diff, { salt = '' } = {}) {
  let rules = DIFF_RULES[diff];
  if (!song || !rules) return null;
  let chart = buildChart(song, diff, rules, salt);
  if (diff === 'easy') {
    const cap = Math.floor(buildChart(song, 'normal', DIFF_RULES.normal, salt).player * EASY_SHARE);
    while (chart.player > cap && rules.gap < 4) {
      rules = { ...rules, gap: round6(rules.gap + 0.1) };
      chart = buildChart(song, diff, rules, salt);
    }
  }
  return chart;
}
function buildChart(song, diff, rules, salt) {
  const sps = secPerStep(song);
  const { blocks, steps } = layoutOf(song);
  const band = bandOf(song);
  // The lead's lanes, once per singer and phrase, so a phrase is charted
  // the same way each time it comes back. Your answer echoes the call it
  // first answers.
  const echoOf = {};
  blocks.forEach((b, i) => {
    if (b.who === 'p' && blocks[i - 1]?.who === 'r' && !(b.phrase in echoOf)) echoOf[b.phrase] = blocks[i - 1].phrase;
  });
  const memo = new Map();
  const leadFor = (who, phrase) => {
    const key = `${who}:${phrase}`;
    if (memo.has(key)) return memo.get(key);
    const p = parsePhrase(song, song.phrases[phrase]);
    const kept = leadPick(p.notes, rules, sps);
    kept.forEach((x, i) => (x.hold = holdOf(x, kept[i + 1], rules, sps)));
    let echo = null;
    if (who === 'p' && echoOf[phrase] != null) {
      echo = {};
      let prev = null;
      for (const x of leadFor('r', echoOf[phrase])) {
        echo[x.step] = { lane: x.lane, degree: x.degree, prev };
        prev = x.step;
      }
    }
    const lanes = leadLanes(kept, echo, `${song.phrases[phrase]}:${diff}${salt}`);
    const out = kept.map((x, i) => ({ step: x.step, len: x.len, t: x.t, hold: x.hold, midi: x.midi, degree: x.degree, lane: lanes[i] }));
    memo.set(key, out);
    return out;
  };
  const notes = [];
  const voice = [];
  let k = 0;
  for (const b of blocks) {
    if (b.who === 'n') continue;
    const end = b.start + b.bars * STEPS_PER_BAR;
    while (k < band.length && band[k].step < b.start) k++;
    let j = k;
    while (j < band.length && band[j].step < end) j++;
    const lead = leadFor(b.who, b.phrase).map((x) => ({ ...x, step: b.start + x.step, t: round6(x.t + b.start * sps) }));
    notes.push(...chartBlock(song, b, rules, sps, lead, band.slice(k, j)));
    voice.push(...b.notes.map((n) => ({ who: b.who, step: n.step, len: n.len, midi: n.midi })));
  }
  notes.sort((a, b) => a.t - b.t || (a.who === b.who ? 0 : a.who === 'r' ? -1 : 1) || a.lane - b.lane);
  for (let i = 1; i < notes.length; i++) if (notes[i].who === notes[i - 1].who && Math.abs(notes[i].t - notes[i - 1].t) < 1e-6) notes[i].jump = true;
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
    rating: ratingOf(mine, singing),
    seconds: steps * sps,
  };
}

// How hard your part is, as one number: notes a second, plus the times you
// press two or three at once, plus how fast the quickest runs go (the
// tenth-quickest share of gaps between presses, as presses a second).
export function ratingOf(mine, singing) {
  if (!mine.length || !singing) return 0;
  const times = [];
  const at = new Map();
  for (const n of mine) {
    const k = Math.round(n.t * 1e4);
    if (!at.has(k)) times.push(n.t);
    at.set(k, (at.get(k) || 0) + 1);
  }
  const multi = [...at.values()].reduce((s, c) => s + (c - 1), 0);
  const gaps = [];
  for (let i = 1; i < times.length; i++) gaps.push(times[i] - times[i - 1]);
  gaps.sort((a, b) => a - b);
  const quick = gaps.length ? Math.min(16, 1 / Math.max(1 / 16, gaps[Math.floor(gaps.length * 0.1)])) : 0;
  return round6(mine.length / singing + (1.5 * multi) / singing + 0.25 * quick);
}

const chartCache = new Map();
export function chartOf(songId, diff) {
  const key = `${songId}:${diff}`;
  if (!chartCache.has(key)) chartCache.set(key, chartFor(songOf(songId), diff));
  return chartCache.get(key);
}
function round6(x) {
  return Math.round(x * 1e6) / 1e6;
}

// 1 to 5 stars from how hard your part is (ratingOf): a star more each
// time the rating doubles.
export function starsOf(chart) {
  if (!chart) return 0;
  return Math.max(1, Math.min(5, 1 + Math.round(Math.log2(Math.max(chart.rating, 0.01) / 1.4))));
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

// Which charts a best was set on. 3.4's are generation 1; 3.5 (2) made
// Easy lighter on some songs and added Harder and up; 3.6 (JAM_GEN 3) charts
// every song from its band and lead, so every chart changed. A best from
// before on a chart that has changed since no longer fits and is dropped
// (never capped or moved). JAM_KEPT lists the levels whose chart is still
// the one from an older generation, and which (none now; the tests check
// it against each chart from 3.5). The server stores each best with the
// generation it was set on (v); a phone's own copy marks the whole record
// (jamV).
export const JAM_GEN = 3;
export const JAM_KEPT = Object.freeze({});
// The generation a level's chart was last changed in.
export const jamGenOf = (level) => JAM_KEPT[level] || JAM_GEN;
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
