// The Match log, Judging and small pop-ups in demo mode, in a real browser:
//   - 3.12 keeps its "Who did what" table and its Guess the score card (the
//     full rules, the next match's box, and the last round's guesses and coins);
//     4.0's list and short card are only in 4.0
//   - 4.0's guess card stays where it was when the page opened, with the number
//     being typed and the focus, while rounds start and end around it
//   - Judging's Reorder questions follows questions added or removed meanwhile
//   - on a phone with a color look, "Are you sure?" is a card over the dimmed
//     page, and a full-screen form still has the page's colors
//
//   npx vite --port 5640 --strictPort &       (not a build: a teammate's part
//   node scripts/check-match-log.mjs           is played through demoStore.js)
//
//   --port 5640   where the app is served
//
// Exit code 1 if anything fails.
import { createRequire } from 'module';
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

const argv = process.argv.slice(2);
const PORT = Number(argv[argv.indexOf('--port') + 1] || 5640);
const { chromium, devices } = playwright();
const SIZES = {
  phone: { ...devices['iPhone 13'] },
  desk: { viewport: { width: 1440, height: 900 } },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
let passes = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};

const KEY = 'ftc32313-demo-v14';
// The demo with some of its data changed first.
async function open(browser, size, who, view, edit) {
  const ctx = await browser.newContext({ ...SIZES[size], serviceWorkers: 'block' });
  // (Already been here: no welcome cards.)
  await ctx.addInitScript(() => {
    const seen = { 'welcome-seen-v1': '1', 'seen-version': '"4.0.0"', 'seen-log-3.0': '1', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': '{"first":true,"season":"2026"}' };
    for (const [k, v] of Object.entries(seen)) if (!localStorage[k]) localStorage[k] = v;
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  const url = `http://localhost:${PORT}/?demo${who}&open=view:${view}`;
  await page.goto(url);
  await page.waitForFunction((k) => localStorage[k], KEY);
  await sleep(1200);
  if (edit) {
    const state = JSON.parse(await page.evaluate((k) => localStorage[k], KEY));
    edit(state);
    // (On a page that isn't running the demo, or it writes its own back.)
    await page.route('**/blank-page', (r) => r.fulfill({ contentType: 'text/html', body: 'blank' }));
    await page.goto(`http://localhost:${PORT}/blank-page`);
    await page.evaluate(([k, v]) => (localStorage[k] = v), [KEY, JSON.stringify(state)]);
    await page.goto(url);
  }
  await sleep(1800);
  for (let i = 0; i < 6; i++) {
    const more = await page.evaluate(() => {
      const card = [...document.querySelectorAll('.lp-gate, .tour-welcome, .panel-backdrop, [role=dialog], .tip-card, .page-tip')].find((x) => x.getBoundingClientRect().width > 0);
      const b = card && [...card.querySelectorAll('button')].filter((x) => /^(Got it|Let.s|Not now|Later|Maybe later|Keep |Done|Next|Skip)/.test(x.textContent.trim())).at(-1);
      b?.click();
      return !!b;
    });
    if (!more && i > 1) break;
    await sleep(350);
  }
  return page;
}
// Something a teammate does meanwhile (the questions: someone with 4.0).
const teammate = async (page, call, ...args) => {
  const name = call === 'ftcTools' ? 'Asher Mosseri' : 'Daniel Reyes';
  await page.evaluate(
    async ([fn, a]) => {
      const m = await import('/src/data/demoStore.js');
      const store = Object.values(m).find((x) => x?.ftcTools);
      const r = await store[fn](...a);
      if (r?.error) throw new Error(r.error);
    },
    [call, [...args, { name, admin: true, uid: 'x' }]],
  );
  await sleep(700);
};
// A round that's over, and no other; who did what on the first runs.
const lastRound = (s) => {
  s.predictions = [
    {
      id: 'old1', kind: 'run', label: 'Next practice run', status: 'done', openedBy: 'Owen Parker', openedAt: 1, settledAt: Date.now() - 1e6, score: 101,
      guessers: ['Owen Parker', 'Grace Molina', 'Leonard Brandt'],
      guesses: { 'Owen Parker': 95, 'Grace Molina': 120, 'Leonard Brandt': 101 },
      winners: ['Leonard Brandt'], paid: { 'Leonard Brandt': 20 }, loggedBy: [],
    },
  ];
  s.runs = s.runs.map((r, i) => (i < 5 ? { ...r, roles: { driver: 'Daniel Reyes', operator: 'Grace Molina', coach: '', human: '' } } : r));
};
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);

const browser = await chromium.launch();
try {
  for (const size of ['phone', 'desk']) {
    // ---------- 3.12 ----------
    let page = await open(browser, size, '=member', 'runs', lastRound);
    const heads = (await page.locator('.who-did-what table th').allInnerTexts()).map((t) => t.trim().toLowerCase());
    check(heads.join('|') === 'person|driver|operator|coach|human player|avg. driving', `${size} 3.12: Who did what is the table (${heads.join(', ') || 'none'})`);
    check(!(await page.locator('.wdw-list, .guess4').count()), `${size} 3.12: none of 4.0’s list or card`);
    const card = await text(page, '.guess-card');
    check(/Start a round and everyone can guess the total\. Closest wins 10 coins \(at least 2 guesses\)/.test(card), `${size} 3.12: how a round works`);
    check(/One guess each, hidden until it starts\. Whoever logs the score can’t win it\./.test(card), `${size} 3.12: the full rules`);
    check(/last one/i.test(card) && /Leonard 101 \+20/.test(card) && /Owen 95/.test(card) && /Grace 120/.test(card), `${size} 3.12: the last round’s guesses and coins`);
    await page.locator('.guess-card').getByRole('button', { name: 'Start guessing' }).click();
    await sleep(700);
    check((await page.locator('.guess-card input').count()) === 2, `${size} 3.12: the next match’s box stays with a practice round going`);
    check(!page.errors.length, `${size} 3.12: no errors ${page.errors.join(' ')}`);
    await page.context().close();

    // ---------- 4.0's guess card ----------
    page = await open(browser, size, '', 'runs', lastRound);
    const where = () =>
      page.evaluate(() => {
        const c = document.querySelector('.guess-card');
        return {
          top: Math.round(c.getBoundingClientRect().top),
          under: !!(c.compareDocumentPosition(document.querySelector('.runs-grid')) & Node.DOCUMENT_POSITION_PRECEDING),
          typed: [...c.querySelectorAll('input')].map((i) => i.value).join(),
          focus: c.contains(document.activeElement),
        };
      });
    check(!!(await page.locator('.wdw-list').count()), `${size} 4.0: Who did what is the list`);
    const guess = page.locator('.guess-card');
    await guess.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await sleep(300);
    await guess.locator('input').fill('88');
    const at = await where();
    check(at.under, `${size} 4.0: no round open, the card is under the runs`);
    const stays = async (what, typed) => {
      const now = await where();
      check(now.top === at.top && now.under && now.focus && now.typed === typed, `${size} 4.0: ${what}: the card, the focus and the number stay (${JSON.stringify(now)})`);
    };
    await teammate(page, 'predict', { action: 'open' });
    await stays('a teammate starts a round', ',88');
    await guess.getByRole('button', { name: 'Cancel round' }).click();
    await page.locator('.dialog.ask .btn.danger').click();
    await sleep(700);
    await stays('the round is canceled', '88');
    await guess.getByRole('button', { name: 'Start guessing' }).click();
    await sleep(700);
    await stays('Start guessing', ',88');
    await guess.locator('.guess-round').last().getByRole('button', { name: 'Guess', exact: true }).click();
    await sleep(700);
    await stays('a guess on the next match', '');
    const line = guess.locator('button.guess-last-line');
    check(!(await guess.locator('.guess-list').getByText('Owen').count()), `${size} 4.0: the last round is one line`);
    await line.click();
    check(/Leonard 101 \+20.*Owen 95.*Grace 120/.test(await text(page, '.guess-last4')), `${size} 4.0: a tap on it shows everyone’s guesses`);
    check(!page.errors.length, `${size} 4.0: no errors ${page.errors.join(' ')}`);
    await page.context().close();

    page = await open(browser, size, '', 'runs', (s) => {
      s.predictions = [{ id: 'now1', kind: 'run', label: 'Next practice run', status: 'open', openedBy: 'Owen Parker', openedAt: Date.now() - 6e4, guessers: [] }];
    });
    const first = () => page.evaluate(() => !!(document.querySelector('.guess-card').compareDocumentPosition(document.querySelector('.runs-grid')) & Node.DOCUMENT_POSITION_FOLLOWING));
    check(await first(), `${size} 4.0: opened with a round going, the card is on top`);
    await teammate(page, 'predict', { action: 'cancel', id: 'now1' });
    check(await first(), `${size} 4.0: and stays there when it ends`);
    await page.context().close();
  }

  // ---------- Reorder questions ----------
  const page = await open(browser, 'desk', '', 'judging');
  await page.evaluate(() => localStorage.setItem('judging-tab', '"questions"'));
  await page.reload();
  await sleep(1800);
  await page.locator('.jd-bar').getByRole('button', { name: 'More' }).click();
  await page.getByText('Reorder questions').click();
  const rows = page.locator('.jd-order .cl-grip');
  const names = async () => (await page.locator('.jd-order li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').replace(/^\d+ /, ''));
  const start = await names();
  await rows.first().focus();
  await page.keyboard.press('ArrowDown');
  await teammate(page, 'ftcTools', 'question', { text: 'Added meanwhile?', topic: 'robot', who: [] });
  const after = await names();
  check(after.length === start.length + 1 && after.at(-1).includes('Added meanwhile?') && after[1] === start[0], 'Reorder: one added meanwhile goes last, the move stays');
  const gone = await page.evaluate((k) => JSON.parse(localStorage[k]).judging.questions.find((q) => q.text === 'Added meanwhile?').id, KEY);
  await teammate(page, 'ftcTools', 'removeQuestion', { id: gone });
  check((await names()).join() === [start[1], start[0], ...start.slice(2)].join(), 'Reorder: one removed meanwhile is gone, the move stays');
  await page.locator('.d4-go').click();
  await sleep(900);
  check(!(await page.locator('.jd-order').count()), 'Reorder: and Save works');
  await page.context().close();

  // ---------- small cards with a color look ----------
  for (const scheme of ['light', 'dark']) {
    SIZES.look = { ...devices['iPhone 13'], colorScheme: scheme };
    const p = await open(browser, 'look', '', 'runs');
    await p.evaluate(() => document.documentElement.setAttribute('data-palette', 'winter'));
    const paint = () =>
      p.evaluate(() => {
        const d = [...document.querySelectorAll('.panel-backdrop.center > .dialog')].at(-1);
        const s = getComputedStyle(d.parentElement);
        return { card: getComputedStyle(d).backgroundColor, dim: s.backgroundColor, picture: s.backgroundImage !== 'none' };
      });
    await p.locator('.runs-grid tbody tr').first().click();
    await sleep(500);
    const form = await paint();
    check(form.picture, `${scheme} with a look: Edit run has the page’s colors (${JSON.stringify(form)})`);
    await p.locator('.run-dialog').getByRole('button', { name: 'Delete' }).first().click();
    await sleep(500);
    const ask = await paint();
    check(ask.dim === 'rgba(10, 12, 20, 0.4)' && !ask.picture && ask.card !== 'rgba(0, 0, 0, 0)', `${scheme} with a look: Delete this run? is a card over the dimmed page (${JSON.stringify(ask)})`);
    await p.context().close();
  }
} finally {
  await browser.close();
}
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
