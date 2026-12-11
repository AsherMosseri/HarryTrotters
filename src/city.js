// Pet City (3.10): the town the pets live in, replacing the park's field.
// This file is the plain math behind it, with no React and no drawing: the
// map (streets, buildings, doors, trees), bumping into things, finding a way
// around buildings, the camera, and how other pets wander. The scene that
// draws it is src/components/city/PetCity.jsx; scripts/test-city.mjs checks
// this file. Nothing here talks to the server: walking is only on your device.

export const WORLD = { w: 1440, h: 1080 };
// Your pet's feet are a circle this big (world units; 1 unit = 1 px at zoom 1).
export const PET_R = 18;
export const WALK_SPEED = 230; // units a second, for your pet
export const WANDER_SPEED = 46; // the other pets stroll
export const CELL = 30; // the grid the way-finder walks on

// The streets: one main street across, one avenue down.
export const STREET = { y0: 470, y1: 560 };
export const AVENUE = { x0: 680, x1: 770 };
export const WALK = 24; // sidewalk width

// Buildings: x, y, w, h is everything drawn (roof and front), so a pet can't
// walk behind one. door: the x of the front door, on the bottom edge. A
// building with an `open` action has a door you can walk in.
export const BUILDINGS = [
  { id: 'arcade', name: 'Arcade', x: 110, y: 150, w: 420, h: 270, door: 300, open: 'games' },
  { id: 'food', name: 'Food shop', x: 880, y: 190, w: 320, h: 230, door: 1040, open: 'food' },
  { id: 'house1', name: 'House', x: 1250, y: 278, w: 140, h: 142 },
  { id: 'lab', name: 'Lab', x: 860, y: 640, w: 320, h: 220, door: 1020 },
  { id: 'house2', name: 'House', x: 1240, y: 650, w: 140, h: 142 },
  { id: 'house3', name: 'House', x: 1250, y: 880, w: 140, h: 142 },
];
// A second door on the arcade, to the team's #arcade chat (games for coins).
export const SIDE_DOORS = [{ id: 'arcade-chat', building: 'arcade', x: 470, open: 'chat' }];

// Round things: the fountain in the plaza and the trees (trunk and a bit).
export const FOUNTAIN = { x: 330, y: 820, r: 74 };
export const TREES = [
  [40, 70], [180, 60], [330, 56], [470, 70], [610, 64], [600, 200], [610, 340],
  [840, 70], [990, 60], [1140, 66], [1300, 60], [1410, 150], [1410, 420],
  [50, 640], [40, 800], [50, 960], [200, 1040], [460, 1040], [620, 960], [620, 650],
  [840, 950], [1000, 1010], [1150, 960], [1410, 640], [1410, 860], [1410, 1040],
].map(([x, y]) => ({ x, y, r: 24 }));
export const CIRCLES = [FOUNTAIN, ...TREES];
// The plaza (paved, around the fountain).
export const PLAZA = { x: 90, y: 630, w: 500, h: 380 };

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const buildingById = (id) => BUILDINGS.find((b) => b.id === id) || null;

// Every door you can walk in, with the strip of sidewalk in front of it that
// counts as "at the door".
export const DOORS = [
  ...BUILDINGS.filter((b) => b.open).map((b) => ({ id: b.id, building: b.id, x: b.door, open: b.open })),
  ...SIDE_DOORS,
].map((d) => {
  const b = buildingById(d.building);
  const bottom = b.y + b.h;
  // Where your pet stands to go in, and the zone that counts.
  return { ...d, name: d.open === 'chat' ? '#arcade chat' : b.name, stand: { x: d.x, y: bottom + PET_R + 2 }, zone: { x: d.x - 30, y: bottom - 8, w: 60, h: PET_R + 22 } };
});

const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

// Does a circle at (x, y) with radius r touch a building, a round thing or
// the edge of the world?
export function blocked(x, y, r = PET_R) {
  if (x < r || y < r || x > WORLD.w - r || y > WORLD.h - r) return true;
  for (const b of BUILDINGS) {
    const cx = clamp(x, b.x, b.x + b.w);
    const cy = clamp(y, b.y, b.y + b.h);
    if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
  }
  for (const c of CIRCLES) if ((x - c.x) ** 2 + (y - c.y) ** 2 < (r + c.r) ** 2) return true;
  return false;
}

// Push a circle out of whatever it overlaps (the nearest way out), so a pet
// slides along a wall instead of stopping dead. Two passes settle corners.
export function pushOut(x, y, r = PET_R) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const b of BUILDINGS) {
      const cx = clamp(x, b.x, b.x + b.w);
      const cy = clamp(y, b.y, b.y + b.h);
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      moved = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * r;
        y = cy + (dy / d) * r;
      } else {
        // The center is inside: out through the nearest side.
        const out = [
          [x - b.x + r, -1, 0],
          [b.x + b.w - x + r, 1, 0],
          [y - b.y + r, 0, -1],
          [b.y + b.h - y + r, 0, 1],
        ].sort((p, q) => p[0] - q[0])[0];
        x += out[1] * out[0];
        y += out[2] * out[0];
      }
    }
    for (const c of CIRCLES) {
      const dx = x - c.x;
      const dy = y - c.y;
      const d2 = dx * dx + dy * dy;
      const min = r + c.r;
      if (d2 >= min * min) continue;
      moved = true;
      const d = Math.sqrt(d2) || 1;
      x = c.x + ((d2 > 1e-9 ? dx : 1) / d) * min;
      y = c.y + ((d2 > 1e-9 ? dy : 0) / d) * min;
    }
    x = clamp(x, r, WORLD.w - r);
    y = clamp(y, r, WORLD.h - r);
    if (!moved) break;
  }
  return { x, y };
}

// One step of walking from (x, y) by (dx, dy): each axis on its own, so a
// diagonal into a wall slides along it.
export function stepMove(x, y, dx, dy, r = PET_R) {
  let nx = x + dx;
  let ny = y;
  if (blocked(nx, ny, r)) ({ x: nx, y: ny } = pushOut(nx, ny, r));
  ny += dy;
  if (blocked(nx, ny, r)) ({ x: nx, y: ny } = pushOut(nx, ny, r));
  // Never end up in a wall (a tiny step can't tunnel, but be sure).
  if (blocked(nx, ny, r - 0.5)) return { x, y };
  return { x: nx, y: ny };
}

// Is the straight line from a to b clear for a circle of radius r?
export function lineClear(a, b, r = PET_R) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(d / 10));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (blocked(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, r)) return false;
  }
  return true;
}

// ---------- finding the way ----------
export const COLS = Math.ceil(WORLD.w / CELL);
export const ROWS = Math.ceil(WORLD.h / CELL);
const cellCenter = (i) => ({ x: (i % COLS) * CELL + CELL / 2, y: Math.floor(i / COLS) * CELL + CELL / 2 });
// Which grid cells a pet can stand in (worked out once).
export const OPEN = (() => {
  const g = new Uint8Array(COLS * ROWS);
  for (let i = 0; i < g.length; i++) {
    const c = cellCenter(i);
    g[i] = blocked(c.x, c.y, PET_R) ? 0 : 1;
  }
  return g;
})();
export const OPEN_CELLS = [...OPEN.keys()].filter((i) => OPEN[i]);
const cellOf = (x, y) => clamp(Math.floor(y / CELL), 0, ROWS - 1) * COLS + clamp(Math.floor(x / CELL), 0, COLS - 1);

// The open cell nearest to (x, y).
export function nearestOpen(x, y) {
  const start = cellOf(x, y);
  if (OPEN[start]) return start;
  let best = -1;
  let bd = Infinity;
  for (const i of OPEN_CELLS) {
    const c = cellCenter(i);
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

// The nearest spot a pet can stand at, for a tap that landed in a wall.
export function nearestStand(x, y) {
  x = clamp(x, PET_R, WORLD.w - PET_R);
  y = clamp(y, PET_R, WORLD.h - PET_R);
  if (!blocked(x, y)) return { x, y };
  const p = pushOut(x, y);
  if (!blocked(p.x, p.y)) return p;
  return cellCenter(nearestOpen(x, y));
}

// A way from `from` to `to` around the buildings: a short list of points to
// walk to in turn (the last one is `to`, moved out of any wall). A* on the
// grid, then corners cut wherever the straight line is clear.
export function findPath(from, to) {
  const goal = nearestStand(to.x, to.y);
  if (lineClear(from, goal)) return [goal];
  const s = nearestOpen(from.x, from.y);
  const t = nearestOpen(goal.x, goal.y);
  if (s < 0 || t < 0) return [goal];
  const n = COLS * ROWS;
  const gScore = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const h = (i) => {
    const dx = Math.abs((i % COLS) - (t % COLS));
    const dy = Math.abs(Math.floor(i / COLS) - Math.floor(t / COLS));
    return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy);
  };
  // A small binary heap of [f, cell].
  const heap = [];
  const push = (f, i) => {
    heap.push([f, i]);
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
  gScore[s] = 0;
  push(h(s), s);
  let found = false;
  while (heap.length) {
    const [, i] = pop();
    if (closed[i]) continue;
    if (i === t) {
      found = true;
      break;
    }
    closed[i] = 1;
    const cx = i % COLS;
    const cy = Math.floor(i / COLS);
    for (let oy = -1; oy <= 1; oy++)
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        const j = ny * COLS + nx;
        if (!OPEN[j] || closed[j]) continue;
        // No cutting a corner between two walls.
        if (ox && oy && (!OPEN[cy * COLS + nx] || !OPEN[ny * COLS + cx])) continue;
        const g = gScore[i] + (ox && oy ? 1.4142 : 1);
        if (g < gScore[j]) {
          gScore[j] = g;
          came[j] = i;
          push(g + h(j), j);
        }
      }
  }
  if (!found) return [goal];
  const cells = [];
  for (let i = t; i !== -1; i = came[i]) cells.push(cellCenter(i));
  cells.reverse();
  const pts = [...cells.slice(1), goal];
  // Cut corners: from where we are, go on to the next point while it's
  // still in a straight clear line (one pass, so a long way stays cheap).
  const out = [];
  let at = from;
  let k = 0;
  while (k < pts.length) {
    let far = k;
    while (far + 1 < pts.length && lineClear(at, pts[far + 1])) far++;
    out.push(pts[far]);
    at = pts[far];
    k = far + 1;
  }
  return out;
}

// Walk along a path for dt seconds: returns the new spot and what's left of
// the path (empty when there).
export function followPath(pos, path, speed, dt) {
  let { x, y } = pos;
  let left = speed * dt;
  const rest = path.slice();
  let dir = 0;
  while (rest.length && left > 0) {
    const p = rest[0];
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.hypot(dx, dy);
    if (Math.abs(dx) > 0.5) dir = dx < 0 ? -1 : 1;
    if (d <= left) {
      left -= d;
      const m = stepMove(x, y, dx, dy);
      x = m.x;
      y = m.y;
      rest.shift();
    } else {
      const m = stepMove(x, y, (dx / d) * left, (dy / d) * left);
      // Stuck against something (a corner): give up on this point.
      if (Math.hypot(m.x - x, m.y - y) < left * 0.05) rest.shift();
      x = m.x;
      y = m.y;
      left = 0;
    }
  }
  return { x, y, path: rest, dir };
}

// Arrow keys or WASD held: a direction (length 1 or 0).
export function keyDir(keys) {
  let dx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  let dy = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
  const d = Math.hypot(dx, dy);
  if (d) {
    dx /= d;
    dy /= d;
  }
  return { dx, dy };
}
export const KEY_NAMES = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  a: 'left',
  d: 'right',
  w: 'up',
  s: 'down',
  A: 'left',
  D: 'right',
  W: 'up',
  S: 'down',
};

// The door your pet is standing at, or null.
export const doorAt = (x, y) => DOORS.find((d) => inRect(x, y, d.zone)) || null;

// What a tap at (x, y) in the world is on: a door or a building (walk to its
// door) or open ground.
export function tapTarget(x, y) {
  for (const d of DOORS) if (inRect(x, y, { x: d.zone.x - 6, y: d.zone.y - 40, w: d.zone.w + 12, h: d.zone.h + 40 })) return { door: d };
  for (const b of BUILDINGS) {
    if (!inRect(x, y, b)) continue;
    if (!b.open) return { building: b };
    // The arcade: the part nearer its side door goes to the chat door.
    const side = SIDE_DOORS.find((s) => s.building === b.id);
    const d = side && Math.abs(x - side.x) < Math.abs(x - b.door) ? DOORS.find((q) => q.id === side.id) : DOORS.find((q) => q.id === b.id);
    return { door: d };
  }
  return { ground: nearestStand(x, y) };
}

// ---------- the camera ----------
// How much to zoom: a phone sees about 560 units across (and a short view
// about 520 down), a big screen 1:1.
export const zoomFor = (viewW, compact = false, viewH = Infinity) =>
  compact ? clamp(viewW / 1150, 0.28, 0.6) : clamp(Math.min(viewW / 560, viewH / 520), 0.6, 1);

// The top-left corner of what you see, in world units, centered on (x, y)
// and kept inside the world.
export function cameraFor(x, y, viewW, viewH, zoom) {
  const vw = viewW / zoom;
  const vh = viewH / zoom;
  return {
    x: vw >= WORLD.w ? (WORLD.w - vw) / 2 : clamp(x - vw / 2, 0, WORLD.w - vw),
    y: vh >= WORLD.h ? (WORLD.h - vh) / 2 : clamp(y - vh / 2, 0, WORLD.h - vh),
  };
}

// The camera moves toward where it wants to be (ease = 0 jumps there: with
// Reduce Motion).
export function easeCamera(cam, want, dt, ease = 7) {
  if (!ease) return { ...want };
  const k = 1 - Math.exp(-dt * ease);
  const x = cam.x + (want.x - cam.x) * k;
  const y = cam.y + (want.y - cam.y) * k;
  return { x: Math.abs(want.x - x) < 0.05 ? want.x : x, y: Math.abs(want.y - y) < 0.05 ? want.y : y };
}

// ---------- the other pets ----------
// A small number from a name, so each pet keeps its own spot and rhythm.
export const spin = (s) => [...String(s)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
// A tiny seeded random (mulberry32).
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Where a pet stands when it isn't walking: its own open spot. `area` keeps
// it inside part of the map (the strip the Today card shows).
export function homeFor(key, area = null) {
  const cells = area ? OPEN_CELLS.filter((i) => inRect(cellCenter(i).x, cellCenter(i).y, area)) : OPEN_CELLS;
  const list = cells.length ? cells : OPEN_CELLS;
  const c = cellCenter(list[spin(key) % list.length]);
  // A little off the grid, so a crowd doesn't line up.
  const r = seeded(spin(key) ^ 0x9e37);
  const p = { x: c.x + (r() - 0.5) * 14, y: c.y + (r() - 0.5) * 14 };
  return blocked(p.x, p.y) ? c : p;
}

// A new wanderer: at home, waiting a moment before its first stroll.
export function newWanderer(key, area = null) {
  const home = homeFor(key, area);
  const rand = seeded(spin(key));
  return { x: home.x, y: home.y, path: [], wait: 0.5 + rand() * 4, dir: rand() < 0.5 ? -1 : 1, rand, moving: false };
}

// One tick for a wandering pet: wait, then pick somewhere near (within
// `range`) that it can get to, and stroll there.
export function wanderStep(w, dt, { speed = WANDER_SPEED, range = 320 } = {}) {
  if (w.path.length) {
    const m = followPath(w, w.path, speed, dt);
    w.x = m.x;
    w.y = m.y;
    w.path = m.path;
    if (m.dir) w.dir = m.dir;
    w.moving = w.path.length > 0;
    if (!w.moving) w.wait = 1.5 + w.rand() * 5;
    return w;
  }
  w.moving = false;
  w.wait -= dt;
  if (w.wait > 0) return w;
  // Try a few spots; a straight clear line first (cheap), else one spot
  // the way-finder can reach without a long way round.
  let detour = null;
  for (let tries = 0; tries < 6; tries++) {
    const a = w.rand() * Math.PI * 2;
    const d = 60 + w.rand() * range;
    const to = { x: w.x + Math.cos(a) * d, y: w.y + Math.sin(a) * d };
    if (to.x < PET_R || to.y < PET_R || to.x > WORLD.w - PET_R || to.y > WORLD.h - PET_R || blocked(to.x, to.y)) continue;
    if (lineClear(w, to)) {
      w.path = [to];
      w.moving = true;
      return w;
    }
    detour = detour || { to, d };
  }
  if (detour) {
    const { to, d } = detour;
    const path = findPath(w, to);
    // Not a long way round (that looks odd for a stroll).
    let len = 0;
    let at = w;
    for (const p of path) {
      len += Math.hypot(p.x - at.x, p.y - at.y);
      at = p;
    }
    if (len <= d * 1.8) {
      w.path = path;
      w.moving = true;
      return w;
    }
  }
  w.wait = 1 + w.rand() * 2;
  return w;
}

// Where your pet starts: on the plaza side of the main street.
export const START = { x: 560, y: 610 };
// The strip the small Today card shows (the main street with the arcade and
// the food shop above it).
export const TODAY_AREA = { x: 40, y: 430, w: 1360, h: 200 };
export const TODAY_FOCUS = { x: 655, y: 410 };
