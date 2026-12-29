// The hub picture in Learn's Wiring puzzle (4.0): its ports sit as little as
// 13 points apart on a phone, too close to tap one of. So a tap anywhere on
// the hub picks the nearest port and brings up that area's ports as full-size
// buttons under the picture, where you can change it.

// Motors and their encoders touch on the hub: one area.
const AREA = { encoder: 'motor' };
const areaOf = (kind) => AREA[kind] || kind;

// The port nearest to a point (in the hub's own units), or null when none is
// within `reach`.
export function nearestPort(ports, x, y, reach = Infinity) {
  let best = null;
  let far = reach;
  for (const p of ports) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < far) [best, far] = [p, d];
  }
  return best;
}

// Every port in the same area as `id`, one kind after the other.
export function portArea(ports, id) {
  const at = ports.find((p) => p.id === id);
  if (!at) return [];
  const area = ports.filter((p) => areaOf(p.kind) === areaOf(at.kind));
  return [...area.filter((p) => p.kind === areaOf(at.kind)), ...area.filter((p) => p.kind !== areaOf(at.kind))];
}
