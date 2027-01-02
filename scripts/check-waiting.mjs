// What every page says while the team's data is still on its way: nothing that
// may not be true ("No tasks yet", "Adopt a pet", "0 of 3 done"). A build of
// the demo whose lists never answer (src/data/heard.js is the only thing
// changed), every tab, with and without 4.0. Then the same pages with their
// lists in: they still say it when it's so, and no placeholder is left.
//
//   node scripts/check-waiting.mjs [--dir DIR] [--shots DIR] [--port 5642] [--only view,view] [--list]
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { playwright, site, sleep } from './first-open-kit.mjs';

const argv = process.argv.slice(2);
const opt = (name, def) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : def);
const root = fileURLToPath(new URL('..', import.meta.url));
const DIR = opt('dir') || mkdtempSync(join(tmpdir(), 'waiting-'));
const SHOTS = opt('shots');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ?hold=A|B: subscribeA and subscribeB are asked and never answer.
const hold = {
  name: 'hold',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/src/data/heard.js')) return null;
    const a = 'const wrapped = function (...args) {';
    if (!code.includes(a)) throw new Error('check-waiting.mjs: heard.js no longer has the line it changes');
    return {
      code: code.replace(a, () => `${a}
        const re = new URLSearchParams(location.search).get('hold');
        if (re && new RegExp('^subscribe(' + re + ')$').test(name)) {
          const call = { name, key: name, parts: [], heard: false, sure: false };
          of(name).calls.add(call);
          return () => (of(name).calls.delete(call), work(name));
        }`),
      map: null,
    };
  },
};
if (!existsSync(join(DIR, 'index.html'))) await build({ root, logLevel: 'error', plugins: [hold], build: { outDir: DIR, emptyOutDir: true } });

let failed = 0;
let passed = 0;
const check = (ok, msg) => {
  if (ok) passed++;
  else failed++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
const live = await site(DIR);
const browser = await playwright().chromium.launch();
// Who's who, and what's on: known. Everything else isn't in yet.
const HOLD = '(?!Tasks$|Names$|Managers$|Member$|Controls$|Shutdown$|People$|Roles$|Settings$|Seen$|DisplayNames$|Seasons$|WishCategories$).*';
const VIEWS = ['today', 'board', 'table', 'milestones', 'checklists', 'parts', 'shifts', 'runs', 'chat', 'arcade', 'lablog', 'market', 'team', 'robot', 'resources', 'scout', 'judging', 'outreach', 'learn'];
// Says there's none of something, or how much there is of it.
const CLAIM = String.raw`(^|[^\w])(no|none|nobody|nothing|not (?:in|here|yet|started)|adopt|add (?:the|your) first|start (?:the|your) first|quiet week|caught up|same as (?:this time )?last week|yet)([^\w]|$)|(^|\s)0(?:\.0)?(?:\s?\/\s?\d+|%| (?:of|this|today|coins|tasks|done|items|parts|hours|owners|h\b))`;
// Ways of saying "no" that aren't about what's in a list. One line each, on purpose.
const FINE = [
  /Nothing here buys anything/i, // Market's own rule
  /^Parts not here yet$/i, // a label: its count has a stand-in
  /^Race to type a sentence\. No pasting/i,
  /^The team.s lab time fills the meter/i,
  /Nobody sees one until you approve it/i,
  /It.s all for show; none of/i,
  /^New to this\? Try counting, nothing is saved$/i,
];
// Learn's numbers come from its own request, not a list; it says – until then.
const OTHER = ['learn'];
const only = opt('only')?.split(',');
const see = async (query, view, hold) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route(/^https:\/\//, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${live.port}/?demo${query}&open=view:${view}${hold ? `&hold=${encodeURIComponent(hold)}` : ''}`);
  await page.waitForFunction(() => document.querySelector('.app') && !document.getElementById('splash'), null, { timeout: 30000 }).catch(() => {});
  await sleep(1500);
  const said = await page.evaluate(
    ([claim, fine]) => {
      const main = document.querySelector('.app-scroll') || document.querySelector('.app') || document.body;
      const shows = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
      const lines = [];
      for (const e of main.querySelectorAll('*')) {
        const text = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
        if (text && shows(e) && !e.closest('.demo-bar, .ad, [data-example]')) lines.push(text);
      }
      const whole = [...new Set([...main.innerText.split('\n').map((x) => x.trim()), ...lines])];
      const re = new RegExp(claim, 'i');
      const coins = [...document.querySelectorAll('.mk-balance, .arc-coin-text, .coin-pill')].filter(shows).map((e) => e.innerText.replace(/\s+/g, ' ')).filter((t) => /\d/.test(t)).map((t) => `coins: ${t}`);
      return { coins, claims: whole.filter((l) => re.test(l) && l.length < 200 && !fine.some((f) => new RegExp(f, 'i').test(l))).slice(0, 14), waits: [...main.querySelectorAll('.quiet-wait')].filter(shows).length, words: main.innerText.trim().length };
    },
    [CLAIM, FINE.map((f) => f.source)],
  );
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${hold ? 'held' : 'in'}${query.replace('=', '-').replace('&', '-')}-${view}.png`) });
  await ctx.close();
  return { ...said, errors };
};
for (const [who, query] of [['3.12', '=member'], ['4.0', '']])
  for (const view of VIEWS) {
    if (only && !only.includes(view)) continue;
    const held = await see(query, view, HOLD);
    if (OTHER.includes(view)) held.claims = [];
    held.claims.push(...held.coins);
    check(!held.claims.length && !held.errors.length, `${who} ${view}, its lists not in yet: ${held.claims.length ? held.claims.map((c) => `“${c.slice(0, 90)}”`).join(' ') : 'nothing untrue'}${held.errors.length ? ` ERROR ${held.errors[0].slice(0, 200)}` : ''}`);
    const there = await see(query, view);
    check(!there.waits && !there.errors.length && there.words > 20, `${who} ${view}, all in: no placeholder left (${there.waits})${there.errors.length ? ` ERROR ${there.errors[0].slice(0, 200)}` : ''}`);
  }
await browser.close();
live.close();
if (!opt('dir')) rmSync(DIR, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
