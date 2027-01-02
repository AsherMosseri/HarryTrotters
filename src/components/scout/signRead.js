// Reads a team's sign from a picture, on this device. The picture never goes
// anywhere: the reader (Tesseract, a ready-made one that runs in the browser)
// comes from our own site, in a folder of its own (vite.config.js), the first
// time somebody opens Pit scouting. Until then the app neither has it nor
// waits for it.
//
// A sign is a few big digits and a name, photographed at a slant in a busy
// pit. So the picture is shrunk, made gray, its shadows evened out and turned
// straight, then read a few ways; everything that was read is matched with
// the teams at this event (teamSearch.js), and it stops as soon as one fits well.
import { teamsFromSign } from '../../../functions/shared/teamSearch.js';

// Fast arithmetic in the reader (every iPhone since iOS 16.4). Older ones get
// the slower core.
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const hasSimd = () => {
  try {
    return WebAssembly.validate(SIMD);
  } catch {
    return false;
  }
};
const TYPES = { js: 'text/javascript', wasm: 'application/wasm' };

let getting = null;
const at = (file) => new URL(__READER_DIR__ + file, document.baseURI).href;
// Gets the reader's files (from the offline copy once they're there). Called
// quietly when Pit scouting opens, so it's ready when the Wi-Fi isn't.
export function getReader() {
  getting ||= (async () => {
    const core = hasSimd() ? 'core' : 'core-old';
    const names = ['worker.js', `${core}.js`, `${core}.wasm`, 'eng.traineddata.gz'];
    const files = await Promise.all(
      [...names, 'tesseract.js'].map(async (name) => {
        const res = await fetch(at(name));
        if (!res.ok) throw new Error(`${name}: ${res.status}`);
        return [name, new Blob([await res.arrayBuffer()], { type: TYPES[name.split('.').pop()] || '' })];
      }),
    );
    return { core, files: Object.fromEntries(files) };
  })().catch((e) => {
    getting = null; // asked again next time
    throw e;
  });
  return getting;
}

// The reader works in the background (a worker). It asks for its own files by
// name; they're already here, so it's handed those instead of going to the
// network again (an iPhone's offline copy doesn't always answer a worker).
let starting = null;
let worker = null;
let visit = 0; // one each time it's stopped: a start from before doesn't count
async function start() {
  const mine = visit;
  starting ||= (async () => {
    const { core, files } = await getReader();
    const url = (name) => URL.createObjectURL(files[name]);
    const map = { 'core.js': url(`${core}.js`), 'eng.traineddata.gz': url('eng.traineddata.gz'), [core === 'core' ? 'tesseract-core-simd-lstm.wasm' : 'tesseract-core-lstm.wasm']: url(`${core}.wasm`) };
    const shim = `const F=${JSON.stringify(map)},at=(u)=>F[String(u&&u.url||u).split('/').pop()]||u,f=self.fetch.bind(self),i=self.importScripts.bind(self);self.fetch=(u,o)=>f(at(u),o);self.importScripts=(...u)=>i(...u.map(at));\n`;
    const code = URL.createObjectURL(new Blob([shim, files['worker.js']], { type: TYPES.js }));
    const lib = await import(/* @vite-ignore */ url('tesseract.js'));
    const create = lib.createWorker || lib.default.createWorker;
    if (mine !== visit) throw new Error('stopped');
    const made = await create('eng', 1, { workerPath: code, workerBlobURL: false, corePath: 'https://here/core.js', langPath: 'https://here', cacheMethod: 'none', errorHandler: () => {} });
    // Left Pit scouting while it was starting: it ends here.
    if (mine !== visit) {
      made.terminate().catch(() => {});
      throw new Error('stopped');
    }
    worker = made;
    await worker.setParameters({ user_defined_dpi: '150' });
    return worker;
  })().catch((e) => {
    if (mine === visit) starting = null;
    throw e;
  });
  return starting;
}
// Done with Pit scouting: its memory goes back (an old iPhone needs it).
export function stopReader() {
  const w = worker;
  visit++;
  worker = null;
  starting = null;
  w?.terminate().catch(() => {});
}

/* ---------- the picture ---------- */
const SIDE = 1400; // the long side, in dots: big enough for a name, small enough to be quick
async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode();
    return img;
  }
}
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
// Gray, 0 to 255.
function grayOf(source, w, h) {
  const c = canvasOf(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(source, 0, 0, c.width, c.height);
  const { data } = g.getImageData(0, 0, c.width, c.height);
  const out = new Float32Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return { px: out, w: c.width, h: c.height };
}
// Sums over any box in one go.
function sums({ px, w, h }) {
  const s = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += px[y * w + x];
      s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row;
    }
  }
  return s;
}
const boxMean = (s, w, h, x, y, r) => {
  const x0 = Math.max(0, x - r);
  const y0 = Math.max(0, y - r);
  const x1 = Math.min(w, x + r + 1);
  const y1 = Math.min(h, y + r + 1);
  return (s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
};
// Shadows and light fall slowly over a sign, letters don't: each dot against
// the middle of its surroundings, then stretched.
function even(img, flip) {
  const { px, w, h } = img;
  const s = sums(img);
  const r = Math.round(Math.max(w, h) / 9);
  const out = new Float32Array(px.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = (px[y * w + x] + 24) / (boxMean(s, w, h, x, y, r) + 24);
  const some = [];
  for (let i = 0; i < out.length; i += 37) some.push(out[i]);
  some.sort((a, b) => a - b);
  const lo = some[Math.floor(some.length * 0.02)];
  const hi = some[Math.floor(some.length * 0.98)];
  for (let i = 0; i < out.length; i++) {
    const v = Math.max(0, Math.min(255, ((out[i] - lo) / (hi - lo || 1)) * 255));
    out[i] = flip ? 255 - v : v;
  }
  return { px: out, w, h };
}
function toCanvas({ px, w, h }) {
  const c = canvasOf(w, h);
  const g = c.getContext('2d');
  const d = g.createImageData(w, h);
  for (let i = 0; i < px.length; i++) {
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = px[i];
    d.data[i * 4 + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c;
}
// How far the sign leans: the turn that makes the rows of letters line up
// best (the sharpest difference between one row of dots and the next).
export function leanOf(source, w, h) {
  const k = 360 / Math.max(w, h);
  const { px, w: sw, h: sh } = grayOf(source, w * k, h * k);
  // Edges only, so a big dark shape doesn't decide it.
  const pts = [];
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const gy = Math.abs(px[(y + 1) * sw + x] - px[(y - 1) * sw + x]);
      if (gy > 46) pts.push(x - sw / 2, y - sh / 2, gy);
    }
  }
  const scores = [];
  for (let deg = -26; deg <= 26; deg += 1) {
    const a = (deg * Math.PI) / 180;
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const bins = new Float64Array(1200);
    for (let i = 0; i < pts.length; i += 3) bins[Math.round(pts[i + 1] * cos - pts[i] * sin) + 600] += pts[i + 2];
    let v = 0;
    for (const b of bins) v += b * b;
    scores.push([deg, v]);
  }
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][0];
}
// Turned straight, in a picture big enough that no corner is cut off.
function turned(source, w, h, deg) {
  if (!deg) return [source, w, h];
  const a = (-deg * Math.PI) / 180;
  const c = canvasOf(Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)));
  const g = c.getContext('2d');
  g.fillStyle = '#888';
  g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2);
  g.rotate(a);
  g.drawImage(source, -w / 2, -h / 2, w, h);
  return [c, c.width, c.height];
}

/* ---------- reading ---------- */
const WHOLE = '';
const DIGITS = '0123456789';
// → [{ team, score }] best first (never picked by itself: Pit.jsx asks).
// onLook(teams so far) as it goes. signal: stop.
export async function readSign(file, teams, { signal = null, limit = 4, reads = [] } = {}) {
  const stopped = () => signal?.aborted;
  const img = await decode(file);
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const k = Math.min(1, SIDE / Math.max(iw, ih));
  const w = Math.round(iw * k);
  const h = Math.round(ih * k);
  const flat = canvasOf(w, h);
  flat.getContext('2d').drawImage(img, 0, 0, w, h);
  img.close?.();
  const lean = leanOf(flat, w, h);
  const made = new Map();
  const view = (deg, flip) => {
    const key = `${deg}|${flip}`;
    if (!made.has(key)) {
      const [c, cw, ch] = turned(flat, w, h, deg);
      made.set(key, toCanvas(even(grayOf(c, cw, ch), flip)));
    }
    return made.get(key);
  };
  const w0 = await start();
  const go = async (canvas, psm, only = WHOLE) => {
    if (stopped()) return;
    await w0.setParameters({ tessedit_pageseg_mode: String(psm), tessedit_char_whitelist: only });
    const { data } = await w0.recognize(canvas, {}, { text: false, blocks: true });
    const lines = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
    // Line by line, each with how sure it was: one clear number shouldn't
    // suffer for the noise around it.
    for (const l of lines) {
      const text = l.words.filter((x) => x.confidence > 12).map((x) => x.text).join(' ');
      if (text.trim()) reads.push({ text, sure: l.confidence / 100 });
    }
    // All of it together, for a name over two lines.
    const all = lines.filter((l) => l.confidence > 45).map((l) => l.text.trim()).join('\n');
    if (all) reads.push({ text: all, sure: 0.6 });
  };
  const sure = () => {
    const [a, b] = teamsFromSign(reads, teams, { limit: 2 });
    return !!a && a.score >= 86 && a.score - (b?.score || 0) >= 24;
  };
  // Quickest first. 11: words anywhere. 6: one block. 7 isn't used: a sign is
  // rarely one line.
  const tries = [
    [lean, false, 11],
    [lean, true, 11],
    [lean, false, 11, DIGITS],
    [lean, true, 11, DIGITS],
    [lean, false, 6],
    ...(Math.abs(lean) > 2 ? [[0, false, 11], [0, true, 11]] : [[lean, true, 6]]),
  ];
  for (const [deg, flip, psm, only] of tries) {
    if (stopped()) break;
    await go(view(deg, flip), psm, only);
    if (sure()) break;
  }
  return teamsFromSign(reads, teams, { limit });
}
