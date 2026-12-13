// Readable color themes (Appearance → Color theme). A theme tints the page
// with its colors, and its accent colors buttons, links and the open tab. Some
// mixes left text hard to read (a strong tint under dark text, a light accent
// under white button text), so the colors each light/dark look uses are worked
// out here: the strength is capped where text would get hard to read, the gray
// secondary text darkens (or lightens) just enough, and the accent shifts just
// enough. Everything meets WCAG AA (4.5:1) for text; body text keeps 7:1.
// Plain JS (no DOM) so scripts/test-theme-math.mjs can check it.

// The page colors of the team look (shell.css, "Team look"). Keep in sync.
export const SCHEMES = {
  light: { bg: '#f2f4f8', surface: '#ffffff', surface2: '#edf0f5', text: '#0e1a2e', muted: '#5d6879' },
  dark: { bg: '#0a111d', surface: '#101a2a', surface2: '#162236', text: '#e7edf6', muted: '#91a0b6' },
};
const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];
const TEXT_MIN = 7;
const AA = 4.55; // a hair over 4.5:1, so rounding to a hex color never dips under

// '#abc', '#aabbcc' or 'rgb(…)' → [r, g, b]; anything else → null.
export function parseColor(c) {
  if (typeof c !== 'string') return null;
  const s = c.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return [...m[1]].map((h) => parseInt(h + h, 16));
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s);
  if (m) return [m[1], m[2], m[3]].map((v) => Math.max(0, Math.min(255, Math.round(Number(v)))));
  return null;
}
export const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
// color-mix(in srgb, a p, b): p of a (0–1), the rest b.
export const mix = (a, b, p) => a.map((v, i) => v * p + b[i] * (1 - p));

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const worst = (c, list) => Math.min(...list.map((x) => contrast(c, x)));

// The page colors a theme makes at a strength (0–100).
export const pageColors = (colors, tint, bg) => colors.map((c) => mix(c, bg, tint / 100));

// The strongest tint (up to the chosen one) that keeps body text at 7:1.
export function readableTint(colors, tint, scheme) {
  const s = SCHEMES[scheme];
  const bg = parseColor(s.bg);
  const text = parseColor(s.text);
  let t = Math.max(0, Math.min(100, Math.round(Number(tint) || 0)));
  while (t > 0 && worst(text, pageColors(colors, t, bg)) < TEXT_MIN) t--;
  return t;
}

// Move `from` toward `to` in small steps until ok(color) (or all the way).
function shift(from, to, ok) {
  for (let k = 0; k <= 1.0001; k += 0.02) {
    const c = mix(to, from, k);
    if (ok(c)) return c;
  }
  return to;
}

// Everything a light or dark look needs, for a theme { accent, colors, tint }.
// Returns null when its colors can't be read (the CSS fallbacks apply then).
export function themeLook(theme, scheme) {
  const s = SCHEMES[scheme];
  const colors = (theme?.colors || []).filter(Boolean).slice(0, 3).map(parseColor);
  const accent = parseColor(theme?.accent);
  if (!s || !accent || !colors.length || colors.some((c) => !c)) return null;
  const bg = parseColor(s.bg);
  const tint = readableTint(colors, theme.tint, scheme);
  const pages = pageColors(colors, tint, bg);
  const surfaces = [parseColor(s.surface), parseColor(s.surface2), bg];
  const under = [...pages, ...surfaces];
  const muted = shift(parseColor(s.muted), parseColor(s.text), (c) => worst(c, under) >= AA);
  let link;
  let button;
  if (scheme === 'light') {
    // One accent for links on the page and behind white button text.
    link = shift(accent, BLACK, (c) => worst(c, under) >= AA && contrast(c, WHITE) >= AA);
    button = link;
  } else {
    // Dark: a light version for links, a deep one behind white button text.
    link = shift(mix(accent, WHITE, 0.62), WHITE, (c) => worst(c, under) >= AA);
    button = shift(mix(accent, BLACK, 0.85), BLACK, (c) => contrast(c, WHITE) >= AA);
  }
  // Red text (overdue, errors): the team red, darker on light pages and
  // lighter on dark ones, just enough to read (4.5:1) on the theme's pages.
  const red = scheme === 'light' ? shift(parseColor('#dc2626'), BLACK, (c) => worst(c, under) >= AA) : shift(parseColor('#f87171'), WHITE, (c) => worst(c, under) >= AA);
  return { tint, muted: toHex(muted), accent: toHex(link), button: toHex(button), danger: toHex(red) };
}
