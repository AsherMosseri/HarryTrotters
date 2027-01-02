// Winter's landscape (4.0), painted once onto a canvas and kept: Today's band
// (kind 'band', always night), and the horizon behind every page (kind 'page',
// night or a pale morning). Layers from far to near: sky, moon and stars,
// mountains, rows of pines fading into the distance, snowy hills with a cabin,
// and a bank up front with the snowbot and the big pines. The pieces are in
// winter.webp (scripts/make-winter.mjs); the land and the light are drawn here.
//
// A page's horizon sits behind words, so its colors stay close to the page's
// own (PAGE below; scripts/check-deco.mjs measures the contrast).
import { PARTS } from '../../winterParts.js';
import atlasUrl from './winter.webp';

let atlas = null;
export const loadWorld = () =>
  (atlas ||= new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => {
      atlas = null;
      no(new Error('winter'));
    };
    img.src = atlasUrl;
  }));

const maker = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const rgba = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// Each layer of land: [the snow on its crest, its shade below], the haze its
// pines fade into, and how much of it (0 to 1).
const BAND = {
  sky: [[6, 14, 36], [14, 36, 80], [58, 96, 156]],
  star: 1,
  moon: [246, 250, 255],
  glow: [170, 205, 255],
  peaks: [[126, 158, 208], [58, 92, 150]],
  rows: [
    { snow: [[104, 138, 192], [70, 104, 160]], haze: [62, 98, 156], mist: 0.72 },
    { snow: [[178, 202, 236], [104, 138, 192]], haze: [40, 72, 128], mist: 0.42 },
    { snow: [[236, 244, 255], [132, 164, 214]], haze: [20, 44, 90], mist: 0.12 },
  ],
  front: [[66, 104, 168], [22, 48, 100], [13, 31, 66]],
  rim: [214, 230, 252],
  warm: 1,
  life: 0.03,
  bot: { haze: [52, 86, 148], mist: 0.56, light: 0.7 },
};
const NIGHT = {
  star: 0.8,
  moon: [138, 160, 198],
  glow: [92, 132, 200],
  peaks: [[36, 56, 92], [22, 39, 70]],
  rows: [
    { snow: [[31, 50, 83], [23, 39, 69]], haze: [23, 39, 69], mist: 0.86 },
    { snow: [[38, 59, 96], [25, 42, 74]], haze: [18, 32, 59], mist: 0.84 },
    { snow: [[46, 68, 107], [27, 45, 79]], haze: [15, 27, 51], mist: 0.8 },
  ],
  front: [[48, 71, 111], [24, 41, 72], [16, 29, 52]],
  rim: [66, 92, 138],
  warm: 0.5,
  life: 0.55,
  bot: { haze: [26, 43, 78], mist: 0.72, light: 0.6 },
};
const DAY = {
  star: 0,
  glow: [255, 214, 178],
  peaks: [[226, 235, 249], [208, 221, 242]],
  rows: [
    { snow: [[232, 240, 251], [216, 227, 245]], haze: [206, 220, 242], mist: 0.88 },
    { snow: [[241, 246, 254], [217, 229, 246]], haze: [196, 212, 238], mist: 0.86 },
    { snow: [[248, 251, 255], [212, 225, 245]], haze: [186, 205, 234], mist: 0.84 },
  ],
  front: [[252, 254, 255], [222, 232, 248], [214, 226, 245]],
  rim: [255, 255, 255],
  warm: 0.4,
  life: 0.58,
  bot: { haze: [200, 216, 241], mist: 0.66, light: 0.55 },
};

// A ridge: a line of hills across w, from its own seed. Returns y at x.
function ridge(seed, base, amp, span) {
  const r = maker(seed * 7919);
  const waves = [1, 0.52, 0.27].map((k) => ({ k, f: (Math.PI * 2) / (span * k), p: r() * 7 }));
  return (x) => base - amp * waves.reduce((n, v) => n + v.k * Math.sin(x * v.f + v.p), 0) * 0.56;
}
function fillBelow(g, y, w, bottom, step = 4) {
  g.beginPath();
  g.moveTo(0, bottom);
  for (let x = 0; x <= w + step; x += step) g.lineTo(x, y(x));
  g.lineTo(w + step, bottom);
  g.closePath();
  g.fill();
}

// The pieces in one tint: haze laid over them, as thick as the distance. There's
// one canvas for it, so a tint is only good until the next one. ids: the pieces
// needed.
const PINES = ['pine1', 'pine2', 'pine3', 'pine4', 'pine5'];
let tint = null;
function tinted(img, haze, mist, ids) {
  const c = (tint ||= document.createElement('canvas'));
  if (!c.width || c.width !== img.naturalWidth) {
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
  }
  const g = c.getContext('2d');
  g.fillStyle = rgba(haze, mist);
  for (const { x, y, w, h } of ids.map((id) => PARTS[id])) {
    g.globalCompositeOperation = 'copy';
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.drawImage(img, x, y, w, h, x, y, w, h);
    g.globalCompositeOperation = 'source-atop';
    g.fillRect(x, y, w, h);
    g.restore();
  }
  return c;
}
// A picture is done: the canvas gives its memory back.
const untint = () => {
  if (tint) tint.width = tint.height = 0;
};
const stand = (g, pic, id, x, y, tall, flip = false) => {
  const p = PARTS[id];
  const k = tall / p.foot;
  g.save();
  g.translate(x, y);
  g.scale(flip ? -k : k, k);
  g.drawImage(pic, p.x, p.y, p.w, p.h, -p.w / 2, -p.foot, p.w, p.h);
  g.restore();
};

function stars(g, w, h, n, alpha, seed) {
  const r = maker(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() ** 1.3 * h;
    const s = 0.35 + r() ** 3 * 1.05;
    const a = alpha * (0.3 + r() * 0.7) * (1 - (y / h) * 0.7);
    g.fillStyle = rgba(r() < 0.8 ? [230, 239, 255] : [255, 232, 204], a);
    g.beginPath();
    g.arc(x, y, s, 0, 7);
    g.fill();
    if (s > 1.2) {
      // The bright ones have a soft halo and a thin cross.
      const o = g.createRadialGradient(x, y, 0, x, y, s * 4.5);
      o.addColorStop(0, rgba([190, 214, 255], a * 0.45));
      o.addColorStop(1, rgba([190, 214, 255], 0));
      g.fillStyle = o;
      g.fillRect(x - s * 4.5, y - s * 4.5, s * 9, s * 9);
      g.fillStyle = rgba([240, 246, 255], a * 0.6);
      g.fillRect(x - s * 3.2, y - 0.25, s * 6.4, 0.5);
      g.fillRect(x - 0.25, y - s * 3.2, 0.5, s * 6.4);
    }
  }
}

// A crescent with its dark side just showing.
function moon(g, x, y, r, color, glow, bright) {
  const halo = (size, a) => {
    const o = g.createRadialGradient(x, y, r * 0.6, x, y, r * size);
    o.addColorStop(0, rgba(glow, a));
    o.addColorStop(0.4, rgba(glow, a * 0.35));
    o.addColorStop(1, rgba(glow, 0));
    g.fillStyle = o;
    g.fillRect(x - r * size, y - r * size, r * size * 2, r * size * 2);
  };
  halo(7, 0.2 * bright);
  halo(2.6, 0.36 * bright);
  g.fillStyle = rgba(glow, 0.13 * bright);
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  const c = document.createElement('canvas');
  const k = 4;
  c.width = c.height = Math.ceil(r * 2.2 * k);
  const m = c.getContext('2d');
  m.scale(k, k);
  m.translate(r * 1.1, r * 1.1);
  m.fillStyle = rgba(color);
  m.beginPath();
  m.arc(0, 0, r, 0, 7);
  m.fill();
  m.globalCompositeOperation = 'destination-out';
  m.beginPath();
  m.arc(r * 0.46, -r * 0.3, r * 0.92, 0, 7);
  m.fill();
  g.drawImage(c, x - r * 1.1, y - r * 1.1, r * 2.2, r * 2.2);
}

// Mountains: two ranges, one behind the other. Each is a broken line (split
// again and again, a little off each time), with snow lit from the left on
// every slope that faces it and blue shade on the ones that don't.
function mountains(g, w, base, tall, [lit, shade], seed) {
  for (const [back, k] of [[1, 1], [0, 0.72]]) {
    const r = maker(seed * 31 + back * 977);
    let pts = [[-tall, base - tall * 0.3 * k]];
    let up = true;
    while (pts[pts.length - 1][0] < w + tall) {
      const [x] = pts[pts.length - 1];
      pts.push([x + tall * (0.7 + r() * 1.1), base - tall * k * (up ? 0.62 + r() * 0.42 : 0.2 + r() * 0.22)]);
      up = !up;
    }
    for (let n = 0, off = 0.13; n < 4; n++, off *= 0.52) {
      const next = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        next.push(a, [(a[0] + b[0]) / 2 + (r() - 0.5) * tall * off, (a[1] + b[1]) / 2 + (r() - 0.5) * tall * off * 1.7]);
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    const top = back ? mix(lit, shade, 0.45) : lit;
    const low = back ? mix(shade, lit, 0.1) : shade;
    const s = g.createLinearGradient(0, base - tall * k, 0, base);
    s.addColorStop(0, rgba(top));
    s.addColorStop(1, rgba(low));
    g.fillStyle = s;
    g.beginPath();
    g.moveTo(-tall, base + tall);
    for (const p of pts) g.lineTo(...p);
    g.lineTo(w + tall * 2, base + tall);
    g.fill();
    // Slopes facing away: a shadow that runs down from the ridge and thins out.
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const fall = (b[1] - a[1]) / Math.max(1, b[0] - a[0]);
      if (fall < 0.12) continue;
      const deep = tall * k * (0.3 + r() * 0.45);
      const o = g.createLinearGradient(0, a[1], 0, a[1] + deep);
      o.addColorStop(0, rgba(low, Math.min(0.85, fall * 1.1)));
      o.addColorStop(1, rgba(low, 0));
      g.fillStyle = o;
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      g.lineTo(b[0] + deep * 0.34, a[1] + deep);
      g.lineTo(a[0] + deep * 0.12, a[1] + deep);
      g.fill();
    }
  }
}

// A hill of snow: light along its crest, blue in its hollows.
function hill(g, y, w, h, [lit, shade], deep, rim, rimAlpha) {
  let top = h;
  for (let x = 0; x <= w; x += 12) top = Math.min(top, y(x));
  const s = g.createLinearGradient(0, top, 0, top + deep);
  s.addColorStop(0, rgba(lit));
  s.addColorStop(1, rgba(shade));
  g.fillStyle = s;
  fillBelow(g, y, w, h);
  if (rim) {
    g.strokeStyle = rgba(rim, rimAlpha);
    g.lineWidth = 0.9;
    g.beginPath();
    for (let x = 0; x <= w + 4; x += 4) g[x ? 'lineTo' : 'moveTo'](x, y(x) + 0.4);
    g.stroke();
  }
}
// Soft ripples the wind left on it.
function ripples(g, y, w, deep, color, a, seed) {
  const r = maker(seed * 77);
  for (let i = 0; i < (w * deep) / 900; i++) {
    const x = r() * w;
    const d = (0.08 + r() * 0.85) * deep;
    const len = 18 + r() * 54;
    const o = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    o.addColorStop(0, rgba(color, a * (0.4 + r() * 0.6)));
    o.addColorStop(1, rgba(color, 0));
    g.save();
    g.translate(x, y(x) + d);
    g.scale(len, 1.6 + r() * 3);
    g.fillStyle = o;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
}
function pool(g, x, y, rx, ry, color, a) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const o = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  o.addColorStop(0, rgba(color, a));
  o.addColorStop(1, rgba(color, 0));
  g.fillStyle = o;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

// Pines along a ridge: close together in groups, with open snow between them,
// each a little different.
function row(g, pic, y, w, { from = 0, step, tall, vary = 0.5, open = 0.3, seed, not = [] }) {
  const r = maker(seed * 1237);
  const p = r() * 7;
  const thick = (x) => 0.5 + 0.34 * Math.sin((x / step) * 0.31 + p) + 0.22 * Math.sin((x / step) * 0.83 + p * 2);
  for (let x = from; x < w + step; x += step * (0.45 + r() * 0.8)) {
    const [b, c, d] = [r(), r(), r()];
    const here = thick(x);
    if (here < open || not.some(([m, n]) => x > m && x < n)) continue;
    // Tallest in the middle of a group.
    const t = tall * (1 - vary * 0.6 + vary * (0.5 * b + 0.6 * Math.min(1, (here - open) * 2)));
    stand(g, pic, `pine${1 + Math.floor(c * 5)}`, x, y(x) + t * 0.03, t, d < 0.5);
  }
}

const WARM = [255, 190, 96];
// The snowbot, in hundredths of a scene: how tall he is and how far in from the
// right. Small beside the cabin, and in the blue of the snow he stands on.
const BOT = 19;
const AT = 92;

// The land, from its horizon down to h. x is counted from the right edge, where
// the cabin and the snowbot are, so a phone shows them too.
function land(g, img, w, h, u, pal, { ground, bank, peak = 46 }) {
  const night = pal.star > 0;
  const R = (x) => w - x * u;
  const wide = w > 640 * u;
  mountains(g, w, ground - 34 * u, peak * u, pal.peaks, 4);
  const pines = (n, k = 1) => tinted(img, pal.rows[n].haze, pal.rows[n].mist * k, PINES);
  // Far: a forest standing close together.
  const y1 = ridge(3, ground - 38 * u, 7 * u, 420 * u);
  row(g, pines(0), (x) => y1(x) + 3 * u, w, { step: 6.5 * u, tall: 22 * u, open: 0.16, seed: 5 });
  hill(g, y1, w, h, pal.rows[0].snow, 26 * u);
  if (night) pool(g, R(420), ground - 40 * u, 260 * u, 16 * u, pal.glow, 0.16);
  // The middle: a hill with groups of pines and the cabin.
  const y2 = ridge(8, ground - 22 * u, 8 * u, 520 * u);
  const middle = pines(1);
  row(g, middle, (x) => y2(x) + 4 * u, w, { step: 15 * u, tall: 40 * u, vary: 0.8, open: 0.5, seed: 12, not: [[R(196), R(110)]] });
  hill(g, y2, w, h, pal.rows[1].snow, 30 * u, pal.rim, 0.35);
  ripples(g, y2, w, 24 * u, pal.rows[0].snow[1], 0.3, 2);
  const cx = R(152);
  const cy = y2(cx) + 9 * u;
  if (pal.warm) pool(g, cx, cy - 14 * u, 74 * u, 40 * u, WARM, 0.36 * pal.warm);
  row(g, middle, () => cy - 2 * u, R(110), { from: R(204), step: 17 * u, tall: 50 * u, vary: 0.3, open: -1, seed: 77 });
  const cabin = tinted(img, pal.rows[2].haze, pal.warm < 1 ? pal.life : 0.05, ['cabin']);
  stand(g, cabin, 'cabin', cx, cy, 42 * u);
  if (pal.warm) {
    // Its windows stay lit whatever the haze, and light the snow outside.
    const p = PARTS.cabin;
    const k = (42 * u) / p.foot;
    const win = (x, y, ww, hh) => {
      g.fillStyle = rgba(night ? [255, 200, 104] : [255, 190, 110], pal.warm < 1 ? 0.62 : 0.95);
      g.fillRect(cx + (x - 150) * k, cy + (y - p.foot) * k, ww * k, hh * k);
    };
    win(150, 144, 15, 12.5);
    win(168, 144, 16, 12.5);
    win(150, 159.5, 15, 12.5);
    win(168, 159.5, 16, 12.5);
    win(212, 144, 15, 12.5);
    win(230, 144, 16, 12.5);
    win(212, 159.5, 15, 12.5);
    win(230, 159.5, 16, 12.5);
    win(69, 156, 8, 16);
    win(79, 156, 8, 16);
    for (const [x, a] of [[72, 0.24], [198, 0.42]]) pool(g, cx + (x - 150) * k, cy + 6 * u, 26 * u, 6 * u, WARM, a * pal.warm);
  }
  // Snow drifted against the cabin.
  const y2b = (x) => cy + 1 * u - 3.4 * u * Math.exp(-(((x - cx - 34 * u) / (13 * u)) ** 2)) - 2.6 * u * Math.exp(-(((x - cx + 27 * u) / (9 * u)) ** 2)) + (Math.abs(x - cx) > 52 * u ? (Math.abs(x - cx) - 52 * u) * 0.12 : 0);
  g.save();
  g.beginPath();
  g.rect(cx - 74 * u, 0, 148 * u, h);
  g.clip();
  hill(g, (x) => Math.max(y2b(x), y2(x) + 0.5), w, h, pal.rows[1].snow, 18 * u);
  if (pal.warm) for (const [x, a] of [[-17, 0.2], [18, 0.34]]) pool(g, cx + x * u * 0.9, cy + 5 * u, 24 * u, 5 * u, WARM, a * pal.warm);
  g.restore();
  // Nearer: a bright hill, a few pines.
  const y3 = ridge(21, ground - 9 * u, 6 * u, 610 * u);
  row(g, pines(2), (x) => y3(x) + 3 * u, w, { step: 24 * u, tall: 52 * u, vary: 0.9, open: 0.66, seed: 31, not: [[R(236), R(0)], [-9, 30 * u]] });
  hill(g, y3, w, h, pal.rows[2].snow, 24 * u, pal.rim, 0.6);
  ripples(g, y3, w, 20 * u, pal.rows[1].snow[1], 0.4, 6);
  // Up front.
  const y4 = ridge(34, ground, bank, 700 * u);
  const near = pines(2, 0.95);
  const big = [
    [30, 92, 'pine1'],
    [-2, 78, 'pine4'],
    [62, 66, 'pine2'],
    ...(wide ? [[w / u - 24, 88, 'pine3'], [w / u - 54, 62, 'pine5'], [w / u + 6, 70, 'pine2']] : [[w / u - 8, 60, 'pine3']]),
  ];
  for (const [x, t, id] of big) {
    pool(g, R(x) + 10 * u, y4(R(x)) + 1.5 * u, 30 * u, 4 * u, pal.front[2], 0.5);
    stand(g, near, id, R(x), y4(R(x)) + 5 * u, t * u);
  }
  const s = g.createLinearGradient(0, ground - bank, 0, Math.max(ground + 60 * u, h));
  s.addColorStop(0, rgba(pal.front[0]));
  s.addColorStop(Math.min(0.5, (26 * u) / (Math.max(ground + 60 * u, h) - ground + bank)), rgba(pal.front[1]));
  s.addColorStop(1, rgba(pal.front[2]));
  g.fillStyle = s;
  fillBelow(g, y4, w, h);
  g.strokeStyle = rgba(pal.rim, 0.75);
  g.lineWidth = 1.1;
  g.beginPath();
  for (let x = 0; x <= w + 4; x += 4) g[x ? 'lineTo' : 'moveTo'](x, y4(x) + 0.5);
  g.stroke();
  ripples(g, y4, w, 22 * u, pal.front[0], 0.5, 9);
  return y4;
}

// The snowbot, his shadow and his lights, standing at x, y.
function snowbot(g, img, x, y, u, pal) {
  const k = (BOT * u) / PARTS.bot.foot;
  const at = (n) => y + (n - PARTS.bot.foot) * k;
  pool(g, x + 30 * k, y - k, 120 * k, 17 * k, pal.front[2], 0.7);
  stand(g, tinted(img, pal.bot.haze, pal.bot.mist, ['bot']), 'bot', x, y, BOT * u);
  pool(g, x, at(22), 34 * k, 34 * k, WARM, 0.22);
  // His antenna and his eyes still show through the blue.
  g.fillStyle = rgba(WARM, pal.bot.light);
  g.beginPath();
  g.arc(x, at(22), 8 * k, 0, 7);
  g.fill();
  g.fillStyle = `rgba(150, 226, 255, ${pal.bot.light})`;
  for (const e of [85, 115]) {
    g.beginPath();
    g.ellipse(x + (e - 100) * k, at(85), 5 * k, 7 * k, 0, 0, 7);
    g.fill();
  }
}

// Today's band: w x h of the whole band, art: how much of the top is the scene
// (the band's words are on the dark snow below it).
export function paintBand(g, img, w, h, art) {
  const pal = BAND;
  const sky = g.createLinearGradient(0, 0, 0, art);
  sky.addColorStop(0, rgba(pal.sky[0]));
  sky.addColorStop(0.45, rgba(pal.sky[1]));
  sky.addColorStop(1, rgba(pal.sky[2]));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, art + 4);
  const u = art / 100;
  stars(g, w, art * 0.72, Math.round(w / 7), 1, 7);
  aurora(g, w, art * 0.86, 0.95);
  moon(g, w > 640 ? w * 0.6 : w * 0.24, art * 0.25, 10 * u, pal.moon, pal.glow, 1);
  const y = land(g, img, w, h, u, pal, { ground: art - 9 * u, bank: 2.6 * u, peak: 27 });
  const x = w - AT * u;
  snowbot(g, img, x, y(x) + 4 * u, u, pal);
  untint();
}

// Northern lights: a few hanging curtains, green low down, violet above.
// Drawn small and stretched: it has no edges to lose.
export function aurora(g, w, h, a) {
  const W = 420;
  const H = 120;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const m = c.getContext('2d');
  const px = m.createImageData(W, H);
  const r = maker(99);
  const LOW = [84, 240, 190];
  const HIGH = [140, 104, 240];
  const bands = [0.62, 0.5, 0.78].map((k, i) => ({ k, amp: [0.12, 0.1, 0.07][i], p: r() * 7, q: r() * 7, s: [1, 0.7, 0.55][i] }));
  for (let x = 0; x < W; x++) {
    const t = x / W;
    const ends = Math.sin(t * Math.PI) ** 0.8;
    const at = bands.map(({ k, amp, p, q, s }) => ({
      y: H * (k + amp * Math.sin(t * 8 + p) + amp * 0.5 * Math.sin(t * 19 + q)),
      tall: H * (0.36 + 0.14 * Math.sin(t * 11 + q)),
      f: s * ends * (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 46 + 4 * Math.sin(t * 6 + p) + q)) ** 1.4) * (0.55 + 0.45 * Math.sin(t * 9 + q * 2)),
    }));
    for (let y = 0; y < H; y++) {
      let sum = 0;
      let red = 0;
      let green = 0;
      let blue = 0;
      for (const b of at) {
        const d = (b.y - y) / b.tall;
        const v = b.f * (d < 0 ? Math.max(0, 1 + d * 7) ** 2 : Math.max(0, 1 - d) ** 1.7);
        const c = mix(LOW, HIGH, Math.min(1, Math.max(0, d * 1.25)));
        sum += v;
        red += c[0] * v;
        green += c[1] * v;
        blue += c[2] * v;
      }
      if (sum < 0.004) continue;
      const o = (y * W + x) * 4;
      px.data[o] = red / sum;
      px.data[o + 1] = green / sum;
      px.data[o + 2] = blue / sum;
      px.data[o + 3] = 255 * Math.min(1, sum * a);
    }
  }
  m.putImageData(px, 0, 0);
  g.save();
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, w, h);
  g.restore();
}

// Behind a page, w x h. dark: dark mode. (Its top is under the page's own color:
// .wd-back::after in winter.css.) The moon and the snowbot are
// pictures of their own (paintMoon, paintBot): Today has them in its band.
const unit = (w, small) => (small ? (w <= 760 ? 1 : 1.25) : w <= 760 ? 1.5 : Math.min(2.3, Math.max(1.8, w / 640)));
export const groundOf = (dark) => rgba((dark ? NIGHT : DAY).front[2]);
export function paintPage(g, img, w, h, dark, { small = false } = {}) {
  const pal = dark ? NIGHT : DAY;
  const phone = w <= 760;
  const u = unit(w, small);
  const ground = h - (phone ? 20 : 26) * u;
  const sky = g.createLinearGradient(0, 0, 0, h);
  if (dark) {
    sky.addColorStop(0, 'rgba(8, 18, 40, 0.86)');
    sky.addColorStop(0.55, 'rgba(12, 27, 58, 0.94)');
    sky.addColorStop(1, 'rgba(26, 48, 88, 1)');
  } else {
    sky.addColorStop(0, 'rgba(220, 233, 251, 0.8)');
    sky.addColorStop(0.29, 'rgba(220, 233, 251, 0.8)');
    sky.addColorStop(0.62, 'rgba(240, 240, 248, 0.95)');
    sky.addColorStop(0.86, 'rgba(255, 240, 230, 1)');
    sky.addColorStop(1, 'rgba(246, 240, 242, 1)');
  }
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  if (dark) {
    // (Faint enough for words to lie on them.)
    stars(g, w, h * 0.8, Math.round((w * h) / 5200), pal.star * 0.42, 7);
  } else if (!small) {
    // A low sun in the mist.
    pool(g, w * 0.3, ground - 46 * u, 240 * u, 90 * u, [255, 222, 188], 0.75);
    pool(g, w * 0.3, ground - 50 * u, 34 * u, 34 * u, [255, 247, 232], 0.95);
  }
  land(g, img, w, h, u, pal, { ground, bank: 5 * u });
  untint();
}
// Where the moon and the snowbot go on a page w wide: { right, top or bottom, size } in px.
export function places(w, h, small = false) {
  const phone = w <= 760;
  const u = unit(w, small);
  const size = Math.round(1.5 * BOT * u);
  return {
    u,
    land: Math.round((phone ? 20 : 26) * u + 80 * u), // how high the tallest pines reach
    moon: { right: (phone ? 46 : 130) - (phone ? 105 : 154), top: Math.round(h * 0.27) - (phone ? 105 : 154), size: phone ? 210 : 308 },
    bot: { right: Math.round(AT * u - size / 2), bottom: Math.round((phone ? 20 : 26) * u - 7 * u), size },
  };
}
export function paintMoon(g, size) {
  moon(g, size / 2, size / 2, size / 14, NIGHT.moon, NIGHT.glow, 0.8);
}
export function paintBot(g, img, size, u, dark) {
  snowbot(g, img, size / 2, size - 3 * u, u, dark ? NIGHT : DAY);
  untint();
}
