// The snow lying on cards, rows and the message box in winter
// (src/components/winter/snowCap.js): never taller than it says and never
// further over the edge, so it stays clear of the words under it, and still
// real snow: uneven, with no bare spots, rounded off at the corners.
// scripts/check-deco.mjs looks at it in a browser.
import { checks } from './assert.mjs';
import { capShape, DEEP, PILE_MS, pileAt } from '../src/components/winter/snowCap.js';

const { ok, done } = checks();
const KINDS = [
  ['a card', { up: 14, hang: 6, r: 14 }, [150, 344, 526, 874]],
  ['a row', { up: 11, hang: 5, r: 14 }, [288, 358, 1100]],
  ["the sidebar's open row", { up: 7, hang: 3, r: 7 }, [40, 234]],
  ['a ledge', { up: 7, hang: 4, r: 0, ends: 'flat' }, [250]],
  ['the message box', { up: 11, hang: 3, r: 21 }, [200, 264, 504]],
];
for (const [name, o, widths] of KINDS) {
  for (const w of widths) {
    let high = 0;
    let over = 0;
    let thin = 99;
    let uneven = 99;
    let ends = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const at = capShape(w, { ...o, seed });
      const tops = [];
      for (let x = 0.5; x < w; x++) {
        const s = at(x);
        high = Math.max(high, -s.top);
        over = Math.max(over, s.low - s.edge);
        const inn = Math.min(x, w - x);
        if (inn > Math.min(30, w * 0.3)) {
          thin = Math.min(thin, -s.top);
          tops.push(s.top);
        }
        if (o.ends !== 'flat' && inn < 1) ends = Math.max(ends, s.low - s.top);
      }
      uneven = Math.min(uneven, Math.max(...tops) - Math.min(...tops));
    }
    ok(high <= o.up + 0.01, `${name}, ${w}px: at most ${o.up}px over the edge (${high.toFixed(1)})`);
    ok(over <= o.hang + 0.01, `${name}, ${w}px: hangs at most ${o.hang}px below it (${over.toFixed(1)})`);
    ok(thin >= o.up * 0.28, `${name}, ${w}px: no bare spot (${thin.toFixed(1)}px at its thinnest)`);
    if (w > 100) ok(uneven >= o.up * 0.12, `${name}, ${w}px: uneven, like snow (${uneven.toFixed(1)}px between its highest and lowest)`);
    ok(ends <= 1.5, `${name}, ${w}px: gone at the corners`);
  }
}
ok(JSON.stringify([1, 50, 200].map(capShape(300, { seed: 3 }))) === JSON.stringify([1, 50, 200].map(capShape(300, { seed: 3 }))), 'the same thing always gets the same snow');
// How it piles up on Full.
const pile = Array.from({ length: 41 }, (_, i) => pileAt((i * PILE_MS) / 40));
ok(pile[0] * DEEP.full > DEEP.medium, `Full starts deeper than Medium (${(pile[0] * DEEP.full).toFixed(2)} and ${DEEP.medium})`);
ok(pile.every((p, i) => !i || p > pile[i - 1]), 'and only ever grows');
ok(pile.at(-1) === 1 && pileAt(PILE_MS * 9) === 1, 'up to all of it, and no further');
let most = 0;
for (let t = 0; t < PILE_MS; t += 1000) most = Math.max(most, (pileAt(t + 5000) - pileAt(t)) * 15);
ok(most < 0.5, `less than half a pixel at a time on the deepest (${most.toFixed(2)}px)`);
done();
