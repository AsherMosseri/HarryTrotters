// Pet Jam's band (3.4): every sound is made right here with Web Audio
// (oscillators, filters and a bit of noise); there are no recordings.
// It also keeps the song's clock: the game reads the time from the audio
// clock (what you hear), never from timers or frames, so notes stay in sync.
//
// One JamAudio a game screen. start(song) plays it from a four-beat count-in;
// songTime() is seconds from the first beat (negative during the count-in),
// at the speed played (practice at 0.5x is twice as long). startEndless(track)
// plays Infinite's endless song (shared/petjamInf.js), a part at a time.

import { soundSession } from './soundSession.js';
import { COUNT_IN_BEATS, STEPS_PER_BEAT, bandOf, degreeToMidi, layoutOf } from '../../functions/shared/petjam.js';

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const LOOKAHEAD = 0.25; // seconds of music queued ahead

export function audioSupported() {
  return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
}

export class JamAudio {
  constructor({ music = 0.8, hits = 0.5, light = false } = {}) {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const c = this.ctx;
    this.light = light;
    this.out = c.createDynamicsCompressor();
    this.out.threshold.value = -14;
    this.out.ratio.value = 3;
    this.out.connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.gain.value = hits;
    this.sfx.connect(this.out);
    this.musicVol = music;
    this.noise = makeNoise(c);
    this.k = null; // smoothed (audio time − performance time)
    this.frozen = null;
    this.timer = 0;
    this.newBus();
    // iPhones: play through the ring/silent switch, like a game should, and
    // stop with the screen off or in another app.
    this.asleep = false;
    this.leave = soundSession.add(this);
  }

  newBus(style = null) {
    const c = this.ctx;
    this.bus?.disconnect();
    this.bus = c.createGain();
    this.bus.gain.value = this.musicVol;
    this.bus.connect(this.out);
    // 3.8: the loud styles' shared effects, made once a song (never per
    // note, so a busy song stays light on a phone): drive (a soft clip for
    // kicks, bass and the singers), crush (fewer loudness steps: a crunchy,
    // 8-bit edge) and their own little mixers. Everything hangs off this
    // song's bus, so it all goes when the song stops.
    this.fx = null;
    if (style === 'breakcore' || style === 'chip') {
      const drive = c.createWaveShaper();
      drive.curve = driveCurve(style === 'chip' ? 1.2 : 3.2);
      const crush = c.createWaveShaper();
      crush.curve = crushCurve(style === 'chip' ? 16 : 10);
      const dIn = c.createGain();
      const xIn = c.createGain();
      dIn.gain.value = style === 'chip' ? 0.9 : 0.75;
      xIn.gain.value = 0.9;
      dIn.connect(drive).connect(this.bus);
      xIn.connect(crush).connect(this.bus);
      this.fx = { drive: dIn, crush: xIn };
    }
    // A little room sound for the voices and pads (off in performance mode).
    this.wet = null;
    if (!this.light && style !== 'own') {
      const conv = c.createConvolver();
      conv.buffer = makeRoom(c, 1.6);
      this.wet = c.createGain();
      this.wet.gain.value = 0.22;
      this.wet.connect(conv);
      conv.connect(this.bus);
    }
    this.pBus = c.createGain(); // your singing (dips when you miss)
    this.rBus = c.createGain(); // the rival's singing
    for (const b of [this.pBus, this.rBus]) {
      // The loud styles' singers go through the drive (a gritty lead).
      b.connect(style === 'breakcore' && this.fx ? this.fx.drive : this.bus);
      if (this.wet) b.connect(this.wet);
    }
  }

  setVolumes(music, hits) {
    this.musicVol = music;
    const t = this.ctx.currentTime;
    this.bus.gain.setTargetAtTime(music, t, 0.03);
    this.sfx.gain.setTargetAtTime(hits, t, 0.03);
  }

  // Call from a tap or key press (phones only let sound start from one).
  // Never while paused on purpose: a tap or Resume during the countdown
  // would start the song early (resume() starts it when the countdown ends).
  unlock() {
    if (this.held || this.asleep) return Promise.resolve();
    if (this.ctx.state !== 'running') return this.ctx.resume().catch(() => {});
    return Promise.resolve();
  }
  get running() {
    return this.ctx.state === 'running';
  }

  // Plays a song from its count-in. voices: { you: 'pet', rival: 'pet' | 'bot' };
  // voice: the notes to sing (the chart's voice: exactly the chart's notes,
  // so a busier difficulty sings busier, 3.7).
  start(song, { rate = 1, voices = {}, voice = null, finish = true } = {}) {
    this.stopMusic();
    this.newBus(song.style);
    this.song = song;
    this.rate = rate;
    this.sps = 60 / (song.bpm * rate * STEPS_PER_BEAT);
    const lead = COUNT_IN_BEATS * STEPS_PER_BEAT * this.sps;
    this.startAt = this.ctx.currentTime + 0.12 + lead; // the first beat, in audio time
    this.events = buildEvents(this, song, voices, { sps: this.sps, voice, finish });
    this.track = null;
    this.next = 0;
    this.k = null;
    this.frozen = null;
    this.pump();
    this.timer = setInterval(() => this.pump(), 25);
  }

  // 3.8: a song of your own (decoded on this device), on the same clock.
  // Song time 0 is the bar's first beat at or before the file's start
  // (`lead`, 0 or less, seconds into the file), after a count-in of four
  // clicks on its beats. clicks: a click on every beat too (the beat
  // check). from: start this far into the file (seconds), no count-in.
  startBuffer(buffer, { rate = 1, bpm = 120, lead = 0, clicks = false, from = null } = {}) {
    this.stopMusic();
    this.newBus('own');
    this.song = null;
    this.rate = rate;
    const spb = 60 / (bpm * rate);
    this.sps = spb / STEPS_PER_BEAT;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(this.bus);
    this.src = src;
    const now = c.currentTime + 0.12;
    this.events = [];
    if (from == null) {
      this.startAt = now + COUNT_IN_BEATS * spb;
      for (let i = COUNT_IN_BEATS; i > 0; i--) this.events.push({ t: -i * spb, play: (at) => click(this, at, i === COUNT_IN_BEATS) });
      src.start(this.startAt - lead / rate);
    } else {
      this.startAt = now - (from - lead) / rate;
      src.start(now, Math.max(0, from));
    }
    if (clicks) {
      const end = (buffer.duration - lead) / rate;
      const k0 = Math.max(0, Math.ceil((now - this.startAt) / spb));
      for (let k = k0; k * spb < end; k++) this.events.push({ t: k * spb, play: (at) => click(this, at, k % 4 === 0) });
    }
    this.track = null;
    this.next = 0;
    this.k = null;
    this.frozen = null;
    this.pump();
    this.timer = setInterval(() => this.pump(), 25);
  }

  // Infinite: the count-in at the first part's tempo, then each part as its
  // own little song, made a few seconds before it's needed.
  startEndless(track, { voices = {} } = {}) {
    track.upTo(0);
    const first = track.parts[0];
    this.start(first.song, { voices, voice: first.chart.voice, finish: false });
    this.track = track;
    this.voices = voices;
    this.fed = 1;
    this.feed();
  }
  feed() {
    const tr = this.track;
    if (!tr || this.startAt == null) return;
    tr.upTo(this.ctx.currentTime - this.startAt + 4);
    while (this.fed < tr.parts.length) {
      const p = tr.parts[this.fed++];
      const sps = 60 / (p.song.bpm * STEPS_PER_BEAT);
      this.events.push(...buildEvents(this, p.song, this.voices, { sps, offset: p.start, countIn: false, finish: false, voice: p.chart.voice }));
    }
    // What's been played can go.
    if (this.next > 2000) {
      this.events = this.events.slice(this.next);
      this.next = 0;
    }
  }

  // Queues the music that's due in the next quarter second.
  pump() {
    if (!this.events || this.ctx.state !== 'running') return;
    if (this.track) this.feed();
    const horizon = this.ctx.currentTime + LOOKAHEAD;
    while (this.next < this.events.length) {
      const e = this.events[this.next];
      const at = this.startAt + e.t;
      if (at > horizon) break;
      this.next++;
      if (at < this.ctx.currentTime - 0.05) continue; // too late to play (a slow moment)
      e.play(at);
    }
  }

  // The song time you hear now (seconds from the first beat).
  // perfNow: performance.now() (or an event's timeStamp).
  songTime(perfNow = performance.now()) {
    if (this.startAt == null) return -Infinity;
    if (this.ctx.state !== 'running') return this.frozen ?? this.ctx.currentTime - this.startAt;
    const now = performance.now();
    const kNew = this.heardAt(now) - now / 1000;
    if (this.k == null || Math.abs(kNew - this.k) > 0.04) this.k = kNew;
    else this.k += (kNew - this.k) * 0.06;
    const t = this.k + perfNow / 1000 - this.startAt;
    this.frozen = t;
    return t;
  }
  // The song time of an input event, without moving the smoothing.
  timeOf(perfStamp) {
    if (this.k == null || this.ctx.state !== 'running') return this.songTime(perfStamp);
    return this.k + perfStamp / 1000 - this.startAt;
  }
  heardAt(now) {
    const c = this.ctx;
    if (c.getOutputTimestamp) {
      const o = c.getOutputTimestamp();
      // (Only a fresh one: just after a resume some browsers still give the
      // one from before the pause, which would put the song ahead by the
      // whole pause.)
      if (o && o.contextTime > 0 && o.performanceTime > 0 && now - o.performanceTime < 200 && o.contextTime <= c.currentTime + 0.05) return o.contextTime + (now - o.performanceTime) / 1000;
    }
    return c.currentTime - (c.outputLatency || 0) - (c.baseLatency || 0);
  }

  // The app went away (another app, the lock button), and came back. A song a
  // game paused stays paused until its Resume.
  sleep() {
    this.asleep = true;
    this.frozen = this.songTime();
    this.ctx.suspend().catch(() => {});
  }
  wake() {
    this.asleep = false;
    this.k = null;
    if (!this.held) this.ctx.resume().catch(() => {});
  }

  pause() {
    this.frozen = this.songTime();
    this.held = true;
    return this.ctx.suspend().catch(() => {});
  }
  resume() {
    this.k = null;
    this.held = false;
    return this.ctx.resume().catch(() => {});
  }

  stopMusic() {
    clearInterval(this.timer);
    this.timer = 0;
    // (stopped while paused: the next song starts straight away)
    if (this.held) {
      this.held = false;
      if (this.ctx.state === 'suspended' && !this.asleep) this.ctx.resume().catch(() => {});
    }
    this.events = null;
    this.track = null;
    this.startAt = null;
    try {
      this.src?.stop();
    } catch {
      /* not started */
    }
    this.src?.disconnect();
    this.src = null;
    try {
      this.bus?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    } catch {
      /* closed */
    }
    const old = this.bus;
    setTimeout(() => old?.disconnect(), 120);
  }

  close() {
    this.stopMusic();
    this.leave();
    setTimeout(() => this.ctx.close().catch(() => {}), 150);
  }

  // ---------- sounds from your taps ----------
  // A hit: a short soft tick (brighter for Perfect).
  hit(kind = 'good') {
    const c = this.ctx;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(kind === 'perfect' ? 1760 : kind === 'great' ? 1480 : 1175, t);
    o.frequency.exponentialRampToValueAtTime(880, t + 0.04);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.08);
  }
  // A miss: your voice dips and a little "bonk".
  miss() {
    const c = this.ctx;
    const t = c.currentTime;
    const g0 = this.pBus.gain;
    g0.cancelScheduledValues(t);
    g0.setValueAtTime(g0.value, t);
    g0.linearRampToValueAtTime(0.12, t + 0.02);
    g0.setTargetAtTime(1, t + 0.32, 0.08);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.22);
  }

  // A steady click for the timing check: beats at `bpm` from now.
  // Returns the first beat's audio time.
  metronome(bpm = 100, beats = 64) {
    this.stopMusic();
    this.newBus();
    const spb = 60 / bpm;
    this.startAt = this.ctx.currentTime + 0.4;
    this.k = null;
    this.events = [];
    for (let i = 0; i < beats; i++) this.events.push({ t: i * spb, play: (at) => click(this, at, i % 4 === 0) });
    this.next = 0;
    this.pump();
    this.timer = setInterval(() => this.pump(), 25);
    return spb;
  }
}

// ---------- building blocks ----------
function makeNoise(c) {
  const len = c.sampleRate;
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  // A fixed pattern (the same hiss every time), no Math.random needed.
  let x = 22222;
  for (let i = 0; i < len; i++) {
    x = (x * 16807) % 2147483647;
    d[i] = (x / 2147483647) * 2 - 1;
  }
  return b;
}
function makeRoom(c, sec) {
  const len = Math.floor(c.sampleRate * sec);
  const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let x = 1234 + ch * 777;
    for (let i = 0; i < len; i++) {
      x = (x * 16807) % 2147483647;
      d[i] = ((x / 2147483647) * 2 - 1) * (1 - i / len) ** 2.6;
    }
  }
  return b;
}
// A soft clip: louder in, rounder out (k: how hard).
const curves = new Map();
function driveCurve(k) {
  const key = `d${k}`;
  if (!curves.has(key)) {
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    curves.set(key, c);
  }
  return curves.get(key);
}
// Fewer loudness steps (a bit crusher, without the cost of a worklet).
function crushCurve(steps) {
  const key = `c${steps}`;
  if (!curves.has(key)) {
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.round(x * steps) / steps;
    }
    curves.set(key, c);
  }
  return curves.get(key);
}
// A thin pulse wave (an 8-bit game's lead), made once a context.
function pulseWave(a) {
  if (!a.pulse) {
    const n = 32;
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    const duty = 0.25;
    for (let k = 1; k < n; k++) {
      re[k] = (2 / (k * Math.PI)) * Math.sin(2 * Math.PI * k * duty);
      im[k] = (2 / (k * Math.PI)) * (1 - Math.cos(2 * Math.PI * k * duty));
    }
    a.pulse = a.ctx.createPeriodicWave(re, im);
  }
  return a.pulse;
}
function env(g, at, peak, attack, hold, release) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  if (hold > 0) g.gain.setValueAtTime(peak, at + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + Math.max(0, hold) + release);
}
function osc(c, type, f, at, end) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  o.start(at);
  o.stop(end);
  return o;
}

// Drums.
function kick(a, at, vol = 0.9) {
  const c = a.ctx;
  const o = osc(c, 'sine', 150, at, at + 0.35);
  o.frequency.exponentialRampToValueAtTime(42, at + 0.13);
  const g = c.createGain();
  env(g, at, vol, 0.002, 0.02, 0.28);
  o.connect(g).connect(a.bus);
}
function noiseHit(a, at, { vol, type, freq, q = 0.8, dur, dest }) {
  const c = a.ctx;
  const s = c.createBufferSource();
  s.buffer = a.noise;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  env(g, at, vol, 0.001, 0, dur);
  s.connect(f)
    .connect(g)
    .connect(dest || a.bus);
  s.start(at, (at * 7.31) % 0.5);
  s.stop(at + dur + 0.02);
}
function snare(a, at, vol = 0.5) {
  noiseHit(a, at, { vol, type: 'bandpass', freq: 2200, q: 0.7, dur: 0.17 });
  const c = a.ctx;
  const o = osc(c, 'triangle', 200, at, at + 0.1);
  o.frequency.exponentialRampToValueAtTime(140, at + 0.08);
  const g = c.createGain();
  env(g, at, vol * 0.6, 0.001, 0, 0.08);
  o.connect(g).connect(a.bus);
}
function clap(a, at, vol = 0.5) {
  for (let i = 0; i < 3; i++) noiseHit(a, at + i * 0.011, { vol: vol * (i === 2 ? 1 : 0.6), type: 'bandpass', freq: 1500, q: 1.2, dur: i === 2 ? 0.16 : 0.02 });
}
function rim(a, at, vol = 0.35) {
  const c = a.ctx;
  const o = osc(c, 'square', 820, at, at + 0.05);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1700;
  const g = c.createGain();
  env(g, at, vol * 0.5, 0.001, 0, 0.04);
  o.connect(f).connect(g).connect(a.bus);
}
function hat(a, at, vol = 0.18, open = false) {
  noiseHit(a, at, { vol, type: 'highpass', freq: 7500, q: 0.5, dur: open ? 0.22 : 0.035 });
}
function crash(a, at, vol = 0.22) {
  noiseHit(a, at, { vol, type: 'highpass', freq: 4500, q: 0.4, dur: 1.3 });
}
// A tom: a pitched thump (h high, m middle, l low).
function tom(a, at, pitch, vol = 0.7) {
  const c = a.ctx;
  const f0 = pitch === 'h' ? 210 : pitch === 'm' ? 160 : 120;
  const o = osc(c, 'sine', f0, at, at + 0.3);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.62, at + 0.22);
  const g = c.createGain();
  env(g, at, vol, 0.002, 0.01, 0.24);
  o.connect(g).connect(a.bus);
  noiseHit(a, at, { vol: vol * 0.12, type: 'bandpass', freq: f0 * 6, q: 1, dur: 0.04 });
}
function click(a, at, accent) {
  const c = a.ctx;
  const o = osc(c, 'sine', accent ? 1568 : 1046, at, at + 0.06);
  const g = c.createGain();
  env(g, at, accent ? 0.45 : 0.3, 0.001, 0, 0.05);
  o.connect(g).connect(a.bus);
}

// Bass, pads and lead.
function bass(a, at, midi, dur, style) {
  const c = a.ctx;
  const end = at + dur + 0.08;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  const g = c.createGain();
  if (style === 'lofi' || style === 'spooky') {
    const o = osc(c, 'sine', hz(midi), at, end);
    const o2 = osc(c, 'triangle', hz(midi), at, end);
    f.frequency.value = 420;
    const g2 = c.createGain();
    g2.gain.value = 0.4;
    o2.connect(g2).connect(f);
    o.connect(f);
    env(g, at, 0.5, 0.01, dur * 0.6, dur * 0.4 + 0.06);
  } else {
    const o = osc(c, style === 'rock' ? 'sawtooth' : 'square', hz(midi), at, end);
    f.frequency.setValueAtTime(style === 'funk' ? 1900 : 1300, at);
    f.frequency.exponentialRampToValueAtTime(style === 'edm' ? 260 : 380, at + Math.min(0.18, dur));
    f.Q.value = style === 'funk' ? 6 : 2;
    o.connect(f);
    env(g, at, style === 'edm' ? 0.3 : 0.34, 0.004, dur * 0.5, dur * 0.5 + 0.04);
  }
  f.connect(g).connect(a.bus);
}
function pad(a, at, midis, dur, style) {
  const c = a.ctx;
  const end = at + dur + 0.6;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = style === 'spooky' ? 700 : style === 'rock' ? 2200 : style === 'synthwave' ? 1700 : 1100;
  const g = c.createGain();
  const peak = style === 'rock' ? 0.1 : 0.07;
  env(g, at, peak, style === 'rock' ? 0.01 : 0.35, dur - 0.4, 0.6);
  for (const [i, m] of midis.entries()) {
    const o = osc(c, style === 'lofi' ? 'triangle' : 'sawtooth', hz(m), at, end);
    o.detune.value = (i % 2 ? 7 : -7) * (style === 'rock' ? 0.5 : style === 'synthwave' ? 2 : 1);
    o.connect(f);
  }
  f.connect(g);
  g.connect(a.bus);
  if (a.wet && style !== 'rock') g.connect(a.wet);
}
function keys(a, at, midis, dur) {
  // A soft electric piano: sines with a quick bell on top.
  const c = a.ctx;
  for (const m of midis) {
    const o = osc(c, 'sine', hz(m), at, at + dur + 0.4);
    const mod = osc(c, 'sine', hz(m) * 2, at, at + dur + 0.4);
    const mg = c.createGain();
    mg.gain.setValueAtTime(hz(m) * 1.2, at);
    mg.gain.exponentialRampToValueAtTime(1, at + 0.5);
    mod.connect(mg).connect(o.frequency);
    const g = c.createGain();
    env(g, at, 0.06, 0.005, 0, dur + 0.35);
    o.connect(g).connect(a.bus);
    if (a.wet) g.connect(a.wet);
  }
}
function stab(a, at, midis, dur) {
  const c = a.ctx;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(3200, at);
  f.frequency.exponentialRampToValueAtTime(900, at + dur);
  const g = c.createGain();
  env(g, at, 0.09, 0.003, 0, dur);
  for (const m of midis) osc(c, 'square', hz(m), at, at + dur + 0.05).connect(f);
  f.connect(g).connect(a.bus);
}
function bell(a, at, midi, dur, vol = 0.09) {
  const c = a.ctx;
  const o = osc(c, 'sine', hz(midi), at, at + dur + 0.8);
  const mod = osc(c, 'sine', hz(midi) * 3.5, at, at + dur + 0.8);
  const mg = c.createGain();
  mg.gain.setValueAtTime(hz(midi) * 0.8, at);
  mg.gain.exponentialRampToValueAtTime(1, at + 0.9);
  mod.connect(mg).connect(o.frequency);
  const g = c.createGain();
  env(g, at, vol, 0.003, 0, dur + 0.7);
  o.connect(g).connect(a.bus);
  if (a.wet) g.connect(a.wet);
}
function arp(a, at, midi, dur) {
  const c = a.ctx;
  const o = osc(c, 'square', hz(midi), at, at + dur + 0.05);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(2600, at);
  f.frequency.exponentialRampToValueAtTime(700, at + dur);
  const g = c.createGain();
  env(g, at, 0.05, 0.002, 0, dur);
  o.connect(f).connect(g).connect(a.bus);
}
// ---------- 3.8: the new styles' sounds ----------
// The loud ones (breakcore): a punchy kick with a click, through the drive
// (hardcore: a longer, booming one); a bright snare with a body (ghost
// notes are just quieter hits); short crushed hats; a wide, growling bass
// (two saws a little apart); crushed chord stabs; stutters.
function bcKick(a, at, vol, hard) {
  const c = a.ctx;
  const len = hard ? 0.32 : 0.2;
  const o = osc(c, 'sine', hard ? 170 : 210, at, at + len + 0.02);
  o.frequency.exponentialRampToValueAtTime(hard ? 48 : 52, at + (hard ? 0.16 : 0.07));
  const g = c.createGain();
  env(g, at, vol, 0.001, hard ? 0.08 : 0.02, len);
  o.connect(g).connect(a.fx?.drive || a.bus);
  const k = osc(c, 'square', 1400, at, at + 0.012);
  const kg = c.createGain();
  env(kg, at, vol * 0.18, 0.0005, 0, 0.01);
  k.connect(kg).connect(a.bus);
}
function bcSnare(a, at, vol) {
  noiseHit(a, at, { vol: vol * 0.9, type: 'bandpass', freq: 2600, q: 0.6, dur: vol < 0.3 ? 0.06 : 0.14, dest: a.fx?.crush });
  if (vol < 0.3) return;
  const c = a.ctx;
  const o = osc(c, 'triangle', 240, at, at + 0.09);
  o.frequency.exponentialRampToValueAtTime(170, at + 0.07);
  const g = c.createGain();
  env(g, at, vol * 0.7, 0.001, 0, 0.07);
  o.connect(g).connect(a.fx?.drive || a.bus);
}
function reese(a, at, midi, dur) {
  const c = a.ctx;
  const end = at + dur + 0.06;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(1400, at);
  f.frequency.exponentialRampToValueAtTime(380, at + Math.min(0.25, dur));
  f.Q.value = 3;
  const g = c.createGain();
  env(g, at, 0.3, 0.004, dur * 0.7, dur * 0.3 + 0.04);
  for (const d of [-14, 14]) {
    const o = osc(c, 'sawtooth', hz(midi), at, end);
    o.detune.value = d;
    o.connect(f);
  }
  f.connect(g).connect(a.fx?.drive || a.bus);
}
function crushStab(a, at, midis, dur) {
  const c = a.ctx;
  const g = c.createGain();
  env(g, at, 0.07, 0.002, 0, dur);
  for (const m of midis.slice(0, 3)) osc(c, 'square', hz(m + 12), at, at + dur + 0.03).connect(g);
  g.connect(a.fx?.crush || a.bus);
}
function glitchBlip(a, at, midi, dur, vol) {
  const c = a.ctx;
  const o = osc(c, 'square', hz(midi), at, at + dur + 0.01);
  const g = c.createGain();
  env(g, at, 0.12 * vol, 0.001, dur * 0.6, dur * 0.3);
  o.connect(g).connect(a.fx?.crush || a.bus);
}
// Chiptune: an 8-bit game's sounds: a triangle bass, a pulse arpeggio,
// noise drums and a kick that drops in pitch.
function chipKick(a, at, vol) {
  const c = a.ctx;
  const o = osc(c, 'triangle', 260, at, at + 0.12);
  o.frequency.exponentialRampToValueAtTime(50, at + 0.09);
  const g = c.createGain();
  env(g, at, vol, 0.001, 0.02, 0.08);
  o.connect(g).connect(a.fx?.drive || a.bus);
}
function chipNoise(a, at, vol, dur, freq) {
  noiseHit(a, at, { vol, type: 'highpass', freq, q: 0.3, dur, dest: a.fx?.crush });
}
function chipTone(a, at, midi, dur, vol, wave) {
  const c = a.ctx;
  const o = c.createOscillator();
  if (wave === 'pulse') o.setPeriodicWave(pulseWave(a));
  else o.type = wave;
  o.frequency.setValueAtTime(hz(midi), at);
  o.start(at);
  o.stop(at + dur + 0.03);
  const g = c.createGain();
  env(g, at, vol, 0.002, dur * 0.7, dur * 0.3);
  o.connect(g).connect(a.fx?.crush || a.bus);
}
// Synthwave: a plucked saw bass, a big snare with a long room.
function synthBass(a, at, midi, dur) {
  const c = a.ctx;
  const o = osc(c, 'sawtooth', hz(midi), at, at + dur + 0.05);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(1500, at);
  f.frequency.exponentialRampToValueAtTime(260, at + Math.min(0.2, dur));
  f.Q.value = 4;
  const g = c.createGain();
  env(g, at, 0.3, 0.003, dur * 0.4, dur * 0.6);
  o.connect(f).connect(g).connect(a.bus);
}
function bigSnare(a, at, vol) {
  noiseHit(a, at, { vol: vol * 0.8, type: 'bandpass', freq: 1800, q: 0.5, dur: 0.32, dest: a.wet || a.bus });
  snare(a, at, vol * 0.7);
}

// A singing voice. voice: 'pet' (a round, flute-like voice), 'rival' (a
// reedy one) or 'bot' (Trotbot: buzzy, with a robot wobble).
function sing(a, at, midi, dur, voice, dest, style) {
  const c = a.ctx;
  const end = at + dur + 0.12;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  const g = c.createGain();
  const oscs = [];
  if (style === 'chip' && voice !== 'bot') {
    // 3.8: in an 8-bit song the singers are 8-bit too (yours a thin pulse,
    // the rival a square), with a quick, game-like vibrato.
    const o = c.createOscillator();
    if (voice === 'pet') o.setPeriodicWave(pulseWave(a));
    else o.type = 'square';
    o.frequency.setValueAtTime(hz(midi), at);
    o.start(at);
    o.stop(end);
    oscs.push(o);
    f.frequency.value = 6000;
    env(g, at, voice === 'pet' ? 0.11 : 0.075, 0.004, dur * 0.85, 0.05);
  } else if (style === 'breakcore' && voice !== 'bot') {
    // 3.8: a gritty synth lead (it goes through the song's drive).
    oscs.push(osc(c, 'sawtooth', hz(midi), at, end), osc(c, voice === 'pet' ? 'square' : 'sawtooth', hz(midi) * 1.004, at, end));
    f.frequency.setValueAtTime(voice === 'pet' ? 3200 : 2400, at);
    f.frequency.setTargetAtTime(voice === 'pet' ? 2200 : 1600, at + 0.04, 0.08);
    f.Q.value = 2;
    env(g, at, voice === 'pet' ? 0.11 : 0.09, 0.005, dur * 0.85, 0.06);
  } else if (voice === 'bot') {
    oscs.push(osc(c, 'square', hz(midi), at, end), osc(c, 'square', hz(midi) * 1.003, at, end));
    f.frequency.value = 2400;
    f.Q.value = 4;
    env(g, at, 0.085, 0.006, dur * 0.85, 0.06);
  } else if (voice === 'rival') {
    oscs.push(osc(c, 'sawtooth', hz(midi), at, end), osc(c, 'triangle', hz(midi) * 2, at, end));
    f.frequency.setValueAtTime(900, at);
    f.frequency.linearRampToValueAtTime(2200, at + 0.05);
    f.frequency.setTargetAtTime(1300, at + 0.06, 0.1);
    env(g, at, 0.11, 0.012, dur * 0.8, 0.09);
  } else {
    oscs.push(osc(c, 'triangle', hz(midi), at, end), osc(c, 'sine', hz(midi) * 2, at, end), osc(c, 'square', hz(midi), at, end));
    f.frequency.value = 2000;
    env(g, at, 0.16, 0.015, dur * 0.8, 0.1);
  }
  // A little vibrato on long notes (Trotbot's is fast and robotic).
  if (dur > 0.28) {
    const lfo = osc(c, voice === 'bot' ? 'square' : 'sine', voice === 'bot' ? 12 : 5.5, at + 0.12, end);
    const lg = c.createGain();
    lg.gain.setValueAtTime(0, at);
    lg.gain.linearRampToValueAtTime(voice === 'bot' ? 18 : 14, at + 0.3);
    lfo.connect(lg);
    for (const o of oscs) lg.connect(o.detune);
  }
  const mix = style === 'breakcore' ? [1, 0.7] : [1, 0.18, 0.12];
  oscs.forEach((o, i) => {
    if (i === 0) return o.connect(f);
    const gg = c.createGain();
    gg.gain.value = voice === 'bot' ? 0.9 : mix[i];
    o.connect(gg).connect(f);
  });
  f.connect(g).connect(dest);
}

// The 3.8 styles' band: a band event to its sound (play(audioTime)), or
// null for the usual one.
const NEW_STYLES = {
  breakcore: (a, e, v, len, hard) => {
    if (e.part === 'kick') return (x) => bcKick(a, x, 0.8 * v, hard);
    if (e.part === 'snare') return (x) => bcSnare(a, x, 0.5 * v);
    if (e.part === 'hat') return (x) => noiseHit(a, x, { vol: 0.12 * v, type: 'highpass', freq: 8500, q: 0.4, dur: 0.025, dest: a.fx?.crush });
    if (e.part === 'bass') return (x) => reese(a, x, e.midi, len * 0.92);
    if (e.part === 'chord' && e.kind === 'crush') return (x) => crushStab(a, x, e.midis, len);
    if (e.part === 'chord') return (x) => pad(a, x, e.midis, len, 'spooky');
    if (e.part === 'glitch') return (x) => glitchBlip(a, x, e.midi, len, v);
    return null;
  },
  chip: (a, e, v, len) => {
    if (e.part === 'kick') return (x) => chipKick(a, x, 0.6 * v);
    if (e.part === 'snare') return (x) => chipNoise(a, x, 0.3 * v, 0.09, 1200);
    if (e.part === 'hat') return (x) => chipNoise(a, x, 0.09 * v, 0.02, 7000);
    if (e.part === 'open') return (x) => chipNoise(a, x, 0.07 * v, 0.12, 6000);
    if (e.part === 'crash') return (x) => chipNoise(a, x, 0.12 * v, 0.6, 4000);
    if (e.part === 'tom') return (x) => chipTone(a, x, e.pitch === 'h' ? 57 : e.pitch === 'm' ? 52 : 47, 0.12, 0.3, 'triangle');
    if (e.part === 'bass') return (x) => chipTone(a, x, e.midi + 12, len * 0.85, 0.28, 'triangle');
    if (e.part === 'arp') return (x) => chipTone(a, x, e.midi, len * 0.9, 0.045, 'pulse');
    return null;
  },
  synthwave: (a, e, v, len) => {
    if (e.part === 'snare') return (x) => bigSnare(a, x, 0.5 * v);
    if (e.part === 'bass') return (x) => synthBass(a, x, e.midi, len * 0.9);
    if (e.part === 'chord') return (x) => pad(a, x, e.midis, len, 'synthwave');
    if (e.part === 'arp') return (x) => arp(a, x, e.midi, len * 0.8);
    return null;
  },
};

// ---------- a song to a list of sounds ----------
// [{ t (seconds from the first beat, at the speed played), play(audioTime) }], in order.
// sps: seconds a step; offset: where the song starts (an Infinite part's
// place in the endless song); voice: the notes to sing (the melody when
// left out).
function buildEvents(a, song, voices, { sps, offset = 0, countIn = true, finish = true, voice = null }) {
  const ev = [];
  const at = (step) => offset + step * sps;
  const push = (t, play) => ev.push({ t, play });
  const style = song.style;
  const { melody, steps } = layoutOf(song);
  const stepsPerBeat = STEPS_PER_BEAT;
  // Count-in: four clicks before the first beat.
  if (countIn) for (let b = 0; b < COUNT_IN_BEATS; b++) push(at((b - COUNT_IN_BEATS) * stepsPerBeat), (x) => click(a, x, b === 0));
  // The band: plain data (shared/petjam.js bandOf), under the singers.
  const drumVol = style === 'lofi' ? 0.7 : style === 'spooky' ? 0.6 : 0.9;
  const hatVol = style === 'lofi' || style === 'spooky' ? 0.112 : 0.16;
  const hard = song.flavor === 'hardcore';
  for (const e of bandOf(song)) {
    const t = at(e.step);
    const v = e.v ?? 1;
    const len = (e.len || 1) * sps;
    const own = NEW_STYLES[style]?.(a, e, v, len, hard);
    if (own) push(t, own);
    else if (e.part === 'kick') push(t, (x) => kick(a, x, drumVol * v));
    else if (e.part === 'snare')
      push(t, (x) => (style === 'edm' ? (v < 1 ? snare(a, x, 0.45 * v) : clap(a, x, 0.45)) : style === 'spooky' ? rim(a, x, 0.35 * v) : style === 'lofi' ? snare(a, x, 0.3 * v) : snare(a, x, 0.5 * v)));
    else if (e.part === 'hat') push(t, (x) => hat(a, x, hatVol * v));
    else if (e.part === 'open') push(t, (x) => hat(a, x, 0.1 * v, true));
    else if (e.part === 'crash') push(t, (x) => crash(a, x, 0.18 * v));
    else if (e.part === 'tom') push(t, (x) => tom(a, x, e.pitch, style === 'lofi' || style === 'spooky' ? 0.55 : 0.75));
    else if (e.part === 'bass') push(t, (x) => bass(a, x, e.midi, len * 0.92, style));
    else if (e.part === 'chord') {
      if (e.kind === 'keys') push(t, (x) => keys(a, x, e.midis, len));
      else if (e.kind === 'stab') push(t, (x) => stab(a, x, e.midis, len));
      else push(t, (x) => pad(a, x, e.midis, len, e.kind === 'power' ? 'rock' : style));
    } else if (e.part === 'bell') push(t, (x) => bell(a, x, e.midi, len, 0.08 * v));
    else if (e.part === 'arp') push(t, (x) => arp(a, x, e.midi, len));
  }
  // The voices.
  for (const n of voice || melody) {
    const dest = n.who === 'p' ? a.pBus : a.rBus;
    const voice = n.who === 'p' ? voices.you || 'pet' : voices.rival || 'rival';
    const dur = n.len * sps * 0.9;
    const m = n.midi + (voice === 'bot' ? -12 : 0);
    push(at(n.step), (x) => sing(a, x, m, dur, voice, dest, style));
  }
  // The big finish.
  const endT = at(steps);
  if (finish) {
    push(endT, (x) => {
      kick(a, x, 0.9);
      if (style !== 'lofi' && style !== 'spooky') crash(a, x, 0.2);
      pad(a, x, [degreeToMidi(song, 1, -1), degreeToMidi(song, 3, -1), degreeToMidi(song, 5, -1), degreeToMidi(song, 8, -1)], 1.4, style === 'rock' ? 'rock' : 'edm');
    });
  }
  ev.sort((x, y) => x.t - y.t);
  return ev;
}

// When a phone can't make sound right now: the same clock, kept by
// performance.now(), and no sounds. The game plays the same, just quiet.
export class SilentClock {
  constructor() {
    this.silent = true;
    this.startAt = null;
    this.pausedAt = null;
  }
  unlock() {
    return Promise.resolve();
  }
  get running() {
    return this.pausedAt == null;
  }
  startEndless(track) {
    track.upTo(0);
    this.start(track.parts[0].song);
  }
  startBuffer(buffer, { rate = 1, bpm = 120 } = {}) {
    this.start({ bpm }, { rate });
  }
  start(song, { rate = 1 } = {}) {
    const sps = 60 / (song.bpm * rate * STEPS_PER_BEAT);
    this.startAt = performance.now() / 1000 + 0.12 + COUNT_IN_BEATS * STEPS_PER_BEAT * sps;
    this.pausedAt = null;
  }
  songTime(perfNow = performance.now()) {
    if (this.startAt == null) return -Infinity;
    return (this.pausedAt ?? perfNow / 1000) - this.startAt;
  }
  timeOf(perfStamp) {
    return this.songTime(perfStamp);
  }
  pause() {
    if (this.pausedAt == null) this.pausedAt = performance.now() / 1000;
    return Promise.resolve();
  }
  resume() {
    if (this.pausedAt != null) {
      this.startAt += performance.now() / 1000 - this.pausedAt;
      this.pausedAt = null;
    }
    return Promise.resolve();
  }
  metronome(bpm = 100) {
    this.startAt = performance.now() / 1000 + 0.4;
    this.pausedAt = null;
    return 60 / bpm;
  }
  setVolumes() {}
  hit() {}
  miss() {}
  stopMusic() {}
  close() {}
}
