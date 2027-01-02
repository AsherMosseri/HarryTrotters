// 4.0's loading screen for the season (loading/): the gallop's numbers and
// what goes into index.html. How it looks and runs: scripts/check-loading.mjs.
// Run: node scripts/test-loading.mjs
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { inSeason } from '../functions/shared/winter.js';
import { GROUND, LEGS, SPEED, STRIDE, gallopCss, hoof, standing } from '../loading/gallop.mjs';
import { SEASONS, seasonHtml, withSeasons } from '../loading/seasons.mjs';

let passed = 0;
let failed = 0;
const ok = (is, msg) => {
  if (is) passed++;
  else failed++;
  if (!is) console.log('FAIL', msg);
};

// ---------- the gallop, as the page plays it: straight lines between the keyframes ----------
const css = gallopCss();
const track = (name) => {
  const body = new RegExp(`@keyframes ${name}\\{((?:[^{}]*\\{[^{}]*\\})*)\\}`).exec(css)[1];
  const at = [...body.matchAll(/([\d.]+)%\{transform:([^}]*)\}/g)].map((m) => [Number(m[1]) / 100, m[2]]);
  return (p, read) => {
    let i = at.findIndex(([t]) => t > p) - 1;
    if (i < 0) i = at.length - 2;
    const f = (p - at[i][0]) / (at[i + 1][0] - at[i][0]);
    return read(at[i][1]) + (read(at[i + 1][1]) - read(at[i][1])) * f;
  };
};
const turn = (s) => Number(/rotate\((-?[\d.]+)deg\)/.exec(s)[1]);
for (const [name, leg] of Object.entries(LEGS)) {
  const [u, m, l] = ['u', 'm', 'l'].map((k) => track(name + k));
  let under = 0;
  let over = 0;
  let slide = 0;
  let prev = null;
  let jerk = 0;
  for (let i = 0; i < 600; i++) {
    const p = i / 600;
    const a = -u(p, turn);
    const b = a - m(p, turn);
    const angles = [a, b, b - l(p, turn)];
    const [x, y] = hoof(name, angles, p);
    const q = (((p - leg.late) % 1) + 1) % 1;
    under = Math.max(under, y - GROUND);
    if (q >= leg.down[0] && q <= leg.down[1]) {
      over = Math.max(over, GROUND - y);
      slide = Math.max(slide, Math.abs(x - (leg.at[0] + leg.land - SPEED * (q - leg.down[0]))));
    }
    if (prev) jerk = Math.max(jerk, ...angles.map((v, k) => Math.abs(v - prev[k])));
    prev = angles;
  }
  if (process.env.SHOW) console.log(name, under.toFixed(1), over.toFixed(1), slide.toFixed(1), jerk.toFixed(1));
  ok(under < 2.5, `${name}: the hoof doesn't go through the snow (${under.toFixed(1)} of ${GROUND})`);
  ok(over < 3, `${name}: while it's down it's on the snow (${over.toFixed(1)} above at most)`);
  ok(slide < 4, `${name}: and doesn't slide on it (${slide.toFixed(1)} at most, while the ground goes by ${Math.round(SPEED * (leg.down[1] - leg.down[0]))})`);
  ok(jerk < 4, `${name}: no jump anywhere in the loop (${jerk.toFixed(1)} degrees in 1/600 of a stride)`);
}
for (const f of css.matchAll(/@keyframes (\w+)\{0%\{([^}]*)\}.*?100%\{([^}]*)\}\}/g)) ok(f[2] === f[3], `${f[1]}: ends where it starts`);
ok(Math.abs(1 / STRIDE - 1.9) < 0.01, 'about 1.9 strides a second');

// ---------- standing still (animations off, Reduce Motion) ----------
for (const name of Object.keys(LEGS)) {
  const leg = LEGS[name];
  const s = standing(name);
  let [x, y] = leg.at;
  leg.bones.forEach((len, i) => ((x += len * Math.sin((s[i] * Math.PI) / 180)), (y += len * Math.cos((s[i] * Math.PI) / 180))));
  ok(Math.abs(y - GROUND) < 1, `${name}: standing, its hoof is on the ground (${y.toFixed(1)} of ${GROUND})`);
  ok(Math.abs(x - leg.at[0]) < 15, `${name}: and under it (${(x - leg.at[0]).toFixed(1)} away)`);
}

// ---------- the seasons ----------
const winter = SEASONS.find((s) => s.id === 'winter');
ok([...Array(12)].every((_, i) => inSeason(`2026-${String(i + 1).padStart(2, '0')}-15`) === winter.months.includes(i + 1)), "winter's loading screen is on exactly when the app's winter is");
ok(new Set(SEASONS.flatMap((s) => s.months)).size === SEASONS.flatMap((s) => s.months).length, 'no month has two');
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const full = withSeasons(page);
ok(!/<!--seasons-->|\/\*seasons\*\//.test(full), 'index.html has a place for them');
const added = gzipSync(full).length - gzipSync(page).length;
ok(added < 12 * 1024, `they add ${added} bytes to index.html (zipped), under 12 KB`);
for (const s of SEASONS) {
  const html = seasonHtml(s);
  ok(!/https?:\/\/(?!www\.w3\.org)|<img|<script|url\((?!#|"data:)/.test(html), `${s.id}: nothing to download, no code`);
  ok(!/@[A-Z4]/.test(html), `${s.id}: every blank is filled in`);
  // Smooth on a busy phone: only what the phone can move without the page's help.
  const moved = [...html.matchAll(/@keyframes [\w-]+\{((?:[^{}]*\{[^{}]*\})*)\}/g)].flatMap((m) => [...m[1].matchAll(/[{;]([\w-]+):/g)].map((x) => x[1]));
  ok(moved.length > 0 && moved.every((p) => p === 'transform' || p === 'opacity'), `${s.id}: only transform and opacity move (${[...new Set(moved)]})`);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  ok(new Set(ids).size === ids.length && ids.every((i) => !page.includes(`id="${i}"`)), `${s.id}: its ids are its own`);
  ok([...html.matchAll(/(?:href="#|url\(#)([\w-]+)/g)].every((m) => ids.includes(m[1])), `${s.id}: everything it uses is in it`);
}

// ---------- the note on the device ----------
{
  const mem = new Map();
  globalThis.localStorage = { setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k), getItem: (k) => mem.get(k) ?? null };
  const { noteLoading, forgetLoading } = await import('../src/splash.js');
  noteLoading(false, { getPropertyValue: (n) => ({ '--accent-light': '#127136', '--p1': '#16a34a' })[n] || '' });
  ok(mem.get('loading-4') === '{"al":"#127136","p1":"#16a34a"}', `note: 4.0, and the person's colors (${mem.get('loading-4')})`);
  forgetLoading(false);
  ok(!mem.has('loading-4'), 'note: gone without 4.0 or signed out');
  const store = readFileSync(new URL('../src/data/firebaseStore.js', import.meta.url), 'utf8');
  ok(/async leave\(\)[\s\S]{0,700}removeItem\('loading-4'\)/.test(store), 'note: signing out takes it back');
  ok(page.includes("'demo-loading-4' : 'loading-4'"), 'note: index.html reads the same one');
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
