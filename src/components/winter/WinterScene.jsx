// Winter's scene as a picture in a box: Today's band (whole: it goes on under
// the band's words, as dark snow) and the look's tiles. The painter is loaded
// when it's first needed; until then the box shows its own night sky.
import { useEffect, useRef } from 'react';
import { still } from './still.js';

export default function WinterScene({ whole = false, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    let gone = false;
    let ro = null;
    import('./world.js').then(async ({ loadWorld, paintBand }) => {
      const img = await loadWorld();
      if (gone) return;
      const paint = () => {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (!w || !h) return;
        // The band: its scene is as tall as --ws-h (winter.css).
        const art = whole ? parseFloat(getComputedStyle(el).getPropertyValue('--ws-h')) || 104 : h * 1.04;
        still(el, `band ${w} ${h} ${art}`, w, h, 2, (g) => paintBand(g, img, w, h, art));
        el.dataset.on = '1';
      };
      paint();
      ro = new ResizeObserver(paint);
      ro.observe(el);
    }).catch(() => {});
    return () => {
      gone = true;
      ro?.disconnect();
    };
  }, [whole]);
  return <div ref={ref} className={`ws-scene ws-winter ${className}`} aria-hidden="true" />;
}
