// Winter's world around the pages (4.0, src/winter.js), all of it lazy: people
// on 3.12 and the other looks never download it, and it starts after the page
// has shown.
//
//   the horizon   behind every page: sky, moon and stars or a pale morning,
//                 hills, pines, the cabin and the snowbot (world.js). Painted
//                 once per size; the northern lights over it sway slowly on Full.
//   the edges     snow on cards, the sidebar and the message box (edgeSnow.js)
//   the air       falling snow and loose clumps (winterMotion.js)
//
// Still (Reduce Motion, Animations off, Calm chat): the horizon and the snow
// lying on things, all of it there from the start.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { aurora, groundOf, loadWorld, paintBot, paintMoon, paintPage, places } from './world.js';
import { snowEdges } from './edgeSnow.js';
import { fall, shed } from './winterMotion.js';

const pageBox = () => (document.querySelector('.app > .shell-v2 .app-scroll, .app .app-scroll') || document.documentElement).getBoundingClientRect();
// The last one painted, for coming back from the Arcade.
let kept = { key: '', cv: null };

export default function WinterDeco({ dark, deco, moving, page }) {
  const back = useRef(null);
  const world = useRef(null);
  const lights = useRef(null);
  const moon = useRef(null);
  const bot = useRef(null);
  const air = useRef(null);
  const near = useRef(null);
  const run = useRef(null);
  const { level, edges } = deco;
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
      const r = pageBox();
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      if (w < 100 || h < 100 || document.documentElement.classList.contains('kb-open')) return;
      Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${w}px`, height: `${h}px` });
      run.current?.place();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.style.setProperty('--ground', groundOf(dark));
      const at = places(w, h, small);
      const put = (c, { right, top, bottom, size }, draw) => {
        if (!c || c.dataset.key === `${size} ${dark}`) return;
        c.dataset.key = `${size} ${dark}`;
        c.width = c.height = size * dpr;
        Object.assign(c.style, { right: `${right}px`, top: top === undefined ? 'auto' : `${top}px`, bottom: bottom === undefined ? 'auto' : `${bottom}px`, width: `${size}px`, height: `${size}px` });
        const g = c.getContext('2d');
        g.scale(dpr, dpr);
        draw(g, size);
      };
      put(moon.current, at.moon, (g, size) => paintMoon(g, size));
      put(bot.current, at.bot, (g, size) => paintBot(g, img, size, at.u, dark));
      const key = [w, h, dpr, dark, small].join(' ');
      if (kept.key !== key) {
        const cv = document.createElement('canvas');
        cv.width = w * dpr;
        cv.height = h * dpr;
        const g = cv.getContext('2d');
        g.scale(dpr, dpr);
        paintPage(g, img, w, h, dark, { small });
        kept = { key, cv };
      }
      const out = world.current;
      if (out.dataset.key !== key) {
        out.width = kept.cv.width;
        out.height = kept.cv.height;
        out.getContext('2d').drawImage(kept.cv, 0, 0);
        out.dataset.key = key;
      }
      if (lights.current && !lights.current.dataset.on) {
        const c = lights.current;
        c.width = 420;
        c.height = 120;
        aurora(c.getContext('2d'), 420, 120, 1);
        c.dataset.on = '1';
      }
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
    const sc = document.querySelector('.app .app-scroll');
    if (sc) ro.observe(sc);
    ro.observe(document.documentElement);
    return () => {
      gone = true;
      clearTimeout(timer);
      ro.disconnect();
    };
  }, [dark, small]);

  // What a page pins to its bottom (the message box, Tasks' quick add) stands
  // in the snow: the land comes up that far, so the snowbot isn't behind it.
  useEffect(() => {
    const lift = () => {
      const pinned = document.querySelector('.app-scroll .tk-qa-bar, .app-scroll .composer');
      back.current?.style.setProperty('--lift', `${Math.min(90, pinned ? pinned.offsetHeight - (pinned.matches('.composer') ? 10 : 22) : 0)}px`);
    };
    lift();
    const t = [150, 700, 2000].map((ms) => setTimeout(lift, ms));
    return () => t.forEach(clearTimeout);
  }, [page]);

  // Snow on the edges of things.
  useLayoutEffect(() => {
    if (!edges) return undefined;
    const s = snowEdges({ dark, full, grows: full && moving });
    return () => s.stop();
  }, [dark, edges, full, moving]);

  // What moves.
  useEffect(() => {
    if (!moving || small) return undefined;
    const f = fall({ canvas: air.current, near: near.current, box: () => back.current.getBoundingClientRect(), dark, full });
    run.current = f;
    // Under a pop-up nothing moves (or is drawn) at all.
    const covers = () => {
      const on = !!document.querySelector('.panel-backdrop, .dialog, .sheet, .lp-gate');
      f.cover(on);
      near.current?.toggleAttribute('data-off', on);
    };
    covers();
    const mo = new MutationObserver(covers);
    mo.observe(document.body, { childList: true });
    const knock = (e) => {
      const host = e.target.closest?.('[data-sn]');
      if (host && full && Math.random() < 0.6) shed(near.current, host, e.clientX, dark);
    };
    // Tapping into the message box shakes its snow off.
    const into = (e) => {
      const host = full && e.target.matches?.('textarea') && e.target.closest('[data-sn="box"]');
      if (host) shed(near.current, host, e.target.getBoundingClientRect().left + 60 + Math.random() * 80, dark);
    };
    document.addEventListener('click', knock, { capture: true, passive: true });
    document.addEventListener('focusin', into);
    return () => {
      run.current = null;
      f.stop();
      mo.disconnect();
      document.removeEventListener('click', knock, { capture: true });
      document.removeEventListener('focusin', into);
    };
  }, [dark, full, small, moving]);

  return (
    <>
      {/* Today has the moon and the snowbot in its own band. */}
      <div className="wd wd-back" aria-hidden="true" data-today={page.startsWith('today') ? '' : undefined} ref={back}>
        <canvas className="wd-world" ref={world} />
        {dark && !small && <canvas className="wd-moon" ref={moon} />}
        <canvas className="wd-bot" ref={bot} />
        {dark && !small && <canvas className="wd-lights" data-sway={full && moving ? '' : undefined} ref={lights} />}
        {moving && !small && <canvas className="wd-air" ref={air} />}
      </div>
      {full && moving && <div className={`wd wd-near${dark ? ' dark' : ''}`} aria-hidden="true" ref={near} />}
    </>
  );
}
