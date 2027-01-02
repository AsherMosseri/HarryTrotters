import { useEffect, useRef } from 'react';
import { scrollingNow } from '../../decoMotion.js';
import { nextPicture, noPicture } from './winterClock.js';

// Falling snow (4.0 winter, src/winter.js), kept cheap: one small canvas,
// round dots drawn in two passes per frame, at most `count` flakes, the
// device pixel ratio capped at 2, and no work at all while the tab is hidden
// or the canvas is off screen. It never takes a tap (pointer-events: none in
// winter.css) and the parent decides whether motion is allowed (Reduce
// Motion, Animations, Calm chat): when it isn't, this isn't drawn.
//
// kind: 'snow' (white, or pale blue on light pages: tone 'light') or 'glitter'
// (New Year: gold and silver specks). density: flakes per 10,000 px² of the
// canvas, capped by count. clocked: drawn with winter's other moving pictures
// (winterClock.js) instead of in every frame.
const TONES = {
  dark: ['rgba(255,255,255,0.9)', 'rgba(226,236,250,0.75)'],
  light: ['rgba(132,162,204,0.65)', 'rgba(170,194,228,0.6)'],
  glitter: ['rgba(240,199,90,0.95)', 'rgba(214,220,230,0.9)'],
};

export default function Snowfall({ className = '', density = 0.6, count = 60, tone = 'dark', speed = 1, clocked = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;
    const colors = TONES[tone] || TONES.dark;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let flakes = [];
    let raf = 0;
    let last = 0;
    let visible = true;
    const ask = () => {
      if (clocked) nextPicture(frame);
      raf = clocked ? 1 : requestAnimationFrame(frame);
    };
    const make = (y) => ({
      x: Math.random() * w,
      y: y ?? Math.random() * h,
      r: 0.8 + Math.random() ** 2 * 1.8,
      vy: (10 + Math.random() * 16) * speed,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.4 + Math.random() * 0.8,
      c: Math.random() < 0.6 ? 0 : 1,
    });
    const size = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const n = Math.min(count, Math.round(((w * h) / 10000) * density));
      flakes = flakes.slice(0, n);
      while (flakes.length < n) flakes.push(make());
    };
    const frame = (t) => {
      raf = 0;
      if (!visible || document.hidden) return;
      // Hold still while the page scrolls (the phone has enough to draw).
      if (scrollingNow()) {
        last = 0;
        ask();
        return;
      }
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
      last = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = colors[pass];
        ctx.beginPath();
        for (const f of flakes) {
          if (f.c !== pass) continue;
          ctx.moveTo(f.x + f.r, f.y);
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      for (const f of flakes) {
        f.sway += f.swaySpeed * dt;
        f.y += f.vy * dt;
        f.x += Math.sin(f.sway) * 8 * dt;
        if (f.y - f.r > h) Object.assign(f, make(-f.r - Math.random() * 10));
        if (f.x < -4) f.x = w + 2;
        else if (f.x > w + 4) f.x = -2;
      }
      ask();
    };
    const start = () => {
      if (!raf && visible && !document.hidden) {
        last = 0;
        ask();
      }
    };
    const stop = () => {
      if (clocked) noPicture(frame);
      else if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    size();
    const ro = new ResizeObserver(() => size());
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const vis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', vis);
    start();
    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', vis);
    };
  }, [density, count, tone, speed, clocked]);
  return <canvas ref={ref} className={`ws-snow ${className}`} aria-hidden="true" />;
}
