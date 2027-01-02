// One clock for everything winter draws as it moves (the falling snow, and the
// snow in Today's band): about 30 pictures a second, all in the same frame,
// and no frame asked for in between. Under a pop-up it stands still.
const wants = new Set();
const PAUSE = 26; // ms: the next frame after it is 33 ms on, at 60 or 120 a second
let timer = 0;
let raf = 0;
let held = false;

const run = (t) => {
  raf = 0;
  const now = [...wants];
  wants.clear();
  for (const fn of now) {
    try {
      fn(t);
    } catch (e) {
      // One that fails is reported, and never stops the others.
      setTimeout(() => {
        throw e;
      });
    }
  }
};
const wake = () => {
  if (held || timer || raf || !wants.size) return;
  timer = setTimeout(() => {
    timer = 0;
    raf = requestAnimationFrame(run);
  }, PAUSE);
};
// fn runs once, with the next picture (like requestAnimationFrame).
export function nextPicture(fn) {
  wants.add(fn);
  wake();
}
export const noPicture = (fn) => wants.delete(fn);
export function holdPictures(on) {
  held = on;
  if (!on) return wake();
  clearTimeout(timer);
  cancelAnimationFrame(raf);
  timer = raf = 0;
}
