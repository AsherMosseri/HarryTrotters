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
// On an iPad there's an empty band between the strip and the page, though, and
// that one stays the strip's color (--strip): turned light under a status bar
// and a strip that were still dark, it was a white stripe across the top.
// data-band-old marks the in-between time, for a note in Appearance.
//
// The key is status-band2: the colors saved under status-band: were the
// gray-navy wash the top had before (shell.css), so a first launch after the
// change doesn't pin that gray for a whole visit.
//
// A first visit (nothing saved; index.html marks the strip data-first): the
// strip's color is from before the theme loaded, so nothing is pinned to it.
// The header follows the page's own top, there's no Appearance note, and the
// strip takes the theme's color once it settles, except in a Home Screen app
// (iPadOS would blur the top), where it waits for the next launch.
//
// The theme-color meta tag (Android's status bar, Safari's tab bar) follows
// the header's color whenever the theme settles or light/dark changes: that
// tag doesn't blur anything.
//
// On an iPhone with 4.0 the strip does darken while a pop-up dims the page
// (topDim.js). That's a color laid over this one, so nothing here changes.

import { contrast } from './themeMath.js';

const keyFor = () => {
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme');
  const dark = theme ? theme === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return `status-band2:${root.hasAttribute('data-demo') ? 'demo' : 'app'}:${dark ? 'dark' : 'light'}`;
};

// A computed color ('rgb(…)', or 'color(srgb …)' for a color-mix) → [r, g, b,
// alpha], or null if it can't be read.
export const readColor = (css) => {
  const m = /^(rgba?|color)\(\s*(?:srgb\s+)?([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?/.exec(css || '');
  if (!m) return null;
  const a = m[5] === undefined ? 1 : m[5].endsWith('%') ? parseFloat(m[5]) / 100 : Number(m[5]);
  const scale = m[1] === 'color' ? 255 : 1;
  return [...[m[2], m[3], m[4]].map((v) => Math.round(Number(v) * scale)), a];
};
// The same, for a solid one only: [r, g, b], or null.
const rgb = (css) => {
  const c = readColor(css);
  return c && c[3] >= 0.99 ? c.slice(0, 3) : null;
};

// The top while the strip is held to the color the app opened with (pinned); live: the theme's
// color now; ink: the text's; each [r, g, b] or null. header: what's behind words, band: the empty
// band under the strip, old: some of it waits for the next launch.
export function topColors({ pinned, live, ink }) {
  const readable = !pinned || !ink || contrast(pinned, ink) >= 4.5;
  return { header: readable ? pinned : live, band: pinned, old: !!pinned && !!live && live.join() !== pinned.join() };
}

export function installStatusBand() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const band = document.querySelector('.status-bar-band');
  const first = !!band?.hasAttribute('data-first');
  const meta = document.querySelector('meta[name=theme-color]');
  const homeScreen = !!(window.navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches);
  // A first launch from the Home Screen holds its color too (index.html), so it needs the same look after.
  const pinned = first && !homeScreen ? '' : band?.style.backgroundColor || '';
  const probe = document.createElement('div');
  probe.className = 'status-band-probe';
  probe.setAttribute('aria-hidden', 'true');
  // The header's text color, to check the pinned color still reads under it.
  const ink = document.createElement('div');
  ink.className = 'status-band-ink';
  ink.setAttribute('aria-hidden', 'true');
  document.body.append(probe, ink);
  let timer = 0;
  // While a pop-up dims the top, topDim.js has it. Taking the dim off changes
  // <html>'s style, which brings us back here.
  const setTop = (c) => root.hasAttribute('data-top-dim') || meta?.setAttribute('content', `rgb(${c.join(', ')})`);
  const settle = () => {
    const live = getComputedStyle(probe).backgroundColor;
    // Plain rgb() where it can be (a color-mix reads as 'color(srgb …)'),
    // which the theme-color meta tag takes everywhere too.
    const solid = rgb(live);
    try {
      if (live && live !== 'rgba(0, 0, 0, 0)' && live !== 'transparent') localStorage.setItem(keyFor(), solid ? `rgb(${solid.join(', ')})` : live);
    } catch {
      // Private mode or storage full: the strip just keeps its CSS color.
    }
    if (!pinned) {
      // A first visit: the strip and the browser's top come along with the theme.
      if (solid && band && !homeScreen) band.style.backgroundColor = `rgb(${solid.join(', ')})`;
      if (solid) setTop(solid);
      return;
    }
    const p = rgb(pinned);
    const { header: head, old } = topColors({ pinned: p, live: solid, ink: rgb(getComputedStyle(ink).color) });
    const readable = head === p;
    const put = (name, value) => {
      if (root.style.getPropertyValue(name) === value) return;
      if (value) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    };
    put('--band', readable ? pinned : '');
    put('--strip', readable ? '' : pinned);
    const note = old && !first;
    if (note !== root.hasAttribute('data-band-old')) root.toggleAttribute('data-band-old', note);
    // The browser's top: the header's color (the pinned one, or the new one
    // once the pinned one stopped reading).
    if (head) setTop(head);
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
