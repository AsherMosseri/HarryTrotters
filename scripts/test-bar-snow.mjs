// The snow on the tab bar (src/components/winter/barSnowDraw.js): real mounds,
// never taller than it says, and clear of the bar's icons and badges.
import { checks } from './assert.mjs';
import { at, BASE, LAYERS, mounds, TALL } from '../src/components/winter/barSnowDraw.js';

const { ok, done } = checks();
// iPhone SE, 13, Pro Max, and the widest screen that still has the bar.
for (const w of [320, 390, 440, 760]) {
  const all = LAYERS.map((l) => [l, mounds(l, w)]);
  let top = 0;
  let low = BASE;
  const line = [];
  for (let x = 0.5; x < w; x++) {
    const spots = all.map(([l, list]) => at(l, list, x, w));
    const up = Math.max(...spots.map((s) => s.up));
    const down = Math.max(...spots.map((s) => s.down));
    line.push(up);
    top = Math.max(top, up);
    low = Math.min(low, up);
    const end = Math.min(x, w - x);
    // An icon starts 7px under the bar's edge and its badge about 3px, 18px in from the bar's ends.
    if (down > (end >= 18 ? 3 : BASE)) ok(false, `${w}px: hangs ${down.toFixed(1)}px at ${x}`);
    if (down + BASE > TALL) ok(false, `${w}px: cut off below at ${x}`);
  }
  ok(top <= BASE - 1 && top > 22, `${w}px: a thick pile, ${top.toFixed(1)}px at its highest`);
  ok(low >= 10, `${w}px: no bare spot (${low.toFixed(1)}px at its lowest)`);
  // Mounds you can tell apart: the line goes up and down by 4px or more, several times.
  let turns = 0;
  let from = line[0];
  let dir = 0;
  for (const y of line) {
    if (dir >= 0 && y < from - 4) [dir, from, turns] = [-1, y, turns + 1];
    else if (dir <= 0 && y > from + 4) [dir, from, turns] = [1, y, turns + 1];
    else from = dir > 0 ? Math.max(from, y) : dir < 0 ? Math.min(from, y) : from;
  }
  ok(turns >= Math.floor(w / 110), `${w}px: mounds that stand out (${turns} rises and dips)`);
  const front = all[3];
  ok(at(...front, 2, w).down > 12 && at(...front, w - 2, w).down > 10, `${w}px: hangs over both ends of the bar`);
}
done();
