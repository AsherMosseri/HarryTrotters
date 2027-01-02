// Snow lying along the top edge of something: a card, a row, the message box
// (edgeSnow.js puts it there). One picture per width, drawn once, pixel by
// pixel, like a soft bank of snow: thick here and thin there, rounded off at
// the ends, bright where the light falls on its top, blue where it curls under,
// hanging a little over the edge, with its shadow on the thing below.
//
// The numbers of the shape are here so scripts/test-deco.mjs can check
// them: never higher than `up` above the edge, never lower than `hang` below it.

const maker = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// A soft random line: values every `step` px, joined smoothly. 0 to 1.
function line(rnd, w, step) {
  const v = Array.from({ length: Math.ceil(w / step) + 3 }, rnd);
  return (x) => {
    const i = Math.max(0, Math.floor(x / step));
    const f = smooth(x / step - i);
    return v[i] * (1 - f) + v[i + 1] * f;
  };
}

// The shape for a width: at(x) → { top, low, edge } in px, down from the
// thing's own top edge (so the snow above it is negative). r: its corners.
export function capShape(w, { up = 13, hang = 5, r = 14, seed = 1, ends = 'round' } = {}) {
  const rnd = maker(seed * 7919 + 13);
  for (let i = 0; i < 5; i++) rnd();
  const wide = line(rnd, w, 96);
  const mid = line(rnd, w, 41);
  const fine = line(rnd, w, 13);
  const drip = line(rnd, w, 23);
  const drip2 = line(rnd, w, 57);
  // One bank that's taller than the rest, off to one side.
  const bank = w * (rnd() < 0.5 ? 0.12 + rnd() * 0.2 : 0.66 + rnd() * 0.22);
  const bankW = Math.min(w * 0.3, 60 + rnd() * 60);
  // Where the snow begins and ends: a little in from the corners.
  const a0 = Math.min(r * 0.32, 5);
  const a1 = w - Math.min(r * 0.32, 5);
  const round = Math.min(18, Math.max(8, up * 1.25), w * 0.2);
  return (x) => {
    const end = Math.min(x, w - x);
    const edge = end < r ? r - Math.sqrt(Math.max(0, r * r - (r - end) ** 2)) : 0;
    const inn = ends === 'flat' ? 999 : Math.min(x - a0, a1 - x);
    if (inn <= 0) return { top: edge, low: edge, edge };
    const q = Math.min(1, inn / round);
    const lip = Math.sqrt(1 - (1 - q) ** 2); // rounded off like a drop
    const big = Math.exp(-(((x - bank) / bankW) ** 2));
    const body = 0.3 + 0.34 * wide(x) + 0.16 * mid(x) + 0.05 * fine(x) + 0.3 * big;
    const tall = up * Math.min(1, body) * lip;
    const hung = (0.22 + 0.5 * smooth(drip(x) * 1.7 - 0.45) + 0.28 * drip2(x)) * hang * smooth(q * 1.4);
    return { top: edge * (1 - lip * 0.9) - tall, low: edge + hung, edge };
  };
}

const LIGHT = { top: [255, 255, 255], face: [246, 250, 255], under: [182, 205, 238], deep: [142, 172, 219], line: [158, 185, 224], shadow: [44, 74, 128], cast: 0.3 };
const DARK = { top: [255, 255, 255], face: [214, 227, 247], under: [104, 136, 190], deep: [70, 98, 152], line: [200, 216, 242], shadow: [2, 8, 22], cast: 0.55 };

// Room around the shape in the picture: the shadow under it.
export const CAP_PAD = 5;

export function drawCap(w, o = {}) {
  const { up = 13, hang = 5, dark = false, dpr = 2, seed = 1, r = 14 } = o;
  const at = capShape(w, o);
  const deepest = hang + r;
  const W = Math.round(w * dpr);
  const H = Math.round((up + deepest + CAP_PAD) * dpr);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const img = g.createImageData(W, H);
  const px = img.data;
  const c = dark ? DARK : LIGHT;
  const rnd = maker(seed * 104729 + 7);
  // Lumps in the surface: soft noise in two sizes.
  const grid = (cell) => {
    const nw = Math.ceil(w / cell) + 3;
    const nh = Math.ceil((up + deepest + CAP_PAD) / cell) + 3;
    const v = Float32Array.from({ length: nw * nh }, () => rnd() * 2 - 1);
    return (x, y) => {
      const i = Math.floor(x / cell);
      const j = Math.floor(y / cell);
      const fx = smooth(x / cell - i);
      const fy = smooth(y / cell - j);
      const k = j * nw + i;
      return (v[k] * (1 - fx) + v[k + 1] * fx) * (1 - fy) + (v[k + nw] * (1 - fx) + v[k + nw + 1] * fx) * fy;
    };
  };
  const lump = grid(9);
  const small = grid(3.6);
  for (let i = 0; i < W; i++) {
    const x = (i + 0.5) / dpr;
    const { top, low } = at(x);
    const slope = (at(Math.min(w, x + 3)).top - at(Math.max(0, x - 3)).top) / 6;
    const tall = low - top;
    if (tall <= 0.2) continue;
    for (let j = 0; j < H; j++) {
      const y = (j + 0.5) / dpr - up;
      const p = (j * W + i) * 4;
      if (y < top - 1 / dpr) continue;
      if (y > low) {
        // Its shadow on what it lies on.
        const d = (y - low) / CAP_PAD;
        if (d < 1) {
          px[p] = c.shadow[0];
          px[p + 1] = c.shadow[1];
          px[p + 2] = c.shadow[2];
          px[p + 3] = 255 * c.cast * (1 - d) ** 2.2 * Math.min(1, tall / 5);
        }
        if (y - low > 0.5 / dpr) continue;
      }
      // How far round the bank this spot is: 0 on its top, 1 where it curls under.
      const t = Math.min(1, Math.max(0, (y - top) / tall));
      const n = lump(x, y + up) * 0.13 + small(x, y + up) * 0.05;
      const k = t + n * (0.4 + t) + Math.max(-0.2, Math.min(0.24, slope * 0.5)) * (1 - t * 0.5);
      let col;
      if (k < 0.34) col = [c.top, c.face, smooth(k / 0.34)];
      else if (k < 0.78) col = [c.face, c.under, smooth((k - 0.34) / 0.44) * 0.82];
      else col = [c.under, c.deep, smooth((k - 0.78) / 0.26) * 0.75, 0.82];
      const [a, b, m, from] = col;
      const grain = (rnd() - 0.5) * 7;
      const rim = Math.max(0, 1 - (y - top) * 1.1) * (dark ? 0.1 : 0.5);
      for (let q = 0; q < 3; q++) {
        const base = from ? c.face[q] + (c.under[q] - c.face[q]) * from : a[q];
        let v = base + (b[q] - base) * m;
        v += (c.line[q] - v) * rim;
        px[p + q] = v + grain;
      }
      const edgeA = Math.min(1, 0.5 + (y - top) * dpr);
      const lowA = Math.min(1, 0.5 + (low - y) * dpr);
      const was = px[p + 3];
      px[p + 3] = Math.max(y > low ? was : 0, 255 * Math.max(0, Math.min(edgeA, lowA)));
    }
  }
  // Grains that catch the light.
  for (let n = 0; n < w / 22; n++) {
    const x = 6 + rnd() * (w - 12);
    const { top, low } = at(x);
    if (low - top < 5) continue;
    const y = top + (low - top) * (0.25 + rnd() * 0.45) + up;
    const p = (Math.round(y * dpr) * W + Math.round(x * dpr)) * 4;
    for (const q of [0, 4, W * 4, W * 4 + 4]) if (px[p + q + 3] === 255) px.fill(255, p + q, p + q + 3);
  }
  g.putImageData(img, 0, 0);
  return cv;
}

export const PILE_MS = 90000;
// How big the pictures are drawn: Medium, and Full once it's all come down.
export const DEEP = { medium: 0.82, full: 1.1 };
// How much of Full's lies there after ms: from Medium's (a touch more, for the
// rounding to whole pixels) to all of it, faster at first.
export const pileAt = (ms) => {
  const from = DEEP.medium / DEEP.full + 0.035;
  return from + (1 - from) * (1 - (1 - Math.min(1, ms / PILE_MS)) ** 1.6);
};
