// Draws the frost for winter's page corners (src/components/winter/Frost.jsx)
// once, into one small picture: src/components/winter/frost.webp. White on
// see-through; frostDraw.js tints it for light and dark pages. Also writes how
// wide each plume is (src/frostShape.js), to keep them off the page's words.
//
// Real frost on a window grows as plumes: a curved stem with hundreds of
// feathers so close together that they overlap, each with hair-thin barbs, and
// past them single needles. So: 5 plumes and 3 needles, one per row, each
// growing from the left edge to the right.
//
//   node scripts/make-frost.mjs            writes the picture
//   node scripts/make-frost.mjs --look F   also a big preview on dark, to F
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
const W = 360; // one plume's cell
const H = 120;
const N = 8;
const BINS = 16;

const browser = await playwright().chromium.launch();
const page = await browser.newPage();
const [webp, look, shape] = await page.evaluate(
  async ([W, H, N, BINS]) => {
    // The same picture every time.
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const cv = new OffscreenCanvas(W, H * N);
    const g = cv.getContext('2d');
    g.lineCap = 'round';
    const line = (x0, y0, x1, y1, bend, w, a) => {
      g.globalAlpha = a;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x0, y0);
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      g.quadraticCurveTo(mx - (y1 - y0) * bend, my + (x1 - x0) * bend, x1, y1);
      g.stroke();
    };
    // A feather: a curved stem with hair-thin barbs close together, widest a third of the way
    // along and thinning out to a point. Returns points along the stem.
    const env = (t) => Math.pow(Math.min(1, t / 0.3), 0.7) * Math.pow(1 - t, 0.8);
    const feather = (x, y, ang, len, wide, curve, alpha, stem, gap = 1.3) => {
      const n = Math.max(6, Math.round(len / gap));
      const pts = [];
      let a = ang;
      const wob = rnd() * 6;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        a += curve / n + Math.sin(t * 9 + wob) * 0.002;
        const nx = x + Math.cos(a) * (len / n);
        const ny = y + Math.sin(a) * (len / n);
        line(x, y, nx, ny, 0, stem * (1 - t) + 0.3, alpha * (0.95 - t * 0.3));
        for (const side of [-1, 1]) {
          const l = wide * env(t) * (0.6 + rnd() * 0.45);
          if (l < 0.7) continue;
          const b = a + side * (0.8 - t * 0.28 + (rnd() - 0.5) * 0.12);
          line(nx, ny, nx + Math.cos(b) * l, ny + Math.sin(b) * l, -side * 0.12, 0.42, alpha * (0.3 + rnd() * 0.45));
        }
        x = nx;
        y = ny;
        pts.push([x, y, a, t]);
      }
      return pts;
    };
    // A frond: a feather whose own feathers come so close together that they overlap, like a
    // fern's, uneven in length, with a few that stick out past the rest.
    const frond = (y, ang, len, wide, curve, gappy = 0) => {
      const pts = feather(2, y, ang, len, wide * 0.3, curve, 0.9, 1.1);
      let next = 0.03;
      let side = 1;
      for (const [px, py, a, t] of pts) {
        if (t < next || t > 0.93) continue;
        next = t + 0.014 + rnd() * 0.016;
        side = -side;
        if (rnd() < gappy) continue;
        const l = wide * env(t) * (0.62 + rnd() * 0.45) * (rnd() < 0.12 ? 1.35 : 1);
        if (l > 4) feather(px, py, a + side * (0.84 - t * 0.3 + (rnd() - 0.5) * 0.1), l, l * 0.17 + 1, -side * (0.25 + rnd() * 0.3), 0.55 + rnd() * 0.35, 0.5, 1.5);
      }
    };
    g.strokeStyle = '#fff';
    const cell = (i, draw) => {
      g.save();
      g.beginPath();
      g.rect(0, H * i, W, H);
      g.clip();
      g.translate(0, H * i + H / 2);
      draw();
      g.restore();
    };
    cell(0, () => frond(4, 0.1, 345, 62, -0.3));
    cell(1, () => frond(-4, -0.12, 335, 54, 0.4));
    cell(2, () => frond(2, 0.05, 345, 44, -0.2, 0.12));
    cell(3, () => frond(-2, -0.06, 330, 66, 0.2, 0.08));
    cell(4, () => frond(6, 0.16, 335, 38, -0.5, 0.2));
    // Needles, for the far ends: two or three spikes from one foot, hardly any barbs.
    for (const i of [5, 6, 7])
      cell(i, () => {
        const k = i - 5;
        feather(2, 0, [0.02, -0.03, 0.01][k], 350, 7 - k, [-0.06, 0.1, 0.04][k], 0.95, 1.5, 2.2);
        feather(2, 0, [0.16, -0.2, 0.12][k], 170 + rnd() * 60, 5, [-0.05, 0.08, -0.1][k], 0.8, 1, 2);
        if (k < 2) feather(2, 0, [-0.2, 0.17][k], 110 + rnd() * 50, 4, 0, 0.7, 0.9, 2);
      });
    const b64 = async (c, type, q) => {
      const buf = new Uint8Array(await (await c.convertToBlob({ type, quality: q })).arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
      return btoa(s);
    };
    // How far each plume reaches to either side of the line it grows along, in px of the
    // cell, for each sixteenth of the way: what frostFit.js keeps clear of the page.
    const data = g.getImageData(0, 0, W, H * N).data;
    const shape = Array.from({ length: N }, (_, i) =>
      Array.from({ length: BINS }, (_, b) => {
        let up = 0;
        let down = 0;
        for (let x = Math.floor((b * W) / BINS); x < ((b + 1) * W) / BINS; x++)
          for (let y = 0; y < H; y++)
            if (data[((H * i + y) * W + x) * 4 + 3] > 16) {
              up = Math.max(up, H / 2 - y);
              down = Math.max(down, y + 1 - H / 2);
            }
        return [up, down];
      }),
    );
    const big = new OffscreenCanvas(W * 3, H * N * 1.5);
    const bg = big.getContext('2d');
    bg.fillStyle = '#16304f';
    bg.fillRect(0, 0, big.width, big.height);
    for (let i = 0; i < N; i++) bg.drawImage(cv, 0, H * i, W, H, (i % 2) * W * 1.5, Math.floor(i / 2) * H * 1.5, W * 1.5, H * 1.5 * 1);
    return [await b64(cv, 'image/webp', 0.5), await b64(big, 'image/png'), shape];
  },
  [W, H, N, BINS],
);
await browser.close();
const out = new URL('../src/components/winter/frost.webp', import.meta.url);
writeFileSync(out, Buffer.from(webp, 'base64'));
console.log(`src/components/winter/frost.webp: ${(Buffer.from(webp, 'base64').length / 1024).toFixed(1)} KB, ${W}x${H * N}`);
writeFileSync(
  new URL('../src/frostShape.js', import.meta.url),
  `// Made by scripts/make-frost.mjs with frost.webp: the size of a plume's cell, and\n// how far each plume reaches to either side of its line, for each ${BINS}th of the way.\nexport const CELL = { w: ${W}, h: ${H} };\nexport const SHAPE = [\n${shape.map((r) => `  ${JSON.stringify(r)},`).join('\n')}\n];\n`,
);
const at = process.argv.indexOf('--look');
if (at > 0) writeFileSync(process.argv[at + 1], Buffer.from(look, 'base64'));
