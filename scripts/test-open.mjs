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
        put: async (r, res) => {
          if (store.full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
          m.set(key(r), res);
        },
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
    vm.runInNewContext(read('public/sw.js').replace("/*__BUILD__*/ ''", JSON.stringify(build)).replace('/*__MANIFEST__*/ []', JSON.stringify(['assets/a.js', `assets/index-${build}.js`])).replace("/*__ENTRY__*/ ''", JSON.stringify(`assets/index-${build}.js`)), ctx);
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
  const text = async (r) => r.out && (await r.out.text()).split('\n')[0];
  const never = () => new Promise(() => {});
  // The live site at one build; version.json says which.
  const live = (code) => async (url) => {
    const p = new URL(url).pathname;
    if (p === '/version.json') return new Response(JSON.stringify({ code }));
    if (p === '/offline.json') return new Response('{"enabled":true}');
    if (p === '/') return new Response(`page ${code}\n<script src="./assets/index-${code}.js">`);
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

  // ----- a deploy goes out: the new worker is there, the page is still the old one -----
  const device = async () => {
    const st = new Map();
    const w = worker('one', st, live('one'), clock);
    await (await w.fire('install')).settle();
    return st;
  };
  const has = (st, code) => st.get(`ftc-/|${code}`)?.has(HOME);
  const quiet = (f) => f.catch(() => {});
  const edge = (st, busts) => async (url) => (new URL(url).pathname === '/' && !(busts && /[?&]v=/.test(url)) ? live('one') : live('two'))(url);
  {
    const st = await device();
    const w = worker('two', st, edge(st, false), clock);
    await quiet((await w.fire('install')).settle());
    ok(!has(st, 'two') && has(st, 'one'), 'worker, half a deploy: the old page is never saved as the new version');
    ok((await text(await worker('one', st, never, clock).open())) === 'page one', 'worker, half a deploy: the old copy still opens');
    const later = worker('two', st, live('two'), clock);
    await quiet((await later.fire('install')).settle());
    ok(has(st, 'two') && (await text(await worker('two', st, never, clock).open())) === 'page two', 'worker, half a deploy: a later try saves it');
    const st2 = await device();
    await quiet((await worker('two', st2, edge(st2, true), clock).fire('install')).settle());
    ok(has(st2, 'two') && (await text(await worker('two', st2, never, clock).open())) === 'page two', 'worker, half a deploy: an address the server in between hasn’t seen gets the new page at once');
    // A copy that is already wrong.
    const bad = await device();
    await quiet((await worker('two', bad, live('two'), clock).fire('install')).settle());
    bad.get('ftc-/|two').set(HOME, await live('one')(HOME));
    const heal = worker('two', bad, live('two'), clock);
    const got = await heal.open();
    ok((await text(got)) === 'page two', 'worker: a copy with the wrong page in it isn’t opened');
    await (await heal.fire('message', { data: { type: 'ensure' } })).settle();
    ok((await text(await worker('two', bad, never, clock).open())) === 'page two', 'worker: and it’s put right on the next visit');
    bad.get('ftc-/|two').set(HOME, await live('one')(HOME));
    ok((await text(await worker('two', bad, async () => Promise.reject(new Error('offline')), clock).open())) === 'page one', 'worker: with no connection the version before it opens instead');
  }

  // ----- Update tapped, and the new version isn't saved whole yet -----
  {
    const st = await device();
    const w = worker('one', st, live('two'), clock);
    const tap = await w.open('?v=two');
    ok((await text(tap)) === 'page two', 'worker: Update gets the new version');
    await tap.settle();
    ok((await text(await worker('one', st, live('two'), clock).open())) === 'page two', 'worker: opened again: still the new version, not Update all over again');
    ok((await text(await worker('one', st, never, clock).open())) === 'page one', 'worker: and the saved copy when the network doesn’t answer');
    const st2 = await device();
    const same1 = await worker('one', st2, async (u) => (/version/.test(u) ? live('two') : live('one'))(u), clock).open('?v=two');
    await same1.settle();
    ok((await text(await worker('one', st2, never, clock).open())) === 'page one' && !st2.get('ftc-/|one').has(`${HOME}behind`), 'worker: Update that only got the old page again changes nothing');
  }

  // ----- the storage is full -----
  {
    const st = await device();
    st.set('ftc-/|half', new Map([[`${HOME}assets/x.js`, new Response('x')]]));
    // Full until something is thrown away.
    let room = false;
    Object.defineProperty(st, 'full', { get: () => !room && st.has('ftc-/|half') });
    await (await worker('one', st, live('two'), clock).open()).settle();
    ok(!st.has('ftc-/|half') && st.get('ftc-/|one').has(`${HOME}behind`), 'worker, storage full: a half-saved copy makes room for the note that this one is behind');
    const st2 = await device();
    st2.full = true;
    await (await worker('one', st2, live('two'), clock).open()).settle();
    ok((await text(await worker('one', st2, live('two'), clock).open())) === 'page two', 'worker, storage full: no room for the note at all: the network comes first');
    ok((await text(await worker('one', st2, never, clock).open())) === 'page one', 'worker, storage full: and the saved copy when it doesn’t answer');
    st2.full = false;
    await (await worker('one', st2, live('one'), clock).open()).settle();
    ok((await text(await worker('one', st2, never, clock).open())) === 'page one' && st2.get('ftc-/|one').has(`${HOME}first`), 'worker: room again and up to date: the saved copy comes first again');
    const st3 = await device();
    st3.full = true;
    await quiet((await worker('two', st3, live('two'), clock).fire('install')).settle());
    ok(!st3.has('ftc-/|two') && has(st3, 'one'), 'worker, storage full: a new version that doesn’t fit doesn’t leave its half behind');
  }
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
  // Nothing saved here and no answer: that's not an answer, however long it takes.
  const { isStuck, forgetLists } = await import('../src/data/heard.js');
  const { simulateOffline } = await import('../src/connection.js');
  const waiting = {};
  const two = hearing(Object.fromEntries(['subscribeParts', 'subscribeGoals', 'subscribeRuns', 'subscribeWishes', 'subscribeKudos', 'subscribeResetRequest'].map((n) => [n, (...a) => ((waiting[n] = listening()), () => {})])));
  two.subscribeParts(() => {});
  waiting.subscribeParts('stuck');
  ok(!isSure('Parts') && !hasHeard('Parts') && isStuck(), 'heard: no answer for a good while, nothing saved: still not known, and it says so');
  waiting.subscribeParts('sure', true);
  ok(isSure('Parts') && !isStuck(), 'heard: the answer comes after all: known, and the notice goes');
  two.subscribeRuns(() => {});
  waiting.subscribeRuns('refused');
  ok(isSure('Runs') && !isStuck(), 'heard: a list the server won’t give: no placeholder forever');
  // Offline: an empty list the server has answered before was empty; one it never has isn't known.
  two.subscribeGoals('a', '2026-01-05', () => {});
  waiting.subscribeGoals('sure', true);
  two.subscribeKudos(() => {});
  waiting.subscribeKudos('sure', false);
  two.subscribeResetRequest('Robin Sample', () => {});
  waiting.subscribeResetRequest('refused');
  forget();
  two.subscribeResetRequest('Robin Sample', () => {});
  waiting.subscribeResetRequest('stuck');
  simulateOffline(true);
  await sleep(4100);
  ok(!isStuck(), 'heard: offline, one the server won’t give (no password reset asked for): nothing is missing, and no warning');
  simulateOffline(false);
  forget();
  two.subscribeParts(() => {});
  waiting.subscribeParts('stuck');
  two.subscribeWishes(() => {});
  waiting.subscribeWishes('stuck');
  two.subscribeKudos(() => {});
  waiting.subscribeKudos('stuck');
  two.subscribeGoals('a', '2026-01-06', () => {});
  waiting.subscribeGoals('stuck');
  ok(!isSure('Parts'), 'heard: online and not answered: what it said last time isn’t today’s answer');
  simulateOffline(true);
  ok(!isStuck(), 'heard: just gone offline: nothing said yet');
  await sleep(4100);
  ok(isSure('Parts'), 'heard: offline, a list the server said was empty: still its last known answer');
  ok(!isSure('Wishes') && isStuck(), 'heard: offline, one it never answered here: not known, and it says so');
  ok(!isSure('Kudos'), 'heard: offline, one that had something in it last time: what was saved is gone, so not known');
  ok(!isSure('Goals'), 'heard: offline, a new day’s: yesterday’s answer says nothing about it');
  forgetLists();
  ok(!isSure('Parts'), 'heard: signed out: the next person’s lists are other lists');
  simulateOffline(false);
  forget();
  // Each of the store's listeners goes through the one that's followed.
  const src = read('src/data/firebaseStore.js');
  const direct = [...src.matchAll(/fsOnSnapshot\(/g)].length;
  const inside = [.../\nfunction onSnapshot\([\s\S]*?\n\}\n/.exec(src)[0].matchAll(/fsOnSnapshot\(/g)].length;
  ok(direct === inside && inside > 0, `heard: firebaseStore has no listener of its own that isn't followed (${direct - inside})`);
}

// ---------- is this device still signed in? ----------
{
  const { askAbout, watchSignIn } = await import('../src/data/signInCheck.js');
  const user = (...answers) => ({ uid: 'u', asks: 0, async reload() { this.asks++; const a = answers.length > 1 ? answers.shift() : answers[0]; if (a) throw Object.assign(new Error(a), { code: a }); }, async getIdToken() { if (this.pass) throw Object.assign(new Error(this.pass), { code: this.pass }); } });
  for (const c of ['user-disabled', 'user-token-expired', 'user-not-found', 'invalid-refresh-token']) ok((await askAbout(user(`auth/${c}`))) === 'refused', `sign-in: ${c}: the server said no`);
  const TROUBLE = ['network-request-failed', 'timeout', 'too-many-requests', 'quota-exceeded', 'internal-error', 'error-code:-47', 'web-storage-unsupported', 'app-deleted', 'operation-not-allowed'];
  for (const c of TROUBLE) ok((await askAbout(user(`auth/${c}`))) === 'unknown', `sign-in: ${c}: says nothing about the sign-in`);
  ok((await askAbout({ reload: async () => { throw new TypeError('Load failed'); } })) === 'unknown', 'sign-in: an error with no code: says nothing');
  ok((await askAbout(user(null))) === 'good', 'sign-in: fine');
  ok((await askAbout(user('auth/invalid-user-token', null))) === 'good', 'sign-in: only the short-lived pass was no good: a new one settles it');
  ok((await askAbout(Object.assign(user('auth/invalid-user-token'), { pass: 'auth/network-request-failed' }))) === 'unknown', 'sign-in: and if the new one can’t be fetched: not known');
  ok((await askAbout(Object.assign(user('auth/invalid-user-token'), { pass: 'auth/invalid-refresh-token' }))) === 'refused', 'sign-in: and if the server won’t give one: refused');
  // The app: signed out for a no, never for trouble, and asked again after it.
  const run = async (u, { online = true, ms = 60 } = {}) => {
    let outs = 0;
    const on = {};
    const el = { addEventListener: (t, f) => (on[t] = f) };
    let now = u;
    const net = { on: online };
    watchSignIn({ current: () => now, out: () => ((outs += 1), (now = null)), online: () => net.on, first: 5, again: 15, win: el, doc: { ...el, visibilityState: 'visible' } });
    await sleep(ms);
    return { outs, on, net, u };
  };
  ok((await run(user('auth/invalid-refresh-token'))).outs === 1, 'sign-in: refused: signed out, once');
  for (const c of TROUBLE) {
    const r = await run(user(`auth/${c}`));
    ok(!r.outs && r.u.asks > 1, `sign-in: ${c}: stays in, and it's asked again (${r.u.asks})`);
  }
  const off = await run(user('auth/user-disabled'), { online: false });
  ok(!off.outs && !off.u.asks, 'sign-in: offline: not asked');
  off.net.on = true;
  off.on.online();
  await sleep(20);
  ok(off.outs === 0 && off.u.asks === 1, 'sign-in: back online: asked');
  const fine = await run(user(null));
  ok(!fine.outs && fine.u.asks === 1, 'sign-in: a good one is asked once');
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
