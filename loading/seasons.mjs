// The seasons' loading screens (4.0). Each is one entry here and one file
// next to this one: its styles and its picture, put in index.html (so it's
// there with the first paint) as a <template> that costs nothing until
// index.html's own script picks it. No entry for today: the plain one.
//   months: when it's on (1 is January), the same as the app's own season
//           (functions/shared/winter.js inSeason; scripts/test-loading.mjs checks)
//   file:   what's drawn; build(text) fills in what's worked out
import { readFileSync } from 'node:fs';
import { GROUND, LEGS, SPEED, STRIDE, gallopCss, landings, standing, turns } from './gallop.mjs';

const n = (x, d = 3) => String(Number(x.toFixed(d))).replace(/^(-?)0\./, '$1.');
const em = (units) => `${n(units / 10)}em`;

// ---------- winter: the robot horse ----------
const BONES = {
  // Hind: thigh, gaskin, cannon with the hoof. Front: forearm, cannon, pastern with the hoof.
  hu: '<path d="M-17-8C-20 12-10 34-6.500 50H6.500C10 34 19 12 15-10 8-19-11-18-17-8Z"/><path class="w" d="M9-8C13 10 7 26 3 44 4 26 6 8 4-10Z"/>',
  hm: '<path d="M-8 0C-8 14-5 30-4.500 46H4.500C6 30 9 13 7.500-2Z"/><path class="w" d="M3 6C4 18 3 28 1.500 40 1 28 0 16 0 6Z"/>',
  hl: '<path d="M-5 0-4 22-5 27-8 36H9L5.5 26 4 21 5 0Z"/><path class="k" d="M-5 27.500-8.400 36.500H9.400L5.500 27Z"/>',
  fu: '<path d="M-11-8C-12 12-7 34-5.500 50H5.500C8 34 13 10 11-8 6-15-7-15-11-8Z"/><path class="w" d="M6-6C8 10 5 26 2.500 44 3 26 2 8 1-8Z"/>',
  fm: '<path d="M-6.500 0C-6 14-4.500 28-4 44H4C5 28 7 13 6.500-1Z"/><path class="w" d="M2.500 6C3.500 18 2.500 26 1.500 38 .5 26 0 16 0 6Z"/>',
  fl: '<path d="M-4.500 0-4 10-5 15-7.500 24H8.500L5.500 14 4.500 10V0Z"/><path class="k" d="M-5 15.500-7.900 24.500H8.900L5.500 15Z"/>',
};
const bone = (id) => `<svg viewBox="0 0 10 10" width="1em" height="1em">${BONES[id]}</svg>`;
const joint = '<svg viewBox="0 0 10 10" width="1em" height="1em"><use href="#wnj"/></svg>';
function legHtml(name) {
  const { at, bones } = LEGS[name];
  const kind = name[1];
  const still = turns(standing(name));
  // The turn is how it stands; the gallop's keyframes go over it.
  const part = (i) => `${name}${'uml'[i]};transform:rotate(${n(still[i], 1)}deg)`;
  return (
    `<div class="leg" style="left:${em(at[0])};top:${em(at[1])}"><div style="animation-name:${part(0)}">` +
    `<div style="top:${em(bones[0])};animation-name:${part(1)}"><div style="top:${em(bones[1])};animation-name:${part(2)}">${bone(`${kind}l`)}</div>${bone(`${kind}m`)}${joint}</div>` +
    `${bone(`${kind}u`)}</div></div>`
  );
}
// Blades along the crest of the neck, as on the logo, and a tail of longer
// ones. Each swings a little after the one before it.
const MANE = [[24, -106, 8, 0.8], [6, -92, 0, 0.95], [-8, -72, -8, 1], [-19, -52, -14, 1], [-30, -36, -18, 0.95], [-42, -24, -24, 0.85]];
const TAIL = [[-100, -30, 6, 1.35], [-103, -22, -12, 1.55], [-103, -14, -30, 1.4], [-101, -6, -48, 1.1]];
const blade = (cls, [x, y, turn, size], late) =>
  `<div class="${cls}" style="left:${em(x)};top:${em(y)};animation-delay:${n(-STRIDE * (1 - late))}s"><svg viewBox="0 0 10 10" width="1em" height="1em"><use href="#wnb" transform="rotate(${turn}) scale(${size})"/></svg></div>`;
const maneHtml = () => MANE.map((b, i) => blade('bl', b, 0.15 + i * 0.07)).join('');
const tailHtml = () => TAIL.map((b, i) => blade('tl', b, 0.3 + i * 0.08)).join('');
const puffs = () =>
  Object.values(landings)
    .map(({ at, x }) => `<div class="pf" style="left:${em(x)};top:0;animation-delay:${n(STRIDE * (at - 1))}s"><svg viewBox="0 0 10 10" width="1em" height="1em"><use href="#wnc"/></svg></div>`)
    .join('');
// Two strips of hoofprints, one per pair of legs: each print passes the strip's
// right edge just as its hoof lands there.
const prints = () =>
  [['nh', 'fh'], ['nf', 'ff']]
    .map((pair) => {
      const edge = Math.max(...pair.map((l) => landings[l].x)) + 4;
      const spots = pair.flatMap((l) => {
        const first = landings[l].x + SPEED * landings[l].at - (edge - 300);
        return [first % SPEED, (first % SPEED) + SPEED].map((x) => `<ellipse cx="${n(x, 0)}" cy="${l[0] === 'n' ? 5 : 2.5}" rx="7" ry="1.900"/>`);
      });
      return `<div class="pr" style="left:${em(edge - 300)}"><div><svg viewBox="0 0 760 10" width="76em" height="1em" fill="var(--h2)" opacity=".8">${spots.join('')}</svg></div></div>`;
    })
    .join('');

// The ground's tile is two strides long, so it goes by at exactly the speed the
// planted hooves go back.
const TILE = SPEED * 2;
function winter(text) {
  return text
    .replace(/@4([\s\S]*?)@(?=<\/div>)/g, (_, tile) => tile.repeat(4))
    .replace('@GALLOP@', gallopCss())
    .replace('@PRINTS@', prints())
    .replace('@PUFFS@', puffs())
    .replace('@TAIL@', tailHtml())
    .replace('@MANE@', maneHtml())
    .replace(/@LEG:(\w\w)@/g, (_, l) => legHtml(l))
    .replaceAll('@TILEU@', String(TILE))
    .replaceAll('@TILE@', n(TILE / 10))
    .replaceAll('@STEP@', n(SPEED / 10))
    .replaceAll('@STRIDE@', n(STRIDE))
    .replaceAll('@GROUND@', n(STRIDE * 2))
    .replace('</style>', '  .wn .leg path { fill: url(#wnl); stroke: var(--d); stroke-width: 1.8; stroke-linejoin: round; }\n  .wn .leg .w { fill: #fff; stroke: none; opacity: 0.85; }\n  .wn .leg .k { fill: var(--d); }\n  .wn .fa path { fill: url(#wnf); }\n  .wn .fa .w { opacity: 0.12; }\n</style>');
}

export const SEASONS = [{ id: 'winter', months: [12, 1, 2], file: 'winter.html', build: winter }];

// What index.html gets for them: small enough to be worth it (comments and
// spacing dropped).
const squeeze = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/(\d\.\d*?)0+(?=\D)/g, (m, a) => a.replace(/\.$/, ''))
    .replace(/([\s,(:-])0\.(?=\d)/g, '$1.')
    .replace(/>\s+</g, '><')
    .replace(/\s*\/>/g, '/>')
    .replace(/([{;,]) +/g, '$1')
    .replace(/ +([{}])/g, '$1')
    .replace(/;}/g, '}')
    .replace(/\n/g, '');
export const seasonHtml = (s) => squeeze(s.build(readFileSync(new URL(s.file, import.meta.url), 'utf8')));
export const withSeasons = (html) =>
  html
    .replace('<!--seasons-->', () => SEASONS.map((s) => `<template id="season-${s.id}">${seasonHtml(s)}</template>`).join('\n    '))
    .replace('/*seasons*/ {}', () => JSON.stringify(Object.fromEntries(SEASONS.flatMap((s) => s.months.map((m) => [m, s.id])))));
export { GROUND };
