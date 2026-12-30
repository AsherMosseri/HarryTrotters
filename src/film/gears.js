// Real gears: every tooth is an involute of the same size (module 1), so any two
// of them roll on each other without crossing. gearPts gives one outline, in modules.
const PRESS = (25 * Math.PI) / 180, SLACK = 0.09;       // pressure angle; the hair of room between teeth
export function gearPts(n, steps = 7) {
  const rp = n / 2, rb = rp * Math.cos(PRESS), ra = rp + 1, rf = rp - 1.25, inv = (r) => { const a = Math.acos(Math.min(1, rb / r)); return Math.tan(a) - a; };
  const half = (r) => (Math.PI / 2 - SLACK * Math.PI / 2) / n + inv(rp) - inv(Math.max(r, rb)), lo = Math.max(rf, rb), out = [];
  for (let i = 0; i < n; i++) {
    const c = (i / n) * Math.PI * 2, side = []; side.push([rf, half(lo) + 0.12 / rf]);
    for (let k = 0; k <= steps; k++) { const r = lo + ((ra - lo) * k) / steps; side.push([r, half(r)]); }
    for (const [r, h] of side) out.push([Math.cos(c - h) * r, Math.sin(c - h) * r]);
    for (const [r, h] of side.reverse()) out.push([Math.cos(c + h) * r, Math.sin(c + h) * r]);
  }
  return out;
}
// How far gear b (nb teeth) is turned when gear a (na teeth) is turned by rot and b sits
// in direction dir from it: a tooth of one always meets a gap of the other.
export const meshed = (na, nb, rot, dir) => dir + Math.PI - (Math.PI - (dir - rot) * na) / nb;
