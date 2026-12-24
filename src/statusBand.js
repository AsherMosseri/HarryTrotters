// The status-bar strip's color (.status-bar-band, index.html). iPadOS takes a
// solid color from that strip to fill the status bar of a Home Screen app,
// and the first time the strip's color changes it blurs the top of the app
// (header, sidebar, coin pill) until the app is reopened. The strip's color
// comes from the theme (palette, tint, light or dark), and the color theme is
// only known once the app has loaded, so a themed strip used to change color a
// moment after launch.
//
// So the strip's color is fixed for the whole visit: index.html paints it,
// before the first frame, with the color saved last time for this kind of
// launch (app or demo, light or dark) and pins it with an inline style. This
// file keeps that saved color up to date: whenever the theme settles or
// changes, it reads the color the strip should have (from a hidden probe that
// the same CSS rules color) and saves it for next time. The live strip is never
// touched here. A theme change shows on the strip from the next launch.
//
// The header (and the other things touching the strip: the iPad sidebar's top,
// the top of full-screen pop-ups, a pet game's top) is colored with the same
// pinned color (--band, set by index.html), so after a theme change the top
// still lines up with the strip until the next launch, and the new theme shows
// on the page below it. If the pinned color would make the header's text hard
// to read (light/dark switched during the visit), the top takes the new color
// at once instead: the strip is only 11px, the header's text matters more.
// data-band-old marks the in-between time, for a note in Appearance.
//
// The key is status-band2: the colors saved under status-band: were the
// gray-navy wash the top had before (shell.css), so a first launch after the
// change doesn't pin that gray for a whole visit.

import { contrast } from './themeMath.js';

const keyFor = () => {
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme');
  const dark = theme ? theme === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return `status-band2:${root.hasAttribute('data-demo') ? 'demo' : 'app'}:${dark ? 'dark' : 'light'}`;
};

// A computed color ('rgb(…)', or 'color(srgb …)' for a color-mix) → [r, g, b],
// or null if it can't be read or isn't solid.
const rgb = (css) => {
  const m = /^(rgba?|color)\(\s*(?:srgb\s+)?([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?/.exec(css || '');
  if (!m) return null;
  const a = m[5] === undefined ? 1 : m[5].endsWith('%') ? parseFloat(m[5]) / 100 : Number(m[5]);
  if (a < 0.99) return null;
  const scale = m[1] === 'color' ? 255 : 1;
  return [m[2], m[3], m[4]].map((v) => Math.round(Number(v) * scale));
};

export function installStatusBand() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const band = document.querySelector('.status-bar-band');
  const pinned = band?.style.backgroundColor || '';
  const probe = document.createElement('div');
  probe.className = 'status-band-probe';
  probe.setAttribute('aria-hidden', 'true');
  // The header's text color, to check the pinned color still reads under it.
  const ink = document.createElement('div');
  ink.className = 'status-band-ink';
  ink.setAttribute('aria-hidden', 'true');
  document.body.append(probe, ink);
  let timer = 0;
  const settle = () => {
    const live = getComputedStyle(probe).backgroundColor;
    try {
      // Saved as plain rgb() where it can be (a color-mix reads as 'color(srgb …)'),
      // which the theme-color meta tag (index.html) takes everywhere too.
      const solid = rgb(live);
      if (live && live !== 'rgba(0, 0, 0, 0)' && live !== 'transparent') localStorage.setItem(keyFor(), solid ? `rgb(${solid.join(', ')})` : live);
    } catch {
      // Private mode or storage full: the strip just keeps its CSS color.
    }
    if (!pinned) return;
    const p = rgb(pinned);
    const t = rgb(getComputedStyle(ink).color);
    const readable = !p || !t || contrast(p, t) >= 4.5;
    if (readable && root.style.getPropertyValue('--band') !== pinned) root.style.setProperty('--band', pinned);
    if (!readable && root.style.getPropertyValue('--band')) root.style.removeProperty('--band');
    const old = readable && !!rgb(live) && rgb(live).join() !== p?.join();
    if (old !== root.hasAttribute('data-band-old')) root.toggleAttribute('data-band-old', old);
  };
  const save = () => {
    clearTimeout(timer);
    // After the theme has settled (attributes and custom colors land in a burst).
    timer = setTimeout(settle, 800);
  };
  new MutationObserver(save).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette', 'data-demo', 'style'] });
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', save);
  save();
}
