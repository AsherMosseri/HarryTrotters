// Opening the app: what shows first and what it's allowed to say.
//  - public/sw.js: the saved copy comes at once, and nobody gets stuck on it
//  - src/chunks.js: a file that won't load is asked for again; the app only
//    starts over when a newer version is live
//  - src/data/heard.js: "none" is only said once the server has said so
//  - index.html: the loading screen's colors are the app's, and it's all inline
//  - the Firebase Auth step firebaseStore.js replaces is still there by that name
// The whole thing on a slow network, in a browser: scripts/check-first-open.mjs.
// Run: node scripts/test-open.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let passed = 0;
let failed = 0;
const ok = (is, msg) => {
  if (is) passed++;
  else failed++;
  if (!is) console.log('FAIL', msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- the worker ----------
{
  const HOME = 'https://app.example/';
  const DAY = 24 * 3600 * 1000;
  // A worker of one build, with a device's caches and a network that may never answer.
  const worker = (build, store, net, clock) => {
    const on = {};
    const cacheOf = (name) => {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name);
      const key = (r, o) => {
        const u = new URL(typeof r === 'string' ? r : r.url);
        if (o?.ignoreSearch) u.search = '';
        return u.href;
      };
      return {
        match: async (r, o) => m.get(key(r, o))?.clone(),
        put: async (r, res) => void m.set(key(r), res),
        delete: async (r) => m.delete(key(r)),
        keys: async () => [...m.keys()].map((url) => ({ url })),
      };
    };
    const self = { registration: { scope: HOME, unregister: async () => {} }, location: new URL(HOME), skipWaiting() {}, clients: { claim: async () => {} }, addEventListener: (t, f) => (on[t] ||= []).push(f) };
    const ctx = {
      self, URL, Response, AbortSignal, Number, setTimeout: (f, ms) => setTimeout(f, ms / 100), console,
      Date: { now: () => clock.now },
      caches: { open: async (n) => cacheOf(n), has: async (n) => store.has(n), keys: async () => [...store.keys()], delete: async (n) => store.delete(n) },
      fetch: (r) => net(typeof r === 'string' ? r : r.url),
    };
    vm.runInNewContext(read('public/sw.js').replace("/*__BUILD__*/ ''", JSON.stringify(build)).replace('/*__MANIFEST__*/ []', '["assets/a.js"]'), ctx);
    const fire = async (type, more = {}) => {
      const waits = [];
      let res;
      const e = { waitUntil: (p) => waits.push(Promise.resolve(p).catch(() => {})), respondWith: (p) => (res = p), ...more };
      for (const f of on[type] || []) f(e);
      const out = await res;
      return { out, settle: () => Promise.all(waits) };
    };
    return { fire, open: async (path = '') => fire('fetch', { request: { url: HOME + path, method: 'GET', mode: 'navigate' } }), file: (path) => fire('fetch', { request: { url: HOME + path, method: 'GET', mode: 'no-cors' } }) };
  };
  const text = async (r) => r.out && (await r.out.text());
  const never = () => new Promise(() => {});
  // The live site at one build; version.json says which.
  const live = (code) => async (url) => {
    const p = new URL(url).pathname;
    if (p === '/version.json') return new Response(JSON.stringify({ code }));
    if (p === '/offline.json') return new Response('{"enabled":true}');
    if (p === '/') return new Response(`page ${code}`);
    return new Response(`file ${code}`);
  };
  const store = new Map();
  const clock = { now: 1e12 };
  const one = worker('one', store, live('one'), clock);
  await (await one.fire('install')).settle();
  const slow = worker('one', store, never, clock);
  const t = Date.now();
  ok((await text(await slow.open())) === 'page one' && Date.now() - t < 40, 'worker: the saved page comes at once, with a network that never answers');
  ok((await text(await slow.open('?home=3'))) === 'page one', 'worker: whatever else is in the address');
  // A new build is live, but its copy hasn't been saved here.
  const late = worker('one', store, live('two'), clock);
  const first = await late.open();
  ok((await text(first)) === 'page one', 'worker: a new version is live: this open is still the saved one');
  await first.settle();
  clock.now += DAY / 2;
  ok((await text(await late.open())) === 'page one', 'worker: half a day behind: still the saved one (the update comes behind it)');
  clock.now += DAY;
  ok((await text(await late.open())) === 'page two', 'worker: over a day behind: the live site comes first');
  ok((await text(await worker('one', store, never, clock).open())) === 'page one', 'worker: and if that never answers, the saved copy after all');
  const back = worker('one', store, live('one'), clock);
  await (await back.open()).settle();
  ok((await text(await late.open('?v=two'))) === 'page two', 'worker: asked for the new version (Update): it comes from the network');
  await (await worker('one', store, live('one'), clock).open('?v=one')).settle();
  ok((await text(await late.open())) === 'page one', 'worker: up to date again: the clock starts over');
  // The new worker takes over: the old page's own files are still there.
  const two = worker('two', store, live('two'), clock);
  await (await two.fire('install')).settle();
  await (await two.fire('activate')).settle();
  store.get('ftc-/|one').set(`${HOME}assets/only-in-one.js`, new Response('old file'));
  const gone = worker('two', store, async (u) => (/only-in-one/.test(u) ? new Response('', { status: 404 }) : live('two')(u)), clock);
  ok((await text(await gone.file('assets/only-in-one.js'))) === 'old file', 'worker: a page still open on the version before gets its files');
  ok((await text(await worker('two', store, never, clock).open('?v=two'))) === 'page two', 'worker: the update it has already saved opens without the network');
  const three = worker('three', store, live('three'), clock);
  await (await three.fire('install')).settle();
  await (await three.fire('activate')).settle();
  ok([...store.keys()].sort().join() === 'ftc-/|three,ftc-/|two', `worker: it keeps this version and the one before, no more (${[...store.keys()]})`);
  const off = worker('three', store, async (u) => (/offline\.json/.test(u) ? new Response('{"enabled":false}') : live('three')(u)), clock);
  await (await off.open()).settle();
  await sleep(5);
  ok(!store.size, 'worker: the kill switch still clears it all');
}

// ---------- pieces of the app's code ----------
{
  globalThis.__CODE_ID__ = 'one';
  const { chunk } = await import('../src/chunks.js');
  let n = 0;
  const flaky = async () => {
    if (++n < 3) throw new Error('dropped');
    return 'code';
  };
  const never = () => ok(false, 'chunk: the app reloaded for a dropped connection');
  ok((await chunk(flaky, { tries: [1, 1, 1], newer: async () => '', reload: never })) === 'code', 'chunk: a file that failed is asked for again');
  let err = null;
  await chunk(async () => Promise.reject(new Error('no')), { tries: [1, 1], newer: async () => '', reload: never }).catch((e) => (err = e));
  ok(err?.message === 'no', 'chunk: and if it never comes, whoever asked is told');
  let to = null;
  const p = chunk(async () => Promise.reject(new Error('gone')), { tries: [1], newer: async () => 'two', reload: (code) => (to = code) && true });
  const left = await Promise.race([p.then(() => 'came', () => 'failed'), sleep(60).then(() => 'on its way out')]);
  ok(to === 'two' && left === 'on its way out', `chunk: files gone because a newer version is live: that version is loaded (${to}, ${left})`);
}

// ---------- what's known ----------
{
  globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
  const { hearing, listening, hasHeard, isSure, forget } = await import('../src/data/heard.js');
  const reports = {};
  const store = hearing({
    subscribePets(cb) {
      reports.pets = [listening(), cb];
      return () => {};
    },
    subscribeUnread(key, cb) {
      (reports.unread ||= []).push(listening());
      return () => {};
    },
    subscribeShifts(cb) {
      cb([]); // the demo: no listeners of its own
      return () => {};
    },
    saveTask: () => 'saved',
  });
  ok(!hasHeard('Pets') && !isSure('Pets'), 'heard: nothing asked, nothing known');
  ok(isSure('?Pets'), 'heard: something the app never asks for holds nothing up');
  store.subscribePets(() => {});
  ok(!isSure('?Pets'), 'heard: asked and not answered: not known');
  reports.pets[0]('heard');
  ok(hasHeard('Pets') && !isSure('Pets'), 'heard: the saved copy answered: the last known answer, not the final word');
  reports.pets[0]('sure');
  ok(isSure('Pets'), 'heard: the server answered: sure');
  const stopA = store.subscribeUnread('a', () => {});
  store.subscribeUnread('b', () => {});
  reports.unread[0]('sure');
  ok(!isSure('Unread'), 'heard: two chats asked, one answered: not yet');
  reports.unread[1]('sure');
  ok(isSure('Unread'), 'heard: both answered: sure');
  stopA();
  ok(isSure('Unread'), 'heard: one closed: still sure');
  store.subscribeShifts(() => {});
  ok(isSure('Shifts'), 'heard: the demo’s answer is the answer');
  ok(store.saveTask() === 'saved', 'heard: everything else goes straight through');
  forget();
  ok(!isSure('Pets'), 'heard: forgotten');
  // Each of the store's listeners goes through the one that's followed.
  const src = read('src/data/firebaseStore.js');
  const direct = [...src.matchAll(/fsOnSnapshot\(/g)].length;
  const inside = [.../\nfunction onSnapshot\([\s\S]*?\n\}\n/.exec(src)[0].matchAll(/fsOnSnapshot\(/g)].length;
  ok(direct === inside && inside > 0, `heard: firebaseStore has no listener of its own that isn't followed (${direct - inside})`);
}

// ---------- index.html ----------
{
  const html = read('index.html');
  const css = read('src/shell.css');
  const tokens = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{3,8})/g)].map((m) => [m[1], m[2]]));
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
  const team = css.slice(css.indexOf('themselves (decorations, nameplates, games) keep their own colors.'));
  for (const [name, start] of [['light', ':root {'], ['dark', ":root[data-theme='dark'] {"], ['dark (by the device)', ":root:not([data-theme='light']) {"]]) {
    const from = (s) => tokens(s.slice(s.indexOf(start), s.indexOf('}', s.indexOf(start))));
    const mine = from(style);
    const app = from(team);
    const off = ['--bg', '--surface', '--text', '--muted', '--accent'].filter((k) => !mine[k] || mine[k] !== app[k]);
    ok(!off.length, `index.html: the ${name} colors are the app's (${off.map((k) => `${k} ${mine[k]} / ${app[k]}`).join(', ')})`);
  }
  ok(/#splash \{[^}]*background: var\(--band, var\(--surface\)\)/.test(style), "index.html: the loading screen is the status bar strip's color");
  ok(html.indexOf('id="splash"') < html.indexOf('id="root"') && /<div id="root"><\/div>/.test(html), 'index.html: the loading screen is outside the part React draws, so React can’t bring it back');
  ok(!/Wi.?Fi/i.test(html + read('src/components/Gate.jsx') + read('src/App.jsx')), 'the loading and sign-in screens don’t name the connection');
  ok(!/splash-|#splash/.test(css.replace(/bs-splash|takeover-splash/g, '')), 'the app’s stylesheet doesn’t restyle the loading screen as it arrives');
}

// ---------- Firebase Auth ----------
{
  const sdk = read('node_modules/@firebase/auth/package.json');
  const file = JSON.parse(sdk).exports['.'].browser?.import || JSON.parse(sdk).exports['.'].default || './dist/esm/index.js';
  const entry = read(`node_modules/@firebase/auth/${file.replace('./', '')}`);
  const main = /from '\.\/(index-[\w-]+\.js)'/.exec(entry)?.[1];
  const code = main ? read(`node_modules/@firebase/auth/${file.replace('./', '').replace(/[^/]+$/, '')}${main}`) : entry;
  ok(/return this\.reloadAndSetCurrentUserOrClear\(/.test(code) && /directlySetCurrentUser\(user\) \{/.test(code), 'the Firebase Auth step that waited for the network is still called reloadAndSetCurrentUserOrClear (else opening is slow again: firebaseStore.js)');
  const store = read('src/data/firebaseStore.js');
  ok(!/\bgetAuth\(/.test(store), 'sign-in starts without the pop-up code (getAuth would load it on phones)');
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
