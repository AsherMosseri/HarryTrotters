// Readable color themes (src/themeMath.js): every preset and some extreme
// custom themes, light and dark, keep body text at 7:1 and secondary text,
// links and button text at 4.5:1 (WCAG AA) on every color the page shows.
// Run: node scripts/test-theme-math.mjs
import { readFileSync } from 'node:fs';
import { SCHEMES, contrast, mix, pageColors, parseColor, readableTint, themeLook } from '../src/themeMath.js';
import { PALETTES } from '../src/nitro.js';

let failures = 0;
let passes = 0;
const ok = (cond, msg) => {
  if (cond) passes++;
  else failures++;
  if (!cond) console.log('FAIL', msg);
};
const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---------- colors ----------
eq(parseColor('#abc'), [170, 187, 204], 'short hex');
eq(parseColor('#14284B'), [20, 40, 75], 'long hex, any case');
eq(parseColor('rgb(1, 2, 3)'), [1, 2, 3], 'rgb()');
eq(parseColor('rgba(10 20 30 / 50%)'), [10, 20, 30], 'rgba() with spaces');
eq(parseColor('hsl(10 50% 50%)'), null, 'hsl is not read (the CSS fallbacks apply)');
eq(parseColor(undefined), null, 'nothing');
ok(Math.abs(contrast([0, 0, 0], [255, 255, 255]) - 21) < 1e-9, 'black on white is 21:1');
eq(mix([255, 0, 0], [0, 0, 255], 0.25), [63.75, 0, 191.25], 'color-mix in srgb');

// ---------- the schemes match the CSS ----------
const css = readFileSync(new URL('../src/shell.css', import.meta.url), 'utf8');
const team = css.slice(css.indexOf('Team look (3.0)'));
const block = (start) => team.slice(team.indexOf(start), team.indexOf('}', team.indexOf(start)));
const light = block(':root {');
const dark = block(":root[data-theme='dark'] {");
for (const [scheme, text] of [
  ['light', light],
  ['dark', dark],
]) {
  for (const [key, name] of [
    ['bg', '--bg'],
    ['surface', '--surface'],
    ['surface2', '--surface-2'],
    ['text', '--text'],
    ['muted', '--muted'],
  ]) {
    const m = new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(text);
    eq(m && m[1], SCHEMES[scheme][key], `${scheme} ${name} matches shell.css`);
  }
}

// ---------- every theme reads well ----------
const CUSTOM = [
  { label: 'two colors', accent: '#f97316', colors: ['#f97316', '#22c55e'], tint: 24 },
  { label: 'three colors', accent: '#3b82f6', colors: ['#ef4444', '#eab308', '#3b82f6'], tint: 26 },
  { label: 'strong purple', accent: '#a855f7', colors: ['#a855f7', '#ec4899'], tint: 65 },
  { label: 'yellow at full strength', accent: '#eab308', colors: ['#eab308', '#facc15'], tint: 70 },
  { label: 'near-black at full strength', accent: '#111827', colors: ['#111827', '#1e3a8a'], tint: 70 },
  { label: 'white accent', accent: '#f8fafc', colors: ['#f8fafc', '#64748b'], tint: 40 },
  { label: 'black accent', accent: '#000000', colors: ['#000000'], tint: 30 },
  { label: 'surprise teal', accent: '#14b8a6', colors: ['#14b8a6', '#6366f1'], tint: 44 },
  { label: 'no strength', accent: '#22c55e', colors: ['#22c55e', '#0ea5e9'], tint: 0 },
];
const themes = [...PALETTES.filter((p) => p.id).map((p) => ({ ...p })), ...CUSTOM];
const rows = [];
for (const t of themes) {
  for (const scheme of ['light', 'dark']) {
    const s = SCHEMES[scheme];
    const look = themeLook(t, scheme);
    ok(look, `${t.label} ${scheme}: has a look`);
    if (!look) continue;
    ok(look.tint <= t.tint && look.tint >= 0, `${t.label} ${scheme}: strength never goes up`);
    const pages = pageColors(t.colors.map(parseColor), look.tint, parseColor(s.bg));
    const under = [...pages, parseColor(s.surface), parseColor(s.surface2), parseColor(s.bg)];
    const min = (c) => Math.min(...under.map((u) => contrast(parseColor(c), u)));
    const text = min(s.text);
    const muted = min(look.muted);
    const link = min(look.accent);
    const button = contrast([255, 255, 255], parseColor(look.button));
    ok(text >= 7, `${t.label} ${scheme}: body text ${text.toFixed(2)}:1`);
    ok(muted >= 4.5, `${t.label} ${scheme}: gray text ${muted.toFixed(2)}:1`);
    ok(link >= 4.5, `${t.label} ${scheme}: links ${link.toFixed(2)}:1`);
    ok(button >= 4.5, `${t.label} ${scheme}: button text ${button.toFixed(2)}:1`);
    ok(min(look.danger) >= 4.5, `${t.label} ${scheme}: red text ${min(look.danger).toFixed(2)}:1`);
    // A preset's own link and red text colors (--link, --danger-text).
    const i = scheme === 'light' ? 0 : 1;
    if (t.link) ok(min(t.link[i]) >= 4.5, `${t.label} ${scheme}: its link color ${min(t.link[i]).toFixed(2)}:1`);
    if (t.danger) ok(min(t.danger[i]) >= 4.5, `${t.label} ${scheme}: its red text ${min(t.danger[i]).toFixed(2)}:1`);
    rows.push(`${(t.label + ' ' + scheme).padEnd(34)} strength ${String(t.tint).padStart(2)}→${String(look.tint).padStart(2)}  text ${text.toFixed(2)}  gray ${muted.toFixed(2)}  links ${link.toFixed(2)}  buttons ${button.toFixed(2)}`);
  }
}
// Presets that already read well keep their strength (their look doesn't change).
for (const p of PALETTES.filter((x) => x.id)) {
  for (const scheme of ['light', 'dark']) eq(readableTint(p.colors.map(parseColor), p.tint, scheme), p.tint, `${p.label} ${scheme} keeps its strength`);
}
// Gray text that already reads well stays exactly the same.
eq(themeLook({ accent: '#14284b', colors: ['#f2f4f8'], tint: 0 }, 'light').muted, '#5d6879', 'plain page: gray text unchanged');
eq(themeLook({ accent: '#14284b', colors: ['#0a111d'], tint: 0 }, 'dark').muted, '#91a0b6', 'plain dark page: gray text unchanged');
// A team-navy accent needs no change.
eq(themeLook({ accent: '#14284b', colors: ['#14284b'], tint: 0 }, 'light').accent, '#14284b', 'navy accent unchanged');
eq(themeLook({ accent: 'not a color', colors: ['#fff'], tint: 10 }, 'light'), null, 'unreadable colors: no look (CSS fallbacks)');

// Every preset has a link and a red text color for light and dark.
for (const p of PALETTES) ok(p.link?.length === 2 && p.danger?.length === 2 && [...p.link, ...p.danger].every((c) => parseColor(c)), `${p.label}: link and red text colors, light and dark`);
// The team look's (no theme) are the CSS fallbacks, and read on its plain pages.
{
  const navy = PALETTES.find((p) => !p.id);
  const sec = css.slice(css.indexOf('Links and red text'));
  ok(sec.includes(`:root { --link: ${navy.link[0]}; --danger-text: ${navy.danger[0]}; }`), 'team light link and red text match shell.css');
  ok(sec.includes(`:root[data-theme='dark'] { --link: ${navy.link[1]}; --danger-text: ${navy.danger[1]}; }`), 'team dark link and red text match shell.css');
  for (const [i, scheme] of [[0, 'light'], [1, 'dark']]) {
    const s = SCHEMES[scheme];
    const under = [s.bg, s.surface, s.surface2].map(parseColor);
    const min = (c) => Math.min(...under.map((u) => contrast(parseColor(c), u)));
    ok(min(navy.link[i]) >= 4.5 && min(navy.danger[i]) >= 4.5, `team ${scheme}: link ${min(navy.link[i]).toFixed(2)}:1, red ${min(navy.danger[i]).toFixed(2)}:1`);
  }
}

if (process.argv.includes('-v')) console.log(rows.join('\n'));
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
