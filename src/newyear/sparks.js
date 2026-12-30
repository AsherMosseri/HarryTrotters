// The New Year show's moving parts, as plain math (no page, so the test runs it
// in node). Every spark's place is worked out from its burst's age alone, so
// nothing drifts on a slow phone, and any moment can be drawn by itself.

export const GOLD = '#ffd166';
const COLORS = [GOLD, '#7db4ff', '#ff6b7d', '#5fe3c8', '#ffffff', '#ff9d4d', '#c79bff'];
export const KINDS = ['ball', 'willow', 'shoe', 'ring', 'ball'];

// A horseshoe, open at the bottom: Harry Trotters' own. a: 0…1 along it.
export function shoe(a) {
  const t = (-0.3 + 1.6 * a) * Math.PI; // from one heel, over the top, to the other
  const y = -Math.sin(t);
  return [Math.cos(Math.PI - t) * (y > 0 ? 0.8 + 0.06 * y : 0.8), y > 0 ? y * 1.25 : y * 0.95];
}

// One firework: { x, y } in px, size: how far its sparks fly, rnd: 0…1 numbers.
export function makeBurst({ x, y, size, kind, at, rnd = Math.random, count = 150, color }) {
  const c = color || COLORS[Math.floor(rnd() * COLORS.length)];
  const c2 = kind === 'willow' ? GOLD : COLORS[Math.floor(rnd() * COLORS.length)];
  const tilt = (rnd() - 0.5) * 0.7;
  const n = kind === 'willow' ? Math.round(count * 0.8) : count;
  const sparks = [];
  for (let i = 0; i < n; i++) {
    let dx;
    let dy;
    let color1 = c;
    if (kind === 'shoe') {
      // Two rows, like a real shoe's inside and outside edge.
      const [sx, sy] = shoe((i % (n / 2)) / (n / 2 - 1));
      const k = i < n / 2 ? 1 : 0.7;
      dx = sx * k;
      dy = sy * k;
      color1 = i < n / 2 ? GOLD : '#fff3d1';
    } else {
      // A ball of sparks seen from the front: even over the ball, not the circle.
      const a = rnd() * Math.PI * 2;
      const r = kind === 'ring' && i % 3 ? 1 : Math.sqrt(1 - (1 - rnd() * (kind === 'ring' ? 0.5 : 1)) ** 2);
      dx = Math.cos(a) * r;
      dy = Math.sin(a) * r * (kind === 'ring' && i % 3 ? 0.42 : 1);
      if (kind === 'ring') {
        [dx, dy] = [dx * Math.cos(tilt) - dy * Math.sin(tilt), dx * Math.sin(tilt) + dy * Math.cos(tilt)];
        if (i % 3) color1 = c2;
      } else if (kind === 'willow') color1 = GOLD;
      else if (i % 4 === 0) color1 = c2;
    }
    const jit = kind === 'shoe' ? 1 : 0.92 + rnd() * 0.16;
    sparks.push({ dx: dx * jit, dy: dy * jit, color: color1, life: 0.7 + rnd() * 0.3, wink: rnd() * 6.3 });
  }
  return { x, y, size, kind, at, sparks, color: c, life: kind === 'willow' ? 2.9 : kind === 'shoe' ? 2.3 : 1.9, drop: kind === 'willow' ? 0.62 : kind === 'shoe' ? 0.16 : 0.3 };
}

// Where a spark is `age` seconds after its burst: out fast, slowing in the
// air, then falling. → [x, y, how bright 0…1]
const PULL = 3.1;
export function sparkAt(b, s, age) {
  const out = (1 - Math.exp(-PULL * age)) * b.size;
  const life = b.life * s.life;
  const left = Math.max(0, 1 - age / life);
  let glow = left < 0.5 ? (left / 0.5) ** 1.3 : 1;
  if (left < 0.45) glow *= 0.75 + 0.25 * Math.sin(age * 9 + s.wink); // it twinkles as it goes out, slowly: no flicker
  return [b.x + s.dx * out, b.y + s.dy * out + b.drop * b.size * age * age * 0.36, glow];
}

// Paper falling: worked out from the clock too. i: which piece.
const PAPER = [GOLD, '#7db4ff', '#ff6b7d', '#5fe3c8', '#ffffff', '#c79bff'];
const frac = (n) => n - Math.floor(n);
const hash = (i, k) => frac(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
export function paperAt(i, t, W, H) {
  const speed = 0.11 + hash(i, 1) * 0.1; // screens a second
  const start = -0.1 - hash(i, 2) * 1.1; // they come in from the top, not all at once
  const y = start + t * speed;
  if (y < -0.08) return null;
  const turn = Math.floor(y + 0.08);
  const sway = Math.sin(t * (0.9 + hash(i, 3)) + i) * (10 + 16 * hash(i, 4));
  const spin = t * (2 + 3 * hash(i, 5)) + i;
  return {
    x: hash(i + turn * 57, 6) * W + sway,
    y: (frac(y + 0.08) * 1.16 - 0.08) * H,
    w: 6 + 5 * hash(i, 7),
    h: (9 + 6 * hash(i, 8)) * Math.max(0.12, Math.abs(Math.cos(spin))), // it turns over
    tilt: Math.sin(t * 1.3 + i * 2) * 0.9,
    color: PAPER[i % PAPER.length],
  };
}

// Points spread over a picture of the year's numbers (alpha: its pixels, one
// number each), at most `most` of them.
export function dotsOf(alpha, w, h, most) {
  let step = 2;
  for (; ; step++) {
    const dots = [];
    for (let y = step >> 1; y < h; y += step) for (let x = (step >> 1) + ((y / step) & 1 ? step >> 1 : 0); x < w; x += step) if (alpha[y * w + x] > 128) dots.push([x, y]);
    if (dots.length <= most || step > 40) return { dots, step };
  }
}
