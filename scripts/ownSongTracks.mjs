// Test tracks for Play your own song (3.8): simple songs made from numbers
// (drums, a bass and a sung-like tune), so the tests know the right answers:
// the tempo, where every beat is, the tune's notes and which bars repeat.
// Used by scripts/test-own-song.mjs (and written to WAV files for the screen
// check). Nothing here is from any real song.

const TAU = Math.PI * 2;
// A small deterministic random (for the noise in drums).
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1e6) / 1e6;
  };
}

// tune: per bar, 8 eighth notes as MIDI numbers (0 rest, -1 hold the last).
// form: which tune bar each bar plays (A/B sections repeat exactly).
export const TRACKS = {
  steady: { bpm: 128, lead: 0.37, bars: 16, tunes: [[64, 67, 69, 67, 64, -1, 62, 60], [60, 60, 62, 64, 65, 64, 62, -1], [72, 71, 69, 67, 69, -1, -1, 0], [67, 65, 64, 62, 60, -1, 0, 0]], form: [0, 1, 0, 1, 2, 3, 2, 3, 0, 1, 0, 1, 2, 3, 2, 3] },
  slow: { bpm: 92, lead: 0.8, bars: 12, tunes: [[57, -1, 60, 62, 64, -1, 62, 60], [62, -1, 64, 65, 67, -1, -1, 0], [69, 67, 65, 64, 62, -1, 60, -1]], form: [0, 1, 0, 2, 0, 1, 0, 2, 1, 1, 2, 2] },
  fast: { bpm: 174, lead: 0.12, bars: 24, tunes: [[69, 72, 74, 72, 69, 67, 64, 67], [64, 64, 67, 69, 71, 69, 67, 64], [76, -1, 74, 72, 74, -1, 72, 69]], form: [0, 0, 1, 1, 0, 0, 1, 2, 0, 0, 1, 1, 0, 0, 1, 2, 2, 2, 1, 1, 0, 0, 1, 2], breaks: true },
  quiet: { bpm: 70, lead: 0, bars: 8, ambient: true, tunes: [[0, 0, 0, 0, 0, 0, 0, 0]], form: [0, 0, 0, 0, 0, 0, 0, 0] },
};

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

// The track as samples (mono, `sr`), and its true beats and tune notes.
export function makeTrack(name, sr = 44100) {
  const T = TRACKS[name];
  const spb = 60 / T.bpm;
  const len = T.lead + T.bars * 4 * spb + 1;
  const x = new Float32Array(Math.ceil(len * sr));
  const R = rng(name.length * 7919);
  const add = (t0, dur, fn) => {
    const i0 = Math.round(t0 * sr);
    const n = Math.round(dur * sr);
    for (let i = 0; i < n && i0 + i < x.length; i++) x[i0 + i] += fn(i / sr);
  };
  const beats = [];
  const notes = [];
  if (T.ambient) {
    // A soft pad that drifts, and no drums.
    for (let i = 0; i < x.length; i++) {
      const t = i / sr;
      x[i] = 0.02 * (Math.sin(TAU * 220 * t) + 0.6 * Math.sin(TAU * 277.2 * t + Math.sin(t * 0.7)) + 0.4 * Math.sin(TAU * 329.6 * t)) * (0.6 + 0.4 * Math.sin(t * 0.3));
    }
    return { x, sr, bpm: T.bpm, beats, notes, form: T.form, seconds: len };
  }
  for (let bar = 0; bar < T.bars; bar++) {
    const tune = T.tunes[T.form[bar]];
    for (let b = 0; b < 4; b++) {
      const t = T.lead + (bar * 4 + b) * spb;
      beats.push(t);
      // Kick on 1 and 3, snare on 2 and 4, hats on the eighths.
      if (b % 2 === 0) add(t, 0.25, (s) => 0.9 * Math.sin(TAU * (50 + 90 * Math.exp(-s * 30)) * s) * Math.exp(-s * 12));
      else add(t, 0.18, (s) => 0.5 * (R() * 2 - 1) * Math.exp(-s * 22) + 0.25 * Math.sin(TAU * 190 * s) * Math.exp(-s * 30));
      for (const h of [0, 0.5]) add(t + h * spb, 0.05, (s) => 0.16 * (R() * 2 - 1) * Math.exp(-s * 90) * (R() > 0.5 ? 1 : -1));
      // A breakbeat fill in the last bar of each 8 (the fast one).
      if (T.breaks && bar % 8 === 7 && b === 3) for (const k of [0.25, 0.5, 0.75]) add(t + k * spb, 0.1, (s) => 0.4 * (R() * 2 - 1) * Math.exp(-s * 30));
      // Bass on each beat: the bar's first tune note, two octaves down.
      const root = tune.find((m) => m > 0) || 60;
      add(t, spb * 0.9, (s) => 0.3 * Math.sin(TAU * hz(root - 24) * s) * Math.min(1, s * 200, (spb * 0.9 - s) * 30) * Math.exp(-s * 2));
    }
    // The tune: eighth notes, a held note goes on.
    for (let e = 0; e < 8; e++) {
      const m = tune[e];
      if (m <= 0) continue;
      let len8 = 1;
      while (e + len8 < 8 && tune[e + len8] === -1) len8++;
      const t = T.lead + bar * 4 * spb + e * (spb / 2);
      const dur = len8 * (spb / 2) * 0.92;
      notes.push({ t, midi: m, dur, bar });
      const f = hz(m);
      add(t, dur, (s) => {
        const env = Math.min(1, s * 60) * Math.min(1, (dur - s) * 40) * (0.85 + 0.15 * Math.exp(-s * 6));
        return 0.22 * env * (Math.sin(TAU * f * s) + 0.5 * Math.sin(TAU * 2 * f * s) + 0.25 * Math.sin(TAU * 3 * f * s));
      });
    }
  }
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] = (x[i] / peak) * 0.8;
  return { x, sr, bpm: T.bpm, beats, notes, form: T.form, seconds: len, lead: T.lead, spb };
}

// A 16-bit mono WAV file of samples.
export function wavOf(x, sr) {
  const buf = new ArrayBuffer(44 + x.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + x.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), true);
  return new Uint8Array(buf);
}

// The samples of a 16-bit WAV file (mono, or the channels averaged), and
// its rate.
export function readWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 12;
  let ch = 1;
  let sr = 44100;
  while (o + 8 <= v.byteLength) {
    const id = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    const len = v.getUint32(o + 4, true);
    if (id === 'fmt ') {
      ch = v.getUint16(o + 10, true);
      sr = v.getUint32(o + 12, true);
    } else if (id === 'data') {
      const n = Math.floor(len / 2 / ch);
      const x = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let c = 0; c < ch; c++) s += v.getInt16(o + 8 + (i * ch + c) * 2, true);
        x[i] = s / ch / 32768;
      }
      return { x, sr };
    }
    o += 8 + len + (len & 1);
  }
  throw new Error('no data in this WAV');
}
