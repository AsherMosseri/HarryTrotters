// A made-up robot file (.glb) for the Robot page's tests, as big as asked:
// groups of parts, each part its own mesh, like an export from a CAD program.
// Names are made up. bigRobot({ parts: 3000, triangles: 1.5e6 }) → Uint8Array.
export function bigRobot({ parts = 3000, triangles = 1.5e6, groups = 24, shift = 0, drop = 0, extra = 0 } = {}) {
  const per = Math.max(4, Math.round(triangles / parts / 4)); // sides of a part: 4 triangles each
  const chunks = [];
  let bytes = 0;
  const views = [];
  const accessors = [];
  const add = (arr, target) => {
    const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    views.push({ buffer: 0, byteOffset: bytes, byteLength: b.length, target });
    chunks.push(b);
    bytes += b.length;
    const pad = (4 - (bytes % 4)) % 4;
    if (pad) (chunks.push(Buffer.alloc(pad)), (bytes += pad));
    return views.length - 1;
  };
  const colors = [[0.72, 0.75, 0.79], [0.12, 0.14, 0.18], [0.86, 0.5, 0.1], [0.1, 0.35, 0.7], [0.3, 0.32, 0.36], [0.8, 0.82, 0.85]];
  const materials = colors.map((c, i) => ({ pbrMetallicRoughness: { baseColorFactor: [...c, 1], metallicFactor: i % 2 ? 0.1 : 0.8, roughnessFactor: 0.5 } }));
  materials.push({ pbrMetallicRoughness: { baseColorFactor: [0.7, 0.85, 0.95, 0.35], metallicFactor: 0, roughnessFactor: 0.2 }, alphaMode: 'BLEND' });
  const meshes = [];
  const nodes = [{ name: 'Made-up robot', children: [] }];
  const rnd = (n) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;
  // A drum: a round side and two ends.
  const drum = (r, h) => {
    const pos = new Float32Array((per * 4 + 2) * 3);
    const nor = new Float32Array((per * 4 + 2) * 3);
    const idx = new Uint32Array(per * 12);
    let v = 0;
    let t = 0;
    const put = (x, y, z, a, b, c) => (pos.set([x, y, z], v * 3), nor.set([a, b, c], v * 3), v++);
    for (let i = 0; i < per; i++) {
      const c = Math.cos((i / per) * Math.PI * 2);
      const s = Math.sin((i / per) * Math.PI * 2);
      put(c * r, h, s * r, c, 0, s);
      put(c * r, -h, s * r, c, 0, s);
      put(c * r, h, s * r, 0, 1, 0);
      put(c * r, -h, s * r, 0, -1, 0);
    }
    const a = v;
    put(0, h, 0, 0, 1, 0);
    put(0, -h, 0, 0, -1, 0);
    for (let i = 0; i < per; i++) {
      const q = i * 4;
      const n = ((i + 1) % per) * 4;
      idx.set([q, n, q + 1, n, n + 1, q + 1, a, n + 2, q + 2, a + 1, q + 3, n + 3], t);
      t += 12;
    }
    return { pos, nor, idx, r, h };
  };
  const list = (n, g) => {
    for (let k = 0; k < n; k++) {
      const id = g * 1000 + k;
      const r = 0.003 + rnd(id) * 0.014;
      const h = 0.002 + rnd(id + 0.5) * 0.02;
      const d = drum(r, h);
      accessors.push({ bufferView: add(d.pos, 34962), componentType: 5126, count: d.pos.length / 3, type: 'VEC3', min: [-r, -h, -r].map(Math.fround), max: [r, h, r].map(Math.fround) });
      accessors.push({ bufferView: add(d.nor, 34962), componentType: 5126, count: d.nor.length / 3, type: 'VEC3' });
      accessors.push({ bufferView: add(d.idx, 34963), componentType: 5125, count: d.idx.length, type: 'SCALAR' });
      const a = accessors.length - 3;
      meshes.push({ primitives: [{ attributes: { POSITION: a, NORMAL: a + 1 }, indices: a + 2, material: id % 41 === 0 ? colors.length : id % colors.length }] });
      const turn = rnd(id + 0.3) < 0.5 ? [0, 0, 0, 1] : [0.7071068, 0, 0, 0.7071068];
      nodes.push({ name: `${['Bolt', 'Spacer', 'Gear', 'Plate', 'Bearing', 'Hub'][id % 6]} ${k + 1} <1>`, mesh: meshes.length - 1, translation: [(rnd(id + 0.1) - 0.5) * 0.1, (rnd(id + 0.2) - 0.5) * 0.1, (rnd(id + 0.7) - 0.5) * 0.1], rotation: turn });
      nodes[groupNode].children.push(nodes.length - 1);
    }
  };
  let groupNode = 0;
  const each = Math.ceil(parts / groups);
  for (let g = 0; g < groups - drop + extra; g++) {
    nodes.push({ name: `Group ${g + 1} <1>`, children: [], translation: [((g % 4) - 1.5) * 0.11, Math.floor(g / 12) * 0.13 + 0.05 + (g === 2 ? shift : 0), (Math.floor(g / 4) % 3 - 1) * 0.13] });
    groupNode = nodes.length - 1;
    nodes[0].children.push(groupNode);
    list(Math.min(each, Math.max(0, parts - g * each)) || (g >= groups ? 5 : 0), g);
  }
  const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: bytes }] });
  const jb = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4, ' '));
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + jb.length + bytes, 8);
  head.writeUInt32LE(jb.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(bytes, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jb, bh, ...chunks]);
}

// A small one, part by part, for the odd files people have: nodes are
// { name, box | boxes, children, translation, scale, ... }, where a box is
// [x0, y0, z0, x1, y1, z1] in meters and boxes gives one mesh several colors.
export function smallRobot(list) {
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  let bytes = 0;
  const add = (arr, more) => {
    const b = Buffer.from(arr.buffer);
    bufferViews.push({ buffer: 0, byteOffset: bytes, byteLength: b.length });
    chunks.push(b);
    bytes += b.length;
    accessors.push({ bufferView: bufferViews.length - 1, ...more });
    return accessors.length - 1;
  };
  const solid = (b) => {
    const [x, y, z] = [0, 1, 2].map((i) => [b[i], b[i + 3]]);
    const pos = new Float32Array(x.flatMap((i) => y.flatMap((j) => z.flatMap((k) => [i, j, k]))));
    const idx = new Uint32Array([[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]].flatMap(([a, c, d, e]) => [a, c, d, a, d, e]));
    return {
      attributes: { POSITION: add(pos, { componentType: 5126, count: 8, type: 'VEC3', min: b.slice(0, 3), max: b.slice(3) }) },
      indices: add(idx, { componentType: 5125, count: 36, type: 'SCALAR' }),
    };
  };
  const nodes = list.map(({ box, boxes, ...n }) => {
    const all = boxes || (box ? [box] : null);
    return all ? { ...n, mesh: meshes.push({ primitives: all.map((b, i) => ({ ...solid(b), material: i % 3 })) }) - 1 } : n;
  });
  const inside = new Set(nodes.flatMap((n) => n.children || []));
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i).filter((i) => !inside.has(i)) }],
    nodes,
    meshes,
    materials: [[0.8, 0.4, 0.2, 1], [0.2, 0.5, 0.8, 1], [0.3, 0.7, 0.4, 1]].map((baseColorFactor) => ({ pbrMetallicRoughness: { baseColorFactor, metallicFactor: 0.1 } })),
    accessors,
    bufferViews,
    buffers: [{ byteLength: bytes }],
  });
  const text = Buffer.from(json + ' '.repeat((4 - (Buffer.byteLength(json) % 4)) % 4));
  const head = (len, kind) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(len, 0);
    b.writeUInt32LE(kind, 4);
    return b;
  };
  const top = Buffer.alloc(12);
  top.writeUInt32LE(0x46546c67, 0);
  top.writeUInt32LE(2, 4);
  top.writeUInt32LE(28 + text.length + bytes, 8);
  return Buffer.concat([top, head(text.length, 0x4e4f534a), text, head(bytes, 0x4e4942), ...chunks]);
}
