// Pet Jam's pictures (3.4), drawn on canvases: the five stages (each in a
// few layers that slide a little for depth, with lights that pulse to the
// beat), the notes in each skin, and the lanes. Anything that doesn't change
// every frame is drawn once into an offscreen canvas, so a frame is mostly a
// handful of image copies (smooth on an older iPhone).

const TAU = Math.PI * 2;

export function offscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

// A little seeded random, so the crowd and the stars sit in the same places every time.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rr(ctx, x, y, w, h, r) {
  const q = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

// ---------- colors ----------
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mix(hex, to, amt) {
  const a = hexRgb(hex);
  const b = hexRgb(to);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * amt));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
export function rgba(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

// ---------- the lanes' layout ----------
// Where everything goes for a w × h screen: { you, rival, hitY, dir, size,
// pxPerSec, lead, floorY, charSize, healthY }. you/rival: { x: [lane centers],
// w: lane width, scale }. dir: 1 when notes rise to the hit line (upscroll),
// −1 when they fall (downscroll).
export function layoutOf(w, h, s, { top = 0, bottom = 0 } = {}) {
  const narrow = w < 600;
  const margin = 8;
  const usable = Math.min(w, 1180) - margin * 2;
  let you;
  let rival = null;
  if (s.middlescroll) {
    const lw = Math.min(104, usable / 4.4);
    const x0 = w / 2 - lw * 2;
    you = { w: lw, x: [0, 1, 2, 3].map((i) => x0 + lw * (i + 0.5)), scale: 1 };
  } else {
    const rs = narrow ? 0.74 : 1; // the rival's lanes are a bit smaller on a phone
    const gap = narrow ? 14 : Math.min(140, usable * 0.12);
    const lw = Math.min(96, (usable - gap) / (4 * (1 + rs)));
    const total = lw * 4 * (1 + rs) + gap;
    const x0 = w / 2 - total / 2;
    const rw = lw * rs;
    rival = { w: rw, x: [0, 1, 2, 3].map((i) => x0 + rw * (i + 0.5)), scale: rs };
    const y0 = x0 + rw * 4 + gap;
    you = { w: lw, x: [0, 1, 2, 3].map((i) => y0 + lw * (i + 0.5)), scale: 1 };
  }
  const size = Math.min(you.w * 1.06, you.w * 0.86 * s.noteSize);
  const dir = s.downscroll ? -1 : 1;
  const edge = 64 + size / 2;
  const hitY = dir > 0 ? top + edge : h - bottom - edge - 18;
  const pxPerSec = s.speed * Math.max(420, h) * 0.3;
  const lead = (dir > 0 ? h - hitY : hitY) / pxPerSec + 0.2;
  const charSize = Math.round(Math.max(96, Math.min(w * 0.34, h * 0.26, 300)));
  // Downscroll: the targets are at the bottom, so the singers stand higher up
  // (on a stage floor in the middle) instead of under the targets.
  const floorY = dir > 0 ? h - bottom - 58 : Math.round(Math.min(h - bottom - edge * 2 - 40, h * 0.66));
  return { you, rival, hitY, dir, size, pxPerSec, lead, floorY, charSize, w, h };
}

// ---------- note shapes ----------
function pawPath(ctx, r, lane) {
  ctx.save();
  ctx.rotate([-0.32, -0.11, 0.11, 0.32][lane]);
  ctx.beginPath();
  // The big pad: a soft rounded triangle.
  const py = r * 0.3;
  ctx.moveTo(0, py - r * 0.42);
  ctx.bezierCurveTo(r * 0.34, py - r * 0.42, r * 0.66, py + r * 0.08, r * 0.6, py + r * 0.34);
  ctx.bezierCurveTo(r * 0.54, py + r * 0.62, r * 0.18, py + r * 0.5, 0, py + r * 0.5);
  ctx.bezierCurveTo(-r * 0.18, py + r * 0.5, -r * 0.54, py + r * 0.62, -r * 0.6, py + r * 0.34);
  ctx.bezierCurveTo(-r * 0.66, py + r * 0.08, -r * 0.34, py - r * 0.42, 0, py - r * 0.42);
  ctx.closePath();
  // Four toe beans.
  for (const [x, y, q] of [
    [-0.66, -0.2, 0.23],
    [-0.25, -0.58, 0.25],
    [0.25, -0.58, 0.25],
    [0.66, -0.2, 0.23],
  ]) {
    ctx.moveTo(x * r + q * r, y * r);
    ctx.ellipse(x * r, y * r, q * r, q * r * 1.18, x * 0.5, 0, TAU);
  }
  ctx.restore();
}
function gearPath(ctx, r) {
  const teeth = 8;
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i / (teeth * 2)) * TAU - Math.PI / 2;
    const rr2 = i % 2 ? r * 0.76 : r;
    const half = (TAU / (teeth * 2)) * (i % 2 ? 0.5 : 0.36);
    ctx.lineTo(Math.cos(a0 - half) * rr2, Math.sin(a0 - half) * rr2);
    ctx.lineTo(Math.cos(a0 + half) * rr2, Math.sin(a0 + half) * rr2);
  }
  ctx.closePath();
  ctx.moveTo(r * 0.3, 0);
  ctx.arc(0, 0, r * 0.3, 0, TAU, true);
}
const GEM_SIDES = [4, 5, 6, 8];
function polyPath(ctx, r, sides, rot) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * TAU;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
}
function gemRot(sides) {
  return sides === 4 ? -Math.PI / 2 : sides === 5 ? -Math.PI / 2 : sides === 6 ? 0 : Math.PI / 8;
}
function shapePath(ctx, skin, r, lane) {
  if (skin === 'paws') pawPath(ctx, r, lane);
  else if (skin === 'gears') gearPath(ctx, r);
  else if (skin === 'gems') polyPath(ctx, r * (lane === 0 ? 1.06 : 1), GEM_SIDES[lane], gemRot(GEM_SIDES[lane]));
  else if (skin === 'bolts') {
    polyPath(ctx, r, 6, Math.PI / 6);
    ctx.moveTo(r * 0.36, 0);
    ctx.arc(0, 0, r * 0.36, 0, TAU, true);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, TAU);
  }
}

// One lane's pictures: { note, receptor, lit, glow, px } (px: the drawn
// size in CSS pixels; each canvas is px × 1.6 square at the screen's sharpness).
function laneSprites(skin, color, lane, px, dpr, light) {
  const box = px * 1.6;
  const make = () => {
    const c = offscreen(box * dpr, box * dpr);
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    x.translate(box / 2, box / 2);
    return [c, x];
  };
  const r = px / 2;
  const dark = mix(color, '#000000', 0.42);
  // The note: color, a darker edge, a shine.
  const [note, n] = make();
  if (!light) {
    n.shadowColor = rgba(color, 0.55);
    n.shadowBlur = r * 0.35;
  }
  shapePath(n, skin, r, lane);
  const grad = n.createLinearGradient(0, -r, 0, r);
  grad.addColorStop(0, mix(color, '#ffffff', 0.28));
  grad.addColorStop(1, mix(color, '#000000', 0.12));
  n.fillStyle = grad;
  n.fill('evenodd');
  n.shadowBlur = 0;
  n.lineWidth = Math.max(1.5, r * 0.1);
  n.strokeStyle = dark;
  n.stroke();
  extras(n, skin, r, lane, color);
  // The target on the hit line: an outline you can see on any stage.
  const [rec, q] = make();
  shapePath(q, skin, r * 0.96, lane);
  q.fillStyle = 'rgba(12,16,28,0.38)';
  q.fill('evenodd');
  q.lineWidth = Math.max(2, r * 0.13);
  q.strokeStyle = rgba(mix(color, '#ffffff', 0.55), 0.85);
  q.stroke();
  // Pressed: filled in, brighter.
  const [lit, l] = make();
  shapePath(l, skin, r * 0.92, lane);
  l.fillStyle = rgba(mix(color, '#ffffff', 0.35), 0.75);
  l.fill('evenodd');
  l.lineWidth = Math.max(2, r * 0.13);
  l.strokeStyle = '#ffffff';
  l.stroke();
  // A soft glow for hits.
  const [glow, g] = make();
  const rg = g.createRadialGradient(0, 0, r * 0.2, 0, 0, box / 2);
  rg.addColorStop(0, rgba(mix(color, '#ffffff', 0.5), 0.95));
  rg.addColorStop(0.4, rgba(color, 0.5));
  rg.addColorStop(1, rgba(color, 0));
  g.fillStyle = rg;
  g.fillRect(-box / 2, -box / 2, box, box);
  return { note, receptor: rec, lit, glow, px, box };
}
function extras(ctx, skin, r, lane, color) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  if (skin === 'paws') {
    ctx.rotate([-0.32, -0.11, 0.11, 0.32][lane]);
    ctx.beginPath();
    ctx.ellipse(-r * 0.18, r * 0.14, r * 0.16, r * 0.07, -0.5, 0, TAU);
    ctx.fill();
  } else if (skin === 'gems') {
    const sides = GEM_SIDES[lane];
    const rot = gemRot(sides);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    polyPath(ctx, r * 0.5, sides, rot);
    ctx.fillStyle = rgba(mix(color, '#ffffff', 0.5), 0.55);
    ctx.fill();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
      ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
      ctx.stroke();
    }
  } else if (skin === 'circles') {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = Math.max(1.5, r * 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52, 0, TAU);
    ctx.stroke();
  } else if (skin === 'gears') {
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52, Math.PI * 1.1, Math.PI * 1.6);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.stroke();
  } else if (skin === 'bolts') {
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

export function makeSprites(skin, colors, px, dpr, light) {
  return colors.map((c, lane) => laneSprites(skin, c, lane, px, dpr, light));
}

// A small picture of a skin (settings): draws lane `lane` into a canvas.
export function drawPreview(canvas, skin, color, lane, dpr = 2) {
  const px = canvas.clientWidth || 36;
  const sp = laneSprites(skin, color, lane, px * 0.62, dpr, true);
  canvas.width = px * dpr;
  canvas.height = px * dpr;
  const x = canvas.getContext('2d');
  x.clearRect(0, 0, canvas.width, canvas.height);
  const b = sp.box * dpr;
  x.drawImage(sp.note, (canvas.width - b) / 2, (canvas.height - b) / 2);
}

// ---------- stages ----------
// Each stage is drawn once at a size into layers: back (moves least), mid,
// and a list of lights (drawn every frame, brighter on the beat).
export const STAGE_INFO = {
  bench: { day: true, floor: '#8c8f96' },
  pit: { day: true, floor: '#6f747e' },
  field: { day: true, floor: '#7d8592' },
  night: { day: false, floor: '#1c2233' },
  server: { day: false, floor: '#121826' },
  // 3.8
  glitch: { day: false, floor: '#0c0f18' },
  strobe: { day: false, floor: '#14121c' },
  arcade: { day: false, floor: '#1a1230' },
  drive: { day: false, floor: '#140c2a' },
};
const PAD = 36; // extra width each side, for the sliding

// clear: [top, bottom] rows (CSS pixels) to keep free of anything busy: the
// targets' row, and the bars at the top (Match Day's big screen moves below them).
export function makeStage(kind, w, h, dpr, { dark = false, floorY, clear = [] }) {
  const W = w + PAD * 2;
  const mk = () => {
    const c = offscreen(W * dpr, h * dpr);
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    return [c, x];
  };
  const [back, b] = mk();
  const [mid, m] = mk();
  const lights = [];
  const fy = floorY;
  const R = rng(kind.length * 997 + 31);
  const draw = { bench: benchStage, pit: pitStage, field: fieldStage, night: nightStage, server: serverStage, glitch: glitchStage, strobe: strobeStage, arcade: arcadeStage, drive: driveStage }[kind] || benchStage;
  draw(b, m, W, h, fy, R, lights, clear);
  // Dark mode: the daytime stages at dusk.
  if (dark && STAGE_INFO[kind]?.day) {
    for (const x of [b, m]) {
      x.save();
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = 'rgba(14,20,44,0.36)';
      x.fillRect(0, 0, W, h);
      x.restore();
    }
  }
  // Glow sprites for the lights (one per color).
  const glows = new Map();
  for (const l of lights) {
    const key = `${l.color}|${l.kind || 'glow'}`;
    if (!glows.has(key)) glows.set(key, glowSprite(l.color, l.kind, dpr));
    l.img = glows.get(key);
  }
  // Edges a little darker, so the lanes stand out (on the front layer, so
  // it's one less picture to copy each frame).
  const vg = m.createRadialGradient(W / 2, h * 0.45, Math.min(W, h) * 0.3, W / 2, h * 0.5, Math.max(W, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.38)');
  m.fillStyle = vg;
  m.fillRect(0, 0, W, h);
  return { kind, back, mid, lights, W, h, dpr };
}

function glowSprite(color, kind, dpr) {
  const s = 128;
  const c = offscreen(s * dpr, s * dpr);
  const x = c.getContext('2d');
  x.scale(dpr, dpr);
  if (kind === 'beam') {
    // A light cone, pointing down from the top middle.
    const g = x.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, rgba(color, 0.7));
    g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(s * 0.44, 0);
    x.lineTo(s * 0.56, 0);
    x.lineTo(s, s);
    x.lineTo(0, s);
    x.closePath();
    x.fill();
  } else {
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, rgba(color, 0.9));
    g.addColorStop(0.35, rgba(color, 0.35));
    g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
  }
  return c;
}

// Per frame: the layers (slid by camX), then the lights. beat: beats since
// the song started (fractional), pulse: 1 on a beat, fading to 0.
export function drawStage(ctx, st, w, h, dpr, { camX = 0, pulse = 0, beat = 0, still = false }) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const sx = (f) => Math.round((-PAD + camX * f) * dpr);
  ctx.drawImage(st.back, sx(0.4), 0);
  ctx.drawImage(st.mid, sx(1), 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  const ox = -PAD + camX * 0.7;
  for (const l of st.lights) {
    let a = l.a;
    if (l.pulse) a *= 0.55 + 0.45 * (still ? 0.4 : pulse);
    if (l.blink) {
      // LEDs and bulbs: on or off by the beat, each in its own pattern.
      const on = (Math.floor(beat * (l.rate || 1)) + l.blink) % 3 !== 0;
      a *= on ? 1 : 0.15;
    }
    if (l.flicker && !still) a *= 0.75 + 0.25 * Math.sin(beat * 9.1 + l.flicker) * Math.sin(beat * 3.7);
    // A strobe (3.8): a short, soft flash every other beat (never faster
    // than twice a second, and steady when things shouldn't move).
    if (l.strobe) a *= still ? 0.25 : (beat % 2) < 0.12 ? 1 : 0.06;
    if (a <= 0.01) continue;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(l.img, ox + l.x - l.r, l.y - (l.kind === 'beam' ? 0 : l.r), l.r * 2, l.kind === 'beam' ? l.len : l.r * 2);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// The floor every stage shares: a gradient and a few seams in perspective.
function floor(x, W, h, fy, c1, c2, lines, horizon) {
  const g = x.createLinearGradient(0, fy - 40, 0, h);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  x.fillStyle = g;
  x.fillRect(0, fy - 40, W, h - fy + 40);
  if (!lines) return;
  x.strokeStyle = lines;
  x.lineWidth = 1;
  const vx = W / 2;
  for (let i = -12; i <= 12; i++) {
    x.beginPath();
    x.moveTo(vx + i * 30, fy - 40);
    x.lineTo(vx + i * 160, h);
    x.stroke();
  }
  for (let k = 0; k < 6; k++) {
    const y = fy - 40 + (h - fy + 40) * (k / 6) ** 1.6;
    x.beginPath();
    x.moveTo(0, y);
    x.lineTo(W, y);
    x.stroke();
  }
  if (horizon) {
    x.fillStyle = horizon;
    x.fillRect(0, fy - 41, W, 2);
  }
}

// The lab bench, by day: a sunny window, pegboard, bins and the bench.
function benchStage(b, m, W, h, fy, R, lights) {
  const wall = b.createLinearGradient(0, 0, 0, fy);
  wall.addColorStop(0, '#f6ead6');
  wall.addColorStop(1, '#e4cfae');
  b.fillStyle = wall;
  b.fillRect(0, 0, W, h);
  // Window with sky.
  const wx = W * 0.08;
  const ww = Math.min(W * 0.36, 300);
  const wy = h * 0.08;
  const wh = Math.min(h * 0.3, 260);
  const sky = b.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, '#7cc4ff');
  sky.addColorStop(1, '#d8f0ff');
  b.fillStyle = '#c9b18c';
  rr(b, wx - 8, wy - 8, ww + 16, wh + 16, 6);
  b.fill();
  b.fillStyle = sky;
  b.fillRect(wx, wy, ww, wh);
  b.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 3; i++) {
    const cx = wx + ww * (0.2 + i * 0.3);
    const cy = wy + wh * (0.3 + (i % 2) * 0.25);
    b.beginPath();
    b.arc(cx, cy, 14, 0, TAU);
    b.arc(cx + 14, cy + 3, 11, 0, TAU);
    b.arc(cx - 13, cy + 4, 9, 0, TAU);
    b.fill();
  }
  b.fillStyle = '#c9b18c';
  b.fillRect(wx + ww / 2 - 3, wy, 6, wh);
  b.fillRect(wx, wy + wh / 2 - 3, ww, 6);
  lights.push({ x: wx + ww / 2, y: wy + wh / 2, r: Math.max(ww, wh) * 0.75, color: '#fff2c4', a: 0.35, pulse: false });
  // Pegboard with tools.
  const px = W * 0.52;
  const pw = Math.min(W * 0.4, 360);
  const py = h * 0.1;
  const ph = Math.min(h * 0.34, 300);
  b.fillStyle = '#c99a62';
  rr(b, px, py, pw, ph, 6);
  b.fill();
  b.fillStyle = 'rgba(80,50,20,0.35)';
  for (let y = py + 12; y < py + ph - 6; y += 16) for (let x = px + 12; x < px + pw - 6; x += 16) b.fillRect(x, y, 2.5, 2.5);
  const tools = Math.floor(pw / 46);
  for (let i = 0; i < tools; i++) {
    const tx = px + 24 + i * ((pw - 40) / tools);
    const ty = py + 22 + (i % 2) * 18;
    b.fillStyle = ['#7d8794', '#e0475b', '#3a6fd8', '#f2b82e', '#5d6878'][i % 5];
    if (i % 3 === 0) {
      // Wrench.
      b.fillRect(tx - 3, ty + 10, 6, ph * 0.42);
      b.beginPath();
      b.arc(tx, ty + 8, 10, 0, TAU);
      b.fill();
      b.fillStyle = '#c99a62';
      b.fillRect(tx - 4, ty - 4, 8, 10);
    } else if (i % 3 === 1) {
      // Screwdriver.
      rr(b, tx - 6, ty, 12, ph * 0.2, 5);
      b.fill();
      b.fillStyle = '#9aa4b1';
      b.fillRect(tx - 1.5, ty + ph * 0.2, 3, ph * 0.22);
    } else {
      // Pliers.
      b.fillRect(tx - 7, ty, 5, ph * 0.32);
      b.fillRect(tx + 2, ty, 5, ph * 0.32);
      b.fillStyle = '#7d8794';
      b.fillRect(tx - 5, ty + ph * 0.32, 10, ph * 0.12);
    }
  }
  // Shelf of parts bins.
  const sy = py + ph + 26;
  b.fillStyle = '#9c7446';
  b.fillRect(px - 10, sy + 30, pw + 20, 7);
  for (let i = 0; i < Math.floor(pw / 44); i++) {
    b.fillStyle = ['#3a6fd8', '#ff8a1f', '#f2b82e', '#16a34a'][i % 4];
    rr(b, px + i * 44, sy, 38, 30, 4);
    b.fill();
    b.fillStyle = 'rgba(255,255,255,0.7)';
    b.fillRect(px + i * 44 + 8, sy + 8, 22, 7);
  }
  // A team pennant.
  b.fillStyle = '#14284b';
  b.beginPath();
  b.moveTo(W * 0.1, h * 0.44);
  b.lineTo(W * 0.1 + Math.min(W * 0.32, 230), h * 0.44 + 18);
  b.lineTo(W * 0.1, h * 0.44 + 36);
  b.closePath();
  b.fill();
  b.fillStyle = '#f2b82e';
  b.font = '700 13px system-ui, sans-serif';
  b.fillText('32313', W * 0.1 + 10, h * 0.44 + 23);
  // The floor and the bench.
  floor(m, W, h, fy, '#b4b6bb', '#8a8d93', 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.12)');
  const by = fy - 40 - h * 0.16;
  m.fillStyle = '#6b4a2b';
  m.fillRect(W * 0.04, by + 16, 12, fy - 40 - by - 16);
  m.fillRect(W * 0.96 - 12, by + 16, 12, fy - 40 - by - 16);
  m.fillStyle = 'rgba(60,40,20,0.35)';
  m.fillRect(W * 0.04, by + 16, W * 0.92, h * 0.06);
  const top = m.createLinearGradient(0, by, 0, by + 18);
  top.addColorStop(0, '#d6a66d');
  top.addColorStop(1, '#a8743f');
  m.fillStyle = top;
  rr(m, W * 0.02, by, W * 0.96, 18, 4);
  m.fill();
  // On the bench: a robot chassis, a laptop, a vise.
  const cx = W * 0.44;
  m.fillStyle = '#9aa4b1';
  rr(m, cx, by - 30, 90, 26, 4);
  m.fill();
  m.fillStyle = '#ff8a1f';
  m.fillRect(cx + 6, by - 36, 78, 7);
  m.fillStyle = '#2b2f38';
  for (const k of [0, 1]) {
    m.beginPath();
    m.arc(cx + 14 + k * 62, by - 4, 11, 0, TAU);
    m.fill();
  }
  const lx = W * 0.72;
  m.fillStyle = '#3a3f4b';
  rr(m, lx, by - 46, 70, 44, 4);
  m.fill();
  m.fillStyle = '#7fd2ff';
  m.fillRect(lx + 5, by - 41, 60, 34);
  m.fillStyle = '#2b2f38';
  m.fillRect(lx - 8, by - 3, 86, 4);
  lights.push({ x: lx + 35, y: by - 24, r: 60, color: '#7fd2ff', a: 0.28, pulse: true });
  m.fillStyle = '#5d6878';
  m.fillRect(W * 0.18, by - 22, 40, 22);
  m.fillRect(W * 0.18 + 14, by - 34, 12, 14);
  // Two hanging lamps.
  for (const fx of [0.3, 0.7]) {
    const x0 = W * fx;
    b.strokeStyle = '#3a3f4b';
    b.lineWidth = 2;
    b.beginPath();
    b.moveTo(x0, 0);
    b.lineTo(x0, h * 0.06);
    b.stroke();
    b.fillStyle = '#2f5d4a';
    b.beginPath();
    b.moveTo(x0 - 26, h * 0.06 + 22);
    b.lineTo(x0 - 10, h * 0.06);
    b.lineTo(x0 + 10, h * 0.06);
    b.lineTo(x0 + 26, h * 0.06 + 22);
    b.closePath();
    b.fill();
    lights.push({ x: x0, y: h * 0.06 + 18, r: Math.min(W * 0.28, 220), len: fy - h * 0.06, color: '#ffe3a1', a: 0.22, pulse: true, kind: 'beam' });
    lights.push({ x: x0, y: h * 0.06 + 22, r: 34, color: '#fff4cf', a: 0.9, pulse: true });
  }
}

// The pit: blue drapes, a banner, string lights, the pit table and carts.
function pitStage(b, m, W, h, fy, R, lights) {
  b.fillStyle = '#1b2f5e';
  b.fillRect(0, 0, W, h);
  // Drape folds.
  for (let x = 0; x < W; x += 28) {
    const g = b.createLinearGradient(x, 0, x + 28, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.05)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0.05)');
    b.fillStyle = g;
    b.fillRect(x, 0, 28, fy);
  }
  b.fillStyle = '#9aa4b1';
  b.fillRect(0, h * 0.05, W, 6);
  // The banner.
  const bw = Math.min(W * 0.7, 520);
  const bx = (W - bw) / 2;
  const by = h * 0.11;
  b.fillStyle = '#f2b82e';
  rr(b, bx, by, bw, 64, 8);
  b.fill();
  b.fillStyle = '#14284b';
  rr(b, bx + 6, by + 6, bw - 12, 52, 6);
  b.fill();
  b.fillStyle = '#f2b82e';
  b.font = `800 ${Math.min(30, bw / 13)}px system-ui, sans-serif`;
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  b.fillText('HARRY TROTTERS · 32313', W / 2, by + 33);
  b.textAlign = 'left';
  b.textBaseline = 'alphabetic';
  // String lights: a sagging wire with bulbs.
  const cols = ['#ffc23d', '#4aa3ff', '#ff7d3a', '#2fd3a7'];
  for (const [y0, sag] of [
    [h * 0.04, 26],
    [h * 0.24, 20],
  ]) {
    b.strokeStyle = '#111827';
    b.lineWidth = 1.5;
    const n = Math.ceil(W / 46);
    const at = (i) => [(i / n) * W, y0 + Math.sin((i / n) * Math.PI * 3) ** 2 * sag];
    b.beginPath();
    for (let i = 0; i <= n; i++) {
      const [x, y] = at(i);
      if (i === 0) b.moveTo(x, y);
      else b.lineTo(x, y);
    }
    b.stroke();
    for (let i = 0; i <= n; i++) {
      const [x, y] = at(i);
      const c = cols[i % 4];
      b.fillStyle = c;
      b.beginPath();
      b.arc(x, y + 6, 4, 0, TAU);
      b.fill();
      lights.push({ x, y: y + 6, r: 22, color: c, a: 0.85, blink: i % 3, rate: 1 });
    }
  }
  // Pit table, toolbox, chargers.
  floor(m, W, h, fy, '#5b616c', '#3c4049', 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.2)');
  const ty = fy - 40 - h * 0.14;
  m.fillStyle = '#23262e';
  rr(m, W * 0.03, ty, W * 0.94, 14, 3);
  m.fill();
  m.fillRect(W * 0.06, ty + 14, 8, fy - 40 - ty - 14);
  m.fillRect(W * 0.94 - 8, ty + 14, 8, fy - 40 - ty - 14);
  m.fillStyle = '#d33c3c';
  rr(m, W * 0.1, ty - 46, 96, 46, 5);
  m.fill();
  m.fillStyle = '#a82a2a';
  for (let i = 0; i < 3; i++) m.fillRect(W * 0.1 + 6, ty - 40 + i * 14, 84, 3);
  m.fillStyle = '#9aa4b1';
  m.fillRect(W * 0.1 + 36, ty - 52, 24, 6);
  for (let i = 0; i < 4; i++) {
    const cx = W * 0.6 + i * 34;
    if (cx > W * 0.92) break;
    m.fillStyle = '#2b2f38';
    rr(m, cx, ty - 30, 28, 30, 4);
    m.fill();
    m.fillStyle = '#16a34a';
    m.fillRect(cx + 4, ty - 24, 20, 8);
    lights.push({ x: cx + 14, y: ty - 8, r: 9, color: i % 2 ? '#22e06b' : '#ffb020', a: 0.9, blink: i, rate: 0.5 });
  }
  m.fillStyle = '#9aa4b1';
  rr(m, W * 0.38, ty - 22, 70, 22, 4);
  m.fill();
  m.fillStyle = '#ff8a1f';
  m.fillRect(W * 0.38 + 4, ty - 27, 62, 6);
  lights.push({ x: W * 0.5, y: h * 0.0, r: W * 0.45, len: fy, color: '#bcd4ff', a: 0.18, pulse: true, kind: 'beam' });
}

// The competition field: the crowd, the big screen, the field wall and tiles.
// The big screen hangs at the top, unless the targets (upscroll) or the
// score and health bars are up there: then it hangs lower, under them, and
// a little dimmer, so the targets always sit on the plain dark sky.
function fieldStage(b, m, W, h, fy, R, lights, clear) {
  const g = b.createLinearGradient(0, 0, 0, fy);
  g.addColorStop(0, '#0f1424');
  g.addColorStop(1, '#2a3350');
  b.fillStyle = g;
  b.fillRect(0, 0, W, h);
  // Truss.
  b.strokeStyle = '#59627a';
  b.lineWidth = 2;
  const ty = h * 0.05;
  b.strokeRect(-2, ty, W + 4, 14);
  for (let x = 0; x < W; x += 14) {
    b.beginPath();
    b.moveTo(x, ty);
    b.lineTo(x + 14, ty + 14);
    b.stroke();
  }
  // Stands with the crowd: rows of dots in team shirts.
  const sTop = h * 0.2;
  const sBot = fy - 40 - h * 0.1;
  for (let row = 0; row < 9; row++) {
    const y = sTop + (row / 9) * (sBot - sTop);
    b.fillStyle = row % 2 ? '#1f2740' : '#232c48';
    b.fillRect(0, y, W, (sBot - sTop) / 9 + 1);
    for (let x = 6 + (row % 2) * 7; x < W; x += 14) {
      if (R() < 0.18) continue;
      b.fillStyle = ['#e0475b', '#3b82f6', '#f2b82e', '#e5e7eb', '#16a34a', '#a78bfa'][Math.floor(R() * 6)];
      b.beginPath();
      b.arc(x, y + 6, 4.2, 0, TAU);
      b.fill();
      b.fillStyle = '#e8c39e';
      b.beginPath();
      b.arc(x, y + 1, 2.6, 0, TAU);
      b.fill();
    }
  }
  // The big screen.
  const sw = Math.min(W * 0.46, 340);
  const sx = (W - sw) / 2;
  let sy = h * 0.075;
  const hit = (y) => clear.filter(([top, bottom]) => y - 6 < bottom && y + 68 > top);
  const clash = hit(sy).length > 0;
  for (let i = 0; i < 4 && hit(sy).length; i++) sy = Math.max(...hit(sy).map(([, bottom]) => bottom)) + 14;
  b.save();
  if (clash) b.globalAlpha = 0.6;
  b.fillStyle = '#0b0e16';
  rr(b, sx - 6, sy - 6, sw + 12, 74, 6);
  b.fill();
  const sg = b.createLinearGradient(sx, 0, sx + sw, 0);
  sg.addColorStop(0, '#b3263a');
  sg.addColorStop(0.5, '#1a2140');
  sg.addColorStop(1, '#2050b8');
  b.fillStyle = sg;
  b.fillRect(sx, sy, sw, 62);
  b.fillStyle = '#fff';
  b.font = `800 ${Math.min(26, sw / 11)}px system-ui, sans-serif`;
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  b.fillText('QUALIFICATION 12', W / 2, sy + 31);
  b.textAlign = 'left';
  b.textBaseline = 'alphabetic';
  b.restore();
  lights.push({ x: W / 2, y: sy + 31, r: sw * 0.6, color: '#7da2ff', a: clash ? 0.12 : 0.25, pulse: true });
  // Spotlights from the truss.
  const n = Math.max(3, Math.round(W / 220));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * W;
    b.fillStyle = '#2a2f3d';
    rr(b, x - 9, ty + 12, 18, 16, 3);
    b.fill();
    lights.push({ x, y: ty + 26, r: Math.min(170, W * 0.2), len: fy - ty, color: i % 2 ? '#cfe0ff' : '#fff1c8', a: 0.2, pulse: true, kind: 'beam' });
    lights.push({ x, y: ty + 26, r: 18, color: '#ffffff', a: 0.9, pulse: true });
  }
  // The field wall: clear panels on an aluminum frame.
  floor(m, W, h, fy, '#9aa3b0', '#6b7482', 'rgba(255,255,255,0.12)', null);
  const wy = fy - 40 - h * 0.09;
  m.fillStyle = 'rgba(210,230,255,0.22)';
  m.fillRect(0, wy, W, h * 0.09);
  m.fillStyle = '#c3ccd8';
  m.fillRect(0, wy - 3, W, 5);
  m.fillRect(0, fy - 42, W, 4);
  for (let x = 0; x < W; x += 90) m.fillRect(x, wy, 4, h * 0.09);
  // Alliance tape.
  m.fillStyle = '#e0475b';
  m.fillRect(0, fy - 4, W * 0.5, 5);
  m.fillStyle = '#3b82f6';
  m.fillRect(W * 0.5, fy - 4, W * 0.5, 5);
}

// The lab at night: moonlight, a glowing monitor, a robot on the bench whose
// eyes blink, a flickering lamp.
function nightStage(b, m, W, h, fy, R, lights) {
  const g = b.createLinearGradient(0, 0, 0, fy);
  g.addColorStop(0, '#0b1020');
  g.addColorStop(1, '#1a2238');
  b.fillStyle = g;
  b.fillRect(0, 0, W, h);
  // The window with the moon and stars.
  const wx = W * 0.58;
  const ww = Math.min(W * 0.34, 280);
  const wy = h * 0.08;
  const wh = Math.min(h * 0.3, 250);
  b.fillStyle = '#060912';
  b.fillRect(wx, wy, ww, wh);
  for (let i = 0; i < 40; i++) {
    b.fillStyle = `rgba(255,255,255,${0.3 + R() * 0.6})`;
    b.fillRect(wx + R() * ww, wy + R() * wh, 1.6, 1.6);
  }
  b.fillStyle = '#f4f1dc';
  b.beginPath();
  b.arc(wx + ww * 0.7, wy + wh * 0.3, Math.min(ww, wh) * 0.14, 0, TAU);
  b.fill();
  b.fillStyle = '#060912';
  b.beginPath();
  b.arc(wx + ww * 0.7 + 10, wy + wh * 0.3 - 6, Math.min(ww, wh) * 0.12, 0, TAU);
  b.fill();
  b.strokeStyle = '#2b3550';
  b.lineWidth = 7;
  b.strokeRect(wx, wy, ww, wh);
  b.lineWidth = 4;
  b.beginPath();
  b.moveTo(wx + ww / 2, wy);
  b.lineTo(wx + ww / 2, wy + wh);
  b.moveTo(wx, wy + wh / 2);
  b.lineTo(wx + ww, wy + wh / 2);
  b.stroke();
  lights.push({ x: wx + ww / 2, y: wy, r: ww * 0.9, len: fy - wy, color: '#9fb6ff', a: 0.14, pulse: false, kind: 'beam' });
  // Shelves of shadowy shapes.
  b.fillStyle = '#141b2e';
  for (let i = 0; i < 3; i++) {
    const y = h * (0.12 + i * 0.12);
    b.fillRect(W * 0.06, y + 30, W * 0.4, 5);
    for (let k = 0; k < 5; k++) {
      const hh = 12 + R() * 22;
      b.fillRect(W * 0.07 + k * W * 0.075, y + 30 - hh, W * 0.05, hh);
    }
  }
  // A clock.
  b.strokeStyle = '#3a4566';
  b.lineWidth = 3;
  b.beginPath();
  b.arc(W * 0.5, h * 0.12, 18, 0, TAU);
  b.stroke();
  b.beginPath();
  b.moveTo(W * 0.5, h * 0.12);
  b.lineTo(W * 0.5, h * 0.12 - 12);
  b.moveTo(W * 0.5, h * 0.12);
  b.lineTo(W * 0.5 + 8, h * 0.12 + 4);
  b.stroke();
  // Floor, bench, monitor, the robot.
  floor(m, W, h, fy, '#1d2435', '#111624', 'rgba(140,160,255,0.05)', 'rgba(0,0,0,0.3)');
  const by = fy - 40 - h * 0.15;
  m.fillStyle = '#2a2230';
  rr(m, W * 0.02, by, W * 0.96, 16, 4);
  m.fill();
  m.fillRect(W * 0.05, by + 16, 10, fy - 40 - by - 16);
  m.fillRect(W * 0.95 - 10, by + 16, 10, fy - 40 - by - 16);
  const mx = W * 0.14;
  m.fillStyle = '#0d111c';
  rr(m, mx, by - 62, 96, 58, 4);
  m.fill();
  m.fillStyle = '#1fbf8f';
  m.fillRect(mx + 6, by - 56, 84, 46);
  m.fillStyle = 'rgba(0,0,0,0.35)';
  for (let y = by - 52; y < by - 12; y += 6) m.fillRect(mx + 10, y, 30 + ((y * 7) % 40), 2);
  lights.push({ x: mx + 48, y: by - 33, r: 90, color: '#1fbf8f', a: 0.45, pulse: true, flicker: 1.3 });
  const rx = W * 0.66;
  m.fillStyle = '#3b4258';
  rr(m, rx, by - 70, 80, 52, 10);
  m.fill();
  m.fillStyle = '#2b3043';
  rr(m, rx + 8, by - 18, 64, 18, 4);
  m.fill();
  m.fillStyle = '#0a0d15';
  rr(m, rx + 10, by - 62, 60, 30, 8);
  m.fill();
  for (const ex of [rx + 26, rx + 54]) lights.push({ x: ex, y: by - 47, r: 16, color: '#b06cff', a: 1, blink: ex > rx + 40 ? 1 : 0, rate: 0.25 });
  m.fillStyle = '#b06cff';
  for (const ex of [rx + 26, rx + 54]) {
    m.beginPath();
    m.arc(ex, by - 47, 4, 0, TAU);
    m.fill();
  }
  // The desk lamp that flickers.
  m.strokeStyle = '#4a5370';
  m.lineWidth = 4;
  m.beginPath();
  m.moveTo(W * 0.44, by);
  m.lineTo(W * 0.42, by - 50);
  m.lineTo(W * 0.48, by - 74);
  m.stroke();
  m.fillStyle = '#4a5370';
  m.beginPath();
  m.moveTo(W * 0.46, by - 82);
  m.lineTo(W * 0.53, by - 70);
  m.lineTo(W * 0.5, by - 60);
  m.closePath();
  m.fill();
  lights.push({ x: W * 0.51, y: by - 64, r: 70, color: '#ffcf7a', a: 0.55, pulse: true, flicker: 4.2 });
}

// Trotbot's server room: racks of blinking lights, cable trays, neon strips.
function serverStage(b, m, W, h, fy, R, lights) {
  b.fillStyle = '#070b14';
  b.fillRect(0, 0, W, h);
  // Cable trays.
  b.fillStyle = '#1b2233';
  b.fillRect(0, h * 0.04, W, 10);
  b.fillRect(0, h * 0.09, W, 6);
  for (let x = 0; x < W; x += 9) {
    b.fillStyle = ['#e0475b', '#3b82f6', '#f2b82e', '#16a34a'][Math.floor(R() * 4)];
    b.fillRect(x, h * 0.04 + 10, 3, 4 + R() * 10);
  }
  // Racks.
  const rw = 64;
  const n = Math.ceil(W / (rw + 14));
  const top = h * 0.14;
  const bot = fy - 40;
  for (let i = 0; i < n; i++) {
    const x = 8 + i * (rw + 14);
    const g = b.createLinearGradient(x, 0, x + rw, 0);
    g.addColorStop(0, '#151b2a');
    g.addColorStop(0.5, '#1e2638');
    g.addColorStop(1, '#121725');
    b.fillStyle = g;
    b.fillRect(x, top, rw, bot - top);
    for (let y = top + 10; y < bot - 14; y += 16) {
      b.fillStyle = '#0c101b';
      b.fillRect(x + 5, y, rw - 10, 11);
      for (let k = 0; k < 3; k++) {
        const lx = x + 10 + k * 7;
        const c = ['#2fd3ff', '#22e06b', '#ff3d6e'][(i + k + Math.floor(y)) % 3];
        b.fillStyle = rgba(c, 0.35);
        b.fillRect(lx, y + 4, 3, 3);
        // A few of them blink to the beat (each one is drawn every frame, so not too many).
        if (R() < 0.022) lights.push({ x: lx + 1.5, y: y + 5.5, r: 7, color: c, a: 1, blink: Math.floor(R() * 3), rate: [0.5, 1, 2][Math.floor(R() * 3)] });
      }
    }
  }
  // Neon strips.
  for (const [y, c] of [
    [top - 8, '#2fd3ff'],
    [bot - 4, '#ff3d6e'],
  ]) {
    b.fillStyle = c;
    b.fillRect(0, y, W, 3);
    for (let x = 0; x < W; x += 90) lights.push({ x: x + 45, y, r: 60, color: c, a: 0.5, pulse: true });
  }
  // A grid floor.
  floor(m, W, h, fy, '#0e1422', '#060910', 'rgba(47,211,255,0.22)', '#2fd3ff');
  // A big Trotbot screen face on the back wall.
  const sw = Math.min(W * 0.28, 200);
  const sx = (W - sw) / 2;
  const sy = top + 10;
  b.fillStyle = '#0a0f1c';
  rr(b, sx - 5, sy - 5, sw + 10, sw * 0.5 + 10, 10);
  b.fill();
  b.fillStyle = '#102a3a';
  rr(b, sx, sy, sw, sw * 0.5, 8);
  b.fill();
  b.fillStyle = '#2fd3ff';
  for (const ex of [0.33, 0.67]) {
    rr(b, sx + sw * ex - 9, sy + sw * 0.14, 18, sw * 0.14, 5);
    b.fill();
  }
  b.fillRect(sx + sw * 0.36, sy + sw * 0.36, sw * 0.28, 4);
  lights.push({ x: W / 2, y: sy + sw * 0.25, r: sw * 0.75, color: '#2fd3ff', a: 0.35, pulse: true });
}

// ---------- 3.8 ----------
// The data closet, glitching: racks, a wall of screens with broken
// blocks of color, cables everywhere, and lights that skip around.
function glitchStage(b, m, W, h, fy, R, lights) {
  b.fillStyle = '#05070d';
  b.fillRect(0, 0, W, h);
  // A wall of screens, some showing junk blocks.
  const cols = Math.ceil(W / 70);
  const top = h * 0.06;
  const bot = fy - 60;
  const sh = Math.max(30, (bot - top) / 4);
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < cols; i++) {
      const x = i * 70 + 4;
      const y = top + r * sh;
      b.fillStyle = '#0d1220';
      b.fillRect(x, y, 62, sh - 8);
      const tone = ['#10304a', '#122a1e', '#2a1036', '#0e2230'][Math.floor(R() * 4)];
      b.fillStyle = tone;
      b.fillRect(x + 3, y + 3, 56, sh - 14);
      // Torn stripes and blocks: the glitch.
      for (let k = 0; k < 4; k++) {
        b.fillStyle = ['#ff2d6f', '#2fd3ff', '#c6ff3d', '#ffffff'][Math.floor(R() * 4)];
        b.globalAlpha = 0.25 + R() * 0.5;
        b.fillRect(x + 3 + R() * 40, y + 3 + R() * (sh - 20), 6 + R() * 22, 2 + R() * 5);
      }
      b.globalAlpha = 1;
      if (R() < 0.18) lights.push({ x: x + 31, y: y + sh / 2 - 4, r: 46, color: ['#ff2d6f', '#2fd3ff', '#c6ff3d'][Math.floor(R() * 3)], a: 0.5, blink: Math.floor(R() * 3), rate: [1, 2, 4][Math.floor(R() * 3)] });
    }
  // Scanlines over the screens.
  b.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = top; y < bot; y += 3) b.fillRect(0, y, W, 1);
  // Cables hanging down.
  b.lineWidth = 3;
  for (let i = 0; i < 10; i++) {
    const x = R() * W;
    b.strokeStyle = ['#2b3346', '#3a2034', '#1f3a33'][i % 3];
    b.beginPath();
    b.moveTo(x, 0);
    b.quadraticCurveTo(x + 30 - R() * 60, h * 0.25, x + 20 - R() * 40, h * 0.12);
    b.stroke();
  }
  floor(m, W, h, fy, '#0c0f18', '#05070c', 'rgba(255,45,111,0.14)', '#ff2d6f');
  // Two racks at the sides with blinking lights.
  for (const x0 of [W * 0.03, W * 0.97 - 70]) {
    m.fillStyle = '#121725';
    m.fillRect(x0, fy - 40 - h * 0.45, 70, h * 0.45);
    for (let y = fy - 40 - h * 0.45 + 8; y < fy - 50; y += 14) {
      m.fillStyle = '#080b13';
      m.fillRect(x0 + 6, y, 58, 9);
      if (R() < 0.25) lights.push({ x: x0 + 14 + R() * 40, y: y + 4.5, r: 8, color: R() < 0.5 ? '#c6ff3d' : '#ff2d6f', a: 1, blink: Math.floor(R() * 3), rate: 2 });
    }
  }
  lights.push({ x: W / 2, y: top, r: W * 0.5, len: fy - top, color: '#ff2d6f', a: 0.12, pulse: true, kind: 'beam' });
}

// The robotics lab at midnight: the robot on its cart, tool walls, and a
// strobe on the ceiling (soft, and steady when motion is off).
function strobeStage(b, m, W, h, fy, R, lights) {
  const g = b.createLinearGradient(0, 0, 0, fy);
  g.addColorStop(0, '#0a0912');
  g.addColorStop(1, '#1a1626');
  b.fillStyle = g;
  b.fillRect(0, 0, W, h);
  // Pegboard with tools as shadows.
  b.fillStyle = '#16131f';
  b.fillRect(W * 0.04, h * 0.1, W * 0.92, h * 0.3);
  b.fillStyle = '#0d0b14';
  for (let x = W * 0.05; x < W * 0.95; x += 14) for (let y = h * 0.11; y < h * 0.39; y += 14) b.fillRect(x, y, 2, 2);
  b.fillStyle = '#272235';
  for (let i = 0; i < 12; i++) {
    const x = W * 0.07 + i * W * 0.075;
    const k = i % 3;
    if (k === 0) b.fillRect(x, h * 0.14, 6, h * 0.16);
    else if (k === 1) {
      b.beginPath();
      b.arc(x + 4, h * 0.18, 10, 0, TAU);
      b.fill();
    } else b.fillRect(x - 6, h * 0.15, 20, 8);
  }
  // Ceiling lights: two strobes and a red warning beacon.
  for (const x of [W * 0.25, W * 0.75]) {
    b.fillStyle = '#2a2638';
    b.fillRect(x - 20, 0, 40, 10);
    lights.push({ x, y: 4, r: W * 0.35, len: fy, color: '#e9ecff', a: 0.3, kind: 'beam', strobe: true });
  }
  lights.push({ x: W * 0.5, y: h * 0.06, r: 40, color: '#ff3b3b', a: 0.8, blink: 0, rate: 1 });
  floor(m, W, h, fy, '#1b1726', '#0c0a12', 'rgba(255,255,255,0.05)', 'rgba(255,59,59,0.5)');
  // The robot on its cart, wheels and an arm up.
  const cx = W * 0.5;
  const cy = fy - 40;
  m.fillStyle = '#2c2a3a';
  m.fillRect(cx - 70, cy - 26, 140, 14);
  m.fillStyle = '#3a3850';
  rr(m, cx - 52, cy - 76, 104, 50, 8);
  m.fill();
  m.fillStyle = '#ffb020';
  m.fillRect(cx - 52, cy - 40, 104, 5);
  m.fillStyle = '#20202c';
  for (const wx of [cx - 40, cx - 14, cx + 14, cx + 40]) {
    m.beginPath();
    m.arc(wx, cy - 6, 9, 0, TAU);
    m.fill();
  }
  m.strokeStyle = '#55526e';
  m.lineWidth = 8;
  m.beginPath();
  m.moveTo(cx + 20, cy - 76);
  m.lineTo(cx + 44, cy - 128);
  m.lineTo(cx + 76, cy - 120);
  m.stroke();
  lights.push({ x: cx - 30, y: cy - 60, r: 10, color: '#2fff9a', a: 1, blink: 1, rate: 2 });
  lights.push({ x: cx - 12, y: cy - 60, r: 10, color: '#2fff9a', a: 1, blink: 2, rate: 2 });
}

// The arcade corner: cabinets with pixel screens, a checkered floor and
// little pixel stars.
function arcadeStage(b, m, W, h, fy, R, lights) {
  const g = b.createLinearGradient(0, 0, 0, fy);
  g.addColorStop(0, '#120a28');
  g.addColorStop(1, '#2a1650');
  b.fillStyle = g;
  b.fillRect(0, 0, W, h);
  for (let i = 0; i < 70; i++) {
    b.fillStyle = ['#ffffff', '#ffe066', '#7cf7ff'][i % 3];
    const sz = R() < 0.2 ? 4 : 2;
    b.fillRect(Math.round(R() * W), Math.round(R() * fy * 0.6), sz, sz);
  }
  // A blocky neon sign: a heart, a coin and a star.
  const sy = h * 0.12;
  const px = 5;
  const icons = [
    ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'],
    ['..xxx..', '.xx.xx.', 'xx.x.xx', 'xx.x.xx', '.xx.xx.', '..xxx..'],
    ['...x...', '..xxx..', 'xxxxxxx', '.xxxxx.', '.xx.xx.', 'xx...xx'],
  ];
  const colors = ['#ff4f9a', '#ffd23f', '#7cf7ff'];
  icons.forEach((rows, k) => {
    const x0 = W / 2 + (k - 1) * 70 - 17;
    b.fillStyle = colors[k];
    rows.forEach((row, y) => [...row].forEach((ch, x) => ch === 'x' && b.fillRect(x0 + x * px, sy + y * px, px - 1, px - 1)));
    lights.push({ x: x0 + 17, y: sy + 15, r: 48, color: colors[k], a: 0.6, pulse: true });
  });
  // Checkered floor.
  m.fillStyle = '#1a1230';
  m.fillRect(0, fy - 40, W, h - fy + 40);
  const rows = 7;
  for (let r = 0; r < rows; r++) {
    const y0 = fy - 40 + (h - fy + 40) * (r / rows) ** 1.5;
    const y1 = fy - 40 + (h - fy + 40) * ((r + 1) / rows) ** 1.5;
    const cw = 24 + r * 12;
    for (let x = -((r * cw) / 2) % (cw * 2); x < W; x += cw * 2) {
      m.fillStyle = r % 2 ? '#2b1d52' : '#3a2770';
      m.fillRect(x + (r % 2 ? cw : 0), y0, cw, y1 - y0);
    }
  }
  // Cabinets at the sides.
  const cab = (x, color) => {
    const y = fy - 40 - h * 0.36;
    m.fillStyle = '#1b1430';
    m.fillRect(x, y, 78, h * 0.36);
    m.fillStyle = color;
    m.fillRect(x, y, 78, 10);
    m.fillStyle = '#0a0716';
    m.fillRect(x + 9, y + 18, 60, 46);
    for (let k = 0; k < 9; k++) {
      m.fillStyle = ['#7cf7ff', '#ffd23f', '#ff4f9a'][k % 3];
      m.fillRect(x + 14 + (k % 3) * 18, y + 24 + Math.floor(k / 3) * 13, 10, 8);
    }
    m.fillStyle = '#2b2148';
    m.fillRect(x + 6, y + 74, 66, 12);
    m.fillStyle = '#ff4f9a';
    m.beginPath();
    m.arc(x + 24, y + 80, 4, 0, TAU);
    m.fill();
    lights.push({ x: x + 39, y: y + 41, r: 60, color, a: 0.45, blink: x > W / 2 ? 1 : 0, rate: 1 });
  };
  cab(W * 0.03, '#ff4f9a');
  cab(W * 0.97 - 78, '#7cf7ff');
}

// The drive home: a sunset sky, mountains, a striped sun and a road of
// grid lines to the horizon, with streetlights going by.
function driveStage(b, m, W, h, fy, R, lights) {
  const hy = fy - 40;
  const g = b.createLinearGradient(0, 0, 0, hy);
  g.addColorStop(0, '#120a2a');
  g.addColorStop(0.55, '#3b1559');
  g.addColorStop(1, '#ff6f61');
  b.fillStyle = g;
  b.fillRect(0, 0, W, h);
  for (let i = 0; i < 50; i++) {
    b.fillStyle = `rgba(255,255,255,${0.3 + R() * 0.5})`;
    b.fillRect(R() * W, R() * hy * 0.45, 1.5, 1.5);
  }
  // The sun, with stripes cut out near the bottom.
  const sr = Math.min(W * 0.16, 110);
  const sx = W / 2;
  const sy = hy - sr * 0.35;
  const sg = b.createLinearGradient(0, sy - sr, 0, sy + sr);
  sg.addColorStop(0, '#ffe066');
  sg.addColorStop(1, '#ff4f9a');
  b.fillStyle = sg;
  b.beginPath();
  b.arc(sx, sy, sr, 0, TAU);
  b.fill();
  b.fillStyle = '#5a1a5e';
  for (let k = 0; k < 5; k++) b.fillRect(sx - sr, sy + sr * (0.1 + k * 0.17), sr * 2, 2 + k * 1.6);
  lights.push({ x: sx, y: sy, r: sr * 2.4, color: '#ff6fa6', a: 0.35, pulse: true });
  // Mountains.
  b.fillStyle = '#24113f';
  b.beginPath();
  b.moveTo(0, hy);
  for (let x = 0; x <= W; x += 40) b.lineTo(x, hy - 20 - Math.abs(Math.sin(x * 0.013 + 1)) * h * 0.12 - R() * 14);
  b.lineTo(W, hy);
  b.closePath();
  b.fill();
  // The road: a grid to the horizon.
  floor(m, W, h, fy, '#1c0d36', '#0b0518', 'rgba(255,79,154,0.45)', '#ff9bd0');
  // Streetlights at the sides.
  for (const x of [W * 0.08, W * 0.92]) {
    m.fillStyle = '#2a1b40';
    m.fillRect(x - 3, hy - h * 0.32, 6, h * 0.32);
    m.fillRect(x - (x < W / 2 ? 0 : 30), hy - h * 0.32, 33, 5);
    lights.push({ x: x + (x < W / 2 ? 28 : -28), y: hy - h * 0.31, r: 46, color: '#ffc46b', a: 0.7, pulse: true });
  }
}
