// Draws fitted frost (frostFit.js) from frost.webp onto a canvas whose corner
// is the frost's corner. Once per fit, never per frame.
import { gap, ROOM, scaleOf } from '../../frostFit.js';
import { CELL } from '../../frostShape.js';

const { w: W, h: H } = CELL;
export const COLORS = {
  // White alone doesn't show on a light page: blue ice, lit from above in white.
  light: { ice: '#6f9bd1', glow: '111, 155, 209', star: '#ffffff', edge: '#4f7fbd' },
  dark: { ice: '#d6e6fa', glow: '190, 214, 245', star: '#ffffff', edge: '' },
};
const tinted = new Map();
// The picture in one color.
function sheet(img, color) {
  if (!tinted.has(color)) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    tinted.set(color, c);
  }
  return tinted.get(color);
}

export function drawFrost(g, img, plumes, { dark = false, boxes = [] } = {}) {
  const c = dark ? COLORS.dark : COLORS.light;
  const ice = sheet(img, c.ice);
  const shine = dark ? null : sheet(img, '#ffffff');
  // A breath of haze where the plumes start, inside their own reach.
  for (const p of plumes) {
    const most = Math.min(26, p.len * 0.42);
    const x = p.x + Math.cos(p.a) * most * 0.5;
    const y = p.y + Math.sin(p.a) * most * 0.5;
    const r = Math.min(most, gap(x, y, boxes) - 1);
    if (r < 3) continue;
    const h = g.createRadialGradient(x, y, 0, x, y, r);
    h.addColorStop(0, `rgba(${c.glow}, ${dark ? 0.07 : 0.08})`);
    h.addColorStop(1, `rgba(${c.glow}, 0)`);
    g.fillStyle = h;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const each = (pic, alpha, dx, dy) => {
    for (const p of plumes) {
      const { k, kh } = scaleOf(p.len);
      g.save();
      g.translate(p.x + dx, p.y + dy);
      g.rotate(p.a);
      g.globalAlpha = Math.min(1, p.alpha * alpha);
      g.drawImage(pic, 0, p.row * H, W, H, 0, (-H / 2) * kh, W * k, H * kh);
      g.restore();
    }
  };
  each(ice, 1, 0, 0);
  if (shine) each(shine, 0.55, 0.5, -0.5);
  else each(ice, 0.5, 0.3, 0.3);
  // A little sparkle: a few four-pointed glints on the thickest plumes.
  g.globalAlpha = 1;
  plumes
    .filter((p) => p.len > 24)
    .sort((a, b) => b.len - a.len)
    .slice(0, 6)
    .forEach((p, i) => {
      const at = 0.35 + ((i * 37) % 50) / 100;
      const x = p.x + Math.cos(p.a) * p.len * at;
      const y = p.y + Math.sin(p.a) * p.len * at;
      const r = Math.min(ROOM - 1.6, 1.8 + (i % 3) * 0.7);
      const star = (r, color) => {
        g.fillStyle = color;
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const q = (k * Math.PI) / 4;
          const d = k % 2 ? r * 0.2 : r;
          g[k ? 'lineTo' : 'moveTo'](x + Math.cos(q) * d, y + Math.sin(q) * d);
        }
        g.fill();
      };
      if (c.edge) star(r + 0.9, c.edge);
      star(r, c.star);
    });
}
