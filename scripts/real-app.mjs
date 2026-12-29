// The real app (src/data/firebaseStore.js, not the demo store) in a real
// browser, talking to the emulators with the real rules, for the emu-*.mjs
// checks that need what the demo can't show: what a save leaves in Firestore,
// or what two people see. Run those inside
//   npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-…
// Nothing outside this computer is ever reached.
import { createRequire } from 'node:module';
import { build, createServer, preview } from 'vite';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!PROJECT?.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST)
  throw new Error('Run this inside emulators:exec with firestore,auth and a demo- project.');

const fns = createRequire(new URL('../functions/package.json', import.meta.url));
export const db = fns('firebase-admin/firestore').getFirestore(fns('firebase-admin/app').initializeApp({ projectId: PROJECT }, 'real-app'));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const idOf = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');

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

// firebaseStore.js as it is, pointed at the emulators.
export const toEmulators = {
  name: 'to-emulators',
  enforce: 'pre',
  transform(code, id) {
    if (!id.split('?')[0].endsWith('/src/data/firebaseStore.js')) return null;
    let out = code;
    const swap = (a, b) => {
      if (!out.includes(a)) throw new Error(`real-app.mjs: firebaseStore.js no longer has: ${a}`);
      out = out.replace(a, b);
    };
    swap('import {\n  browserLocalPersistence,', 'import {\n  connectAuthEmulator,\n  browserLocalPersistence,');
    swap('import {\n  initializeFirestore,', 'import {\n  connectFirestoreEmulator,\n  initializeFirestore,');
    swap('initializeApp(firebaseConfig)', `initializeApp({ apiKey: 'demo', projectId: '${PROJECT}', appId: 'demo' })`);
    const signIn = 'if (auth.reloadAndSetCurrentUserOrClear)';
    swap(
      signIn,
      `connectAuthEmulator(auth, 'http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}', { disableWarnings: true }); onAuthStateChanged(auth, (u) => { window.__uid = u?.uid || null; }); ${signIn}`,
    );
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
    const was = out;
    out = out.replace(/(const db = initializeFirestore\(app, \{[\s\S]*?\n\}\);)/, `$1\nconnectFirestoreEmulator(db, '${host}', ${port});`);
    if (out === was) throw new Error('real-app.mjs: firebaseStore.js sets up Firestore differently now');
    return { code: out, map: null };
  },
};

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desk: { viewport: { width: 1440, height: 900 } },
};

// open(name, { manager, vp }): that person, signed in on their own device,
// past the first-open cards. close() stops the browser and the app.
// built: a production build in that folder, for judging how fast something is
// (dev loads every module on its own and runs React's effects twice).
export async function realApp({ built = '', args = [] } = {}) {
  let server;
  if (built) {
    await build({ plugins: [toEmulators], logLevel: 'error', build: { outDir: built, emptyOutDir: true } });
    server = await preview({ build: { outDir: built }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  } else {
    server = await createServer({ plugins: [toEmulators], server: { port: 0, host: '127.0.0.1', hmr: false }, logLevel: 'error', cacheDir: 'node_modules/.vite-real-app' });
    await server.listen();
  }
  const base = `http://localhost:${server.httpServer.address().port}`;
  const browser = await playwright().chromium.launch({ args });
  const url = (view) => `${base}/${view ? `?open=view:${view}` : ''}`;
  async function open(name, { manager = false, vp = 'desk' } = {}) {
    const ctx = await browser.newContext({ ...SIZES[vp], serviceWorkers: 'block' });
    ctx.setDefaultTimeout(20000);
    await ctx.route('**/*', (r) => (['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
    // Been here before: no welcome, tour, look picker or what's-new card in the way.
    await db.doc(`chatReads/${idOf(name)}`).set({ owner: name, reads: { general: Date.now() }, seen: { welcome: 5, version: '99.0.0' } });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    // The season's look card can come up any time after the page: keep the look.
    await page.addLocatorHandler(page.locator('.lp-gate'), async (gate) => {
      await gate.locator('button').filter({ hasText: /^(Keep |Done|Next|Got it|Not now)/ }).last().click();
    });
    await page.goto(url());
    await page.waitForFunction(() => window.__uid, null, { timeout: 60000 });
    const uid = await page.evaluate(() => window.__uid);
    await db.doc(`members/${uid}`).set({ name, via: 'password', ...(manager && { admin: true }) });
    await db.doc(`people/${uid}`).set({ name, joinedAt: Date.now() - 4 * 86400000 });
    page.go = async (view) => {
      await page.goto(url(view));
      await page.locator('.app').waitFor();
      await sleep(1500);
      // Any first-open card left (the season's looks): its last button. They
      // can come a moment after the page, so look until none has for a while.
      for (let i = 0, quiet = 0; i < 20 && quiet < 4; i++) {
        const tapped = await page.evaluate(() => {
          const card = [...document.querySelectorAll('.lp-gate, .tour-welcome, .panel-backdrop, [role=dialog]')].find((x) => x.getBoundingClientRect().width > 0);
          const b = card && [...card.querySelectorAll('button')].filter((x) => /^(Got it|Let.s|Not now|Later|Maybe later|Keep |Done|Next|Skip)/.test(x.textContent.trim())).at(-1);
          b?.click();
          return !!b;
        });
        quiet = tapped ? 0 : quiet + 1;
        await sleep(600);
      }
    };
    return page;
  }
  return {
    open,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}
