// Winter's scene as a picture in a box: Today's band (whole: it goes on under
// the band's words, as dark snow) and the look's tiles. The painter is loaded
// when it's first needed; until then the box shows its own night sky.
import { useEffect, useRef } from 'react';

export default function WinterScene({ whole = false, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    let gone = false;
    let ro = null;
    import('./world.js').then(async ({ loadWorld, paintBand }) => {
      const img = await loadWorld();
      if (gone) return;
      let was = '';
      const paint = () => {
        const w = cv.offsetWidth;
        const h = cv.offsetHeight;
        const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
        const key = `${w} ${h}`;
        if (!w || !h || key === was) return;
        was = key;
        cv.width = w * dpr;
        cv.height = h * dpr;
        const g = cv.getContext('2d');
        g.scale(dpr, dpr);
        // The band: its scene is as tall as --ws-h (winter.css).
        const art = whole ? parseFloat(getComputedStyle(cv).getPropertyValue('--ws-h')) || 104 : h * 1.04;
        paintBand(g, img, w, h, art);
        cv.dataset.on = '1';
      };
      paint();
      ro = new ResizeObserver(paint);
      ro.observe(cv);
    }).catch(() => {});
    return () => {
      gone = true;
      ro?.disconnect();
    };
  }, [whole]);
  return <canvas ref={ref} className={`ws-scene ws-winter ${className}`} aria-hidden="true" />;
}
