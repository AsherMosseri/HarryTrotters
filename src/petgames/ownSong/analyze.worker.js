// Play your own song (3.8): the analysis off the main thread, so the page
// stays smooth. In: { samples, sr }. Out: { progress } now and then, then
// { feats } (or { error }).
import { analyzeSamples } from './analyze.js';

self.onmessage = (e) => {
  try {
    const { samples, sr } = e.data;
    const feats = analyzeSamples(samples, sr, (p) => self.postMessage({ progress: p }));
    self.postMessage({ feats });
  } catch (err) {
    self.postMessage({ error: String(err?.message || err) });
  }
};
