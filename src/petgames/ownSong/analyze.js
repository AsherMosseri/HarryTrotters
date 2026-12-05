// Play your own song (3.8): listening to a song file, on this device. Plain
// JS with no screen (the Web Worker in analyze.worker.js runs it, and so
// does scripts/test-own-song.mjs).
//
// In: the song as one channel of samples at a low rate (about 11 kHz; the
// phone mixes and thins it out first). Out: what the charts are made from,
// small enough to keep (IndexedDB, store.js), never the sound itself:
// - frame features every `hop` samples: how much new sound starts (onset
//   strength, all of it and in three bands: low for kicks, mid for snares
//   and voices, high for hats), and how loud it is;
// - every fourth frame the strongest pitch in the singing range (and how
//   sure that is) and the 12 pitch classes (chroma), for the tune and for
//   finding the parts that repeat;
// - the beat grid it hears: the tempo, where the first beat is and which
//   beat starts each bar (grid.js can move it when you nudge it).
// Everything here is exact arithmetic on the samples, so the same file gives
// the same result on every phone.

export const ANALYSIS_V = 1;
export const N = 1024; // frame size
export const HOP = 128; // frame step (about 11.6 ms at 11 kHz)
const PN = 4096; // the pitch frames' size (zero-padded), for finer pitch
export const PITCH_EVERY = 4; // a pitch frame every this many frames
const LO_HZ = 200;
const HI_HZ = 2000;
export const BPM_MIN = 75;
export const BPM_MAX = 190;
const OCTAVE_UP = 1; // off-beats ÷ beats, in the band where that's most

// ---------- FFT (radix 2, in place) ----------
const fftCache = new Map();
function fftPlan(n) {
  if (fftCache.has(n)) return fftCache.get(n);
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = -Math.sin((2 * Math.PI * i) / n);
  }
  const plan = { rev, cos, sin };
  fftCache.set(n, plan);
  return plan;
}
function fft(re, im) {
  const n = re.length;
  const { rev, cos, sin } = fftPlan(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0; j < half; j++) {
        const k = j * step;
        const a = i + j;
        const b = a + half;
        const tr = re[b] * cos[k] - im[b] * sin[k];
        const ti = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}
const hann = (n) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));

const q8 = (arr, scale) => Uint8Array.from(arr, (v) => Math.max(0, Math.min(255, Math.round(v * scale))));
function percentile(arr, p) {
  const a = Array.from(arr).filter((v) => v > 0).sort((x, y) => x - y);
  return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
}

// The frame features. onProgress(share 0-1) now and then.
export function analyzeSamples(x, sr, onProgress = () => {}) {
  const frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1);
  const win = hann(N);
  const pwin = hann(N);
  const bins = N / 2;
  const kLo = Math.round((LO_HZ * N) / sr);
  const kHi = Math.round((HI_HZ * N) / sr);
  const env = new Float32Array(frames);
  const lo = new Float32Array(frames);
  const md = new Float32Array(frames);
  const hi = new Float32Array(frames);
  const rms = new Float32Array(frames);
  const pf = Math.ceil(frames / PITCH_EVERY);
  const pitch = new Float32Array(pf); // MIDI, 0 for none
  const pconf = new Float32Array(pf);
  const chroma = new Float32Array(pf * 12);
  let prev = new Float64Array(bins);
  let cur = new Float64Array(bins);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const pre = new Float64Array(PN);
  const pim = new Float64Array(PN);
  const pk0 = Math.floor((90 * PN) / sr);
  const pk1 = Math.ceil((1100 * PN) / sr);
  const ck0 = Math.floor((80 * PN) / sr);
  const ck1 = Math.min(PN / 2 - 1, Math.ceil((2000 * PN) / sr));
  for (let f = 0; f < frames; f++) {
    const o = f * HOP;
    let e = 0;
    for (let i = 0; i < N; i++) {
      const v = x[o + i];
      e += v * v;
      re[i] = v * win[i];
      im[i] = 0;
    }
    rms[f] = Math.sqrt(e / N);
    fft(re, im);
    let sl = 0;
    let sm = 0;
    let sh = 0;
    for (let k = 1; k < bins; k++) {
      const m = Math.log1p(100 * Math.hypot(re[k], im[k]));
      cur[k] = m;
      const d = m - prev[k];
      if (d > 0) {
        if (k < kLo) sl += d;
        else if (k < kHi) sm += d;
        else sh += d;
      }
    }
    lo[f] = sl;
    md[f] = sm;
    hi[f] = sh;
    env[f] = sl + sm + sh;
    const t = prev;
    prev = cur;
    cur = t;
    if (f % PITCH_EVERY === 0) {
      // A pitch frame: zero-padded for finer pitch; the strongest
      // fundamental (with its harmonics) between about 90 Hz and 1.1 kHz.
      pre.fill(0);
      pim.fill(0);
      for (let i = 0; i < N; i++) pre[i] = x[o + i] * pwin[i];
      fft(pre, pim);
      const mag = new Float64Array(PN / 2);
      let total = 0;
      for (let k = 1; k < PN / 2; k++) {
        mag[k] = Math.hypot(pre[k], pim[k]);
        if (k >= pk0 && k <= pk1 * 3) total += mag[k];
      }
      let best = 0;
      let bk = 0;
      for (let k = pk0; k <= pk1; k++) {
        const s = mag[k] + 0.6 * (mag[2 * k] || 0) + 0.35 * (mag[3 * k] || 0);
        if (s > best) {
          best = s;
          bk = k;
        }
      }
      const pi = f / PITCH_EVERY;
      if (bk && total > 0) {
        // Between the bins, from the peak's shape.
        const a = mag[bk - 1];
        const b = mag[bk];
        const c = mag[bk + 1];
        const den = a - 2 * b + c;
        const off = den < 0 ? (0.5 * (a - c)) / den : 0;
        const hz = ((bk + Math.max(-0.5, Math.min(0.5, off))) * sr) / PN;
        pitch[pi] = 69 + 12 * Math.log2(hz / 440);
        pconf[pi] = best / total;
      }
      for (let k = ck0; k <= ck1; k++) {
        const hz = (k * sr) / PN;
        const pc = (((Math.round(69 + 12 * Math.log2(hz / 440)) % 12) + 12) % 12) | 0;
        chroma[pi * 12 + pc] += mag[k];
      }
      let cm = 0;
      for (let c = 0; c < 12; c++) cm = Math.max(cm, chroma[pi * 12 + c]);
      if (cm > 0) for (let c = 0; c < 12; c++) chroma[pi * 12 + c] /= cm;
    }
    if (f % 512 === 0) onProgress((0.85 * f) / frames);
  }
  // Kept as bytes (scaled to each one's loud end), with the scales.
  const scale = (a) => 200 / Math.max(1e-9, percentile(a, 0.995));
  // All of it: the three bands, each at its own scale (so a kick counts as
  // much as a hi-hat, though it's in far fewer pitches).
  const [sl, sm, sh] = [scale(lo), scale(md), scale(hi)];
  for (let f = 0; f < frames; f++) env[f] = (lo[f] * sl + md[f] * sm + hi[f] * sh) / 3;
  const feats = {
    v: ANALYSIS_V,
    sr,
    hop: HOP,
    n: N,
    frames,
    seconds: x.length / sr,
    env: q8(env, scale(env)),
    lo: q8(lo, sl),
    md: q8(md, sm),
    hi: q8(hi, sh),
    rms: q8(rms, 255 / Math.max(1e-9, percentile(rms, 0.995))),
    loud: percentile(rms, 0.9),
    pitch: Uint8Array.from(pitch, (m) => (m > 20 && m < 110 ? Math.round(m * 2) : 0)), // half semitones
    pconf: q8(pconf, 255 * 2),
    chroma: q8(chroma, 255),
  };
  onProgress(0.9);
  feats.grid = findGrid(feats);
  onProgress(1);
  return feats;
}

// ---------- the beat ----------
// A frame's time: the middle of its window, and a little after (a sound
// that starts shows most when it's just past the middle).
export const ONSET_LAG = 0.025;
export const frameTime = (feats, f) => (f * feats.hop + feats.n / 2) / feats.sr + ONSET_LAG;
export const frameAt = (feats, t) => ((t - ONSET_LAG) * feats.sr - feats.n / 2) / feats.hop;

// How much new sound starts in each frame, minus the running level (so a
// loud stretch doesn't count as all beat), lightly smoothed.
export function novelty(feats, band = 'env') {
  const e = feats[band];
  const n = e.length;
  const out = new Float32Array(n);
  const w = Math.max(4, Math.round((0.25 * feats.sr) / feats.hop));
  let sum = 0;
  const q = [];
  for (let i = 0; i < n; i++) {
    q.push(e[i]);
    sum += e[i];
    if (q.length > 2 * w + 1) sum -= q.shift();
    const c = i - w;
    if (c >= 0) out[c] = Math.max(0, e[c] - sum / q.length);
  }
  for (let c = Math.max(0, n - w); c < n; c++) out[c] = Math.max(0, e[c] - sum / q.length);
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) sm[i] = 0.25 * (out[i - 1] || 0) + 0.5 * out[i] + 0.25 * (out[i + 1] || 0);
  return sm;
}
const at = (arr, x) => {
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= arr.length) return 0;
  const f = x - i;
  return arr[i] * (1 - f) + arr[i + 1] * f;
};

// The beat grid: { bpm, beat0 (seconds: the first bar's first beat, can be
// before the song starts), beatiness (how clearly there's a beat: about 1
// is none, 2 or more is clear) }.
export function findGrid(feats, { bpm: fixedBpm = null } = {}) {
  const o = novelty(feats);
  const fps = feats.sr / feats.hop;
  const n = o.length;
  if (n < fps * 2) return { bpm: 120, beat0: 0, beatiness: 0 };
  let period;
  if (fixedBpm) period = 60 / fixedBpm;
  else {
    // Autocorrelation over the beat lengths of 60 to 200 BPM, its double and
    // half helping (a real beat repeats at both); a gentle lean to 120.
    const lag0 = Math.floor((60 / 200) * fps);
    const lag1 = Math.ceil((60 / 60) * fps * 2);
    const acf = new Float64Array(lag1 + 2);
    for (let L = lag0 >> 1; L <= lag1 + 1; L++) {
      let s = 0;
      for (let i = 0; i + L < n; i++) s += o[i] * o[i + L];
      acf[L] = s / (n - L);
    }
    let best = -1;
    let bl = 0;
    for (let L = lag0; L <= Math.ceil((60 / 60) * fps); L++) {
      const bpm = (60 * fps) / L;
      const s = (acf[L] + 0.5 * (acf[2 * L] || 0) + 0.25 * acf[Math.round(L / 2)]) * Math.exp(-0.5 * (Math.log2(bpm / 120) / 1.2) ** 2);
      if (s > best) {
        best = s;
        bl = L;
      }
    }
    let bpm = (60 * fps) / bl;
    while (bpm < BPM_MIN) bpm *= 2;
    while (bpm >= BPM_MAX) bpm /= 2;
    period = refinePeriod(o, fps, 60 / bpm);
    // Half the real tempo? Then in some band (the kicks, or the snares) the
    // off-beats hit harder than the beats.
    if ((2 * 60) / period < BPM_MAX) {
      const { phase } = bestPhase(o, fps, period);
      const off = Math.max(
        ...['lo', 'md', 'hi'].map((b) => {
          const h = novelty(feats, b);
          return gridScore(h, fps, period, phase + period / 2) / Math.max(1e-9, gridScore(h, fps, period, phase));
        }),
      );
      if (off > OCTAVE_UP) period = refinePeriod(o, fps, period / 2);
    }
  }
  // Where the beats fall: the phase with the most onset on the beats.
  const { phase, score } = bestPhase(o, fps, period);
  // Which beat starts a bar: the one with the most low end (kicks).
  const lo = novelty(feats, 'lo');
  const sums = [0, 0, 0, 0];
  for (let i = 0; ; i++) {
    const t = phase + i * period;
    const f = frameAt(feats, t);
    if (f >= n) break;
    let m = 0;
    for (let d = -2; d <= 2; d++) m = Math.max(m, lo[Math.round(f) + d] || 0);
    sums[i % 4] += m;
  }
  const k = sums.indexOf(Math.max(...sums));
  const beat0 = phase + (k ? (k - 4) * period : 0);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += o[i];
  mean /= n;
  const beats = Math.max(1, Math.floor((frameTime(feats, n - 1) - phase) / period));
  const beatiness = mean > 0 ? score / beats / mean : 0;
  return { bpm: round4(60 / period), beat0: round4(beat0), beatiness: round4(beatiness) };
}
const round4 = (x) => Math.round(x * 1e4) / 1e4;

// The score of a beat period and phase (seconds): onset summed on the beats.
function gridScore(o, fps, period, phase) {
  let s = 0;
  const n = o.length;
  for (let t = phase; ; t += period) {
    const f = (t - ONSET_LAG) * fps - N / 2 / HOP; // frameAt
    if (f >= n - 1) break;
    s += at(o, f);
  }
  return s;
}
function bestPhase(o, fps, period) {
  const steps = Math.max(8, Math.round(period * fps * 2));
  let best = -1;
  let bi = 0;
  const sc = new Float64Array(steps);
  for (let i = 0; i < steps; i++) {
    sc[i] = gridScore(o, fps, period, (i / steps) * period);
    if (sc[i] > best) {
      best = sc[i];
      bi = i;
    }
  }
  // Between the steps, from the peak's shape.
  const a = sc[(bi - 1 + steps) % steps];
  const c = sc[(bi + 1) % steps];
  const den = a - 2 * best + c;
  const off = den < 0 ? (0.5 * (a - c)) / den : 0;
  let phase = ((bi + Math.max(-0.5, Math.min(0.5, off))) / steps) * period;
  if (phase < 0) phase += period;
  return { phase, score: best };
}
// The exact beat length near p: the one whose beats line up best with the
// onsets over the whole song (within 3%).
function refinePeriod(o, fps, p) {
  let best = -1;
  let bp = p;
  for (let r = -0.03; r <= 0.03 + 1e-9; r += 0.0005) {
    const per = p * (1 + r);
    const s = bestPhase(o, fps, per).score / Math.sqrt(1 / per);
    if (s > best) {
      best = s;
      bp = per;
    }
  }
  // And finer still.
  const p0 = bp;
  for (let r = -0.0006; r <= 0.0006 + 1e-9; r += 0.00005) {
    const per = p0 * (1 + r);
    const s = bestPhase(o, fps, per).score / Math.sqrt(1 / per);
    if (s > best) {
      best = s;
      bp = per;
    }
  }
  return bp;
}

// The beat grid again for a tempo you set (tap tempo, or ×2 / ÷2): where
// its beats line up best.
export const gridAt = (feats, bpm) => findGrid(feats, { bpm });

// Tap tempo: the tempo from tap times (seconds), the middle of the gaps.
export function tapTempo(taps) {
  if (taps.length < 4) return null;
  const gaps = [];
  for (let i = 1; i < taps.length; i++) gaps.push(taps[i] - taps[i - 1]);
  gaps.sort((a, b) => a - b);
  const g = gaps[Math.floor(gaps.length / 2)];
  if (!(g > 0.2 && g < 2)) return null;
  return Math.round((60 / g) * 10) / 10;
}

// Mixing a decoded song down to one channel at about 11 kHz, the first
// `maxSeconds` of it (a plain average of each few samples).
export function downmix(channels, rate, maxSeconds = 8 * 60) {
  const k = Math.max(1, Math.round(rate / 11025));
  const len = Math.min(channels[0].length, Math.floor(maxSeconds * rate));
  const out = new Float32Array(Math.floor(len / k));
  const nc = channels.length;
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    const o = i * k;
    for (let c = 0; c < nc; c++) {
      const ch = channels[c];
      for (let j = 0; j < k; j++) s += ch[o + j];
    }
    out[i] = s / (k * nc);
  }
  return { samples: out, sr: rate / k };
}
