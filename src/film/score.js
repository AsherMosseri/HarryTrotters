// The film's music. Original, written here as notes for the Web Audio API (no
// audio files): score(ctx, out, t0, from) is everything at or after `from`
// seconds, starting at t0 on the audio clock. pump(until) makes the notes due
// by then; it says whether any are left.
import { BEAT, LOCK, PARTS_LOCKING, RT, SHELLS, T, lerp, rng } from './times.js';

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export function score(ctx, out, t0, from = 0) {
  const at = (t) => t0 + t - from;
  // Notes wait in a list and are made just before they're due (pump), so the
  // phone only ever carries the few that are sounding.
  const todo = [];
  const late = (fn) => (t, ...a) => { if (t >= from - 0.001) todo.push([t, () => fn(t, ...a)]); };
  const R = rng(32313);
  const sr = ctx.sampleRate;
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const noise = ctx.createBuffer(1, sr * 2, sr);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; }
  // The mix: a dry path and a big hall, glued by a compressor, then a limiter.
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  const trim = G(0.92, out); lim.connect(trim);
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -17; glue.ratio.value = 3; glue.attack.value = 0.012; glue.release.value = 0.22; glue.connect(lim);
  const mix = G(0.8, glue);
  const hall = ctx.createConvolver();
  { const L = Math.floor(sr * 3), b = ctx.createBuffer(2, L, sr);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0; for (let i = 0; i < L; i++) { const k = i / L; y += ((R() * 2 - 1) - y) * lerp(0.6, 0.12, k); d[i] = y * (1 - k) ** 3.2 * Math.min(1, i / (sr * 0.012)); } }
    hall.buffer = b; }
  hall.connect(G(0.55, mix));
  const send = G(1, hall);

  const env = (t, a, v, d, to) => { const g = ctx.createGain(); const x = at(t); g.gain.setValueAtTime(0.0001, x); g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), x + a); g.gain.exponentialRampToValueAtTime(0.0001, x + a + d); g.connect(to); return g; };
  const osc = (type, f, t, d, to, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at(t)); o.detune.value = det; o.connect(to); o.start(at(t)); o.stop(at(t) + d); return o; };
  const filt = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const hiss = (t, d, to, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(at(t), R()); s.stop(at(t) + d); return s; };
  const both = (dry, wet, p = 0) => { const n = G(1); let o = n; if (p && ctx.createStereoPanner) { const s = ctx.createStereoPanner(); s.pan.value = p; n.connect(s); o = s; } o.connect(G(dry, mix)); o.connect(G(wet, send)); return n; };

  const boom = late((t, v, f = 82, lo = 31, d = 1.5, wet = 0.35) => { const b = both(1, wet); const o = osc('sine', f, t, d + 0.1, env(t, 0.004, v * 0.62, d, b)); o.frequency.exponentialRampToValueAtTime(lo, at(t) + d * 0.45); const k = osc('triangle', f * 3.2, t, 0.5, env(t, 0.003, v * 0.3, 0.34, b)); k.frequency.exponentialRampToValueAtTime(f * 1.4, at(t) + 0.3); hiss(t, 0.2, filt('lowpass', 260, 0.7, env(t, 0.003, v * 0.9, 0.12, b))); });
  const drum = late((t, v, f = 110, p = 0) => { const b = both(0.9, 0.45, p); const o = osc('sine', f, t, 0.5, env(t, 0.003, v, 0.36, b)); o.frequency.exponentialRampToValueAtTime(f * 0.5, at(t) + 0.16); hiss(t, 0.09, filt('bandpass', f * 9, 0.8, env(t, 0.002, v * 0.55, 0.06, b))); });
  const tick = late((t, v, f = 2600) => { const b = both(0.8, 0.35); hiss(t, 0.06, filt('bandpass', f, 5, env(t, 0.001, v, 0.035, b))); osc('triangle', f * 0.5, t, 0.08, env(t, 0.001, v * 0.22, 0.05, b)); });
  const clack = late((t, v, p) => { const b = both(0.9, 0.4, p); hiss(t, 0.1, filt('bandpass', 1700, 2.5, env(t, 0.001, v, 0.06, b))); osc('square', 196, t, 0.1, filt('lowpass', 900, 1, env(t, 0.001, v * 0.35, 0.06, b))); [2310, 3470].forEach((f) => osc('sine', f, t, 0.35, env(t, 0.001, v * 0.07, 0.28, b))); });
  const hat = late((t, v, d = 0.04) => { hiss(t, d + 0.05, filt('highpass', 7600, 0.7, env(t, 0.001, v, d, both(0.8, 0.12, R() * 0.6 - 0.3)))); });
  const pulse = late((t, m, v, cut) => { const f = filt('lowpass', cut, 3, env(t, 0.006, v, 0.17, both(0.9, 0.18))); f.frequency.setValueAtTime(cut, at(t)); f.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.35), at(t) + 0.17); osc('sawtooth', mtof(m), t, 0.24, f, -6); osc('sawtooth', mtof(m), t, 0.24, f, 7); });
  const swell = late((t, d, notes, v, c0, c1, c2, wet = 0.6) => { const g = ctx.createGain(), x = at(t); g.gain.setValueAtTime(0.0001, x); g.gain.linearRampToValueAtTime(v, x + Math.min(0.09, d * 0.2)); g.gain.setValueAtTime(v, x + d * 0.35); g.gain.exponentialRampToValueAtTime(0.0008, x + d); g.connect(both(0.8, wet)); const f = filt('lowpass', c0, 1.1, g); f.frequency.setValueAtTime(c0, x); f.frequency.exponentialRampToValueAtTime(c1, x + d * 0.18); f.frequency.exponentialRampToValueAtTime(c2, x + d); for (const m of notes) for (const dt of [-9, 0, 8]) osc('sawtooth', mtof(m), t, d + 0.05, f, dt); });
  const pad = late((t, d, notes, v, a, r, cut) => { const g = ctx.createGain(), x = at(t); g.gain.setValueAtTime(0.0001, x); g.gain.linearRampToValueAtTime(v, x + a); g.gain.setValueAtTime(v, x + Math.max(a, d - r)); g.gain.linearRampToValueAtTime(0.0001, x + d); g.connect(both(0.65, 0.7)); const f = filt('lowpass', cut, 0.6, g); for (const m of notes) { osc('sawtooth', mtof(m), t, d + 0.05, G(0.5, f), -7); osc('sawtooth', mtof(m), t, d + 0.05, G(0.5, f), 7); osc('triangle', mtof(m), t, d + 0.05, f); } });
  const bell = late((t, m, v, p = 0, d = 1.8) => { const b = both(0.7, 0.75, p), f = mtof(m); osc('sine', f, t, d + 0.1, env(t, 0.004, v, d, b)); osc('triangle', f, t, d * 0.5, env(t, 0.004, v * 0.35, d * 0.4, b)); osc('sine', f * 2.003, t, d * 0.6, env(t, 0.003, v * 0.28, d * 0.45, b)); osc('sine', f * 3.01, t, 0.3, env(t, 0.002, v * 0.13, 0.22, b)); });
  const crash = late((t, v, d) => { hiss(t, d + 0.1, filt('highpass', 4200, 0.4, env(t, 0.004, v, d, both(0.7, 0.5, -0.2))), 0.9); hiss(t, d + 0.1, filt('bandpass', 2400, 0.5, env(t, 0.004, v * 0.6, d * 0.5, both(0.7, 0.5, 0.2))), 1.1); });
  const rise = late((t, d, v, f0, f1, q = 1.2) => { const g = ctx.createGain(), x = at(t); g.gain.setValueAtTime(0.0003, x); g.gain.exponentialRampToValueAtTime(v, x + d - 0.03); g.gain.linearRampToValueAtTime(0.0001, x + d); g.connect(both(0.9, 0.12)); const f = filt('bandpass', f0, q, g); f.frequency.setValueAtTime(f0, x); f.frequency.exponentialRampToValueAtTime(f1, x + d); hiss(t, d + 0.05, f); });
  const pop = late((t, v, p) => { const b = both(0.8, 0.8, p); const f = filt('lowpass', 900, 0.8, env(t, 0.003, v, 0.34, b)); f.frequency.setValueAtTime(1100, at(t)); f.frequency.exponentialRampToValueAtTime(110, at(t) + 0.3); hiss(t, 0.45, f, 0.7); for (let i = 0; i < 5; i++) { const u = t + 0.22 + R() * 0.75; hiss(u, 0.03, filt('highpass', 5200, 1, env(u, 0.001, v * 0.13 * R(), 0.014, b))); } });

  // 1. Dark: a low room tone, one heartbeat.
  boom(0.12, 0.5, 60, 30, 1.6);
  pad(0.1, 7.2, [26, 38], 0.075, 1.4, 1.6, 240);
  // 2. The countdown: each second lands a little harder, with a ratchet between.
  for (let i = 0; i < T.n; i++) {
    const t = T.count + i, k = i / (T.n - 1);
    boom(t, lerp(0.42, 0.72, k), 74 + i * 5, 32, 0.9);
    tick(t, lerp(0.8, 1.3, k), 2300 + i * 160);
    tick(t + 0.5, lerp(0.35, 0.7, k), 3100 + i * 160);
    if (i > 2) { tick(t + 0.25, 0.4, 3500); tick(t + 0.75, 0.5, 3700); }
    swell(t, 0.95, [38, 50, 57 + (i > 2 ? 1 : 0)], lerp(0.06, 0.13, k), 300, 700 + i * 260, 240);
  }
  rise(T.count + 3.4, 1.6, 0.13, 260, 3200);
  // 3a. The lines wake up: the same D minor, very soft, with small bells climbing as they gather.
  boom(T.scene, 0.42, 70, 32, 1.8);
  pad(T.scene, T.each + 0.4, [38, 45, 50, 53], 0.075, 1.2, 0.5, 620);
  pad(T.scene + 0.6, T.each * 2 - 0.4, [62, 69], 0.02, 1.8, 1.2, 1500);
  [62, 65, 69, 74, 69, 74, 77, 81].forEach((m, i) => bell(T.scene + 0.4375 * (i + 0.5), m, 0.035 + i * 0.005, i % 2 ? 0.4 : -0.4, 1.6));
  // and one low note when the whole robot stands there in light
  boom(RT.whole, 0.34, 66, 36, 1.4, 0.6); [74, 81, 86].forEach((m, i) => bell(RT.whole + i * 0.02, m, 0.055, i * 0.3 - 0.3, 2.2));
  // 3. Four lines, four chords (D minor, B flat, G minor, A), eight beats each.
  const chords = [[38, 45, 50, 53], [34, 46, 50, 53], [31, 43, 50, 58], [33, 45, 52, 61]];
  const ost = [[50, 57, 62, 57], [50, 58, 62, 58], [50, 55, 62, 58], [49, 57, 64, 57]];
  const stopAt = T.hush - 0.02;
  for (let l = 0; l < 4; l++) {
    const t = T.lines + l * T.each;
    boom(t, 0.62 + l * 0.05, 86, 31, 1.3);
    swell(t, l === 3 ? stopAt - t : 3.2, chords[l].slice(0, 3), 0.085 + l * 0.02, 220, 760 + l * 320, 240 + l * 90);
    pad(t, l === 3 ? stopAt - t : T.each + 0.25, chords[l].slice(2).map((m) => m + 12), 0.034 + l * 0.014, 0.6, 0.3, 900 + l * 420);
    const steps = 16;                                              // eighths
    for (let s = 0; s < steps; s++) {
      const u = t + (s * BEAT) / 2, k = (l * steps + s) / (4 * steps);
      if (u > stopAt - 0.1) break;
      pulse(u, ost[l][s % 4], lerp(0.17, 0.36, k) * (s % 4 ? 0.72 : 1), lerp(520, 2800, k));
      if (l === 3) pulse(u + BEAT / 4, ost[l][(s + 2) % 4] + 12, 0.1 + 0.12 * (s / steps), 1500 + s * 90);
      if (l >= 1 && s % 2 === 1) hat(u, 0.03 + l * 0.018);
    }
    const hits = [[0], [0, 3, 4], [0, 3, 4, 6, 7], [0, 1, 2, 3, 4, 5, 6, 6.5, 7, 7.25, 7.5, 7.75]][l];
    hits.forEach((h, i) => { if (t + h * BEAT < stopAt) drum(t + h * BEAT, 0.3 + l * 0.05 + (l === 3 ? i * 0.012 : 0), i % 2 ? 128 : 98, i % 2 ? 0.25 : -0.25); });
  }
  for (let i = 0; i < PARTS_LOCKING; i++) clack(LOCK(i), 0.2, i % 2 ? 0.4 : -0.4);
  for (let i = 0; i < 8; i++) tick(19.5 + i * 0.1875, 0.34 + i * 0.03, 2900 + (i % 3) * 420);     // the wires plugging in
  boom(RT.power, 0.5, 60, 38, 1.6, 0.5); rise(RT.power - 0.05, 1.1, 0.09, 180, 2400);                          // power on
  rise(20.4, stopAt - 20.4, 0.2, 240, 6800);
  late((t) => { const g = ctx.createGain(), x = at(20.5); g.gain.setValueAtTime(0.0002, x); g.gain.exponentialRampToValueAtTime(0.05, at(stopAt - 0.02)); g.gain.linearRampToValueAtTime(0.0001, at(stopAt)); g.connect(both(0.8, 0.2)); const f = filt('lowpass', 1500, 1, g); [45, 57].forEach((m) => { const o = osc('sawtooth', mtof(m), 20.5, stopAt - 20.5, f); o.frequency.exponentialRampToValueAtTime(mtof(m + 12), at(stopAt)); }); })(20.5);
  // (half a second of nothing but the hall)
  // 4. The hit: D major, wide open.
  boom(T.slam, 1.0, 105, 27, 2.6, 0.5); boom(T.slam, 0.6, 180, 48, 0.6);
  crash(T.slam, 0.24, 2.6);
  swell(T.slam, 3.6, [26, 38, 45, 50, 57, 62, 66], 0.105, 900, 4600, 650, 0.8);
  [74, 81, 86, 90].forEach((m, i) => bell(T.slam + i * 0.012, m, 0.13, i * 0.2 - 0.3, 2.6));
  boom(T.rest, 0.62, 92, 31, 1.2); drum(T.rest, 0.4, 120); crash(T.rest, 0.1, 1.2);
  // The anthem: two bars, D | B flat, C, with the drums at half speed.
  const big = [[T.slam, 3.5, [38, 45, 54, 57, 62, 66], 38], [T.slam + 3.5, 1.75, [34, 46, 53, 58, 62, 65], 34], [T.slam + 5.25, 1.85, [36, 43, 55, 60, 64, 67], 36]];
  for (const [t, d, n, b] of big) {
    pad(t, d + 0.15, n.slice(1), 0.12, 0.05, 0.25, 2700);
    if (t > T.slam) { swell(t, d, [b, b + 12, b + 19], 0.16, 300, 2300, 420); boom(t, 0.6, 90, 31, 1.2); crash(t, 0.09, 1.4); }
    for (let s = 0; s < (d / BEAT) * 2 - 0.5; s++) if (t + s * BEAT / 2 > T.slam + 0.8) pulse(t + s * BEAT / 2, b + [12, 19, 24, 19][s % 4], 0.34, 2200);
  }
  const snare = late((t) => hiss(t, 0.3, filt('bandpass', 1500, 0.6, env(t, 0.002, 0.3, 0.2, both(0.8, 0.6)))));
  for (let b = 4; b < 16; b++) { const t = T.slam + b * BEAT; if (b % 4 === 2) { drum(t, 0.52, 150); snare(t); } else if (b % 4 === 0) drum(t, 0.45, 92); hat(t + BEAT / 2, 0.05); }
  [[4, 78], [5.5, 81], [6, 86], [8, 77], [9, 82], [10, 86], [12, 79], [13, 84], [14, 88]].forEach(([b, m], i) => bell(T.slam + b * BEAT, m, 0.22, i % 2 ? 0.3 : -0.3, 1.5));
  SHELLS.forEach(([t, x, , s]) => { rise(t - 0.7, 0.68, 0.018, 900, 2600, 9); pop(t, 0.2 * s, (x - 0.5) * 1.4); });
  // 5. Home: a warm D with the ninth, slow bells, and it lets go.
  resolve(31.5);
  function resolve(t) {
    boom(t, 0.42, 70, 36, 2.4);
    pad(t, 9, [38, 45, 50, 54, 57, 64], 0.09, 0.5, 6.5, 1500);
    [[0.05, 74], [0.92, 78], [1.8, 81], [2.68, 88], [4.4, 86]].forEach(([d, m], i) => bell(t + d, m, 0.14 - i * 0.012, i % 2 ? 0.25 : -0.25, 3));
  }
  todo.sort((a, b) => a[0] - b[0]);
  let i = 0;
  return { pump(until) { while (i < todo.length && todo[i][0] <= until) todo[i++][1](); return i < todo.length; } };
}
