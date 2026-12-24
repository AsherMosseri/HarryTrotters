// How pages behave on every screen (the Dec 23 iPhone list): nothing drags
// sideways, every page and tab opens at the top, the keyboard waits for a tap,
// no contact AutoFill on the team's own fields, the offline label, no frost
// while typing, and no text selection on game buttons. What can run without a
// browser is here; the rest is in scripts/check-pages.mjs and
// scripts/check-keyboard.mjs (browser checks, run by hand: see their headers).
// Run: node scripts/test-page-behavior.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const walk = (dir) =>
  readdirSync(join(root, dir)).flatMap((f) => {
    const p = `${dir}/${f}`;
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
const jsx = walk('src').filter((p) => /\.(jsx|js)$/.test(p));
const css = walk('src').filter((p) => p.endsWith('.css'));

// ---------- 1. nothing drags sideways ----------
const styles = read('src/styles.css');
// Rules (selector → body) from a CSS file.
const rules = (text) => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const dateRule = rules(styles).find((r) => /input\[type='date'\]/.test(r.sel) && /input\[type='time'\]/.test(r.sel) && /input\[type='datetime-local'\]/.test(r.sel));
ok(!!dateRule, 'styles.css: one rule for every date and time box');
for (const decl of ['min-width: 0', 'max-width: 100%', '-webkit-appearance: none', 'appearance: none'])
  ok(!!dateRule && dateRule.body.includes(decl), `date and time boxes: ${decl} (iOS sizes them to their own text and won't shrink them)`);
const lock = rules(styles).find((r) => /overflow-x: hidden/.test(r.body) && /\.app-scroll\b/.test(r.sel));
ok(!!lock, 'styles.css: pages and pop-ups scroll up and down only (overflow-x: hidden)');
for (const box of ['.app-scroll', '.panel-backdrop.center > .dialog', '.sheet', '.panel-scroll', '.arc-sheet', '.dg-side'])
  ok(!!lock && lock.sel.split(',').map((x) => x.trim()).some((x) => x === box || x.startsWith(`${box}:not(`)), `locked to up and down: ${box}`);
ok(/export function installNoSideways\(/.test(read('src/keyboard.js')) && /installNoSideways\(\)/.test(read('src/main.jsx')), 'keyboard.js puts back a page iOS slid sideways to show a box (installNoSideways)');

// ---------- 2. every page and tab opens at the top ----------
const { tabScrollTarget } = await import('../src/openAtTop.js');
// A tab row at the top of the page (most of them): back to the very top.
eq(tabScrollTarget({ scrollTop: 900, natural: 60, viewHeight: 700 }), 0, 'a tab row near the top: the new tab opens at the top');
// A pinned (sticky) tab row: back to the top too.
eq(tabScrollTarget({ scrollTop: 900, natural: 900, viewHeight: 700, sticky: true }), 0, 'a pinned tab row: the new tab opens at the top');
// A tab row further down a long page, scrolled past it: the row comes up to the top, not the page's top.
eq(tabScrollTarget({ scrollTop: 1500, natural: 1200, viewHeight: 700 }), 1192, 'a tab row lower on the page, scrolled past: it comes to the top');
// …and when the row and what's under it are already on screen, nothing moves.
eq(tabScrollTarget({ scrollTop: 300, natural: 1200, viewHeight: 700 }), 300, 'a tab row lower on the page, on screen: nothing moves');
eq(tabScrollTarget({ scrollTop: 0, natural: 60, viewHeight: 700 }), 0, 'already at the top: stays');

const ws = read('src/components/Workspace.jsx');
ok(/shownView\.current = view;\s*\n\s*\/\/[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*if \(scrollRef\.current\) scrollRef\.current\.scrollTop = 0;/.test(ws), 'Workspace: a new page starts at the top of the shared scroll box');
const main = read('src/main.jsx');
ok(/installOpenAtTop\(\)/.test(main), 'main.jsx installs the tab rule (openAtTop.js)');
const dg = read('src/components/ElectricalEditor.jsx');
ok(/sideRef\.current\.scrollTop = 0/.test(dg) && /<aside className="dg-side" ref=\{sideRef\}/.test(dg), 'Electrical diagram: the panel under the drawing opens at its top');

done();
