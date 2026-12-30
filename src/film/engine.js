// The launch film, playing in the page Film.jsx makes for it: the picture (a
// 2D canvas, the robot on its own WebGL canvas laid into it, and the words as
// real text) and the score, off one clock (times.js). Everything it starts it
// also stops: dispose() ends the frames, the timers, the listeners, the sound
// and the 3D.
//   createFilm(root, { calm, ctx, onStart, onMode, onSound, onFail, test })
//     calm()     Reduce Motion: fades only
//     ctx        an AudioContext a tap already opened, if there is one
//     onStart()  the first frame is on the screen
//     onMode(m)  'play', then 'final' (the buttons at the end)
//     onSound({ muted, blocked })  blocked: the browser wants a tap first
//     onFail(e)  it can't go on: close it
//     test       { t, from, no3d } (Film.jsx: only while testing)
import { gearPts, meshed } from './gears.js';
import { createRobot } from './robot3d.js';
import { score } from './score.js';
import stillUrl from './still.webp';
import { LINES, RT, SHELLS, T, TAU, clamp, inC, lerp, outC, outE, rng, seg, smooth } from './times.js';

const now = () => performance.now() / 1000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Skip goes to the last seconds, not out: nobody misses the news. The scene
// fades (OUT, seconds), then the headline eases in (IN).
const SKIP_TO = 31.45, OUT = 0.5, IN = 1.1;

// Film.jsx asks for the font as soon as the film is on its way, so most
// devices have it by the start.
const FONT = 'Barlow Condensed';
export const askFont = () => Promise.resolve(document.fonts?.load(`800 100px '${FONT}'`)).catch(() => {});

export function createFilm(root, { calm: isCalm = () => false, ctx = null, onStart, onMode, onSound, onFail, test = {} } = {}) {
  const $ = (name) => root.querySelector(`.fm-${name}`);
  const no3d = !!test.no3d;
  let gone = false;

  /* ---------- the screen ---------- */
  const stage = $('stage'), cv = $('cv'), cx = cv.getContext('2d');
  const el = { count: $('count'), lockup: $('lockup'), horse: $('mark'), soon: $('soon'), veil: $('veil'), name: $('name'), rest: $('rest'), h1: $('h1'), lines: [...root.querySelectorAll('.fm-line')], bars: [...root.querySelectorAll('.fm-bar')] };
  let calm = false;
  const setCalm = () => { calm = !!isCalm(); root.classList.toggle('fm-calm', calm); };
  setCalm();

  // The font. It isn't waited for long; one that comes later would change the
  // words' shapes in front of everyone, so until then they're in the device's
  // own (fm-plain), and it goes in when nothing is written on the screen.
  const fontIn = () => [...(document.fonts || [])].some((f) => f.family.replace(/['"]/g, '') === FONT && f.status === 'loaded' && parseInt(f.weight.split(' ').pop(), 10) >= 700);
  let plain = false;
  function setFont() { const p = !fontIn(); if (p === plain) return false; plain = p; root.classList.toggle('fm-plain', p); return true; }
  const unwritten = (t) => t < T.count || (t >= T.hush && t < T.slam);

  let W = 0, H = 0, V = {};
  function layout() {
    W = root.clientWidth; H = root.clientHeight; if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle($('safe')), sat = parseFloat(cs.paddingTop) || 0, sab = parseFloat(cs.paddingBottom) || 0, sx = parseFloat(cs.paddingLeft) || 0;
    const tall = W / H < 0.85, m = Math.min(W, H);
    const bar = Math.max(sat + 62, H * (tall ? 0.105 : 0.1)), low = H < 480;
    root.classList.toggle('fm-stack', tall);
    const set = (k, v) => root.style.setProperty(k, typeof v === 'number' ? v.toFixed(2) + 'px' : v);
    // Fit the type to the screen by measuring it, whatever font the device has.
    const room = Math.min(W - 2 * Math.max(sx, 22), 1180);
    const wide = (node, css, px) => { set(css, 100); const w = node.scrollWidth || 1; return (px / w) * 100; };
    el.name.style.display = 'inline-block'; el.rest.style.display = 'inline-block';
    const fullH = H - sat - sab;
    const name = Math.min(wide(el.name, '--fm-name', room), fullH * (tall ? 0.15 : 0.19));
    set('--fm-name', name);
    const nameW = el.name.offsetWidth;
    const rest = Math.min(wide(el.rest, '--fm-rest', Math.min(room, nameW * (tall ? 1.03 : 0.86))), name * 0.62);
    set('--fm-rest', rest);
    el.name.style.display = el.rest.style.display = '';
    const horse = Math.min(room * (tall ? 0.8 : 0.5), fullH * (tall ? 0.27 : 0.36) * 1.87);
    set('--fm-horse', horse);
    const soon = Math.max(26, rest * (tall ? 1.32 : 1.05));
    set('--fm-soon', soon);
    set('--fm-count', m * 0.36);
    // The longest line in two rows on a phone, one row on a wide screen.
    let line = tall ? Math.min(W * 0.1, H * 0.062, 76) : Math.min(W * 0.05, H * 0.088, 78);
    const lineY = H * (low ? 0.64 : tall ? 0.665 : 0.705), barH = low ? H * 0.13 : bar, y0 = barH + H * 0.015, y1 = lineY - H * 0.012;   // the robot's room: under the bar, over the words
    set('--fm-bar', barH); set('--fm-line', line); set('--fm-line-y', lineY);
    const lockH = el.h1.offsetHeight + el.horse.offsetHeight;
    const gap = tall ? soon * 1.1 : soon * 0.75, soonH = el.soon.offsetHeight;
    const replay = low ? 12 : clamp(H * 0.05, 26, 60); set('--fm-replay-b', replay);
    const top = sat + 60, bottom = H - sab - replay - 48 - (low ? 14 : 30);       // what the buttons leave free
    const total = lockH + gap + soonH;
    const fit = Math.min(0.94, (bottom - (low ? sat + 8 : top)) / total);
    const mid = low ? (sat + 8 + bottom) / 2 : clamp(H * 0.475, top + (total * fit) / 2, bottom - (total * fit) / 2);
    V = { free: { w: W - 2 * sx, h: y1 - y0, y: (y0 + y1) / 2 - (y1 - y0) * 0.045 }, m, tall, low, fit, up: mid - (total * fit) / 2 + (lockH * fit) / 2 - H / 2, soonY: mid + (total * fit) / 2 - soonH, bar: barH, logoY: H / 2 - lockH / 2 + horse * 0.27, horse, lockH };
    el.soon.style.top = V.soonY.toFixed(1) + 'px';
    dust = null; robotSize(); draw();
  }

  /* ---------- light ---------- */
  const sprites = {};
  function glow(rgb) { if (sprites[rgb]) return sprites[rgb]; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, `rgba(${rgb},1)`); r.addColorStop(0.22, `rgba(${rgb},.55)`); r.addColorStop(0.55, `rgba(${rgb},.14)`); r.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return (sprites[rgb] = c); }
  const orb = (x, y, rx, ry, rgb, a) => { if (a < 0.003) return; cx.globalAlpha = Math.min(1, a); cx.drawImage(glow(rgb), x - rx, y - ry, rx * 2, ry * 2); cx.globalAlpha = 1; };
  const GOLD = '255,209,102', SKY = '111,155,224', WHITE = '255,250,240', NAVY = '38,78,150';

  /* ---------- 3D ---------- */
  function camera(yaw, pitch, dist, scale, ox, oy, ty) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), f = scale * dist;
    return (p) => { const x = p[0] * cy + p[2] * sy, z0 = -p[0] * sy + p[2] * cy, y0 = p[1] - ty; const y = y0 * cp - z0 * sp, z = dist - (y0 * sp + z0 * cp); const k = f / Math.max(z, 0.5); return [ox + x * k, oy - y * k, z]; };
  }
  function floor(cam, a, rgb = '143,180,238', S = 12) {
    if (a < 0.01) return;
    cx.lineWidth = 1;
    const N = 9;                                             // half tiles, so the seams read at every size
    for (let dir = 0; dir < 2; dir++) for (let i = -N; i <= N; i++) for (let j = -N; j < N; j++) {
      const A = dir ? [i * S, 0, j * S] : [j * S, 0, i * S], B = dir ? [i * S, 0, (j + 1) * S] : [(j + 1) * S, 0, i * S];
      const d = Math.hypot((A[0] + B[0]) / 2, (A[2] + B[2]) / 2) / (N * S), al = a * Math.max(0, 1 - d) ** 1.6 * (i % 2 ? 0.45 : 1);
      if (al < 0.012) continue;
      const u = cam(A), v = cam(B); if (u[2] < 4 || v[2] < 4) continue;
      cx.strokeStyle = `rgba(${rgb},${al.toFixed(3)})`; cx.beginPath(); cx.moveTo(u[0], u[1]); cx.lineTo(v[0], v[1]); cx.stroke();
    }
  }
  /* ---------- the team's robot (robot3d.js), drawn on its own canvas and laid into the scene ---------- */
  const rc = document.createElement('canvas'); let bot = null, tried = false, rScale = 1, slow = 0, lastT = 0;
  const still = new Image(); still.src = stillUrl;                                  // no 3D on this device: the finished robot, as a picture
  const lost = () => { bot = null; };
  function robotSize() { if (!bot || !W) return; const k = Math.min(cv.width / W, Math.sqrt(2.6e6 / (W * H))) * rScale; bot.size(W, H, k); }
  function robotOn() {
    if (tried) return; tried = true;
    try { if (no3d) throw 0; bot = createRobot(rc); rc.addEventListener('webglcontextlost', lost); robotSize(); bot.draw(23.5, RT, shot(23.5)); bot.draw(9, RT, shot(9)); } catch { bot = null; }
  }
  // Where the camera is: it circles from one side to the other, then pushes in.
  function shot(t) {
    const k = seg(t, T.scene, T.hush), f = V.free, push = calm ? 0 : inC(seg(t, 20.5, 24));
    const mm = Math.min(f.w / 640, f.h / 535) * (calm ? 1 : lerp(0.9, 0.93, smooth(k)) + push * 0.07);
    return { yaw: calm ? -0.8 : lerp(0.72, -0.84, k), pitch: calm ? 0.3 : lerp(0.44, 0.2, smooth(k)), dist: H / (2 * Math.tan((12 * Math.PI) / 180)) / mm, mm, ty: 185, ox: 0, oy: f.y / H - 0.5, top: V.bar / H, bottom: 0, calm };
  }
  function robot(t, a) {
    robotOn(); const s = shot(t);
    if (bot) {
      // A phone that can't keep up gets a softer picture, not a jerky one.
      const d = t - lastT; lastT = t; if (!frozen && !calm && d > 0 && d < 0.5) { slow = slow * 0.93 + d * 0.07; if (slow > 0.03 && rScale > 0.5 && t > 7.5) { rScale *= 0.75; slow = 0.016; robotSize(); } }
      bot.draw(t, RT, s); cx.globalAlpha = a * (calm ? smooth(seg(t, T.scene, T.scene + 1.2)) : 1); cx.drawImage(rc, 0, 0, W, H);
    } else if (still.naturalWidth) { const h = 560 * s.mm, w = (h * still.naturalWidth) / still.naturalHeight; cx.globalAlpha = a * (calm ? 1 : smooth(seg(t, 8, 13))); cx.drawImage(still, W / 2 - w / 2, H * (s.oy + 0.5) - h / 2, w, h); }
    cx.globalAlpha = 1;
  }

  /* ---------- fireworks: each spark's place is worked out from its age ---------- */
  const HUES = [[GOLD, '255,240,200', '#ffd166'], [SKY, '224,236,255', '#8fb4ee'], ['255,255,255', GOLD, '#fff']];
  const sparks = SHELLS.map((s, n) => { const r = rng(900 + n), out = []; const N = Math.round(84 * s[3]); for (let i = 0; i < N; i++) { const z = r() * 2 - 1, a = r() * TAU, w = Math.sqrt(1 - z * z), v = 0.82 + r() * 0.24; out.push([Math.cos(a) * w * v, Math.sin(a) * w * v, 1.35 + r() * 0.75, r()]); } return out; });
  function fireworks(t) {
    cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
    SHELLS.forEach(([t0, x, y, size, hue], n) => {
      const s = t - t0, X = x * W, Y = y * H + V.bar * 0.25, [rgb, tip] = HUES[hue];
      if (calm) { const a = seg(s, 0, 1) * (1 - seg(s, 1.6, 3)); if (a > 0) orb(X, Y, V.m * 0.26 * size, V.m * 0.26 * size, rgb, a * 0.3); return; }
      if (s > -0.7 && s < 0) { const k = outC((s + 0.7) / 0.7), k2 = outC(Math.max(0, s + 0.6) / 0.7), sx = lerp(W * 0.5, X, 0.75); const px = lerp(sx, X, k), py = lerp(H * 1.02, Y, k), qx = lerp(sx, X, k2), qy = lerp(H * 1.02, Y, k2); const g = cx.createLinearGradient(px, py, qx, qy); g.addColorStop(0, `rgba(${rgb},.9)`); g.addColorStop(1, `rgba(${rgb},0)`); cx.strokeStyle = g; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(px, py); cx.lineTo(qx, qy); cx.stroke(); }
      if (s < 0 || s > 2.4) return;
      const Rr = V.m * (V.tall ? 0.34 : 0.27) * size, reach = (u) => 1 - Math.exp(-3.1 * u), fall = (u) => V.m * 0.085 * u * u;
      orb(X, Y, Rr * 1.25, Rr * 1.25, rgb, 0.34 * Math.exp(-s * 3.2) * seg(s, 0, 0.09));
      for (const [dx, dy, life, r] of sparks[n]) {
        if (s > life) continue;
        const k = s / life, u = Math.max(0, s - 0.05 - 0.13 * (1 - k)), a = (1 - k) ** 1.1;
        const x1 = X + dx * Rr * reach(s), y1 = Y + dy * Rr * reach(s) + fall(s), x0 = X + dx * Rr * reach(u), y0 = Y + dy * Rr * reach(u) + fall(u);
        cx.strokeStyle = `rgba(${k < 0.22 ? tip : rgb},${(a * 0.95).toFixed(3)})`; cx.lineWidth = lerp(2.3, 1, k); cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke();
        if (r > 0.6) orb(x1, y1, 7 * (1 - k) + 2, 7 * (1 - k) + 2, tip, a * 0.7);
      }
    });
    cx.globalCompositeOperation = 'source-over'; cx.lineCap = 'butt';
  }

  /* ---------- dust in the light ---------- */
  let dust = null;
  function motes(t, a, rgb, up = 1) {
    if (!dust) { const r = rng(7); dust = Array.from({ length: Math.round(clamp((W * H) / 9000, 40, 120)) }, () => [r(), r(), 0.4 + r() * 1.5, r() * TAU, 0.3 + r()]); }
    cx.globalCompositeOperation = 'lighter';
    const u = calm ? 0 : t;
    for (const [x, y, s, ph, v] of dust) { const Y = (((y - u * 0.012 * v * up) % 1) + 1) % 1, X = x + Math.sin(u * 0.25 * v + ph) * 0.015; orb(X * W, Y * H, s * 3, s * 3, rgb, a * (0.45 + 0.35 * Math.sin(u * 0.8 * v + ph)) * Math.sin(Y * Math.PI)); }
    cx.globalCompositeOperation = 'source-over';
  }

  /* ---------- one frame ---------- */
  const st = (n, tr, op) => { n.style.transform = tr; if (op !== undefined) n.style.opacity = op; };
  let mode = 'ready', time = 0, saidIx = -1;
  function draw() {
    if (!W) return;
    const t = time, m = V.m;
    cx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    cx.fillStyle = '#03060d'; cx.fillRect(0, 0, W, H);
    const horizon = H * (V.tall ? 0.6 : 0.62);
    const s = t - T.slam, hush = t >= T.hush && t < T.slam;

    // ----- behind everything
    if (t < 1.2) {
      const a = 1 - smooth(seg(t, 0, 1));
      orb(W / 2, H * 0.5, m * 0.95, m * 0.95, NAVY, 0.5 * a);
      floor(camera(0.5 + (calm ? 0 : t * 0.02), 0.26, 46, m / 34, W / 2, H * 0.74, 0), 0.3 * a);
      motes(t, 0.35 * a, SKY);
    }
    if (t >= T.count - 0.3 && t < T.scene + 0.5) countdown(t);
    if (t >= T.scene && t < T.hush + 0.02) {
      const k = seg(t, T.scene, T.hush), a = smooth(seg(t, T.scene, T.scene + 0.8)) * (1 - seg(t, T.hush - 0.07, T.hush));
      const warm = smooth(seg(t, 20.3, 23.9)), v = shot(t), ox = W / 2, oy = H * (v.oy + 0.5), cam = camera(-v.yaw, v.pitch, v.dist, v.mm, ox, oy, v.ty);
      orb(ox, oy, m * lerp(0.62, 0.8, k), m * lerp(0.62, 0.8, k), NAVY, a * lerp(0.4, 0.62, k));
      if (!calm) beams(t, a, warm);
      orb(ox, oy + v.mm * 60, m * (0.4 + 0.42 * warm), m * (0.4 + 0.42 * warm), GOLD, a * warm * 0.3);
      floor(cam, 0.34 * a, undefined, 305);
      robot(t, a);
      motes(t, 0.4 * a, warm > 0.5 ? GOLD : SKY, 1 + warm * 3);
      // the type sits on a soft shadow so it always reads
      const sh = cx.createLinearGradient(0, H * 0.56, 0, H * 0.78); sh.addColorStop(0, 'rgba(3,6,13,0)'); sh.addColorStop(1, 'rgba(3,6,13,.82)'); cx.fillStyle = sh; cx.fillRect(0, H * 0.56, W, H * 0.44);
    }
    if (s >= 0) {
      const calmK = smooth(seg(t, 31.1, 32.7)), ly = V.logoY + V.up * 0.9 * (calm ? 1 : calmK), inn = calm ? smooth(seg(s, 0, 1)) : seg(s, 0, 0.12);
      // the burst: one bright bloom behind the logo that opens and settles. No strobing.
      const bloom = calm ? 0 : Math.exp(-s * 1.7) * inn;
      orb(W / 2, H * 0.48, Math.max(W, m) * 0.95, H * 0.75, NAVY, inn * lerp(0.62, 0.55, calmK));
      cx.globalCompositeOperation = 'lighter';
      rays(t, ly, inn * lerp(0.1 + bloom * 0.2, 0.035, calmK));
      orb(W / 2, ly, m * (0.5 + 0.5 * outC(seg(s, 0, 0.7))), m * (0.5 + 0.5 * outC(seg(s, 0, 0.7))), GOLD, inn * (lerp(0.26, 0.13, calmK) + bloom * 0.5));
      orb(W / 2, ly, m * 0.5, m * 0.42, WHITE, bloom * 0.55);
      cx.globalCompositeOperation = 'source-over';
      floor(camera(0.5 + (calm ? 0 : s * 0.012), 0.24, 46, m / 34, W / 2, H * (V.tall ? 0.86 : 0.9), 0), 0.26 * inn);
      if (!calm && s < 1.3) {                                        // the shock ring and thrown sparks
        const k = outC(s / 1.3); cx.globalCompositeOperation = 'lighter';
        cx.strokeStyle = `rgba(${GOLD},${(0.75 * (1 - k)).toFixed(3)})`; cx.lineWidth = lerp(12, 1, k); cx.beginPath(); cx.ellipse(W / 2, ly, Math.max(W, H) * 0.75 * k, Math.max(W, H) * 0.5 * k, 0, 0, TAU); cx.stroke();
        const r = rng(44); cx.lineCap = 'round';
        for (let i = 0; i < 90; i++) { const a = r() * TAU, v = (0.35 + r() * 0.8) * Math.max(W, H) * 0.62, l = 0.6 + r() * 0.7; if (s > l) continue; const k1 = outC(s / l), k0 = outC(Math.max(0, s - 0.05) / l), c = Math.cos(a), d = Math.sin(a); cx.strokeStyle = `rgba(${i % 3 ? GOLD : '255,255,255'},${(1 - s / l).toFixed(3)})`; cx.lineWidth = 1 + r() * 1.8; cx.beginPath(); cx.moveTo(W / 2 + c * v * k0, ly + d * v * k0 + s * s * 60); cx.lineTo(W / 2 + c * v * k1, ly + d * v * k1 + s * s * 60); cx.stroke(); }
        cx.globalCompositeOperation = 'source-over'; cx.lineCap = 'butt';
      }
      fireworks(t);
      motes(t, 0.6 * smooth(seg(s, 0.5, 2.5)), GOLD, lerp(-1.6, -0.7, calmK));
      // a quiet pool of dark behind the words, so sparks never fight them
      orb(W / 2, H / 2 + V.up * (calm ? 1 : calmK) + V.lockH * 0.27, Math.min(W * 0.75, V.lockH * 1.5), V.lockH * 0.42, '3,6,13', inn * 0.62);
    }

    // ----- the words
    const cIx = Math.floor(t - T.count), cu = t - T.count - cIx;
    if (t >= T.count && cIx < T.n) { el.count.textContent = T.n - cIx; const o = calm ? smooth(seg(cu, 0, 0.25)) * (1 - smooth(seg(cu, 0.75, 1))) : seg(cu, 0, 0.07) * (1 - seg(cu, 0.86, 1)); st(el.count, calm ? 'none' : `scale(${(1 + 0.38 * (1 - outE(seg(cu, 0, 0.4))) - 0.05 * cu).toFixed(4)})`, o); } else el.count.style.opacity = 0;
    el.lines.forEach((p, i) => {
      const u = t - T.lines - i * T.each, vis = u > 0 && u < T.each; p.style.visibility = vis ? 'visible' : 'hidden'; if (!vis) return;
      const out = 1 - smooth(seg(u, T.each - (i === 3 ? 0.18 : 0.3), T.each - 0.02));
      p.style.transform = calm ? 'none' : `scale(${(1 + u * 0.012).toFixed(4)})`;
      [...p.children].forEach((w, j) => { const k = calm ? smooth(seg(u, 0.05, 0.6)) : outC(seg(u, j * 0.055, 0.36 + j * 0.055)); st(w, calm ? 'none' : `translateY(${((1 - k) * 0.45).toFixed(3)}em)`, (k * out).toFixed(3)); });
    });
    el.lockup.style.visibility = s >= 0 ? 'visible' : 'hidden';
    if (s >= 0) {
      const k = smooth(seg(t, 31.2, 32.6)), kr = seg(t, T.rest - 0.11, T.rest + 0.02);
      const ease = calm ? 1 : 1 - 0.045 * arrive;
      el.lockup.style.transform = calm ? `translateY(${V.up.toFixed(2)}px) scale(${V.fit.toFixed(4)})` : `translateY(${(V.up * k).toFixed(2)}px) scale(${(ease * lerp(Math.min(1, V.fit / 0.94) * (1 + Math.min(s, 7) * 0.004), V.fit, k)).toFixed(4)})`;
      if (calm) { const a = smooth(seg(s, 0, 0.9)); st(el.horse, 'none', a); st(el.name, 'none', a); st(el.rest, 'none', smooth(seg(t, T.rest, T.rest + 0.9))); el.name.style.setProperty('--fm-sheen', '150%'); }
      else {
        const z = outE(seg(s, 0, 0.42)), a = seg(s, 0, 0.03);
        st(el.horse, `scale(${lerp(2.3, 1, z).toFixed(4)})`, a); st(el.name, `scale(${lerp(1.7, 1, z).toFixed(4)})`, a);
        st(el.rest, `scale(${lerp(1.5, 1, outE(seg(t, T.rest - 0.1, T.rest + 0.3))).toFixed(4)})`, kr);
        el.name.style.setProperty('--fm-sheen', lerp(150, -60, smooth(seg(t, 26.7, 28.4))).toFixed(1) + '%');
      }
    }
    const so = smooth(seg(t, T.soon, T.soon + 1)); el.soon.style.visibility = so > 0 ? 'visible' : 'hidden'; st(el.soon, calm ? 'none' : `translateY(${((1 - outC(seg(t, T.soon, T.soon + 1))) * 16).toFixed(2)}px)`, so);

    // ----- the frame: cinema bars close as the lights go down and open on the hit
    const b = calm ? 0 : (1 - smooth(leave)) * outC(seg(t, 0.1, 1.2)) * (1 - outE(seg(s, 0, 0.6)));
    st(el.bars[0], `translateY(${(-(1 - b) * 101).toFixed(2)}%)`); st(el.bars[1], `translateY(${((1 - b) * 101).toFixed(2)}%)`);
    // the hit: one push down that settles, gone in under half a second. Never a
    // rattle: bright edges going back and forth flash (over 3 a second is a risk
    // to some people; this is measured at 60 frames a second, not 30).
    const push = !calm && s > 0 ? (s / 0.06) * Math.exp(1 - s / 0.06) * 16 : 0, tick = !calm && t >= T.count && t < T.scene ? Math.exp(-cu * 14) * 2 : 0;
    stage.style.transform = push > 0.15 || tick > 0.15 ? `translate(${(Math.sin(t * 71) * tick).toFixed(2)}px, ${(Math.cos(t * 93) * tick + push).toFixed(2)}px)` : 'none';
    el.veil.style.opacity = hush && !skipping ? 0 : veil;
  }
  function beams(t, a, warm) {                                       // arena lights
    cx.globalCompositeOperation = 'lighter';
    [[-0.05, 0.5, 0.0], [1.05, 0.5, 1.9], [0.3, 0.46, 3.1], [0.7, 0.54, 4.6]].forEach(([x0, aim, ph], i) => {
      const X = x0 * W, tx = (aim + Math.sin(t * 0.45 + ph) * 0.13) * W, ty = H * 0.66, w = W * (V.tall ? 0.2 : 0.1), g = cx.createLinearGradient(X, 0, tx, ty), rgb = warm > 0.5 && i > 1 ? GOLD : SKY, p = a * (i > 1 ? smooth(seg(t, 16.9, 17.9)) : smooth(seg(t, 12.4, 14))) * 0.17;
      if (p < 0.005) return; g.addColorStop(0, `rgba(${rgb},${p})`); g.addColorStop(1, `rgba(${rgb},0)`); cx.fillStyle = g; cx.beginPath(); cx.moveTo(X - 6, -4); cx.lineTo(X + 6, -4); cx.lineTo(tx + w, ty); cx.lineTo(tx - w, ty); cx.closePath(); cx.fill();
    });
    cx.globalCompositeOperation = 'source-over';
  }
  function rays(t, y, a) {
    if (a < 0.004) return; const L = Math.hypot(W, H) * 0.8, g = cx.createRadialGradient(W / 2, y, 0, W / 2, y, L); g.addColorStop(0, `rgba(${GOLD},${a.toFixed(3)})`); g.addColorStop(0.45, `rgba(${GOLD},${(a * 0.38).toFixed(3)})`); g.addColorStop(1, `rgba(${GOLD},0)`); cx.fillStyle = g;
    const r = rng(5), rot = calm ? 0 : t * 0.045; for (let i = 0; i < 18; i++) { const c = (i / 18) * TAU + r() * 0.2 + rot, w = 0.035 + r() * 0.07; cx.beginPath(); cx.moveTo(W / 2, y); cx.lineTo(W / 2 + Math.cos(c - w) * L, y + Math.sin(c - w) * L); cx.lineTo(W / 2 + Math.cos(c + w) * L, y + Math.sin(c + w) * L); cx.closePath(); cx.fill(); }
  }
  const NA = 24, NB = 12, GEAR = gearPts(NA), GEAR2 = gearPts(NB);
  // The biggest set of three that fits between the bars: the small ones swing up and down on a tall screen, out to the sides on a wide one.
  function gearFit() {
    const w = W / 2 - 14, h = H / 2 - V.bar - 10, D = (NA + NB) / 2, big = NA / 2 + 1, small = NB / 2 + 1; let best = null;
    for (let a = 0; a <= 1.4; a += 0.02) { const px = Math.min(w / Math.max(big, D * Math.cos(a) + small), h / Math.max(big, D * Math.sin(a) + small)); if (!best || px > best.px + 0.01) best = { px, a }; }
    return { px: Math.min(best.px / 1.05, (V.m * 0.36) / (NA / 2)), a: best.a };
  }
  function countdown(t) {
    const u = t - T.count, i = clamp(Math.floor(u), 0, T.n - 1), k = u - Math.floor(u), out = 1 - smooth(seg(t, T.scene - 0.12, T.scene + 0.4)), a = smooth(seg(t, T.count - 0.3, T.count + 0.3)) * out, X = W / 2, Y = H / 2;
    const { px, a: dir } = V.gears ||= gearFit(), r = (px * NA) / 2;
    // the big gear turns one tooth a second, like a ratchet, and the small ones turn with it, tooth for tooth
    const turn = calm ? 0 : ((i + outE(seg(k, 0, 0.45))) * TAU) / NA, big = calm ? 1 : 1 + smooth(seg(t, T.scene - 0.15, T.scene + 0.4)) * 0.05;
    orb(X, Y, r * 2.1, r * 2.1, NAVY, a * (0.42 + 0.22 * (calm ? 0 : Math.exp(-k * 4))));
    cx.save(); cx.translate(X, Y); cx.scale(big, big); cx.globalAlpha = a; cx.lineJoin = 'round'; cx.lineWidth = clamp(px * 0.12, 1.1, 2);
    const gear = (G, n, rot, dx, dy, ink, fill) => { const c = Math.cos(rot) * px, s = Math.sin(rot) * px; cx.beginPath(); G.forEach(([x, y], j) => { const p = [dx + x * c - y * s, dy + x * s + y * c]; j ? cx.lineTo(...p) : cx.moveTo(...p); }); cx.closePath(); cx.fillStyle = fill; cx.fill(); cx.strokeStyle = ink; cx.stroke(); };
    gear(GEAR, NA, turn, 0, 0, 'rgba(143,180,238,.8)', 'rgba(20,40,75,.34)');
    for (const an of [-dir, Math.PI - dir]) {
      const d = ((NA + NB) / 2) * px, x = Math.cos(an) * d, y = Math.sin(an) * d, rot = meshed(NA, NB, turn, an);
      gear(GEAR2, NB, rot, x, y, 'rgba(143,180,238,.6)', 'rgba(20,40,75,.26)');
      cx.beginPath(); cx.arc(x, y, px * 1.7, 0, TAU); cx.stroke();
      for (let j = 0; j < 3; j++) { const b = rot + (j * TAU) / 3; cx.beginPath(); cx.arc(x + Math.cos(b) * px * 3, y + Math.sin(b) * px * 3, px * 0.62, 0, TAU); cx.stroke(); }
    }
    cx.lineWidth = Math.max(3, r * 0.026); cx.strokeStyle = 'rgba(255,255,255,.13)'; cx.beginPath(); cx.arc(0, 0, r * 0.8, 0, TAU); cx.stroke();
    cx.strokeStyle = '#ffd166'; cx.lineCap = 'round'; cx.beginPath(); cx.arc(0, 0, r * 0.8, -TAU / 4, -TAU / 4 + TAU * clamp(u / T.n, 0.0001, 1)); cx.stroke();
    cx.restore(); cx.globalAlpha = 1;
  }

  /* ---------- playing it ---------- */
  let ac = null, muteG = null, run = null, muted = false, blocked = false, base = 0, clock = 0, raf = 0, veil = 0, veilAt = -9, frozen = false, away = 0, started = false;
  // Skipping: leave goes 0 to 1 while the scene fades, arrive 1 to 0 while the headline comes.
  let skipping = 0, leave = 0, arrive = 0, leaveBy = 0;
  const timers = new Set();
  let waking = null; // the first play's sound, already on its way
  let waits = true, early = false; // the clock hasn't started; Skip was tapped by then
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
  const to = (m) => { if (mode === m) return; mode = m; onMode?.(m); };
  const tell = () => onSound?.({ muted, blocked });
  const at = () => Math.max(base, base + now() - clock);

  function audioOn() {
    if (ac) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    ac = ctx && ctx.state !== 'closed' ? ctx : new C();
    muteG = ac.createGain(); muteG.gain.value = muted ? 0 : 1; muteG.connect(ac.destination);
    ac.onstatechange = heard;
  }
  // Is the sound going? Waits a moment for it to wake, but never hangs on it.
  async function wake() {
    if (ac && ac.state !== 'running') await Promise.race([ac.resume().catch(() => {}), wait(400)]);
    return ac?.state === 'running';
  }
  // Sound that stopped by itself (a call) needs a tap again; sound that came
  // back by itself joins where the picture is.
  function heard() {
    if (gone || frozen || away || waits) return;
    const off = ac.state !== 'running';
    if (off === blocked) return;
    blocked = off;
    if (off) stopScore(0); else if (!skipping) startScore(at());
    tell();
  }
  function stopScore(fade = 0.25) { if (!run) return; const r = run; run = null; r.gain.setTargetAtTime(0, ac.currentTime, fade / 4 || 0.001); later(() => r.disconnect(), fade * 1000 + 300); }
  function startScore(from) {
    if (!ac) return; stopScore(); run = ac.createGain(); run.connect(muteG);
    const t0 = ac.currentTime + 0.05, s = score(ac, run, t0, from + 0.05), mine = run;
    const feed = () => { if (!gone && run === mine && s.pump(from + 0.05 + ac.currentTime - t0 + 1.2)) later(feed, 250); };
    feed();
  }
  async function play(from = 0) {
    frozen = false; skipping = leave = arrive = 0; audioOn(); cancelAnimationFrame(raf); saidIx = -1; time = from; if (setFont()) layout(); waits = true; to('play'); draw();
    // Start the picture with the sound.
    const ok = await (waking || wake());
    waking = null;
    if (gone || mode !== 'play') return;
    waits = false;
    if (early) { early = false; from = SKIP_TO; veilAt = now(); }
    blocked = !ok && !!ac; base = from; clock = now();
    if (document.hidden) away = now();
    if (ok) startScore(from);
    tell(); loop();
  }
  function loop() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (gone || frozen || document.hidden) return;
      try {
        time = skipping ? Math.min(at(), leaveBy) : at();
        if (skipping) {
          leave = clamp((now() - skipping) / OUT); veil = smooth(leave);
          if (leave >= 1) land();
        } else { const p = clamp((now() - veilAt) / IN); arrive = (1 - p) ** 3; veil = 1 - smooth(clamp(p * 1.25)); }
        if (mode === 'play' && time >= T.end) to('final');
        if (plain && unwritten(time) && setFont()) layout();
        say(); draw();
        if (!started) { started = true; onStart?.(); }
        loop();
      } catch (e) { onFail?.(e); }
    });
  }
  function say() { const i = time >= T.soon ? 5 : time >= T.slam ? 4 : time >= T.lines ? Math.min(3, Math.floor((time - T.lines) / T.each)) : -1; if (i !== saidIx) { saidIx = i; $('say').textContent = i < 0 ? '' : i < 4 ? LINES[i] : i === 4 ? `${el.h1.textContent}` : el.soon.textContent; } }
  function skip() {
    if (waits) { early = true; return; } // it starts there
    if (mode !== 'play' || skipping || time >= SKIP_TO) return; // on its way, or there
    skipping = now(); frozen = false;
    leaveBy = time < T.slam ? T.slam - 0.01 : Infinity; // the headline doesn't flash by on the way out
    stopScore(OUT); loop();
  }
  function land() {
    skipping = leave = 0; arrive = veil = 1;
    time = base = SKIP_TO; clock = veilAt = now();
    if (setFont()) layout();
    if (!blocked) startScore(base);
  }
  // The speaker button. A tap is what the browser was waiting for: the music
  // comes in where the picture is.
  function sound(on = blocked || muted) {
    muted = !on;
    if (on && blocked && ac) {
      Promise.resolve(ac.resume()).catch(() => {}).then(() => { if (!gone && ac.state === 'running' && blocked) heard(); });
    }
    if (muteG) muteG.gain.setTargetAtTime(muted ? 0 : 1, ac.currentTime, 0.02);
    tell();
  }

  /* ---------- the page around it ---------- */
  // Leaving the app pauses the picture and the sound together.
  function seen(e) {
    if (gone || frozen) return;
    if (document.hidden || e?.type === 'pagehide') { if (!away) away = now(); ac?.suspend().catch(() => {}); return; }
    if (away) { clock += now() - away; veilAt += now() - away; if (skipping) skipping += now() - away; away = 0; }
    if (waits) { ac?.resume().catch(() => {}); return; }
    if (ac && !blocked) wake().then((ok) => { if (!ok && !gone && !away) heard(); });
    loop();
  }
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  const moved = () => later(() => { setCalm(); if (mode !== 'ready') draw(); }, 0); // after the app's own setting has heard it (motion.js)
  document.addEventListener('visibilitychange', seen);
  window.addEventListener('pagehide', seen);
  window.addEventListener('pageshow', seen);
  mq.addEventListener?.('change', moved);
  const ro = new ResizeObserver(() => { setFont(); layout(); });
  // A moment later: React runs effects twice in dev, and the first one is
  // already gone by then. Getting the robot ready takes the longest, so it
  // happens before the clock starts, not in the middle.
  later(async () => {
    try {
      const font = Promise.race([askFont(), wait(1000)]);
      if (test.t == null) { audioOn(); waking = wake(); }
      ro.observe(root); layout(); robotOn();
      await font;
      if (gone) return;
      setFont(); layout();
      if (test.t != null) return seek(test.t);
      await play(test.from || 0);
    } catch (e) { if (!gone) onFail?.(e); }
  }, 30);

  function seek(t) { cancelAnimationFrame(raf); stopScore(); frozen = true; waits = false; to(t >= T.end ? 'final' : 'play'); time = t; veil = skipping = leave = arrive = 0; if (setFont()) layout(); say(); draw(); if (!started) { started = true; onStart?.(); } }
  return {
    skip, sound, seek,
    sleep: () => seen({ type: 'pagehide' }), // the app is being put away (soundSession.js)
    replay: () => play(0),
    get state() { return { mode, time, muted, blocked, calm, audio: ac && ac.state, gain: muteG && muteG.gain.value, bot: !!bot, rScale, plain }; },
    dispose() {
      if (gone) return;
      gone = true;
      cancelAnimationFrame(raf);
      for (const id of timers) clearTimeout(id);
      timers.clear();
      ro.disconnect();
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('pagehide', seen);
      window.removeEventListener('pageshow', seen);
      mq.removeEventListener?.('change', moved);
      if (ac) {
        ac.onstatechange = null;
        const a = ac;
        try { muteG.gain.setTargetAtTime(0, a.currentTime, 0.03); } catch { /* closed already */ }
        setTimeout(() => a.close().catch(() => {}), 200); // faded, not cut
      }
      rc.removeEventListener('webglcontextlost', lost);
      bot?.dispose(); bot = null;
      still.src = '';
      // iPhones keep a canvas's memory until it's small.
      for (const c of [cv, rc, ...Object.values(sprites)]) c.width = c.height = 0;
    },
  };
}
