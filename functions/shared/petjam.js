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
// Charts are what each singer sings (3.7, no randomness), so a song and a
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
    // A loose, swung feel: from Way harder its runs can come in triplets.
    feel: 'swing',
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
    feel: 'swing',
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
  // ---------- 3.8 ----------
  // Two fast, loud ones (chopped-up breakbeats played on the synth drums,
  // a crushed bass and stabs, half-time drops and stutters), a chiptune
  // and a slow synthwave drive. All our own, like the five above.
  {
    id: 6,
    slug: 'glitch',
    name: 'Kernel Panic',
    mood: 'Glitchy',
    place: 'The data closet',
    blurb: 'Something in the server rack is very, very awake.',
    stage: 'glitch',
    style: 'breakcore',
    bpm: 180,
    root: 62, // D
    scale: 'minor',
    drums: {
      // A chopped break: the kick skips around, ghost snares in between.
      main: { k: 'x..x......x..x..', s: '....x.gx.g..x.gx', h: 'x.x.x.x.x.x.x.x.' },
      soft: { k: 'x.......x.......', s: '................', h: 'x...x...x...x...' },
      // The break on its own (no singing): two bars, the second with a roll.
      break: [
        { k: 'x.x.......x..x..', s: '....x..g.gx.x..x', h: 'x.x.x.x.x.x.x.x.' },
        { k: 'x.x...x...x.....', s: '........x.....g...g...x.xxxxxxxx', h: 'x.x.x.x.x.x.....' },
      ],
      // The drop: half time, the snare on beat three.
      half: { k: 'x.........x.....', s: '........x.......', h: 'x...x...x...x...' },
      // A 32nd-note snare roll into your answer.
      pickup: { k: 'x..x......x.....', s: '........x...g.x.x.x.x.x.xxxxxxxx', h: 'x.x.x.x.x.x.....' },
      // Your answer ends on a tom run down.
      fill: { k: 'x..x......x.....', s: '....x.gx........', h: 'x.x.x.x.........', t: '....................hhmmllhhmmll' },
    },
    bass: 'R-----R-R-F---O-',
    phrases: {
      a: '8: 5 - 1 5 ^1 - 7 5 | 6 - 5 4 3 - . .',
      a2: '8: 5 - 1 5 ^1 - ^2 ^3 | ^2 - ^1 7 ^1 - . .',
      b: '3 4 5 . 5 . 3 4 5 . ^1 . 7 . 5 . | 6 5 4 . 4 . 3 4 3 2 1 . . . . .',
      b2: '3 4 5 . 5 . 3 4 5 . ^1 . ^2 . ^3 . | ^2 ^1 7 . 7 . 6 5 6 . 5 . . . . .',
      c: '8: ^1 - - - 7 - 6 - | 5 - - - - - . .',
      c2: '8: ^1 - - - ^2 - ^3 - | ^2 - - - ^1 - . .',
      d: '8: 5 5 ^1 5 6 5 4 3 | 2 3 4 2 1 - . .',
      d2: '8: 5 5 ^1 5 ^2 ^1 7 6 | 5 6 7 5 ^1 - . .',
      e: '8: ^1 7 ^1 ^2 ^3 - ^2 ^1 | 7 ^1 ^2 7 ^1 - - -',
    },
    form: [
      ['n', 4, [1, 6, 3, 7], { kit: 'break' }],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [3, 7]],
      ['r', 'b', [1, 6]],
      ['p', 'b2', [3, 7]],
      ['n', 2, [6, 7], { kit: 'half', glitch: true }],
      ['r', 'c', [6, 7], { kit: 'half' }],
      ['p', 'c2', [6, 7], { kit: 'half' }],
      ['n', 4, [1, 6, 3, 7], { kit: 'break', glitch: true }],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [3, 7]],
      ['r', 'd', [1, 6]],
      ['p', 'd2', [3, 7]],
      ['n', 2, [6, 7], { kit: 'half', glitch: true }],
      ['r', 'c', [6, 7], { kit: 'half' }],
      ['p', 'c2', [6, 7], { kit: 'half' }],
      ['r', 'b', [1, 6]],
      ['p', 'b2', [3, 7]],
      ['r', 'a', [1, 6]],
      ['p', 'e', [3, 1]],
      ['n', 2, [1, 1]],
    ],
  },
  {
    id: 7,
    slug: 'strobe',
    name: 'Strobe Light Protocol',
    mood: 'Intense',
    place: 'The robotics lab at midnight',
    blurb: 'Lights off, strobe on, and the drive train is screaming.',
    stage: 'strobe',
    style: 'breakcore',
    // Harder and louder: a pounding four-to-the-floor kick under the break.
    flavor: 'hardcore',
    bpm: 192,
    root: 66, // F sharp
    scale: 'harmonic',
    drums: {
      main: { k: 'x.x...x.x.x...x.', s: '....x..g.g..x..g', h: '..x...x...x...x.' },
      soft: { k: 'x...x...x...x...', s: '................', h: '..x...x...x...x.' },
      break: [
        { k: 'x...x...x..xx...', s: '....x.g...g.x.gg', h: 'x.xxx.xxx.xxx.xx' },
        { k: 'x...x...x...x...', s: '........x...g.....x...x.xxxxxxxx', h: 'x.xxx.xxx.......' },
      ],
      half: { k: 'x.........x.x...', s: '........x.......', h: 'x.......x.......' },
      pickup: { k: 'x...x...x...x...', s: '........x.....g.x.x.x.x.xxxxxxxx', h: '..x...x...x.....' },
      fill: { k: 'x...x...x.......', s: '....x..g....x...', h: '..x...x.........', t: '........................hmlhmlhm' },
    },
    bass: 'R.R.R.R.F.F.O.R.',
    phrases: {
      a: '8: 1 1 1 ^1 7 - 5 3 | 4 4 4 3 2 - . .',
      a2: '8: 1 1 1 ^1 7 - ^1 ^2 | ^3 ^3 ^3 ^2 ^1 - . .',
      b: '8: 5 . 5 6 7 - 6 5 | 4 . 4 5 6 - 5 4',
      b2: '8: 5 . 5 6 7 - ^1 ^2 | ^3 . ^3 ^2 ^1 - 7 5',
      c: '8: ^1 - - - - - 7 - | 6 - - - 5 - . .',
      c2: '8: ^3 - - - - - ^2 - | ^1 - - - 7 - . .',
      d: '1 . 3 . 5 . 1 3 5 . ^1 . 7 . 5 . | 6 . 4 . 2 . 6 4 2 . 5 . . . . .',
      d2: '1 . 3 . 5 . 1 3 5 . ^1 . ^2 . ^3 . | ^2 . 7 . 5 . ^2 7 5 . ^1 . . . . .',
    },
    form: [
      ['n', 2, [1, 6], { kit: 'break' }],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [4, 5]],
      ['r', 'b', [1, 6]],
      ['p', 'b2', [4, 5]],
      ['n', 2, [6, 5], { kit: 'half', glitch: true }],
      ['r', 'c', [6, 5], { kit: 'half' }],
      ['p', 'c2', [6, 5], { kit: 'half' }],
      ['n', 4, [1, 6, 4, 5], { kit: 'break', glitch: true }],
      ['r', 'd', [1, 4]],
      ['p', 'd2', [6, 5]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [4, 5]],
      ['r', 'b', [1, 6]],
      ['p', 'b2', [4, 5]],
      ['n', 2, [6, 5], { kit: 'half', glitch: true }],
      ['r', 'c', [6, 5], { kit: 'half' }],
      ['p', 'c2', [6, 5], { kit: 'half' }],
      ['r', 'd', [1, 4]],
      ['p', 'd2', [6, 5]],
      ['r', 'a', [1, 6]],
      ['p', 'a2', [4, 1]],
      ['n', 2, [1, 1]],
    ],
  },
  {
    id: 8,
    slug: 'arcade',
    name: 'Pixel Parade',
    mood: 'Happy',
    place: 'The arcade corner',
    blurb: 'Insert coin. Press start. Collect every power-up.',
    stage: 'arcade',
    style: 'chip',
    bpm: 150,
    root: 68, // A flat
    scale: 'major',
    drums: {
      main: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      soft: { k: 'x.......x.......', s: '................', h: 'x...x...x...x...' },
      pickup: { k: 'x.......x.x.....', s: '....x.......x.xx', h: 'x.x.x.x.x.x.....' },
      fill: { k: 'x.......x.......', s: '....x...........', h: 'x.x.x.x.........', t: '........h.h.m.l.' },
    },
    bass: 'R.R.O.R.R.R.O.F.',
    phrases: {
      a: '8: 1 3 5 3 6 5 3 . | 2 4 6 4 5 - . .',
      a2: '8: 1 3 5 3 6 5 ^1 . | 7 6 5 7 ^1 - . .',
      b: '5 . 5 . 6 5 . 3 . 5 . . 3 . 2 . | 1 . 2 . 3 . 5 . 6 . 5 . . . . .',
      b2: '5 . 5 . 6 5 . 3 . 5 . . ^1 . 7 . | 6 . 7 . ^1 . ^2 . ^1 . . . . . . .',
      c: '8: 3 3 4 5 5 4 3 2 | 1 1 2 3 3 - 2 .',
      c2: '8: 3 3 4 5 5 4 3 2 | 1 1 2 3 2 - 1 .',
      d: '8: ^1 - 5 - 6 7 ^1 . | ^2 - 6 - 7 ^1 ^2 .',
      d2: '8: ^3 - ^2 - ^1 7 6 . | 5 6 7 ^2 ^1 - - .',
    },
    form: [
      ['n', 2, [1, 4]],
      ['r', 'a', [1, 4]],
      ['p', 'a2', [1, 5]],
      ['r', 'b', [6, 4]],
      ['p', 'b2', [5, 1]],
      ['r', 'c', [1, 5]],
      ['p', 'c2', [1, 5]],
      ['n', 2, [4, 5]],
      ['r', 'd', [4, 5]],
      ['p', 'd2', [4, 1]],
      ['r', 'a', [1, 4]],
      ['p', 'a2', [1, 5]],
      ['r', 'b', [6, 4]],
      ['p', 'b2', [5, 1]],
      ['r', 'c', [1, 5]],
      ['p', 'c2', [1, 5]],
      ['r', 'd', [4, 5]],
      ['p', 'd2', [4, 1]],
      ['n', 2, [1, 1]],
    ],
  },
  {
    id: 9,
    slug: 'drive',
    name: 'Long Drive Home',
    mood: 'Dreamy',
    place: 'The highway home, after the event',
    blurb: 'Trophy in the back seat, neon on the road, nobody talking.',
    stage: 'drive',
    style: 'synthwave',
    bpm: 104,
    root: 64, // E
    scale: 'dorian',
    sevenths: true,
    drums: {
      main: { k: 'x.......x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      soft: { k: 'x.......x.......', s: '................', h: '..x...x...x...x.' },
      pickup: { k: 'x.......x.......', s: '....x.......x.xx', h: 'x.x.x.x.x.x.....' },
      fill: { k: 'x.......x.......', s: '....x...........', h: 'x.x.x.x.........', t: '........h...m.l.' },
    },
    bass: 'R.O.R.O.R.O.F.O.',
    phrases: {
      a: '8: 5 - - 6 7 - 5 . | 4 - 3 4 3 - - .',
      a2: '8: 5 - - 4 3 - 1 . | 2 - 3 2 1 - - .',
      b: '8: 1 2 3 5 - - 4 3 | 2 - - 1 v7 - - .',
      b2: '8: 1 2 3 5 - - 6 7 | ^1 - - 7 5 - - .',
      c: '3 . 3 . 3 . 4 5 - - 3 . 1 - - . | 2 . 2 . 2 . 3 4 - - 2 . v7 - - .',
      c2: '3 . 3 . 3 . 4 5 - - 4 . 3 - - . | 2 . 2 . 2 . 3 4 - - 2 . 1 - - .',
    },
    form: [
      ['n', 2, [1, 4]],
      ['r', 'a', [1, 4]],
      ['p', 'a2', [6, 5]],
      ['r', 'b', [1, 4]],
      ['p', 'b2', [6, 5]],
      ['r', 'c', [4, 1]],
      ['p', 'c2', [4, 5]],
      ['n', 2, [6, 5]],
      ['r', 'a', [1, 4]],
      ['p', 'a2', [6, 5]],
      ['r', 'b', [1, 4]],
      ['p', 'b2', [6, 5]],
      ['r', 'c', [4, 1]],
      ['p', 'c2', [4, 1]],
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
  song.form.forEach(([who, what, chords, opts], i) => {
    let bars;
    let notes = [];
    if (who === 'n') bars = what;
    else {
      const p = parsePhrase(song, song.phrases[what]);
      bars = Math.ceil(p.steps / STEPS_PER_BAR);
      notes = p.notes.map((n) => ({ ...n, step: at + n.step, who, block: i }));
      melody.push(...notes);
    }
    // opts (3.8): kit, the drum set the band plays in this block instead of
    // the usual one (a half-time drop, a full break with no singing); glitch,
    // stutters at the end of a band-only block.
    blocks.push({ who, start: at, bars, chords: chords || [1], phrase: who === 'n' ? null : what, notes, kit: opts?.kit || null, glitch: !!opts?.glitch });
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
// plays exactly this list (src/petgames/jamAudio.js) under the singers; the
// charts lock their vocal touches to its drums (3.7).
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
const CRASH_STYLES = ['funk', 'rock', 'edm', 'breakcore', 'chip', 'synthwave'];
const bandCache = new Map();
export function bandOf(song) {
  if (song.fresh) return song.band || (song.band = makeBand(song));
  if (!bandCache.has(song.id)) bandCache.set(song.id, makeBand(song));
  return bandCache.get(song.id);
}
// A drum set's bar: a set can be one bar, or a list of bars played in turn (3.8).
const barOf = (set, bar) => (Array.isArray(set) ? set[bar % set.length] : set);
// A snare mark's loudness: g is a ghost note (3.8), anything else a full hit.
const GHOST = 0.3;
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
    // A band-only block plays softly, unless it has its own drum set (3.8).
    const soft = blk.who === 'n' && !blk.kit;
    const half = blk.kit === 'half';
    for (let bar = 0; bar < blk.bars; bar++) {
      const s0 = blk.start + bar * STEPS_PER_BAR;
      const chord = chordAt(song, s0);
      const special = blk.who !== 'n' && bar === blk.bars - 1 ? song.drums[blk.who === 'p' ? 'fill' : 'pickup'] : null;
      const pat = special || barOf(blk.kit ? song.drums[blk.kit] : song.drums[soft ? 'soft' : 'main'], bar);
      const add = (part, at, extra = {}) => ev.push({ step: s0 + at, part, ...extra });
      for (const [i] of hitsOf(pat.k)) add('kick', i, { v: 1 });
      // A snare run into the next phrase grows louder; g is a ghost note.
      for (const [i, c] of hitsOf(pat.s)) add('snare', i, { v: c === 'g' ? GHOST : special && i >= 12 ? round6(0.5 + (i - 12) / 8) : 1 });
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
        // A half-time drop: the bass only on the bar's two big beats.
        if (half && i % 8 !== 0) continue;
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
      } else if (style === 'breakcore') {
        // 3.8: crushed stabs on the off-beats, a dark pad in a drop.
        if (half || soft) {
          if (bar % 2 === 0 || blk.bars === 1) add('chord', 0, { kind: 'pad', midis: tones, len: 16 * Math.min(2, blk.bars - bar) });
        } else for (const i of [0, 3, 6, 10]) add('chord', i, { kind: 'crush', midis: tones, len: 1.4 });
      } else if (style === 'chip') {
        // 3.8: a fast arpeggio up and down the chord (every sixteenth).
        const order = [0, 1, 2, 3, 2, 1];
        const ts = [...tones.slice(0, 3), tones[0] + 12];
        for (let i = 0; i < STEPS_PER_BAR; i++) if (!soft || i % 4 === 0) add('arp', i, { midi: ts[order[i % order.length]] + 12, len: 0.8 });
      } else if (style === 'synthwave') {
        // 3.8: a wide pad, and an arpeggio in eighths an octave up.
        add('chord', 0, { kind: 'pad', midis: tones, len: 16 });
        if (!soft) {
          const order = [0, 1, 2, 1];
          for (let i = 0; i < STEPS_PER_BAR; i += 2) add('arp', i, { midi: tones[order[(i / 2) % order.length]] + 12, len: 1.6 });
        }
      }
      // Stutters (3.8): the last half bar of a band-only block, the chord
      // chopped into 32nds that drop in pitch, like a tape stopping.
      if (blk.glitch && bar === blk.bars - 1)
        for (let k = 0; k < 16; k++) add('glitch', 8 + k / 2, { midi: tones[k % 3] + 12 - Math.floor(k / 4) * 2, len: 0.4, v: round6(1 - k / 24) });
    }
  }
  return ev.sort((a, b) => a.step - b.step);
}

// ---------- charts ----------
// A chart is what each singer sings (3.7), the way sing-off rhythm games
// are charted: the notes you press are your pet's singing, the rival's
// notes are the rival's, and the band (bandOf) plays underneath as music.
// The singers sing exactly the chart's notes (chart.voice), so a busier
// chart is busier singing that you hear.
//   Easy: the tune's main notes, far apart, long ones held.
//   Normal: the written tune in eighths, sustained notes held.
//   Hard: every note of the tune, and a few vocal touches that lock to the
//     drums: a grace note into a long note on a bar's first beat, a long
//     note sung again on the snare, a short run across a small leap.
//   Harder: more of them: pickups on beats 1 and 3, quick turns (trills) on
//     long notes, runs across bigger leaps, a run down at the end of each
//     phrase after its held note, a long note sung again on a kick that
//     comes off the beat, and a two-note harmony on the phrase's first note.
//   Way harder: sixteenth-note runs and trills anywhere, a grace note into
//     every beat, harmonies on each bar's first note and the big drum hits.
//   Impossible: 32nd-note runs and trills, grace notes into every eighth,
//     harmonies on the snare too, and three-note chords on the phrase's
//     first note in songs with a cymbal crash.
//   Nightmare (3.9): all of that, a grace note into every sixteenth, a
//     harmony on every tune note that has room for one, and in the
//     singer's rests the bass line sung along with the band (a riff: the
//     bass's own notes, on its own beats, in the singer's range).
// Every touch comes from a rule about the music (nothing is left to
// chance), so the same spot in the music always gets the same touch, and
// its notes are passing notes, neighbor notes or chord notes in the song's
// scale.
//
// Lanes come from pitch: in each phrase every pitch has its lane (higher
// to the right, never left of a lower one), moves follow the tune (up is
// right, down is left, a repeat stays, only a real leap crosses the whole
// board), the same phrase is charted the same way every time, a sequence
// (the same bit of tune moved up or down) gets the same lane shape, and
// your answer echoes the rival's call. A tune wider than the four lanes
// never zigzags: where it runs past the edge it stays in the edge lane, a
// long scale run starts a new stair two lanes back (a roll), and the line
// only turns back the other way where the tune breaks (a new bar, a rest,
// after a long note).
// If a touch can't be played where its pitch belongs (a lane still busy,
// too many quick presses in one lane), the touch is dropped: a note is
// never moved to whatever lane happens to be free.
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
// level: 0 Easy to 6 Nightmare; lead: which notes of the tune ('beats',
// 'eighths' or 'all'); gap: Easy's shortest time between notes; hold: a
// note at least this long (seconds) is a hold; most: the most notes at
// once (holds count).
const DIFF_RULES = {
  easy: { level: 0, lead: 'beats', gap: 0.55, hold: 0.7, most: 1 },
  normal: { level: 1, lead: 'eighths', hold: 0.4, most: 1 },
  hard: { level: 2, lead: 'all', hold: 0.35, most: 1 },
  harder: { level: 3, lead: 'all', hold: 0.3, most: 2 },
  wayharder: { level: 4, lead: 'all', hold: 0.26, most: 2 },
  impossible: { level: 5, lead: 'all', hold: 0.22, most: 3 },
  nightmare: { level: 6, lead: 'all', hold: 0.2, most: 3 },
};
export const diffRules = (diff) => DIFF_RULES[diff] || null;

// The vocal touches from Hard up (by level):
//   pass: the widest leap (in scale steps) that gets a run of passing notes;
//   pick: [beat, shortest]: a note on every `beat` steps at least `shortest`
//     steps long gets a grace note just before it;
//   fall: the most notes in the run down after a phrase's last note (0 none);
//   fallBy: the run's note lengths to try (steps);
//   trill: 0 none, 1 a quick turn (the note, the one above, the note),
//     2 a sixteenth trill, 3 a 32nd trill where the tempo allows;
//   split: a long note is sung again on the snare ('snare'), on the snare
//     or a kick ('beat', the first one), or on each of them ('all');
//   free: touches on any sixteenth (otherwise on the eighths, and on a
//     sixteenth only where the drums hit);
//   fine: 32nds in runs;
//   dbl: two-note harmonies on 'start' (the phrase's first note), 'bars'
//     (also each bar's first note and kick-with-snare hits) or 'back' (the
//     snare too, 'all' every tune note); triple: a three-note chord on a
//     crash that starts a phrase; riff: the bass line sung in the rests.
const TOUCHES = {
  2: { pass: 3, pick: [4, 3], fall: 0, trill: 0, split: 'beat', free: false, fine: false, dbl: null },
  3: { pass: 4, pick: [4, 2], fall: 2, fallBy: [2, 1], trill: 1, split: 'all', free: false, fine: false, dbl: 'start' },
  4: { pass: 7, pick: [4, 1], fall: 3, fallBy: [1], trill: 2, split: 'all', free: true, fine: false, dbl: 'bars' },
  5: { pass: 9, pick: [2, 1], fall: 4, fallBy: [1, 0.5], trill: 3, split: 'all', free: true, fine: true, dbl: 'back', triple: true },
  6: { pass: 9, pick: [1, 1], fall: 4, fallBy: [1, 0.5], trill: 3, split: 'all', free: true, fine: true, dbl: 'all', triple: true, riff: true },
};
// Trills, as [steps after the note starts, 1 the note above or 0 the note]:
// the first shape that fits the grid and leaves the note `need` steps.
const TRILLS = {
  1: [
    { need: 5, at: [[2, 1], [3, 0]] },
    { need: 6, at: [[2, 1], [4, 0]] },
  ],
  2: [{ need: 6, at: [[1, 1], [2, 0], [3, 1], [4, 0]] }],
  3: [{ need: 4, at: [[0.5, 1], [1, 0], [1.5, 1], [2, 0]] }],
  // A swung song's, from Way harder: in triplets.
  swing: { need: 4, at: [[2 / 3, 1], [4 / 3, 0], [2, 1], [8 / 3, 0]] },
};

// The tune notes a difficulty keeps from a phrase (each { ...note, t }).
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

// Is scale degree d a note of the chord on degree c (its root, third,
// fifth, and seventh in songs with sevenths)?
export function isChordTone(song, d, c) {
  const k = (((d - c) % 7) + 7) % 7;
  return k === 0 || k === 2 || k === 4 || (!!song.sevenths && k === 6);
}

// The drums' hits in one phrase (steps from its start → the parts that hit:
// k kick, s snare, h hat, o open hat, t tom). The last bar of the rival's
// call plays the song's pickup bar and the last of your answer its fill.
function grooveOf(song, who, steps, kit = null) {
  const hits = new Map();
  const bars = steps / STEPS_PER_BAR;
  for (let bar = 0; bar < bars; bar++) {
    const special = bar === bars - 1 ? song.drums[who === 'p' ? 'fill' : 'pickup'] : null;
    const pat = special || barOf(kit ? song.drums[kit] : song.drums.main, bar);
    for (const part of ['k', 's', 'h', 'o', 't'])
      for (const [i] of hitsOf(pat[part])) {
        const st = bar * STEPS_PER_BAR + i;
        if (!hits.has(st)) hits.set(st, new Set());
        hits.get(st).add(part);
      }
  }
  return hits;
}

// What a singer sings in one phrase at a difficulty: the tune notes it
// keeps, with the difficulty's touches. [{ step, len, degree, src, key }]
// (steps from the phrase's start), in order, one note at a time. src:
// 'lead' (a note of the written tune, shortened when a touch takes its
// end), 'pickup', 'pass' (a run across a leap), 'trill', 'split' (a long
// note sung again), 'fall' (the run at a phrase's end). key names the
// touch, so it can be left out (off: keys to leave out; 'merge:i' sings
// tune note i as part of the one before; mi: a tune note's place).
function singLine(song, p, chords, who, rules, sps, off, base = null, kit = null) {
  const mel = [];
  for (const [i, n] of leadPick(p.notes, rules, sps).entries()) {
    const prev = mel[mel.length - 1];
    if (off.has(`merge:${i}`)) {
      if (prev) prev.len = n.step + n.len - prev.step;
    } else mel.push({ ...n, i });
  }
  const T = base && TOUCHES[rules.level];
  if (!T) return mel.map((n) => ({ step: n.step, len: n.len, degree: n.degree, src: 'lead', key: null, mi: n.i }));
  const G = grooveOf(song, who, p.steps, kit);
  const hit = (st, parts) => G.has(st) && (!parts || parts.some((x) => G.get(st).has(x)));
  // Touches sit on the eighths, and on a sixteenth where the drums hit
  // (from Way harder, on any sixteenth; on Impossible, 32nds too).
  // A swung song's runs, from Way harder: triplets first (three notes to an
  // eighth, or to a beat).
  const swing = T.free && song.feel === 'swing';
  const third = (st) => Math.abs(st * 3 - Math.round(st * 3)) < 1e-6;
  const onGrid = (st) => st >= 0 && (Number.isInteger(st) || T.fine || (swing && third(st))) && (T.free || st % 2 === 0 || hit(st));
  const runBy = (units, n) => (swing && n >= 2 ? [2 / 3, 4 / 3, ...units] : units);
  const chordOf = (st) => chords[Math.floor(st / STEPS_PER_BAR) % chords.length];
  const ev = [];
  const add = (step, degree, src, key, end, mi) => ev.push({ step, degree, src, key, end, mi });
  mel.forEach((a, k) => {
    const b = mel[k + 1];
    const aEnd = a.step + a.len;
    // Where a's own singing ends (its touches take the time after).
    let tail = b ? Math.min(aEnd, b.step) : aEnd;
    const lo = a.step + 1;
    // 1. Into the next note: a run across a leap, or else a grace note.
    let first = null;
    if (b) {
      const dd = b.degree - a.degree;
      const span = Math.abs(dd);
      // (As many of the scale steps just before b as there are lanes between them.)
      const room = Math.max(1, Math.abs(base.get(b.i) - base.get(a.i)) - 1);
      if (span >= 2 && span <= T.pass && room >= 1 && !off.has(`pass:${a.i}`)) {
        const n = Math.min(span - 1, room);
        for (const u of runBy(T.fine ? [1, 0.5] : [1, 2], n)) {
          const pos = Array.from({ length: n }, (_, j) => round6(b.step - (n - j) * u));
          // (A triplet run can start a triplet after the note: three to the eighth.)
          if (pos[0] < (u === 2 / 3 ? a.step + u - 1e-6 : lo) || !pos.every(onGrid)) continue;
          pos.forEach((st, j) => add(st, b.degree - Math.sign(dd) * (n - j), 'pass', `pass:${a.i}`, b.step));
          first = pos[0];
          break;
        }
      }
      if (first == null && b.step % T.pick[0] === 0 && b.len >= T.pick[1] && !off.has(`pick:${b.i}`)) {
        // From a's side a step away; next to a step, the neighbor on the far
        // side; from the other side when that one has no lane to go to.
        const want = span >= 2 ? b.degree - Math.sign(dd) : a.degree === b.degree - 1 ? b.degree + 1 : b.degree - 1;
        const [la, lb] = [base.get(a.i), base.get(b.i)];
        const d = [want, 2 * b.degree - want].find((x) => {
          const l = lb + Math.sign(x - b.degree);
          return x !== a.degree && l >= 0 && l < LANES && (l === la ? false : Math.sign(l - la) === Math.sign(x - a.degree));
        });
        for (const u of d == null ? [] : T.free ? [1] : [1, 2]) {
          const st = b.step - u;
          if (st < lo || !onGrid(st)) continue;
          add(st, d, 'pickup', `pick:${b.i}`, b.step);
          first = st;
          break;
        }
      }
      if (first != null) tail = Math.min(tail, first);
    }
    // 1b. Nightmare: in a rest after the note, the bass line sung along
    // with the band (its notes on its own beats, the chord's root, fifth or
    // octave in the singer's range), up to whatever comes next.
    if (T.riff && !off.has(`riff:${a.i}`)) {
      const until = b ? (first != null ? first : b.step) : p.steps;
      const half = kit === 'half';
      const hits = [];
      for (let st = Math.ceil(aEnd); st < until; st++) {
        const ch = song.bass[st % STEPS_PER_BAR];
        if (!'RFO'.includes(ch) || (half && st % 8 !== 0)) continue;
        hits.push([st, ch]);
      }
      if (hits.length) {
        hits.forEach(([st, ch], j) => {
          const c = chordOf(st);
          const tone = c + (ch === 'F' ? 4 : ch === 'O' ? 7 : 0);
          // The octave nearest the note before (the bass's own notes, moved up to sing).
          let d = tone;
          while (d - a.degree > 3) d -= 7;
          while (a.degree - d > 3) d += 7;
          add(st, d, 'riff', `riff:${a.i}`, j + 1 < hits.length ? hits[j + 1][0] : until);
        });
      }
    }
    // 2. The phrase's last note: held, then a run down to the chord note below.
    let body = tail;
    if (!b && T.fall && !off.has(`fall:${a.i}`)) {
      const c = chordOf(Math.max(a.step, tail - 1));
      let target = a.degree - 1;
      while (!isChordTone(song, target, c)) target--;
      const n = a.degree - target;
      if (n <= T.fall && n <= base.get(a.i))
        for (const u of runBy(T.fallBy, n)) {
          const pos = Array.from({ length: n }, (_, j) => round6(tail - (n - j) * u));
          if (pos[0] < a.step + 3 || !pos.every(onGrid)) continue;
          pos.forEach((st, j) => add(st, a.degree - j - 1, 'fall', `fall:${a.i}`, tail));
          body = pos[0];
          break;
        }
    }
    // 3. A long note's own touch: a trill (the note and the one above, or
    // below when its lane is on the right edge), or the note sung again
    // where the drums hit.
    // (A 32nd trill only where one lane can take every other 32nd.)
    const shapes = [...(swing ? [TRILLS.swing] : []), ...((T.trill === 3 && sps < MIN_LANE_GAP + 0.01 ? TRILLS[2] : TRILLS[T.trill]) || [])];
    const tr = off.has(`trill:${a.i}`) ? null : shapes.find((x) => body - a.step >= x.need && x.at.every(([o]) => onGrid(round6(a.step + o))));
    const trilled = !!tr;
    const nb = base.get(a.i) === LANES - 1 ? -1 : 1;
    if (tr) for (const [o, up] of tr.at) add(round6(a.step + o), a.degree + up * nb, 'trill', `trill:${a.i}`, body);
    if (!trilled && T.split && !off.has(`split:${a.i}`)) {
      const parts = T.split === 'snare' ? ['s'] : ['s', 'k'];
      let last = a.step;
      for (let st = a.step + 2; st <= body - 2; st++) {
        if (st - last < 2 || !(hit(st, parts) || st % 8 === 4)) continue;
        add(st, a.degree, 'split', `split:${a.i}`, body);
        last = st;
        if (T.split !== 'all') break;
      }
    }
    add(a.step, a.degree, 'lead', null, body, a.i);
  });
  ev.sort((x, y) => x.step - y.step);
  return ev
    .map((e, j) => ({ step: e.step, len: round6(Math.min(e.end, ev[j + 1] ? ev[j + 1].step : Infinity) - e.step), degree: e.degree, src: e.src, key: e.key, mi: e.mi }))
    .filter((e) => e.len > 0);
}

// How long (seconds) a sung note is held: only long ones, ending a little
// before the note does and always clear of the next one.
function holdOf(n, next, rules, sps) {
  if (n.len < 3 || n.len * sps < rules.hold - 1e-9) return 0;
  let h = (n.len - Math.max(1, Math.min(2, n.len / 4))) * sps;
  if (next) h = Math.min(h, next.t - n.t - MIN_LANE_GAP - 0.02);
  return h >= 0.15 ? round6(h) : 0;
}

// How many lanes a move of dd scale steps wants: a step one lane, a third
// one or two, a fourth or fifth two or three, an octave the whole board.
const WANT = [0, 1, 1.5, 2, 2.5, 3];
// The cost of moving dl lanes when the tune moves dd scale steps (dm
// semitones) with `gap` seconds free in between; Infinity: never. Up is
// right, down is left, a repeat stays; three lanes only on a real leap (a
// fourth or more).
// unit: a step into or out of a touch, which must read as one: a run is a
// stair, a trill two lanes side by side, a grace note the lane next door.
// When a tune runs wider than four lanes it can stay in the edge lane (the
// tune moves, the lane doesn't: worse in a quick stepwise run), start a
// new stair two lanes back in a long scale run (restart: laneLine says when),
// or turn back against the tune, but only at a break (a new bar, after a
// rest, after a long note; never on the leap itself). A step is one lane:
// two lanes for a step cost more. `at`: 'break', 'leap', 'run' or ''.
function moveCost(dd, dm, dl, gap, unit, at, restart = false) {
  if (unit && Math.abs(dd) === 1 && dl !== dd) return 30;
  if (dl === 0) {
    if (gap < MIN_LANE_GAP - 1e-9) return Infinity;
    return dd === 0 ? 0 : at === 'run' ? 12 : 6;
  }
  if (Math.abs(dl) === 3 && Math.abs(dm) < 5) return Infinity;
  if (dd === 0) return 8 + Math.abs(dl);
  if (Math.sign(dl) !== Math.sign(dd)) return restart ? 5 : at === 'break' ? 5 + 1.5 * Math.abs(dl) : Infinity;
  return (Math.abs(dd) === 1 ? 2 : 0.4) * Math.abs(Math.abs(dl) - WANT[Math.min(5, Math.abs(dd))]);
}

// The lanes for one phrase's sung line (each { t, hold, degree, midi,
// step }). Every pitch gets a home lane for the phrase (to start with:
// spread across the board by the tune's steps, placed by how high the
// phrase sits; from: the call's homes, for an answer), then the cheapest
// path by moveCost plus a pull to each note's home and, in an answer, to
// the call's lane at the same spot (echo: { step: { lane, degree, prev } }),
// a pull to a sequence's lane shape (shapes: half bars charted before), and
// a tiny seeded tie-break. The homes are then the pitch order that keeps
// most notes in their lane (homesOf), and again until they settle. Returns
// { lanes, home }, or
// { dead } (the first note no lane can take) if there is no way at all.
function laneLine(notes, { echo = null, from = null, seed = '', center = 0, shapes = null }) {
  const n = notes.length;
  if (!n) return { lanes: [], home: new Map() };
  const degs = [...new Set(notes.map((x) => x.degree))].sort((a, b) => a - b);
  // Echo where the answer sings the call's tune: the same note (moved by
  // the same amount as where they first meet) coming from the same note.
  const met = notes.find((x) => echo?.[x.step]);
  const shift = met ? met.degree - echo[met.step].degree : 0;
  const match = (i) => echo?.[notes[i].step] && echo[notes[i].step].degree + shift === notes[i].degree;
  const echoed = notes.map((x, i) => match(i) && (i === 0 || (match(i - 1) && echo[x.step].prev === notes[i - 1].step)));
  let home = new Map();
  {
    const pos = [0];
    for (let i = 1; i < degs.length; i++) pos.push(pos[i - 1] + (degs[i] - degs[i - 1] >= 3 ? 2 : 1));
    const span = pos[pos.length - 1];
    const mid = (degs[0] + degs[degs.length - 1]) / 2;
    const base = span >= 3 ? 0 : Math.max(0, Math.min(3 - span, Math.round((3 - span) / 2 + (mid > center ? 0.25 : -0.25))));
    degs.forEach((d, i) => home.set(d, span > 3 ? Math.round((pos[i] * 3) / span) : base + pos[i]));
    if (from) for (const d of degs) if (from.has(d - shift)) home.set(d, from.get(d - shift));
  }
  // A sequence: a half bar sung before (in another phrase) with the same
  // rhythm and steps, moved up or down: its moves again (want: the lane move
  // into each note, or null).
  const want = new Array(n).fill(null);
  if (shapes)
    for (const u of unitsOf(notes)) {
      const moves = shapes.get(u.key);
      if (moves) u.idx.forEach((i, k) => k > 0 && (want[i] = moves[k]));
    }
  const R = rand01(seed);
  const noise = notes.map(() => [0, 1, 2, 3].map(() => R() * 1e-3));
  const where = notes.map((b, i) => {
    const a = notes[i - 1];
    if (!a) return '';
    if (Math.abs(b.degree - a.degree) >= 3) return 'leap';
    if (b.step % STEPS_PER_BAR === 0 || b.step - (a.step + a.len) >= 2 || a.len >= 4) return 'break';
    return Math.abs(b.degree - a.degree) === 1 && b.step - a.step <= 2 ? 'run' : '';
  });
  // A scale run that has stepped a lane at a time into the edge of the
  // board (two such steps) starts a new stair two lanes back (a roll),
  // instead of piling up in the edge lane. stair: the tune's third step the
  // same way in a row, with at least one more after it (so the new stair
  // has two notes or more).
  const stepAt = (i) => (i > 0 && i < n && where[i] !== 'leap' && Math.abs(notes[i].degree - notes[i - 1].degree) === 1 ? notes[i].degree - notes[i - 1].degree : 0);
  const stair = notes.map((b, i) => i >= 3 && stepAt(i) !== 0 && [i - 2, i - 1, i + 1].every((k) => stepAt(k) === stepAt(i)));
  // A path's state: its lane, how many quick presses in a row in it, and
  // how many one-lane steps with the tune led there (0, 1, 2 or more).
  const F = 3;
  const S = LANES * JACK_MAX * F;
  const laneOf = (st) => Math.floor(st / (JACK_MAX * F));
  const path = () => {
    // (A touch follows the tune first: only a light pull to its home.)
    const own = (i, l) => (home.get(notes[i].degree) !== l ? (notes[i].key ? 0.5 : 2) : 0) + (echoed[i] && echo[notes[i].step].lane !== l ? 5 : 0) + noise[i][l];
    const cost = [];
    const back = [];
    const first = new Array(S).fill(Infinity);
    for (let l = 0; l < LANES; l++) first[l * JACK_MAX * F] = own(0, l);
    cost.push(first);
    back.push(new Array(S).fill(-1));
    for (let i = 1; i < n; i++) {
      const a = notes[i - 1];
      const b = notes[i];
      const dd = b.degree - a.degree;
      const row = new Array(S).fill(Infinity);
      const from = new Array(S).fill(-1);
      const mine = [0, 1, 2, 3].map((l) => own(i, l));
      const gap = b.t - (a.t + a.hold);
      for (let ps = 0; ps < S; ps++) {
        const c0 = cost[i - 1][ps];
        if (c0 === Infinity) continue;
        const pl = laneOf(ps);
        const run = (Math.floor(ps / F) % JACK_MAX) + 1;
        const steps = ps % F;
        const edge = pl === (dd < 0 ? 0 : LANES - 1);
        for (let l = 0; l < LANES; l++) {
          const restart = stair[i] && steps === 2 && edge && Math.abs(l - pl) === 2;
          const m = moveCost(dd, b.midi - a.midi, l - pl, gap, !!(a.key || b.key), where[i], restart);
          if (m === Infinity) continue;
          let nrun = 1;
          const c = c0 + m + mine[l] + (want[i] != null && l - pl !== want[i] ? 6 : 0);
          if (l === pl && b.t - a.t < JACK_FAST) {
            nrun = run + 1;
            if (nrun > JACK_MAX) continue;
          }
          const s = (l * JACK_MAX + nrun - 1) * F + (Math.abs(dd) === 1 && l - pl === dd ? Math.min(2, steps + 1) : 0);
          if (c < row[s]) {
            row[s] = c;
            from[s] = ps;
          }
        }
      }
      cost.push(row);
      back.push(from);
      if (row.every((c) => c === Infinity)) return { dead: i };
    }
    let s = 0;
    for (let k = 1; k < S; k++) if (cost[n - 1][k] < cost[n - 1][s]) s = k;
    const lanes = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      lanes[i] = laneOf(s);
      s = back[i][s];
    }
    return lanes;
  };
  let lanes = null;
  for (let round = 0; round < 6; round++) {
    lanes = path();
    if (lanes.dead != null) return { lanes: null, dead: lanes.dead, home };
    const next = homesOf(notes, lanes);
    if ([...next].every(([d, l]) => home.get(d) === l)) break;
    home = next;
  }
  return { lanes, home: homesOf(notes, lanes) };
}
// A phrase's sung line in half bars of three notes or more (in order):
// { key (the rhythm and the steps between the notes), idx (their places) }.
function unitsOf(notes) {
  const by = new Map();
  notes.forEach((x, i) => {
    const h = Math.floor(x.step / 8);
    if (!by.has(h)) by.set(h, []);
    by.get(h).push(i);
  });
  const out = [];
  for (const [h, idx] of by) {
    if (idx.length < 3) continue;
    const key = idx.map((i, k) => `${round6(notes[i].step - h * 8)}:${notes[i].len}:${k ? notes[i].degree - notes[idx[k - 1]].degree : ''}`).join(',');
    out.push({ key, idx });
  }
  return out;
}

// Each pitch's home lane: in pitch order (a higher pitch never left of a
// lower one), the order that keeps the most notes where they are (on a
// tie, the lane a pitch had first).
function homesOf(notes, lanes) {
  const count = new Map();
  notes.forEach((x, i) => {
    if (!count.has(x.degree)) count.set(x.degree, { c: [0, 0, 0, 0], first: lanes[i] });
    count.get(x.degree).c[lanes[i]]++;
  });
  // In pitch order (a higher pitch never left of a lower one): the order
  // that keeps the most notes in their lane.
  const degs = [...count.keys()].sort((a, b) => a - b);
  const score = (d, l) => {
    const { c, first } = count.get(d);
    return c[l] * 4 + (l === first ? 1 : 0);
  };
  const best = degs.map(() => new Array(LANES).fill(-Infinity));
  const back = degs.map(() => new Array(LANES).fill(-1));
  degs.forEach((d, i) => {
    for (let l = 0; l < LANES; l++) {
      if (i === 0) best[0][l] = score(d, l);
      else
        for (let pl = 0; pl <= l; pl++)
          if (best[i - 1][pl] + score(d, l) > best[i][l]) {
            best[i][l] = best[i - 1][pl] + score(d, l);
            back[i][l] = pl;
          }
    }
  });
  const out = new Map();
  let l = best[degs.length - 1].indexOf(Math.max(...best[degs.length - 1]));
  for (let i = degs.length - 1; i >= 0; i--) {
    out.set(degs[i], l);
    l = back[i][l];
  }
  return out;
}

// Does a note sit where its pitch says: its home lane, or a move that
// follows the tune from the note before?
const explained = (x, prev, home) => home.get(x.degree) === x.lane || (!!prev && Math.sign(x.lane - prev.lane) === Math.sign(x.degree - prev.degree));
// Does a move follow the tune (up right, down left, a repeat stays; a
// step into or out of a touch exactly one lane)?
const follows = (a, b) => !a || !b || (Math.abs(b.degree - a.degree) === 1 ? b.lane - a.lane === b.degree - a.degree : Math.sign(b.lane - a.lane) === Math.sign(b.degree - a.degree));

// The first note that breaks a playing rule (a lane still busy, a fourth
// quick press in one lane, too many notes at once), or null.
function clashOf(notes, most) {
  for (let lane = 0; lane < LANES; lane++) {
    const list = notes.filter((x) => x.lane === lane).sort((a, b) => a.t - b.t);
    let run = 1;
    for (let i = 1; i < list.length; i++) {
      if (list[i].t - (list[i - 1].t + list[i - 1].hold) < MIN_LANE_GAP - 1e-9) return [list[i - 1], list[i]];
      run = list[i].t - list[i - 1].t < JACK_FAST ? run + 1 : 1;
      if (run > JACK_MAX) return list.slice(i - run + 1, i + 1);
    }
  }
  for (const x of notes) {
    const at = notes.filter((y) => Math.abs(y.t - x.t) < 1e-6 || (y.hold > 0 && y.t < x.t - 1e-6 && y.t + y.hold > x.t - 1e-6));
    if (at.length > most) return at;
  }
  return null;
}

// One phrase charted for one singer at a difficulty: its sung line, its
// lanes, then the harmonies. Steps and times from the phrase's start.
// echo/from: the call's lanes and homes (for an answer); center: the
// song's middle pitch (a degree). Returns { notes, home }.
function chartPhrase(song, who, phrase, chords, rules, sps, { echo, from, seed, center, shapes, kit = null }) {
  const p = parsePhrase(song, song.phrases[phrase]);
  const T = TOUCHES[rules.level];
  const crash = CRASH_STYLES.includes(song.style);
  const off = new Set();
  // The tune alone, laid out first: its lanes guide which way each touch goes.
  const timed = (line) => {
    const notes = line.map((x) => ({ ...x, midi: degreeToMidi(song, x.degree), t: round6(x.step * sps) }));
    notes.forEach((x, i) => (x.hold = x.src === 'lead' || x.src === 'fall' || x.src === 'trill' || x.src === 'split' ? holdOf(x, notes[i + 1], rules, sps) : 0));
    return notes;
  };
  for (let round = 0; round < 200; round++) {
    const tune = timed(singLine(song, p, chords, who, rules, sps, off));
    const alone = laneLine(tune, { echo, from, seed, center, shapes });
    if (!alone.lanes) {
      off.add(`merge:${tune[alone.dead].mi}`);
      continue;
    }
    const base = new Map(tune.map((x, i) => [x.mi, alone.lanes[i]]));
    const line = singLine(song, p, chords, who, rules, sps, off, base, kit);
    const notes = timed(line);
    const { lanes, home, dead } = laneLine(notes, { echo, from, seed, center, shapes });
    if (!lanes) {
      // No lane at all for a note (not seen in the songs): leave out its
      // touch, or sing that tune note as part of the one before.
      const x = notes[dead];
      off.add(x.key || `merge:${x.mi}`);
      continue;
    }
    notes.forEach((x, i) => (x.lane = lanes[i]));
    // A touch that can't sit where its pitch belongs is dropped.
    // (A touch has to follow the tune both into it and out of it.)
    const stray = notes.find((x, i) => x.key && !(follows(notes[i - 1], x) && follows(x, notes[i + 1])));
    if (stray) {
      off.add(stray.key);
      continue;
    }
    // Touches never push the tune itself around: from one tune note to the
    // next, the lanes go against the tune no more often than with the tune alone.
    const sungTune = notes.filter((x) => x.src === 'lead');
    if (sungTune.length < notes.length) {
      const okAlone = tune.map((x, i) => i === 0 || follows({ ...tune[i - 1], lane: alone.lanes[i - 1] }, { ...x, lane: alone.lanes[i] }));
      const okNow = sungTune.map((x, i) => i === 0 || follows(sungTune[i - 1], x));
      const worse = okNow.filter((x) => !x).length > okAlone.filter((x) => !x).length;
      const k = worse ? tune.findIndex((x, i) => okAlone[i] && !okNow[i]) : -1;
      const t1 = tune[k + 1] ? tune[k + 1].t : Infinity;
      const near = k > 0 ? notes.filter((x) => x.key && x.t > tune[k - 1].t && x.t < t1) : [];
      if (near.length) {
        off.add(near[near.length - 1].key);
        continue;
      }
    }
    // Harmonies: the chord notes just above (to the right) or below (left).
    const all = [...notes];
    if (T?.dbl) {
      const G = grooveOf(song, who, p.steps, kit);
      const firstStep = notes.find((x) => x.src === 'lead')?.step;
      for (const x of notes) {
        if (x.src !== 'lead') continue;
        const has = (part) => G.get(x.step)?.has(part);
        const big = x.step === firstStep;
        const accent =
          big ||
          (T.dbl !== 'start' && (x.step % STEPS_PER_BAR === 0 || (has('k') && has('s')))) ||
          (T.dbl === 'back' && has('s')) ||
          T.dbl === 'all';
        if (!accent) continue;
        const c = chords[Math.floor(x.step / STEPS_PER_BAR) % chords.length];
        const above = [];
        const below = [];
        for (let d = x.degree + 2; above.length < 2; d++) if (isChordTone(song, d, c)) above.push(d);
        for (let d = x.degree - 2; below.length < 2; d--) if (isChordTone(song, d, c)) below.push(d);
        const want = big && crash && T.triple ? 2 : 1;
        // Toward the side with room: above unless the note is on the right edge.
        const up = x.lane + want <= LANES - 1;
        const degs = (up ? above : below).slice(0, want);
        const ls = degs.map((d, k) => {
          const h = home.get(d);
          const side = up ? h > x.lane : h < x.lane;
          return want === 1 && h != null && side ? h : x.lane + (up ? k + 1 : -k - 1);
        });
        const extra = degs.map((d, k) => ({ step: x.step, len: x.len, degree: d, src: 'harmony', key: `dbl:${x.step}`, midi: degreeToMidi(song, d), t: x.t, hold: 0, lane: ls[k] }));
        if (clashOf([...all, ...extra], rules.most)) continue;
        all.push(...extra);
      }
    }
    const clash = clashOf(all, rules.most);
    if (clash) {
      // Drop a touch in the clash (the later first), or else one sung in
      // between its notes; only tune notes: sing the last as part of the one before.
      const t0 = clash[0].t - 1e-6;
      const t1 = clash[clash.length - 1].t + 1e-6;
      const k = [...clash].reverse().find((x) => x.key) || [...all].reverse().find((x) => x.key && x.t > t0 && x.t < t1);
      if (k) off.add(k.key);
      else {
        off.add(`merge:${clash[clash.length - 1].mi}`);
      }
      continue;
    }
    return { notes: all.sort((a, b) => a.t - b.t || a.lane - b.lane), home };
  }
  throw new Error(`Pet Jam: can't chart ${song.slug} ${phrase}`);
}

// A song's chart at a difficulty, from any song (the five, or a part of
// Infinite: shared/petjamInf.js). salt: changes the seeded tie-breaks.
// { song, diff, notes, voice, player, holds, items, max, nps, rating, seconds }.
// notes: [{ who: 'p' | 'r', lane, step, t, hold (seconds, 0 for a tap), len
// (steps sung), midi, src (what kind of sung note: 'lead' a note of the
// written tune, or a touch: 'pickup', 'pass', 'trill', 'split', 'fall',
// 'harmony'), jump? (not the only note at its time) }], sorted by time then
// lane. voice: what the singers sing ({ who, step, len, midi }): exactly the
// chart's notes. Times are seconds from the first beat at normal speed.
// Only your notes ("p") are scored: items is your notes plus your holds'
// ends, max is items × 300. rating: how hard it is (ratingOf).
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
  const { blocks, steps, melody } = layoutOf(song);
  const degs = melody.map((n) => n.degree).sort((a, b) => a - b);
  const center = degs.length ? degs[Math.floor(degs.length / 2)] : 0;
  // Each singer's phrase is charted once (with its chords), so it is the
  // same every time it comes back. Your answer echoes the call it first
  // answers.
  const echoOf = {};
  blocks.forEach((b, i) => {
    const a = blocks[i - 1];
    if (b.who === 'p' && a?.who === 'r' && !(b.phrase in echoOf)) echoOf[b.phrase] = a;
  });
  const memo = new Map();
  // Each singer's half bars charted so far, as lane moves (for sequences).
  const shapes = { p: new Map(), r: new Map() };
  const phraseFor = (who, phrase, chords, kit = null) => {
    const key = `${who}:${phrase}:${chords.join()}${kit ? `:${kit}` : ''}`;
    if (memo.has(key)) return memo.get(key);
    let echo = null;
    let from = null;
    const call = who === 'p' ? echoOf[phrase] : null;
    if (call) {
      const c = phraseFor('r', call.phrase, call.chords, call.kit);
      echo = {};
      let prev = null;
      for (const x of c.notes) {
        if (x.src === 'harmony') continue;
        echo[x.step] = { lane: x.lane, degree: x.degree, prev };
        prev = x.step;
      }
      from = c.home;
    }
    const out = chartPhrase(song, who, phrase, chords, rules, sps, { echo, from, center, kit, shapes: shapes[who], seed: `${song.phrases[phrase]}:${diff}${salt}` });
    memo.set(key, out);
    const line = out.notes.filter((x) => x.src !== 'harmony');
    for (const u of unitsOf(line)) if (!shapes[who].has(u.key)) shapes[who].set(u.key, u.idx.map((i, k) => (k ? line[i].lane - line[u.idx[k - 1]].lane : 0)));
    return out;
  };
  const notes = [];
  for (const b of blocks) {
    if (b.who === 'n') continue;
    const at = b.start * sps;
    for (const x of phraseFor(b.who, b.phrase, b.chords, b.kit).notes)
      notes.push({ who: b.who, lane: x.lane, step: round6(b.start + x.step), len: x.len, t: round6(at + x.t), hold: x.hold, midi: x.midi, src: x.src });
  }
  notes.sort((a, b) => a.t - b.t || (a.who === b.who ? 0 : a.who === 'r' ? -1 : 1) || a.lane - b.lane);
  for (let i = 1; i < notes.length; i++) if (notes[i].who === notes[i - 1].who && Math.abs(notes[i].t - notes[i - 1].t) < 1e-6) notes[i].jump = true;
  const voice = notes.map((n) => ({ who: n.who, step: n.step, len: n.len, midi: n.midi }));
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
// Easy lighter on some songs and added Harder and up; 3.6 (3) charted every
// song from its band and lead; 3.7 (JAM_GEN 4) charts what the singers sing,
// so every chart changed again. A best from before on a chart that has
// changed since no longer fits and is dropped (never capped or moved).
// JAM_KEPT lists the levels whose chart is still the one from an older
// generation, and which (none now; the tests check it against each chart
// from 3.6). The server stores each best with the
// generation it was set on (v); a phone's own copy marks the whole record
// (jamV).
export const JAM_GEN = 4;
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
