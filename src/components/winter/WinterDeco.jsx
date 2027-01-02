// Winter's world around the pages (4.0, src/winter.js), all of it lazy: people
// on 3.12 and the other looks never download it, and it starts after the page
// has shown.
//
//   the horizon   behind every page: sky, moon and stars or a pale morning,
//                 hills, pines, the cabin and the snowbot (world.js), each an
//                 image made once per size (still.js)
//   the edges     Medium and Full: snow on cards, the sidebar and the message
//                 box (edgeSnow.js)
//   the air       Full: falling snow and loose clumps (winterMotion.js), and
//                 the northern lights sway
//
// Still (Reduce Motion, Animations off, Calm chat): the horizon and the snow
// lying on things, all of it there from the start.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { aurora, groundOf, loadWorld, paintBot, paintMoon, paintPage, places } from './world.js';
import { snowEdges } from './edgeSnow.js';
import { still } from './still.js';
import { holdPictures } from './winterClock.js';
import { fall, shed } from './winterMotion.js';
import { onScrollEnd, scrollingNow } from '../../decoMotion.js';

// The page: the box that scrolls. (A phone's and a wide screen's are two different ones.)
const pageEl = () => document.querySelector('.app .app-scroll');
// Something on the page at this spot (a card, a picture, a button, words)?
const PLAIN = /^(rgba\(0, 0, 0, 0\)|transparent)$/;
const thing = (el) => el.matches('.day-sep, .new-sep, hr') || /^(IMG|SVG|CANVAS|VIDEO|BUTTON|INPUT|TEXTAREA|SELECT|A)$/i.test(el.tagName) || !PLAIN.test(getComputedStyle(el).backgroundColor) || [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
const roomFor = (r, sc) => {
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const x = r.left + (r.width * i) / 4;
    const y = r.top + (r.height * j) / 4;
    for (const el of document.elementsFromPoint(x, y)) {
      if (el === sc || !sc.contains(el)) break;
      if (thing(el)) return false;
    }
  }
  return true;
};
// The lines of words in this box with nothing but the scenery behind them.
const bareWords = (sc, box) => {
  const out = [];
  const range = document.createRange();
  const known = new Map(); // element → is the scenery right behind it?
  const bare = (el) => {
    if (!el || el === sc) return true;
    if (!known.has(el)) {
      const s = getComputedStyle(el);
      known.set(el, PLAIN.test(s.backgroundColor) && s.backgroundImage === 'none' && bare(el.parentElement));
    }
    return known.get(el);
  };
  const walk = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(), i = 0; n && i < 4000; n = walk.nextNode(), i++) {
    if (!n.data.trim()) continue;
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (!r.width || r.bottom < box.top || r.top > box.bottom || !bare(n.parentElement)) continue;
    out.push(...range.getClientRects());
  }
  return out;
};
// Fits the scenery to what a page pins to its edges. At the bottom (the
// message box, Tasks' quick add): it stands in the snow, the land comes up that
// far, so the snowbot isn't behind it. At the top, Tasks' tabs on a phone: they
// have the page's own color, and stay when it scrolls, so the sky starts below
// the place they have in the page.
const fit = (el) => {
  const sc = pageEl();
  if (!el || !sc) return;
  const pinned = sc.querySelector('.tk-qa-bar, .composer');
  el.style.setProperty('--lift', `${Math.min(90, pinned ? pinned.offsetHeight - (pinned.matches('.composer') ? 10 : 22) : 0)}px`);
  const tabs = sc.querySelector(':scope > .tk-seg-row');
  const next = tabs && getComputedStyle(tabs).position === 'sticky' && tabs.nextElementSibling;
  if (next) el.style.setProperty('--clear', `${Math.round(next.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop + 8)}px`);
  else el.style.removeProperty('--clear');
};

export default function WinterDeco({ dark, deco, moving, page }) {
  const back = useRef(null);
  const world = useRef(null);
  const lights = useRef(null);
  const moon = useRef(null);
  const bot = useRef(null);
  const air = useRef(null);
  const near = useRef(null);
  const run = useRef(null);
  const { level, edges, air: snows } = deco;
  const full = level === 'full';
  const small = level === 'subtle';

  // The horizon, as big as the page (beside the sidebar, above the tab bar).
  useEffect(() => {
    let gone = false;
    let timer = 0;
    let img = null;
    const el = back.current;
    const paint = () => {
      timer = 0;
      if (gone || !img) return;
      if (scrollingNow()) return soon(); // never in the middle of a scroll
      const r = (pageEl() || document.documentElement).getBoundingClientRect();
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      if (w < 100 || h < 100 || document.documentElement.classList.contains('kb-open')) return;
      // (On a phone the tab bar's snow lies on its see-through top: the ground goes on under it.)
      const more = w <= 760 ? 20 : 0;
      Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${w}px`, height: `${h + more}px` });
      el.style.setProperty('--more', `${more}px`);
      fit(el);
      run.current?.place();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.style.setProperty('--ground', groundOf(dark));
      el.style.setProperty('--mist', dark ? '14 29 62' : '240 241 249');
      const at = places(w, h, small);
      el.style.setProperty('--land', `${at.land + more}px`);
      const mode = `${dark ? 'night' : 'day'} ${dpr}`;
      const put = (name, c, { right, top, bottom, size }, draw) => {
        if (!c) return;
        Object.assign(c.style, { right: `${right}px`, top: top === undefined ? 'auto' : `${top}px`, bottom: bottom === undefined ? 'auto' : `${bottom}px`, width: `${size}px`, height: `${size}px` });
        still(c, `${name} ${size} ${mode}`, size, size, dpr, (g) => draw(g, size));
      };
      still(world.current, `page ${w} ${h} ${small} ${mode}`, w, h, dpr, (g) => paintPage(g, img, w, h, dark, { small }));
      put('moon', moon.current, at.moon, (g, size) => paintMoon(g, size));
      put('bot', bot.current, at.bot, (g, size) => paintBot(g, img, size, at.u, dark));
      if (lights.current) still(lights.current, 'lights', 420, 120, 1, (g) => aurora(g, 420, 120, 1));
      el.dataset.on = '1';
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(paint, 120);
    };
    loadWorld().then(
      (i) => {
        img = i;
        paint();
      },
      () => {}, // offline before it was ever loaded: the page as it always was
    );
    const ro = new ResizeObserver(soon);
    ro.observe(document.documentElement);
    // The page of now (page says when it's another one), and an announcement coming or going at its top.
    const mo = new MutationObserver(soon);
    const sc = pageEl();
    if (sc) {
      ro.observe(sc);
      mo.observe(sc, { childList: true });
    }
    return () => {
      gone = true;
      clearTimeout(timer);
      ro.disconnect();
      mo.disconnect();
    };
  }, [page, dark, small]);

  // The scenery makes way for the page: the land fades into mist behind words
  // that lie on it, the northern lights and the falling snow dim behind theirs,
  // and the moon and the snowbot only show where nothing covers them. Looked at
  // once a page has settled and after a scroll, never while things move.
  useEffect(() => {
    const el = back.current;
    const see = () => {
      const sc = pageEl();
      if (!sc || !el.dataset.on || document.hidden || document.querySelector('.panel-backdrop')) return;
      const box = el.getBoundingClientRect();
      const lift = parseFloat(el.style.getPropertyValue('--lift')) || 0;
      const land = box.bottom - lift - places(box.width, box.height, small).land;
      const lines = bareWords(sc, box);
      const between = (top, end) => lines.some((r) => r.bottom >= top && r.top <= end);
      el.toggleAttribute('data-words', between(land, box.bottom));
      // (The northern lights fill the sky's middle.)
      if (lights.current) el.toggleAttribute('data-sky-words', between(box.top + box.height * 0.19, Math.min(land, box.top + box.height * 0.6)));
      run.current?.words(lines.map((r) => ({ left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top })));
      const c = moon.current;
      if (c) {
        // The moon itself and a little air, without its glow.
        const size = c.offsetWidth / 3.6;
        const y = c.offsetTop + c.offsetHeight / 2;
        const spots = [0, 0.16, 0.34, 0.52, 0.68].flatMap((f) => [0, 0.08, 0.16, -0.08, 0.24].map((g) => [f * box.width, g * box.height]));
        const at = spots.find(([dx, dy]) => roomFor(new DOMRect(box.left + c.offsetLeft + c.offsetWidth / 2 - dx - size / 2, box.top + y + dy - size / 2, size, size), sc));
        // It only moves while it's out of sight.
        if (at && !c.hasAttribute('data-room')) c.style.transform = `translate(${-at[0]}px, ${at[1]}px)`;
        const here = new DOMMatrixReadOnly(getComputedStyle(c).transform);
        c.toggleAttribute('data-room', !!at && Math.abs(here.m41 + at[0]) < 1 && Math.abs(here.m42 - at[1]) < 1);
        if (at && !c.hasAttribute('data-room')) later(1000);
      }
      const b = bot.current.getBoundingClientRect();
      bot.current.toggleAttribute('data-room', roomFor(new DOMRect(b.left + b.width * 0.2, b.top + b.height * 0.1, b.width * 0.6, b.height * 0.8), sc));
    };
    let timers = [];
    const later = (ms) => timers.push(setTimeout(see, ms));
    [250, 900, 2300, 5000].forEach(later);
    const off = onScrollEnd(() => later(60));
    const again = () => {
      timers.forEach(clearTimeout);
      timers = [];
      later(400);
    };
    window.addEventListener('resize', again);
    document.addEventListener('click', again, { capture: true, passive: true });
    return () => {
      timers.forEach(clearTimeout);
      off();
      window.removeEventListener('resize', again);
      document.removeEventListener('click', again, { capture: true });
    };
  }, [page, dark, small]);

  // (A page's message box can come a little after the page.)
  useEffect(() => {
    const t = [150, 700, 2000].map((ms) => setTimeout(() => fit(back.current), ms));
    return () => t.forEach(clearTimeout);
  }, [page]);

  // Snow on the edges of things.
  useLayoutEffect(() => {
    if (!edges) return undefined;
    const s = snowEdges({ dark, full, grows: snows });
    return () => s.stop();
  }, [dark, edges, full, snows]);

  // What moves: on Full the snow, on Medium only what's in Today's band.
  useEffect(() => {
    if (!moving || small) return undefined;
    const f = snows ? fall({ canvas: air.current, near: near.current, box: () => back.current.getBoundingClientRect(), dark, full }) : null;
    run.current = f;
    // Under a pop-up, a full screen page (a game, Pet City), a photo or the
    // film nothing moves (or is drawn) at all, Today's band neither, nor in
    // competition mode (winter.css takes the whole world away there).
    let shown = true;
    const covers = () => {
      const on = !shown || !!document.querySelector('.panel-backdrop, .dialog, .sheet, .lp-gate, .photo-viewer, body > .fm, body > :is([role="dialog"], [role="alertdialog"]):not(.tour)');
      holdPictures(on);
      f?.cover(on);
      document.documentElement.toggleAttribute('data-wd-hold', on);
    };
    covers();
    const mo = new MutationObserver(covers);
    mo.observe(document.body, { childList: true });
    const ro = new ResizeObserver(([e]) => {
      const now = e.contentRect.width > 0;
      if (now === shown) return;
      shown = now;
      covers();
      if (now) f?.place();
    });
    ro.observe(back.current);
    const knock = (e) => {
      const host = f && e.target.closest?.('[data-sn]');
      if (host && Math.random() < 0.6) shed(near.current, host, e.clientX, dark);
    };
    // Tapping into the message box shakes its snow off.
    const into = (e) => {
      const host = f && e.target.matches?.('textarea') && e.target.closest('[data-sn="box"]');
      if (host) shed(near.current, host, e.target.getBoundingClientRect().left + 60 + Math.random() * 80, dark);
    };
    document.addEventListener('click', knock, { capture: true, passive: true });
    document.addEventListener('focusin', into);
    return () => {
      run.current = null;
      f?.stop();
      holdPictures(false);
      document.documentElement.removeAttribute('data-wd-hold');
      mo.disconnect();
      ro.disconnect();
      document.removeEventListener('click', knock, { capture: true });
      document.removeEventListener('focusin', into);
    };
  }, [dark, full, small, moving, snows]);

  return (
    <>
      {/* Today has the moon and the snowbot in its own band. */}
      <div className="wd wd-back" aria-hidden="true" data-today={page.startsWith('today') ? '' : undefined} ref={back}>
        <div className="wd-world" ref={world} />
        {dark && !small && <div className="wd-moon" ref={moon} />}
        <div className="wd-bot" ref={bot} />
        {dark && !small && (
          <div className="wd-glow">
            <div className="wd-lights" data-sway={snows ? '' : undefined} ref={lights} />
          </div>
        )}
        {snows && <canvas className="wd-air" ref={air} />}
      </div>
      {snows && <div className={`wd wd-near${dark ? ' dark' : ''}`} aria-hidden="true" ref={near} />}
    </>
  );
}
