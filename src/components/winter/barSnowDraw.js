// Draws one layer of the snow on the tab bar (BarSnow.jsx), w wide and TALL
// high, once. The bar's top edge is at BASE; snow is above it, and hangs a
// little over it: up to 3px along the bar, more at its two ends, where there's
// no icon. Every mound is lit like a ball of snow (from the upper left), so the
// creases between them are what tells them apart, not lines.
export const BASE = 29; // the snow never reaches higher than this above the bar's edge
export const TALL = 50;

// How tall its mounds are, how far apart, and which snow (seed).
export const LAYERS = [
  { id: 'back', min: 21, max: 28, gap: 74, seed: 6 },
  { id: 'mid1', min: 15, max: 21, gap: 62, seed: 11 },
  { id: 'mid2', min: 11, max: 17, gap: 56, seed: 25 },
  { id: 'front', min: 6, max: 15, gap: 50, seed: 44, hang: true },
];

// edge: the line where the snow ends, clear on a page that's nearly as light.
const COLORS = {
  light: { hi: [255, 255, 255], low: [158, 183, 222], edge: [122, 152, 198], line: 0.75, shade: [96, 128, 178] },
  dark: { hi: [244, 249, 255], low: [104, 130, 174], edge: [255, 255, 255], line: 0.25, shade: [28, 48, 92] },
};
// Winter's own, lit like the snow on its cards (snowCap.js).
const WINTER = {
  light: { hi: [255, 255, 255], low: [140, 170, 218], edge: [150, 178, 220], line: 0.5, shade: [96, 128, 178] },
  dark: { hi: [244, 249, 255], low: [92, 124, 180], edge: [255, 255, 255], line: 0.25, shade: [28, 48, 92] },
};

const random = (seed) => {
  let s = seed * 7919;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
};

// The mounds of a layer: [middle, half as wide, tall].
export function mounds({ min, max, gap, seed }, w) {
  const rnd = random(seed);
  const out = [];
  for (let x = -gap * rnd() * 0.5; x < w + gap * 0.6; x += gap * (0.7 + rnd() * 0.6)) {
    const tall = min + (max - min) * rnd();
    out.push([x, gap * (0.54 + rnd() * 0.16), tall]);
  }
  return out;
}

// The layer at x: how high the snow stands over the bar's edge, how far it
// hangs below it, and which way its surface faces there (-1 left, 1 right).
export function at(layer, list, x, w) {
  let sum = 0;
  let face = 0;
  let round = 0;
  for (const [c, r, tall] of list) {
    const u = (x - c) / r;
    if (Math.abs(u) >= 1) continue;
    const h = (tall * (1 - u * u) ** 0.8) ** 3;
    sum += h;
    face += h * u;
    round += h * tall;
  }
  const up = Math.min(BASE - 1, Math.hypot(layer.min * 0.42, sum ** (1 / 3)));
  let down = 0;
  if (layer.hang) {
    down = 1.7 + Math.sin(x * 0.31 + 1) * 0.6 + Math.sin(x * 0.13) * 0.6;
    // Over the ends of the bar, like snow off a roof.
    const end = Math.min(x, w - x);
    const lobe = (c, r, d) => (Math.abs(end - c) < r ? d * Math.sqrt(1 - ((end - c) / r) ** 2) : 0);
    const left = x < w / 2;
    down = Math.max(down, lobe(0, 12, left ? 18 : 15), lobe(11, 6.5, left ? 8 : 9));
  }
  return { up, down, face: sum ? face / sum : 0, tall: sum ? Math.max(up, round / sum) : up };
}

export function drawLayer(g, layer, w, dark, dpr = 1, winter = false) {
  const c = (winter ? WINTER : COLORS)[dark ? 'dark' : 'light'];
  const W = Math.round(w * dpr);
  const H = Math.round(TALL * dpr);
  const img = g.createImageData(W, H);
  const px = img.data;
  const list = mounds(layer, w);
  const rnd = random(layer.seed + 100);
  // Lumps smaller than the mounds: soft noise, a few px across.
  const cell = 5;
  const nw = Math.ceil((w * 2.3) / cell) + 2;
  const noise = Array.from({ length: nw * (Math.ceil((TALL * 2.3) / cell) + 2) }, () => rnd() * 2 - 1);
  const soft = (x, y) => {
    const i = Math.floor(x / cell);
    const j = Math.floor(y / cell);
    const s = (t) => t * t * (3 - 2 * t);
    const fx = s(x / cell - i);
    const fy = s(y / cell - j);
    const n = (a, b) => noise[(j + b) * nw + i + a];
    return (n(0, 0) * (1 - fx) + n(1, 0) * fx) * (1 - fy) + (n(0, 1) * (1 - fx) + n(1, 1) * fx) * fy;
  };
  for (let i = 0; i < W; i++) {
    const x = (i + 0.5) / dpr;
    const { up, down, face, tall } = at(layer, list, x, w);
    const top = BASE - up + soft(x, 1) * 0.5;
    const end = BASE + down;
    for (let j = 0; j < H; j++) {
      const y = (j + 0.5) / dpr;
      const o = (j * W + i) * 4;
      const over = top - y; // above the snow
      if (over > 0.5 / dpr) {
        // Its shadow on the snow behind it.
        if (layer.id !== 'back' && over < 5) {
          px[o] = c.shade[0];
          px[o + 1] = c.shade[1];
          px[o + 2] = c.shade[2];
          px[o + 3] = 70 * (1 - over / 5) ** 2;
        }
        continue;
      }
      if (y - end > 0.5 / dpr) {
        // …and on the bar.
        if (layer.hang && y - end < 3) {
          px[o] = c.shade[0];
          px[o + 1] = c.shade[1];
          px[o + 2] = c.shade[2];
          px[o + 3] = 60 * (1 - (y - end) / 3) ** 2;
        }
        continue;
      }
      const n = soft(x, y);
      const m = soft(x * 2.3, y * 2.3);
      let lit;
      let rim;
      let grain;
      if (winter) {
        // Bright on top, white in the light, blue where it curls under at the bar's edge,
        // and darker in the creases.
        const crease = Math.min(1, Math.max(0, face)) * 0.2 - Math.max(0, -face) * 0.06;
        const t = layer.hang ? (y - top) / Math.max(8, end - top) : Math.min(1, (y - top) / 26);
        lit = 1.12 - t * t * 0.62 - Math.max(0, t - 0.55) * 0.9 - crease - (1 - Math.min(1, tall / 20)) * 0.06 + n * 0.1 + m * 0.05;
        lit = Math.min(1, Math.max(0, lit));
        grain = (rnd() - 0.5) * 7;
        rim = Math.max(0, 1 - (y - top) / 0.9) * c.line;
      } else {
        // Lit from the upper left: which way the ball of snow faces here.
        // (The creases are between the mounds' tops; lower down it's one bank of snow.)
        const nx = face * Math.min(1, Math.max(0.12, (BASE - y) / (up * 0.75))) + n * 0.16 + m * 0.08;
        const ny = y < BASE ? (BASE - y) / tall : ((BASE - y) / Math.max(6, down)) * 0.8;
        const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx * 0.8 - ny * ny * 0.8));
        lit = Math.min(1, Math.max(0, -nx * 0.42 + ny * 0.52 + nz * 0.6 + 0.12));
        lit = lit * lit * (3 - 2 * lit);
        grain = (rnd() - 0.5) * 9;
        rim = Math.max(0, 1 - Math.min(y - top, layer.hang ? end - y : 99) / 0.9) * c.line;
      }
      for (let k = 0; k < 3; k++) {
        const v = c.low[k] + (c.hi[k] - c.low[k]) * lit;
        px[o + k] = v + (c.edge[k] - v) * rim + grain;
      }
      px[o + 3] = 255 * Math.min(1, 0.5 - over * dpr, 0.5 + (end - y) * dpr);
    }
  }
  // A few grains that glint.
  for (let n = 0; n < w / 26; n++) {
    const x = rnd() * w;
    const { up } = at(layer, list, x, w);
    const o = (Math.round((BASE - up * (0.3 + rnd() * 0.5)) * dpr) * W + Math.round(x * dpr)) * 4;
    for (const q of [0, 4, W * 4, W * 4 + 4]) if (px[o + q + 3] === 255) px.fill(255, o + q, o + q + 3);
  }
  g.putImageData(img, 0, 0);
}
