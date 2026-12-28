// How the electrical diagram is laid out: the port list, which way the long
// wires between hubs go around, and Tidy up. All of it is display or placement
// only. Nothing here changes what's plugged into what.
import { DEV_H, DEV_W, PART_TYPES, partSize, portName, portPos, wireKind, wirePath } from './electrical.js';

const isHub = (p) => !!PART_TYPES[p?.type]?.hub;
const nameOf = (p) => p.label || PART_TYPES[p.type]?.name || '';
const ends = (w) => [
  [w.from, w.to],
  [w.to, w.from],
];

// What's plugged into each hub, in the order of its ports:
// [{ hub, rows: [{ port, to, kind, wire, part, mismatch }] }]. A port with two
// wires saved on it lists both, like the drawing shows them.
export function portLists(parts, wires) {
  return parts.filter(isHub).map((hub) => ({
    hub,
    rows: PART_TYPES[hub.type].ports.flatMap((port) =>
      wires.flatMap((w) =>
        ends(w)
          .filter(([mine]) => mine[0] === hub.id && mine[1] === port.id)
          .flatMap(([, other]) => {
            const op = parts.find((p) => p.id === other[0]);
            const def = PART_TYPES[op?.type]?.ports.find((x) => x.id === other[1]);
            if (!def) return [];
            return [
              {
                port: portName(hub, port),
                to: isHub(op) ? `${nameOf(op)}, ${portName(op, def)}` : nameOf(op),
                kind: port.kind,
                wire: w.id,
                part: op.id,
                mismatch: wireKind(parts, w).mismatch,
              },
            ];
          }),
      ),
    ),
  }));
}

// A path ("M… L… Q… C…") as points along it, to see what it crosses.
const STEPS = 14;
function pointsOf(d) {
  const out = [];
  let at = [0, 0];
  for (const [, cmd, rest] of d.matchAll(/([MLQC])([^MLQC]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).map(Number);
    const p = [];
    for (let i = 0; i < n.length; i += 2) p.push([n[i], n[i + 1]]);
    if (cmd === 'M' || cmd === 'L') out.push(p[0]);
    else
      for (let i = 1; i <= STEPS; i++) {
        const t = i / STEPS;
        const u = 1 - t;
        const mix = (k) =>
          cmd === 'Q'
            ? u * u * at[k] + 2 * u * t * p[0][k] + t * t * p[1][k]
            : u ** 3 * at[k] + 3 * u * u * t * p[0][k] + 3 * u * t * t * p[1][k] + t ** 3 * p[2][k];
        out.push([mix(0), mix(1)]);
      }
    at = p[p.length - 1];
  }
  return out;
}
const turn = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
function meets(p, q) {
  let n = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    const [left, right] = a[0] < b[0] ? [a[0], b[0]] : [b[0], a[0]];
    const [top, bottom] = a[1] < b[1] ? [a[1], b[1]] : [b[1], a[1]];
    for (let j = 1; j < q.length; j++) {
      const c = q[j - 1];
      const d = q[j];
      // Most pieces are nowhere near each other.
      if ((c[0] > right && d[0] > right) || (c[0] < left && d[0] < left) || (c[1] > bottom && d[1] > bottom) || (c[1] < top && d[1] < top)) continue;
      if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) n++;
    }
  }
  return n;
}

const endPos = (parts, [id, port]) => {
  const p = parts.find((x) => x.id === id);
  return p ? portPos(p, port) : null;
};
const plain = (parts, w) => {
  const a = endPos(parts, w.from);
  const b = endPos(parts, w.to);
  return a && b ? wirePath(a, b) : '';
};

// How many times wires cross each other, drawn along `routes` (or the usual way).
export function crossings(parts, wires, routes = new Map()) {
  const paths = wires.map((w) => routes.get(w.id) || plain(parts, w)).filter(Boolean).map(pointsOf);
  let n = 0;
  paths.forEach((p, i) => paths.slice(i + 1).forEach((q) => (n += meets(p, q))));
  return n;
}

// Straight runs with rounded corners.
function corners(points, r = 16) {
  let d = `M${points[0]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [p, c, n] = [points[i - 1], points[i], points[i + 1]];
    const toward = (to) => {
      const len = Math.hypot(to[0] - c[0], to[1] - c[1]) || 1;
      const k = Math.min(r, len / 2) / len;
      return [c[0] + (to[0] - c[0]) * k, c[1] + (to[1] - c[1]) * k];
    };
    d += ` L${toward(p)} Q${c} ${toward(n)}`;
  }
  return `${d} L${points[points.length - 1]}`;
}

// The wires between two hubs can go the usual way or around the outside.
// Each takes the way that crosses fewer wires and parts, and the
// usual way when it makes no difference. Returns Map(wire id → path).
export function wireRoutes(parts, wires) {
  const routes = new Map();
  const drawn = wires.map((w) => ({ w, pts: plain(parts, w) })).filter((x) => x.pts);
  for (const x of drawn) x.pts = pointsOf(x.pts);
  const long = drawn.filter(({ w }) => {
    const [a, b] = [w.from, w.to].map(([id]) => parts.find((p) => p.id === id));
    return isHub(a) && isHub(b) && a !== b && endPos(parts, w.from).side === endPos(parts, w.to).side;
  });
  if (!long.length) return routes;
  const boxes = parts.filter((p) => p.type !== 'text' && PART_TYPES[p.type]).map((p) => ({ id: p.id, x: p.x, y: p.y, ...partSize(p) }));
  const cost = (x, pts) => {
    const mine = [x.w.from[0], x.w.to[0]];
    const over = boxes.filter((b) => !mine.includes(b.id) && pts.some(([px, py]) => px > b.x && px < b.x + b.w && py > b.y && py < b.y + b.h)).length;
    return over + drawn.reduce((n, o) => n + (o === x ? 0 : meets(pts, o.pts)), 0);
  };
  // The other ways around: outside every part on the left (over the top of
  // whatever feeds the first hub, or just above the hub), or on the right.
  const around = (x, i) => {
    const [a, b] = [x.w.from, x.w.to].map((e) => endPos(parts, e));
    if (!['top', 'right'].includes(a.side)) return [];
    const [first, second] = a.y <= b.y ? [x.w.from, x.w.to] : [x.w.to, x.w.from];
    const [p, q] = a.y <= b.y ? [a, b] : [b, a];
    const roof = (e) => parts.find((o) => o.id === e[0]).y - 14;
    const beside = boxes.filter((o) => o.y < q.y && o.y + o.h > p.y - 260);
    const right = Math.max(...beside.map((o) => o.x + o.w)) + 34 + i * 24;
    const left = Math.min(...beside.map((o) => o.x)) - 34 - i * 24;
    if (a.side === 'right') return [corners([[p.x, p.y], [right, p.y], [right, q.y], [q.x, q.y]])];
    const near = roof(first);
    const over = Math.min(near, ...beside.filter((o) => o.x < p.x && o.y < near).map((o) => o.y - 20));
    const go = (side, top) =>
      corners([
        [p.x, p.y],
        [p.x, top],
        [side, top],
        [side, roof(second)],
        [q.x, roof(second)],
        [q.x, q.y],
      ]);
    return [go(left, near), go(left, over), go(right, near)];
  };
  const ways = long.map((x, i) => [plain(parts, x.w), ...around(x, i)].map((d) => ({ d, pts: pointsOf(d) })));
  // Twice, so an early pick can answer a later one.
  for (let pass = 0; pass < 2; pass++)
    long.forEach((x, i) => {
      const costs = ways[i].map((w) => cost(x, w.pts));
      const best = costs.indexOf(Math.min(...costs));
      x.pts = ways[i][best].pts;
      if (best) routes.set(x.w.id, ways[i][best].d);
      else routes.delete(x.w.id);
    });
  return routes;
}

const snap = (v) => Math.round(v / 10) * 10;
const STEP = 60; // one part under another
const COL = 210; // a hub's left column, from the hub's left edge

// Tidy up: hubs in one column, and each part beside the port it plugs into, in
// the ports' order, with its wires facing the hub. Returns the same parts with
// new x, y and side; labels, types and the wires stay as they are.
export function tidyParts(parts, wires) {
  if (!parts.length) return parts;
  const byId = new Map(parts.map((p) => [p.id, p]));
  const spot = new Map(); // id → { x, y, side? }
  const hubs = parts.filter(isHub).sort((a, b) => a.y - b.y || a.x - b.x);
  // With no hub, from the top left part. Not a note: those get moved out from
  // there, so the next Tidy up would start somewhere else and move everything.
  const solid = parts.filter((p) => p.type !== 'text');
  const x0 = snap(hubs[0]?.x ?? Math.min(...(solid.length ? solid : parts).map((p) => p.x)));
  let y = snap(hubs[0]?.y ?? Math.min(...(solid.length ? solid : parts).map((p) => p.y)));
  let bottom = y;

  // Each device goes with the first hub it plugs into, on the side of that port.
  const home = new Map();
  for (const [h, hub] of hubs.entries())
    for (const w of wires)
      for (const [mine, other] of ends(w)) {
        const p = byId.get(other[0]);
        if (mine[0] !== hub.id || !p || isHub(p) || !PART_TYPES[p.type]) continue;
        const port = PART_TYPES[hub.type].ports.find((q) => q.id === mine[1]);
        if (!port) continue;
        const had = home.get(p.id);
        if (!had) home.set(p.id, { h, side: port.side, at: [port] });
        else if (had.h === h && had.side === port.side) had.at.push(port);
      }
  // What plugs into a device instead (the battery into the power switch) comes with it.
  const chained = new Map();
  for (let more = true; more; ) {
    more = false;
    for (const w of wires)
      for (const [mine, other] of ends(w)) {
        const p = byId.get(other[0]);
        if (!p || isHub(p) || home.has(p.id) || chained.has(p.id) || !(home.has(mine[0]) || chained.has(mine[0]))) continue;
        chained.set(p.id, mine[0]);
        more = true;
      }
  }
  const chainOf = (id) => [...chained].filter(([, on]) => on === id).flatMap(([c]) => [c, ...chainOf(c)]);
  const mean = (list, k) => list.reduce((s, p) => s + p[k], 0) / list.length;

  hubs.forEach((hub, h) => {
    const { w, h: tall } = PART_TYPES[hub.type];
    const on = (side, k) =>
      [...home]
        .filter(([, v]) => v.h === h && v.side === side)
        .map(([id, v]) => ({ id, v: mean(v.at, k) }))
        .sort((a, b) => a.v - b.v);
    const tops = on('top', 'x');
    const power = tops.filter((t) => home.get(t.id).at[0].kind === 'power');
    const above = tops.filter((t) => !power.includes(t));
    const stack = power.flatMap((t) => [t.id, ...chainOf(t.id)]);
    if (h) y += Math.max(stack.length * STEP + 20, above.length ? 90 : 0);
    spot.set(hub.id, { x: x0, y });
    // The switch and battery: up and to the left, over the left column.
    stack.forEach((id, i) => spot.set(id, { x: x0 - COL, y: y - 80 - i * STEP, side: i ? 'left' : 'right' }));
    above.forEach((t, i) => spot.set(t.id, { x: snap(x0 + t.v - DEV_W / 2 + i * (DEV_W + 10)), y: y - 100, side: 'bottom' }));

    const column = (list, x, side, least) => {
      const top = snap(Math.max(least, y + mean(list, 'v') - (list.length * STEP) / 2));
      list.forEach((t, i) => spot.set(t.id, { x, y: top + i * STEP, side }));
      return top + list.length * STEP;
    };
    const left = on('left', 'y');
    const right = on('right', 'y');
    let low = y + tall;
    if (left.length) low = Math.max(low, column(left, x0 - COL, 'right', y));
    // Under the RS485 port, so that wire can go around the outside.
    if (right.length) low = Math.max(low, column(right, x0 + w + 110, 'left', y + 130));
    const under = on('bottom', 'x');
    if (under.length) {
      const gap = DEV_W + 10;
      const from = snap(x0 + mean(under, 'v') - (under.length * gap) / 2);
      // More of them need more room to fan out without crossing.
      low += 60 + Math.max(0, under.length - 2) * 25;
      under.forEach((t, i) => spot.set(t.id, { x: from + i * gap, y: low, side: 'top' }));
      low += DEV_H;
    }
    // Anything plugged into these devices goes in a row under them.
    const extra = [...left, ...right, ...under, ...above].flatMap((t) => chainOf(t.id));
    if (extra.length) low += 30;
    extra.forEach((id, i) => spot.set(id, { x: x0 - COL + (i % 4) * (DEV_W + 20), y: low + Math.floor(i / 4) * STEP, side: 'top' }));
    if (extra.length) low += Math.ceil(extra.length / 4) * STEP;
    bottom = low;
    y = snap(low + 70);
  });

  // Not plugged in yet: in rows at the bottom.
  const loose = parts.filter((p) => !spot.has(p.id) && p.type !== 'text');
  const under = snap(bottom + (hubs.length ? 60 : 0));
  loose.forEach((p, i) => spot.set(p.id, { x: x0 - (hubs.length ? COL : 0) + (i % 4) * (DEV_W + 20), y: under + Math.floor(i / 4) * STEP }));
  let last = under + Math.ceil(loose.length / 4) * STEP;

  // Notes stay beside the part they were nearest, or go under everything when
  // that spot is taken.
  const size = (p, at) => ({ ...partSize(p), ...at });
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const placed = [...spot].map(([id, at]) => size(byId.get(id), at));
  for (const p of parts.filter((q) => q.type === 'text')) {
    const middle = (q) => {
      const s = partSize(q);
      return [q.x + s.w / 2, q.y + s.h / 2];
    };
    const [cx, cy] = middle(p);
    const near = parts
      .filter((q) => q.type !== 'text' && spot.has(q.id))
      .map((q) => ({ q, d: Math.hypot(middle(q)[0] - cx, middle(q)[1] - cy) }))
      .sort((a, b) => a.d - b.d)[0]?.q;
    let at = near ? { x: p.x + spot.get(near.id).x - near.x, y: p.y + spot.get(near.id).y - near.y } : { x: p.x, y: p.y };
    if (placed.some((b) => hit(size(p, at), b))) {
      at = { x: x0 - (hubs.length ? COL : 0), y: snap(last + 20) };
      last = at.y + partSize(p).h;
    }
    placed.push(size(p, at));
    spot.set(p.id, at);
  }

  return parts.map((p) => {
    const at = spot.get(p.id);
    if (!at) return p;
    const next = { ...p, x: at.x, y: at.y };
    if (at.side && p.type !== 'switch') next.side = at.side;
    return next;
  });
}

// How many parts sit on top of another (notes don't count: they can be put anywhere).
function stacked(parts) {
  const boxes = parts.filter((p) => p.type !== 'text').map((p) => ({ x: p.x, y: p.y, ...partSize(p) }));
  let n = 0;
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => (n += a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)));
  return n;
}

// What the Tidy up button offers: the tidied parts, or null when there's
// nothing to improve (it's already tidy, or tidying would cross more wires
// than now, as they're drawn). Parts lying on top of each other come first:
// getting them apart is worth a wire crossing or two.
export function tidied(parts, wires) {
  const next = tidyParts(parts, wires);
  if (JSON.stringify(next) === JSON.stringify(parts)) return null;
  const [was, will] = [stacked(parts), stacked(next)];
  if (will !== was) return will < was ? next : null;
  const drawn = (list) => crossings(list, wires, wireRoutes(list, wires));
  return drawn(next) <= drawn(parts) ? next : null;
}
