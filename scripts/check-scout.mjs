// The Scout page (4.0) in a real browser, every flow with real touches: pick
// a robot, count, the rating star by finger and by keyboard, add more, save,
// a kept match, a misspelled pit search, a picture of a sign, the pick list,
// At the table, all teams, a team's page, Compare, and back one screen at a
// time. On every screen: nothing wider than the window, no words cut off in a
// button, and nothing to tap smaller than 44 px.
//   npx vite --port 5680 --strictPort
//   node scripts/check-scout.mjs --port 5680 [--only phone-light] [--shots folder] [--no-sign]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
function playwright() {
  for (const paths of [null, ['/opt/node-tools/node_modules'], ['/usr/local/lib/node_modules']]) {
    try {
      return require(paths ? require.resolve('playwright', { paths }) : 'playwright');
    } catch {
      /* next */
    }
  }
  throw new Error('Playwright is needed (npm i -g playwright, or /opt/node-tools)');
}
const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const port = arg('port', 5680);
const only = arg('only', '');
const shots = arg('shots', '');
const noSign = process.argv.includes('--no-sign');
if (shots) mkdirSync(shots, { recursive: true });
const { chromium, devices } = playwright();
const iPhone = { ...devices['iPhone 13'], deviceScaleFactor: 2 };
const iPad = { hasTouch: true, isMobile: true, deviceScaleFactor: 1.5 };
const RUNS = [
  ['phone-light', { ...iPhone, viewport: { width: 390, height: 844 } }, 'light'],
  ['phone-dark', { ...iPhone, viewport: { width: 390, height: 844 } }, 'dark'],
  ['small-light', { ...iPhone, viewport: { width: 320, height: 568 } }, 'light'],
  ['ipad-light', { ...iPad, viewport: { width: 820, height: 1180 } }, 'light'],
  ['ipadwide-dark', { ...iPad, viewport: { width: 1180, height: 820 } }, 'dark'],
  ['desk-light', { viewport: { width: 1440, height: 900 } }, 'light'],
].filter(([n]) => !only || only.split(',').includes(n));
// (The season's welcome screens, already seen.)
const today = new Date();
const season = String(today.getFullYear() - (today.getMonth() < 6 ? 1 : 0));
const newYear = String(today.getFullYear() + (today.getMonth() > 6 ? 1 : 0));
const SEEN = { 'new-year-seen:asher-mosseri': newYear, 'new-year-seen': newYear, 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': 'true', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': JSON.stringify({ first: true, season }) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
const browser = await chromium.launch();
for (const [run, size, scheme] of RUNS) {
  const wide = size.viewport.width >= 760;
  const ok = (x, what) => {
    if (x) passed++;
    else {
      failed++;
      console.log(`FAIL ${run}: ${what}`);
    }
  };
  const ctx = await browser.newContext({ ...size, colorScheme: scheme });
  await ctx.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, SEEN);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  const readerFiles = [];
  p.on('request', (r) => /\/reader\/|tesseract/.test(r.url()) && readerFiles.push(r.url()));
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('ftc32313-demo-v14')));
  const tap = (sel, text) => (text ? p.locator(sel, { hasText: text }) : p.locator(sel)).first().click();
  const has = (sel, text) => (text ? p.locator(sel, { hasText: text }) : p.locator(sel)).count();
  // The screen that's open: looked over, and a picture of it.
  const look = async (name) => {
    await sleep(350);
    const bad = await p.evaluate(() => {
      const out = [];
      if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.scrollingElement.scrollWidth} wide`);
      const top = [...document.querySelectorAll('.sheet, .dialog.sq-box, .sq-flow')].pop() || document.querySelector('main.sq');
      const scroll = top.querySelector('.sq-scroll') || top;
      if (scroll.scrollWidth > scroll.clientWidth + 1) out.push(`the screen scrolls sideways (${scroll.scrollWidth} in ${scroll.clientWidth})`);
      for (const el of top.querySelectorAll('button, a, input, textarea, label.sq-keepit')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || el.type === 'file' || el.closest('.rs, [hidden], .sheet-grip-btn, .panel-head, .sheet-head') || (el.tagName === 'A' && getComputedStyle(el).display === 'inline')) continue;
        const what = (el.getAttribute('aria-label') || el.textContent || el.placeholder || el.className).trim().slice(0, 40);
        const label = el.closest('label');
        const h = label ? Math.max(r.height, label.getBoundingClientRect().height) : r.height;
        if ((h < 43.5 || r.width < 43.5) && !(el.type === 'checkbox' && label)) out.push(`"${what}" is ${Math.round(r.width)} by ${Math.round(h)}`);
        if (/^(BUTTON|A)$/.test(el.tagName) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') out.push(`"${what}" is cut off`);
        if (el.tagName === 'BUTTON')
          for (const t of el.querySelectorAll('b, span, small')) {
            const q = t.getBoundingClientRect();
            if (q.width && (q.right > r.right + 1 || q.left < r.left - 1)) out.push(`"${t.textContent.slice(0, 30)}" sticks out of its button`);
          }
        if (r.right > innerWidth + 1 || r.left < -1) out.push(`"${what}" is off the side`);
      }
      return [...new Set(out)];
    });
    ok(!bad.length, `${name}: ${bad.slice(0, 6).join('; ')}`);
    if (shots) await p.screenshot({ path: `${shots}/${run}-${name}.png` });
  };
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      ok(false, `${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`);
      if (shots) await p.screenshot({ path: `${shots}/FAILED-${run}-${name}.png` });
      await open().catch(() => {}); // from the front again, for the next one
    }
  };
  const open = async () => {
    await p.goto(`http://localhost:${port}/?demo&open=view:scout`);
    await p.locator('.sq-bot').first().waitFor({ timeout: 60000 });
    await sleep(1200);
  };
  await open();

  await step('home', async () => {
    ok((await has('.sq-bot')) === 4, 'four robots to pick from');
    ok((await has('.sq-bot-note', 'Emma is watching')) === 1, 'says Emma is watching one');
    ok(!(await has('.sq-rows [data-tour=scout-tab-pit]')) === false && !!(await has('[data-tour=scout-partners]')), 'pit, pick list, teams and partner apps are on the front');
    await look('home');
    await p.locator('.sq-rows .sq-row').last().scrollIntoViewIfNeeded();
    await look('home-rows');
  });

  let team = 0;
  await step('count', async () => {
    const bot = p.locator('.sq-bot').filter({ hasText: 'Emma is watching' });
    team = Number(await bot.getAttribute('data-robot'));
    await bot.click();
    await look('count-start');
    // Counted when the finger lands, not when it lifts.
    const box = await p.locator('[data-count=autoPollenHive]').boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const pollen = () => p.locator('[data-count=autoPollenHive] b').textContent();
    if (size.hasTouch) {
      await touch('touchStart', [at]);
      await sleep(60);
      ok((await pollen()) === '1', 'counts as soon as the finger lands');
      await touch('touchEnd', []);
      await sleep(60);
      ok((await pollen()) === '1', 'and only once');
      for (let i = 0; i < 5; i++) {
        await touch('touchStart', [at]);
        await touch('touchEnd', []);
      }
    } else for (let i = 0; i < 6; i++) await p.locator('[data-count=autoPollenHive]').click();
    ok((await pollen()) === '6', 'six quick taps count six');
    await tap('.sq-undo');
    ok((await pollen()) === '5', 'Undo takes one back');
    await tap('[data-flip=autoLeave]');
    await tap('[data-count=autoHiveTips]');
    const claims = (await db()).scoutData.filter((x) => x.kind === 'claim' && !x.pretend);
    ok(claims.length === 1 && claims[0].team === team, 'others can see who you watch');
    await look('count-auto');
    await tap('.sq-seg button', 'TeleOp');
    for (let i = 0; i < 12; i++) await p.locator('[data-count=teleopPollen]').click();
    for (let i = 0; i < 2; i++) await p.locator('[data-count=teleopNectar]').click();
    await look('count-teleop');
  });

  await step('kept', async () => {
    // The app closes in the middle of a match.
    await open();
    ok(await has('.sq-keep', `Keep going with ${team}`), 'a half counted match is still here after the app closed');
    ok((await db()).scoutData.filter((x) => x.kind === 'claim' && !x.pretend).length <= 1, 'one note a person about who they watch');
    await look('kept');
    await tap('.sq-keep .btn', 'Throw it away');
    ok(!(await has('.sq-keep')), 'it can be thrown away');
    await tap('.toast button', 'Undo');
    ok(!!(await has('.sq-keep')), 'and undone');
    await tap('.sq-keep .btn', 'Keep going');
    ok((await p.locator('[data-count=teleopPollen] b').textContent()) === '12', 'it goes on right where it was');
    await p.goBack();
    await sleep(300);
    ok(!(await has('.sq-flow')) && !!(await has('.sq-keep')), 'back closes counting and keeps it');
    await tap('.sq-keep .btn', 'Keep going');
  });

  await step('after', async () => {
    await tap('.sq-over');
    ok(!!(await has('.sq-got', '17 Pollen')), 'what you counted is at the top');
    await look('after');
    await tap('.sq-fix');
    await p.locator('.sq-step', { hasText: 'TeleOp: Pollen' }).locator('button').last().click();
    ok(!!(await has('.sq-got', '18 Pollen')), 'Fix changes a count');
    await look('fix');
    await tap('.sq-fix');
    await p.locator('.sq-ask', { hasText: 'Want them as a partner?' }).locator('button', { hasText: 'Yes' }).click();
    if (wide) ok(!(await has('.sq-more')) && !!(await has('.rs')), 'on a wide screen everything is open');
    else {
      ok(!(await has('.rs')), 'on a phone the rest is folded');
      await tap('.sq-more');
    }
  });

  await step('star', async () => {
    await p.locator('.sq-flow .rs-star').scrollIntoViewIfNeeded();
    await p.locator('.sq-flow .sq-scroll').evaluate((el) => {
      const s = el.querySelector('.rs').getBoundingClientRect();
      const b = el.getBoundingClientRect();
      el.scrollTop += s.top - b.top - Math.max(8, (b.height - s.height) / 2);
    });
    await look('star-empty');
    const B = await p.locator('.sq-flow .rs-star').boundingBox();
    const line = (id) =>
      p.evaluate((rating) => {
        const g = document.querySelector(`.sq-flow [data-rating=${rating}]`);
        const svg = document.querySelector('.sq-flow .rs-svg').getBoundingClientRect();
        const i = ['auto', 'teleop', 'endgame', 'reliability', 'drive'].indexOf(rating);
        const l = document.querySelectorAll('.sq-flow .rs-line')[i];
        const dots = [...document.querySelectorAll('.sq-flow .rs-dot')].slice(i * 5, i * 5 + 5).map((c) => ({ x: svg.left + Number(c.getAttribute('cx')), y: svg.top + Number(c.getAttribute('cy')) }));
        return { now: `${g.getAttribute('aria-label')}, ${g.getAttribute('aria-valuetext')}`, mid: { x: svg.left + Number(l.getAttribute('x1')), y: svg.top + Number(l.getAttribute('y1')) }, dots };
      }, id);
    const value = async (id) => (await line(id)).now;
    const scrollTop = () => p.locator('.sq-flow .sq-scroll').evaluate((el) => el.scrollTop);
    const drag = async (from, to, n = 12) => {
      if (!size.hasTouch) {
        await p.mouse.move(from.x, from.y);
        await p.mouse.down();
        await p.mouse.move(to.x, to.y, { steps: n });
        return;
      }
      await touch('touchStart', [from]);
      for (let i = 1; i <= n; i++) {
        await touch('touchMove', [{ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }]);
        await sleep(10);
      }
    };
    const up = async () => {
      if (size.hasTouch) await touch('touchEnd', []);
      else await p.mouse.up();
      await sleep(80);
    };
    const was = await scrollTop();
    const auto = await line('auto');
    const grip = { x: auto.mid.x + (auto.dots[0].x - auto.mid.x) * 0.6, y: auto.mid.y + (auto.dots[0].y - auto.mid.y) * 0.6 };
    await drag(grip, auto.dots[3]);
    ok((await p.locator('.sq-flow .rs-say-n').textContent()) === '4', 'the number shows big while you drag');
    if (shots) await p.screenshot({ path: `${shots}/${run}-star-dragging.png` });
    await up();
    ok((await value('auto')) === 'Auto, 4 of 5', `dragging a point out sets it (${await value('auto')})`);
    ok((await scrollTop()) === was, 'dragging a point never scrolls the page');
    for (const [id, v] of [['teleop', 5], ['endgame', 2], ['reliability', 3], ['drive', 1]]) {
      const q = (await line(id)).dots[v - 1];
      if (size.hasTouch) {
        await touch('touchStart', [q]);
        await touch('touchEnd', []);
      } else await p.mouse.click(q.x, q.y);
      await sleep(80);
      ok(new RegExp(`, ${v} of 5$`).test(await value(id)), `tapping along a line sets it (${await value(id)}, not ${v})`);
    }
    const rel = await line('reliability');
    await drag(rel.dots[2], rel.mid);
    await up();
    ok(/not rated/.test(await value('reliability')), 'back to the middle clears it');
    if (size.hasTouch) {
      // A finger between the lines still scrolls.
      const a = (await line('auto')).dots[4];
      const b = (await line('teleop')).dots[4];
      const gap = { x: Math.min(B.x + B.width - 6, (a.x + b.x) / 2 + 26), y: (a.y + b.y) / 2 - 26 };
      const before = await scrollTop();
      const room = await p.locator('.sq-flow .sq-scroll').evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
      const by = room > 60 ? -90 : 90;
      await drag(gap, { x: gap.x, y: gap.y + by });
      await up();
      await sleep(250);
      const fits = await p.locator('.sq-flow .sq-scroll').evaluate((el) => el.scrollHeight - el.clientHeight < 60);
      ok(fits || Math.abs((await scrollTop()) - before) > 20, 'a finger between the lines scrolls the page');
      // Two fingers, and a touch the phone takes away.
      const t = await line('teleop');
      const e = await line('endgame');
      await touch('touchStart', [t.dots[4]]);
      await touch('touchStart', [t.dots[4], e.dots[1]]);
      await touch('touchMove', [t.dots[3], e.dots[3]]);
      await touch('touchEnd', [t.dots[3]]);
      await touch('touchEnd', []);
      await sleep(100);
      await touch('touchStart', [(await line('drive')).dots[0]]);
      await touch('touchMove', [(await line('drive')).dots[1]]);
      await touch('touchCancel', []);
      await sleep(250);
      ok(!(await has('.rs.dragging')), 'no point is left stuck');
    }
    // By keyboard, as VoiceOver and a switch would.
    await p.locator('.sq-flow [data-rating=reliability]').focus();
    await p.keyboard.press('End');
    await p.keyboard.press('ArrowLeft');
    ok((await value('reliability')) === 'Reliability, 4 of 5', `arrows move a point (${await value('reliability')})`);
    await p.keyboard.press('Delete');
    ok(/not rated/.test(await value('reliability')), 'Delete clears it');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    ok((await value('reliability')) === 'Reliability, 3 of 5', 'and the arrows start it again');
    await p.locator('.sq-flow [data-rating=auto]').focus();
    await p.keyboard.press('Home');
    for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowUp');
    await p.locator('.sq-flow [data-rating=auto]').blur();
    await look('star-set');
  });

  await step('save', async () => {
    const note = p.locator('.sq-flow .sq-note');
    await note.scrollIntoViewIfNeeded();
    await note.fill('Fast, and careful near the Hive.');
    await look('add-more');
    const rated = await p.evaluate(() => [...document.querySelectorAll('.sq-flow [data-rating]')].map((g) => g.getAttribute('aria-valuetext')));
    await tap('.sq-save');
    await p.locator('.sq-saved', { hasText: `Saved ${team}` }).waitFor();
    await look('saved');
    const now = await db();
    const e = now.scoutEntries.find((x) => x.note === 'Fast, and careful near the Hive.');
    const d = now.scoutData.find((x) => x.id === e?.id)?.d || {};
    ok(e?.team === team && e.match, `saved as an ordinary entry (${e?.team} ${e?.match})`);
    ok(Object.values(e?.ratings || {}).every((v) => Number.isInteger(v) && v >= 1 && v <= 5) && Object.keys(e?.ratings || {}).length === rated.filter((t) => !/not rated/.test(t)).length, `the star saves whole numbers, only the rated ones (${JSON.stringify(e?.ratings)})`);
    ok(d.wantPartner === 'Yes' && d.teleopPollen === 13 && d.doesNectar === true && d.autoLeave === true, `the answers are saved (${JSON.stringify(d)})`);
    ok(!('brokeDown' in d) && !('endgamePark' in d) && !('autoPark' in d), 'what nobody answered is left out');
    ok(!now.scoutData.some((x) => x.kind === 'claim' && !x.pretend), 'the watching note is gone after saving');
    ok(!(await has('.sq-keep')), 'nothing is left over to go on with');
  });

  await step('other match', async () => {
    const before = await p.locator('.sq-mstep-t input').inputValue();
    await tap('.sq-arrow >> nth=1');
    ok((await p.locator('.sq-mstep-t input').inputValue()) !== before, 'you can step to another match');
    await p.locator('.sq-mstep-t input').fill('61');
    await p.keyboard.press('Enter');
    await sleep(200);
    ok((await p.locator('.sq-mstep-t input').inputValue()) === 'Q61', 'or type one');
    await p.locator('.sq-home .sq-find input').fill('77777');
    await tap('.sq-anyway');
    ok(!!(await has('.sq-who', '77777')), 'any team can be counted, in any match');
    await look('no-alliance');
    await p.goBack();
    await sleep(300);
    await tap('.sq-try');
    ok(!!(await has('.sq-who', 'Practice')), 'practice opens');
    await p.goBack();
    await sleep(300);
  });

  await step('pit', async () => {
    ok(readerFiles.length === 0, `nothing of the sign reader loads before Pit scouting (${readerFiles[0]})`);
    await tap('[data-tour=scout-tab-pit]');
    await look('pit');
    const box = p.locator('.sq-pit .sq-find input');
    for (const [typed, want] of [['geer goblns', '16236'], ['carboard dinamics', '9794'], ['1427', '14270'], ['61236', '16236'], ['the bolt bnch', '11115']]) {
      await box.fill(typed);
      await sleep(60);
      const top = await p.locator('.sq-found .sq-row b').first().textContent();
      ok(top === want, `"${typed}" finds ${want} (${top})`);
    }
    await box.fill('geer goblns');
    await look('pit-search');
    await tap('.sq-found .sq-row');
    ok(!!(await has('.sq-note-box', 'already did this team')), 'a team already done says so, with the answers');
    await look('pit-done');
    await p.goBack();
    await sleep(300);
    await box.fill('5961');
    await tap('.sq-found .sq-row');
    await p.locator('.sq-ask', { hasText: 'Drive' }).locator('button', { hasText: 'Swerve' }).click();
    await p.goBack();
    await sleep(300);
    await box.fill('');
    ok(!!(await has('.sq-list .sq-row', 'You started this one')), 'a started pit is kept');
    await tap('.sq-list .sq-row', 'You started this one');
    ok(!!(await has('.sq-opt.on', 'Swerve')) && !!(await has('.sq-foot-n', '1 of 5')), 'and opens where it was');
    await p.locator('.sq-flow .sq-note').fill('Nice people.');
    await look('pit-one');
    await tap('.sq-save');
    ok(!!(await has('.sq-saved', 'Saved 5961')), 'saved, back at the search');
    ok((await box.inputValue()) === '', 'ready for the next team');
    const pit = (await db()).scoutData.find((x) => x.kind === 'pit' && x.team === 5961);
    ok(pit?.d.drivetrain === 'Swerve' && !('parksAtEnd' in pit.d), 'only what was answered is saved');
  });

  if (!noSign)
    await step('sign', async () => {
      const png = await p.evaluate(async () => {
        const c = Object.assign(document.createElement('canvas'), { width: 1400, height: 1050 });
        const g = c.getContext('2d');
        g.fillStyle = '#8a8f96';
        g.fillRect(0, 0, 1400, 1050);
        g.translate(700, 520);
        g.rotate(-0.08);
        g.fillStyle = '#fff';
        g.fillRect(-520, -270, 1040, 540);
        g.fillStyle = '#12355f';
        g.textAlign = 'center';
        g.font = '800 260px Arial';
        g.fillText('9773', 0, 60);
        g.font = '700 92px Arial';
        g.fillText('Torque Titans', 0, 200);
        return c.toDataURL('image/jpeg', 0.85).split(',')[1];
      });
      await p.locator('[data-sign-input]').setInputFiles({ name: 'sign.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png, 'base64') });
      await sleep(150);
      if (await has('.sq-sign-pic.reading')) await look('sign-reading');
      await p.locator('.sq-guess b').waitFor({ timeout: 40000 });
      ok((await p.locator('.sq-guess b').textContent()) === '9773', 'the sign is read');
      ok(!!(await has('.sq-signflow')), 'it asks, it never picks by itself');
      ok(readerFiles.length > 0 && readerFiles.every((u) => u.startsWith(`http://localhost:${port}/`)), 'the reader comes from our own site');
      await look('sign');
      await tap('.sq-sign-out .btn', 'None of these');
      ok(await p.evaluate(() => document.activeElement === document.querySelector('.sq-pit .sq-find input')), '"None of these" goes to the search box');
      await p.locator('[data-sign-input]').setInputFiles({ name: 'sign2.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png, 'base64') });
      await p.locator('.sq-guess b').waitFor({ timeout: 40000 });
      await tap('.sq-signflow .sq-save');
      await p.locator('.sq-pitone .sq-photo img').waitFor();
      ok(!!(await has('.sq-pitone h2', '9773')), 'Yes opens their pit, with the picture kept');
      await look('sign-yes');
      await p.goBack();
      await sleep(300);
    });
  await step('pit back', async () => {
    await p.goBack();
    await sleep(300);
    ok(!!(await has('main.at-home')), 'back from Pit scouting is the front');
  });

  await step('picks', async () => {
    await tap('[data-tour=scout-tab-picks]');
    await look('picks');
    const order = () => p.locator('.sq-order:not(.gone) li .sq-pick-t b').allTextContents();
    const was = await order();
    const grips = p.locator('.sq-order .sq-grip');
    await grips.first().scrollIntoViewIfNeeded();
    const a = await grips.nth(0).boundingBox();
    const c = await grips.nth(2).boundingBox();
    const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const to = { x: from.x, y: c.y + c.height / 2 + 12 };
    if (size.hasTouch) {
      await touch('touchStart', [from]);
      for (let i = 1; i <= 15; i++) {
        await touch('touchMove', [{ x: from.x, y: from.y + ((to.y - from.y) * i) / 15 }]);
        await sleep(12);
      }
      if (shots) await p.screenshot({ path: `${shots}/${run}-picks-drag.png` });
      await touch('touchEnd', []);
    } else {
      await p.mouse.move(from.x, from.y);
      await p.mouse.down();
      await p.mouse.move(to.x, to.y, { steps: 15 });
      await p.mouse.up();
    }
    await sleep(400);
    const now = await order();
    ok(now[2] === was[0] && now[0] === was[1], `dragging moves a team (${was} to ${now})`);
    await tap('.toast button', 'Undo');
    await sleep(200);
    ok(String(await order()) === String(was), 'Undo puts it back');
    await tap('.sq-pick-b');
    await look('pick-more');
    await tap('.sq-pop-btns .btn', 'Move down');
    await sleep(200);
    if (await has('.sheet, .sq-box')) await p.keyboard.press('Escape');
    await sleep(300);
    ok((await order())[1] === was[0], 'Move down works');
    await tap('.sq-two .btn', 'Suggest order');
    await look('suggest');
    await tap('.sq-choice');
    await sleep(300);
    ok((await order()).length >= was.length, 'Suggest order sorts the list');
    await tap('.toast button', 'Undo');
    await sleep(200);
    ok((await order())[1] === was[0], 'and can be undone');
    await p.locator('.sq-chip.main').scrollIntoViewIfNeeded();
    await look('picks-off');
    await tap('.sq-chip.main');
    await p.locator('.sheet .sq-find input, .sq-box .sq-find input').fill('servo sqad');
    await look('picks-add');
    await tap('.sheet .sq-found .sq-row, .sq-box .sq-found .sq-row');
    await sleep(300);
    if (await has('.sheet, .sq-box')) await p.keyboard.press('Escape');
    await sleep(300);
    ok((await order()).includes('5961'), 'Add a team finds one by a misspelled name');
  });
  await step('table', async () => {
    await p.evaluate(() => document.querySelector('.sq-two').scrollIntoView({ block: 'center' }));
    await tap('.sq-two .btn', 'At the table');
    await look('table');
    const next = await p.locator('.sq-nextup > b').textContent();
    await tap('.sq-nextup-btn');
    await sleep(200);
    ok((await p.locator('.sq-nextup > b').textContent()) !== next, 'Picked moves on to the next team');
    const toast = await p.locator('.toast button').boundingBox();
    ok(await p.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.toast'), { x: toast.x + 5, y: toast.y + 5 }), 'Undo is on top, not behind the screen');
    await look('table-undo');
    await tap('.toast button', 'Undo');
    await sleep(200);
    ok((await p.locator('.sq-nextup > b').textContent()) === next, 'Undo brings the team back');
    await p.goBack();
    await sleep(300);
    ok(!(await has('.sq-table')) && !!(await has('.sq-picks')), 'back from the table is the pick list');
    await p.goBack();
    await sleep(300);
  });

  await step('teams', async () => {
    await tap('[data-tour=scout-tab-teams]');
    await look('teams');
    ok(!!(await has('[data-tour=scout-source]')) && !!(await has('[data-tour=scout-needs]')) && !!(await has('[data-tour=scout-compare]')), 'the source switch, what still needs scouting and Compare are here');
    await p.locator('.sq-find-box input').fill('gaer gobblins');
    await sleep(100);
    ok((await p.locator('.sc-team .sc-num').first().textContent()) === '16236', 'the same forgiving search');
    await tap('.sc-team');
    await look('team');
    await p.locator('.sq-teamstar').scrollIntoViewIfNeeded();
    await look('team-star');
    ok(!!(await has('.sq-want')), 'who wants them shows');
    await tap('[aria-label="Edit this match"]');
    ok(!!(await has('.sq-flow .rs')), 'the same star changes a saved match');
    await look('edit-match');
    await p.goBack();
    await sleep(300);
    await p.locator('.sc-d-btns').scrollIntoViewIfNeeded();
    await tap('.sc-d-btns .btn', 'Compare');
    await p.locator('.sq-find input').fill('cardbord');
    await tap('.sq-found .sq-row');
    await look('compare');
    ok((await has('.sq-cmp-t')) === 2, 'two teams side by side');
    await p.goBack();
    await sleep(300);
    ok(!!(await has('main.at-team')), 'back from Compare is the team');
    await p.goBack();
    await sleep(300);
    ok(!!(await has('main.at-teams')), 'then the list');
    await p.goBack();
    await sleep(300);
    ok(!!(await has('main.at-home')), 'then the front');
  });
  await step('add and partners', async () => {
    await tap('.sq-rows .sq-row', 'Add a team');
    ok(!!(await has('.dialog', 'Team number')), 'Add a team opens');
    if (shots) await p.screenshot({ path: `${shots}/${run}-add-team.png` });
    await p.keyboard.press('Escape');
    await sleep(200);
    await tap('[data-tour=scout-partners]');
    await sleep(300);
    ok(!!(await has('[role=dialog]', 'Partner apps')), 'Partner apps opens');
    await p.keyboard.press('Escape');
  });
  // The side of the phone for a member who isn't a manager.
  ok(!errors.length, `no errors on the page (${errors[0]})`);
  await ctx.close();
  console.log(`${run}: done`);
}
// Somebody who isn't a manager: sees the pick list, can't change it.
if (!only || only.includes('member')) {
  const ctx = await browser.newContext({ ...iPhone, viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)), { ...SEEN, 'new-year-seen:leonard-brandt': newYear });
  const p = await ctx.newPage();
  // (4.0 on for everyone, as after it's launched.)
  await p.goto(`http://localhost:${port}/?demo=member`);
  await p.locator('.app').waitFor({ timeout: 60000 });
  await sleep(2500);
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('ftc32313-demo-v14'));
    localStorage.setItem('ftc32313-demo-v14', JSON.stringify({ ...s, controls: { ...s.controls, v4Live: true } }));
  });
  await p.goto(`http://localhost:${port}/?demo=member&open=view:scout`);
  const there = await p.locator('.sq-rows').waitFor({ timeout: 30000 }).then(() => true, () => false);
  if (!there) {
    failed++;
    console.log('FAIL member: Scout did not open');
  } else {
    const no = await p.locator('[data-tour=scout-partners]').count();
    await p.locator('[data-tour=scout-tab-picks]').click();
    await sleep(500);
    const grips = await p.locator('.sq-grip').count();
    const suggest = await p.locator('.sq-two .btn', { hasText: 'Suggest' }).count();
    if (no || grips || suggest) {
      failed++;
      console.log(`FAIL member: partner apps ${no}, grips ${grips}, suggest ${suggest}`);
    } else passed++;
    if (shots) await p.screenshot({ path: `${shots}/member-picks.png` });
  }
  await ctx.close();
}
await browser.close();
console.log(`${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
