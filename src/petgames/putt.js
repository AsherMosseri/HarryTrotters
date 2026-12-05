// Pet Putt (3.6): mini golf with your pet. Plain math, no DOM, so the game
// screen and scripts/test-pet-newgames.mjs run the same thing. The holes and
// the rules for each difficulty are in functions/shared/petPutt.js.
//
// 2D ball physics on a fixed step (DT): the green slows the ball at a steady
// rate (mu, more on foam), slopes push it, belts carry it, and it bounces off
// walls, bolt bumpers, moving carts and the spinning intakes. A step never
// moves the ball more than half its size, and every wall is a line it is
// pushed back out of, so it can't pass through one however hard it's hit.
// Moving parts follow the hole's clock (t), so the same putt at the same
// moment always does the same thing.
import { BALL_R, PUTT_VMAX, puttLimit, puttRules } from '../../functions/shared/petPutt.js';
import { modeOr } from '../../functions/shared/petModes.js';

export const DT = 1 / 240;
export const FOAM = 3.4; // foam slows the ball this many times more
export const BELT_K = 3; // how quickly a belt brings the ball to its speed
export const REST_V = 1.6; // slower than this for REST_T seconds: stopped
export const REST_T = 0.12;
export const ROLL_MAX = 30; // seconds: a roll never lasts longer than this
export const VCAP = PUTT_VMAX * 1.3;
export const INTRO = 1.2; // seconds a new hole shows before the first putt
const E_WALL = 0.7;
const E_POST = 0.82;
const E_CART = 0.6;
const E_SPIN = 0.55;

// A game on one hole. spare: Infinite's spare strokes (shared/petPutt.js).
export function newPutt({ hole, mode = 'normal', k = 0, spare } = {}) {
  const m = modeOr(mode);
  return {
    hole,
    mode: m,
    k,
    R: puttRules(m, k),
    limit: puttLimit(hole.par, m, spare),
    t: 0,
    ball: { x: hole.tee[0], y: hole.tee[1], vx: 0, vy: 0 },
    from: [hole.tee[0], hole.tee[1]],
    status: 'aim', // aim → roll → aim … → sunk, or out (no strokes left)
    strokes: 0,
    rollT: 0,
    restT: 0,
    lock: INTRO,
    events: [],
  };
}

const event = (g, type, extra = {}) => {
  g.events.push({ type, at: g.t, ...extra });
  if (g.events.length > 30) g.events.splice(0, g.events.length - 30);
};

// Where a cart is at time t: its rectangle and how fast it's going.
export function cartAt(c, t, move = 1) {
  const w = (Math.PI * 2 * move) / c.period;
  const s = Math.sin(w * t + c.phase * Math.PI * 2);
  const v = Math.cos(w * t + c.phase * Math.PI * 2) * w;
  const ox = c.dx * s;
  const oy = c.dy * s;
  return { x0: c.r[0] + ox, y0: c.r[1] + oy, x1: c.r[2] + ox, y1: c.r[3] + oy, vx: c.dx * v, vy: c.dy * v };
}
// A spinner's angle at time t (radians) and its turn rate (radians a second).
export const spinOmega = (s, move = 1) => s.speed * move * Math.PI * 2;
export const spinAngle = (s, t, move = 1) => spinOmega(s, move) * t;

const inRect = (x, y, r) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
export function zonesAt(hole, x, y) {
  let foam = false;
  let ax = 0;
  let ay = 0;
  let belt = null;
  let pit = false;
  for (const z of hole.zones) {
    if (!inRect(x, y, z.r)) continue;
    if (z.kind === 'foam') foam = true;
    else if (z.kind === 'slope') {
      ax += z.ax;
      ay += z.ay;
    } else if (z.kind === 'belt') belt = z;
    else if (z.kind === 'pit') pit = true;
  }
  return { foam, ax, ay, belt, pit };
}

// Pushes the ball out of a line it overlaps and bounces it (e: how bouncy;
// ux, uy: the line's own speed there). Returns true if it touched.
function hitSeg(b, ax, ay, bx, by, e, ux = 0, uy = 0) {
  const r = BALL_R;
  const dx = bx - ax;
  const dy = by - ay;
  // Quick: far from the line's box?
  if (b.x + r < Math.min(ax, bx) || b.x - r > Math.max(ax, bx) || b.y + r < Math.min(ay, by) || b.y - r > Math.max(ay, by)) return false;
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((b.x - ax) * dx + (b.y - ay) * dy) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t;
  const qy = ay + dy * t;
  let nx = b.x - qx;
  let ny = b.y - qy;
  const d2 = nx * nx + ny * ny;
  if (d2 >= r * r) return false;
  let d = Math.sqrt(d2);
  if (d < 1e-9) {
    // Right on the line: out along its normal.
    const L = Math.sqrt(L2) || 1;
    nx = -dy / L;
    ny = dx / L;
    d = 0;
  } else {
    nx /= d;
    ny /= d;
  }
  b.x = qx + nx * r;
  b.y = qy + ny * r;
  bounce(b, nx, ny, e, ux, uy);
  return true;
}
function bounce(b, nx, ny, e, ux, uy) {
  const rvx = b.vx - ux;
  const rvy = b.vy - uy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
    // A little scrub along the wall.
    const tx = -ny;
    const ty = nx;
    const vt = (b.vx - ux) * tx + (b.vy - uy) * ty;
    b.vx -= vt * 0.04 * tx;
    b.vy -= vt * 0.04 * ty;
  }
}
function hitCircle(b, cx, cy, cr, e) {
  const r = BALL_R + cr;
  const nx0 = b.x - cx;
  const ny0 = b.y - cy;
  const d2 = nx0 * nx0 + ny0 * ny0;
  if (d2 >= r * r) return false;
  const d = Math.sqrt(d2) || 1e-9;
  const nx = nx0 / d;
  const ny = ny0 / d;
  b.x = cx + nx * r;
  b.y = cy + ny * r;
  bounce(b, nx, ny, e, 0, 0);
  return true;
}

// The moving parts: carts and spinners. Returns true if any touched the ball.
function hitMoving(g, b) {
  const { hole, R, t } = g;
  let hit = false;
  for (const c of hole.carts) {
    const q = cartAt(c, t, R.move);
    const segs = [
      [q.x0, q.y0, q.x1, q.y0],
      [q.x1, q.y0, q.x1, q.y1],
      [q.x1, q.y1, q.x0, q.y1],
      [q.x0, q.y1, q.x0, q.y0],
    ];
    for (const s of segs) if (hitSeg(b, s[0], s[1], s[2], s[3], E_CART, q.vx, q.vy)) hit = true;
  }
  for (const s of hole.spinners) {
    const a0 = spinAngle(s, t, R.move);
    const w = spinOmega(s, R.move);
    for (let i = 0; i < s.arms; i++) {
      const a = a0 + (i * Math.PI) / s.arms;
      const ex = Math.cos(a) * s.len;
      const ey = Math.sin(a) * s.len;
      // The arm's speed where the ball touches it: w × (point − middle).
      const L2 = s.len * s.len * 4;
      let u = ((b.x - (s.x - ex)) * 2 * ex + (b.y - (s.y - ey)) * 2 * ey) / L2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const px = s.x - ex + 2 * ex * u - s.x;
      const py = s.y - ey + 2 * ey * u - s.y;
      if (hitSeg(b, s.x - ex, s.y - ey, s.x + ex, s.y + ey, E_SPIN, -w * py, w * px)) hit = true;
    }
    if (hitCircle(b, s.x, s.y, 1.4, E_SPIN)) hit = true;
  }
  return hit;
}
function hitStatic(g, b) {
  const { hole } = g;
  let hit = false;
  for (const p of hole.posts) if (hitCircle(b, p.x, p.y, p.r, E_POST)) hit = true;
  for (const w of hole.walls) if (hitSeg(b, w[0], w[1], w[2], w[3], E_WALL)) hit = true;
  return hit;
}

// Putts: angle in radians (0 is right, π/2 is down the screen), power 0 to 1.
export const canPutt = (g) => g.status === 'aim' && g.t >= g.lock;
export function putt(g, angle, power) {
  if (!canPutt(g)) return false;
  const v = PUTT_VMAX * Math.max(0.02, Math.min(1, power));
  g.ball.vx = Math.cos(angle) * v;
  g.ball.vy = Math.sin(angle) * v;
  g.from = [g.ball.x, g.ball.y];
  g.strokes++;
  g.status = 'roll';
  g.rollT = 0;
  g.restT = 0;
  event(g, 'putt', { power });
  return true;
}

// One fixed step. Returns the game.
export function step(g) {
  g.t += DT;
  const b = g.ball;
  if (g.status === 'sunk') return g;
  if (g.status !== 'roll') {
    // At rest: only a moving part can nudge it (that's not a stroke).
    if (hitMoving(g, b) && Math.hypot(b.vx, b.vy) > 0.5) {
      hitStatic(g, b);
      g.status = 'roll';
      g.rollT = 0;
      g.restT = 0;
      g.nudged = true;
      event(g, 'nudge');
    } else {
      b.vx = 0;
      b.vy = 0;
      hitStatic(g, b);
    }
    return g;
  }
  g.rollT += DT;
  const { R, hole } = g;
  const z = zonesAt(hole, b.x, b.y);
  if (z.belt) {
    b.vx += (z.belt.ax - b.vx) * BELT_K * DT;
    b.vy += (z.belt.ay - b.vy) * BELT_K * DT;
  }
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 0) {
    const dec = Math.min(sp, R.mu * (z.foam ? FOAM : 1) * DT);
    b.vx -= (b.vx / sp) * dec;
    b.vy -= (b.vy / sp) * dec;
  }
  b.vx += z.ax * DT;
  b.vy += z.ay * DT;
  const s2 = Math.hypot(b.vx, b.vy);
  if (s2 > VCAP) {
    b.vx *= VCAP / s2;
    b.vy *= VCAP / s2;
  }
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  // Moving parts first, then the walls (they always win).
  const hm = hitMoving(g, b);
  const hs = hitStatic(g, b);
  if (hm && hitStatic(g, b)) hitStatic(g, b);
  if ((hm || hs) && Math.hypot(b.vx, b.vy) > 18) event(g, 'bonk', { hard: Math.hypot(b.vx, b.vy) });
  const speed = Math.hypot(b.vx, b.vy);
  // The cup.
  const [cx, cy] = hole.cup;
  const dc = Math.hypot(b.x - cx, b.y - cy);
  if (dc < R.cupR) {
    if (speed < R.capture) {
      b.x = cx;
      b.y = cy;
      b.vx = 0;
      b.vy = 0;
      g.status = 'sunk';
      event(g, 'sunk', { strokes: g.strokes });
      return g;
    }
    if (!g.lipped) {
      g.lipped = true;
      event(g, 'lip');
    }
  } else g.lipped = false;
  // Off the bench (a pit): back where it was putted from, and a stroke more.
  if (zonesAt(hole, b.x, b.y).pit) {
    b.x = g.from[0];
    b.y = g.from[1];
    b.vx = 0;
    b.vy = 0;
    g.strokes++;
    event(g, 'pit');
    return stop(g);
  }
  if (speed < REST_V) g.restT += DT;
  else g.restT = 0;
  if (g.restT >= REST_T || g.rollT >= ROLL_MAX) {
    b.vx = 0;
    b.vy = 0;
    return stop(g);
  }
  return g;
}
function stop(g) {
  g.status = g.strokes >= g.limit ? 'out' : 'aim';
  g.nudged = false;
  event(g, g.status === 'out' ? 'out' : 'rest');
  return g;
}

// ---------- the aiming guide ----------
// The ball's path for a putt (points every few steps), up to `len` units
// along it, with the moving parts where they are now. The game shows the
// difficulty's guide length; tests use the whole path.
export function pathOf(g, angle, power, len = Infinity, every = 6) {
  const s = clone(g);
  s.lock = 0;
  s.status = 'aim';
  putt(s, angle, power);
  const pts = [[s.ball.x, s.ball.y]];
  let run = 0;
  let px = s.ball.x;
  let py = s.ball.y;
  for (let i = 0; i < ROLL_MAX / DT && s.status === 'roll'; i++) {
    step(s);
    run += Math.hypot(s.ball.x - px, s.ball.y - py);
    px = s.ball.x;
    py = s.ball.y;
    if (i % every === 0) pts.push([px, py]);
    if (run >= len) break;
  }
  pts.push([px, py]);
  return { pts, sunk: s.status === 'sunk', run };
}

export function clone(g) {
  return { ...g, ball: { ...g.ball }, from: [...g.from], events: [] };
}

// Plays a putt to the end on a copy: { x, y, sunk, out, pit, t, strokes }.
// wait: seconds to wait before putting (the moving parts move on).
export function trial(g, angle, power, wait = 0) {
  const s = clone(g);
  s.t += wait;
  s.lock = 0;
  if (!putt(s, angle, power)) return null;
  for (let i = 0; i < ROLL_MAX / DT + 4 && s.status === 'roll'; i++) step(s);
  return { x: s.ball.x, y: s.ball.y, sunk: s.status === 'sunk', out: s.status === 'out', pit: s.events.some((e) => e.type === 'pit'), t: s.t, strokes: s.strokes, state: s };
}

// ---------- a solver (tests, and the scripted check) ----------
// How far each spot is from the cup, going around walls (units), on a grid
// one unit apart: { at(x, y), grid }. Spots the ball can't be are Infinity.
const FIELDS = new WeakMap();
export function fieldOf(hole) {
  if (FIELDS.has(hole)) return FIELDS.get(hole);
  const W = 100;
  const H = 150;
  const free = new Uint8Array(W * H);
  const pad = BALL_R + 0.3;
  const inPoly = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const segD = (x, y, w) => {
    const dx = w[2] - w[0];
    const dy = w[3] - w[1];
    const L2 = dx * dx + dy * dy;
    let t = L2 ? ((x - w[0]) * dx + (y - w[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - w[0] - dx * t, y - w[1] - dy * t);
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      if (!hole.floor.some((p) => inPoly(px, py, p))) continue;
      if (hole.blocks.some((p) => inPoly(px, py, p))) continue;
      if (hole.walls.some((w) => segD(px, py, w) < pad)) continue;
      if (hole.posts.some((p) => Math.hypot(px - p.x, py - p.y) < p.r + pad)) continue;
      if (hole.zones.some((z) => z.kind === 'pit' && inRect(px, py, z.r))) continue;
      free[y * W + x] = 1;
    }
  const dist = new Float64Array(W * H).fill(Infinity);
  const cx = Math.floor(hole.cup[0]);
  const cy = Math.floor(hole.cup[1]);
  // Dijkstra with a simple bucket queue (costs are 1 or √2, a bit more on foam).
  const foamAt = (x, y) => hole.zones.some((z) => z.kind === 'foam' && inRect(x + 0.5, y + 0.5, z.r));
  const heap = [];
  const push = (d, i) => {
    heap.push([d, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = y * W + x;
      dist[i] = Math.hypot(dx, dy);
      push(dist[i], i);
    }
  const N8 = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const x = i % W;
    const y = (i - x) / W;
    for (const [dx, dy, c] of N8) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (!free[j]) continue;
      if (dx && dy && (!free[y * W + nx] || !free[ny * W + x])) continue;
      const nd = d + c * (foamAt(nx, ny) ? 1.6 : 1);
      if (nd < dist[j]) {
        dist[j] = nd;
        push(nd, j);
      }
    }
  }
  const at = (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let best = Infinity;
    for (let r = 0; r <= 3 && best === Infinity; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const qx = ix + dx;
          const qy = iy + dy;
          if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
          const v = dist[qy * W + qx] + Math.hypot(dx, dy);
          if (v < best) best = v;
        }
    return best;
  };
  const f = { at, dist, free, W, H };
  FIELDS.set(hole, f);
  return f;
}

// The best putt it can find from where the ball is: { angle, power, wait, sunk, score }.
// Coarse over every direction and power, then finer around the best few.
// A putt that sinks wins; else the one that stops closest (around walls).
// careful: judge each putt by its worst result when it's off by a degree or
// a little power either way, the way a person's hand is (tests use this to
// say a hole can be beaten without a perfect shot).
export function planShot(g, { careful = false, waits } = {}) {
  const field = fieldOf(g.hole);
  const moving = g.hole.carts.length + g.hole.spinners.length > 0;
  const W8 = waits || (moving ? [0, 0.5, 1, 1.5, 2] : [0]);
  const one = (ang, p, wait) => {
    const r = trial(g, ang, p, wait);
    return { v: !r ? 9999 : r.sunk ? -1 : r.pit ? 500 : field.at(r.x, r.y), sunk: !!r?.sunk, t: r?.t || 0 };
  };
  const OFF = [
    [0, 0],
    [1.5, 0],
    [-1.5, 0],
    [0, 0.04],
    [0, -0.04],
  ];
  const judge = (ang, p, wait) => {
    if (!careful) {
      const r = one(ang, p, wait);
      return { angle: ang, power: p, wait, score: r.sunk ? -1000 + r.t * 0.01 : r.v, sunk: r.sunk };
    }
    let worst = -Infinity;
    let sum = 0;
    let sunk0 = false;
    for (const [da, dp] of OFF) {
      const r = one(ang + (da * Math.PI) / 180, Math.max(0.03, Math.min(1, p + dp)), wait);
      if (da === 0 && dp === 0) sunk0 = r.sunk;
      worst = Math.max(worst, r.v);
      sum += r.v;
    }
    // Sinks every time: best. Otherwise the worst case, and a bit of the average.
    return { angle: ang, power: p, wait, score: worst < 0 ? -1000 : worst + sum * 0.05, sunk: sunk0, sure: worst < 0 };
  };
  const cands = [];
  const da = moving ? 4 : 3;
  const dp = moving ? 0.07 : 0.05;
  for (const wait of W8)
    for (let a = 0; a < 360; a += da)
      for (let p = 0.08; p <= 1.0001; p += dp) cands.push({ ...judge((a * Math.PI) / 180, p, wait), a });
  cands.sort((a, b) => a.score - b.score);
  let best = cands[0];
  if (!(best.sure || (!careful && best.sunk))) {
    for (const c of cands.slice(0, 8))
      for (let d2 = -2; d2 <= 2; d2 += 0.5)
        for (let p2 = -0.04; p2 <= 0.0401; p2 += 0.01) {
          if (!d2 && !p2) continue;
          const j = judge(c.angle + (d2 * Math.PI) / 180, Math.max(0.03, Math.min(1, c.power + p2)), c.wait);
          if (j.score < best.score) best = j;
        }
  }
  return best;
}
