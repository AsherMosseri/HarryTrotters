// The 4.0 Robot page's rules, with no 3D and no React in them
// (scripts/test-robot.mjs runs them in node).

/* ---------- suggestions ----------
   A suggestion is one of the old page's pins (robotPins), with two fields that
   page doesn't know: state, and photo (the drawing). Done and Not doing also
   set `resolved`, the only thing the old page looks at, so the two always
   agree; a pin from before (or one changed on the old page) goes by it. */
export const STATES = [
  ['todo', 'To do'],
  ['doing', 'Doing'],
  ['done', 'Done'],
  ['not', 'Not doing'],
];
export const stateLabel = (s) => STATES.find(([id]) => id === s)?.[1] || 'To do';
const CLOSED = ['done', 'not'];
export function stateOf(pin) {
  if (pin?.resolved) return pin.state === 'not' ? 'not' : 'done';
  return pin?.state === 'doing' ? 'doing' : 'todo';
}
export const statePatch = (s) => ({ state: s, resolved: CLOSED.includes(s) });
export const isOpen = (pin) => !CLOSED.includes(stateOf(pin));

// The list: what's open first (being worked on, then the newest), then the rest.
export function sortPins(pins) {
  const rank = { doing: 0, todo: 1, done: 2, not: 2 };
  return [...pins].sort((a, b) => rank[stateOf(a)] - rank[stateOf(b)] || (b.at || 0) - (a.at || 0));
}

// One marker on the robot for each piece that has something open.
export function markersOf(pins) {
  const by = new Map();
  for (const p of pins) {
    if (!isOpen(p)) continue;
    const m = by.get(p.key);
    if (m) m.ids.push(p.id);
    else by.set(p.key, { key: p.key, point: p.point, ids: [p.id] });
  }
  return [...by.values()];
}

/* ---------- moving parts around ----------
   moves: { [part's key]: { p: [x, y, z], q: [x, y, z, w] } }, where each part
   you moved is now, in its own group's measure. It's what the old page saves
   in robotLayouts.transforms, so ideas open in both. */
export const startMoves = (moves = {}) => ({ now: moves, past: [], saved: moves });
const KEEP = 60;
// (A piece can be called "constructor".)
export const own = (o, key) => (o && Object.hasOwn(o, key) ? o[key] : undefined);
const step = (s, now) => ({ ...s, now, past: [...s.past, s.now].slice(-KEEP) });
// at: where it is now, or null for back where it belongs.
export function movePart(s, key, at) {
  const now = { ...s.now };
  if (at) return step(s, { ...now, [key]: at });
  if (!own(now, key)) return s;
  delete now[key];
  return step(s, now);
}
export const putAllBack = (s) => (Object.keys(s.now).length ? step(s, {}) : s);
export const undoMove = (s) => (s.past.length ? { ...s, now: s.past[s.past.length - 1], past: s.past.slice(0, -1) } : s);
export const savedMoves = (s) => ({ ...s, saved: s.now });
const same = (a, b) => !!a && !!b && ['p', 'q'].every((k) => a[k].every((v, i) => Math.abs(v - b[k][i]) < 1e-6));
// (With nothing moved there's nothing to save.)
export function unsaved(s) {
  if (!movedCount(s)) return false;
  const keys = new Set([...Object.keys(s.now), ...Object.keys(s.saved)]);
  for (const k of keys) if (!same(own(s.now, k), own(s.saved, k))) return true;
  return false;
}
export const movedCount = (s) => Object.keys(s.now).length;
// An idea as it was saved, whatever is missing from an old one. Parts this
// version doesn't have are left out.
export function movesOf(layout, has = () => true) {
  const out = [];
  for (const [k, t] of Object.entries(layout?.transforms || {})) {
    if (!has(k) || !Array.isArray(t?.p) || t.p.length !== 3) continue;
    out.push([k, { p: t.p.map(Number), q: Array.isArray(t.q) && t.q.length === 4 ? t.q.map(Number) : [0, 0, 0, 1] }]);
  }
  return Object.fromEntries(out);
}

/* ---------- what changed between two versions ----------
   diff: { added, removed, moved } from diffModels (model.js): the smallest
   parts, by key. A whole new group is one line ("Claw"), not one for each of
   its screws, and so is a group that moved as one. nodesNew and nodesOld:
   key → { name, parent, children, center: {x,y,z} }. */
export function changesOf(diff, nodesNew, nodesOld) {
  const out = [];
  const leaves = (nodes, key, into = []) => {
    const n = nodes.get(key);
    if (!n.children.length) into.push(key);
    else for (const c of n.children) leaves(nodes, c, into);
    return into;
  };
  const shift = (key) => {
    const a = nodesOld.get(key)?.center;
    const b = nodesNew.get(key)?.center;
    return a && b ? [b.x - a.x, b.y - a.y, b.z - a.z] : null;
  };
  const close = (a, b) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.002;
  const roll = (kind, keys, nodes) => {
    const set = new Set(keys);
    const whole = new Map(); // a group → every part in it changed the same way
    const allOf = (key) => {
      if (whole.has(key)) return whole.get(key);
      const kids = leaves(nodes, key);
      let yes = kids.every((k) => set.has(k));
      if (yes && kind === 'moved') {
        const first = shift(kids[0]);
        yes = kids.every((k) => close(shift(k), first));
      }
      whole.set(key, yes);
      return yes;
    };
    const seen = new Set();
    for (const key of keys) {
      let top = key;
      while (nodes.get(top).face && nodes.get(top).parent) top = nodes.get(top).parent; // one of its colors
      for (let p = nodes.get(top).parent; p && allOf(p); p = nodes.get(p).parent) top = p;
      if (seen.has(top)) continue;
      seen.add(top);
      const count = leaves(nodes, top).length;
      const by = kind === 'moved' ? shift(leaves(nodes, top)[0]) : null;
      out.push({ kind, key: top, name: nodes.get(top)?.name || top.split('/').pop(), count, by });
    }
  };
  roll('added', diff.added, nodesNew);
  roll('moved', diff.moved, nodesNew);
  roll('removed', diff.removed, nodesOld);
  return out;
}
export const CHANGE_WORDS = { added: 'New', moved: 'Moved', removed: 'Gone' };
// How something moved, in words: "Moved up 2 in". These are about the robot,
// not the picture, which may be turned any way.
export function movedWords(by) {
  if (!by) return 'Moved';
  const inches = by.map((v) => v / 0.0254);
  const far = Math.hypot(...inches);
  const size = far < 0.25 ? 'a little' : far < 10 ? `${String(Math.round(far * 2) / 2).replace(/^0\.5$/, '½').replace(/\.5$/, '½')} in` : `${Math.round(far)} in`;
  // Only along one way has a word for it. (The robot's front is toward -z.)
  const i = inches.findIndex((v) => Math.abs(v) > far * 0.96);
  if (i < 0) return `Moved ${size}`;
  if (i === 1) return `Moved ${inches[1] > 0 ? 'up' : 'down'} ${size}`;
  return `Moved ${size} ${i ? 'toward' : 'to'} the robot’s ${[['left', 'right'], [], ['front', 'back']][i][inches[i] > 0 ? 1 : 0]}`;
}

/* ---------- which way the buttons go ----------
   Left is left on the screen, however the robot is turned: the robot's own way
   closest to it, so a part always moves straight along the robot. Up and Down
   are off the floor and back. Forward is away from you (up the screen, seen
   from above or below). Turning goes by the side you see: Turn left sends it
   left, Tilt up sends it up, and Roll left tips the top over to the left; seen
   from above, Turn left is around to the left, like a dial.
   yaw, pitch: the way it's looked at (viewer.js angle()). */
const flip = (v) => v.map((x) => -x || 0);
export function waysOf(yaw, pitch) {
  const q = Math.round(yaw / (Math.PI / 2));
  const [s, c] = [Math.round(Math.sin((q * Math.PI) / 2)) || 0, Math.round(Math.cos((q * Math.PI) / 2)) || 0];
  const right = [c, 0, -s || 0];
  const toYou = [s, 0, c];
  const up = [0, 1, 0];
  const above = Math.abs(pitch) > Math.PI / 4 ? Math.sign(pitch) : 0;
  const forward = above < 0 ? toYou : flip(toYou);
  // What's out of the screen, and what's up it.
  const out = above ? [0, above, 0] : toYou;
  const high = above ? forward : up;
  const turn = above ? out : flip(high);
  const roll = above ? flip(high) : out;
  return {
    move: { left: flip(right), right, up, down: flip(up), forward, back: flip(forward) },
    turn: { left: turn, right: flip(turn), up: flip(right), down: right, rollLeft: roll, rollRight: flip(roll) },
  };
}

/* ---------- the list of pieces ---------- */
// That piece, or something in it. (Not by how the keys start: a name can have
// a slash in it.)
export function isIn(nodes, key, group) {
  for (let k = key; k; k = nodes?.get(k)?.parent) if (k === group) return true;
  return false;
}
// The rows that show: the groups that are open, or what a search finds.
// tree: [{ key, name, depth, parent, children }] in order.
export function pieceRows(tree, { open, query = '' }) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) return tree.filter((n) => words.every((w) => n.name.toLowerCase().includes(w)));
  const byKey = new Map(tree.map((n) => [n.key, n]));
  return tree.filter((n) => {
    for (let p = n.parent; p; p = byKey.get(p)?.parent) if (!open.has(p)) return false;
    return true;
  });
}
// What to hide so only this one shows: everything beside the way down to it.
export function onlyThis(nodes, key) {
  const path = new Set();
  for (let k = key; k; k = nodes.get(k)?.parent) path.add(k);
  const hide = new Set();
  for (const n of nodes.values()) if (!path.has(n.key) && (!n.parent || (path.has(n.parent) && n.parent !== key))) hide.add(n.key);
  return hide;
}
// Hidden itself, or inside something hidden.
export function hiddenIn(nodes, hidden, key) {
  for (let k = key; k; k = nodes.get(k)?.parent) if (hidden.has(k)) return true;
  return false;
}
// Showing one again also shows what it's in (or it still wouldn't be there):
// whatever else is in that group stays hidden.
export function showPiece(nodes, hidden, key) {
  const next = new Set(hidden);
  next.delete(key);
  const path = [];
  for (let k = nodes.get(key)?.parent; k; k = nodes.get(k)?.parent) path.push(k);
  for (const up of path.reverse()) {
    if (!next.delete(up)) continue;
    const keep = [key, ...path];
    for (const c of nodes.get(up).children) if (!keep.includes(c)) next.add(c);
  }
  return next;
}

// A drawing with no words still says something in a list (today's page shows
// only the words).
export const DRAWN = 'See the drawing';
export const hasWords = (p) => !!p?.text && p.text !== DRAWN;

export const sizeWords = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
export const countWords = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
