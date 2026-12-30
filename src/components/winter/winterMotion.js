// What moves behind and over the pages on Full (4.0 winter): three depths of
// falling snow, and the clumps that slide off a card you tap.
//
//   far     many small flakes, slow, behind the page's content
//   middle  fewer, bigger, some with their six arms showing; also behind
//   near    a handful of big soft ones out of focus, in front (Full), always
//           moving: they fade away whenever the rest holds still
//
// The far and middle ones share one canvas, drawn by winterClock.js from small
// pictures made once; where words lie on the page they're only just there. The
// near ones are a few elements the graphics chip moves on its own (one long
// animation each, held with the rest).
// Nothing is drawn while a page scrolls, in a hidden tab, while someone types,
// or under a pop-up.
import { onScrollEnd, scrollingNow } from '../../decoMotion.js';
import { drawCap, pileAt } from './snowCap.js';
import { pileAge } from './edgeSnow.js';
import { nextPicture, noPicture } from './winterClock.js';

const TAU = Math.PI * 2;
const canvasOf = (size, draw) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.translate(size / 2, size / 2);
  draw(g, size / 2);
  return c;
};
const soft = (rgb, core) =>
  canvasOf(48, (g, r) => {
    const o = g.createRadialGradient(0, 0, 0, 0, 0, r);
    o.addColorStop(0, `rgba(${rgb}, 1)`);
    o.addColorStop(core, `rgba(${rgb}, 0.9)`);
    o.addColorStop(core + (1 - core) * 0.5, `rgba(${rgb}, 0.32)`);
    o.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = o;
    g.fillRect(-r, -r, r * 2, r * 2);
  });
// A crystal: six arms with two pairs of twigs each.
const crystal = (rgb, twig) =>
  canvasOf(64, (g, r) => {
    g.strokeStyle = `rgba(${rgb}, 1)`;
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6);
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -r * 0.86);
      for (const [at, len] of twig) for (const s of [-1, 1]) {
        g.moveTo(0, -r * at);
        g.lineTo(s * r * len * 0.8, -r * (at + len * 0.62));
      }
      g.stroke();
    }
  });

// Where words are, as squares of the page: words(rects) and at(x, y).
const CELL = 12;
const FAINT = 0.06; // the most a flake shows behind words
function wordMap() {
  let set = new Set();
  const key = (i, j) => j * 1000 + i;
  return {
    words(rects) {
      set = new Set();
      for (const r of rects)
        for (let j = Math.floor((r.top - 8) / CELL); j <= (r.bottom + 8) / CELL; j++)
          for (let i = Math.floor((r.left - 10) / CELL); i <= (r.right + 10) / CELL; i++) set.add(key(i, j));
    },
    at: (x, y) => set.has(key(Math.floor(x / CELL), Math.floor(y / CELL))),
  };
}

export function fall({ canvas, near, box, dark, full }) {
  const g = canvas.getContext('2d');
  const rgb = dark ? '236, 243, 255' : '124, 154, 202';
  const dot = soft(rgb, 0.35);
  const arms = [crystal(rgb, [[0.42, 0.34], [0.66, 0.22]]), crystal(rgb, [[0.34, 0.24], [0.58, 0.34]])];
  let w = 0;
  let h = 0;
  let dpr = 1;
  let flakes = [];
  let big = [];
  let bigFor = '';
  let resting = 0;
  let going = false;
  let last = 0;
  let time = Math.random() * 100;
  let still = false;
  let typing = 0;
  const map = wordMap();
  const rnd = Math.random;
  const flake = (y) => {
    const mid = rnd() < (full ? 0.26 : 0.2);
    const s = mid ? 5 + rnd() * 5 : 1.7 + rnd() ** 2 * 2.6;
    return { x: rnd() * w, y: y ?? rnd() * h, s, vy: mid ? 24 + s * 2.2 : 9 + s * 4, p: rnd() * TAU, q: 0.3 + rnd() * 0.7, a: mid ? 0.5 + rnd() * 0.4 : 0.35 + rnd() * 0.5, pic: mid && s > 7 ? arms[rnd() < 0.5 ? 0 : 1] : dot, turn: (rnd() - 0.5) * 0.7, mid, dim: 0 };
  };
  const place = () => {
    const r = box();
    if (!r.width || !r.height || (r.width === w && r.height === h)) return;
    w = r.width;
    h = r.height;
    // (Soft flakes: they look the same at 1.5, for half the pixels.)
    dpr = Math.min(w * h > 500000 ? 1.25 : 1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const n = Math.round(Math.min(full ? 130 : 70, (w * h) / (full ? 5600 : 9500)));
    flakes = flakes.slice(0, n);
    while (flakes.length < n) flakes.push(flake());
    // Big and soft, never many: each has its own lane, so two never cross.
    const size = `${window.innerWidth} ${window.innerHeight}`;
    if (near && size !== bigFor) {
      bigFor = size;
      for (const b of big) b.el.remove();
      const m = window.innerWidth <= 760 ? 4 : 7;
      big = Array.from({ length: m }, (_, i) => drift(i, m));
      if (still) for (const b of big) b.go.pause();
    }
  };
  const drift = (i, m) => {
    const el = document.createElement('i');
    const size = 13 + ((i * 37) % 5) * 5.5 + rnd() * 4;
    el.style.width = el.style.height = `${size}px`;
    el.style.opacity = (0.62 - size / 90).toFixed(2);
    near.append(el);
    const H = window.innerHeight;
    const x = ((i + 0.2 + rnd() * 0.6) / m) * window.innerWidth;
    const p = rnd() * TAU;
    // Down the screen and a while out of sight, swaying as it goes: eight
    // stretches, each eased a little into the next.
    const way = H + 60 + rnd() * 240;
    const steps = Array.from({ length: 9 }, (_, k) => ({ transform: `translate3d(${(x + Math.sin(p + (k / 8) * TAU * 1.5) * 34 + (k / 8) * 26).toFixed(1)}px, ${(-size - 20 + (way * k) / 8).toFixed(1)}px, 0)` }));
    const ms = (way / (46 + size * 1.7)) * 1000;
    const go = el.animate(steps, { duration: ms, iterations: Infinity });
    go.currentTime = rnd() * ms;
    return { el, go };
  };
  const draw = () => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    for (const f of flakes) {
      g.globalAlpha = f.a + (Math.min(f.a, FAINT) - f.a) * f.dim;
      if (f.pic === dot) g.drawImage(dot, f.x - f.s, f.y - f.s, f.s * 2, f.s * 2);
      else {
        const c = Math.cos(f.p * f.turn) * dpr;
        const s = Math.sin(f.p * f.turn) * dpr;
        g.setTransform(c, s, -s, c, f.x * dpr, f.y * dpr);
        g.drawImage(f.pic, -f.s * 0.8, -f.s * 0.8, f.s * 1.6, f.s * 1.6);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
  };
  const quiet = (on) => {
    if (near && still !== on) {
      near.toggleAttribute('data-quiet', on);
      clearTimeout(resting);
      // They fade first, then hold.
      if (on) resting = setTimeout(() => big.forEach((b) => b.go.pause()), 300);
      else for (const b of big) b.go.play();
    }
    still = on;
  };
  const stopped = () => document.hidden || typing > performance.now() || scrollingNow();
  const frame = (t) => {
    going = false;
    if (stopped()) {
      last = 0;
      quiet(true);
      // A scroll and a hidden tab say when they're over; typing just ends.
      if (typing > performance.now() && !document.hidden) setTimeout(start, typing - performance.now() + 20);
      return;
    }
    quiet(false);
    const step = last ? Math.min(0.07, (t - last) / 1000) : 0.033;
    last = t;
    time += step;
    // A light wind that comes and goes.
    const wind = 7 * Math.sin(time * 0.11) + 5 * Math.sin(time * 0.037 + 2);
    for (const f of flakes) {
      f.p += f.q * step;
      f.y += f.vy * step;
      f.x += (Math.sin(f.p) * (f.mid ? 11 : 6) + wind * (f.mid ? 1 : 0.6)) * step;
      if (f.y > h + f.s) Object.assign(f, flake(-f.s - rnd() * 20));
      if (f.x < -12) f.x = w + 10;
      else if (f.x > w + 12) f.x = -10;
      f.dim += ((map.at(f.x, f.y) ? 1 : 0) - f.dim) * Math.min(1, step * 12);
    }
    draw();
    start();
  };
  const start = () => {
    if (going || !w) return;
    going = true;
    nextPicture(frame);
  };
  place();
  start();
  const typed = () => {
    typing = performance.now() + 1200;
  };
  document.addEventListener('input', typed, { capture: true, passive: true });
  document.addEventListener('visibilitychange', start);
  const off = onScrollEnd(start);
  return {
    place() {
      place();
      if (w && !going) draw();
      start();
    },
    words: map.words,
    // (Under a pop-up the clock stands still; the big ones too.)
    cover(on) {
      if (!on) return start();
      last = 0;
      quiet(true);
    },
    stop() {
      noPicture(frame);
      clearTimeout(resting);
      w = 0;
      off();
      document.removeEventListener('input', typed, { capture: true });
      document.removeEventListener('visibilitychange', start);
      for (const b of big) b.el.remove();
    },
  };
}

// A clump that lets go of a card's edge: it tips over the edge, drops, and
// breaks into powder. layer: where it's drawn, over the page.
const clumps = new Map();
const clumpOf = (dark, i) => {
  const key = `${dark} ${i}`;
  if (!clumps.has(key)) clumps.set(key, drawCap([46, 34, 60][i], { up: 13, hang: 6, r: 6, seed: 40 + i, dark, dpr: 2 }).toDataURL());
  return clumps.get(key);
};
let lately = 0;
const REGROW = 14000; // (winter.css has it too)
const timers = new WeakMap(); // host → what comes next for its snow
export function shed(layer, host, x, dark) {
  const now = performance.now();
  if (now - lately < 1600 || !layer) return;
  lately = now;
  const r = host.getBoundingClientRect();
  if (r.top < 40 || r.top > window.innerHeight - 60) return;
  const i = Math.floor(Math.random() * 3);
  const wide = [46, 34, 60][i];
  const at = Math.min(r.right - wide - 14, Math.max(r.left + 14, x - wide / 2 + (Math.random() - 0.5) * 60));
  const add = (cls, style) => {
    const el = document.createElement('i');
    el.className = cls;
    Object.assign(el.style, style);
    layer.append(el);
    return el;
  };
  const drop = 58 + Math.random() * 46;
  const lean = (Math.random() - 0.5) * 26;
  const c = add('wd-clump', { left: `${at}px`, top: `${r.top - 11}px`, width: `${wide}px`, height: '30px', backgroundImage: `url(${clumpOf(dark, i)})` });
  c.animate(
    [
      { transform: 'translateY(0) rotate(0)', opacity: 1, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: `translateY(7px) rotate(${lean * 0.3}deg)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(.4,0,1,.8)' },
      { transform: `translateY(${drop}px) rotate(${lean}deg) scale(.86)`, opacity: 0.95, offset: 0.86 },
      { transform: `translateY(${drop + 14}px) rotate(${lean * 1.2}deg) scale(.6)`, opacity: 0 },
    ],
    { duration: 760, fill: 'forwards' },
  ).onfinish = () => c.remove();
  for (let n = 0; n < 12; n++) {
    const s = 2.5 + Math.random() * 6;
    const p = add('wd-puff', { left: `${at + wide * Math.random()}px`, top: `${r.top + 4}px`, width: `${s}px`, height: `${s}px` });
    const late = n < 5;
    const y = late ? Math.random() * 10 : drop * 0.9;
    const dx = (Math.random() - 0.5) * (late ? 24 : 70);
    p.animate(
      [
        { transform: `translate(0, ${y}px)`, opacity: 0 },
        { transform: `translate(${dx * 0.5}px, ${y - (late ? 0 : 10)}px)`, opacity: 0.9, offset: 0.2 },
        { transform: `translate(${dx}px, ${y + 26 + Math.random() * 34}px) scale(.5)`, opacity: 0 },
      ],
      { duration: 620 + Math.random() * 500, delay: late ? 120 + n * 40 : 600, fill: 'both', easing: 'ease-out' },
    ).onfinish = () => p.remove();
  }
  // What's left of the snow there sinks, then slowly grows back to what the
  // pile will be by then (winter.css). All of it eases from wherever it is, so
  // another tap in the middle never makes it jump.
  const next = (ms, fn) => timers.set(host, setTimeout(fn, ms));
  clearTimeout(timers.get(host));
  host.setAttribute('data-sn-shed', 'off');
  next(800, () => {
    if (!host.hasAttribute('data-sn')) return host.removeAttribute('data-sn-shed'); // its snow is gone
    host.style.setProperty('--sn-k', pileAt(pileAge() + REGROW).toFixed(3));
    host.setAttribute('data-sn-shed', 'back');
    next(REGROW + 500, () => host.removeAttribute('data-sn-shed'));
  });
}
