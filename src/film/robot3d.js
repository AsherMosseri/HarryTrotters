// The team's real robot, built from its CAD views and photos (mm; x to the
// viewer's right from the front, y up, z toward the front). Nothing is loaded:
// every part is made here, so it's small and works offline.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The googly eye on the front bar: false takes it off (then make still.webp
// again too: it's the same robot as a picture, for devices with no 3D).
export const EYE = true;

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M = (pos = [0, 0, 0], rot = [0, 0, 0], sc = 1) => new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), Array.isArray(sc) ? V(...sc) : V(sc, sc, sc));
// A channel standing up: its length runs up y, its web faces `out` ([x, z]).
const stand = (pos, [ox, oz]) => new THREE.Matrix4().makeBasis(V(0, 1, 0), V(ox, 0, oz), V(0, 1, 0).cross(V(ox, 0, oz))).setPosition(...pos);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (k) => k * k * (3 - 2 * k);
const outE = (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k));
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

/* ---------- geometry ---------- */
const flat = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; };
const boxG = (w, h, d) => flat(new THREE.BoxGeometry(w, h, d));
const cylG = (r1, r2, h, n = 24) => flat(new THREE.CylinderGeometry(r1, r2, h, n));
function hole(shape, x, y, r, n = 8, sx = 0, sy = 0) {             // round, or a slot when sx or sy is set
  const p = new THREE.Path(), pts = [];
  for (let i = 0; i < n; i++) { const a = -((i + 0.5) / n) * TAU, c = Math.cos(a), s = Math.sin(a); pts.push(new THREE.Vector2(x + c * r + Math.sign(c) * sx, y + s * r + Math.sign(s) * sy)); }
  p.setFromPoints(pts); p.closePath(); shape.holes.push(p);
}
const plates = new Map();
// goBILDA's pattern: a 14 mm hole every 24 mm with small holes and slots around it. low: one row of small holes.
function plate(len, width, kind) {
  const key = `${len}|${width}|${kind}`; if (plates.has(key)) return plates.get(key);
  const L = len / 2, W = width / 2, s = new THREE.Shape([[-L, -W], [L, -W], [L, W], [-L, W]].map(([x, y]) => new THREE.Vector2(x, y)));
  if (kind === 'full') {
    const n = Math.round((len - 24) / 24);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 24;
      hole(s, x, 0, 7, 20);
      for (const q of [-1, 1]) { hole(s, x, q * 14.6, 1.9, 8, 0, 2.6); for (const e of [-1, 1]) { hole(s, x + e * 7.4, q * 10.4, 1.9); hole(s, x + e * 7.4, q * 19.6, 1.9); } }
      if (i < n - 1) { hole(s, x + 12, 0, 1.9, 8, 1.6, 0); for (const q of [-1, 1]) hole(s, x + 12, q * 15, 1.9); }
    }
    for (const e of [-1, 1]) for (const q of [-2, -1, 0, 1, 2]) hole(s, e * (L - 5), q * 8, 1.9);
  } else if (kind === 'low') { const n = Math.floor((len - 8) / 8); for (let i = 0; i < n; i++) hole(s, (i - (n - 1) / 2) * 8, 0, 2); }
  else if (kind === 'grid') { const n = Math.floor((len - 5) / 8), m = Math.floor((width - 5) / 8); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) hole(s, (i - (n - 1) / 2) * 8, (j - (m - 1) / 2) * 8, 2.4, 6); }
  const g = flat(new THREE.ExtrudeGeometry(s, { depth: kind === 'grid' ? 2 : 2.5, bevelEnabled: false }));
  g.translate(0, 0, kind === 'grid' ? -1 : -1.25); plates.set(key, g); return g;
}

/* ---------- a part: solid pieces by material, plus the lines that draw it ---------- */
class Part {
  constructor(id, lock, from, o = {}) { Object.assign(this, { id, lock, from: V(...from), geos: {}, segs: [], ...o }); }
  add(mat, g, m = M()) { const c = g.clone(); c.applyMatrix4(m); (this.geos[mat] ||= []).push(c); return this; }
  line(a, b, m = M()) { this.segs.push([V(...a).applyMatrix4(m), V(...b).applyMatrix4(m)]); return this; }
  poly(pts, m, closed = true) { const n = pts.length; for (let i = 0; i < (closed ? n : n - 1); i++) this.line(pts[i], pts[(i + 1) % n], m); return this; }
  ring(r, m, n = 14) { const p = []; for (let i = 0; i < n; i++) p.push([Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r, 0]); const at = this.segs.length; this.poly(p, m); const c = V(0, 0, 0).applyMatrix4(m); for (let i = at; i < this.segs.length; i++) this.segs[i].star = c; return this; }
  boxLines(w, h, d, m) { const x = w / 2, y = h / 2, z = d / 2; for (const s of [-1, 1]) this.poly([[-x, -y, s * z], [x, -y, s * z], [x, y, s * z], [-x, y, s * z]], m); for (const [a, b] of [[-x, -y], [x, -y], [x, y], [-x, y]]) this.line([a, b, -z], [a, b, z], m); return this; }
  box(mat, w, h, d, m) { this.add(mat, boxG(w, h, d), m); return this.boxLines(w, h, d, m); }
  // axis along local z
  cyl(mat, r, h, m, n = 28, lines = 1, r2 = r) { this.add(mat, cylG(r2, r, h, n), m.clone().multiply(M([0, 0, 0], [Math.PI / 2, 0, 0]))); if (lines) { this.ring(r2, m.clone().multiply(M([0, 0, h / 2])), 18); this.ring(r, m.clone().multiply(M([0, 0, -h / 2])), 18); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; this.line([Math.cos(a) * r, Math.sin(a) * r, -h / 2], [Math.cos(a) * r2, Math.sin(a) * r2, h / 2], m); } } return this; }
  // U-channel: length on local x, web on top (y = 0), sides hanging down
  u(len, m, low = false, W = 48) {
    const h = low ? 14 : 48, side = plate(len, h, low ? 'low' : 'full');
    this.add('metal', plate(len, W, 'full'), m.clone().multiply(M([0, -1.25, 0], [Math.PI / 2, 0, 0])));
    for (const s of [-1, 1]) this.add('metal', side, m.clone().multiply(M([0, -h / 2, s * (W / 2 - 1.25)])));
    this.boxLines(len, h, W, m.clone().multiply(M([0, -h / 2, 0])));
    const n = Math.round((len - 24) / 24);
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 24; this.ring(7, m.clone().multiply(M([x, 0, 0], [Math.PI / 2, 0, 0])), 10); if (!low) this.ring(7, m.clone().multiply(M([x, -h / 2, W / 2])), 10); }
    return this;
  }
  grid(len, w, m, mat = 'poly') { this.add(mat, plate(len, w, 'grid'), m); this.poly([[-len / 2, -w / 2, 0], [len / 2, -w / 2, 0], [len / 2, w / 2, 0], [-len / 2, w / 2, 0]], m); return this; }
  decal(mat, w, h, m) { this.add(mat, flat(new THREE.PlaneGeometry(w, h)), m); return this; }
  screw(m) { this.add('steel', cylG(3.4, 3.4, 3.4, 10), m.clone().multiply(M([0, 1.7, 0]))); this.add('dark', cylG(1.6, 1.6, 0.4, 6), m.clone().multiply(M([0, 3.5, 0]))); return this; }
}
const X90 = [Math.PI / 2, 0, 0], Y90 = [0, Math.PI / 2, 0];

function mecanum(p, side, hand) {                                   // centered on the origin, axle on x
  const R = 52, N = 10, pts = [];
  for (let i = 0; i <= 10; i++) { const k = i / 10 - 0.5; pts.push(new THREE.Vector2(9.6 - 12 * k * k * 1.1, k * 40)); }
  const roller = flat(new THREE.LatheGeometry(pts, 14)), cap = cylG(4.4, 4.4, 1.5, 10), pin = cylG(1.8, 1.8, 46, 8);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, m = new THREE.Matrix4().makeRotationX(a).multiply(M([0, R - 10.2, 0])).multiply(M([0, 0, 0], [0, (hand * Math.PI) / 4, 0])).multiply(M([0, 0, 0], [0, 0, Math.PI / 2]));
    p.add('rubber', roller, m); p.add('steel', pin, m);
    for (const s of [-1, 1]) {                                      // the bent yellow tabs that hold each roller
      p.add('yellow', cap, m.clone().multiply(M([0, s * 21.4, 0])));
      const end = V(0, s * 21.4, 0).applyMatrix4(m), at = Math.atan2(end.z, end.y), rr = Math.hypot(end.y, end.z);
      p.add('yellow', boxG(1.7, 18, 9), new THREE.Matrix4().makeRotationX(at).multiply(M([end.x * 0.96, rr - 9, 0], [0, 0, s * -0.16 * Math.sign(hand)])));
    }
    const e1 = V(0, -20, 0).applyMatrix4(m), e2 = V(0, 20, 0).applyMatrix4(m); p.segs.push([e1, e2]);
  }
  for (const s of [-1, 1]) { p.add('yellow', cylG(30, 30, 1.7, 30), M([s * 13.5, 0, 0], [0, 0, Math.PI / 2])); p.ring(30, M([s * 14, 0, 0], Y90), 20); p.ring(50, M([s * 8, 0, 0], Y90), 24); }
  p.add('black', cylG(20, 20, 31, 24), M([0, 0, 0], [0, 0, Math.PI / 2]));
  p.add('steel', cylG(5, 5, 44, 12), M([-side * 8, 0, 0], [0, 0, Math.PI / 2]));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; p.add('steel', cylG(2.6, 2.6, 33, 8), M([0, Math.cos(a) * 14, Math.sin(a) * 14], [0, 0, Math.PI / 2])); }
}
function motor(p, m, tag) {                                          // base at the origin, up on local z
  const at = (z, r = [0, 0, 0]) => m.clone().multiply(M([0, 0, z], r));
  p.box('steel', 44, 44, 4, at(2)).cyl('dark', 17.5, 40, at(24), 30, 1).cyl('label', 18.4, 30, at(59), 36, 1).cyl('can', 18, 22, at(85), 30, 0).cyl('black', 18.6, 24, at(108), 30, 1);
  if (tag) p.decal('tape_' + tag, 24, 16, at(120.4, [0, 0, 0.3]));
}
function servo(p, m) {                                               // body on local y up, output shaft down
  p.box('servo', 40, 34, 20, m).box('servo2', 41, 5, 20.6, m.clone().multiply(M([0, -10, 0])));
  p.box('metal', 62, 5, 26, m.clone().multiply(M([0, -19, 0]))); for (const s of [-1, 1]) { p.box('metal', 9, 13, 26, m.clone().multiply(M([s * 27, -15, 0]))); }
  p.decal('servoLabel', 34, 15, m.clone().multiply(M([0, 3, 10.1]))); for (const s of [-1, 1]) for (const q of [-1, 1]) p.add('dark', cylG(2, 2, 1, 8), m.clone().multiply(M([s * 16, 17.4, q * 7])));
}
const TOP = 78, TOWER = 264, TT = TOP + TOWER;                       // rail tops, tower height, tower tops

function build(withEye) {
  const parts = [], P = (...a) => { const p = new Part(...a); parts.push(p); return p; };
  for (const s of [-1, 1]) {
    const f = s < 0 ? 0 : 1;
    const rail = P('rail' + s, f, [s * 150, 20, 0]).u(384, M([s * 156, TOP, 0], [0, Math.PI / 2, 0]));
    rail.decal('tape_15', 22, 17, M([s * 153, TOP + 0.4, -178], [-Math.PI / 2, 0, s * 0.12]));
    for (const z of [-96, -144]) for (const e of [-1, 1]) rail.screw(M([s * 156 + e * 16, TOP, z]));
    // drive: a yellow motor standing on each rail over the back wheel, another inside the rail for the front
    motor(P('motor' + s, 10, [s * 60, 260, -60]), M([s * 156, TOP, -120], [-Math.PI / 2, 0, 0]), s < 0 ? 'Out' : 'OL');
    const inner = P('minner' + s, 10, [s * 60, -40, 60]); inner.cyl('label', 17, 32, M([s * 156, 54, 18])).cyl('can', 17, 24, M([s * 156, 54, -10]), 24, 0).cyl('dark', 16.5, 36, M([s * 156, 54, 52]));
    for (const [z, k, from] of [[-120, 4, -110], [132, 6, 130]]) mecanum(P('wheel' + s + z, k + f, [s * 200, -10, from], { spin: 'x', at: V(s * 204, 52, z), hand: s * Math.sign(z), lay: s * 0.35 }), s, s * Math.sign(z));
    // front posts, and the servo with a wheel lying flat at each front corner
    P('post' + s, 11, [s * 120, 120, 110]).u(120, stand([s * 156, TOP + 60, 156], [0, 1])).box('metal', 48, 2.5, 44, M([s * 156, TOP + 120, 134])).screw(M([s * 156 - 14, TOP + 121, 124])).screw(M([s * 156 + 14, TOP + 121, 124]));
    const cw = P('corner' + s, 13, [s * 130, -10, 170]); servo(cw, M([s * 152, 62, 218])); cw.decal('tape_' + (s < 0 ? 'F1' : 'E3'), 18, 12, M([s * 152, 79.6, 218], [-Math.PI / 2, 0, 0.2]));
    const fw = P('flat' + s, 13, [s * 130, -30, 190], { spin: 'y', at: V(s * 152, 24, 218), rate: s * 3 });
    fw.cyl('rubber', 36, 25, M([0, 0, 0], X90), 40).cyl('black', 12, 27, M([0, 0, 0], X90), 20, 0); fw.ring(30, M([0, 13.2, 0], X90), 20);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; fw.add('dark', cylG(5.4, 5.4, 26, 10), M([Math.cos(a) * 22, 0, Math.sin(a) * 22])); }
    for (let r = 0; r < 3; r++) for (let i = 0; i < 30; i++) { const a = ((i + r / 2) / 30) * TAU; fw.add('rubber', boxG(2, 3.6, 3), M([Math.cos(a) * 36.4, (r - 1) * 7, Math.sin(a) * 36.4], [0, -a, 0])); }
  }
  // cross pieces: "10"s
  P('back', 2, [0, 0, -190]).u(264, M([0, 54, -192], [-Math.PI / 2, 0, 0]), true).decal('tape_10', 18, 14, M([112, 66, -192.8], [0, Math.PI, 0.2]));
  P('cross', 3, [0, -20, -130]).u(264, M([0, TOP, -99]), false).decal('tape_10', 18, 14, M([-122, TOP + 0.4, -96], [-Math.PI / 2, 0, 1.4]));
  // the towers, open at the back, with a triangle bracket on top
  for (const s of [-1, 1]) {
    const t = P('tower' + s, s < 0 ? 8 : 9, [s * 70, 250, -60]).u(TOWER, stand([s * 72, TOP + TOWER / 2, -75], [0, 1]));
    t.box('metal', 46, 2.5, 46, M([s * 72, TT - 4, -99]));
    const tri = new THREE.Shape([[0, 0], [44, 0], [44, 6], [8, 46], [0, 46]].map(([x, y]) => new THREE.Vector2(x, y))); hole(tri, 15, 15, 7, 3);
    t.add('metal', flat(new THREE.ExtrudeGeometry(tri, { depth: 7, bevelEnabled: false })), M([s * 72 + 3.5, TT - 3, -78], [0, Math.PI / 2, 0])).poly([[0, 0, 0], [44, 0, 0], [44, 6, 0], [8, 46, 0], [0, 46, 0]], M([s * 72 + 3.5, TT - 3, -78], [0, Math.PI / 2, 0]));
    for (const y of [92, 116]) for (const e of [-1, 1]) t.screw(M([s * 72 + e * 25, y, -99], [0, 0, -e * Math.PI / 2]));
    t.decal('tape_10', 16, 13, M([s * 72 + 6, TT - 24, -74.6], [0, 0, 0.1]));
  }
  // floor and chute: clear plastic with holes
  P('floor', 11, [0, -90, 60]).grid(262, 132, M([0, 60, 44], [-Math.PI / 2 - 0.1, 0, 0]));
  const ch = P('chute', 11, [0, 160, -170]), sheet = plate(272, 94, 'grid').clone();
  { // bend it: along the floor, round a curve, then up between the towers and out of the back
    const q = sheet.attributes.position, R = 105;
    for (let i = 0; i < q.count; i++) {
      const w = q.getY(i), h = q.getZ(i); let d = q.getX(i) + 136, z, y, nz, ny; const A = 1.35, arc = R * A;
      if (d < 20) { z = -20 - d; y = 70; nz = 0; ny = 1; } else if (d < 20 + arc) { const a = (d - 20) / R; z = -40 - Math.sin(a) * R; y = 70 + (1 - Math.cos(a)) * R; nz = Math.sin(a); ny = Math.cos(a); } else { const r = d - 20 - arc; z = -40 - Math.sin(A) * R - r * Math.cos(A); y = 70 + (1 - Math.cos(A)) * R + r * Math.sin(A); nz = Math.sin(A); ny = Math.cos(A); }
      q.setXYZ(i, w, y + ny * h, z + nz * h);
    }
    sheet.computeVertexNormals(); ch.add('poly', sheet);
    const path = [[-20, 70], [-40, 70], [-73, 75.4], [-104, 91.5], [-127, 117], [-140, 148], [-146, 173], [-155, 214]];
    for (const s of [-47, 47]) ch.poly(path.map(([z, y]) => [s, y, z]), M(), false); for (const [z, y] of path) ch.line([-47, y, z], [47, y, z]);
    for (const s of [-47, 47]) ch.grid(84, 60, M([s, 214, -120], Y90));
  }
  // the second upright on the right that carries the big wheel and its motor
  P('upright', 12, [90, 160, 60]).u(192, stand([72, 196, -4], [0, 1]), true).u(72, M([72, 292, -43], [0, Math.PI / 2, 0]), false);
  motor(P('shooter', 12, [260, 60, 0]), M([88, 226, -26], [0, Math.PI / 2, 0]));
  const big = P('big', 12, [-20, 220, 140], { spin: 'x', at: V(4, 226, -26), rate: -9 });
  big.cyl('rubber', 46, 54, M([0, 0, 0], Y90), 44).cyl('black', 30, 56, M([0, 0, 0], Y90), 30, 0); big.ring(30, M([28, 0, 0], Y90), 18).ring(30, M([-28, 0, 0], Y90), 18);
  for (let c = 0; c < 6; c++) for (let i = 0; i < 20; i++) { const a = ((i + (c % 2) / 2) / 20) * TAU; big.add('rubber', boxG(8.2, 6, 8), new THREE.Matrix4().makeRotationX(a).multiply(M([(c - 2.5) * 9, 47.5, 0]))); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; big.add('dark', cylG(5, 5, 57, 10), M([0, Math.cos(a) * 20, Math.sin(a) * 20], [0, 0, Math.PI / 2])); }
  big.add('steel', cylG(4, 4, 120, 6), M([10, 0, 0], [0, 0, Math.PI / 2]));
  // the arm on the left with the servo that feeds it
  const arm = P('arm', 12, [-90, 120, 120]).u(144, new THREE.Matrix4().makeBasis(V(0, 0, 1), V(-1, 0, 0), V(0, -1, 0)).setPosition(-82, 172, -4), true); servo(arm, M([-40, 158, 34], Y90));
  arm.box('black', 8, 12, 92, M([-34, 128, 44], [0, 0.5, 0])).box('black', 8, 26, 46, M([-22, 122, 8], [0, -0.7, 0])); arm.box('metal', 28, 5, 40, M([-58, 180, 34]));
  // intake: a tilted "8" bar between two arms, rubber flaps under it, a roller behind
  const TILT = -0.5, I = (x, a, b) => { const c = Math.cos(TILT), s = Math.sin(TILT); return [x, 118 + a * c + b * s, 190 - a * s * -1 * -1 + b * c]; };
  const bar = P('intake', 13, [0, 70, 210]);
  bar.u(216, M(I(0, 6, 24), [Math.PI / 2 + TILT, 0, 0]));
  for (const s of [-1, 1]) bar.u(216, M([s * 117, I(0, 8, 0)[1], I(0, 8, 0)[2]], [TILT, 0, 0]).multiply(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(s, 0, 0), V(0, 0, -s))).multiply(M([0, 7, 0])), true, 24);
  bar.decal('tape_8', 17, 14, M(I(-98, 6, 24.6), [TILT, 0, 0.08])).decal('tape_8', 17, 14, M(I(98, 6, 24.6), [TILT, 0, -0.1])).decal('tape_EO', 26, 18, M(I(52, 18, 24.7), [TILT, 0, -0.12]));
  const sh = I(0, -62, 14), fl = P('flaps', 13, [0, -30, 230], { spin: 'x', at: V(...sh), rate: 7 });
  fl.add('steel', cylG(4, 4, 250, 6), M([0, 0, 0], [0, 0, Math.PI / 2])).line([-125, 0, 0], [125, 0, 0]);
  for (let i = 0; i < 8; i++) { const x = (i - 3.5) * 25; fl.cyl('rubber', 13, 17, M([x, 0, 0], Y90), 16); for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + (i % 2) * 0.4, m = new THREE.Matrix4().makeRotationX(a).multiply(M([x, 0, 0])); fl.box('rubber', 16, 26, 8, m.clone().multiply(M([0, 24, 2], [-0.28, 0, 0]))); fl.add('rubber', boxG(16, 13, 13), m.clone().multiply(M([0, 38, 7], [-0.6, 0, 0]))); } }
  P('roller', 13, [0, 40, 90], { spin: 'x', at: V(0, 92, 108), rate: 5 }).cyl('rubber', 10, 250, M([0, 0, 0], Y90), 20).add('steel', cylG(4, 4, 270, 6), M([0, 0, 0], [0, 0, Math.PI / 2]));
  // brains and power
  const hub = (id, s, from) => {
    const p = P(id, 14, from), m = M([s * 113, 288, -56], [0, (s * Math.PI) / 2, 0]);
    p.box('hub', 143, 103, 20, m).box('hub', 112, 92, 12, m.clone().multiply(M([0, 0, 14]))); p.decal(id === 'exp' ? 'expFace' : 'conFace', 112, 92, m.clone().multiply(M([0, 0, 20.2])));
    for (const e of [-1, 1]) p.decal('ports', 15, 92, m.clone().multiply(M([e * 63.6, 0, 10.3], [0, 0, e > 0 ? Math.PI : 0])));
    return p;
  };
  hub('exp', -1, [-240, 60, -30]); hub('con', 1, [240, 80, -30]);
  const panel = P('panel', 13, [-220, 20, 20]); panel.box('print', 5, 72, 196, M([-181, 116, 10])).box('print', 11, 76, 14, M([-181, 116, -82])).box('print', 11, 76, 14, M([-181, 116, 102])).box('print', 9, 4, 170, M([-181, 82, 10]));
  // the red alliance sign: it slides down into the holder last of all
  P('sign', 14, [0, 150, 0], { slide: true }).box('sign', 2.4, 62, 168, M([-184.9, 118, 10])).decal('signFace', 168, 62, M([-186.4, 118, 10], [0, -Math.PI / 2, 0]));
  const bat = P('battery', 14, [220, 60, 20]); bat.box('batt', 48, 40, 128, M([164, 100, 6])).box('batt', 40, 52, 112, M([164, 104, 6])).box('strap', 51, 54, 24, M([164, 104, 6])); bat.box('strap', 5, 26, 30, M([191, 108, 6]));
  const sw = P('switch', 14, [170, 40, -160]); sw.box('black', 20, 26, 28, M([106, 196, -128])).box('dark', 13, 19, 4, M([106, 196, -143.5], [0.2, 0, 0]));
  // the googly eye on the front bar
  if (withEye) { const eye = P('eye', 14, [0, 40, 230], { eye: true, at: V(...I(-22, 6, 27)), tilt: TILT }); eye.cyl('dark', 16.5, 2, M([0, 0, -0.6]), 30).cyl('white', 15, 3, M(), 30).add('pupil', cylG(7.6, 7.6, 1.4, 24), M([0, -5.4, 2.4], X90)); }
  return parts;
}

/* ---------- wires: [points, radius, material, start, end], drawn in this order ---------- */
function wires() {
  const w = [], add = (pts, r, mat, a, b, o) => w.push({ pts: pts.map((p) => V(...p)), r, mat, a, b, ...o });
  const pair = (pts, a, b, r = 1.9, off = [0, 0, 4]) => { add(pts, r, 'red', a, b); add(pts.map((p) => p.map((n, i) => n + off[i])), r, 'blk', a, b); };
  // the thick sleeve between the two towers
  add([[-104, 338, -118], [-92, 356, -98], [-52, 352, -58], [10, 300, -10], [74, 224, 36], [118, 170, 62], [150, 142, 78]], 7.5, 'sleeve', 0, 0.55);
  // hub to the motors: white plugs, red and black pairs that meet and run into the side sleeve
  for (let i = 0; i < 4; i++) { const y = 318 - i * 15; pair([[-122, y, -130], [-128, y - 1, -146], [-140, y - 22, -152], [-158, 220 - i * 2, -138 + i * 2], [-168, 178 + i * 1.5, -112], [-168, 160, -84]], 0.12 + i * 0.05, 0.6 + i * 0.05); }
  pair([[-128, 262, -140], [-146, 236, -150], [-160, 214, -140], [-156, 204, -124], [-156, 198, -120]], 0.3, 0.7);
  add([[-168, 158, -96], [-168, 159, -50], [-167, 156, 10], [-168, 157, 60], [-162, 152, 104]], 8, 'sleeve', 0.35, 0.8, { ties: 4 });
  // power to the hub, and the blue and white cable over its face
  pair([[-126, 330, -124], [-138, 332, -118], [-142, 346, -100], [-120, 358, -94], [-100, 350, -98]], 0.1, 0.45, 2.6, [-3, 0, 4]);
  add([[-104, 352, -92], [-126, 356, -70], [-141, 338, -40], [-141, 312, -6], [-128, 300, 10]], 1.7, 'blue', 0.2, 0.6); add([[-104, 355, -90], [-126, 359, -67], [-141, 341, -37], [-141, 315, -3], [-128, 303, 12]], 1.7, 'wht', 0.2, 0.6);
  // servo wires: white, red, black
  const three = (pts, a, b, d = [1, 0, 0]) => ['wht', 'red', 'blk'].forEach((m, i) => add(pts.map((p) => p.map((n, k) => n + d[k] * (i - 1) * 2.6)), 1.3, m, a, b));
  three([[-162, 150, 100], [-150, 134, 128], [-140, 112, 180], [-152, 96, 214], [-152, 76, 230], [-152, 62, 236]], 0.6, 1);
  three([[-164, 160, 84], [-130, 176, 78], [-84, 172, 70], [-52, 168, 58]], 0.6, 0.95, [0, 1, 0]);
  three([[150, 142, 78], [162, 150, 106], [140, 128, 176], [152, 98, 212], [152, 78, 230], [152, 62, 236]], 0.62, 1);
  pair([[-160, 148, 104], [-172, 122, 118], [-168, 92, 112], [-156, 70, 92]], 0.65, 1);
  // the right side: control hub, motors, switch and battery
  pair([[150, 142, 78], [172, 176, 40], [168, 226, 14], [136, 262, 14], [126, 262, 14]], 0.45, 0.85); pair([[126, 300, -130], [146, 286, -148], [160, 236, -146], [156, 204, -124], [156, 198, -120]], 0.35, 0.8);
  pair([[126, 280, -130], [150, 262, -120], [206, 262, -70], [214, 236, -34], [212, 226, -26]], 0.4, 0.8); pair([[116, 196, -122], [150, 186, -106], [170, 160, -74], [164, 132, -52]], 0.5, 0.95, 2.4);
  return w;
}

/* ---------- pictures for labels ---------- */
function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const label = (g, s, x, y, font, color) => { g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
const tape = (s) => tex(128, 96, (g, w, h) => { g.fillStyle = '#1f6fd6'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 8; i++) g.fillRect(0, i * 13, w, 4); g.save(); g.translate(w / 2, h / 2); g.rotate(-0.08); label(g, s, 0, 0, '600 58px "Bradley Hand","Segoe Print","Comic Sans MS",cursive', '#0b1a3a'); g.restore(); });
const face = (name) => (g, w, h) => { const G = g.createLinearGradient(0, 0, w, h); G.addColorStop(0, '#1b1d22'); G.addColorStop(1, '#101115'); g.fillStyle = G; g.fillRect(0, 0, w, h); g.fillStyle = '#3b3f48'; g.beginPath(); g.moveTo(w * 0.5, 0); g.lineTo(w * 0.74, 0); g.lineTo(w * 0.42, h); g.lineTo(w * 0.18, h); g.fill();
  if (name === 'EXPANSION') { g.fillStyle = '#f3f3f0'; g.fillRect(w * 0.12, h * 0.1, w * 0.6, h * 0.18); label(g, 'STRAFER 1', w * 0.42, h * 0.195, '700 58px Arial,Helvetica,sans-serif', '#4a4c52'); }
  g.fillStyle = '#f3f3f0'; g.fillRect(w * 0.25, h * 0.42, w * 0.67, h * 0.36); g.textAlign = 'left'; g.fillStyle = '#101115'; g.font = 'italic 800 54px Arial,Helvetica,sans-serif'; g.textBaseline = 'middle'; g.fillText(name, w * 0.275, h * 0.52, w * 0.62); g.fillText('HUB', w * 0.275, h * 0.69); g.fillStyle = '#1a1a1a'; g.fillRect(w * 0.06, h * 0.4, w * 0.15, h * 0.46); };
const TEX = {
  expFace: () => tex(512, 420, face('EXPANSION')), conFace: () => tex(512, 420, face('CONTROL')),
  signFace: () => tex(1024, 378, (g, w, h) => { g.fillStyle = '#d3142a'; g.fillRect(0, 0, w, h); label(g, '32313', w / 2, h * 0.53, '800 300px Arial,Helvetica,sans-serif', '#ffffff'); }),
  ports: () => tex(48, 300, (g, w, h) => { g.fillStyle = '#141519'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8642c'; g.fillRect(6, 10, 36, 118); g.fillRect(6, 168, 36, 92); g.fillStyle = '#eceae4'; for (let i = 0; i < 9; i++) g.fillRect(12, 18 + i * 27, 26, 17); g.fillStyle = '#33353b'; for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) g.fillRect(15 + k * 8, 24 + i * 27, 3, 6); }),
  label: () => tex(512, 128, (g, w, h) => { g.fillStyle = '#f7b71d'; g.fillRect(0, 0, w, h); for (const x of [0, 256]) { g.fillStyle = '#fbfaf6'; g.fillRect(x + 40, 14, 150, 100); label(g, 'goBILDA', x + 115, 42, '800 32px Arial,Helvetica,sans-serif', '#1a1a1a'); label(g, '5203 SERIES', x + 115, 82, '700 19px Arial,Helvetica,sans-serif', '#1a1a1a'); } }),
  servoLabel: () => tex(256, 112, (g, w, h) => { g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#f7b71d'; g.fillRect(0, h - 26, w, 26); label(g, 'goBILDA', w / 2, 42, '800 44px Arial,Helvetica,sans-serif', '#1a1a1a'); }),
  sleeve: () => { const t = tex(64, 64, (g, w, h) => { g.fillStyle = '#0d0e10'; g.fillRect(0, 0, w, h); g.lineWidth = 3; for (let i = -64; i < 128; i += 16) { g.strokeStyle = '#4b4e56'; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.strokeStyle = '#2b2d33'; g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; },
};
const LOOK = {
  sign: { color: 0xc9101f, metalness: 0, roughness: 0.42 }, signFace: { metalness: 0, roughness: 0.42, map: 'signFace' },
  metal: { color: 0xaeb4be, metalness: 0.92, roughness: 0.34 }, steel: { color: 0xdfe3ea, metalness: 1, roughness: 0.22 }, can: { color: 0x9da3ab, metalness: 0.85, roughness: 0.42 },
  rubber: { color: 0x17181b, metalness: 0, roughness: 0.62 }, black: { color: 0x131417, metalness: 0.1, roughness: 0.42 }, dark: { color: 0x232429, metalness: 0.5, roughness: 0.4 },
  yellow: { color: 0xf5a90b, metalness: 0.25, roughness: 0.4 }, label: { metalness: 0.05, roughness: 0.45, map: 'label' }, servo: { color: 0x6d7074, metalness: 0.05, roughness: 0.5 }, servo2: { color: 0x4d5055, metalness: 0.05, roughness: 0.5 }, servoLabel: { metalness: 0, roughness: 0.5, map: 'servoLabel' },
  poly: { color: 0xc4d3e6, metalness: 0.1, roughness: 0.18, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false },
  hub: { color: 0x17181c, metalness: 0.05, roughness: 0.5 }, expFace: { metalness: 0, roughness: 0.42, map: 'expFace' }, conFace: { metalness: 0, roughness: 0.42, map: 'conFace' }, ports: { metalness: 0, roughness: 0.6, map: 'ports' },
  print: { color: 0x26272b, metalness: 0, roughness: 0.7 }, batt: { color: 0x101114, metalness: 0.05, roughness: 0.36 }, strap: { color: 0x1c1d21, metalness: 0, roughness: 0.95 }, white: { color: 0xf8f8f8, metalness: 0, roughness: 0.2 }, pupil: { color: 0x050505, metalness: 0, roughness: 0.12 },
  red: { color: 0xd8182c, metalness: 0, roughness: 0.38 }, blk: { color: 0x101013, metalness: 0, roughness: 0.4 }, wht: { color: 0xf2f2f0, metalness: 0, roughness: 0.42 }, blue: { color: 0x2352d8, metalness: 0, roughness: 0.38 }, neon: { color: 0xc6f000, metalness: 0, roughness: 0.4, emissive: 0x5c7000 }, sleeve: { metalness: 0, roughness: 0.62, map: 'sleeve' },
};

/* ---------- the glowing lines: fat, soft, and able to fly in from anywhere ---------- */
const LINE_VS = `
  attribute vec3 a, b, sa, sb; attribute vec4 k; uniform vec2 res; uniform float t, px, calm; uniform mat4 place[NP]; uniform vec4 st[NP];
  varying vec2 vUv; varying float vA, vHot, vLen;
  void main() {
    int i = int(k.x + 0.5); vec4 s = st[i];                          // s: gathered 0..1, brightness, heat, -
    float born = smoothstep(k.y, k.y + 0.9, t);                      // each line draws itself, in turn
    float g = mix(smoothstep(0.0, 1.0, clamp((s.x * 1.35 - k.z * 0.35), 0.0, 1.0)), 1.0, calm);
    vec3 drift = vec3(sin(t * 0.55 + k.w * 6.3), cos(t * 0.43 + k.w * 9.1), sin(t * 0.37 + k.w * 4.7)) * 14.0 * (1.0 - g);
    vec3 A = mix(sa + drift, (place[i] * vec4(a, 1.0)).xyz, g), B = mix(sb + drift, (place[i] * vec4(b, 1.0)).xyz, g);
    B = mix(A, B, mix(born, 1.0, calm));
    vec4 ca = projectionMatrix * modelViewMatrix * vec4(A, 1.0), cb = projectionMatrix * modelViewMatrix * vec4(B, 1.0);
    vec2 na = ca.xy / ca.w * res, nb = cb.xy / cb.w * res, d = nb - na; float L = length(d); d = L > 0.001 ? d / L : vec2(1.0, 0.0);
    float w = px * (5.5 + s.z * 5.0); vec4 c = position.x < 0.5 ? ca : cb;
    vec2 off = (vec2(-d.y, d.x) * position.y + d * (position.x * 2.0 - 1.0)) * w;
    c.xy += off / res * c.w; gl_Position = c;
    vUv = vec2(mix(-w, L + w, position.x), position.y * w) / px; vLen = L / px; vA = s.y * mix(smoothstep(0.0, 0.12, born), 1.0, calm) * mix(k.w < 0.13 ? 1.0 : 0.02 + 0.2 * k.w * k.w, 1.0, g * g * g); vHot = max(s.z, 0.0);
  }`;
const LINE_FS = `
  varying vec2 vUv; varying float vA, vHot, vLen; uniform vec3 cool, hot; uniform float a; uniform vec2 res, edge;
  void main() {
    float x = max(max(-vUv.x, vUv.x - vLen), 0.0), d = length(vec2(x, vUv.y));
    float core = smoothstep(1.35, 0.35, d), halo = exp(-d * d * 0.16) * 0.3;
    float dotA = exp(-dot(vec2(vUv.x, vUv.y), vec2(vUv.x, vUv.y)) * 0.3) * 0.5;      // a point of light at each end
    float v = (core * 0.85 + halo + dotA) * vA * a * smoothstep(0.0, 0.12, 1.0 - edge.x - gl_FragCoord.y / res.y) * smoothstep(0.0, 0.12, gl_FragCoord.y / res.y - edge.y); if (v < 0.004) discard;
    vec3 c = min(mix(cool, hot, clamp(vHot, 0.0, 1.0)) * v, 1.0);
    gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));      // see-through light: the page behind still shows
  }`;

export function createRobot(canvas, { low = false, eye = EYE } = {}) {
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.setClearColor(0, 0); gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 0.95;
  gl.shadowMap.enabled = !low; gl.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 200, 6000), root = new THREE.Group(); scene.add(root);
  { // a dark studio with soft boxes, so the metal has something to reflect
    const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(gl); s.background = new THREE.Color(0x05080f);
    const lamp = (c, k, w, h, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); s.add(m); };
    lamp(0xffffff, 9, 7, 3, [0, 8, 3]); lamp(0x9cc0ff, 6, 3, 7, [-9, 2, 3]); lamp(0xffe9c8, 3, 3, 7, [9, 1, 2]); lamp(0xbfd4ff, 5, 9, 1.4, [0, 3, -9]); lamp(0xffffff, 2.4, 6, 1.2, [0, 0.5, 9]); lamp(0x24406e, 1.4, 20, 20, [0, -9, 0]);
    scene.environment = pm.fromScene(s, 0.03).texture; pm.dispose();
  }
  const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-420, 900, 640); root.add(key, key.target); key.target.position.set(0, 120, 0);
  if (!low) { key.castShadow = true; key.shadow.mapSize.set(1536, 1536); Object.assign(key.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 200, far: 2200 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 1.6; key.shadow.radius = 3; }
  const rim = new THREE.DirectionalLight(0x7fa8ff, 1.5); rim.position.set(500, 300, -700); root.add(rim);
  const gold = new THREE.PointLight(0xffc760, 0, 1600, 1.2); gold.position.set(120, 420, 420); root.add(gold);

  const maps = {}, parts = build(eye), U = [];
  const material = (name, uni) => {
    const l = { ...(LOOK[name] || { metalness: 0, roughness: 0.75 }) }; const mk = name.startsWith('tape_') ? name : l.map; delete l.map;
    if (mk) l.map = maps[mk] ||= name.startsWith('tape_') ? tape(name.slice(5)) : TEX[mk]();
    if (name.startsWith('tape_') || /Face|Label|ports/.test(name)) Object.assign(l, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    const m = new THREE.MeshStandardMaterial({ envMapIntensity: 1, ...l });
    // A part turns solid from the bottom up, with a bright edge where it's forming.
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float along; varying float vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = along;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOn; uniform float on, heat, band; uniform vec3 hotC;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vOn > on) discard;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat e = 1.0 - smoothstep(0.0, band, on - vOn); totalEmissiveRadiance += hotC * (e * step(on, 1.0 + band) * 3.0 + heat);');
    };
    m.customProgramCacheKey = () => 'forming'; return m;
  };
  const nLines = parts.length, place = parts.map(() => new THREE.Matrix4()), st = parts.map(() => new THREE.Vector4(0, 0, 0, 0));
  const A = [], B = [], SA = [], SB = [], K = [], r = rng(32313), scat = new Map();
  // Every corner gets a place in a wide web of stars; corners that touch share one, so the lines stay joined.
  const star = (v) => { const key = `${Math.round(v.x / 14)},${Math.round(v.y / 14)},${Math.round(v.z / 14)}`; if (!scat.has(key)) { const a = r() * TAU, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), R = 330 + 330 * Math.cbrt(r()), out = V(Math.cos(a) * q, z * 0.8, Math.sin(a) * q).multiplyScalar(R); scat.set(key, out.add(v.clone().multiplyScalar(0.75)).add(V(0, 60, 0))); } return scat.get(key); };
  parts.forEach((p, i) => {
    p.group = new THREE.Group(); root.add(p.group); p.uni = { on: { value: 0 }, heat: { value: 0 }, band: { value: 0.14 }, hotC: { value: new THREE.Color(0xffc861) } }; p.meshes = [];
    const base = p.at || V(0, 0, 0); let lo = 1e9, hi = -1e9; for (const gs of Object.values(p.geos)) for (const g of gs) { g.computeBoundingBox(); lo = Math.min(lo, g.boundingBox.min.y); hi = Math.max(hi, g.boundingBox.max.y); }
    for (const [name, gs] of Object.entries(p.geos)) {
      const g = mergeGeometries(gs), n = g.attributes.position.count, al = new Float32Array(n); for (let j = 0; j < n; j++) al[j] = (g.attributes.position.getY(j) - lo) / (hi - lo || 1); g.setAttribute('along', new THREE.BufferAttribute(al, 1));
      const m = new THREE.Mesh(g, material(name, p.uni)); m.receiveShadow = !low; m.castShadow = false; m.userData.cast = !low && !['poly'].includes(name) && !name.startsWith('tape_'); p.group.add(m); p.meshes.push(m);
    }
    delete p.geos;
    p.segs.forEach((s) => {
      const wa = s[0].clone().add(base), wb = s[1].clone().add(base);
      A.push(...s[0].toArray()); B.push(...s[1].toArray());
      if (s.star) { const c = star(s.star.clone().add(base)), e = 0.55; SA.push(...s[0].clone().sub(s.star).multiplyScalar(e).add(c).toArray()); SB.push(...s[1].clone().sub(s.star).multiplyScalar(e).add(c).toArray()); } else { SA.push(...star(wa).toArray()); SB.push(...star(wb).toArray()); }
      K.push(i, 6.5 + r() * 2.8, r(), r());
    });
  });
  const lg = new THREE.InstancedBufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); lg.setIndex([0, 1, 2, 0, 2, 3]); lg.instanceCount = K.length / 4;
  for (const [n, a, s] of [['a', A, 3], ['b', B, 3], ['sa', SA, 3], ['sb', SB, 3], ['k', K, 4]]) lg.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(a), s));
  const LU = { res: { value: new THREE.Vector2(1, 1) }, t: { value: 0 }, px: { value: 1 }, calm: { value: 0 }, a: { value: 1 }, edge: { value: new THREE.Vector2(0, 0) }, place: { value: place }, st: { value: st }, cool: { value: new THREE.Color(0.36, 0.62, 1.0) }, hot: { value: new THREE.Color(1.0, 0.8, 0.42) } };
  const lines = new THREE.Mesh(lg, new THREE.ShaderMaterial({ defines: { NP: nLines }, uniforms: LU, vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, toneMapped: false })); lines.frustumCulled = false; lines.renderOrder = 5; root.add(lines);

  // wires
  const wirePlugs = [], W = wires().map((w) => {
    const curve = new THREE.CatmullRomCurve3(w.pts, false, 'centripetal'), n = Math.max(24, Math.round(curve.getLength() / 5)), g = flat(new THREE.TubeGeometry(curve, n, w.r, w.r > 5 ? 14 : 7)), uv = g.attributes.uv, al = new Float32Array(uv.count);
    for (let i = 0; i < uv.count; i++) { al[i] = uv.getX(i); if (w.mat === 'sleeve') uv.setXY(i, uv.getX(i) * (curve.getLength() / 22), uv.getY(i) * 3); } g.setAttribute('along', new THREE.BufferAttribute(al, 1));
    const uni = { on: { value: 0 }, heat: { value: 0 }, band: { value: 0.1 }, hotC: { value: new THREE.Color(0x7fb2ff) } }, m = new THREE.Mesh(g, material(w.mat, uni)); m.receiveShadow = !low; m.castShadow = !low; root.add(m);
    if (w.ties) for (let i = 0; i < w.ties; i++) { const u = (i + 0.35) / w.ties, p = curve.getPointAt(u), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), curve.getTangentAt(u)); const t = new THREE.Mesh(new THREE.TorusGeometry(w.r + 0.9, 1.5, 6, 20), new THREE.MeshStandardMaterial(LOOK.neon)); t.position.copy(p); t.quaternion.copy(q); const h = new THREE.Mesh(new THREE.BoxGeometry(5, 7, 5), t.material); h.position.set(-w.r - 2, 1, 0); t.add(h); root.add(t); wirePlugs.push({ m: t, at: w.a + (w.b - w.a) * u }); }
    return { ...w, m, uni, curve };
  });
  const plug = (c, s, p, at) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 })); m.position.set(...p); root.add(m); wirePlugs.push({ m, at }); };
  for (let i = 0; i < 4; i++) { plug(0xf4f2ec, [9, 9, 17], [-121, 318 - i * 15, -132], 0.12 + i * 0.05); } plug(0xf5b81c, [9, 12, 12], [-124, 332, -121], 0.1); for (let i = 0; i < 2; i++) plug(0xf4f2ec, [9, 9, 17], [121, 300 - i * 20, -130], 0.35); plug(0xf5b81c, [12, 13, 16], [164, 130, -58], 0.9);
  // power lights on the two hubs
  const leds = [[-1, 0x39ff88], [1, 0x54a4ff]].map(([s, c]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2, 5, 12), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(s * 134, 331, -36); const l = new THREE.PointLight(c, 0, 260, 1.6); l.position.set(s * 160, 331, -36); root.add(m, l); return { m, l, c: new THREE.Color(c) }; });
  // soft shadow on the ground
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: tex(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 8, 64, 64, 62); q.addColorStop(0, 'rgba(0,0,0,.9)'); q.addColorStop(0.45, 'rgba(0,0,0,.62)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }) })); sh.rotation.x = -Math.PI / 2; sh.position.y = -1; root.add(sh);

  let big = false; // an iPad or a computer
  const byId = Object.fromEntries(parts.map((p) => [p.id, p])), tm = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion();
  return {
    parts, scene, cam, gl,
    size(w, h, dpr) { big = Math.min(w, h) >= 500; gl.setPixelRatio(dpr); gl.setSize(w, h, false); cam.aspect = w / h; LU.res.value.set(w * dpr, h * dpr); LU.px.value = dpr * clamp(Math.min(w, h) / 420, 0.8, 1.7); },
    // One moment. T: { lock(i): when part i goes solid, gather, wire, wireEnd, power }, view: { yaw, pitch, dist, ty, ox, oy, calm }
    draw(t, T, view) {
      const calm = view.calm, power = calm ? 1 : smooth(seg(t, T.power, T.power + 0.5)), roll = calm ? 0 : Math.max(0, t - T.power) ** 2 * 2.2;
      parts.forEach((p, i) => {
        const L = T.lock(p.lock), g = calm ? 1 : seg(t, T.gather + p.lock * 0.13, T.whole - 2.66 + p.lock * 0.19), k = calm || !p.slide ? 0 : 1 - smooth(seg(t, L - 0.62, L)), hot = calm || t < L ? 0 : Math.exp(-(t - L) * 3.6);
        q.identity(); if (p.at) { const a = p.spin && !p.eye ? roll * (p.rate ? p.rate * 0.22 : p.hand ? 1 : 1) : 0; e.set(p.spin === 'x' ? a + (p.lay || 0) : 0, p.spin === 'y' ? a : 0, 0); if (p.eye) e.set(p.tilt, 0, calm ? 0.35 : Math.sin(t * 7.5) * 0.9 * Math.exp(-Math.max(0, t - L) * 0.55) * (t > L ? 1 : 0) + Math.sin(t * 9) * power * 0.45 * (t < 30 ? 1 : 0)); q.setFromEuler(e); }
        const at = p.at || ZERO; tm.compose(POS.set(at.x + p.from.x * k * 0.62, at.y + p.from.y * k * 0.62, at.z + p.from.z * k * 0.62), q, ONE);
        p.group.matrixAutoUpdate = false; p.group.matrix.copy(tm); place[i].copy(tm); if (p.slide) place[i].setPosition(at.x, at.y, at.z);
        const on = calm ? 2 : p.slide ? smooth(seg(t, L - 1.15, L - 0.6)) * 1.3 : smooth(seg(t, L - 0.42, L + 0.34)) * 1.3; p.uni.on.value = on > 1.25 ? 2 : on - 0.02; p.uni.heat.value = hot * 0.32; p.group.visible = on > 0; for (const m of p.meshes) m.castShadow = m.userData.cast && on > 1;
        const done = calm ? 1 : smooth(seg(t, L - 0.1, L + 0.95));
        st[i].set(g, calm ? 0 : (p.segs.length > 260 ? 0.55 - 0.27 * smooth(g) : 0.6 - 0.02 * smooth(g)) * (1 - done) + hot * (p.segs.length > 260 ? 0.12 : 0.28), hot, 0);
      });
      const wk = calm ? 9 : ((t - T.wire) / (T.wireEnd - T.wire)); for (const w of W) { const o = clamp((wk - w.a) / (w.b - w.a)); w.uni.on.value = o >= 1 ? 1.2 : o - 0.001; w.uni.heat.value = calm ? 0 : Math.exp(-Math.max(0, wk - w.b) * 6) * (o >= 1 ? 0.25 : 0); w.m.visible = o > 0; }
      for (const p of wirePlugs) p.m.visible = wk > p.at;
      for (const l of leds) { l.m.visible = calm || t > T.lock(byId.exp.lock) + 0.1; l.m.material.color.copy(l.c).multiplyScalar(0.12 + 1.1 * power); l.l.intensity = 2200 * power; }
      gold.intensity = calm ? 2500 : 7000 * smooth(seg(t, T.power - 0.2, T.power + 2.6)); key.intensity = calm ? 2.9 : 1.8 + 1.3 * power; gl.toneMappingExposure = calm ? 1.12 : 0.95 + 0.2 * power;
      sh.material.opacity = calm ? 0.8 : 0.8 * smooth(seg(t, T.lock(0), T.lock(8)));
      LU.t.value = t; LU.edge.value.set(view.top || 0, view.bottom || 0); LU.calm.value = calm ? 1 : 0; lines.visible = !calm;
      // On a big screen the crossing lines flicker where they pass each other, more
      // than three times a second at full brightness: softer while they all move.
      LU.a.value = big ? 1 - 0.45 * smooth(seg(t, 8, 9.2)) * (1 - smooth(seg(t, T.whole - 1.2, T.whole))) : 1;
      const d = view.dist, cy = Math.cos(view.pitch); cam.position.set(Math.sin(view.yaw) * d * cy, view.ty + Math.sin(view.pitch) * d, Math.cos(view.yaw) * d * cy); cam.lookAt(0, view.ty, 0); cam.setViewOffset(1000, 1000 / cam.aspect, -view.ox * 1000, -view.oy * (1000 / cam.aspect), 1000, 1000 / cam.aspect);
      gl.render(scene, cam);
    },
    dispose() { scene.traverse((o) => { o.geometry?.dispose(); const m = o.material; if (m) { m.map?.dispose(); m.dispose(); } }); scene.environment?.dispose(); gl.dispose(); gl.forceContextLoss(); },
  };
}
const ZERO = V(0, 0, 0), ONE = V(1, 1, 1), POS = V(0, 0, 0);
