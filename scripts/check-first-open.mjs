// Opening the app on a slow phone connection (one bar: 400 kbps, 400 ms round
// trips), in a real browser, on a production build of the real app
// (src/data/firebaseStore.js against the emulators), with its service worker,
// served like the live site. Each run writes down what was on the screen and
// when, and checks:
// - opened before: the loading screen is up at once (from the saved copy) and
//   the app doesn't wait on sign-in's own servers
// - the loading screen comes up once: never again after a page has shown
// - Today never says something it doesn't know yet (initials for someone with
//   a photo, "Adopt a pet" to someone with one, "Nothing needs you")
// - old copy + new deploy: the old one opens, nothing of it goes missing, and
//   the new one is what opens next (and what a quiet update loads)
// - a deploy caught halfway (the new worker, still the old page), on both
//   addresses, for a quiet update and for one with an Update screen, and from
//   the app before this one (--today REF, a commit): never stuck on the old one
// - Update tapped before the new version could be saved, full storage, and the
//   20 minutes a quiet update waits to be saved
// - offline, and a first visit
// - nothing saved here and a server that doesn't answer: it says so, and says
//   nothing it doesn't know; the one-moment screen has a way out
// - dark or light from the first frame, whatever the phone is set to, and
//   storage turned off or full
// - a sign-in the server refuses is signed out; one it only couldn't check isn't
// All names and data are made up. Run (its own emulator ports):
//   node scripts/check-first-open.mjs            starts the emulators itself
//   --only reopen,deploy     some of the runs    --keep  keep the two builds
//   --shots DIR              pictures along the way
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OWNER } from '../functions/shared/team.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, def = '') => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : def);
const PROJECT = 'demo-first-open';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  // The emulators, on ports of their own.
  const dir = mkdtempSync(join(tmpdir(), 'first-open-'));
  const conf = join(root, `.first-open-${process.pid}.json`);
  writeFileSync(conf, JSON.stringify({ firestore: { rules: 'firestore.rules' }, emulators: { auth: { host: '127.0.0.1', port: 9396 }, firestore: { host: '127.0.0.1', port: 8396, websocketPort: 9397 }, hub: { port: 4396 }, logging: { port: 4397 }, ui: { enabled: false } } }));
  const again = [process.execPath, fileURLToPath(import.meta.url), ...argv].map((a) => `'${a}'`).join(' ');
  const r = spawnSync('npx', ['firebase-tools@15.39.0', 'emulators:exec', '--config', conf, '--only', 'firestore,auth', '--project', PROJECT, again], { stdio: ['ignore', 'inherit', 'ignore'], cwd: root, env: { ...process.env, FIRST_OPEN_DIR: dir } });
  rmSync(conf, { force: true });
  if (!argv.includes('--keep')) rmSync(dir, { recursive: true, force: true });
  process.exit(r.status ?? 1);
}

const { build } = await import('vite');
const { SlowNet, playwright, recorder, site, sleep } = await import('./first-open-kit.mjs');
const { toEmulators, db, idOf } = await import('./real-app.mjs');
const fns = createRequire(new URL('../functions/package.json', import.meta.url));
const auth = fns('firebase-admin/auth').getAuth(fns('firebase-admin/app').getApps()[0]);
const ONLY = opt('only') ? opt('only').split(',') : null;
const SHOTS = opt('shots');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const DIR = opt('dir') || process.env.FIRST_OPEN_DIR;

let failed = 0;
const check = (ok, label) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
};

// ---------- the slow line, in front of everything the app talks to ----------
const net = new SlowNet();
const fsPort = await net.front(Number(process.env.FIRESTORE_EMULATOR_HOST.split(':')[1]), 5643);
const authPort = await net.front(Number(process.env.FIREBASE_AUTH_EMULATOR_HOST.split(':')[1]), 5644);
const BAR = { kbps: 400, rtt: 400 };

// ---------- two builds: the one people have, and a newer one ----------
const pointed = {
  ...toEmulators,
  transform(code, id) {
    const out = toEmulators.transform(code, id);
    if (!out) return out;
    return {
      code: out.code
        .replace(process.env.FIREBASE_AUTH_EMULATOR_HOST, `127.0.0.1:${authPort}`)
        .replace(/connectFirestoreEmulator\(db, '[^']+', \d+\)/, `connectFirestoreEmulator(db, '127.0.0.1', ${fsPort})`)
        // Like the live settings: with an address for sign-in pop-ups.
        .replace("{ apiKey: 'demo',", "{ apiKey: 'demo', authDomain: 'sign-in.example',"),
      map: null,
    };
  },
};
const codeOf = (name) => `${name}000000000000`.slice(0, 12);
const stamp = (name) => ({ name: 'stamp', transform: (code, id) => (/src\/(main|components\/RobotView|components\/Judging)\.jsx$/.test(id) ? { code: `${code}\nglobalThis.__build = ${JSON.stringify(name)};`, map: null } : null) });
// release: a version with an Update screen (as if src/updateNow.js had changed), not only newer code.
async function make(name, release = false) {
  const outDir = join(DIR, name);
  if (existsSync(join(outDir, 'sw.js'))) return outDir;
  process.env.GITHUB_SHA = codeOf(name);
  await build({ root, logLevel: 'error', plugins: [pointed, stamp(name)], build: { outDir, emptyOutDir: true }, ...(release && { define: { __NOW_ID__: JSON.stringify(name), __BUILD_ID__: JSON.stringify(`r${name}`) } }) });
  if (release) {
    const f = join(outDir, 'version.json');
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), now: name, version: `r${name}` }));
  }
  return outDir;
}
// The app as it was at a commit, built with its own files (only its opening
// and updating matter here, so it isn't pointed at anything: it stays on its
// first screen).
async function makeAt(ref, name) {
  const outDir = join(DIR, name);
  if (existsSync(join(outDir, 'sw.js'))) return outDir;
  const src = join(DIR, `${name}-src`);
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const r = spawnSync('bash', ['-c', `git archive "${ref}" | tar -x -C "${src}"`], { cwd: root });
  if (r.status || !existsSync(join(src, 'package.json'))) return null;
  symlinkSync(join(root, 'node_modules'), join(src, 'node_modules'));
  // (Its config reads files from the folder it runs in.)
  const js = `import { build } from 'vite'; const name = ${JSON.stringify(name)}; await build({ logLevel: 'error', plugins: [{ name: 'stamp', transform: (c, id) => (/src\\/main\\.jsx$/.test(id) ? { code: c + '\\nglobalThis.__build = ' + JSON.stringify(name) + ';', map: null } : null) }], build: { outDir: ${JSON.stringify(outDir)}, emptyOutDir: true } });`;
  writeFileSync(join(src, 'build-it.mjs'), js);
  const b = spawnSync(process.execPath, ['build-it.mjs'], { cwd: src, stdio: 'inherit', env: { ...process.env, GITHUB_SHA: codeOf(name) } });
  rmSync(src, { recursive: true, force: true });
  return b.status ? null : outDir;
}
const oldBuild = await make('old');
const newBuild = await make('new');
const live = await site(oldBuild);
const PORT = await net.front(live.port, 5642);
const BASE = `http://localhost:${PORT}/`;

// ---------- made-up people and data ----------
const ME = 'Robin Sample';
async function seed(uid, name, four) {
  const day = new Date().toISOString().slice(0, 10);
  const all = [
    [`members/${uid}`, { name, via: 'password', ...(four && { admin: true }) }],
    [`people/${uid}`, { name, joinedAt: Date.now() - 40 * 86400000 }],
    [`chatReads/${idOf(name)}`, { owner: name, reads: { general: Date.now() }, seen: { welcome: 5, version: '99.0.0' } }],
    [`profiles/${idOf(name)}`, { name, photo: { url: `http://127.0.0.1:${PORT}/icon-512.png`, path: 'x' }, updatedAt: Date.now() }],
    [`roles/${idOf(name)}`, { name, title: 'Builder' }],
    [`pets/${idOf(name)}`, { person: name, species: 'cat', name: 'Biscuit', adoptedAt: Date.now() - 20 * 86400000, xp: 40, fedAt: Date.now(), playedAt: Date.now() }],
    ['tasks/t1', { title: 'Charge the spare battery', status: 'todo', priority: 'high', assignees: [name], subteam: '', dueDate: day, createdAt: new Date(), createdBy: name, updatedAt: new Date(), updatedBy: name }],
    ['settings/names', { renames: {} }],
    ['settings/team', { teamDays: null }],
  ];
  // A season's worth of other people's things, so there's something to load.
  for (let i = 0; i < 60; i++) all.push([`tasks/x${i}`, { title: `Made-up task ${i}`, status: i % 3 ? 'done' : 'todo', priority: 'medium', assignees: [`Person ${i % 9}`], subteam: '', dueDate: '', notes: 'Something to do. '.repeat(20), createdAt: new Date(), createdBy: name, updatedAt: new Date(), updatedBy: name }]);
  for (let i = 0; i < all.length; i += 300) {
    const b = db.batch();
    for (const [p, d] of all.slice(i, i + 300)) b.set(db.doc(p), d);
    await b.commit();
  }
}

const browser = await playwright().chromium.launch();
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: playwright().devices['iPhone 13'].userAgent };
// A phone: its own storage, which stays when the app is closed.
async function phone() {
  const ctx = await browser.newContext(PHONE);
  ctx.setDefaultTimeout(60000);
  const p = { ctx, log: [], errors: [], t0: 0 };
  await ctx.exposeBinding('__log', (_, e) => p.log.push(e));
  // Opened from its icon on the Home Screen.
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
  await ctx.addInitScript(recorder);
  // Sign-in's own frame (Google's, for pop-ups the app doesn't use): on a real
  // bad connection it takes seconds; here it never comes, after 6 of them.
  await ctx.route(/^https:\/\//, async (r) => {
    if (/apis\.google\.com/.test(r.request().url())) p.google = (p.google || 0) + 1, await sleep(net.kbps ? 6000 : 50);
    await r.abort().catch(() => {});
  });
  // Opens the app from closed; back once `until` is in the log (or the time's up).
  p.open = async (path = '', { until = /^app: (?!Loading)/, stay = 0, max = 60000, base = BASE } = {}) => {
    p.log = [];
    p.errors = [];
    p.page = await ctx.newPage();
    p.page.on('pageerror', (e) => p.errors.push(e.message));
    p.t0 = Date.now();
    p.page.goto(`${base}?home=3${path}`, { waitUntil: 'commit' }).catch(() => {});
    while (Date.now() - p.t0 < max && !p.log.some((e) => until.test(e.what))) await sleep(50);
    if (stay) await sleep(stay);
    return p.log;
  };
  p.close = async () => {
    await p.page?.close();
    await sleep(300);
  };
  p.at = (re) => {
    const e = p.log.find((x) => re.test(x.what));
    return e ? Math.round(e.at - p.t0) : null;
  };
  // How many separate times the loading screen came up.
  p.loadings = () => p.log.filter((e, i, l) => /^loading screen/.test(e.what) && !(i && /^(loading screen|paint|page starts)/.test(l[i - 1].what) && !/^page starts/.test(l[i - 1].what))).length;
  p.show = (title) => {
    console.log(`\n  ${title}`);
    for (const e of p.log) console.log(`    ${((e.at - p.t0) / 1000).toFixed(2).padStart(6)} s  ${e.what}${e.more ? ` ${e.more}` : ''}`);
    if (p.errors.length) console.log(`    page errors: ${p.errors.join(' | ')}`);
  };
  p.shot = async (name) => SHOTS && (await p.page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {}));
  return p;
}
// Signed in, with the app's copy saved: how everyone's phone is.
async function regular(name = ME, four = false) {
  net.set();
  live.deploy(oldBuild);
  const p = await phone();
  await p.open('', { until: /^card: / });
  await p.page.waitForFunction(() => window.__uid);
  await seed(await p.page.evaluate(() => window.__uid), name, four);
  await p.close();
  await p.open('', { stay: 500 });
  // The first look at the server, and the whole copy saved.
  await p.page.waitForFunction(async () => (await Promise.all((await caches.keys()).filter((k) => /\|old/.test(k)).map(async (k) => !!(await (await caches.open(k)).match(new URL('./', location.href)))))).some(Boolean), null, { timeout: 60000 });
  await p.page.waitForFunction(() => /Charge the spare/.test(document.body.innerText) && navigator.serviceWorker.controller, null, { timeout: 30000 });
  await sleep(2500);
  await p.close();
  return p;
}
const WRONG = /INITIALS|ADOPT A PET|NOTHING NEEDS YOU/;
const wrongs = (p) => [...new Set(p.log.filter((e) => WRONG.test(e.what)).map((e) => e.what))];
const wants = (name) => !ONLY || ONLY.includes(name);

try {
  // ---------- opened from closed, one bar ----------
  for (const four of [false, true]) {
    const id = four ? 'reopen4' : 'reopen';
    if (!wants(id)) continue;
    const p = await regular(four ? OWNER : ME, four);
    net.set(BAR);
    await p.open('', { stay: 15000 });
    p.show(`${id}: opened from closed, one bar${four ? ' (4.0)' : ''}`);
    check(p.at(/^loading screen/) !== null && p.at(/^loading screen/) < 1500, `${id}: the loading screen is up at once (${p.at(/^loading screen/)} ms)`);
    check(p.at(/^app:/) !== null && p.at(/^app:/) < 5000, `${id}: the app is up in a few seconds (${p.at(/^app:/)} ms)`);
    check(p.loadings() === 1, `${id}: the loading screen came up once (${p.loadings()})`);
    check(!wrongs(p).length, `${id}: Today never said something wrong (${wrongs(p).join(' / ') || 'nothing'})`);
    check(/photo, pet, task|photo, no pet line, task/.test(p.log.at(-1).what), `${id}: and ends with the real thing (${p.log.at(-1).what})`);
    await p.shot(id);
    // 4.0's loading screen for the season (loading/): the app leaves its note
    // for the people who have 4.0 and nobody else.
    const note = () => p.page.evaluate(() => localStorage.getItem('loading-4')).catch(() => '?');
    check(!!(await note()) === four, `${id}: ${four ? 'the note for 4.0’s loading screen is on the device' : 'no 4.0, so no note for its loading screen'}`);
    check(!p.errors.length, `${id}: no page errors (${p.errors.join(' | ') || 'none'})`);
    if (four) {
      // Sign out: the next person on this device gets the plain one.
      net.set();
      // (Clicked from the page: the first day's welcome can be on top.)
      const press = (find) => p.page.waitForFunction((f) => { const e = [...document.querySelectorAll(f[0])].find((x) => !f[1] || x.textContent.trim() === f[1]); e?.click(); return !!e; }, find, { timeout: 15000 });
      const go = async () => {
        await press(['.me-btn']);
        await press(['.me-switch']);
        await press(['button:not(.me-switch)', 'Switch user']);
        await p.page.getByText(/Sign in|Who are you|name and password/).first().waitFor({ timeout: 15000 });
      };
      await go().catch((e) => check(false, `${id}: signing out (${e.message.split('\n')[0]})`));
      await p.shot(`${id}-out`);
      check((await note()) === null, `${id}: signed out, the note is gone`);
    }
    await p.ctx.close();
  }

  // ---------- so slow that the page itself takes 15 seconds ----------
  if (wants('stall')) {
    const p = await regular();
    net.set(BAR);
    live.hold = 15000;
    await p.open('', { stay: 1000 });
    live.hold = 0;
    p.show('stall: opened from closed, the page itself takes 15 s to come');
    check(p.at(/^loading screen/) !== null && p.at(/^loading screen/) < 1500, `stall: the loading screen doesn't wait for it (${p.at(/^loading screen/)} ms)`);
    await p.ctx.close();
  }

  // ---------- the saved copy is old: a new version was deployed ----------
  if (wants('deploy')) {
    const p = await regular();
    live.deploy(newBuild);
    net.set({ kbps: 3000, rtt: 100 }); // quick enough for the new copy to come in while the app is open
    await p.open('', { stay: 25000 });
    p.show('deploy: opened on the old copy, a new version is live');
    const build = () => p.page.evaluate(() => globalThis.__build).catch(() => '?');
    check((await build()) === 'old', `deploy: the saved copy opened (${await build()})`);
    check(p.loadings() === 1, `deploy: the app stayed: the loading screen came up once (${p.loadings()})`);
    // A page whose code hasn't been fetched yet, after the new copy took over.
    const got = await p.page.evaluate(async () => {
      const names = (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat();
      const chunk = names.filter((u) => /\/Judging-/.test(u));
      const srcs = [...document.scripts].map((s) => s.src).filter((s) => /index-/.test(s));
      const code = await (await fetch(srcs[0])).text();
      const want = /Judging-[\w-]+\.js/.exec(code)?.[0];
      const res = await fetch(new URL(`assets/${want}`, location.href));
      return { want, status: res.status, chunk: chunk.length };
    });
    check(got.status === 200, `deploy: the old version's own files are still there for it (${got.want}: ${got.status})`);
    // Out of the app: the new version loads quietly; coming back it's there.
    const before = p.log.length;
    await p.page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(6000);
    check((await build()) === 'new', `deploy: put away, it moved to the new version (${await build()})`);
    check(p.log.slice(before).filter((e) => /^page starts/.test(e.what)).length === 1, 'deploy: in one reload');
    await p.close();
    net.set(BAR);
    await p.open('', { stay: 12000 });
    p.show('deploy: the next open, one bar');
    check((await build()) === 'new', `deploy: the next open is the new version (${await build()})`);
    check(p.loadings() === 1, `deploy: and the loading screen came up once (${p.loadings()})`);
    await p.ctx.close();
  }

  // ---------- a deploy caught halfway, and updates that can't finish ----------
  const at = (page) => page.evaluate(() => ({ build: globalThis.__build, update: !!document.querySelector('.update-gate') })).catch(() => ({}));
  const say = (s) => `${s.build}${s.update ? ' with its Update screen' : ''}`;
  const savedCopy = (page, code, ms = 30000) =>
    page.waitForFunction(async (c) => { for (const k of await caches.keys()) if (k.endsWith(`|${c}`) && (await (await caches.open(k)).match(new URL('./', location.href).href))) return true; return false; }, codeOf(code), { timeout: ms }).then(() => true, () => false);
  // What someone does: Update if it's asked, else put the app away and open it again.
  const update = async (page) => {
    if (await page.locator('.update-gate button.primary').count()) await page.locator('.update-gate button.primary').first().click();
    else
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    await sleep(3000);
  };
  if (wants('halfdeploy')) {
    const release = await make('release', true);
    const today = await makeAt(opt('today', '8db45f5'), 'today');
    if (!today) console.log('     (halfdeploy: the app before this one isn’t in this copy of the repository: skipped)');
    const dirs = { old: oldBuild, new: newBuild, release, today };
    for (const under of ['/', '/HarryTrotters/'])
      for (const chain of [['old', 'new'], ['old', 'release'], ...(today ? [['today', 'old', 'release'], ['today', 'old', 'new']] : [])]) {
        net.set();
        live.under = under;
        live.over = {};
        live.deploy(dirs[chain[0]]);
        const base = `${BASE.slice(0, -1)}${under}`;
        const p = await phone();
        const go = async (stay) => (await p.open('', { until: /^(card|app)|loading screen: Something|blank/, base, max: 3000 }), await sleep(stay));
        await go(1500);
        let ok = await savedCopy(p.page, chain[0]);
        const seen = [chain[0]];
        await p.close();
        for (const to of chain.slice(1)) {
          const from = seen.at(-1).split(' ')[0];
          live.deploy(dirs[to]);
          live.over = { 'index.html': dirs[from] };
          await go(5000);
          await p.close();
          await go(1500);
          const wrong = await p.page.evaluate(async ([c, main]) => { const k = (await caches.keys()).find((x) => x.endsWith(`|${c}`)); const page = k && (await (await caches.open(k)).match(new URL('./', location.href).href)); return !!page && !(await page.text()).includes(main); }, [codeOf(to), /assets\/index-[\w-]+\.js/.exec(readFileSync(join(dirs[to], 'index.html'), 'utf8'))[0]]);
          if (wrong) ok = false;
          live.over = {}; // the deploy is through
          await update(p.page);
          await p.close();
          await go(3500);
          await update(p.page);
          await p.close();
          await go(2500);
          const now = await at(p.page);
          seen.push(say(now) + (wrong ? ' (the old page saved as the new version)' : ''));
          await p.close();
          await go(1500);
          const again = await at(p.page);
          ok &&= now.build === to && !now.update && again.build === to && !again.update;
          await p.close();
        }
        check(ok, `halfdeploy, ${under}, ${chain.join(' then ')}: ends on the new version each time (${seen.join(' → ')})`);
        await p.ctx.close();
      }
    live.under = '/';
    live.over = {};
  }
  if (wants('tapped')) {
    const release = await make('release', true);
    net.set();
    live.deploy(oldBuild);
    const p = await phone();
    const go = async (stay) => (await p.open('', { until: /^card: /, max: 20000 }), await sleep(stay));
    await go(1500);
    await savedCopy(p.page, 'old');
    await p.close();
    // The new version's last files take forever: it's never saved whole.
    live.deploy(release);
    live.slow = (rel) => (/assets\/(RobotView|Scout|Learn)-/.test(rel) ? sleep(60000) : null);
    await go(2500);
    const first = await at(p.page);
    await update(p.page);
    const after = await at(p.page);
    const opens = [];
    for (let i = 0; i < 3; i++) {
      await p.close();
      await go(2000);
      opens.push(await at(p.page));
    }
    check(first.build === 'old' && first.update && after.build === 'release', `tapped: the old copy opens with its Update screen, and Update gets the new one (${say(first)} → ${say(after)})`);
    check(opens.every((o) => o.build === 'release' && !o.update), `tapped: opened again, before it could be saved whole: still the new one (${opens.map(say).join(' | ')})`);
    // The network is down to nothing: the saved one, not a blank page.
    await p.close();
    live.hold = 30000;
    await go(0);
    const slow = await at(p.page);
    check(slow.build === 'old', `tapped: and the saved one when the network doesn't answer (${say(slow)}, ${p.at(/^loading screen/)} ms)`);
    live.hold = 0;
    live.slow = null;
    await p.ctx.close();
  }
  if (wants('limit')) {
    // Newer code that can't be saved whole: put away, the app waits for it, but
    // not longer than 20 minutes (the page's own clock, moved on by hand).
    net.set();
    live.deploy(oldBuild);
    const p = await phone();
    await p.open('', { until: /^card: /, max: 20000, stay: 1500 });
    await savedCopy(p.page, 'old');
    await p.close();
    live.deploy(newBuild);
    live.slow = (rel) => (/assets\/(RobotView|Scout|Learn)-/.test(rel) ? sleep(600000) : null);
    await p.ctx.clock.install();
    await p.open('', { until: /^card: /, max: 20000, stay: 4000 });
    const away = (on) =>
      p.page.evaluate((h) => {
        Object.defineProperty(document, 'visibilityState', { get: () => (h ? 'hidden' : 'visible'), configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      }, on);
    const builds = [];
    for (const minutes of [0, 10, 11]) {
      await away(false);
      await p.page.clock.fastForward(minutes * 60000).catch(() => {});
      await sleep(1500);
      await away(true);
      await sleep(4000);
      builds.push((await at(p.page)).build);
    }
    check(builds.join() === 'old,old,new', `limit: put away with the new version not saved: at once, after 10 minutes, after 21: ${builds.join(', ')}`);
    live.slow = null;
    await p.ctx.close();
  }
  if (wants('full')) {
    const release = await make('release', true);
    net.set();
    live.deploy(oldBuild);
    const p = await phone();
    const go = async (stay) => (await p.open('', { until: /^card: /, max: 20000 }), await sleep(stay));
    await go(1500);
    await savedCopy(p.page, 'old');
    await sleep(3000); // the part pictures
    const cdp = await p.ctx.newCDPSession(p.page);
    const origin = BASE.slice(0, -1);
    const { usage } = await cdp.send('Storage.getUsageAndQuota', { origin });
    await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: Math.round(usage) + 10 });
    live.deploy(release);
    const keep = p.page; // (the limit lasts as long as this one is open)
    const opens = [];
    for (let i = 0; i < 4; i++) {
      await go(4000);
      opens.push(await at(p.page));
      if (opens.at(-1).update) await update(p.page), opens.push(await at(p.page));
      await p.close();
    }
    const left = await keep.evaluate(async () => { const out = []; for (const k of await caches.keys()) if (k.startsWith('ftc-/|')) out.push(`${k.split('|')[1]}${(await (await caches.open(k)).match(new URL('./', location.href).href)) ? '' : ' (half)'}`); return out.join(); });
    check(opens.slice(-2).every((o) => o.build === 'release' && !o.update), `full: no room for the new version: Update still sticks (${opens.map(say).join(' | ')})`);
    check(!/half/.test(left), `full: and no half-saved copy is left behind (${left})`);
    await p.ctx.close();
  }

  // ---------- one bar, an old copy, a new deploy half-way in ----------
  if (wants('deployslow')) {
    const p = await regular();
    live.deploy(newBuild);
    net.set(BAR);
    await p.open('', { stay: 45000 });
    p.show('deployslow: one bar, old copy, new version live');
    check(p.at(/^loading screen/) < 1500, `deployslow: the loading screen is up at once (${p.at(/^loading screen/)} ms)`);
    check(p.loadings() === 1, `deployslow: the loading screen came up once (${p.loadings()})`);
    check(!wrongs(p).length, `deployslow: nothing wrong said (${wrongs(p).join(' / ') || 'nothing'})`);
    // Closed and opened again on the same bad line, until the new copy is in.
    await p.close();
    net.set({ kbps: 20000, rtt: 20 });
    await p.open('', { stay: 12000 });
    await p.close();
    await p.open('', { stay: 1000 });
    const b = await p.page.evaluate(() => globalThis.__build);
    check(b === 'new', `deployslow: the new version is what opens once it could be saved (${b})`);
    await p.ctx.close();
  }

  // ---------- a page's code won't load ----------
  if (wants('chunk')) {
    const p = await regular();
    net.set();
    // The saved copy lost a file nobody has opened yet, and the network drops it.
    await p.open('', { stay: 500 });
    await p.page.evaluate(async () => {
      for (const k of await caches.keys()) {
        const c = await caches.open(k);
        for (const r of await c.keys()) if (/\/(emoji|RobotView|Scout|Learn)-/.test(r.url)) await c.delete(r);
      }
    });
    await p.close();
    live.hits.length = 0;
    const gone = join(oldBuild, 'assets');
    live.deploy(join(DIR, 'nothing')); // every file is a 404
    await p.open('', { stay: 14000 });
    live.deploy(oldBuild);
    p.show(`chunk: files fetched ahead of time aren't there (${gone ? 'every new request is a 404' : ''})`);
    check(p.loadings() === 1, `chunk: a file fetched ahead of time failing doesn't restart the app (${p.loadings()})`);
    check(/^app:/.test(p.log.at(-1)?.what || ''), `chunk: the app is still up (${p.log.at(-1)?.what})`);
    await p.ctx.close();
  }

  // ---------- no connection at all ----------
  if (wants('offline')) {
    const p = await regular();
    net.offline(true);
    await p.open('', { stay: 6000 });
    p.show('offline: opened with no connection');
    check(p.at(/^loading screen/) < 1500, `offline: the loading screen is up at once (${p.at(/^loading screen/)} ms)`);
    check(p.at(/^app:/) !== null && p.at(/^app:/) < 5000, `offline: the app opens (${p.at(/^app:/)} ms)`);
    check(p.loadings() === 1, `offline: once (${p.loadings()})`);
    // (Initials are right here: this check's photo is on a server that isn't saved on the device.)
    const said = wrongs(p).filter((w) => /ADOPT|NOTHING/.test(w));
    check(!said.length, `offline: nothing wrong said (${said.join(' / ') || 'nothing'})`);
    net.offline(false);
    await p.ctx.close();
  }

  // ---------- nothing saved here, and a server that doesn't answer ----------
  if (wants('silent')) {
    for (const four of [false, true]) {
      const id = four ? 'silent4' : 'silent';
      const p = await regular(four ? OWNER : ME, four);
      // What the app keeps of the team's data is gone (iOS clears it), the sign-in isn't.
      await p.open('', { stay: 0 });
      await p.page.goto(`${BASE}icon-512.png`);
      await p.page.evaluate(async () => { for (const d of await indexedDB.databases()) if (/^firestore/.test(d.name)) await new Promise((r) => Object.assign(indexedDB.deleteDatabase(d.name), { onsuccess: r, onerror: r, onblocked: r })); });
      await p.close();
      const held = [];
      const toStore = new RegExp(`:${fsPort}/`);
      await p.ctx.route(toStore, (r) => void held.push(r));
      await p.open('', { stay: 20000 });
      p.show(`${id}: signed in, nothing saved, the server never answers`);
      const text = () => p.page.evaluate(() => document.body.innerText);
      const notice = () => p.page.evaluate(() => document.querySelector('.cant-reach')?.innerText.replace(/\s+/g, ' ') || '');
      const said = await text();
      check(/^app:/.test(p.log.at(-1).what) && !wrongs(p).some((w) => /ADOPT|NOTHING/.test(w)), `${id}: the app is up and never said "nothing" or "adopt a pet" (${p.log.at(-1).what})`);
      check(!/None yet|Quiet week|caught up|No tasks/i.test(said), `${id}: nor anything else it can't know (${(/None yet|Quiet week|caught up|No tasks/i.exec(said) || ['nothing'])[0]})`);
      check(/Can.t reach the team.s data/.test(await notice()) && !/Wi-?Fi/i.test(said), `${id}: it says so plainly (${(await notice()) || 'no notice'})`);
      await p.shot(id);
      await p.ctx.unroute(toStore);
      for (const r of held) await r.abort().catch(() => {});
      const came = await p.page.waitForFunction(() => /Charge the spare/.test(document.body.innerText) && !document.querySelector('.cant-reach') && !document.querySelector('.today .quiet-wait'), null, { timeout: 60000 }).then(() => true, () => false);
      check(came, `${id}: the server is back: the real thing, no notice and no stand-ins left (${came ? 'yes' : `no: ${await notice()}`})`);
      await p.ctx.close();
    }
  }

  // ---------- the one-moment screen has a way out ----------
  if (wants('moment')) {
    const p = await regular();
    const held = [];
    await p.ctx.route(new RegExp(`:${fsPort}/`), (r) => void held.push(r));
    let next = false; // this sign-in is refused, the new one after it isn't
    await p.ctx.route(new RegExp(`:${authPort}/.*accounts:signUp`), (r) => ((next = true), r.continue()));
    await p.ctx.route(new RegExp(`:${authPort}/.*accounts:lookup`), (r) => next ? r.continue() : r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":{"code":400,"message":"USER_DISABLED"}}' }));
    await p.open('', { stay: 0 });
    const start = await p.page.waitForFunction(() => /One moment/.test(document.body.innerText) && document.body.innerText.replace(/\s+/g, ' ').slice(0, 80), null, { timeout: 15000 }).then((h) => h.jsonValue(), () => 'it never came');
    await sleep(8800);
    p.show(`moment: signed out by the server, which then doesn’t answer (${start})`);
    const end = await p.page.evaluate(() => ({ text: document.body.innerText.replace(/\s+/g, ' '), reload: [...document.querySelectorAll('button')].some((b) => /^Reload$/.test(b.innerText.trim()) && b.getClientRects().length) }));
    check(/One moment/.test(start) && /longer than usual/.test(end.text) && end.reload, `moment: it says it's taking longer, with Reload (${end.text.slice(0, 120)})`);
    await p.shot('moment');
    await p.ctx.close();
  }

  // ---------- the server's word on the saved sign-in ----------
  if (wants('refused')) {
    const p = await regular();
    const ACCOUNT = new RegExp(`:${authPort}/.*accounts:lookup`);
    const NEW = new RegExp(`:${authPort}/.*accounts:signUp`);
    const PASS = new RegExp(`:${authPort}/.*securetoken.*/token`);
    const no = (status, message) => (r) => r.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ error: { code: status, message, errors: [{ message }] } }) });
    const state = () => p.page.evaluate(() => (document.querySelector('.gate .gate-card') ? `card: ${document.querySelector('.gate .gate-card').innerText.replace(/\s+/g, ' ').slice(0, 50)}` : /Charge the spare/.test(document.body.innerText) ? 'in the app' : 'something else'));
    const run = async (account, pass) => {
      let asked = 0;
      let next = false; // signed out: the next sign-in is a new one, and fine
      await p.ctx.route(NEW, (r) => ((next = true), r.continue()));
      await p.ctx.route(ACCOUNT, (r) => ((asked += 1), next ? r.continue() : account(r)));
      if (pass) await p.ctx.route(PASS, (r) => (next ? r.continue() : pass(r)));
      await p.open('', { stay: 7000 });
      const said = await state();
      await p.close();
      await p.ctx.unroute(ACCOUNT);
      await p.ctx.unroute(NEW);
      if (pass) await p.ctx.unroute(PASS);
      return { said, asked };
    };
    const bad = no(400, 'INVALID_ID_TOKEN');
    for (const [what, account, pass] of [
      ['503', no(503, 'Service Unavailable')],
      ['429', no(429, 'TOO_MANY_ATTEMPTS_TRY_LATER')],
      ['a quota', no(403, 'QUOTA_EXCEEDED : Exceeded quota for verifying passwords.')],
      ['a login page instead of the server', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html>Accept the terms</html>' })],
      ['no answer', () => {}],
      ['a dropped connection', (r) => r.abort()],
      ['the short pass refused, and a new one can’t be fetched (503)', bad, no(503, 'Service Unavailable')],
      ['the short pass refused, and a new one can’t be fetched (429)', bad, no(429, 'TOO_MANY_ATTEMPTS_TRY_LATER')],
    ]) {
      const r = await run(account, pass);
      check(r.said === 'in the app' && r.asked > 0, `refused: ${what}: stays signed in (${r.said}, asked ${r.asked})`);
    }
    const r = await run(bad, no(400, 'INVALID_REFRESH_TOKEN'));
    check(/^card.*Sign in/.test(r.said), `refused: INVALID_REFRESH_TOKEN: signed out (${r.said})`);
    await p.open('', { stay: 1500 });
    check(/^card/.test(await state()), `refused: and it stays signed out (${await state()})`);
    await p.ctx.close();
    // For real: the account is turned off, or gone.
    for (const [what, act] of [['turned off', (uid) => auth.updateUser(uid, { disabled: true })], ['deleted', (uid) => auth.deleteUser(uid)]]) {
      const q = await regular();
      const uid = await (await q.open('', { stay: 0 }), q.page.evaluate(() => window.__uid));
      await q.close();
      await act(uid);
      await q.open('', { stay: 7000 });
      const said = await q.page.evaluate(() => !!document.querySelector('.gate .gate-card'));
      check(said, `refused: the account was ${what}: signed out (${said ? 'on the sign-in card' : 'still in the app'})`);
      await q.ctx.close();
    }
  }

  // ---------- light or dark, and storage turned off: from the very first paint ----------
  if (wants('settings')) {
    net.set();
    live.deploy(oldBuild);
    for (const [app, device] of [['dark', 'light'], ['light', 'dark'], [null, 'dark'], [null, 'light']]) {
      const ctx = await browser.newContext({ ...PHONE, colorScheme: device, serviceWorkers: 'block' });
      await ctx.route(/^https:\/\//, (r) => r.abort());
      if (app) await ctx.addInitScript((t) => localStorage.setItem('theme', JSON.stringify(t)), app);
      // What each frame looks like, from the first one with the page in it.
      await ctx.addInitScript(() => {
        window.__seen = [];
        const look = () => {
          const el = document.querySelector('#splash') || document.querySelector('.gate') || document.querySelector('.app');
          if (el && document.body) {
            const light = (c) => { const [r, g, b, a = 1] = (c.match(/[\d.]+/g) || []).map(Number); return a < 0.5 ? null : (r * 3 + g * 6 + b) / 10; };
            const bg = [el, document.body, document.documentElement].map((e) => light(getComputedStyle(e).backgroundColor)).find((x) => x != null);
            // (The app's page is a picture on some looks: its words tell which it is.)
            const now = `${(bg == null ? light(getComputedStyle(el).color) > 140 : bg < 110) ? 'dark' : 'light'} ${el.id || el.className}`;
            if (window.__seen.at(-1) !== now) window.__seen.push(now);
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      const page = await ctx.newPage();
      await page.goto(`${BASE}?demo`);
      await page.waitForFunction(() => document.querySelector('.app') && !document.getElementById('splash'), null, { timeout: 30000 });
      const seen = await page.evaluate(() => window.__seen);
      const want = app || device;
      check(seen.length > 1 && seen.every((s) => s.startsWith(want)), `settings: app ${app || 'as the phone'}, phone ${device}: ${want} from the first frame on (${seen.map((s) => s.slice(0, 30)).join(' → ')})`);
      await ctx.close();
    }
    for (const what of ['blocked', 'full']) {
      const ctx = await browser.newContext(PHONE);
      await ctx.route(/^https:\/\//, (r) => r.abort());
      await ctx.addInitScript((w) => {
        if (w === 'full') Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
        else for (const n of ['localStorage', 'sessionStorage']) Object.defineProperty(window, n, { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });
      }, what);
      for (const [path, up] of [['?demo', '.app'], ['?home=3', '.gate .gate-card']]) {
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(`${BASE}${path}`);
        const ok = await page.waitForFunction((s) => document.querySelector(s) && !document.getElementById('splash'), up, { timeout: 20000 }).then(() => true, () => false);
        check(ok && !errors.length, `settings: storage ${what}: ${path === '?demo' ? 'the app' : 'Sign in'} opens (${errors[0] || (ok ? 'no errors' : 'stuck on the loading screen')})`);
        await page.close();
      }
      await ctx.close();
    }
  }

  // ---------- a phone that has never had the app ----------
  if (wants('first')) {
    live.deploy(oldBuild);
    net.set(BAR);
    const p = await phone();
    await p.open('', { until: /^card: /, max: 90000 });
    p.show('first: a first visit, one bar');
    check(p.at(/^paint: first-contentful/) !== null && p.at(/^paint: first-contentful/) < 3500, `first: the loading screen is painted before the app's code and styles are in (${p.at(/^paint: first-contentful/)} ms)`);
    check(p.at(/^card:/) !== null, `first: Sign in comes up (${p.at(/^card:/)} ms)`);
    check(p.loadings() === 1, `first: the loading screen came up once (${p.loadings()})`);
    await p.ctx.close();
  }
} finally {
  await browser.close();
  live.close();
  net.close();
}
console.log(failed ? `\n${failed} FAILED` : '\nALL OK');
process.exit(failed ? 1 : 0);
