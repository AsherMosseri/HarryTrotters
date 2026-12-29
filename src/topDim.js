// 4.0, iPhone only: while a sheet or pop-up dims the page, the strip at the top
// darkens with it. An iPhone paints the area by the clock and battery in the
// color of .status-bar-band (index.html), which used to stay light over a
// dimmed page.
//
// Never on an iPad: iPadOS blurs the top of the app until it's reopened if the
// strip's color changes (statusBand.js), and there the page's own top band
// stays light with it. The strip's pinned color isn't touched: the dimmed one
// is laid over it (--top-dim, shell.css) and taken off again.

import { useEffect } from 'react';
import { readColor } from './statusBand.js';

// What the strip looks like under these pop-ups, bottom one first. base: the
// strip's own color [r, g, b]; layers: each backdrop's { color: [r, g, b, a] or
// null, image: it has a background picture or gradient }. A see-through
// backdrop darkens what's under it; a solid one fills the screen with its own
// page, whose top is the strip's color, so it starts over.
// { color, dims: which layers darken the top }, color null when none do.
export function dimmedTop(base, layers) {
  let color = base;
  let dims = [];
  layers.forEach((l, i) => {
    const a = l.color?.[3] ?? 0;
    if (l.image || a >= 0.99) {
      color = base;
      dims = [];
    } else if (a > 0) {
      color = color.map((v, k) => Math.round(l.color[k] * a + v * (1 - a)));
      dims.push(i);
    }
  });
  return { color: dims.length ? color : null, dims };
}

export const isIPhone = (ua) => /iPhone|iPod/.test(ua || '');

export function useTopDim(on) {
  useEffect(() => {
    if (!on || !isIPhone(navigator.userAgent)) return;
    const root = document.documentElement;
    const band = document.querySelector('.status-bar-band');
    const meta = document.querySelector('meta[name=theme-color]');
    const upright = window.matchMedia('(max-width: 760px)');
    if (!band) return;
    let before = null; // the theme-color tag from before, to put back
    let mine = '';
    const clear = () => {
      root.removeAttribute('data-top-dim');
      root.style.removeProperty('--top-dim');
      // Only if it's still ours: the theme may have changed it meanwhile.
      if (meta && before !== null && meta.getAttribute('content') === mine) meta.setAttribute('content', before);
      before = null;
      mine = '';
    };
    const look = () => {
      const base = readColor(band.style.backgroundColor)?.slice(0, 3);
      // Something over the whole app that says what color its top is (src/film).
      const full = document.querySelector('[data-top-color]')?.dataset.topColor;
      const backs = [...document.querySelectorAll('.panel-backdrop')];
      const layers = backs.map((el) => {
        const css = getComputedStyle(el);
        return { color: readColor(css.backgroundColor), image: css.backgroundImage !== 'none' };
      });
      const { color, dims } = base && upright.matches ? dimmedTop(base, layers) : { color: null, dims: [] };
      backs.forEach((el, i) => el.toggleAttribute('data-dims', dims.includes(i)));
      const css = full && upright.matches ? full : color && `rgb(${color.join(', ')})`;
      if (!css) return void (root.hasAttribute('data-top-dim') && clear());
      if (css === root.style.getPropertyValue('--top-dim')) return;
      root.style.setProperty('--top-dim', css);
      root.setAttribute('data-top-dim', '');
      if (!meta) return;
      if (before === null || meta.getAttribute('content') !== mine) before = meta.getAttribute('content');
      meta.setAttribute('content', css);
      mine = css;
    };
    // Pop-ups are drawn straight into <body> (common.jsx Overlay).
    const watch = new MutationObserver(look);
    watch.observe(document.body, { childList: true });
    upright.addEventListener('change', look);
    look();
    return () => {
      watch.disconnect();
      upright.removeEventListener('change', look);
      clear();
    };
  }, [on]);
}
