// Browser check for the owner's Controls (src/components/ControlsPage.jsx and
// src/controlsPage) in the demo: pages and Back, search that flips the right
// switch, a group with some off, Escape, and that launching 4.0 takes three
// taps and Cancel changes nothing. Then how it fits, on every size.
//   node node_modules/vite/bin/vite.js --port 5646 --strictPort   (in another shell)
//   node scripts/check-controls.mjs --port 5646 [--out DIR]
import { createRequire } from 'node:module';
import { checks } from './assert.mjs';

const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright');
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const BASE = `http://localhost:${arg('port', '5646')}/?demo&open=view:home`;
const OUT = arg('out', '');
const { eq, ok, done } = checks();
const SEED = { 'welcome-seen-v1': '1', 'seen-version': '"4.0.0"', 'seen-log-3.0': '1', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' };
const MIXED = { off: ['fonts', 'borders', 'everyone', 'bigWins'], tabsOff: ['judging'] };

const browser = await chromium.launch();
// The demo's saved state, and what Controls has saved in it.
const demo = (page) => page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => localStorage[x].length > 5000 && localStorage[x].includes('"tasks"'));
  return JSON.parse(localStorage[k]).controls || {};
});
const errors = [];
async function open({ w = 1180, h = 820, scheme = 'light', controls = null, reduce = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: w < 1300, reducedMotion: reduce ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
  await ctx.route(/^https:\/\//, (r) => r.abort());
  await ctx.addInitScript((keep) => {
    for (const [k, v] of Object.entries(keep)) if (localStorage.getItem(k) == null) localStorage.setItem(k, v);
  }, SEED);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${w}: ${e.message}`));
  await page.goto(BASE);
  await page.locator('.app').waitFor({ timeout: 60000 });
  if (controls) {
    await page.waitForFunction(() => Object.keys(localStorage).some((x) => localStorage[x].length > 5000 && localStorage[x].includes('"tasks"')));
    // Put in as the page starts, before the app reads it: any earlier and the
    // app's own save would go over it.
    await ctx.addInitScript((c) => {
      if (sessionStorage.getItem('controls-in')) return;
      const k = Object.keys(localStorage).find((x) => localStorage[x].length > 5000 && localStorage[x].includes('"tasks"'));
      if (!k) return;
      sessionStorage.setItem('controls-in', '1');
      const s = JSON.parse(localStorage[k]);
      s.controls = { ...s.controls, ...c };
      localStorage[k] = JSON.stringify(s);
    }, controls);
    await page.reload();
    await page.locator('.app').waitFor({ timeout: 60000 });
  }
  await page.waitForTimeout(1200);
  await page.locator('.phone-top .me-btn:visible, .me-chip:visible').first().click();
  await page.locator('button:visible', { hasText: /^Controls/ }).first().click();
  await page.locator('.controls-page').waitFor();
  await page.waitForTimeout(350);
  return { ctx, page, box: page.locator('.controls-page') };
}
const title = (box) => box.locator('.panel-head h2').textContent();
const focused = (page) => page.evaluate(() => document.activeElement?.closest('[data-page]')?.dataset.page || document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName);
const settle = (page) => page.waitForTimeout(420); // a tap in a page's first 350 ms doesn't count
const flipIn = (box, id) => box.locator(`[data-item="${id}"] .ctl-switch`).first();
const ask = (page) => page.locator('[role=alertdialog], [role=dialog]:not(.controls-page)').last();
const sorted = (a = []) => [...a].sort();

// ---------- list, page, Back ----------
{
  const { ctx, page, box } = await open({ h: 600 });
  eq(await title(box), 'Controls', 'it opens on the list');
  ok(await box.locator('.help-scroll > :first-child').evaluate((e) => e.matches('.ctl-hero') && /Launch 4\.0/.test(e.textContent)), 'Launch 4.0 is the first thing on it');
  const more = box.locator('[data-page=more]');
  await more.scrollIntoViewIfNeeded();
  const was = await box.locator('.help-scroll').evaluate((e) => e.scrollTop);
  ok(was > 50, `(scrolled down ${was})`);
  await more.click();
  await settle(page);
  eq(await title(box), 'More', 'a row opens its page');
  eq(await box.locator('.help-scroll').evaluate((e) => e.scrollTop), 0, '…at the top');
  await box.locator('.help-back').click();
  await settle(page);
  eq([await title(box), await focused(page)], ['Controls', 'more'], 'Back: the list, on the row that opened it');
  ok(Math.abs((await box.locator('.help-scroll').evaluate((e) => e.scrollTop)) - was) <= 1, '…scrolled where it was');

  // Escape: one page at a time, then it closes.
  await box.locator('[data-page=coins]').click();
  await settle(page);
  await box.locator('[data-page=loans]').click();
  await settle(page);
  eq(await title(box), 'Loan settings', 'a page inside a page');
  await page.keyboard.press('Escape');
  await settle(page);
  eq([await title(box), await focused(page)], ['Coins and Arcade', 'loans'], 'Escape: back one page');
  await page.keyboard.press('Escape');
  await settle(page);
  eq([await title(box), await focused(page)], ['Controls', 'coins'], 'Escape again: the list');
  // What opens over it closes first.
  await box.locator('[data-page=shutdown]').click();
  await settle(page);
  eq(await page.locator('[role=dialog]').count(), 2, 'Shutdown opens over it');
  await page.keyboard.press('Escape');
  await settle(page);
  eq([await page.locator('[role=dialog]').count(), await focused(page)], [1, 'shutdown'], 'Escape: just that one closes, back on its row');
  await page.keyboard.press('Escape');
  await settle(page);
  eq(await box.count(), 0, 'Escape on the list closes Controls');
  await ctx.close();
}

// ---------- search flips the right one, and Undo ----------
{
  const { ctx, page, box } = await open({ controls: MIXED });
  const start = await demo(page);
  eq([sorted(start.off), start.tabsOff], [sorted(MIXED.off), MIXED.tabsOff], '(starts with some off)');
  const search = box.locator('input[type=search]');
  await search.fill('gifs');
  await settle(page);
  eq(await box.locator('.ctl-found [data-item]').first().getAttribute('data-item'), 'off-gifs', '“gifs”: GIFs first');
  await flipIn(box, 'off-gifs').click();
  await settle(page);
  const now = await demo(page);
  eq([sorted(now.off), now.tabsOff, now.channelsOff || []], [sorted([...MIXED.off, 'gifs']), ['judging'], start.channelsOff || []], 'flipped from search: GIFs off, nothing else');
  await page.locator('button:visible', { hasText: /^Undo$/ }).click();
  await settle(page);
  eq(sorted((await demo(page)).off), sorted(MIXED.off), 'Undo: as it was');
  await search.fill('judging');
  await settle(page);
  await flipIn(box, 'tabsOff-judging').click();
  await settle(page);
  eq((await demo(page)).tabsOff, [], 'a tab, on again from search');
  await search.fill('zzzz');
  await settle(page);
  ok(/Nothing called/.test(await box.textContent()), 'nothing found: says so');
  await box.locator('.help-none button').click();
  await settle(page);
  eq(await box.locator('[data-page=tabs]').count(), 1, '…and “See everything” brings the list back');
  await ctx.close();
}

// ---------- a group with some off ----------
{
  const { ctx, page, box } = await open({ controls: MIXED });
  ok(/2 off/.test(await box.locator('[data-page=looks]').textContent()), 'the front says how many are off');
  await box.locator('[data-page=looks]').click();
  await settle(page);
  const g = box.locator('[data-item=g-looks]');
  ok(/2 of 9 off/.test(await g.textContent()), 'the group says 2 of 9 off');
  eq(await g.locator('.ctl-switch input').first().evaluate((e) => e.indeterminate), true, 'its switch is in between');
  eq(await g.locator('.ctl-subs').count(), 0, 'one by one is folded');
  const before = await demo(page);
  await g.locator('.ctl-switch').first().click();
  await settle(page);
  ok(/changes all 9/.test(await ask(page).textContent()), 'its switch says it changes all 9 first');
  await ask(page).locator('button', { hasText: /^Cancel$/ }).click();
  await settle(page);
  eq(await demo(page), before, 'Cancel: nothing changed');
  await g.locator('.ctl-switch').first().click();
  await settle(page);
  await ask(page).locator('button', { hasText: /^Turn all on$/ }).click();
  await settle(page);
  eq(sorted((await demo(page)).off), ['bigWins', 'everyone'], 'all on: only its own came back');
  await page.locator('button:visible', { hasText: /^Undo$/ }).click();
  await settle(page);
  eq(sorted((await demo(page)).off), sorted(MIXED.off), 'Undo: the same two are off');
  await g.locator('.ctl-fold').click();
  await settle(page);
  eq(await g.locator('.ctl-subs .ctl-switch').count(), 9, 'one by one: all 9');
  await g.locator('.ctl-subs .ctl-line', { hasText: /^Name fonts/ }).locator('.ctl-switch').click();
  await settle(page);
  eq(sorted((await demo(page)).off), sorted(['borders', 'everyone', 'bigWins']), 'one of them changes just that one');
  // A whole group off asks first.
  const pics = box.locator('[data-item=g-pictures]');
  const held = await demo(page);
  await pics.locator('.ctl-switch').first().click();
  await settle(page);
  ok(/Turn off all of/.test(await ask(page).textContent()), 'a whole group off asks first');
  eq(await demo(page), held, '…and nothing has changed yet');
  await ask(page).locator('button', { hasText: /^Turn all off$/ }).click();
  await settle(page);
  eq(sorted((await demo(page)).off), sorted([...held.off, 'profilePictures', 'gifAvatars']), '…then both are off');
  await ctx.close();
}

// ---------- a double tap, and switches that are off for the owner too ----------
{
  const { ctx, page, box } = await open({ controls: { ...MIXED, applyToMe: true } });
  const r = await box.locator('[data-page="tabs"]').boundingBox();
  for (const part of [0.5, 0.8, 0.93, 0.97]) {
    await page.mouse.dblclick(r.x + r.width * part, r.y + r.height / 2);
    await settle(page);
    eq((await demo(page)).tabsOff, ['judging'], `double tap on Tabs at ${part}: nothing switched`);
    await page.keyboard.press('Escape');
    await settle(page);
  }
  await box.locator('[data-page="chat"]').click();
  await settle(page);
  await box.locator('[data-item="g-channels"] .ctl-fold').click();
  const general = box.locator('[data-item="g-channels"] .ctl-subs .ctl-line', { hasText: '#general' });
  await general.locator('.ctl-switch').click();
  await settle(page);
  eq((await demo(page)).channelsOff, ['general'], 'Apply to me too, #general off');
  eq(await general.locator('input').isChecked(), false, '…it’s still listed, as off');
  await page.keyboard.press('Escape');
  await settle(page);
  ok(/2 off/.test(await box.locator('[data-page="chat"]').textContent()), '…and the front counts it');
  await box.locator('[data-page="chat"]').click();
  await settle(page);
  await box.locator('[data-item="g-channels"] .ctl-fold').click();
  await general.locator('.ctl-switch').click();
  await settle(page);
  eq((await demo(page)).channelsOff, [], '…and it can be turned back on');
  const some = box.locator('[data-item="g-mentions"] > .ctl-line input');
  await box.locator('[data-item="g-mentions"] > .ctl-line .ctl-switch').click();
  await page.locator('button:visible', { hasText: /^Cancel$/ }).last().click();
  await settle(page);
  eq(await some.evaluate((el) => el.indeterminate), true, 'a mixed group, canceled: still mixed for a screen reader');
  await ctx.close();
}

// ---------- launching takes three taps ----------
{
  const { ctx, page, box } = await open();
  const before = await demo(page);
  ok(!before.v4Live, '(4.0 isn’t live)');
  await box.locator('.ctl-hero button').click();
  await settle(page);
  eq(await title(box), 'Launch 4.0', 'one: the card opens the launch page');
  eq(await demo(page), before, '…and that’s all it does');
  eq(await box.locator('.ctl-film button', { hasText: /^Play it for everyone/ }).isDisabled(), true, 'the film can’t be played for everyone before the launch');
  await box.locator('.ctl-four button', { hasText: /^Launch 4\.0 for everyone/ }).click();
  await settle(page);
  const confirm = box.locator('.ctl-four .cs-reset-box');
  eq(await confirm.count(), 1, 'two: the button asks');
  eq(await confirm.locator('input[type=checkbox]').count(), 1, '…with the new-season choice');
  ok(await confirm.evaluate((e) => e.contains(document.activeElement)), '…and the keyboard is on the question');
  eq(await demo(page), before, '…nothing has changed yet');
  if (OUT) await page.screenshot({ path: `${OUT}/launch-ask.png` });
  await confirm.locator('button', { hasText: /^Cancel$/ }).click();
  await settle(page);
  eq([await confirm.count(), await demo(page)], [0, before], 'Cancel: nothing changed');
  eq(await page.evaluate(() => /Launch 4\.0 for everyone/.test(document.activeElement.textContent)), true, '…and it’s back on the button');
  // An open question is still there after going back a page.
  await box.locator('.ctl-four button', { hasText: /^Launch 4\.0 for everyone/ }).click();
  await box.locator('.help-back').click();
  await settle(page);
  await box.locator('.ctl-hero button').click();
  await settle(page);
  eq(await confirm.count(), 1, 'going back a page and in again keeps where it was');
  await confirm.locator('button', { hasText: /^Launch 4\.0$/ }).click();
  await page.waitForFunction(() => /4\.0 is on for everyone/.test(document.querySelector('.ctl-four h3')?.textContent || ''), null, { timeout: 15000 });
  eq((await demo(page)).v4Live, true, 'three: launched (in the demo)');
  // The new coin season's own pop-up, that everyone gets.
  await page.locator('button:visible', { hasText: /^Got it$/ }).click();
  await settle(page);
  await box.locator('.help-back').click();
  await settle(page);
  ok(/Play the launch film/.test(await box.locator('.ctl-hero').textContent()), 'after it: the card is the film’s');
  await box.locator('.ctl-hero button').click();
  await settle(page);
  eq(await box.locator('.ctl-film button', { hasText: /^Play it for everyone/ }).isDisabled(), false, 'and the film can be played now');
  // Turning it back off asks first.
  await box.locator('.ctl-four button', { hasText: /^Turn 4\.0 back off/ }).click();
  await settle(page);
  await ask(page).locator('button', { hasText: /^Cancel$/ }).click();
  await settle(page);
  eq((await demo(page)).v4Live, true, 'turning it back off asks first');
  await ctx.close();
}

// ---------- it fits, on every size, light and dark ----------
const PAGES = [['tabs'], ['chat'], ['looks'], ['coins'], ['coins', 'loans'], ['coins', 'cointools'], ['coins', 'season'], ['lab'], ['ads'], ['people'], ['accounts'], ['launch'], ['more'], ['more', 'gifs'], ['more', 'move']];
// What's cut off, too small or off the side, on the page that's open.
const wrong = (box) =>
  box.evaluate((root) => {
    const out = [];
    const r = root.getBoundingClientRect();
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('the app scrolls sideways');
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push(`it runs off the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round)} in ${innerWidth}x${innerHeight})`);
    const sc = root.querySelector('.help-scroll');
    if (sc.scrollWidth > sc.clientWidth + 1) out.push(`it scrolls sideways (${sc.scrollWidth} in ${sc.clientWidth})`);
    const name = (e) => `${e.tagName}.${String(e.className).split(' ')[0]} “${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30)}”`;
    for (const e of root.querySelectorAll('*')) {
      const b = e.getBoundingClientRect();
      if (!b.width || e.closest('.sr-only, svg, .ctl-switch, .av, .avatar')) continue;
      if (b.right > r.right + 1 || b.left < r.left - 1) out.push(`${name(e)} is off the side`);
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const cs = getComputedStyle(e);
      if (own && b.width > 2 && parseFloat(cs.fontSize) < 13) out.push(`${name(e)} is ${cs.fontSize}`);
      if (own && b.width > 2 && cs.textTransform === 'uppercase') out.push(`${name(e)} is in capitals`);
      if (own && b.width > 2 && cs.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && !/INPUT|SELECT/.test(e.tagName)) out.push(`${name(e)} is cut off`);
      if (e.matches('.help-row, .ctl-fold, .ctl-person, .btn, .icon-btn, .plain-seg') && (b.height < 43.5 || (b.width < 43.5 && !e.matches('.btn')))) out.push(`${name(e)} is ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    return [...new Set(out)].slice(0, 6);
  });
const only = Number(arg('w', 0)); // --w 320: just that width
for (const [w, h] of [
  [320, 568],
  [390, 844],
  [820, 1180],
  [1180, 820],
  [1440, 900],
].filter(([w]) => !only || w === only))
  for (const scheme of ['light', 'dark']) {
    const { ctx, page, box } = await open({ w, h, scheme, controls: MIXED, reduce: scheme === 'dark' });
    const at = `${w} ${scheme}`;
    eq(await wrong(box), [], `${at}: front`);
    if (OUT) await page.screenshot({ path: `${OUT}/${w}-${scheme}-front.png` });
    await box.locator('input[type=search]').fill('profile');
    await settle(page);
    eq(await wrong(box), [], `${at}: search`);
    await box.locator('input[type=search]').fill('');
    await settle(page);
    for (const path of PAGES) {
      let there = true;
      for (const id of path) {
        const r = box.locator(`[data-page=${id}]`).first();
        if (!(await r.count())) there = false;
        else await r.click();
      }
      if (!there) ok(path[1] === 'gifs' || path[1] === 'move', `${at}: ${path.join(' → ')} has a row`);
      else {
        while (await box.locator('.ctl-fold[aria-expanded=false]').count()) await box.locator('.ctl-fold[aria-expanded=false]').first().click();
        await settle(page);
        eq(await wrong(box), [], `${at}: ${path.join(' → ')}`);
        if (OUT) await page.screenshot({ path: `${OUT}/${w}-${scheme}-${path.join('-')}.png` });
      }
      while (await box.locator('.help-back').count()) {
        await box.locator('.help-back').click();
        await page.waitForTimeout(60);
      }
    }
    await ctx.close();
  }
eq(errors, [], 'no page errors');
await browser.close();
done();
