// Snow piling up on the phone's tab bar (4.0 winter, Full). A thin strip when
// the app opens, a thick pile of humps half a minute later. It's four pictures
// drawn once (back humps, two rounds of middle ones, the front with the snow
// that hangs over the bar's corners); growing only scales them, which the
// graphics chip does by itself: no layout and no drawing per frame.
//
// How far it has grown is kept while the app is open, whatever page you're on.
// It holds still while a page scrolls, like the falling snow, and it's all
// there from the start with Reduce Motion or Animations off (still).
// It never takes a tap, and its size is in winter.css (.bar-snow).
import { useLayoutEffect, useRef } from 'react';
import { onScrollEnd } from '../../decoMotion.js';
import { BASE, drawLayer, LAYERS, TALL } from './barSnowDraw.js';

export const GROW_MS = 30000;
let grown = 0; // ms of growing so far, for as long as the app is open

// The four pictures, kept: the bar goes away in a chat and comes back after,
// and drawing them again made that Back a little late on an old iPhone.
let kept = { key: '', pics: [] };
const pictures = (w, dpr, dark, winter) => {
  const key = `${w} ${dpr} ${dark} ${winter}`;
  if (kept.key !== key) {
    const pics = LAYERS.map((l) => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(TALL * dpr);
      drawLayer(cv.getContext('2d'), l, w, dark, dpr, winter);
      return cv;
    });
    kept = { key, pics };
  }
  return kept.pics;
};

// Each round of snow: how tall it is (part of its full height) along the way.
const STEPS = [
  [0.05, 0.2, 0.45, 0.75, 1], // back: comes up last
  [0.1, 0.35, 0.65, 0.9, 1],
  [0.15, 0.6, 0.85, 1, 1],
  [0.55, 0.8, 0.95, 1, 1], // front: the thin strip at the start
];

export default function BarSnow({ dark, still, winter = false }) {
  const box = useRef(null);
  // The pictures: again for another width, or light and dark.
  useLayoutEffect(() => {
    const el = box.current;
    let was = '';
    const draw = () => {
      const w = el.offsetWidth;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const key = `${w} ${dpr}`;
      if (!w || key === was) return;
      was = key;
      const pics = pictures(w, dpr, dark, winter);
      [...el.children].forEach((cv, i) => {
        cv.width = pics[i].width;
        cv.height = pics[i].height;
        cv.getContext('2d').drawImage(pics[i], 0, 0);
      });
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dark, winter]);
  useLayoutEffect(() => {
    if (still) {
      grown = GROW_MS;
      return undefined;
    }
    if (grown >= GROW_MS) return undefined;
    const runs = [...box.current.children].map((cv, i) => {
      const run = cv.animate(
        STEPS[i].map((s) => ({ transform: `scaleY(${s})` })),
        { duration: GROW_MS, fill: 'backwards' },
      );
      run.currentTime = grown;
      return run;
    });
    const hold = () => runs.forEach((r) => r.playState === 'running' && r.pause());
    const go = () => runs.forEach((r) => r.playState === 'paused' && r.play());
    document.addEventListener('scroll', hold, { capture: true, passive: true });
    const off = onScrollEnd(go);
    runs[0].onfinish = () => {
      grown = GROW_MS;
    };
    return () => {
      if (grown < GROW_MS) grown = Math.min(GROW_MS, Number(runs[0].currentTime) || grown);
      document.removeEventListener('scroll', hold, { capture: true });
      off();
      runs.forEach((r) => r.cancel());
    };
  }, [still]);
  return (
    <span className="bar-snow" aria-hidden="true" ref={box}>
      {LAYERS.map((l) => (
        <canvas key={l.id} style={{ height: TALL, transformOrigin: `50% ${BASE}px` }} />
      ))}
    </span>
  );
}
