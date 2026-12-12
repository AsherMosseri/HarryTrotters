// The 4.0 What's new tour in a real browser, in demo mode: the welcome sheet
// after updating, every step on phone and iPad, light and dark, a screenshot
// of each, no stuck step, no page errors, no sideways scroll, Escape and Skip
// putting back the screen you were on, Try it, and replays from the version
// log and Help. Needs a browser (not part of the test-*.mjs suite).
//
//   npx vite build && npx vite preview --port 5820 --strictPort &
//   node scripts/tour-browser.mjs --port 5820 --out /some/folder [--only phone-light]
import { createRequire } from 'module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const BASE = `http://localhost:${opt('port', 5820)}`;
const OUT = opt('out', '/tmp/tour-shots');
const ONLY = opt('only', '');
mkdirSync(OUT, { recursive: true });

const RUNS = [
  { name: 'phone-light', device: devices['iPhone 13'], scheme: 'light', phone: true },
  { name: 'phone-dark', device: devices['iPhone 13'], scheme: 'dark', phone: true },
  { name: 'ipad-light', device: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }, scheme: 'light' },
  { name: 'ipad-dark', device: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }, scheme: 'dark' },
].filter((r) => !ONLY || ONLY.split(',').includes(r.name));

let failures = 0;
let passes = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function closePopups(page) {
  for (let i = 0; i < 40; i++) {
    const ll = page.locator('.ll-backdrop');
    if (!(await ll.count())) {
      await sleep(500);
      if (!(await ll.count())) return;
    }
    const btn = ll.locator('button', { hasText: /^(Done|Close)$/ }).last();
    if (await btn.count()) await btn.click({ timeout: 2000 }).catch(() => {});
    await sleep(600);
  }
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.body.scrollWidth > window.innerWidth + 1);
const currentView = (page) => page.evaluate(() => sessionStorage.getItem('view') || 'today');

async function openHelp(page, phone) {
  await page.locator(phone ? '.me-btn' : '.me-chip').first().click();
  await page.locator('.me-list button', { hasText: /^Help$/ }).first().click();
  await page.locator('.dialog.help').waitFor({ timeout: 5000 });
}
async function goTo(page, phone, label) {
  if (phone) {
    const tab = page.locator('.phone-tabs button, nav button', { hasText: new RegExp(`^${label}$`) }).first();
    if (await tab.count()) return tab.click();
    await page.locator('button', { hasText: /^More$/ }).first().click();
    await page.locator('button', { hasText: new RegExp(`^${label}$`) }).last().click();
  } else await page.locator('.sidebar button, aside button', { hasText: new RegExp(`^${label}$`) }).first().click();
}

// Walks the tour from the card on screen to its end, a screenshot per step.
async function walk(page, run, tag, { stopAt = 0, tryAt = '' } = {}) {
  const seen = [];
  for (let i = 0; i < 25; i++) {
    const gone = await page.locator('.tour').count();
    if (!gone) break;
    const ready = page.locator('.tour-card:not(.moving) .tour-title');
    try {
      await ready.waitFor({ timeout: 12000 });
    } catch {
      check(false, `${run.name} ${tag}: step ${i + 1} got stuck`);
      await page.screenshot({ path: `${OUT}/${run.name}-${tag}-stuck-${i + 1}.png` });
      return seen;
    }
    await sleep(700);
    const title = await ready.innerText();
    if (seen.at(-1) === title) {
      await sleep(300);
      continue;
    }
    seen.push(title);
    const file = `${OUT}/${run.name}-${tag}-${String(seen.length).padStart(2, '0')}-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    await page.screenshot({ path: file });
    check(!(await sideways(page)), `${run.name} ${tag}: no sideways scroll at "${title}"`);
    // The card sits on screen.
    const box = await page.locator('.tour-card').boundingBox();
    const vp = page.viewportSize();
    check(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1, `${run.name} ${tag}: the card is on screen at "${title}"`);
    if (stopAt && seen.length === stopAt) return seen;
    if (tryAt && title === tryAt) {
      await page.locator('.tour-tryit').click();
      await sleep(900);
      continue;
    }
    const next = page.locator('.tour-next');
    await next.click();
  }
  return seen;
}

const browser = await chromium.launch();
for (const run of RUNS) {
  const context = await browser.newContext({ ...run.device, colorScheme: run.scheme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // The first run starts as if just updated from 3.12 (the welcome sheet);
  // the rest as up to date.
  const welcome = run === RUNS[0] || run.name === 'ipad-light';
  await context.addInitScript((seen) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('welcome-seen-v1', 'true');
    localStorage.setItem('seen-version', JSON.stringify(seen));
    localStorage.setItem('seen-log-3.0', 'true');
    localStorage.setItem('versions-renumbered', '1');
    localStorage.setItem('v246-merged', '1');
    localStorage.setItem('theme', JSON.stringify('system'));
  }, welcome ? '3.12.0' : '4.0.0');
  await page.goto(`${BASE}/?demo`);
  await page.locator('.app').waitFor({ timeout: 30000 });
  await sleep(2500);
  await closePopups(page);
  // The coin season card (demo's season) comes before the sheet.
  for (let i = 0; i < 3; i++) {
    const s = page.locator('.dialog button', { hasText: /^(Got it|Let’s go|Close|OK)$/ });
    if (!(await page.locator('.tour-welcome').count()) && (await s.count()) && !(await page.locator('.dialog.help').count())) {
      await s.first().click().catch(() => {});
      await sleep(500);
      await closePopups(page);
    }
  }

  if (welcome) {
    const sheet = page.locator('.tour-welcome');
    await sheet.waitFor({ timeout: 8000 }).catch(() => {});
    check(await sheet.count(), `${run.name}: the welcome sheet shows after updating`);
    await page.screenshot({ path: `${OUT}/${run.name}-00-welcome.png` });
    check(!(await page.locator('.whats-new').count()), `${run.name}: no text card under it`);
    await page.locator('.tour-start').click();
    const steps = await walk(page, run, 'tour', { tryAt: 'Candy shop' });
    console.log(`${run.name} steps:`, steps.join(' · '));
    check(steps.length >= 8, `${run.name}: walked ${steps.length} steps`);
    check(!(await page.locator('.tour').count()), `${run.name}: the tour closes after Done`);
    check((await currentView(page)) === 'today', `${run.name}: back on Today after the tour`);
    await sleep(600);
    check(!(await page.locator('.tour-welcome').count()), `${run.name}: the sheet doesn't come back (seen)`);
    check(!(await page.locator('.games-picker').count()), `${run.name}: the picker is closed after the tour`);
  } else {
    // Help, from another page: Escape partway puts Shifts and Help back.
    await goTo(page, run.phone, 'Shifts');
    await sleep(800);
    await closePopups(page);
    await openHelp(page, run.phone);
    const chip = page.locator('.tour-chip');
    check(await chip.count(), `${run.name}: Help has Show me 4.0`);
    await sleep(1500);
    await page.screenshot({ path: `${OUT}/${run.name}-help.png` });
    await chip.click();
    const steps = await walk(page, run, 'tour', { stopAt: 4 });
    check(steps.length === 4, `${run.name}: four steps in before Escape`);
    await page.keyboard.press('Escape');
    await sleep(800);
    check(!(await page.locator('.tour').count()), `${run.name}: Escape closes the tour`);
    check((await currentView(page)) === 'shifts', `${run.name}: Escape puts back Shifts`);
    check(await page.locator('.dialog.help').count(), `${run.name}: and Help, where it started`);
    check(!(await page.locator('.games-picker').count()), `${run.name}: the picker is closed`);
    await sleep(1500);
    await page.screenshot({ path: `${OUT}/${run.name}-after-escape.png` });
    // From the version log: the tour button first, Skip on step 2 puts the log back.
    await page.locator('.dialog.help .version-chip').first().click();
    await page.locator('.version-log').waitFor({ timeout: 5000 });
    const btn = page.locator('.version-log .version-tour .btn');
    check(await btn.count(), `${run.name}: the log shows 4.0's tour button`);
    check(await page.locator('.version-log .version-details').count(), `${run.name}: and its list under Details`);
    await sleep(1500);
    await page.screenshot({ path: `${OUT}/${run.name}-log.png` });
    await btn.first().click();
    await walk(page, run, 'replay', { stopAt: 2 });
    await page.locator('.tour-skip').click();
    await sleep(800);
    check(!(await page.locator('.tour').count()), `${run.name}: Skip closes the tour`);
    check((await currentView(page)) === 'shifts', `${run.name}: Skip puts back Shifts`);
    check(await page.locator('.version-log').count(), `${run.name}: and the log`);
    // The full tour from the log, to the end, once more.
    await page.locator('.version-log .version-tour .btn').first().click();
    const all = await walk(page, run, 'full');
    console.log(`${run.name} steps:`, all.join(' · '));
    check(all.length >= 8, `${run.name}: walked ${all.length} steps`);
    check((await currentView(page)) === 'shifts', `${run.name}: back on Shifts after Done`);
  }
  check(!(await sideways(page)), `${run.name}: no sideways scroll at the end`);
  check(errors.length === 0, `${run.name}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await context.close();
}
// A teammate without 4.0 (demo=member): no welcome sheet and no tour in Help.
{
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('welcome-seen-v1', 'true');
    localStorage.setItem('seen-version', JSON.stringify('3.11.0'));
    localStorage.setItem('seen-log-3.0', 'true');
    localStorage.setItem('versions-renumbered', '1');
    localStorage.setItem('v246-merged', '1');
  });
  await page.goto(`${BASE}/?demo=member`);
  await page.locator('.app').waitFor({ timeout: 30000 });
  await sleep(2500);
  await closePopups(page);
  check(!(await page.locator('.tour-welcome').count()), 'member without 4.0: no welcome sheet');
  const card = await page.locator('.whats-new').count();
  check(card > 0, 'member without 4.0: the text card for 3.12 as before');
  await page.screenshot({ path: `${OUT}/member-whatsnew.png` });
  await page.keyboard.press('Escape');
  await sleep(400);
  await closePopups(page);
  await openHelp(page, true);
  check(!(await page.locator('.tour-chip').count()), 'member without 4.0: no tour in Help');
  check(errors.length === 0, `member: no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await context.close();
}
await browser.close();
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
