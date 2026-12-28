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
// - offline, and a first visit
// All names and data are made up. Run (its own emulator ports):
//   node scripts/check-first-open.mjs            starts the emulators itself
//   --only reopen,deploy     some of the runs    --keep  keep the two builds
//   --shots DIR              pictures along the way
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
async function make(name) {
  const outDir = join(DIR, name);
  if (existsSync(join(outDir, 'sw.js'))) return outDir;
  process.env.GITHUB_SHA = `${name}000000000000`.slice(0, 12);
  const stamp = { name: 'stamp', transform: (code, id) => (/src\/(main|components\/RobotView|components\/Judging)\.jsx$/.test(id) ? { code: `${code}\nglobalThis.__build = ${JSON.stringify(name)};`, map: null } : null) };
  await build({ root, logLevel: 'error', plugins: [pointed, stamp], build: { outDir, emptyOutDir: true } });
  return outDir;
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
  p.open = async (path = '', { until = /^app: (?!Loading)/, stay = 0, max = 60000 } = {}) => {
    p.log = [];
    p.errors = [];
    p.page = await ctx.newPage();
    p.page.on('pageerror', (e) => p.errors.push(e.message));
    p.t0 = Date.now();
    p.page.goto(`${BASE}?home=3${path}`, { waitUntil: 'commit' }).catch(() => {});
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
