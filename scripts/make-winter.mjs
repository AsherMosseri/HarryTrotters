// Draws the pieces of winter's landscape once, into one picture:
// src/components/winter/winter.webp: five snowy pines, a log cabin and the
// snowbot (a snowman somebody built to look like a robot). world.js puts them
// into the scenes: Today's band, and the horizon behind every page. Also writes
// where each piece is (src/winterParts.js).
//
//   node scripts/make-winter.mjs            writes the picture
//   node scripts/make-winter.mjs --look F   also a preview on night blue, to F
import { createRequire } from 'module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
function playwright() {
  for (const paths of [null, ['/opt/node-tools/node_modules'], ['/usr/local/lib/node_modules']]) {
    try {
      return require(paths ? require.resolve('playwright', { paths }) : 'playwright');
    } catch {
      /* next */
    }
  }
  throw new Error('Playwright is needed (npm i -g playwright, or /opt/node-tools)');
}

// Runs in the page. The same seed always draws the same picture.
function painter(seed0) {
  let seed = seed0;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  // A bough: out from the trunk, drooping under its snow. dir -1..1 (0: toward you).
  function bough(g, x, y, len, dir, droop, light, snowy = 1) {
    const steps = Math.max(8, Math.round(len / 1.8));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      // out, down, and the tip turning up a little
      pts.push([x + dir * len * t, y + len * (droop * t * (1.5 - 0.62 * t * t) - 0.08 * Math.sin(t * 3)), t]);
    }
    const thick = Math.max(3.5, 5 + len * 0.17);
    const dark = [7, 22, 34];
    const lit = mix([18, 50, 58], [58, 104, 104], light);
    g.lineCap = 'round';
    for (let pass = 0; pass < 3; pass++)
      for (const [px, py, t] of pts) {
        const body = Math.min(1, t * 2 + 0.35) * (1 - t ** 3 * 0.65);
        for (let k = 0; k < 3; k++) {
          const l = thick * body * (0.5 + rnd() * 0.8) * [1.25, 1, 0.62][pass];
          const a = Math.PI / 2 - dir * (0.2 + rnd() * 0.9) + (rnd() - 0.5) * 0.8;
          const c = mix(dark, lit, pass === 0 ? rnd() * 0.15 : pass === 1 ? 0.15 + rnd() * 0.4 : 0.4 + rnd() * 0.6);
          g.strokeStyle = css(c, 0.95);
          g.lineWidth = 0.8 + rnd() * 0.8;
          g.beginPath();
          const ox = px + (rnd() - 0.5) * 3;
          g.moveTo(ox, py - 1);
          g.quadraticCurveTo(ox + Math.cos(a) * l * 0.5 + dir * 2, py + Math.sin(a) * l * 0.35, ox + Math.cos(a) * l * 0.8 + dir * l * 0.3, py + Math.sin(a) * l);
          g.stroke();
        }
      }
    // snow lying on it in uneven pads: blue below, white on top
    const pads = [];
    let t = rnd() * 0.25;
    while (t < 0.97) {
      const run = 0.22 + rnd() * 0.46;
      if (rnd() < snowy) pads.push([t, Math.min(1.02, t + run)]);
      t += run + rnd() * 0.08;
    }
    for (const [t0, t1] of pads) {
      const top = [];
      const low = [];
      const n = 9;
      const fat = thick * (0.5 + rnd() * 0.36) * (1 - t0 * 0.35);
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const p = pts[Math.min(steps, Math.max(0, Math.round((t0 + (t1 - t0) * u) * steps)))];
        const e = Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2));
        top.push([p[0], p[1] - fat * 0.62 * e * (0.8 + rnd() * 0.4)]);
        low.push([p[0], p[1] + fat * 0.5 * e * (0.5 + rnd() * 0.9)]);
      }
      const shape = (dy, sq) => {
        const all = [...top.map(([a, b], i) => [a, b + dy]), ...low.map(([a, b], i) => [a, top[i][1] + (b - top[i][1]) * sq + dy]).reverse()];
        g.beginPath();
        all.forEach(([a, b], i) => {
          const [c, d] = all[(i + 1) % all.length];
          g[i ? 'quadraticCurveTo' : 'moveTo'](...(i ? [a, b, (a + c) / 2, (b + d) / 2] : [(a + c) / 2, (b + d) / 2]));
        });
        g.closePath();
        g.fill();
      };
      g.fillStyle = css([12, 34, 58], 0.6);
      shape(2.2, 1.05);
      g.fillStyle = css(mix([84, 116, 166], [128, 160, 208], light));
      shape(0, 1);
      g.fillStyle = css(mix([132, 162, 206], [202, 220, 244], light));
      shape(-0.3, 0.72);
      g.fillStyle = css(mix([172, 196, 230], [244, 249, 255], light));
      shape(-0.2, 0.4);
    }
  }
  function pine(g, cx, base, h, wide, lean = 0) {
    // trunk
    g.fillStyle = css([26, 26, 36]);
    g.fillRect(cx - h * 0.016, base - h * 0.12, h * 0.032, h * 0.12);
    const tiers = Math.round(6 + h / 62);
    const at = (t) => cx + lean * t * h; // t 0 at base, 1 at top
    // a dark heart so no sky shows through
    g.fillStyle = css([8, 23, 37]);
    g.beginPath();
    g.moveTo(at(1), base - h * 0.96);
    g.lineTo(cx + h * wide * 0.5, base - h * 0.1);
    g.lineTo(cx - h * wide * 0.5, base - h * 0.1);
    g.fill();
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1); // 0 bottom … 1 top
      const y = base - h * (0.13 + 0.82 * t);
      const half = h * wide * (1 - t) ** 0.92 * (0.8 + rnd() * 0.32) + 5;
      const n = Math.max(2, Math.round(2.4 + (1 - t) * 3.4));
      const list = [];
      for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
        const d = s * (0.18 + 0.82 * ((k + 0.5 + (rnd() - 0.5) * 0.6) / n));
        list.push([d, half * (0.82 + rnd() * 0.3)]);
      }
      list.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
      for (const [d, l] of list) {
        const front = 1 - Math.abs(d);
        bough(g, at(t) + (rnd() - 0.5) * 3, y + front * h * 0.02 + (rnd() - 0.5) * 4, Math.max(6, l * (0.55 + 0.45 * Math.abs(d))), d, 0.3 + front * 0.6 + rnd() * 0.14, (0.5 - d * 0.5) * (0.6 + rnd() * 0.4), 0.86);
      }
    }
    // the tip
    g.strokeStyle = css([30, 60, 74]);
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(at(0.95), base - h * 0.94); g.lineTo(at(1), base - h * 1.0); g.stroke();
  }

  // ---- a ball of snow, lit from the upper left ----
  function ball(g, x, y, rx, ry) {
    const s = g.createRadialGradient(x - rx * 0.38, y - ry * 0.45, rx * 0.1, x - rx * 0.1, y - ry * 0.1, rx * 1.25);
    s.addColorStop(0, '#ffffff'); s.addColorStop(0.35, '#eaf2fd'); s.addColorStop(0.7, '#b3c9ea'); s.addColorStop(1, '#6d8dc2');
    g.fillStyle = s;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
    // a little grain
    g.save(); g.clip();
    for (let i = 0; i < rx * 3; i++) { g.fillStyle = rnd() < 0.6 ? 'rgba(255,255,255,0.35)' : 'rgba(96,130,186,0.1)'; g.beginPath(); g.arc(x + (rnd() * 2 - 1) * rx, y + (rnd() * 2 - 1) * ry, 0.5 + rnd() * 1, 0, 7); g.fill(); }
    g.restore();
  }
  const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  // The snowbot: a snowman somebody built to look like a robot. 200 x 270, feet at (100, 262).
  function snowbot(g) {
    // stick arms
    const stick = (pts, w) => { g.strokeStyle = '#2b2430'; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.stroke(); g.strokeStyle = 'rgba(214,228,248,0.85)'; g.lineWidth = w * 0.42; g.beginPath(); pts.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](a - 0.4, b - w * 0.42)); g.stroke(); };
    stick([[52, 158], [30, 140], [14, 116]], 5); stick([[21, 127], [8, 122]], 3.4); stick([[17, 120], [22, 104]], 3.4);
    stick([[148, 158], [170, 150], [188, 156]], 5); stick([[178, 152], [190, 142]], 3.4);
    ball(g, 100, 213, 62, 50);
    ball(g, 100, 150, 48, 40);
    // buttons: hex nuts
    for (const y of [142, 160, 178]) { g.fillStyle = '#39465e'; g.beginPath(); for (let i = 0; i < 6; i++) g[i ? 'lineTo' : 'moveTo'](100 + Math.cos(i * Math.PI / 3) * 5.6, y + Math.sin(i * Math.PI / 3) * 5.6); g.fill(); g.fillStyle = '#9fb3d1'; g.beginPath(); g.arc(100, y, 2.3, 0, 7); g.fill(); }
    // head: a block of packed snow
    const h = g.createLinearGradient(58, 48, 146, 122); h.addColorStop(0, '#ffffff'); h.addColorStop(0.45, '#e2ecfa'); h.addColorStop(1, '#8aa6d3');
    g.fillStyle = '#7f9bc9'; round(g, 47, 78, 10, 22, 4); g.fill(); round(g, 143, 78, 10, 22, 4); g.fill();
    g.fillStyle = h; round(g, 54, 52, 92, 70, 22); g.fill();
    // visor and eyes
    g.fillStyle = '#16233c'; round(g, 66, 68, 68, 38, 15); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.09)'; round(g, 69, 70, 62, 13, 8); g.fill();
    for (const x of [85, 115]) { const e = g.createRadialGradient(x, 85, 0, x, 85, 15); e.addColorStop(0, 'rgba(110,235,255,0.75)'); e.addColorStop(1, 'rgba(110,235,255,0)'); g.fillStyle = e; g.fillRect(x - 15, 70, 30, 30); g.fillStyle = '#b9f6ff'; g.beginPath(); g.ellipse(x, 85, 5, 7, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - 1.6, 82, 1.8, 0, 7); g.fill(); }
    g.strokeStyle = '#8be6f7'; g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath(); g.arc(100, 91, 7, 0.35, Math.PI - 0.35); g.stroke();
    // antenna
    g.strokeStyle = '#4b5a75'; g.lineWidth = 4; g.beginPath(); g.moveTo(100, 52); g.lineTo(100, 28); g.stroke();
    const a = g.createRadialGradient(98, 20, 1, 100, 22, 10); a.addColorStop(0, '#fff'); a.addColorStop(0.4, '#ffd27a'); a.addColorStop(1, '#f09a2e'); g.fillStyle = a; g.beginPath(); g.arc(100, 22, 9, 0, 7); g.fill();
    // a cap of fresh snow on the head
    g.fillStyle = '#c3d6f0'; g.beginPath(); g.moveTo(58, 66); g.bezierCurveTo(56, 42, 82, 40, 100, 43); g.bezierCurveTo(122, 38, 146, 44, 143, 64); g.bezierCurveTo(134, 56, 128, 66, 119, 59); g.bezierCurveTo(108, 54, 98, 65, 86, 58); g.bezierCurveTo(76, 56, 70, 68, 58, 66); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(59, 61); g.bezierCurveTo(58, 40, 84, 37, 100, 40); g.bezierCurveTo(122, 35, 145, 42, 142, 58); g.bezierCurveTo(130, 50, 126, 58, 117, 53); g.bezierCurveTo(106, 49, 97, 58, 86, 52); g.bezierCurveTo(76, 51, 70, 62, 59, 61); g.fill();
    // scarf
    g.fillStyle = '#8f1d2a'; g.beginPath(); g.moveTo(62, 117); g.bezierCurveTo(80, 130, 122, 130, 139, 116); g.lineTo(142, 127); g.bezierCurveTo(122, 142, 80, 142, 58, 128); g.fill();
    g.fillStyle = '#d23a45'; g.beginPath(); g.moveTo(62, 115); g.bezierCurveTo(80, 128, 122, 128, 139, 114); g.lineTo(141, 122); g.bezierCurveTo(122, 136, 80, 136, 59, 123); g.fill();
    g.save(); g.translate(126, 126); g.rotate(-0.22); g.fillStyle = '#c42f3b'; round(g, -9, 0, 18, 44, 4); g.fill(); g.fillStyle = '#f3dfd6'; g.fillRect(-9, 27, 18, 4); g.fillRect(-9, 34, 18, 3); g.strokeStyle = '#c42f3b'; g.lineWidth = 2.4; for (let i = -7; i <= 7; i += 3.5) { g.beginPath(); g.moveTo(i, 43); g.lineTo(i + 0.6, 51); g.stroke(); } g.restore();
    g.fillStyle = '#b32a36'; round(g, 114, 117, 22, 17, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.16)'; round(g, 116, 118, 14, 6, 3); g.fill();
    // stripes on the wrap
    g.fillStyle = 'rgba(243,223,214,0.85)'; for (const [x, y, r] of [[76, 122, 0.35], [92, 126.5, 0.1]]) { g.save(); g.translate(x, y); g.rotate(r); g.fillRect(-2, -4, 4, 9); g.restore(); }
  }
  // The cabin: logs, deep snow on the roof, light in the windows. 300 x 220, ground at y 206.
  function cabin(g) {
    const log = (x0, x1, y, h, c0, c1) => { const l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, c0); l.addColorStop(1, c1); g.fillStyle = l; g.fillRect(x0, y, x1 - x0, h); };
    // chimney (its foot is behind the roof)
    g.save(); g.translate(0, -18);
    g.fillStyle = '#3c3947'; g.fillRect(196, 34, 30, 56);
    for (let r = 0; r < 6; r++) for (let k = 0; k < 3; k++) { g.fillStyle = ['#565163', '#494555', '#625c6d'][(r * 2 + k) % 3]; g.fillRect(197 + k * 10 - (r % 2) * 4 + (r % 2 ? 1 : 0), 38 + r * 8, 8.6, 6.4); }
    g.restore();
    // side wall and front wall
    for (let y = 122; y < 206; y += 10) log(118, 268, y, 10, '#5a3f38', '#2f2228');
    // front gable
    g.save(); g.beginPath(); g.moveTo(30, 206); g.lineTo(30, 122); g.lineTo(78, 58); g.lineTo(126, 122); g.lineTo(126, 206); g.closePath(); g.clip();
    for (let y = 56; y < 206; y += 10) log(20, 130, y, 10, '#74523f', '#3f2c2c');
    const sh = g.createLinearGradient(0, 60, 0, 130); sh.addColorStop(0, 'rgba(10,18,40,0.55)'); sh.addColorStop(1, 'rgba(10,18,40,0)'); g.fillStyle = sh; g.fillRect(20, 56, 110, 80); g.restore();
    // eave shadow on the side
    const ev = g.createLinearGradient(0, 118, 0, 146); ev.addColorStop(0, 'rgba(8,14,34,0.8)'); ev.addColorStop(1, 'rgba(8,14,34,0)'); g.fillStyle = ev; g.fillRect(126, 118, 142, 28);
    // log ends at the corner
    for (let y = 124; y < 206; y += 10) { g.fillStyle = '#8a6650'; g.beginPath(); g.ellipse(126, y + 5, 4.6, 4.8, 0, 0, 7); g.fill(); g.fillStyle = '#553b33'; g.beginPath(); g.ellipse(126, y + 5, 2.2, 2.4, 0, 0, 7); g.fill(); }
    const win = (x, y, w, h, bars) => {
      g.fillStyle = '#2a1c1e'; round(g, x - 4, y - 4, w + 8, h + 8, 2); g.fill();
      const l = g.createLinearGradient(x, y, x, y + h); l.addColorStop(0, '#ffdf8f'); l.addColorStop(0.6, '#ffc058'); l.addColorStop(1, '#f7973a'); g.fillStyle = l; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,248,214,0.7)'; g.beginPath(); g.ellipse(x + w * 0.45, y + h * 0.5, w * 0.3, h * 0.32, 0, 0, 7); g.fill();
      g.fillStyle = '#3a2628'; for (let i = 1; i <= bars; i++) g.fillRect(x + (w * i) / (bars + 1) - 1.4, y, 2.8, h); g.fillRect(x, y + h / 2 - 1.4, w, 2.8);
      // snow on the sill
      g.fillStyle = '#e8f1fd'; g.beginPath(); g.moveTo(x - 7, y + h + 6); g.bezierCurveTo(x - 6, y + h - 1, x + w * 0.3, y + h - 3, x + w * 0.5, y + h - 1); g.bezierCurveTo(x + w * 0.8, y + h - 4, x + w + 6, y + h, x + w + 7, y + h + 6); g.fill();
    };
    win(150, 144, 34, 28, 1); win(212, 144, 34, 28, 1);
    // door and the little window above
    g.fillStyle = '#231719'; round(g, 58, 146, 40, 62, 3); g.fill(); const dr = g.createLinearGradient(60, 0, 96, 0); dr.addColorStop(0, '#7b2f2c'); dr.addColorStop(1, '#511d20'); g.fillStyle = dr; g.fillRect(61, 149, 34, 59);
    g.fillStyle = '#ffce6b'; round(g, 69, 156, 18, 16, 2); g.fill(); g.fillStyle = '#3a1a1c'; g.fillRect(77, 156, 2, 16); g.fillStyle = '#e4b65a'; g.beginPath(); g.arc(90, 182, 2, 0, 7); g.fill();
    g.fillStyle = '#ffc65f'; g.beginPath(); g.arc(78, 104, 9, 0, 7); g.fill(); g.strokeStyle = '#2f1f20'; g.lineWidth = 3; g.stroke(); g.lineWidth = 2; g.beginPath(); g.moveTo(69, 104); g.lineTo(87, 104); g.moveTo(78, 95); g.lineTo(78, 113); g.stroke();
    // the roof: a side slope and the front edge, under deep snow
    const slope = g.createLinearGradient(150, 36, 170, 136); slope.addColorStop(0, '#ffffff'); slope.addColorStop(0.5, '#d9e6f8'); slope.addColorStop(1, '#94afd9');
    g.fillStyle = '#5f7fb6'; g.beginPath(); g.moveTo(78, 44); g.lineTo(238, 46); g.bezierCurveTo(256, 70, 276, 106, 284, 128); g.bezierCurveTo(262, 137, 240, 128, 214, 135); g.bezierCurveTo(186, 129, 160, 138, 132, 131); g.fill();
    g.fillStyle = slope; g.beginPath(); g.moveTo(76, 38); g.bezierCurveTo(120, 30, 200, 32, 236, 38); g.bezierCurveTo(258, 64, 276, 100, 285, 124); g.bezierCurveTo(262, 131, 242, 122, 214, 129); g.bezierCurveTo(186, 123, 160, 132, 130, 125); g.fill();
    // front edge, both sides, thick
    const edge = (dx) => { g.beginPath(); g.moveTo(78, 36); g.bezierCurveTo(78 + dx * 0.4, 52, 78 + dx * 0.8, 92, 78 + dx * 1.18, 126); g.bezierCurveTo(78 + dx * 1.2, 138, 78 + dx * 0.98, 138, 78 + dx * 0.94, 127); g.bezierCurveTo(78 + dx * 0.62, 90, 78 + dx * 0.3, 66, 78, 58); g.fill(); };
    g.fillStyle = '#7d9bcd'; g.save(); g.translate(0, 4); edge(-54); edge(54); g.restore();
    g.fillStyle = '#f4f8ff'; edge(-54); g.fillStyle = '#d3e1f6'; edge(54);
    // chimney's snow
    g.save(); g.translate(0, -18);
    g.fillStyle = '#a9c0e4'; round(g, 191, 30, 40, 10, 5); g.fill(); g.fillStyle = '#f7fbff'; g.beginPath(); g.moveTo(190, 35); g.bezierCurveTo(192, 22, 208, 24, 212, 23); g.bezierCurveTo(226, 22, 232, 28, 232, 35); g.fill(); g.restore();
    // icicles along the eave
    for (let x = 142; x < 276; x += 6 + rnd() * 10) { const l = 4 + rnd() * 9; g.fillStyle = 'rgba(214,232,252,0.85)'; g.beginPath(); g.moveTo(x - 1.8, 126); g.lineTo(x + 1.8, 126); g.lineTo(x, 128 + l); g.fill(); }
  }
  return { pine, bough, rnd, snowbot, cabin };
}

// Where each piece goes: [x, y, w, h], and foot, the ground line inside it.
const TREES = [
  { seed: 3, h: 330, wide: 0.25 },
  { seed: 11, h: 315, wide: 0.22 },
  { seed: 29, h: 330, wide: 0.19, lean: 0.01 },
  { seed: 41, h: 290, wide: 0.27 },
  { seed: 57, h: 240, wide: 0.29, lean: -0.01 },
];
const PARTS = {};
let x = 0;
TREES.forEach((t, i) => {
  const w = Math.ceil(t.h * t.wide * 2.5) + 16;
  PARTS[`pine${i + 1}`] = { x, y: 0, w, h: 350, foot: 340 };
  x += w;
});
PARTS.bot = { x, y: 0, w: 200, h: 270, foot: 260 };
PARTS.cabin = { x: x + 200, y: 0, w: 300, h: 220, foot: 206 };
const W = x + 500;
const H = 350;

const browser = await playwright().chromium.launch();
const page = await browser.newPage();
await page.addScriptTag({ content: `window.painter = ${painter}` });
const [webp, look] = await page.evaluate(
  async ([W, H, PARTS, TREES]) => {
    const cv = new OffscreenCanvas(W, H);
    const g = cv.getContext('2d');
    TREES.forEach((t, i) => {
      const p = PARTS[`pine${i + 1}`];
      window.painter(t.seed).pine(g, p.x + p.w / 2, p.foot, t.h, t.wide, t.lean || 0);
    });
    const put = (p, draw) => {
      g.save();
      g.translate(p.x, p.y);
      draw();
      g.restore();
    };
    put(PARTS.bot, () => window.painter(5).snowbot(g));
    put(PARTS.cabin, () => window.painter(5).cabin(g));
    const b64 = async (c, type, quality) => {
      const buf = new Uint8Array(await (await c.convertToBlob({ type, quality })).arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
      return btoa(s);
    };
    const big = new OffscreenCanvas(W, H);
    const bg = big.getContext('2d');
    bg.fillStyle = '#1a3058';
    bg.fillRect(0, 0, W, H);
    bg.drawImage(cv, 0, 0);
    return [await b64(cv, 'image/webp', 0.72), await b64(big, 'image/png')];
  },
  [W, H, PARTS, TREES],
);
await browser.close();
const bytes = Buffer.from(webp, 'base64');
writeFileSync(new URL('../src/components/winter/winter.webp', import.meta.url), bytes);
writeFileSync(
  new URL('../src/winterParts.js', import.meta.url),
  `// Made by scripts/make-winter.mjs with winter.webp: where each piece is in the\n// picture, and foot: the ground line inside it.\nexport const PARTS = {\n${Object.entries(PARTS)
    .map(([k, p]) => `  ${k}: { x: ${p.x}, y: ${p.y}, w: ${p.w}, h: ${p.h}, foot: ${p.foot} },`)
    .join('\n')}\n};\n`,
);
console.log(`src/components/winter/winter.webp: ${(bytes.length / 1024).toFixed(1)} KB, ${W}x${H}`);
const at = process.argv.indexOf('--look');
if (at > 0) writeFileSync(process.argv[at + 1], Buffer.from(look, 'base64'));
