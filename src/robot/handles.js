// The handles for moving and turning a part (viewer.js). three.js does the
// work (TransformControls); how they look and how easy they are to get hold of
// is ours: thick arrows with an edge around them, a ball in the middle to drag
// it any way, and at least 44 pixels to grab, at any size.
import * as THREE from 'three';

const AXES = ['X', 'Y', 'Z'];
// Something made along y, turned to lie along the axis.
const along = (g, axis) => (axis === 'X' ? g.rotateZ(-Math.PI / 2) : axis === 'Z' ? g.rotateX(Math.PI / 2) : g);
// An arrow at both ends, in one piece; more: a bit bigger all around.
const arrow = (more = 0) => {
  const half = [[0.03 + more, 0.47 - more], [0.088 + more * 1.7, 0.44 - more], [0, 0.64 + more * 2]];
  const side = [[0, -0.64 - more * 2], ...half.slice(0, 2).reverse().map(([x, y]) => [x, -y]), ...half];
  return new THREE.LatheGeometry(side.map(([x, y]) => new THREE.Vector2(x, y)), 20);
};
// Half a ring, the half that faces you (TransformControls turns it).
const ring = (tube, axis, all = false) => {
  const g = new THREE.TorusGeometry(0.5, tube, all ? 6 : 10, all ? 32 : 56, all ? Math.PI * 2 : Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI / 2);
  return axis === 'Y' ? g.rotateZ(-Math.PI / 2) : axis === 'Z' ? g.rotateY(Math.PI / 2) : g;
};

export function dressHandles(gizmo) {
  const { gizmo: seen, picker, helper, materialLib: paint } = gizmo._gizmo;
  const empty = (g) => {
    for (const m of [...g.children]) m.geometry.dispose();
    g.clear();
  };
  for (const g of [seen.translate, seen.rotate, picker.translate, picker.rotate, helper.translate, helper.rotate]) empty(g);
  const mat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: opacity ? THREE.FrontSide : THREE.DoubleSide });
  const edges = AXES.map(() => mat('#fff'));
  const ball = [mat('#fff'), mat('#fff')];
  const none = mat('#fff', 0);
  const put = (group, name, geometry, material, order) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    m.renderOrder = order;
    group.add(m);
  };
  AXES.forEach((a, i) => {
    const fill = paint[`${a.toLowerCase()}Axis`];
    put(seen.translate, a, along(arrow(0.014), a), edges[i], 1e6);
    put(seen.translate, a, along(arrow(), a), fill, 1e6 + 1);
    put(seen.rotate, a, ring(0.034, a), edges[i], 1e6);
    put(seen.rotate, a, ring(0.021, a), fill, 1e6 + 1);
  });
  put(seen.translate, 'XYZ', new THREE.SphereGeometry(0.089, 20, 14), ball[0], 1e6 + 2);
  put(seen.translate, 'XYZ', new THREE.SphereGeometry(0.073, 20, 14), ball[1], 1e6 + 3);

  const api = {
    unit: 0,
    // unit: how many pixels one of three.js's handle units is (an arrow is a
    // little over half of one); h: how tall the picture is.
    fit(unit, h) {
      gizmo.setSize(unit / (0.2375 * h));
      if (Math.abs(unit - api.unit) < 1) return;
      api.unit = unit;
      const r = 23 / unit;
      empty(picker.translate);
      empty(picker.rotate);
      for (const a of AXES) {
        for (const d of [1, -1]) put(picker.translate, a, along(new THREE.CylinderGeometry(r, r, 0.72 - r * 0.7, 10).translate(0, d * (0.36 + r * 0.35), 0), a), none, 0);
        put(picker.rotate, a, ring(r, a, true), none, 0);
      }
      put(picker.translate, 'XYZ', new THREE.SphereGeometry(r, 12, 8), none, 0);
    },
    colors([x, y, z, held, edge, middle]) {
      gizmo.setColors(x, y, z, held);
      for (const m of [...edges, ball[0]]) (m.color.set(edge), (m._color = m.color.clone()));
      (ball[1].color.set(middle), (ball[1]._color = ball[1].color.clone()));
    },
  };
  return api;
}
