// Season Wrapped's music (4.0): short original loops made right here with
// the Web Audio API (no audio files, no songs): chords, a bass line, drums
// and a lead, a different mood for each part of the story, crossfaded:
//   intro   soft and warm, waiting for you
//   lab     calm and warm (Lab time)
//   work    bouncy (Work)
//   comp    hype (Competition)
//   fun     playful (Fun)
//   team    a build-up into an anthem (energy 0–3; peak() when the robot
//           powers on and when the mosaic lands)
//   end     the anthem, settled (your title and summary)
// The story (WrappedStory.jsx) starts it when it opens (the first tap unlocks
// audio), pauses it while held or in the background, and stops it when it
// closes: it never plays anywhere else. On by default; the speaker button
// mutes it (remembered on this device). The sound effects (fx.js play) go
// through the same mix, a little under the music. Things on screen pulse on
// the beat: onBeat(fn) calls fn at each beat of whatever is playing.

const KEY = 'wrapped-music';
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------- test log (only when the test turns it on) ----------
const logging = (() => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('wrapped-music-log') === '1';
  } catch {
    return false;
  }
})();
function log(ev, extra = {}) {
  if (!logging || typeof window === 'undefined') return;
  (window.__wrMusic ||= []).push({ at: Date.now(), ev, ...extra });
}

// ---------- the mute switch ----------
export function musicOn() {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}
function saveOn(on) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode: it just won't stick */
  }
}

// ---------- the audio graph ----------
let ctx = null;
let master = null;
let musicBus = null;
let sfxBus = null;
let noise = null;
function graph() {
  if (ctx) return ctx;
  if (typeof window === 'undefined') return null;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  // iPhone: the silent switch keeps it quiet.
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  } catch {
    /* not here */
  }
  ctx = new C();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.01;
  comp.release.value = 0.2;
  master = ctx.createGain();
  master.gain.value = 0.0001;
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.55;
  musicBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.42;
  sfxBus.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

// ---------- instruments ----------
function envGain(t, { a = 0.01, peak = 0.2, d = 0.3, out }) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  g.connect(out);
  return g;
}
function osc(type, f, t, dur, to) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.connect(to);
  o.start(t);
  o.stop(t + dur + 0.05);
  return o;
}
function lowpass(f, q = 0.7) {
  const n = ctx.createBiquadFilter();
  n.type = 'lowpass';
  n.frequency.value = f;
  n.Q.value = q;
  return n;
}
function noiseHit(t, { v = 0.2, d = 0.1, type = 'highpass', f = 7000, q = 0.8, out }) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filt = ctx.createBiquadFilter();
  filt.type = type;
  filt.frequency.value = f;
  filt.Q.value = q;
  const g = envGain(t, { a: 0.002, peak: v, d, out });
  src.connect(filt).connect(g);
  src.start(t, Math.random() * 0.5);
  src.stop(t + d + 0.05);
}
const I = {
  kick(t, v, out) {
    const g = envGain(t, { a: 0.003, peak: 0.9 * v, d: 0.32, out });
    const o = osc('sine', 150, t, 0.35, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  },
  snare(t, v, out) {
    noiseHit(t, { v: 0.32 * v, d: 0.16, type: 'bandpass', f: 1900, q: 0.6, out });
    const g = envGain(t, { a: 0.002, peak: 0.18 * v, d: 0.09, out });
    osc('triangle', 190, t, 0.1, g);
  },
  clap(t, v, out) {
    for (const dt of [0, 0.011, 0.023]) noiseHit(t + dt, { v: 0.26 * v, d: dt === 0.023 ? 0.14 : 0.03, type: 'bandpass', f: 1300, q: 0.9, out });
  },
  hat(t, v, out, open = false) {
    noiseHit(t, { v: 0.13 * v, d: open ? 0.2 : 0.035, f: 8000, out });
  },
  shaker(t, v, out) {
    noiseHit(t, { v: 0.07 * v, d: 0.05, type: 'bandpass', f: 6000, q: 1.2, out });
  },
  block(t, v, out, f = 1250) {
    const g = envGain(t, { a: 0.002, peak: 0.16 * v, d: 0.07, out });
    osc('sine', f, t, 0.09, g);
  },
  crash(t, v, out) {
    noiseHit(t, { v: 0.2 * v, d: 1.6, f: 4200, out });
  },
  riser(t, dur, v, out) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.Q.value = 2;
    filt.frequency.setValueAtTime(400, t);
    filt.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14 * v, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    g.connect(out);
    src.connect(filt).connect(g);
    src.start(t);
    src.stop(t + dur + 0.1);
  },
  // Warm chords: two slightly detuned oscillators per note, filtered.
  pad(t, notes, dur, v, out, type = 'sawtooth', cutoff = 1100) {
    const f = lowpass(cutoff);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07 * v, t + Math.min(0.5, dur * 0.3));
    g.gain.setValueAtTime(0.07 * v, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    f.connect(g).connect(out);
    for (const n of notes)
      for (const det of [-6, 6]) {
        const o = osc(type, mtof(n), t, dur + 0.7, f);
        o.detune.value = det;
      }
  },
  // Soft electric-piano chords.
  keys(t, notes, v, out) {
    for (const n of notes) {
      const g = envGain(t, { a: 0.01, peak: 0.06 * v, d: 1.5, out });
      osc('sine', mtof(n), t, 1.6, g);
      const g2 = envGain(t, { a: 0.005, peak: 0.018 * v, d: 0.4, out });
      osc('sine', mtof(n) * 2, t, 0.5, g2);
    }
  },
  bass(t, n, dur, v, out, type = 'sawtooth', cutoff = 700) {
    const f = lowpass(cutoff, 1.2);
    f.frequency.setValueAtTime(cutoff * 2.2, t);
    f.frequency.exponentialRampToValueAtTime(cutoff, t + 0.12);
    const g = envGain(t, { a: 0.008, peak: 0.24 * v, d: Math.max(0.12, dur), out });
    f.connect(g);
    osc(type, mtof(n), t, dur + 0.1, f);
  },
  pluck(t, n, v, out, type = 'triangle') {
    const g = envGain(t, { a: 0.004, peak: 0.09 * v, d: 0.26, out });
    osc(type, mtof(n), t, 0.3, g);
  },
  lead(t, n, dur, v, out, type = 'sawtooth') {
    const f = lowpass(2600, 1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.075 * v, t + 0.015);
    g.gain.setValueAtTime(0.075 * v, t + Math.max(0.03, dur - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
    f.connect(g).connect(out);
    const a = osc(type, mtof(n), t, dur + 0.15, f);
    const b = osc('square', mtof(n), t, dur + 0.15, f);
    a.detune.value = -5;
    b.detune.value = 5;
  },
  bell(t, n, v, out) {
    for (const [k, amp, d] of [
      [1, 0.09, 1.1],
      [2.76, 0.025, 0.4],
      [5.4, 0.012, 0.2],
    ]) {
      const g = envGain(t, { a: 0.003, peak: amp * v, d, out });
      osc('sine', mtof(n) * k, t, d + 0.05, g);
    }
  },
};

// ---------- the loops ----------
// Each part: tempo, four bars of chords and bass roots, and layers that
// play on 16th-note steps. A layer with `min` plays only from that energy.
const hit = (pattern, s) => pattern[s % pattern.length];
const drum = (pattern, fn, min = 0) => ({ min, play: (o) => (hit(pattern, o.s) === 'x' ? fn(o.t, 1, o.out) : hit(pattern, o.s) === 'o' ? fn(o.t, 0.5, o.out) : null) });
// Bass: r root, o octave up, f fifth, . rest (each 'len' steps long).
const bassLine = (pattern, { type = 'sawtooth', cutoff = 700, v = 1, len = 1.6, min = 0 } = {}) => ({
  min,
  play: (o) => {
    const c = hit(pattern, o.s);
    if (c === '.' || c === '-') return;
    const root = o.part.cfg.roots[o.bar];
    I.bass(o.t, root + (c === 'o' ? 12 : c === 'f' ? 7 : 0), o.d16 * len, v, o.out, type, cutoff);
  },
});
const padLayer = ({ type, cutoff, v = 1, min = 0, every = 16 } = {}) => ({ min, play: (o) => o.s % every === 0 && I.pad(o.t, o.part.cfg.chords[o.bar], o.d16 * every, v, o.out, type, cutoff) });
const keysLayer = (pattern, { v = 1, min = 0 } = {}) => ({ min, play: (o) => hit(pattern, o.s) === 'x' && I.keys(o.t, o.part.cfg.chords[o.bar], v, o.out) });
const melody = (notes, voice, { min = 0, v = 1 } = {}) => {
  const at = new Map(notes.map(([step, n, len]) => [step, [n, len]]));
  return { min, play: (o) => at.has(o.loop) && voice(o, ...at.get(o.loop), v) };
};
const arp = (every, voice, { min = 0, v = 1, up = 12 } = {}) => ({
  min,
  play: (o) => {
    if (o.s % every) return;
    const ch = o.part.cfg.chords[o.bar];
    const i = (o.s / every) % (ch.length + 1);
    voice(o, (i === ch.length ? ch[0] + 12 : ch[i]) + up, v);
  },
});
const leadV = (type) => (o, n, len, v) => I.lead(o.t, n, o.d16 * len, v, o.out, type);
const bellV = (o, n, len, v) => I.bell(o.t, n, v, o.out);
const pluckV = (type) => (o, n, v) => I.pluck(o.t, n, v, o.out, type);
const bellArp = (o, n, v) => I.bell(o.t, n, v * 0.5, o.out);

const PARTS = {
  intro: {
    bpm: 90,
    chords: [
      [53, 57, 60, 64],
      [52, 55, 59, 62],
      [50, 53, 57, 60],
      [46, 50, 53, 57],
    ],
    roots: [41, 40, 38, 34],
    layers: [padLayer({ type: 'triangle', cutoff: 1400, v: 1.3 }), bassLine('r...............', { type: 'sine', len: 14, v: 0.8 }), arp(4, bellArp, { up: 12 }), drum('..o...o...o...o.', I.shaker)],
  },
  lab: {
    bpm: 80,
    swing: 0.22,
    chords: [
      [56, 60, 63, 67],
      [55, 58, 62, 65],
      [53, 56, 60, 63],
      [56, 58, 63, 65],
    ],
    roots: [44, 43, 41, 46],
    layers: [
      keysLayer('x.........x.....', { v: 1.1 }),
      padLayer({ type: 'triangle', cutoff: 900, v: 0.7 }),
      bassLine('r.....r...f.....', { type: 'sine', len: 3, v: 1.1, cutoff: 500 }),
      drum('x.......x.x.....', I.kick),
      drum('....o.......o...', I.snare),
      drum('o.o.o.o.o.o.o.oo', I.hat),
      melody(
        [
          [0, 70, 4],
          [6, 67, 2],
          [8, 65, 6],
          [24, 63, 2],
          [26, 65, 2],
          [28, 67, 4],
          [40, 72, 6],
          [48, 70, 2],
          [50, 67, 6],
        ],
        bellV,
        { v: 0.9 },
      ),
    ],
  },
  work: {
    bpm: 108,
    chords: [
      [55, 59, 62, 67],
      [54, 59, 62, 66],
      [55, 60, 64, 67],
      [54, 57, 62, 66],
    ],
    roots: [43, 47, 48, 50],
    layers: [
      padLayer({ type: 'triangle', cutoff: 1200, v: 0.6 }),
      bassLine('r.o.r.o.r.o.r.oo', { type: 'square', cutoff: 600, len: 1.2, v: 0.8 }),
      arp(2, pluckV('triangle'), { v: 0.8 }),
      drum('x...x...x...x...', I.kick),
      drum('....x.......x...', I.clap),
      drum('..x...x...x...x.', I.hat),
      melody(
        [
          [0, 74, 1],
          [2, 71, 1],
          [4, 74, 2],
          [8, 76, 1],
          [10, 74, 1],
          [12, 71, 2],
          [16, 69, 1],
          [18, 71, 1],
          [20, 74, 2],
          [24, 71, 4],
          [32, 74, 1],
          [34, 76, 1],
          [36, 78, 2],
          [40, 76, 1],
          [42, 74, 1],
          [44, 71, 2],
          [48, 69, 2],
          [52, 67, 2],
          [56, 69, 4],
        ],
        leadV('triangle'),
        { v: 0.9 },
      ),
    ],
  },
  comp: {
    bpm: 128,
    chords: [
      [57, 60, 64],
      [55, 60, 64],
      [55, 59, 62],
      [53, 57, 60],
    ],
    roots: [45, 48, 43, 41],
    layers: [
      padLayer({ type: 'sawtooth', cutoff: 1500, v: 0.7 }),
      bassLine('rrorrrorrrorrror', { type: 'sawtooth', cutoff: 520, len: 0.9, v: 0.9 }),
      drum('x...x...x...x...', I.kick),
      drum('....x.......x...', I.clap),
      drum('..x...x...x...x.', (t, v, out) => I.hat(t, v, out, true)),
      drum('x.x.x.x.x.x.x.x.', I.hat),
      melody(
        [
          [0, 69, 2],
          [2, 72, 2],
          [4, 76, 2],
          [6, 74, 1],
          [7, 72, 1],
          [8, 69, 4],
          [14, 67, 2],
          [16, 65, 2],
          [18, 69, 2],
          [20, 72, 2],
          [22, 74, 2],
          [24, 72, 4],
          [28, 67, 4],
          [32, 69, 2],
          [34, 72, 2],
          [36, 76, 2],
          [38, 79, 2],
          [40, 76, 4],
          [44, 74, 2],
          [46, 72, 2],
          [48, 71, 2],
          [50, 72, 2],
          [52, 74, 4],
          [56, 72, 2],
          [58, 71, 2],
          [60, 67, 4],
        ],
        leadV('sawtooth'),
        { v: 0.85 },
      ),
      { min: 0, play: (o) => o.loop === 48 && I.riser(o.t, o.d16 * 16, 1, o.out) },
    ],
  },
  fun: {
    bpm: 116,
    chords: [
      [55, 60, 64, 69],
      [57, 60, 64, 67],
      [57, 60, 62, 65],
      [55, 59, 62, 65],
    ],
    roots: [48, 45, 50, 43],
    layers: [
      keysLayer('x.....x.....x...', { v: 0.8 }),
      bassLine('r..f..r.o..f..r.', { type: 'square', cutoff: 800, len: 1.3, v: 0.75 }),
      drum('x.....x...x.....', I.kick),
      drum('....x.......x...', I.clap),
      drum('..x..x..x..x.x..', (t, v, out) => I.block(t, v, out, 1250)),
      drum('o.o.o.o.o.o.o.o.', I.shaker),
      melody(
        [
          [0, 72, 1],
          [2, 76, 1],
          [4, 79, 2],
          [8, 77, 1],
          [10, 76, 1],
          [12, 74, 2],
          [16, 81, 1],
          [18, 79, 1],
          [20, 76, 2],
          [24, 74, 1],
          [26, 72, 1],
          [28, 74, 2],
          [32, 72, 1],
          [34, 74, 1],
          [36, 76, 1],
          [38, 79, 1],
          [40, 84, 2],
          [44, 81, 2],
          [48, 79, 1],
          [50, 77, 1],
          [52, 76, 2],
          [56, 74, 4],
          [60, 67, 2],
        ],
        bellV,
        { v: 1.1 },
      ),
    ],
  },
  team: {
    bpm: 120,
    energy: 1,
    chords: [
      [57, 62, 66],
      [57, 61, 66],
      [59, 62, 67],
      [57, 61, 64],
    ],
    roots: [38, 42, 43, 45],
    layers: [
      padLayer({ type: 'sawtooth', cutoff: 1300, v: 0.85 }),
      bassLine('r.......r.......', { type: 'sawtooth', cutoff: 500, len: 7, v: 0.8, min: 0 }),
      bassLine('..r...r...r...r.', { type: 'sawtooth', cutoff: 600, len: 1.5, v: 0.7, min: 1 }),
      drum('x.......x.......', I.kick, 1),
      drum('....x.......x...', I.kick, 2),
      drum('x.x.x.x.x.x.x.x.', I.hat, 1),
      drum('....x.......x...', I.clap, 2),
      arp(2, pluckV('square'), { v: 0.55, min: 2 }),
      drum('..x...x...x...x.', (t, v, out) => I.hat(t, v, out, true), 3),
      melody(
        [
          [0, 74, 3],
          [3, 76, 1],
          [4, 78, 4],
          [8, 81, 4],
          [12, 78, 2],
          [14, 76, 2],
          [16, 78, 6],
          [22, 76, 2],
          [24, 74, 4],
          [28, 71, 4],
          [32, 74, 3],
          [35, 76, 1],
          [36, 78, 4],
          [40, 83, 4],
          [44, 81, 4],
          [48, 79, 4],
          [52, 78, 4],
          [56, 76, 6],
          [62, 74, 2],
        ],
        leadV('sawtooth'),
        { min: 3, v: 0.9 },
      ),
      { min: 3, play: (o) => o.loop === 0 && I.crash(o.t, 0.7, o.out) },
      { min: 2, play: (o) => o.loop === 48 && o.part.energy < 3 && I.riser(o.t, o.d16 * 16, 0.8, o.out) },
    ],
  },
  end: {
    bpm: 100,
    chords: [
      [57, 62, 66, 69],
      [59, 62, 67, 71],
      [59, 62, 66, 71],
      [57, 61, 64, 69],
    ],
    roots: [38, 43, 47, 45],
    layers: [
      padLayer({ type: 'triangle', cutoff: 1500, v: 1 }),
      bassLine('r.......r...f...', { type: 'sine', len: 4, v: 1 }),
      drum('x.......x.......', I.kick),
      drum('....o.......o...', I.snare),
      drum('o.o.o.o.o.o.o.o.', I.shaker),
      melody(
        [
          [0, 74, 4],
          [4, 78, 4],
          [8, 81, 6],
          [16, 79, 4],
          [20, 78, 4],
          [24, 76, 8],
          [32, 74, 4],
          [36, 78, 4],
          [40, 83, 6],
          [48, 81, 4],
          [52, 78, 4],
          [56, 76, 4],
          [60, 74, 4],
        ],
        bellV,
        { v: 1.1 },
      ),
    ],
  },
};
export const PART_NAMES = Object.keys(PARTS);

// ---------- the player ----------
let active = []; // [{ name, cfg, bus, step, next, energy, pending, dying }]
let timer = 0;
let stopTimer = 0;
let running = false; // between start() and stop()
let paused = false;
let muted = !musicOn();
const beats = new Set();
const FADE = 1.6;

function tick() {
  if (!ctx || ctx.state !== 'running') return;
  const horizon = ctx.currentTime + 0.14;
  for (const p of active) {
    const d16 = 60 / p.cfg.bpm / 4;
    // Fell behind (a busy phone): pick up from now instead of a pile of notes.
    if (p.next < ctx.currentTime - 0.1) p.next = ctx.currentTime + 0.02;
    while (p.next < horizon) {
      const s = p.step % 16;
      if (s === 0 && p.pending != null) {
        p.energy = p.pending;
        p.pending = null;
      }
      const t = p.next + (s % 2 ? (p.cfg.swing || 0) * d16 : 0);
      const o = { t, s, bar: Math.floor(p.step / 16) % 4, loop: p.step % 64, d16, out: p.bus, part: p };
      for (const layer of p.cfg.layers) {
        if (p.energy < (layer.min || 0)) continue;
        try {
          layer.play(o);
        } catch {
          /* one bad note never stops the music */
        }
      }
      if (!p.dying && s % 4 === 0) {
        const delay = Math.max(0, (t - ctx.currentTime) * 1000);
        const info = { down: s === 0, part: p.name, bpm: p.cfg.bpm };
        setTimeout(() => {
          if (running && !paused && ctx?.state === 'running') beats.forEach((fn) => fn(info));
        }, delay);
      }
      p.next += d16;
      p.step++;
    }
  }
}

function newPart(name, at) {
  const cfg = PARTS[name];
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.0001, at);
  bus.gain.linearRampToValueAtTime(1, at + FADE);
  bus.connect(musicBus);
  return { name, cfg, bus, step: 0, next: at + 0.05, energy: cfg.energy ?? 1, pending: null, dying: false };
}

const levelNow = () => (muted ? 0.0001 : 0.9);
export const music = {
  // The story opened: get ready and play (audio may wait for the first tap).
  start() {
    if (!graph()) return;
    clearTimeout(stopTimer);
    running = true;
    paused = false;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(levelNow(), ctx.currentTime, 0.15);
    if (!timer) timer = setInterval(tick, 30);
    ctx.resume().catch(() => {});
    log('start', { muted });
  },
  // A tap or a key in the story (a user gesture): audio can start now.
  unlock() {
    if (!running || paused || !ctx) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  },
  setPart(name) {
    if (!running || !ctx || !PARTS[name]) return;
    const live = active.find((p) => !p.dying);
    if (live?.name === name) return;
    const now = ctx.currentTime;
    for (const p of active)
      if (!p.dying) {
        p.dying = true;
        p.bus.gain.cancelScheduledValues(now);
        p.bus.gain.setValueAtTime(Math.max(0.0001, p.bus.gain.value), now);
        p.bus.gain.linearRampToValueAtTime(0.0001, now + FADE);
        const gone = p;
        setTimeout(() => {
          active = active.filter((x) => x !== gone);
          try {
            gone.bus.disconnect();
          } catch {
            /* already */
          }
        }, FADE * 1000 + 300);
      }
    active.push(newPart(name, now));
    log('part', { part: name });
  },
  // The team part's build-up (0–3), from the next bar.
  setEnergy(e) {
    const p = active.find((x) => !x.dying);
    if (!p || p.name !== 'team') return;
    if (e !== p.energy) {
      p.pending = e;
      log('energy', { energy: e });
    }
  },
  // The big moment: a crash and full energy right away.
  peak() {
    const p = active.find((x) => !x.dying);
    if (!ctx || !p) return;
    p.energy = 3;
    p.pending = null;
    if (ctx.state === 'running') I.crash(ctx.currentTime + 0.01, 1, p.bus);
    log('peak', { part: p.name });
  },
  pause() {
    if (!running || paused || !ctx) return;
    paused = true;
    ctx.suspend().catch(() => {});
    log('pause');
  },
  resume() {
    if (!running || !paused || !ctx) return;
    paused = false;
    ctx.resume().catch(() => {});
    log('resume');
  },
  // The story closed: fade out and go quiet.
  stop() {
    if (!running || !ctx) return;
    running = false;
    paused = false;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0.0001, now, 0.08);
    clearInterval(timer);
    timer = 0;
    const was = active;
    active = [];
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => {
      for (const p of was)
        try {
          p.bus.disconnect();
        } catch {
          /* already */
        }
      if (!running) ctx.suspend().catch(() => {});
    }, 500);
    log('stop');
  },
  muted: () => muted,
  setMuted(m) {
    muted = !!m;
    saveOn(!muted);
    if (ctx && running) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(levelNow(), ctx.currentTime, 0.12);
    }
    log(muted ? 'mute' : 'unmute');
  },
  onBeat(fn) {
    beats.add(fn);
    return () => beats.delete(fn);
  },
  // Where the sound effects go (null while it isn't playing or is muted).
  sfx() {
    if (!running || paused || muted || !ctx || ctx.state !== 'running') return null;
    return { ctx, out: sfxBus };
  },
  state: () => ({ running, paused, muted, ctx: ctx?.state || 'none', part: active.find((p) => !p.dying)?.name || '' }),
};
if (logging && typeof window !== 'undefined') window.__wrMusicState = () => music.state();
