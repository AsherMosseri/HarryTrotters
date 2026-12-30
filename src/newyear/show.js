// The New Year show: fireworks behind the giant words, paper falling in front,
// and the year landing out of the second firework's sparks. The page around it
// (NewYear.jsx) hands it its elements; the preview page uses it the same way.
//   show.tap(x, y)  more fireworks, right where the finger is
//   show.at(t)      that moment, stopped (the pictures, and animations off)
import { GOLD, KINDS, dotsOf, makeBurst, paperAt, sparkAt } from './sparks.js';

export const FONT = 'Barlow Condensed';
// Seconds in: the first rocket goes up, bursts, and the words come out of it;
// the second one bursts and its sparks become the year; then it keeps going.
export const T = { rise: 0.25, burst: 1.25, year: 2.6, landed: 4, more: 3.7, still: 6.2 };
const MOST_BURSTS = 12;
const RISE = 0.95;
// Nobody's touched it for a while (an iPad left on overnight): it calms down.
const QUIET_AFTER = 45;
const TAIL = 0.13;

export function createShow(root, { year, calm = false, rnd = Math.random }) {
  const sky = root.querySelector('.ny-sky');
  const front = root.querySelector('.ny-paper');
  const words = root.querySelector('.ny-words');
  const nums = root.querySelector('.ny-year');
  const lines = [...root.querySelectorAll('.ny-word')];
  const cx = sky.getContext('2d');
  const px = front.getContext('2d');
  let W = 0;
  let H = 0;
  let small = 0; // the shorter side
  let spot = { x: 0, y: 0, w: 0, dots: [], r: 2 }; // the year: its middle, and where each spark lands
  let bursts = [];
  let rockets = [];
  let time = 0;
  let last = 0;
  let raf = 0;
  let gone = false;
  let next = T.more;
  let touched = 0;
  let big = -9; // when a tap last set off a full one
  let little = -9; // …and a small one
  let n = 0;
  let didFirst = false;
  let didYear = false;
  let frozen = calm;
  let rich = 1; // fewer sparks on a phone that can't keep up
  let slow = 0;
  // A soft round light, drawn once in each color.
  const lights = new Map();
  function light(color) {
    let cv = lights.get(color);
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `${color}ff`);
    g.addColorStop(0.25, `${color}66`);
    g.addColorStop(1, `${color}00`);
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    lights.set(color, cv);
    return cv;
  }
  const lit = (x, y, r, color, a) => {
    cx.globalAlpha = a;
    cx.drawImage(light(color), x - r, y - r, r * 2, r * 2);
  };

  /* ---------- the screen ---------- */
  function layout() {
    W = root.clientWidth;
    H = root.clientHeight;
    small = Math.min(W, H);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const [cv, c] of [[sky, cx], [front, px]]) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // As big as they go: in one line on a wide screen, stacked on a tall one.
    const tall = W < H * 0.95;
    root.classList.toggle('ny-tall', tall);
    root.style.setProperty('--ny-size', '100px');
    const wide = Math.max(1, words.offsetWidth);
    const high = Math.max(1, words.offsetHeight + nums.offsetHeight);
    const box = root.querySelector('.ny-fit');
    const size = 100 * Math.min(box.clientWidth / wide, box.clientHeight / high);
    root.style.setProperty('--ny-size', `${Math.floor(size)}px`);
    yearDots();
  }
  // The year, drawn off the page and turned into places for the sparks.
  function yearDots() {
    const b = nums.getBoundingClientRect();
    const o = root.getBoundingClientRect();
    const w = Math.max(1, Math.round(b.width));
    const h = Math.max(1, Math.round(b.height));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true });
    const cs = getComputedStyle(nums);
    c.font = `700 ${cs.fontSize} ${cs.fontFamily}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(year), w / 2, h * 0.54);
    const d = c.getImageData(0, 0, w, h).data;
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
    const { dots, step } = dotsOf(alpha, w, h, 760);
    const left = b.left - o.left;
    const top = b.top - o.top;
    spot = { x: left + w / 2, y: top + h / 2, w, r: Math.max(1.2, step * 0.4), dots: dots.map(([x, y], i) => ({ x: left + x, y: top + y, late: ((i * 7919) % 97) / 97, tint: i % 5 ? GOLD : '#fff6da' })) };
  }

  /* ---------- fireworks ---------- */
  function burst(x, y, size, kind, at = time, count) {
    if (bursts.length >= MOST_BURSTS) bursts.shift();
    bursts.push(makeBurst({ x, y, size, kind, at, rnd, count: Math.round((count || (small < 500 ? 130 : 180)) * rich) }));
  }
  const rocket = (x, y, size, kind, at = time) => rockets.push({ x, y, size, kind, at, from: x + (rnd() - 0.5) * W * 0.12 });
  // The next one by itself: anywhere up high, each side in turn.
  function another() {
    const side = n++ % 2 ? 0.7 : 0.3;
    rocket(W * (side + (rnd() - 0.5) * 0.42), H * (0.12 + rnd() * 0.36), small * (0.3 + rnd() * 0.16), KINDS[n % KINDS.length]);
    const idle = time - touched > QUIET_AFTER;
    next = time + (idle ? 3.2 + rnd() * 2 : n < 5 ? 0.42 : 0.55 + rnd() * 0.5);
  }
  const first = () => burst(W / 2, H * 0.4, Math.max(W, H) * 0.46, 'ball', T.burst, small < 500 ? 220 : 320);

  /* ---------- drawing ---------- */
  function line(x0, y0, x1, y1, w, color, a) {
    cx.globalAlpha = a;
    cx.strokeStyle = color;
    cx.lineWidth = w;
    cx.beginPath();
    cx.moveTo(x0, y0);
    cx.lineTo(x1, y1);
    cx.stroke();
  }
  function draw() {
    cx.clearRect(0, 0, W, H);
    cx.globalCompositeOperation = 'lighter';
    cx.lineCap = 'round';
    const thick = Math.max(1.6, small / 340);
    for (const r of rockets) {
      const p = Math.min(1, (time - r.at) / RISE);
      const at = (q) => [r.from + (r.x - r.from) * q, H + 10 + (r.y - H - 10) * (1 - (1 - q) ** 2)];
      const [x, y] = at(p);
      const [x0, y0] = at(Math.max(0, p - 0.09));
      line(x0, y0, x, y, thick * 1.1, GOLD, 0.75);
      lit(x, y, thick * 7, GOLD, 0.7);
    }
    for (const b of bursts) {
      const age = time - b.at;
      if (age < 0) continue;
      const tail = TAIL * (b.kind === 'willow' ? 2.8 : b.kind === 'shoe' ? 0.5 : 1);
      // The light it throws on the sky, gone long before its sparks are.
      const flash = Math.max(0, 1 - age / 1.1);
      if (flash) lit(b.x, b.y, b.size * 1.15, b.color, 0.3 * flash * Math.min(1, age / 0.12));
      for (const s of b.sparks) {
        const [x, y, glow] = sparkAt(b, s, age);
        if (glow < 0.02) continue;
        const [x0, y0] = sparkAt(b, s, Math.max(0, age - tail));
        line(x0, y0, x, y, thick, s.color, glow * 0.5);
        line((x0 + 2 * x) / 3, (y0 + 2 * y) / 3, x, y, thick * 1.7, s.color, glow);
      }
    }
    drawYear();
    cx.globalAlpha = 1;
    cx.globalCompositeOperation = 'source-over';
    px.clearRect(0, 0, W, H);
    const t = time - T.burst;
    if (t < 0) return;
    const many = Math.round(Math.min(150, 40 + (W * H) / 9000));
    for (let i = 0; i < many; i++) {
      const p = paperAt(i, t, W, H);
      if (!p) continue;
      px.save();
      px.translate(p.x, p.y);
      px.rotate(p.tilt);
      px.fillStyle = p.color;
      px.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      px.restore();
    }
  }
  // Out of the burst, each spark flies past its place and settles into it.
  // One in four flies; the rest light up around it once it's there. Hundreds
  // of bright ones crossing in front of each other flicker.
  function drawYear() {
    const t = time - T.year;
    if (t < 0) return;
    const long = T.landed - T.year;
    lit(spot.x, spot.y, spot.w * 0.75, GOLD, 0.22 * Math.min(1, t));
    for (const [i, d] of spot.dots.entries()) {
      if (i % 4) {
        const on = Math.min(1, Math.max(0, (t - long * 0.62 - d.late * 0.3) / 0.35));
        if (!on) continue;
        cx.globalAlpha = on * (0.86 + 0.14 * Math.sin(time * 3 + d.late * 60));
        cx.fillStyle = d.tint;
        cx.beginPath();
        cx.arc(d.x, d.y, spot.r, 0, 6.3);
        cx.fill();
        continue;
      }
      const p = Math.min(1, Math.max(0, (t - d.late * 0.35) / (long - 0.35)));
      const e = 1 - (1 - p) ** 4;
      const wild = (1 - p) ** 2 * Math.sin(p * Math.PI) * small * 0.9;
      const a = d.late * 40;
      const x = spot.x + (d.x - spot.x) * e + Math.cos(a) * wild;
      const y = spot.y + (d.y - spot.y) * e + Math.sin(a) * wild;
      cx.globalAlpha = p < 1 ? 0.55 + 0.45 * p : 0.86 + 0.14 * Math.sin(time * 3 + d.late * 60);
      cx.fillStyle = d.tint;
      cx.beginPath();
      cx.arc(x, y, spot.r * (0.5 + 0.5 * p ** 3), 0, 6.3);
      cx.fill();
    }
  }
  // The words, out of the first burst one after the other, a little past
  // their size and back.
  function say() {
    lines.forEach((el, i) => {
      const p = Math.min(1, Math.max(0, (time - T.burst - 0.06 - i * 0.16) / 0.55));
      const s = p >= 1 ? 1 : 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;
      el.style.opacity = Math.min(1, p * 4);
      el.style.transform = p >= 1 ? '' : `scale(${Math.max(0, s).toFixed(4)})`;
    });
    root.style.setProperty('--ny-hint', time > T.landed + 0.4 ? 1 : 0);
  }

  function step(now) {
    if (gone || frozen) return;
    raf = requestAnimationFrame(step);
    // The app was put away or the phone hung: go on from here, don't catch up.
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;
    slow = slow * 0.95 + (dt > 0.027 ? 0.05 : 0);
    if (slow > 0.6 && rich > 0.45) {
      rich *= 0.75;
      slow = 0;
    }
    if (!didFirst && time >= T.rise && !rockets.length) rocket(W / 2, H * 0.4, 0, 'first', T.burst - RISE);
    if (!didFirst && time >= T.burst) {
      didFirst = true;
      rockets = [];
      first();
    }
    if (!didYear && time >= T.year) {
      didYear = true;
      burst(spot.x, spot.y, small * 0.42, 'ring', T.year);
    }
    if (time >= next) another();
    rockets = rockets.filter((r) => {
      if (time - r.at < RISE || r.kind === 'first') return true;
      burst(r.x, r.y, r.size, r.kind);
      return false;
    });
    bursts = bursts.filter((b) => time - b.at < b.life);
    say();
    draw();
  }

  /* ---------- a moment, stopped ---------- */
  function still() {
    time = T.still;
    rockets = [];
    const s = small;
    const put = (x, y, size, kind, age, color) => bursts.push(makeBurst({ x: W * x, y: H * y, size: s * size, kind, at: time - age, rnd, count: 170, color }));
    bursts = [];
    const tall = W < H * 0.95;
    put(tall ? 0.8 : 0.2, 0.15, 0.34, 'ball', 0.6, '#7db4ff');
    put(tall ? 0.24 : 0.8, tall ? 0.1 : 0.13, tall ? 0.2 : 0.16, 'shoe', 0.75);
    put(0.14, tall ? 0.92 : 0.76, 0.34, 'willow', 0.8, GOLD);
    put(0.86, tall ? 0.9 : 0.76, 0.34, 'ball', 0.6, '#ff6b7d');
    if (!tall) put(0.52, 0.12, 0.24, 'ring', 0.6, '#5fe3c8');
    say();
    draw();
  }

  const ro = new ResizeObserver(() => {
    if (gone) return;
    layout();
    if (calm) still();
    else if (frozen) (say(), draw());
  });
  // The font comes with the app; it's waited for a moment, not longer.
  const ready = Promise.race([Promise.resolve(document.fonts?.load(`700 100px '${FONT}'`)).catch(() => {}), new Promise((r) => setTimeout(r, 900))]).then(() => {
    if (gone) return;
    layout();
    ro.observe(root);
    if (calm) return still();
    if (frozen) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  });

  return {
    ready,
    tap(x, y) {
      if (calm || gone) return;
      // Tapping as fast as you can: a small one each time. Full ones on top of
      // each other would flash too much to be safe (3 a second is the limit).
      const quick = time - big < 1.2;
      touched = time;
      if (quick) {
        next = Math.max(next, time + 0.5); // and none by themselves meanwhile
        if (time - little < 0.2) return;
        little = time;
        burst(x, y, small * 0.13, 'ball', time, 26);
        return;
      }
      big = time;
      const kind = KINDS[n++ % KINDS.length];
      burst(x, y, small * 0.26, kind);
      // Two more go up beside it.
      for (const d of [-1, 1]) rocket(Math.min(W * 0.95, Math.max(W * 0.05, x + d * small * (0.2 + rnd() * 0.2))), Math.max(H * 0.08, y - small * rnd() * 0.25), small * 0.18, 'ball', time + rnd() * 0.2 - 0.45);
    },
    at(t) {
      cancelAnimationFrame(raf);
      frozen = true;
      bursts = [];
      rockets = [];
      time = t;
      if (t >= T.burst) first();
      if (t >= T.year) burst(spot.x, spot.y, small * 0.42, 'ring', T.year);
      say();
      draw();
    },
    get state() {
      return { time, bursts: bursts.length, rockets: rockets.length, dots: spot.dots.length };
    },
    stop() {
      gone = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
    },
  };
}
