// A robot for the 4.0 page's viewer (viewer.js): a file from the team, brought
// down with its progress, read, and packed so the whole robot draws in one go.
//
// The names and the tree come from model.js, the same as the old page's, so
// pins, ideas and comparing go by the same keys in both. What's different is
// the drawing: a real CAD export has thousands of parts, and drawing them one
// by one is what makes a phone crawl. Here every part's triangles go into one
// list ("baked", where they belong on the robot), each point says which part
// it's from, and a small table (one line per part) says where that part is
// now, how see-through it is and what color it glows. Moving, hiding or
// pulling apart only changes the table.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { analyzeModel, displayName } from './model.js';
import { buildSampleRobot } from './sampleRobot.js';

export const TEXELS = 4; // numbers per part in the table: 4 x 4
export const TABLE_W = 1024; // 256 parts on a line

export const MAX_BYTES = 100 * 1024 * 1024; // storage.rules, /robot
const fail = (code, message = code) => Object.assign(new Error(message), { code });
const breathe = () => new Promise((r) => setTimeout(r, 0));

/* ---------- the file ---------- */
// The last files opened stay on this device, so the robot opens again at once,
// and with no Wi-Fi. (Files only, never what people wrote.)
const SHELF = 'robot-files';
const KEEP_FILES = 2;
const shelfKey = (id) => `${location.origin}/robot-file/${encodeURIComponent(id)}`;
async function fromShelf(id) {
  try {
    const hit = await (await caches.open(SHELF)).match(shelfKey(id));
    return hit ? await hit.arrayBuffer() : null;
  } catch {
    return null;
  }
}
async function toShelf(id, buffer) {
  try {
    const shelf = await caches.open(SHELF);
    const keys = (await shelf.keys()).filter((k) => k.url !== shelfKey(id));
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_FILES + 1))) await shelf.delete(k);
    await shelf.put(shelfKey(id), new Response(buffer));
  } catch {
    /* no room: it comes down again next time */
  }
}
export async function forgetFile(id) {
  try {
    await (await caches.open(SHELF)).delete(shelfKey(id));
  } catch {
    /* nothing kept */
  }
}

async function download(version, { signal, onProgress }) {
  let res;
  try {
    res = await fetch(version.url, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    // Firebase Storage turns away other sites until it's told about this one;
    // a phone with no Wi-Fi looks the same from here.
    throw fail(navigator.onLine === false ? 'offline' : 'download-blocked');
  }
  if (!res.ok) throw fail(res.status === 404 ? 'gone' : 'download', `error ${res.status}`);
  const total = Number(version.size) || Number(res.headers.get('content-length')) || 0;
  if (!res.body?.getReader) return res.arrayBuffer();
  const reader = res.body.getReader();
  // Straight into one piece of memory when the size is known: a 100 MB file
  // isn't held twice.
  let whole = total ? new Uint8Array(total) : null;
  let parts = [];
  let got = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (whole && got + value.length > whole.length) {
        parts = [whole.subarray(0, got)];
        whole = null;
      }
      if (whole) whole.set(value, got);
      else parts.push(value);
      got += value.length;
      onProgress?.({ step: 'download', got, total });
    }
  } catch (e) {
    if (signal?.aborted) throw e;
    throw fail(navigator.onLine === false ? 'offline' : 'cut-off');
  }
  if (whole) return got === whole.length ? whole.buffer : whole.slice(0, got).buffer;
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

// version: { sample } (the demo's robot), or { id, url, size }.
// onProgress: { step: 'download', got, total } then { step: 'build', part }.
export async function openRobot(version, { signal, onProgress } = {}) {
  const stop = () => {
    if (signal?.aborted) throw fail('stopped');
  };
  if (version.sample) return bake(analyzeModel(buildSampleRobot(version.sample), { every: true }), { stop, onProgress });
  const keep = /^https?:/.test(version.url || '');
  let buffer = keep ? await fromShelf(version.id) : null;
  stop();
  const kept = !!buffer;
  if (!buffer) buffer = await download(version, { signal, onProgress });
  stop();
  try {
    const robot = await readRobot(buffer, { stop, onProgress });
    if (keep && !kept) toShelf(version.id, buffer);
    return robot;
  } catch (e) {
    if (kept) forgetFile(version.id);
    throw e;
  }
}

export async function readRobot(buffer, { stop = () => {}, onProgress } = {}) {
  onProgress?.({ step: 'build', part: 0 });
  await breathe();
  let gltf;
  try {
    gltf = await new GLTFLoader().parseAsync(buffer, '');
  } catch (e) {
    throw fail('unreadable', e?.message);
  }
  stop();
  // A part with two colors on it comes in as two meshes ("primitives") under
  // one name. The old page listed each; here they're one piece.
  const about = gltf.parser.associations;
  gltf.scene.traverse((o) => {
    const mine = about.get(o);
    const up = o.parent && about.get(o.parent);
    if (o.isMesh && mine?.primitives !== undefined && up?.meshes === mine.meshes && o.parent.children.length > 1) o.userData.face = true;
  });
  await breathe();
  return bake(analyzeModel(gltf.scene, { every: true }), { stop, onProgress });
}

// What a file has in it, for the upload form.
export async function checkFile(file) {
  const robot = await readRobot(await file.arrayBuffer());
  const out = { parts: robot.tree.length, triangles: robot.triangles };
  robot.dispose();
  return out;
}

/* ---------- packing it ---------- */
const EMPTY = new THREE.BufferGeometry();
const toByte = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));

async function bake(model, { stop = () => {}, onProgress } = {}) {
  const { root, nodes, order } = model;
  root.updateMatrixWorld(true);
  const nodeOf = (o) => {
    for (let p = o; p; p = p.parent) if (p.userData.partKey && nodes.has(p.userData.partKey)) return nodes.get(p.userData.partKey);
    return order[0];
  };
  // The parts in the order of the tree, so a group is one run of them.
  const meshes = [];
  root.traverse((o) => o.isMesh && o.geometry?.attributes?.position && meshes.push(o));
  const buckets = new Map(); // one for plain colors, and one for each picture used on a part
  const atoms = [];
  for (const o of meshes) {
    const node = nodeOf(o);
    if (!node) continue;
    const m = [].concat(o.material)[0];
    const map = m?.map && o.geometry.attributes.uv ? m.map : null;
    if (!buckets.has(map)) buckets.set(map, { map, verts: 0, index: 0, at: 0, iAt: 0 });
    const b = buckets.get(map);
    let g = o.geometry;
    if (!g.attributes.normal) {
      g = g.index ? g.toNonIndexed() : g.clone();
      g.computeVertexNormals();
    }
    const copies = o.isInstancedMesh ? o.count : 1;
    const count = g.index ? g.index.count : g.attributes.position.count;
    atoms.push({ node, object: o, geometry: g, material: m, bucket: b, copies, verts: g.attributes.position.count, count });
    b.verts += g.attributes.position.count * copies;
    b.index += count * copies;
  }
  for (const b of buckets.values()) {
    b.pos = new Float32Array(b.verts * 3);
    b.nor = new Int8Array(b.verts * 4);
    b.col = new Uint8Array(b.verts * 4);
    b.info = new Uint16Array(b.verts * 2); // which part, and how shiny
    if (b.map) b.uv = new Float32Array(b.verts * 2);
    b.idx = new Uint32Array(b.index);
  }
  const white = new THREE.Color(1, 1, 1);
  const c = new THREE.Color();
  const mat = new THREE.Matrix4();
  const one = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  let last = performance.now();
  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i];
    const { geometry: g, bucket: b, material: m } = a;
    const P = g.attributes.position;
    const N = g.attributes.normal;
    const C = g.attributes.color;
    const U = b.map ? g.attributes.uv : null;
    const X = g.index;
    a.i0 = b.iAt;
    a.home = a.object.matrixWorld.clone();
    const base = m?.color || white;
    const alpha = m?.transparent ? (m.opacity ?? 1) : 1;
    a.glass = alpha < 0.995;
    const shiny = (toByte(Math.min(0.85, m?.metalness ?? 0)) << 8) | toByte(Math.max(0.16, m?.roughness ?? 0.7));
    c.copy(base).convertLinearToSRGB();
    const rgb = [toByte(c.r), toByte(c.g), toByte(c.b), toByte(alpha)];
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let k = 0; k < a.copies; k++) {
      mat.copy(a.home);
      if (a.object.isInstancedMesh) mat.multiply((a.object.getMatrixAt(k, one), one));
      nm.getNormalMatrix(mat);
      const e = mat.elements;
      const n = nm.elements;
      const flip = mat.determinant() < 0;
      const first = b.at;
      for (let v = 0; v < a.verts; v++) {
        const x = P.getX(v), y = P.getY(v), z = P.getZ(v);
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        const at = (first + v) * 3;
        b.pos[at] = wx;
        b.pos[at + 1] = wy;
        b.pos[at + 2] = wz;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
        if (wz > maxZ) maxZ = wz;
        const nx = N.getX(v), ny = N.getY(v), nz = N.getZ(v);
        const ax = n[0] * nx + n[3] * ny + n[6] * nz;
        const ay = n[1] * nx + n[4] * ny + n[7] * nz;
        const az = n[2] * nx + n[5] * ny + n[8] * nz;
        const len = 127 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
        const q = (first + v) * 4;
        b.nor[q] = ax * len;
        b.nor[q + 1] = ay * len;
        b.nor[q + 2] = az * len;
        if (C) {
          c.setRGB(C.getX(v) * base.r, C.getY(v) * base.g, C.getZ(v) * base.b).convertLinearToSRGB();
          b.col[q] = toByte(c.r);
          b.col[q + 1] = toByte(c.g);
          b.col[q + 2] = toByte(c.b);
          b.col[q + 3] = rgb[3];
        } else {
          b.col[q] = rgb[0];
          b.col[q + 1] = rgb[1];
          b.col[q + 2] = rgb[2];
          b.col[q + 3] = rgb[3];
        }
        const w = (first + v) * 2;
        b.info[w] = i;
        b.info[w + 1] = shiny;
        if (U) {
          b.uv[w] = U.getX(v);
          b.uv[w + 1] = U.getY(v);
        }
      }
      for (let t = 0; t < a.count; t += 3) {
        const [p0, p1, p2] = X ? [X.getX(t), X.getX(t + 1), X.getX(t + 2)] : [t, t + 1, t + 2];
        b.idx[b.iAt++] = first + p0;
        b.idx[b.iAt++] = first + (flip ? p2 : p1);
        b.idx[b.iAt++] = first + (flip ? p1 : p2);
      }
      b.at += a.verts;
    }
    a.i1 = b.iAt;
    a.box = a.verts ? new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ)) : new THREE.Box3();
    a.geometry = null;
    a.material = null;
    // Let go of the file's own copy as we go, and let the page breathe.
    a.object.geometry = EMPTY;
    a.object.material = null;
    if (performance.now() - last > 24) {
      onProgress?.({ step: 'build', part: (i + 1) / atoms.length });
      await breathe();
      stop();
      last = performance.now();
    }
  }

  // Each group's run of parts, and its box.
  for (const n of order) {
    n.start = Infinity;
    n.end = 0;
    n.box = new THREE.Box3();
    n.face = !!n.object.userData.face;
  }
  atoms.forEach((a, i) => {
    a.homeInv = a.home.clone().invert();
    a.center = a.box.getCenter(new THREE.Vector3());
    a.r = a.box.getSize(new THREE.Vector3()).length() / 2;
    for (let n = a.node; n; n = nodes.get(n.parent)) {
      n.start = Math.min(n.start, i);
      n.end = Math.max(n.end, i + 1);
      n.box.union(a.box);
    }
  });
  // The pieces people see: faces of one part are that part.
  const tree = [];
  for (const n of order) {
    if (n.start === Infinity) Object.assign(n, { start: 0, end: 0 });
    n.center = n.box.isEmpty() ? n.center : n.box.getCenter(new THREE.Vector3());
    n.r = n.box.isEmpty() ? 0.01 : n.box.getSize(new THREE.Vector3()).length() / 2;
    n.kids = n.children.filter((k) => !nodes.get(k).object.userData.face);
    if (!n.face) tree.push({ key: n.key, name: n.name || displayName(n.key), depth: n.depth, parent: n.parent, children: n.kids });
  }

  const rows = Math.max(1, Math.ceil((atoms.length * TEXELS) / TABLE_W));
  const data = new Float32Array(TABLE_W * rows * 4);
  const table = new THREE.DataTexture(data, TABLE_W, rows, THREE.RGBAFormat, THREE.FloatType);
  table.minFilter = table.magFilter = THREE.NearestFilter;
  table.generateMipmaps = false;
  const packs = [...buckets.values()].map((b) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.nor, 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(b.col, 4, true));
    g.setAttribute('aInfo', new THREE.BufferAttribute(b.info, 2));
    if (b.uv) g.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2));
    g.setIndex(new THREE.BufferAttribute(b.idx, 1));
    return { key: b, map: b.map, geometry: g };
  });
  const size = model.box.getSize(new THREE.Vector3());
  return {
    root,
    nodes,
    order,
    tree,
    atoms: atoms.map(({ node, object, home, homeInv, center, r, box, glass, bucket, i0, i1 }) => ({ node, object, home, homeInv, center, r, box, glass, pack: packs.findIndex((p) => p.key === bucket), i0, i1 })),
    packs,
    table,
    box: model.box,
    size,
    center: model.center,
    span: Math.max(size.x, size.y, size.z, 0.01),
    radius: size.length() / 2 || 0.1,
    triangles: model.triangles,
    bytes: packs.reduce((n, p) => n + Object.values(p.geometry.attributes).reduce((x, at) => x + at.array.byteLength, 0) + p.geometry.index.array.byteLength, 0) + data.byteLength,
    dispose() {
      this.gone = true;
      table.dispose();
      for (const p of packs) {
        p.geometry.dispose();
        p.map?.dispose();
        p.map?.image?.close?.();
        for (const name of Object.keys(p.geometry.attributes)) p.geometry.deleteAttribute(name);
        p.geometry.setIndex(null);
        p.key = null;
      }
      buckets.clear();
      atoms.length = 0;
      nodes.clear();
      // Nothing big stays behind, even if somebody still holds this.
      this.packs = [];
      this.atoms = [];
      packs.length = 0;
    },
  };
}
