// Every page and tab, in demo mode, in a real browser: none of them may move
// sideways, and each one opens at the top (not partway down, where the page
// before it was scrolled to). Also opens the forms with date and time boxes
// (Lab check-in settings, Match log Edit run, Outreach's Log an event, Market's
// New event) and checks them the same way.
//
//   npx vite --port 5640 --strictPort &          (or build + npx vite preview)
//   node scripts/check-pages.mjs [options]
//
//   --port 5640        where the app is served (demo mode, ?demo)
//   --vp phone,ipad,desk   iPhone 13 (390x664 in Safari), iPad on its side
//                      (1180x820), computer (1440x900); also small, the
//                      narrowest phone (iPhone SE, 320 px wide)
//   --wide-dates       give every date and time box a 440px minimum width the
//                      way the browser's own styles would (iOS Safari won't
//                      shrink them below their own text): the page must still
//                      not move sideways (iOS-only behavior, simulated)
//   --look full        the winter look's decoration level (subtle, medium, full)
//   --scheme dark      light (default) or dark
//   --shots DIR        a screenshot per page
//
// Exit code 1 if any page can be dragged sideways, has something sticking out
// past its right edge where it can't be reached (pages don't drag sideways,
// so that's clipped), or opens scrolled down.
import { createRequire } from 'module';
import { mkdirSync } from 'node:fs';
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
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const PORT = Number(opt('port', 5640));
const BASE = `http://localhost:${PORT}`;
const VPS = opt('vp', 'phone,ipad,desk').split(',');
const WIDE_DATES = argv.includes('--wide-dates');
const LOOK = opt('look', 'medium');
const SCHEME = opt('scheme', 'light');
const SHOTS = opt('shots', '');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const { chromium, devices } = playwright();
const SIZES = {
  phone: { ...devices['iPhone 13'] },
  // The narrowest phone (320 px wide): --vp small.
  small: { ...devices['iPhone SE'] },
  ipad: { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: false, deviceScaleFactor: 2 },
  desk: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
let passes = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};

// Anything that scrolls up and down but can also be dragged sideways (a box
// meant to swipe sideways, like a row of chips, only scrolls sideways), and
// the page itself.
const measure = (page) =>
  page.evaluate(() => {
    const W = window.innerWidth;
    const bad = [];
    const doc = document.documentElement.scrollWidth > W + 1 || document.body.scrollWidth > W + 1;
    if (doc) bad.push(`page ${document.documentElement.scrollWidth}px`);
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      if (!/(auto|scroll)/.test(s.overflowY) || !/(auto|scroll)/.test(s.overflowX)) continue;
      if (el.scrollWidth <= el.clientWidth + 1 || !el.clientHeight) continue;
      // A row meant to swipe sideways (chips, a timeline) doesn't scroll up and down.
      if (el.scrollHeight <= el.clientHeight + 1 && !el.matches('.app-scroll, .sheet, .dialog, .panel-scroll, .panel-backdrop')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const name = `${el.tagName.toLowerCase()}.${String(el.className || '').trim().split(/\s+/).slice(0, 3).join('.')}`;
      bad.push(`${name} ${el.scrollWidth}>${el.clientWidth}`);
    }
    // Clipped: a page, sheet or dialog doesn't drag sideways (overflow-x
    // hidden), so anything sticking out past its right edge can't be reached
    // at all. Reports what sticks out (its outermost part) and by how much.
    const LOCKED = '.app-scroll, .sheet, .panel-scroll, .arc-sheet, .panel-backdrop.center > .dialog';
    for (const box of document.querySelectorAll(LOCKED)) {
      const bs = getComputedStyle(box);
      if (bs.overflowX !== 'hidden' || !box.offsetParent && bs.position !== 'fixed') continue;
      const br = box.getBoundingClientRect();
      if (br.width < 2 || br.height < 2) continue;
      const edge = br.left + box.clientLeft + box.clientWidth;
      const out = new Set();
      for (const el of box.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1 || r.right <= edge + 1) continue;
        // Off screen up or down, or hidden: not seen anyway.
        if (r.bottom < br.top || r.top > br.bottom) continue;
        const s = getComputedStyle(el);
        if (s.visibility === 'hidden' || s.position === 'fixed' || +s.opacity === 0) continue;
        // Inside a row that swipes or clips on its own: that row is what counts.
        let inner = false;
        for (let a = el.parentElement; a && a !== box; a = a.parentElement) {
          const as = getComputedStyle(a);
          if (as.overflowX !== 'visible' || as.position === 'fixed') {
            inner = true;
            break;
          }
        }
        if (inner) continue;
        if (out.has(el.parentElement)) {
          out.add(el);
          continue;
        }
        out.add(el);
        const name = `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className ?? '').trim().split(/\s+/).slice(0, 2).join('.')}`;
        bad.push(`clipped: ${name} sticks out ${Math.round(r.right - edge)}px past ${String(box.className).split(' ')[0]}`);
      }
    }
    // Date and time boxes: all of each on screen.
    for (const el of document.querySelectorAll('input[type=date], input[type=time], input[type=datetime-local]')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !el.offsetParent) continue;
      if (r.left < -1 || r.right > W + 1) bad.push(`${el.type} box ${Math.round(r.left)}..${Math.round(r.right)} of ${W}`);
    }
    const sc = document.querySelector('.app-scroll');
    return { bad, top: sc ? Math.round(sc.scrollTop) : 0 };
  });

async function dismiss(page) {
  for (let i = 0; i < 12; i++) {
    const btn = page.locator('.ll-backdrop button, .dialog button, .sheet button, .tour button', { hasText: /^(Done|Close|Got it|Let’s go|OK|Not now|Skip|Maybe later|Later|Done, back to the app)$/ }).last();
    if (!(await btn.count())) {
      const same = page.locator('.ql-catch-actions button', { hasText: /^Same as / }).first();
      if (await same.count()) {
        await same.click({ timeout: 2000 }).catch(() => {});
        await sleep(400);
        continue;
      }
      return;
    }
    await btn.click({ timeout: 2000 }).catch(() => {});
    await sleep(500);
  }
}

const moreBtn = (page) => page.locator('.bottom-nav button').filter({ has: page.locator('.bn-label', { hasText: /^More$/ }) });

async function tabs(page, phone) {
  if (!phone) return page.locator('.sidebar nav button, .side-nav button, aside nav button').evaluateAll((bs) => bs.map((b) => b.innerText.trim().split('\n')[0]).filter(Boolean));
  const main = await page.locator('.bottom-nav button .bn-label').allInnerTexts();
  await moreBtn(page).click();
  await sleep(500);
  const more = await page.locator('.more4-row .more4-label, .more-row .grow').allInnerTexts();
  await page.keyboard.press('Escape');
  await page.locator('.sheet .icon-btn[aria-label="Close"]').first().click().catch(() => {});
  await sleep(400);
  return [...main.filter((l) => l !== 'More'), ...more];
}

async function open(page, phone, label) {
  const exact = new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
  if (phone) {
    const b = page.locator('.bottom-nav button').filter({ has: page.locator('.bn-label', { hasText: exact }) });
    if (await b.count()) return b.first().click();
    // On a phone Milestones is a tab on Tasks, not a page in More.
    if (label === 'Milestones') {
      await open(page, phone, 'Tasks');
      await sleep(450);
      return page.locator('[role=tab], .seg-tabs button').filter({ hasText: /^\s*Milestones/ }).first().click();
    }
    await moreBtn(page).click();
    await sleep(450);
    return page.locator('.more4-row, .more-row').filter({ has: page.locator('.more4-label, .grow', { hasText: exact }) }).first().click();
  }
  const all = page.locator('.sidebar nav button, .side-nav button, aside nav button');
  const names = await all.evaluateAll((bs) => bs.map((b) => b.innerText.trim().split('\n')[0]));
  return all.nth(names.indexOf(label)).click();
}

// Scroll the page under the header (and anything inside it that scrolls) to the bottom.
const scrollDown = (page) =>
  page.evaluate(() => {
    const sc = document.querySelector('.app-scroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
    for (const el of document.querySelectorAll('.app-scroll *')) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 40) el.scrollTop = el.scrollHeight;
    }
    return sc ? sc.scrollTop : 0;
  });

const btn = (text) => `button:text-is("${text}")`;
const FORMS = [
  { name: 'Lab check-in settings', tab: 'Shifts', steps: ['button[aria-label="Manage shifts"], .s4-manage button', '[role=menuitem]:has-text("Lab check-in")', btn('Every school day')] },
  { name: 'Match log Edit run', tab: 'Match log', steps: ['tr[class], table tbody tr'] },
  { name: 'Match log Add a battery', tab: 'Match log', steps: [btn('Add a battery')] },
  { name: 'Outreach Log an event', tab: 'Outreach', steps: [btn('Log an event')] },
  { name: 'Judging Add a question', tab: 'Judging', steps: ['[data-tour=judging-questions]', btn('Add a question'), '.jd-add-notes'] },
  { name: 'Judging Interview length', tab: 'Judging', steps: ['[data-tour=judging-questions]', '.jd-bar .row-menu-btn', 'button:has-text("Interview length")'] },
  { name: 'Market New event', tab: 'Market', steps: ['[data-tour=shelf-pets]', 'button.text-btn:has-text("New event")'] },
  { name: 'Market New tournament', tab: 'Market', steps: ['[data-tour=shelf-games]', btn('New tournament')] },
  { name: 'Parts Add part', tab: 'Parts', steps: ['.content.parts button.primary, button:has-text("Add part")'] },
  { name: 'Roster Add a person', tab: 'Roster', steps: ['button:has-text("Add a person"), button:has-text("Add person")'] },
  { name: 'Milestones New milestone', tab: 'Milestones', steps: ['button:has-text("Add milestone"), button:has-text("New milestone")'] },
  { name: 'Wishlist Add a wish', tab: 'Wishlist', steps: [btn('Add a wish')] },
];

const browser = await chromium.launch();
for (const vp of VPS) {
  const phone = vp === 'phone' || vp === 'small';
  const ctx = await browser.newContext({ ...SIZES[vp], colorScheme: SCHEME });
  await ctx.addInitScript(
    ({ look, wide }) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('welcome-seen-v1', 'true');
        localStorage.setItem('seen-version', JSON.stringify('4.0.0'));
        localStorage.setItem('seen-log-3.0', 'true');
        localStorage.setItem('versions-renumbered', '1');
        localStorage.setItem('v246-merged', '1');
        const d = new Date();
        const season = String(d.getMonth() >= 10 ? d.getFullYear() : d.getFullYear() - 1);
        localStorage.setItem('look-picker', JSON.stringify({ first: true, season }));
        localStorage.setItem('season-look', JSON.stringify({ look: 'winter', level: look, season }));
      }
      // iOS gives date and time boxes a minimum width of their own (the
      // browser's, so any min-width the app sets wins over it): first in
      // the page and with no weight, like the browser's own styles.
      if (wide)
        document.addEventListener('DOMContentLoaded', () => {
          const s = document.createElement('style');
          s.textContent = ':where(input[type=date],input[type=time],input[type=datetime-local]){min-width:440px}';
          document.head.prepend(s);
        });
    },
    { look: LOOK, wide: WIDE_DATES },
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/?demo`);
  await page.locator('.app').waitFor({ timeout: 60000 });
  await sleep(3000);
  await dismiss(page);
  const list = [...new Set(await tabs(page, phone))];
  console.log(`${vp}: ${list.length} tabs: ${list.join(', ')}`);
  for (const [i, label] of list.entries()) {
    if (!i) continue; // already on it
    const down = await scrollDown(page);
    await open(page, phone, label);
    await sleep(900);
    await dismiss(page);
    const m = await measure(page);
    check(!m.bad.length, `${vp} ${label}: nothing drags sideways${m.bad.length ? ` (${m.bad.join(', ')})` : ''}`);
    check(m.top === 0, `${vp} ${label}: opens at the top (was ${down}px down before, now ${m.top}px)`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp}-${SCHEME}-${label.replace(/\W+/g, '_')}.png` });
    // Its tabs (a row of tabs or chips): each one opens at the top too.
    const rows = await page.locator('.app-scroll [role="tablist"]').count();
    for (let r = 0; r < Math.min(rows, 2); r++) {
      const row = page.locator('.app-scroll [role="tablist"]').nth(r);
      if (!(await row.isVisible().catch(() => false))) continue;
      const idx = await row.evaluate((el) => {
        document.querySelectorAll('[data-check-tab]').forEach((x) => x.removeAttribute('data-check-tab'));
        const bs = [...el.querySelectorAll('[role="tab"], button')].filter((b) => !b.disabled && b.offsetParent);
        const isOpen = (b) => b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-pressed') === 'true' || b.hasAttribute('aria-current') || /(^|\s)(on|active|selected|current)(\s|$)/.test(b.className);
        const i = bs.findIndex((b) => !isOpen(b));
        if (i >= 0) bs[i].setAttribute('data-check-tab', '1');
        return i;
      });
      if (idx < 0) continue;
      const before = await page.evaluate(() => {
        const sc = document.querySelector('.app-scroll');
        const row = document.querySelector('[data-check-tab]').closest('[role="tablist"]');
        const natural = row.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
        sc.scrollTop = sc.scrollHeight;
        return { natural: Math.round(natural), view: sc.clientHeight, down: Math.round(sc.scrollTop) };
      });
      if (before.down < 40) continue; // too short to scroll: nothing to check
      const name = await page.locator('[data-check-tab]').innerText().catch(() => '?');
      await page.locator('[data-check-tab]').click().catch(() => {});
      await sleep(700);
      await dismiss(page);
      const after = await page.evaluate(() => {
        document.querySelector('[data-check-tab]')?.removeAttribute('data-check-tab');
        return Math.round(document.querySelector('.app-scroll')?.scrollTop || 0);
      });
      const want = before.natural < before.view / 2 ? 0 : null;
      check(want === null ? after <= Math.max(0, before.natural) : after === 0, `${vp} ${label}, tab "${name.split('\n')[0].trim()}": opens at the top (was ${before.down}px down, now ${after}px)`);
    }
  }
  // The forms with date and time boxes Asher saw slide sideways, and a few
  // that popped the keyboard up on open: none slides, and nothing has focus
  // that would bring the keyboard up before a box is tapped.
  for (const f of FORMS) {
    await open(page, phone, f.tab);
    await sleep(800);
    await dismiss(page);
    let ok = true;
    for (const sel of f.steps) {
      const loc = page.locator(sel).first();
      await loc.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      await loc.click({ timeout: 5000 }).catch(() => (ok = false));
      await sleep(600);
    }
    if (!ok) {
      check(false, `${vp} ${f.name}: opened`);
      continue;
    }
    const m = await measure(page);
    check(!m.bad.length, `${vp} ${f.name}: nothing drags sideways${m.bad.length ? ` (${m.bad.join(', ')})` : ''}`);
    const typing = await page.evaluate(() => {
      const el = document.activeElement;
      const text = el && ((/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(button|checkbox|radio|range|color|file|submit|reset|image)$/.test(el.type || '')) || el.isContentEditable);
      return text ? `${el.tagName.toLowerCase()}${el.type ? `[${el.type}]` : ''}` : '';
    });
    const loud = await page.evaluate(() =>
      [...document.querySelectorAll('.panel-backdrop input, .panel-backdrop textarea, .app-scroll input, .app-scroll textarea, .sheet input, .sheet textarea')]
        .filter((el) => el.offsetParent && !['off', 'username', 'current-password', 'new-password', 'name'].includes(el.getAttribute('autocomplete')))
        .map((el) => `${el.tagName.toLowerCase()} ${el.getAttribute('aria-label') || el.placeholder || el.type} (${el.getAttribute('autocomplete')})`),
    );
    check(!loud.length, `${vp} ${f.name}: every box has contact AutoFill off${loud.length ? ` (${loud.slice(0, 3).join(', ')})` : ''}`);
    // A computer keeps the cursor in the first box (no keyboard to pop up).
    if (vp !== 'desk') check(!typing, `${vp} ${f.name}: no box takes focus by itself (the keyboard waits for a tap)${typing ? ` (${typing} has focus)` : ''}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp}-${SCHEME}-form-${f.name.replace(/\W+/g, '_')}.png` });
    await page.keyboard.press('Escape');
    await sleep(300);
    for (let i = 0; i < 3 && (await page.locator('.panel-backdrop').count()); i++) {
      await page.locator('.panel-backdrop [aria-label="Close"], .panel-backdrop button:text-is("Cancel")').first().click({ timeout: 2000 }).catch(() => {});
      await sleep(300);
    }
  }
  // The electrical diagram: it opens to look at, the port list is one tap
  // away, and each panel over the drawing opens at its top.
  if (phone) {
    await open(page, phone, 'Resources');
    await sleep(800);
    const pic = page.locator('.res-diagram-pic');
    if (await pic.count()) {
      await pic.click();
      await sleep(900);
      const menu = async (label) => {
        await page.locator('.dg4-head .row-menu-btn').click();
        await page.locator('.dg4-head [role="menuitem"]', { hasText: label }).click();
        await sleep(400);
      };
      check(!(await page.locator('.dg4-tools').count()), `${vp} electrical diagram: opens to look at (no editing buttons until Edit)`);
      await menu('How to edit');
      const down = await page.evaluate(() => {
        const s = document.querySelector('.dg-side');
        s.style.maxHeight = '120px'; // so there's something to scroll
        s.scrollTop = s.scrollHeight;
        return Math.round(s.scrollTop);
      });
      await menu('Wire colors');
      const top = await page.evaluate(() => Math.round(document.querySelector('.dg-side').scrollTop));
      check(down > 0 && top === 0, `${vp} electrical diagram: a panel opens at its top (the last one was ${down}px down, now ${top}px)`);
      await page.locator('.dg4-side-x').click();
      await page.locator('.dg4-tabs button', { hasText: 'Port list' }).click();
      await sleep(300);
      const row = await page.locator('.dg4-hub button', { hasText: 'Motor 0' }).first().innerText().catch(() => '');
      check(/Motor 0\s+Front Left Wheel/.test(row), `${vp} electrical diagram: the port list says Control Hub motor 0 is the Front Left Wheel (${row.replace(/\s+/g, ' ')})`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp}-${SCHEME}-diagram-ports.png` });
      await page.locator('.dg-close').click().catch(() => {});
      await sleep(400);
    }
  }
  check(!errors.length, `${vp}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
