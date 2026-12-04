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

export const LANES = 4;
export const DIFFS = ['easy', 'normal', 'hard'];
export const DIFF_NAMES = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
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
const layoutCache = new Map();
export function layoutOf(song) {
  if (layoutCache.has(song.id)) return layoutCache.get(song.id);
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
  const out = { blocks, melody, steps: at, bars: at / STEPS_PER_BAR };
  layoutCache.set(song.id, out);
  return out;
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
// How each difficulty thins the melody: notes only on this grid (in steps),
// at least `gap` seconds apart, a hold when a note is at least `hold`
// seconds long; Hard also doubles the first note of each bar (a "jump").
const DIFF_RULES = {
  easy: { grid: 4, gap: 0.6, hold: 0.75, jumps: false },
  normal: { grid: 2, gap: 0.36, hold: 0.4, jumps: false },
  hard: { grid: 1, gap: 0.09, hold: 0.35, jumps: true },
};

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

// A chart: { song, diff, notes, player, items, max, nps, seconds }.
// notes: [{ who: 'p' | 'r', lane, step, t, hold (seconds, 0 for a tap), len (steps), midi }],
// sorted by time then lane. Times are seconds from the first beat at normal
// speed. Only your notes ("p") are scored: items is your notes plus your
// holds' ends, max is items × 300.
const chartCache = new Map();
export function chartOf(songId, diff) {
  const key = `${songId}:${diff}`;
  if (chartCache.has(key)) return chartCache.get(key);
  const song = songOf(songId);
  const rules = DIFF_RULES[diff];
  if (!song || !rules) return null;
  const sps = secPerStep(song);
  const { blocks } = layoutOf(song);
  const notes = [];
  for (const b of blocks) {
    if (b.who === 'n') continue;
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
      notes.push({ who: b.who, lane: l, step: n.step, len: n.len, t: n.t, hold: round6(hold), midi: n.midi });
      if (rules.jumps && n.step % STEPS_PER_BAR === 0 && n.len >= 4) {
        const other = LANES - 1 - l !== l ? LANES - 1 - l : (l + 2) % LANES;
        notes.push({ who: b.who, lane: other, step: n.step, len: n.len, t: n.t, hold: 0, midi: n.midi, jump: true });
      }
    }
  }
  notes.sort((a, b) => a.t - b.t || (a.who === b.who ? 0 : a.who === 'r' ? -1 : 1) || a.lane - b.lane);
  const mine = notes.filter((n) => n.who === 'p');
  const holds = mine.filter((n) => n.hold > 0).length;
  const items = mine.length + holds;
  // Your notes a second over the parts where you sing.
  const singing = blocks.filter((b) => b.who === 'p').reduce((s, b) => s + b.bars * STEPS_PER_BAR * sps, 0);
  const chart = {
    song: song.id,
    diff,
    notes,
    player: mine.length,
    holds,
    items,
    max: items * ITEM_MAX,
    nps: singing ? mine.length / singing : 0,
    seconds: layoutOf(song).steps * sps,
  };
  chartCache.set(key, chart);
  return chart;
}
const round6 = (x) => Math.round(x * 1e6) / 1e6;

// 1 to 5 stars from how busy your part is.
export function starsOf(chart) {
  if (!chart) return 0;
  return Math.max(1, Math.min(5, Math.round(chart.nps * 1.1 + 0.3)));
}

// ---------- scores ----------
// A board level for a song and difficulty: song × 10 + 0, 1 or 2.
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
