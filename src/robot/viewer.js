// The 4.0 Robot page's 3D picture (Robot2.jsx shows it; bigModel.js packs the
// robot). One finger or the mouse turns it, two fingers (or the wheel, and the
// right button) zoom and move it, a tap picks a piece. It draws only while
// something is changing: sitting still, it draws nothing at all.
//
// The page says what to show with show({...}) and the picture glides there:
//   solo      a piece taken out by itself (its key)
//   ghost     with solo: where it goes, in a see-through robot
//   lit       a piece that glows
//   look      a piece to turn to, with all of the robot in the room there is
//             (a very small one: close to it); around: how solid the rest is
//   explode   0 to 1, pulled apart
//   hidden, clear   keys that are hidden, or see-through
//   tint      { key: color } what changed; everything else goes faint
//   tintOld   the same for the other version
//   from      { key: [x, y, z] } where a moved piece slides in from
//   handles   'move' or 'turn': the lit part's handles; paint: their colors
//             (left to right, up, front to back, held, edge, the middle)
//   which     'new' (the robot), 'old' (the other version), 'both' side by side
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { TABLE_W, TEXELS } from './bigModel.js';
import { dressHandles } from './handles.js';
import { isIn, own } from './robotLogic.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FOV = 24;
const HALF = (FOV / 2) * (Math.PI / 180);
// The robot's front is toward -z, as on the old page.
export const VIEWS = {
  home: { yaw: Math.PI + 0.66, pitch: 0.34 },
  front: { yaw: Math.PI, pitch: 0.06 },
  side: { yaw: Math.PI / 2, pitch: 0.06 },
  top: { yaw: Math.PI, pitch: 1.53 },
};
const near = (a, b) => a + Math.round((b - a) / (2 * Math.PI)) * 2 * Math.PI; // the same way round, closest to b
const FAINT = 0.13;
const HEAVY = 600000; // triangles

const VERT_HEAD = `
attribute vec4 aCol;
attribute vec2 aInfo;
uniform highp sampler2D uTable;
uniform float uPass;
varying vec4 vCol;
varying vec2 vShiny;
varying vec4 vTint;
vec4 rbAt(int k) { int p = int(aInfo.x + 0.5) * ${TEXELS} + k; return texelFetch(uTable, ivec2(p % ${TABLE_W}, p / ${TABLE_W}), 0); }
`;
// Each point: where its part is now, and out of the picture when its part is
// drawn in the other round (solid first, see-through after) or not at all.
const VERT_TOP = `
vec4 rb0 = rbAt(0); vec4 rb1 = rbAt(1); vec4 rb2 = rbAt(2); vec4 rb3 = rbAt(3);
float rbA = aCol.a * rb3.x;
bool rbSkip = rb3.x < 0.01 || (uPass < 0.5 ? rbA < 0.995 : rbA >= 0.995);
`;
const VERT_COLOR = `
vCol = vec4(pow(aCol.rgb, vec3(2.2)), rbA);
vShiny = vec2(floor(aInfo.y / 256.0), mod(aInfo.y, 256.0)) / 255.0;
vTint = vec4(floor(rb3.y / 65536.0), mod(floor(rb3.y / 256.0), 256.0), mod(rb3.y, 256.0), rb3.z * 255.0) / 255.0;
`;
const VERT_POS = 'vec3 transformed = vec3(dot(rb0.xyz, position), dot(rb1.xyz, position), dot(rb2.xyz, position)) + vec3(rb0.w, rb1.w, rb2.w);';
const VERT_END = 'if (rbSkip) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';

function skin(material, table, pass, { depth = false } = {}) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uTable = { value: table };
    s.uniforms.uPass = { value: pass };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`).replace('void main() {', `void main() {\n${VERT_TOP}\n${VERT_COLOR}`);
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', VERT_POS).replace('#include <clipping_planes_vertex>', `#include <clipping_planes_vertex>\n${VERT_END}`);
    if (depth) return;
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(dot(rb0.xyz, normal), dot(rb1.xyz, normal), dot(rb2.xyz, normal));');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vCol;\nvarying vec2 vShiny;\nvarying vec4 vTint;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vCol.rgb, vTint.rgb, vTint.a * 0.85);\ndiffuseColor.a = vCol.a;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vShiny.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vShiny.x * (1.0 - vTint.a);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vTint.rgb * vTint.a * 0.28;');
  };
  material.customProgramCacheKey = () => `rb-${pass}-${depth}`;
  return material;
}

export function canDo3D() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

// One version of the robot on the stage: its meshes, and what each part is
// doing (at: now, to: where it's going).
function place(robot) {
  const group = new THREE.Group();
  const solid = [];
  const glass = [];
  const shade = [];
  const depthMat = skin(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), robot.table, 0, { depth: true });
  for (const p of robot.packs) {
    const mats = [0, 1, 1].map((pass, i) =>
      skin(
        new THREE.MeshStandardMaterial({ map: p.map, side: THREE.DoubleSide, roughness: 1, metalness: 1, transparent: i > 0, depthWrite: i < 2, colorWrite: i !== 1, depthFunc: THREE.LessEqualDepth }),
        robot.table,
        pass,
      ),
    );
    const ms = mats.map((mat, i) => {
      const m = new THREE.Mesh(p.geometry, mat);
      m.frustumCulled = false;
      m.renderOrder = i;
      group.add(m);
      return m;
    });
    ms[0].castShadow = ms[0].receiveShadow = true;
    ms[2].receiveShadow = true;
    ms[0].customDepthMaterial = depthMat;
    solid.push(ms[0]);
    // See-through parts: first only how near they are, then their color, so you
    // see one clean shell and not every screw behind it at once.
    shade.push(ms[1]);
    glass.push(ms[2]);
  }
  const n = robot.atoms.length;
  const parts = {
    op: new Float32Array(n).fill(1),
    opTo: new Float32Array(n).fill(1),
    off: new Float32Array(n * 3),
    offTo: new Float32Array(n * 3),
    glow: new Float32Array(n),
    glowTo: new Float32Array(n),
    tint: new Float32Array(n),
    // Where each part is after being moved around: 3 rows of 4.
    move: new Float32Array(n * 12),
  };
  for (let i = 0; i < n; i++) parts.move.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], i * 12);
  // Pulled apart: groups go out from the middle, then the pieces in a group
  // from the group's own middle.
  const push = new Map();
  for (const node of robot.order) {
    const up = node.parent && robot.nodes.get(node.parent);
    const d = node.center.clone().sub(up ? up.center : robot.center);
    if (d.length() < robot.span * 0.004) d.set(0, up ? 0 : robot.span * 0.25, 0);
    if (node.face) d.set(0, 0, 0); // a part's colors stay together
    push.set(node.key, up ? d.multiplyScalar(1.15) : d.clone().normalize().multiplyScalar(robot.span * 0.2).addScaledVector(d, 0.7));
  }
  const ranges = (keys) => {
    const out = [];
    for (const k of keys || []) {
      const node = robot.nodes.get(k);
      if (node && node.end > node.start) out.push([node.start, node.end]);
    }
    return out;
  };
  // Move one group's numbers from its parts' places in the tree.
  const d = new THREE.Matrix4();
  function settleNode(node) {
    node.object.updateWorldMatrix(true, true);
    for (let i = node.start; i < node.end; i++) {
      const a = robot.atoms[i];
      const e = d.multiplyMatrices(a.object.matrixWorld, a.homeInv).elements;
      parts.move.set([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]], i * 12);
    }
  }
  return { robot, group, solid, glass, shade, parts, push, ranges, settleNode, mats: [...group.children.map((m) => m.material), depthMat], dirty: true, faint: false };
}

export function createViewer(canvas, { onTap, onFrame, onMove, onLost, onBack, onTrouble, calm = () => false } = {}) {
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.setClearColor(0, 0);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.08;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.shadowMap.autoUpdate = false;
  gl.autoClear = false;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);

  // A room with lamps in it, for metal to have something to shine with.
  let room = null;
  function light() {
    room?.dispose();
    const s = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(gl);
    s.background = new THREE.Color(0x93a3ba);
    const junk = [];
    const lamp = (color, k, w, h, p) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...p);
      m.lookAt(0, 0, 0);
      s.add(m);
      junk.push(m);
    };
    lamp(0xffffff, 8, 8, 4, [0, 8, 3]);
    lamp(0xdbe8ff, 5, 4, 8, [-9, 2, 3]);
    lamp(0xfff1dc, 4, 4, 8, [9, 1, 2]);
    lamp(0xdbe8ff, 5, 9, 2, [0, 3, -9]);
    lamp(0xffffff, 2.4, 6, 2, [0, 0.5, 9]);
    room = pm.fromScene(s, 0.03);
    scene.environment = room.texture;
    pm.dispose();
    for (const m of junk) (m.geometry.dispose(), m.material.dispose());
  }
  light();
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 3;
  const rim = new THREE.DirectionalLight(0x9dbcff, 1.1);
  scene.add(key, key.target, rim, rim.target);

  // The soft dark patch it stands on.
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  {
    const g = sc.getContext('2d');
    const q = g.createRadialGradient(64, 64, 8, 64, 64, 62);
    q.addColorStop(0, 'rgba(8,20,45,.7)');
    q.addColorStop(0.45, 'rgba(8,20,45,.4)');
    q.addColorStop(1, 'rgba(8,20,45,0)');
    g.fillStyle = q;
    g.fillRect(0, 0, 128, 128);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: new THREE.CanvasTexture(sc), opacity: 0 }));
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  floor.visible = false;
  scene.add(floor);
  let floorTo = 0;

  let now = null; // the version on the stage
  let other = null; // the one it's compared with
  let S = {};
  let W = 1;
  let H = 1;
  let pad = { t: 0, b: 0, r: 0, l: 0 };
  let raf = 0;
  let last = 0;
  let shadowDue = true;
  let gone = false;
  let lost = false;
  let broke = false;
  let frames = 0;
  // How sharp: as sharp as the screen, less while a heavy robot turns slowly.
  let sharp = 1;
  let rough = 1;
  let slow = 0;
  const view = { yaw: VIEWS.home.yaw, pitch: VIEWS.home.pitch, dist: 1, t: V(), pan: V() };
  const goal = { yaw: view.yaw, pitch: view.pitch, zoom: 1, t: V(), r: 1, pan: V(), whole: null };

  const wake = () => {
    if (raf || gone || lost || broke) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  };
  const stages = () => [now, other].filter(Boolean);
  const byKey = (k, st = now) => st?.robot.nodes.get(k) || null;

  /* ---------- what each part should be doing ---------- */
  function aim(st, isOld, { slide } = {}) {
    const { robot, parts } = st;
    const n = robot.atoms.length;
    const tint = isOld ? S.tintOld : S.tint;
    const solo = !isOld && S.solo ? byKey(S.solo) : null;
    const f = solo || tint ? 0 : S.explode || 0;
    const f0 = Math.min(1, f / 0.7);
    const f1 = Math.max(0, (f - 0.3) / 0.7);
    parts.opTo.fill(solo ? (S.ghost ? FAINT : 0) : tint ? 0.16 : (S.around ?? 1));
    parts.glowTo.fill(0);
    parts.offTo.fill(0);
    if (f > 0) {
      const sum = new Map();
      for (const node of robot.order) {
        const v = st.push.get(node.key).clone().multiplyScalar(node.parent ? f1 : f0);
        if (node.parent) v.add(sum.get(node.parent));
        sum.set(node.key, v);
      }
      for (let i = 0; i < n; i++) sum.get(robot.atoms[i].node.key).toArray(parts.offTo, i * 3);
    }
    if (!isOld && !tint && !solo) {
      for (const [a, b] of st.ranges(S.clear)) parts.opTo.fill(Math.min(0.22, S.around ?? 1), a, b);
      for (const [a, b] of st.ranges(S.hidden)) parts.opTo.fill(0, a, b);
    }
    if (tint)
      for (const [k, color] of Object.entries(tint)) {
        const hex = new THREE.Color(color).getHex(THREE.LinearSRGBColorSpace);
        for (const [a, b] of st.ranges([k])) {
          parts.opTo.fill(1, a, b);
          parts.glowTo.fill(0.9, a, b);
          parts.tint.fill(hex, a, b);
          const from = slide && own(S.from, k);
          if (from) for (let i = a; i < b; i++) parts.off.set(from, i * 3);
        }
      }
    const mark = (k, much) => {
      const hex = new THREE.Color(S.glow || '#4f7cff').getHex(THREE.LinearSRGBColorSpace);
      for (const [a, b] of st.ranges([k])) {
        parts.opTo.fill(1, a, b);
        parts.glowTo.fill(much, a, b);
        parts.tint.fill(hex, a, b);
        if (!much) continue;
        for (let i = a; i < b; i++) parts.glow[i] = Math.max(parts.glow[i], 0.95);
      }
    };
    if (solo) {
      mark(S.solo, 0);
      // It lights up as it comes out; then it's just itself.
      if (slide) for (const [a, b] of st.ranges([S.solo])) parts.glow.fill(0.95, a, b);
      if (!S.ghost) {
        const d = solo.center.clone().sub(robot.center);
        if (d.length() < robot.span * 0.01) d.set(0, 1, 0);
        d.normalize().multiplyScalar(robot.span * 0.16);
        for (let i = solo.start; i < solo.end; i++) d.toArray(parts.offTo, i * 3);
      }
    }
    if (S.lit && (isOld ? S.litOld : !S.litOld) && byKey(S.lit, st) && !(!isOld && S.hidden?.has(S.lit))) mark(S.lit, tint ? 1 : 0.5);
    st.busy = true;
  }

  function aimCamera(was) {
    const st = S.which === 'old' && other ? other : now;
    if (!st) return;
    const { robot } = st;
    const solo = S.solo && byKey(S.solo);
    const lookIn = S.litOld && other ? other : now;
    const look = S.look && byKey(S.look, lookIn);
    goal.whole = null;
    const f = S.tint ? 0 : S.explode || 0;
    if (solo && S.ghost) {
      // Where it goes: all of the robot, so you see where on it.
      goal.t.copy(robot.center);
      goal.r = robot.radius * 0.94;
    } else if (solo) {
      goal.t.copy(solo.center);
      const a = solo.start * 3;
      const o = now.parts.offTo;
      if (solo.end > solo.start) goal.t.add(V(o[a], o[a + 1], o[a + 2]));
      goal.r = Math.max(solo.r * 1.16, robot.span * 0.022);
    } else if (look) {
      goal.t.copy(look.center);
      goal.r = Math.max(look.r * 4, robot.radius * 0.3);
      // All of it, unless the piece would be too small to see.
      if (look.box.isEmpty() || look.r * 7 > robot.radius) goal.whole = lookIn;
      frame();
    } else {
      goal.t.copy(robot.center);
      goal.t.y += robot.span * 0.04 * f;
      goal.r = robot.radius * (0.94 + 0.8 * f);
    }
    if (was.solo !== S.solo || was.look !== S.look || !!was.ghost !== !!S.ghost || was.which !== S.which) {
      goal.zoom = 1;
      goal.pan.set(0, 0, 0);
    }
  }

  // All of the robot, as big as it fits in the room the cards leave, for the
  // way it's turned now.
  function frame() {
    const st = goal.whole;
    if (!st) return;
    const { robot } = st;
    const [sy, cy, sp, cp] = [Math.sin(goal.yaw), Math.cos(goal.yaw), Math.sin(goal.pitch), Math.cos(goal.pitch)];
    const out = V(sy * cp, sp, cy * cp);
    const across = V(cy, 0, -sy);
    const high = out.clone().cross(across);
    const pts = [];
    const p = V();
    for (const a of robot.atoms)
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? a.box.max.x : a.box.min.x, i & 2 ? a.box.max.y : a.box.min.y, i & 4 ? a.box.max.z : a.box.min.z).sub(robot.center);
        pts.push(p.dot(across), p.dot(high), p.dot(out));
      }
    const { uw, uh } = roomNow();
    const tan = Math.tan(HALF);
    let [x, y, dist] = [0, 0, 0];
    for (let n = 0; n < 4; n++) {
      dist = 0;
      for (let i = 0; i < pts.length; i += 3) dist = Math.max(dist, pts[i + 2] + (Math.max(Math.abs(pts[i] - x) / uw, Math.abs(pts[i + 1] - y) / uh) * H) / tan);
      if (!(dist > 0)) return;
      // The same room left on both sides.
      const e = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < pts.length; i += 3) {
        const k = dist / (dist - pts[i + 2]);
        const [a, b] = [(pts[i] - x) * k, (pts[i + 1] - y) * k];
        e[0] = Math.min(e[0], a);
        e[1] = Math.max(e[1], a);
        e[2] = Math.min(e[2], b);
        e[3] = Math.max(e[3], b);
      }
      x += (e[0] + e[1]) / 2;
      y += (e[2] + e[3]) / 2;
    }
    goal.t.copy(robot.center).addScaledVector(across, x).addScaledVector(high, y);
    goal.r = (dist * 1.05 * Math.sin(HALF) * Math.min(uh, uw * 0.98)) / H;
  }

  function show(next, o = {}) {
    const was = S;
    // A part in somebody's hand is put down first.
    if (gizmo.dragging && (next.lit !== was.lit || next.handles !== was.handles)) letGo();
    S = next;
    if (S.paint) handles.colors(S.paint);
    if (now) aim(now, false, { slide: o.slide || (S.solo && S.solo !== was.solo) });
    if (other) aim(other, true, o);
    aimCamera(was);
    const solo = S.solo && !S.ghost;
    floorTo = solo ? 0 : 0.6;
    shadowDue = true;
    gizmoAt();
    if (o.now || calm()) jump();
    wake();
  }
  function jump() {
    for (const st of stages()) {
      st.parts.op.set(st.parts.opTo);
      st.parts.off.set(st.parts.offTo);
      st.parts.glow.set(st.parts.glowTo);
      st.busy = true;
    }
    view.t.copy(goal.t);
    view.pan.copy(goal.pan);
    view.yaw = goal.yaw;
    view.pitch = goal.pitch;
    view.dist = 0; // worked out as it's drawn
  }

  // One step toward where everything is going. True while it isn't there yet.
  function glide(st, k) {
    const { op, opTo, off, offTo, glow, glowTo } = st.parts;
    const eps = st.robot.span * 0.0004;
    let busy = false;
    for (let i = 0; i < op.length; i++) {
      const d = opTo[i] - op[i];
      if (d) {
        if (Math.abs(d) < 0.006) op[i] = opTo[i];
        else ((op[i] += d * k), (busy = true));
      }
      const g = glowTo[i] - glow[i];
      if (g) {
        if (Math.abs(g) < 0.01) glow[i] = glowTo[i];
        else ((glow[i] += g * k * 0.42), (busy = true));
      }
    }
    for (let i = 0; i < off.length; i++) {
      const d = offTo[i] - off[i];
      if (!d) continue;
      if (Math.abs(d) < eps) off[i] = offTo[i];
      else ((off[i] += d * k), (busy = true));
    }
    return busy;
  }
  // The table, and only the stretch of triangles that has something to show.
  function write(st) {
    const { robot, parts } = st;
    const t = robot.table.image.data;
    const lo = robot.packs.map(() => Infinity);
    const hi = robot.packs.map(() => 0);
    let faint = false;
    let solid = false;
    for (let i = 0; i < robot.atoms.length; i++) {
      const a = robot.atoms[i];
      const at = i * TEXELS * 4;
      const m = i * 12;
      for (let r = 0; r < 3; r++) {
        t[at + r * 4] = parts.move[m + r * 4];
        t[at + r * 4 + 1] = parts.move[m + r * 4 + 1];
        t[at + r * 4 + 2] = parts.move[m + r * 4 + 2];
        t[at + r * 4 + 3] = parts.move[m + r * 4 + 3] + parts.off[i * 3 + r];
      }
      const op = parts.op[i];
      t[at + 12] = op;
      t[at + 13] = parts.tint[i];
      t[at + 14] = parts.glow[i];
      if (op < 0.01) continue;
      if (op < 0.995 || a.glass) faint = true;
      if (op >= 0.995) solid = true;
      lo[a.pack] = Math.min(lo[a.pack], a.i0);
      hi[a.pack] = Math.max(hi[a.pack], a.i1);
    }
    robot.table.needsUpdate = true;
    robot.packs.forEach((p, i) => {
      const any = hi[i] > lo[i];
      p.geometry.setDrawRange(any ? lo[i] : 0, any ? hi[i] - lo[i] : 0);
      st.solid[i].visible = any && solid;
      st.shade[i].visible = st.glass[i].visible = any && faint;
    });
  }

  /* ---------- drawing ---------- */
  const heavy = () => stages().reduce((n, s) => n + s.robot.triangles, 0) > HEAVY;
  const radiusNow = () => {
    const r = Math.max(...stages().map((s) => s.robot.radius), 0.01);
    return r * (1 + 1.6 * (S.explode || 0));
  };
  function aimLight() {
    const r = radiusNow();
    const c = (S.which === 'old' && other ? other : now)?.robot.center || V();
    key.position.copy(c).add(V(0.38, 1.0, -0.62).multiplyScalar(r * 3));
    key.target.position.copy(c);
    rim.position.copy(c).add(V(-0.5, 0.35, 0.75).multiplyScalar(r * 3));
    rim.target.position.copy(c);
    Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: r * 0.5, far: r * 6 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = r * 0.0026;
    key.target.updateMatrixWorld();
    rim.target.updateMatrixWorld();
  }
  // w, h: the piece of the page this picture gets; p: what's over its edges.
  function place3(w, h, p, dist) {
    const c = Math.cos(view.pitch);
    const t = V().copy(view.t).add(view.pan);
    const r = radiusNow() * 1.3 + view.t.distanceTo(goal.t) + view.pan.length();
    cam.near = Math.max(dist - r, dist * 0.02, 0.001);
    cam.far = dist + r * 1.6;
    cam.aspect = w / h;
    cam.position.set(t.x + Math.sin(view.yaw) * dist * c, t.y + Math.sin(view.pitch) * dist, t.z + Math.cos(view.yaw) * dist * c);
    cam.lookAt(t);
    cam.setViewOffset(w, h, ((p.r || 0) - (p.l || 0)) / 2, ((p.b || 0) - (p.t || 0)) / 2, w, h);
    cam.updateMatrixWorld();
  }
  const both = () => S.which === 'both' && now && other;
  // Where each picture is on the canvas: { st, x, w }, left to right.
  function panes() {
    if (!both()) return [{ st: S.which === 'old' && other ? other : now, x: 0, w: W, pad }];
    const w = Math.floor((W - (pad.r || 0)) / 2);
    const p = { t: pad.t, b: pad.b, r: 0, l: 0 };
    return [{ st: other, x: 0, w, pad: p }, { st: now, x: w, w, pad: p }];
  }
  // The room there is for the robot, in pixels.
  function roomNow() {
    const [p] = panes();
    return { uw: Math.max(70, p.w - (p.pad.r || 0) - (p.pad.l || 0)), uh: Math.max(70, H - (p.pad.b || 0) - (p.pad.t || 0)) };
  }
  function distNow() {
    const { uw, uh } = roomNow();
    const full = S.solo && !S.ghost;
    return ((goal.r / Math.sin(HALF)) * (H / Math.min(uh, uw * (full ? 0.94 : 0.98)))) / goal.zoom;
  }
  function paint() {
    const list = panes();
    const show1 = (st) => {
      for (const s of stages()) s.group.visible = s === st;
      if (!st) return;
      const { robot } = st;
      if (both()) floor.visible = false; // (it would stop short at the middle)
      floor.position.set(robot.center.x, robot.box.min.y - robot.span * 0.004, robot.center.z);
      floor.scale.setScalar(Math.max(robot.size.x, robot.size.z) * 2);
    };
    gl.setScissorTest(false);
    gl.setViewport(0, 0, W, H);
    gl.clear();
    // Shadows cost as much as the robot itself, so they're worked out again only
    // when something moved (and for a heavy one, once it's done moving).
    gl.shadowMap.needsUpdate = false;
    for (const s of stages()) for (const m of [...s.solid, ...s.glass]) m.receiveShadow = !both();
    if (shadowDue && !both() && !(heavy() && moving)) {
      aimLight();
      gl.shadowMap.needsUpdate = true;
      shadowDue = false;
    }
    const split = list.length > 1;
    gl.setScissorTest(split);
    for (const p of list) {
      if (!p.st) continue;
      show1(p.st);
      gizmoHelper.visible = !!gizmo.object && p.st === now;
      place3(p.w, H, p.pad, view.dist);
      if (split) gl.setScissor(p.x, 0, p.w, H);
      gl.setViewport(p.x, 0, p.w, H);
      gl.render(scene, cam);
      p.seen = cam.matrixWorldInverse.clone().premultiply(cam.projectionMatrix);
    }
    drawn = list;
    frames++;
  }
  let drawn = [];
  let moving = false;

  function setSharp(k) {
    const r = sharp * k;
    if (Math.abs(gl.getPixelRatio() - r) < 0.01) return;
    gl.setPixelRatio(r);
  }
  // Something wrong in the drawing: the page says so (and the rest of the app
  // never notices).
  function loop(t) {
    raf = 0;
    if (gone || lost) return;
    try {
      step(t);
    } catch (e) {
      broke = true;
      onTrouble?.(e);
    }
  }
  function step(t) {
    const gap = t - last;
    const dt = Math.min(0.05, gap / 1000);
    last = t;
    const still = calm();
    const k = still ? 1 : 1 - Math.exp(-dt * 9);
    const kv = still ? 1 : 1 - Math.exp(-dt * 13);
    let busy = false;
    for (const st of stages()) {
      if (!st.busy) continue;
      const more = glide(st, k);
      write(st);
      st.busy = more;
      busy = busy || more;
      shadowDue = true;
    }
    floor.material.opacity += (floorTo - floor.material.opacity) * k;
    if (Math.abs(floorTo - floor.material.opacity) < 0.01) floor.material.opacity = floorTo;
    else busy = true;
    floor.visible = floor.material.opacity > 0.01 && !!now;
    const dist = distNow();
    if (!view.dist) view.dist = dist;
    for (const [a, b, e] of [
      ['yaw', goal.yaw, 0.0006],
      ['pitch', goal.pitch, 0.0006],
      ['dist', dist, dist * 0.0006],
    ]) {
      view[a] += (b - view[a]) * kv;
      if (Math.abs(b - view[a]) < e) view[a] = b;
      else busy = true;
    }
    for (const a of ['t', 'pan']) {
      view[a].lerp(goal[a], a === 't' ? k : kv);
      if (view[a].distanceTo(goal[a]) < goal.r * 0.0008) view[a].copy(goal[a]);
      else busy = true;
    }
    moving = busy || P.size > 0;
    // Too slow to feel right: a little less sharp until it stops.
    if (moving && gap > 0 && gap < 400) {
      slow = slow * 0.8 + gap * 0.2;
      if (slow > 30 && rough > 0.5) {
        rough = Math.max(0.5, rough - 0.12);
        slow = 20;
      }
    }
    setSharp(moving ? rough : 1);
    paint();
    onFrame?.();
    // (A finger resting on it: nothing to draw until it moves.)
    if (busy) raf = requestAnimationFrame(loop);
  }

  /* ---------- picking ---------- */
  const ray = new THREE.Ray();
  const local = new THREE.Ray();
  const inv = new THREE.Matrix4();
  const m4 = new THREE.Matrix4();
  const nose = new THREE.Vector2();
  const A = V();
  const B = V();
  const C = V();
  const hitAt = V();
  function paneAt(x) {
    return drawn.find((p) => x >= p.x && x < p.x + p.w) || drawn[0];
  }
  function cast(x, y) {
    const pane = paneAt(x);
    if (!pane?.st) return null;
    place3(pane.w, H, pane.pad, view.dist);
    nose.set(((x - pane.x) / pane.w) * 2 - 1, -(y / H) * 2 + 1);
    ray.origin.setFromMatrixPosition(cam.matrixWorld);
    ray.direction.set(nose.x, nose.y, 0.5).unproject(cam).sub(ray.origin).normalize();
    const { robot, parts } = pane.st;
    let best = null;
    let far = Infinity;
    for (let i = 0; i < robot.atoms.length; i++) {
      if (parts.op[i] < 0.5) continue;
      const a = robot.atoms[i];
      const o = i * 12;
      const mv = parts.move;
      m4.set(mv[o], mv[o + 1], mv[o + 2], mv[o + 3] + parts.off[i * 3], mv[o + 4], mv[o + 5], mv[o + 6], mv[o + 7] + parts.off[i * 3 + 1], mv[o + 8], mv[o + 9], mv[o + 10], mv[o + 11] + parts.off[i * 3 + 2], 0, 0, 0, 1);
      local.copy(ray).applyMatrix4(inv.copy(m4).invert());
      const at = local.intersectBox(a.box, hitAt);
      if (!at) continue;
      const inside = a.box.containsPoint(local.origin);
      if (!inside && at.distanceTo(local.origin) > far) continue;
      const g = robot.packs[a.pack].geometry;
      const pos = g.attributes.position.array;
      const idx = g.index.array;
      for (let q = a.i0; q < a.i1; q += 3) {
        A.fromArray(pos, idx[q] * 3);
        B.fromArray(pos, idx[q + 1] * 3);
        C.fromArray(pos, idx[q + 2] * 3);
        if (!local.intersectTriangle(A, B, C, false, hitAt)) continue;
        const d = hitAt.distanceTo(local.origin);
        if (d >= far) continue;
        far = d;
        best = { i, baked: hitAt.clone(), point: hitAt.clone().applyMatrix4(m4) };
      }
    }
    if (!best) return null;
    let node = robot.atoms[best.i].node;
    while (node.face && node.parent) node = robot.nodes.get(node.parent);
    return { ...best, key: node.key, old: pane.st === other, far };
  }
  // Right on it, or (a thin part, a thick finger) the nearest thing around it.
  function pick(x, y, around = 0) {
    const hit = cast(x, y);
    if (hit || !around) return hit;
    for (const r of [around * 0.5, around]) {
      let best = null;
      for (let k = 0; k < 8; k++) {
        const h = cast(x + Math.cos((k * Math.PI) / 4) * r, y + Math.sin((k * Math.PI) / 4) * r);
        if (h && (!best || h.far < best.far)) best = h;
      }
      if (best) return best;
    }
    return null;
  }
  // A spot on a piece, as its own group measures it (robotPins.point).
  function spotOf(key, hit) {
    const node = byKey(key);
    if (!node) return [0, 0, 0];
    node.object.updateWorldMatrix(true, false);
    // (Found pulled apart: back to where it belongs first.)
    const p = hit ? hit.point.clone().sub(V().fromArray(now.parts.off, hit.i * 3)) : node.center.clone().applyMatrix4(moveOf(node));
    return node.object.worldToLocal(p).toArray().map((v) => Math.round(v * 1e5) / 1e5);
  }
  const moveOf = (node) => {
    const mv = now.parts.move;
    const o = node.start * 12;
    return new THREE.Matrix4().set(mv[o], mv[o + 1], mv[o + 2], mv[o + 3], mv[o + 4], mv[o + 5], mv[o + 6], mv[o + 7], mv[o + 8], mv[o + 9], mv[o + 10], mv[o + 11], 0, 0, 0, 1);
  };
  const spot = V();
  const spotAt = V();
  // Where that spot is on the page now, in pixels. on: it's on the screen.
  function at(key, point) {
    const pane = drawn.find((p) => p.st === now);
    const node = byKey(key);
    if (!pane || !node || node.end <= node.start) return { x: 0, y: 0, on: false };
    if (point) {
      node.object.updateWorldMatrix(true, false);
      node.object.localToWorld(spot.fromArray(point));
    } else spot.copy(node.center).applyMatrix4(moveOf(node));
    const i = node.start * 3;
    spot.add(A.fromArray(now.parts.off, i));
    spotAt.copy(spot);
    spot.applyMatrix4(pane.seen);
    const seen = now.parts.op[node.start] > 0.5 && spot.z < 1;
    return { x: pane.x + (spot.x / 2 + 0.5) * pane.w, y: (0.5 - spot.y / 2) * H, on: seen };
  }

  // Something else on the robot is in front of that spot.
  function blocked(key, point) {
    const p = at(key, point);
    if (!p.on) return false;
    const where = spotAt.clone();
    const hit = cast(p.x, p.y);
    if (!hit || isIn(now.robot.nodes, hit.key, key)) return false;
    return hit.far < where.distanceTo(cam.position) - now.robot.span * 0.02;
  }

  /* ---------- the handles for moving a part ---------- */
  const gizmo = new TransformControls(cam, canvas);
  const gizmoHelper = gizmo.getHelper();
  const grab = new THREE.Object3D(); // stands in the middle of the part, straight up
  scene.add(grab, gizmoHelper);
  const handles = dressHandles(gizmo);
  let held = null; // the part, and where it was when the handle was taken
  const startMat = new THREE.Matrix4();
  const localOf = (node) => ({ p: node.object.position.toArray(), q: node.object.quaternion.toArray() });
  const isHome = (node) => node.object.position.distanceTo(node.home.p) < 1e-5 && node.object.quaternion.angleTo(node.home.q) < 1e-4;
  function gizmoAt() {
    const node = S.handles && S.lit && byKey(S.lit);
    gizmo.enabled = !!node;
    if (!node || node.end <= node.start) {
      held = null;
      gizmo.detach();
      return;
    }
    if (gizmo.dragging) return;
    grab.position.copy(node.center).applyMatrix4(moveOf(node));
    grab.quaternion.identity();
    grab.updateMatrixWorld();
    held = node;
    gizmo.setMode(S.handles === 'turn' ? 'rotate' : 'translate');
    gizmo.attach(grab);
  }
  // The finger went away without letting go (a call, the phone's own swipe):
  // the part stays where it is, like any other move.
  function letGo() {
    if (!gizmo.dragging) return;
    canvas.removeEventListener('pointermove', gizmo._onPointerMove);
    gizmo.pointerUp(null);
  }
  // Give a part a new place on the robot, whatever group it's in.
  function setWorld(node, mat) {
    const up = node.object.parent;
    up.updateWorldMatrix(true, false);
    const l = new THREE.Matrix4().copy(up.matrixWorld).invert().multiply(mat);
    // A mirrored part stays mirrored the way it was: three.js would take any
    // mirroring for one from left to right.
    const e = l.elements;
    ['x', 'y', 'z'].forEach((a, i) => {
      const size = Math.hypot(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]) * (node.object.scale[a] < 0 ? -1 : 1);
      if (size) for (let k = 0; k < 3; k++) e[i * 4 + k] /= size;
    });
    node.object.position.setFromMatrixPosition(l);
    node.object.quaternion.setFromRotationMatrix(l).normalize();
    now.settleNode(node);
    now.busy = true;
    shadowDue = true;
    wake();
  }
  let worldWas = new THREE.Matrix4();
  gizmo.addEventListener('dragging-changed', (e) => {
    if (!held) return;
    if (e.value) {
      held.object.updateWorldMatrix(true, false);
      worldWas = held.object.matrixWorld.clone();
      startMat.copy(grab.matrixWorld);
    } else {
      onMove?.(held.key, isHome(held) ? null : localOf(held));
      gizmoAt();
    }
    wake();
  });
  gizmo.addEventListener('objectChange', () => {
    if (!held || !gizmo.dragging) return;
    grab.updateMatrixWorld();
    setWorld(held, grab.matrixWorld.clone().multiply(startMat.clone().invert()).multiply(worldWas));
  });
  gizmo.addEventListener('change', wake);
  // The buttons: along the robot's own ways, by inches or degrees, about the
  // part's middle.
  function nudge(key, { move, turn }) {
    const node = byKey(key);
    if (!node) return;
    node.object.updateWorldMatrix(true, false);
    const c = node.center.clone().applyMatrix4(moveOf(node));
    const by = new THREE.Matrix4();
    if (move) by.makeTranslation(...move.map((v) => v * 0.0254));
    if (turn) {
      by.makeRotationFromEuler(new THREE.Euler(...turn.map((v) => (v * Math.PI) / 180)));
      by.premultiply(m4.makeTranslation(c.x, c.y, c.z)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    }
    setWorld(node, by.multiply(node.object.matrixWorld));
    gizmoAt();
    onMove?.(key, isHome(node) ? null : localOf(node));
  }
  // Put every part where `moves` says (and the rest where they belong).
  function setMoves(moves = {}) {
    if (!now) return;
    for (const node of now.robot.order) {
      const t = own(moves, node.key);
      if (t) {
        node.object.position.fromArray(t.p);
        node.object.quaternion.fromArray(t.q);
      } else {
        node.object.position.copy(node.home.p);
        node.object.quaternion.copy(node.home.q);
      }
    }
    for (const node of now.robot.order) if (!node.parent) now.settleNode(node);
    now.busy = true;
    shadowDue = true;
    gizmoAt();
    wake();
  }

  /* ---------- fingers and the mouse ---------- */
  const P = new Map();
  let went = 0;
  let gapWas = 0;
  let mid = null;
  let startedAt = 0;
  const posOf = (e) => {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  const perPixel = () => (2 * view.dist * Math.tan(HALF)) / H;
  const right = V();
  const up = V();
  function pan(dx, dy) {
    const s = perPixel();
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    goal.pan.addScaledVector(right, -dx * s).addScaledVector(up, dy * s);
    const max = radiusNow() * 1.2;
    if (goal.pan.length() > max) goal.pan.setLength(max);
    wake();
  }
  // Zoom toward a spot on the page, so what's under your fingers stays there.
  function zoom(k, x, y) {
    const z = Math.max(0.5, Math.min(14, goal.zoom * k));
    const real = z / goal.zoom;
    goal.zoom = z;
    if (x !== undefined && real !== 1) {
      const pane = paneAt(x);
      if (pane) {
        const cx = pane.x + (pane.pad.l || 0) + (pane.w - (pane.pad.r || 0) - (pane.pad.l || 0)) / 2;
        const cy = (pane.pad.t || 0) + (H - (pane.pad.b || 0) - (pane.pad.t || 0)) / 2;
        const f = 1 - 1 / real;
        pan(-(x - cx) * f, -(y - cy) * f);
      }
    }
    wake();
  }
  function turnBy(dx, dy) {
    goal.yaw += dx;
    goal.pitch = Math.max(-1.5, Math.min(1.53, goal.pitch + dy));
    wake();
  }
  const twoOf = () => {
    const [a, b] = [...P.values()];
    return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
  };
  const down = (e) => {
    if (gizmo.dragging) return;
    canvas.setPointerCapture?.(e.pointerId);
    P.set(e.pointerId, posOf(e));
    if (P.size === 1) {
      went = 0;
      startedAt = e.timeStamp; // the finger’s own time: a busy phone can hear of it late
    } else {
      went = 99;
      const two = twoOf();
      gapWas = two.gap;
      mid = two;
    }
  };
  const move = (e) => {
    const p = P.get(e.pointerId);
    if (!p) return;
    const q = posOf(e);
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    P.set(e.pointerId, q);
    if (P.size === 1) {
      went += Math.abs(dx) + Math.abs(dy);
      if (went < 8) return;
      if (e.buttons & 2 || e.buttons & 4 || (e.shiftKey && e.pointerType === 'mouse')) pan(dx, dy);
      else turnBy(-dx * 0.0085, dy * 0.0075);
    } else if (P.size === 2) {
      const two = twoOf();
      if (two.gap > 8 && gapWas > 8) zoom(two.gap / gapWas, two.x, two.y);
      pan(two.x - mid.x, two.y - mid.y);
      gapWas = two.gap;
      mid = two;
    }
  };
  const upAs = (tap) => (e) => {
    if (!tap) letGo();
    if (!P.delete(e.pointerId)) return;
    if (tap && !P.size && went < 8 && e.button === 0 && e.timeStamp - startedAt < 900) {
      const [x, y] = posOf(e);
      onTap?.(pick(x, y, e.pointerType === 'mouse' ? 0 : 14), [x, y]);
    }
    // Sharp again once it's let go.
    if (!P.size) wake();
    else {
      const [a] = P.values();
      mid = { x: a[0], y: a[1] };
      went = 99;
    }
  };
  const upTap = upAs(true);
  const upNo = upAs(false);
  const wheel = (e) => {
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoom(Math.exp(-Math.max(-120, Math.min(120, d)) * (e.ctrlKey ? 0.01 : 0.0016)), ...posOf(e));
  };
  // Turning the robot from the edge of the phone isn't a swipe back, and the
  // page doesn't rubber-band under it.
  const hold = (e) => e.cancelable && e.preventDefault();
  const noMenu = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', upTap);
  canvas.addEventListener('pointercancel', upNo);
  canvas.addEventListener('lostpointercapture', upNo);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('touchstart', hold, { passive: false });
  canvas.addEventListener('touchmove', hold, { passive: false });
  canvas.addEventListener('contextmenu', noMenu);

  /* ---------- the phone takes the picture away ---------- */
  const onGone = (e) => {
    e.preventDefault();
    letGo();
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    onLost?.();
  };
  const onAgain = () => {
    lost = false;
    light();
    shadowDue = true;
    for (const st of stages()) {
      st.robot.table.needsUpdate = true;
      st.busy = true;
    }
    wake();
    onBack?.();
  };
  canvas.addEventListener('webglcontextlost', onGone);
  canvas.addEventListener('webglcontextrestored', onAgain);

  function drop(st) {
    if (!st) return;
    scene.remove(st.group);
    for (const m of st.mats) m.dispose();
    st.group.clear();
    // The picture's own copy of it goes; the robot itself is the page's to let go.
    for (const p of st.robot.packs) (p.geometry.dispose(), p.map?.dispose());
    st.robot.table.dispose();
  }

  const api = {
    // The version on the stage. keep: turned the way it is now.
    setRobot(robot, { keep = false } = {}) {
      if (now?.robot === robot) return;
      held = null;
      letGo();
      gizmo.detach();
      drop(now);
      now = robot ? place(robot) : null;
      if (now) scene.add(now.group);
      if (!keep) Object.assign(goal, { yaw: VIEWS.home.yaw, pitch: VIEWS.home.pitch, zoom: 1 });
      goal.pan.set(0, 0, 0);
      rough = 1;
      show(S, { now: true });
    },
    setOther(robot) {
      if (other?.robot === robot) return;
      drop(other);
      other = robot ? place(robot) : null;
      if (other) scene.add(other.group);
      show(S, { now: true });
    },
    show,
    view(name) {
      const v = VIEWS[name] || VIEWS.home;
      goal.yaw = near(v.yaw, view.yaw);
      goal.pitch = v.pitch;
      goal.zoom = 1;
      goal.pan.set(0, 0, 0);
      frame();
      wake();
    },
    // Turn to face a spot (or the way a suggestion was made from).
    face(key, point, angle) {
      const node = byKey(key) || byKey(key, other);
      if (!node) return;
      let yaw;
      let pitch;
      if (Array.isArray(angle) && angle.every(Number.isFinite)) [yaw, pitch] = angle;
      else {
        const p = point ? node.object.localToWorld(spot.fromArray(point)).clone() : node.center.clone();
        const d = p.sub((byKey(key) ? now : other).robot.center);
        yaw = Math.atan2(d.x, d.z) + 0.35;
        pitch = Math.max(0.12, Math.min(1.1, Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0.7 + 0.2));
      }
      goal.yaw = near(yaw, view.yaw);
      goal.pitch = pitch;
      goal.zoom = 1;
      goal.pan.set(0, 0, 0);
      frame();
      wake();
    },
    // Where a piece is, all of it, and where the robot is in the picture
    // (scripts/check-robot.mjs).
    boxOf(key) {
      const node = byKey(key);
      const b = new THREE.Box3();
      for (let i = node.start; i < node.end; i++) b.union(now.robot.atoms[i].box.clone().applyMatrix4(moveOf(node)));
      return [...b.min.toArray(), ...b.max.toArray()];
    },
    extent() {
      const pane = drawn.find((p) => p.st === now);
      const e = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
      for (const a of now.robot.atoms)
        for (let i = 0; i < 8; i++) {
          const p = V(i & 1 ? a.box.max.x : a.box.min.x, i & 2 ? a.box.max.y : a.box.min.y, i & 4 ? a.box.max.z : a.box.min.z).applyMatrix4(pane.seen);
          const [x, y] = [pane.x + (p.x / 2 + 0.5) * pane.w, (0.5 - p.y / 2) * H];
          Object.assign(e, { l: Math.min(e.l, x), r: Math.max(e.r, x), t: Math.min(e.t, y), b: Math.max(e.b, y) });
        }
      return e;
    },
    angle: () => [goal.yaw, goal.pitch].map((v) => Math.round(v * 1000) / 1000),
    turn: turnBy,
    zoom,
    nudge,
    letGo,
    holding: () => !!gizmo.dragging,
    setMoves,
    size(w, h, p) {
      pad = { t: 0, b: 0, r: 0, l: 0, ...p };
      if (w !== W || h !== H) {
        W = Math.max(1, w);
        H = Math.max(1, h);
        sharp = Math.min(devicePixelRatio || 1, heavy() ? 2 : 2.5, Math.max(1, Math.sqrt(3.4e6 / (W * H))));
        gl.setPixelRatio(sharp);
        gl.setSize(W, H, false);
      }
      const { uw, uh } = roomNow();
      handles.fit(Math.max(96, Math.min(165, Math.min(uw, uh) * 0.36)), H);
      frame();
      wake();
    },
    at,
    blocked,
    spotOf,
    pick,
    hasPart: (k) => !!byKey(k),
    // The picture as it is now, without what the page has over it.
    picture(w = 900, h = 690) {
      // Drawn at its own size, however little room the page has for the robot.
      const was = [W, H, pad, gl.getPixelRatio()];
      const at2 = (w2, h2, p2, k) => {
        W = w2;
        H = h2;
        pad = p2;
        gl.setPixelRatio(k);
        gl.setSize(W, H, false);
        view.dist = distNow();
        paint();
      };
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      try {
        at2(w, h, { t: 0, r: 0, b: 0, l: 0 }, 1);
        c.getContext('2d').drawImage(canvas, 0, 0, w, h);
      } finally {
        at2(...was);
      }
      return c;
    },
    // Everything where it's going, now.
    settle() {
      jump();
      for (const st of stages()) (write(st), (st.busy = false));
      view.dist = distNow();
      shadowDue = true;
      floor.material.opacity = floorTo;
      floor.visible = floorTo > 0.01 && !!now;
      setSharp(1);
      paint();
      wake();
    },
    // For the checks: how much it has drawn, and what the graphics card holds.
    stats: () => ({ frames, calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, sharp: gl.getPixelRatio(), drawing: !!raf, goal: { yaw: goal.yaw, pitch: goal.pitch, zoom: goal.zoom, pan: goal.pan.toArray() } }),
    op: (k) => (byKey(k) ? now.parts.op[byKey(k).start] : 0),
    place: (k) => (byKey(k) ? byKey(k).center.clone().applyMatrix4(moveOf(byKey(k))).toArray() : null),
    handleAt() {
      // A spot on the handle pointing up, for the checks.
      if (!gizmo.object) return null;
      const pane = drawn.find((p) => p.st === now);
      const s = gizmoHelper.children[0]?.worldPosition;
      if (!pane) return null;
      const f = (2 * grab.position.distanceTo(cam.position) * Math.tan(HALF) * handles.unit) / H;
      const q = (s || grab.position).clone().add(V(0, f * 0.42, 0)).applyMatrix4(pane.seen);
      return { x: pane.x + (q.x / 2 + 0.5) * pane.w, y: (0.5 - q.y / 2) * H };
    },
    get dragging() {
      return gizmo.dragging;
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      for (const [t, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', upTap], ['pointercancel', upNo], ['lostpointercapture', upNo], ['wheel', wheel], ['touchstart', hold], ['touchmove', hold], ['contextmenu', noMenu], ['webglcontextlost', onGone], ['webglcontextrestored', onAgain]]) canvas.removeEventListener(t, f);
      gizmo.detach();
      gizmo.dispose();
      drop(now);
      drop(other);
      room?.dispose();
      key.shadow.dispose?.();
      floor.geometry.dispose();
      floor.material.map.dispose();
      floor.material.dispose();
      gl.dispose();
      // Phones allow only a few of these at once: hand it back now, not
      // whenever the browser gets to it.
      gl.forceContextLoss();
      // Nothing of the robot stays, even if something still holds this.
      now = other = held = room = goal.whole = mid = null;
      onTap = onFrame = onMove = onLost = onBack = onTrouble = null;
      drawn = [];
      S = {};
      P.clear();
      scene.environment = null;
      scene.clear();
    },
  };
  return api;
}
