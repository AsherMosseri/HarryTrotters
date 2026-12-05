// Little sounds for Pet Stack, Pet Catch and Pet Putt (3.6), made with Web
// Audio like Pet Jam's (no recordings). They follow Pet Jam's sound
// settings (jamSettings.js): "Hit sounds" on or off and its volume, so one
// switch mutes every pet game; the speaker button on each game flips it.
// Nothing plays until the first tap (browsers ask for that), and a phone on
// silent stays silent (these are effects, not music).

let ctx = null;
let out = null;
function audio() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
    out = ctx.createGain();
    out.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

// A short tone: freq (Hz) sliding to `to`, `len` seconds, a wave type.
function tone(c, at, { freq, to = freq, len = 0.12, type = 'sine', vol = 0.3 }) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + len + 0.02);
}
function noise(c, at, { len = 0.1, vol = 0.2, freq = 2000, q = 1 }) {
  const n = Math.max(1, Math.floor(c.sampleRate * len));
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(out);
  src.start(at);
}

// Each sound by name; `n` makes a few of them climb (a combo, a streak).
const SOUNDS = {
  drop: (c, t) => tone(c, t, { freq: 180, to: 90, len: 0.12, type: 'triangle', vol: 0.35 }),
  perfect: (c, t, n = 0) => {
    const f = 520 * 2 ** (Math.min(n, 12) / 12);
    tone(c, t, { freq: f, len: 0.12, type: 'triangle', vol: 0.25 });
    tone(c, t + 0.06, { freq: f * 1.5, len: 0.16, type: 'sine', vol: 0.18 });
  },
  cut: (c, t) => noise(c, t, { len: 0.12, vol: 0.25, freq: 1400, q: 0.8 }),
  fall: (c, t) => tone(c, t, { freq: 420, to: 70, len: 0.5, type: 'sawtooth', vol: 0.12 }),
  grow: (c, t) => {
    tone(c, t, { freq: 660, len: 0.1, type: 'square', vol: 0.08 });
    tone(c, t + 0.08, { freq: 880, len: 0.14, type: 'square', vol: 0.08 });
  },
  catch: (c, t, n = 0) => tone(c, t, { freq: 600 * 2 ** (Math.min(n % 8, 7) / 12), to: 900, len: 0.08, type: 'triangle', vol: 0.22 }),
  golden: (c, t) => [0, 4, 7, 12].forEach((s, i) => tone(c, t + i * 0.05, { freq: 660 * 2 ** (s / 12), len: 0.14, type: 'triangle', vol: 0.18 })),
  zap: (c, t) => {
    noise(c, t, { len: 0.2, vol: 0.35, freq: 3200, q: 2 });
    tone(c, t, { freq: 140, to: 60, len: 0.25, type: 'square', vol: 0.12 });
  },
  bonk: (c, t) => tone(c, t, { freq: 260, to: 120, len: 0.16, type: 'square', vol: 0.15 }),
  slip: (c, t) => tone(c, t, { freq: 300, to: 700, len: 0.22, type: 'sine', vol: 0.15 }),
  miss: (c, t) => tone(c, t, { freq: 240, to: 160, len: 0.14, type: 'triangle', vol: 0.15 }),
  wave: (c, t) => [0, 7].forEach((s, i) => tone(c, t + i * 0.09, { freq: 440 * 2 ** (s / 12), len: 0.16, type: 'triangle', vol: 0.16 })),
  putt: (c, t, n = 0.5) => {
    noise(c, t, { len: 0.05, vol: 0.2 + n * 0.3, freq: 2400, q: 1.5 });
    tone(c, t, { freq: 900, to: 600, len: 0.05, type: 'sine', vol: 0.1 });
  },
  wall: (c, t, n = 0.5) => tone(c, t, { freq: 320, to: 220, len: 0.06, type: 'triangle', vol: Math.min(0.3, 0.05 + n * 0.25) }),
  sunk: (c, t) => {
    tone(c, t, { freq: 300, to: 180, len: 0.12, type: 'sine', vol: 0.25 });
    [0, 4, 7].forEach((s, i) => tone(c, t + 0.12 + i * 0.07, { freq: 520 * 2 ** (s / 12), len: 0.18, type: 'triangle', vol: 0.16 }));
  },
  splash: (c, t) => noise(c, t, { len: 0.35, vol: 0.25, freq: 700, q: 0.6 }),
  win: (c, t) => [0, 4, 7, 12, 16].forEach((s, i) => tone(c, t + i * 0.08, { freq: 523 * 2 ** (s / 12), len: 0.2, type: 'triangle', vol: 0.16 })),
  over: (c, t) => [7, 4, 0].forEach((s, i) => tone(c, t + i * 0.12, { freq: 392 * 2 ** (s / 12), len: 0.22, type: 'triangle', vol: 0.14 })),
};

// sound: { on, volume } (Pet Jam's hitSound and hitVolume).
export function play(name, sound, n) {
  if (!sound?.on || !SOUNDS[name]) return;
  const c = audio();
  if (!c) return;
  try {
    if (c.state === 'suspended') c.resume();
    out.gain.value = Math.max(0, Math.min(1, sound.volume ?? 0.5)) * 1.4;
    SOUNDS[name](c, c.currentTime + 0.005, n);
  } catch {
    /* a sound is never worth an error */
  }
}
// Call from a tap: browsers only start audio from one.
export function wake() {
  const c = audio();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}
