// Season Wrapped's effects: bursts of confetti, coins falling, Arcade pixels
// and emoji rain on one canvas over the story, and little sounds made right
// here in code (no files), played in the same mix as the music (music.js).
// None of the canvas effects run with Reduce Motion or Animations off (the
// story asks `calm` first).
import { music } from './music.js';

const COLORS = ['#ff4d6d', '#ffb703', '#06d6a0', '#4cc9f0', '#7b61ff', '#f72585', '#ffd166'];
const PIXEL = ['#00f5d4', '#f15bb5', '#fee440', '#9b5de5', '#00bbf9'];

// One canvas, sized to the screen, and a list of pieces it draws each frame.
export function makeFx(canvas) {
  const ctx = canvas.getContext('2d');
  let parts = [];
  let raf = 0;
  let w = 0;
  let h = 0;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();
  const onResize = () => size();
  window.addEventListener('resize', onResize);
  let last = 0;
  const frame = (now) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    ctx.clearRect(0, 0, w, h);
    parts = parts.filter((p) => p.life > 0 && p.y < h + 60 && p.y > -400);
    for (const p of parts) {
      p.vy += p.g * dt;
      p.vx *= p.drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += p.spin * dt;
      p.life -= dt;
      const fade = Math.min(1, p.life / 0.5);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      if (p.kind === 'emoji') {
        ctx.font = `${p.s}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.e, 0, 0);
      } else if (p.kind === 'coin') {
        const squash = Math.abs(Math.cos(p.r * 2));
        ctx.scale(Math.max(0.15, squash), 1);
        ctx.fillStyle = '#f5b400';
        ctx.beginPath();
        ctx.arc(0, 0, p.s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe37a';
        ctx.beginPath();
        ctx.arc(-p.s * 0.2, -p.s * 0.2, p.s * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#b07800';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, p.s - 1, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'pixel') {
        ctx.rotate(-p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
      } else if (p.kind === 'round') {
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(0, 0, p.s / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      }
      ctx.restore();
    }
    raf = parts.length ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  };
  const go = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  return {
    // Confetti from a point (the middle of the screen by default).
    burst({ x = w / 2, y = h * 0.42, n = 70, power = 520 } = {}) {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, Math.PI * 2);
        const v = rnd(power * 0.35, power);
        parts.push({ kind: i % 3 ? 'rect' : 'round', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 220, g: 900, drag: 0.985, r: rnd(0, 6), spin: rnd(-9, 9), s: rnd(7, 13), c: COLORS[i % COLORS.length], life: rnd(1.6, 2.6) });
      }
      go();
    },
    // Confetti falling from the top, side to side.
    shower(n = 90) {
      for (let i = 0; i < n; i++) parts.push({ kind: 'rect', x: rnd(0, w), y: rnd(-h * 0.6, -10), vx: rnd(-40, 40), vy: rnd(120, 260), g: 60, drag: 1, r: rnd(0, 6), spin: rnd(-6, 6), s: rnd(7, 12), c: COLORS[i % COLORS.length], life: 5 });
      go();
    },
    coins(n = 40) {
      for (let i = 0; i < n; i++) parts.push({ kind: 'coin', x: rnd(16, w - 16), y: rnd(-h * 0.8, -20), vx: rnd(-20, 20), vy: rnd(80, 200), g: 520, drag: 1, r: rnd(0, 6), spin: rnd(2, 6), s: rnd(9, 15), life: 4 });
      go();
    },
    pixels(n = 60) {
      for (let i = 0; i < n; i++) parts.push({ kind: 'pixel', x: rnd(0, w), y: rnd(h * 0.6, h + 20), vx: rnd(-15, 15), vy: rnd(-260, -120), g: 0, drag: 1, r: 0, spin: 0, s: [6, 8, 10][i % 3], c: PIXEL[i % PIXEL.length], life: rnd(1.5, 3.5) });
      go();
    },
    emoji(e, n = 26) {
      for (let i = 0; i < n; i++) parts.push({ kind: 'emoji', e, x: rnd(20, w - 20), y: rnd(-h * 0.9, -30), vx: rnd(-30, 30), vy: rnd(140, 280), g: 240, drag: 1, r: rnd(-0.4, 0.4), spin: rnd(-1.5, 1.5), s: rnd(26, 44), life: 5 });
      go();
    },
    hearts(x, y) {
      for (let i = 0; i < 8; i++) parts.push({ kind: 'emoji', e: i % 2 ? '💖' : '💛', x: x + rnd(-20, 20), y, vx: rnd(-80, 80), vy: rnd(-380, -220), g: 300, drag: 0.99, r: 0, spin: rnd(-1, 1), s: rnd(20, 30), life: 1.6 });
      go();
    },
    clear() {
      parts = [];
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      parts = [];
      window.removeEventListener('resize', onResize);
    },
  };
}

// ---------- sounds (made in code, in the same mix as the music) ----------
// play(name, k): a little sound; k (0–1 or a note) for the ones that change
// pitch. Quiet while the music is muted, paused or not playing (music.js).
let noiseBuf = null;
function tone(c, out, { f = 440, to = f, t = 0, d = 0.12, type = 'sine', v = 0.08 }) {
  const o = c.createOscillator();
  const g = c.createGain();
  const at = c.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, at + d);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + d + 0.02);
}
function hiss(c, out, { t = 0, d = 0.1, f = 3000, to = f, type = 'bandpass', v = 0.15, q = 1 }) {
  if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const at = c.currentTime + t;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const fl = c.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, at);
  if (to !== f) fl.frequency.exponentialRampToValueAtTime(to, at + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  src.connect(fl).connect(g).connect(out);
  src.start(at);
  src.stop(at + d + 0.05);
}
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
const k01 = (k) => Math.max(0, Math.min(1, Number(k) || 0));
const SOUNDS = {
  tick: (c, o) => tone(c, o, { f: 880, d: 0.05, type: 'triangle', v: 0.04 }),
  back: (c, o) => tone(c, o, { f: 660, to: 520, d: 0.08, type: 'triangle', v: 0.04 }),
  pop: (c, o) => tone(c, o, { f: 300, to: 900, d: 0.12, type: 'sine', v: 0.1 }),
  chime: (c, o) => [523, 659, 784, 1047].forEach((f, i) => tone(c, o, { f, t: i * 0.07, d: 0.35, type: 'sine', v: 0.07 })),
  coin: (c, o) => {
    tone(c, o, { f: 988, d: 0.08, type: 'square', v: 0.035 });
    tone(c, o, { f: 1319, t: 0.08, d: 0.25, type: 'square', v: 0.035 });
  },
  blip: (c, o) => [392, 523, 659].forEach((f, i) => tone(c, o, { f, t: i * 0.06, d: 0.07, type: 'square', v: 0.03 })),
  wrong: (c, o) => tone(c, o, { f: 220, to: 160, d: 0.22, type: 'sawtooth', v: 0.035 }),
  whoosh: (c, o) => hiss(c, o, { d: 0.3, f: 400, to: 4000, v: 0.12 }),
  flip: (c, o) => [0, 0.05, 0.1, 0.15].forEach((t) => tone(c, o, { f: 1400, t, d: 0.03, type: 'square', v: 0.02 })),
  // Rising with k: charging, lighting days, stacking.
  rise: (c, o, k) => tone(c, o, { f: 260 + k01(k) * 900, d: 0.07, type: 'triangle', v: 0.06 }),
  // A note (MIDI number): the bars play a little tune.
  note: (c, o, m) => tone(c, o, { f: midi(Number(m) || 72), d: 0.3, type: 'triangle', v: 0.08 }),
  thunk: (c, o, k) => {
    tone(c, o, { f: 220 + k01(k) * 160, to: 90, d: 0.12, type: 'sine', v: 0.16 });
    hiss(c, o, { d: 0.05, f: 900, v: 0.06 });
  },
  rip: (c, o) => hiss(c, o, { d: 0.28, f: 900, to: 5000, v: 0.22, q: 3 }),
  scratch: (c, o) => hiss(c, o, { d: 0.06, f: 5000, type: 'highpass', v: 0.06 }),
  ping: (c, o) => tone(c, o, { f: 1500, to: 1400, d: 0.6, type: 'sine', v: 0.06 }),
  clack: (c, o) => {
    tone(c, o, { f: 140, to: 70, d: 0.12, type: 'square', v: 0.06 });
    hiss(c, o, { d: 0.04, f: 2500, v: 0.08 });
  },
  five: (c, o) => {
    hiss(c, o, { d: 0.12, f: 1500, v: 0.3, q: 0.8 });
    tone(c, o, { f: 500, to: 1100, t: 0.05, d: 0.18, type: 'sine', v: 0.08 });
  },
  munch: (c, o) => [0, 0.12, 0.24].forEach((t) => hiss(c, o, { t, d: 0.07, f: 700, v: 0.16 })),
  snap: (c, o, k) => {
    tone(c, o, { f: 500 + k01(k) * 500, to: 1400 + k01(k) * 500, d: 0.1, type: 'square', v: 0.04 });
    tone(c, o, { f: 1800, t: 0.06, d: 0.08, type: 'sine', v: 0.05 });
  },
  cheer: (c, o) => {
    hiss(c, o, { d: 0.9, f: 1200, to: 2200, v: 0.1, q: 0.5 });
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(c, o, { f, t: i * 0.06, d: 0.4, type: 'triangle', v: 0.06 }));
  },
  power: (c, o) => {
    [0, 4, 7, 12].forEach((n, i) => tone(c, o, { f: midi(50 + n), to: midi(62 + n), d: 0.9, t: i * 0.04, type: 'sawtooth', v: 0.035 }));
    [74, 78, 81, 86].forEach((m, i) => tone(c, o, { f: midi(m), t: 0.7 + i * 0.08, d: 0.6, type: 'sine', v: 0.08 }));
    hiss(c, o, { t: 0.7, d: 1.2, f: 5000, type: 'highpass', v: 0.12 });
  },
  vroom: (c, o, k) => tone(c, o, { f: 70 + k01(k) * 60, to: 110 + k01(k) * 80, d: 0.18, type: 'sawtooth', v: 0.035 }),
};
export function play(name, k) {
  const s = SOUNDS[name];
  if (!s) return;
  try {
    const m = music.sfx();
    if (m) s(m.ctx, m.out, k);
  } catch {
    /* no sound here */
  }
}
