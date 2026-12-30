// Winter's pictures that never change (the scenery, the moon, Today's band):
// drawn once on a canvas, which shows right away, so nothing is ever blank or
// in the wrong colors; as soon as it's been turned into an image, the image
// takes its place and the canvas gives its memory back. (The browser copies a
// canvas around whenever anything near it moves; an image just lies there.)
// The last few are kept, for coming back to a page.
const LIMIT = 10;
const kept = new Map(); // key → blob URL

function keep(key, url) {
  const twin = kept.get(key); // two at once, both of the same thing
  if (twin) URL.revokeObjectURL(twin);
  kept.set(key, url);
  if (kept.size <= LIMIT) return;
  const [old, was] = kept.entries().next().value;
  kept.delete(old);
  URL.revokeObjectURL(was); // (an image already showing it has its own copy)
}

// Puts the image in host once it can be drawn, if host still wants it.
async function show(host, key, url) {
  const img = new Image();
  img.alt = '';
  img.src = url;
  await img.decode();
  if (host.dataset.still === key) host.replaceChildren(img);
}

// host: an empty element. key: everything the picture depends on. w, h: in px,
// at dpr. draw(g): paints it.
export function still(host, key, w, h, dpr, draw) {
  if (host.dataset.still === key) return;
  host.dataset.still = key;
  const paint = () => {
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    draw(g);
    host.replaceChildren(cv);
    cv.toBlob(async (blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        keep(key, url);
        await show(host, key, url).catch(() => {}); // the canvas stays, then
      }
      if (!cv.isConnected) cv.width = cv.height = 0;
    });
  };
  const url = kept.get(key);
  if (!url) return paint();
  kept.delete(key); // to the end of the line
  kept.set(key, url);
  show(host, key, url).catch(() => host.dataset.still === key && paint());
}
