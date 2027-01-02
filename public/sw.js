// The app's service worker: phone notifications (pushes come from the Cloud
// Functions in functions/) and the offline copy of the app.
//
// The offline copy: when this worker installs it saves every file of this
// build (vite.config.js fills in MANIFEST and BUILD at build time), so after
// one online visit the app opens with no internet. Rules, so nobody is ever
// stuck on an old version:
// - Opening the app shows the saved copy at once, whatever the connection (it
//   used to ask the network for the page first and wait up to 5 seconds, a
//   white screen on one bar). The check for something newer runs behind it:
//   the browser looks at this file on every open, and the page asks
//   version.json (UpdateGate), so a new version still shows its update screen,
//   newer code still loads quietly, and the next open has it either way.
// - Asked for a new version (?v=, the Update button and the quiet reload), the
//   page comes from this worker if it already has that build, else from the
//   network, falling back to the saved copy.
// - The network comes first (the saved copy only when it's slow or gone) while
//   the saved copy is known to be old: someone tapped Update and got a newer
//   page before all of the new version could be saved, the live site has been
//   ahead for a day, or this device couldn't even note that (storage full).
// - A page is only ever saved, or opened, as part of the build it belongs to
//   (isOurs). While a deploy goes out, a server can hand out the new worker
//   and still the old page, for up to 10 minutes; saved together, that old
//   page would open every time and no update could ever replace it.
// - Code and pictures have hashed names, so they come from the saved copy.
// - version.json, offline.json and this file are never served from a copy.
// - Each build saves into its own cache. When a new worker takes over, the
//   build before it stays too: a page still open on it can need a file it
//   hasn't loaded yet, and the live site no longer has those. Older ones go.
// - Kill switch: if offline.json says { "enabled": false } this worker clears
//   its caches and stops (see docs/3.0-launch.md, "Offline copy").
// Only the app's own files are touched. Firebase (sign-in, accounts, data,
// functions, pictures) is on other domains and never goes through here.
//
// Served from the root on the team's app and from /next/ for the redesign
// test copy; everything is relative to where this worker lives (its scope).

// Filled in by the build. In `vite dev` they stay empty: the worker only
// handles notifications and caches nothing.
const BUILD = /*__BUILD__*/ '';
const MANIFEST = /*__MANIFEST__*/ [];
// The app's main code file, by its hashed name: the page of this build loads it, no other build's does.
const ENTRY = /*__ENTRY__*/ '';

const SCOPE = self.registration.scope; // https://host/path/
const SCOPE_PATH = new URL(SCOPE).pathname;
const PREFIX = `ftc-${SCOPE_PATH}|`;
const CACHE = PREFIX + BUILD;
const FONTS = `ftc-fonts|${SCOPE_PATH}`;
// The sign reader for Pit scouting (reader/{its version}/…, vite.config.js):
// big, and most people never need it, so it isn't in MANIFEST. Once somebody
// opens Pit scouting it's kept here, over updates of the app, until the reader
// itself has a new version.
const READER = `ftc-reader|${SCOPE_PATH}`;
// The redesign's own worker (…/next/) is the one for pages under it.
const NESTED = SCOPE_PATH + 'next/';
// Waiting longer than this for the network on a page load falls back to the saved copy.
const SLOW = 3000;
// How long the saved copy may be behind the live site and still come first.
const BEHIND_MAX = 24 * 3600 * 1000;

// Files that never change under the same name, so an older build's copy is as good as a new download.
const same = (rel) => rel.startsWith('assets/') || rel.startsWith('parts/');
// Nice to have offline (part pictures), but not worth failing the install over.
const optional = (rel) => rel.startsWith('parts/');

// Whether a page is this build's own.
const isOurs = async (res) => !!res && (await res.clone().text()).includes(ENTRY);
const isFull = (e) => e?.name === 'QuotaExceededError';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  if (!BUILD) return;
  event.waitUntil(
    saveWithRoom().catch(async (e) => {
      // A failed update leaves the copy that's working in place. With no
      // copy yet, still install (notifications need this worker); the page
      // asks again on its next visit ('ensure').
      if ((await caches.keys()).some((k) => k.startsWith(PREFIX) && k !== CACHE)) throw e;
    }),
  );
});

// One save at a time; the page can ask for another try.
let saving = null;
function ensure() {
  saving ||= (async () => {
    if (!(await current())) await saveWithRoom();
    await saveExtras();
  })().finally(() => (saving = null));
  return saving;
}

async function enabled() {
  try {
    // Dead Wi-Fi can hang instead of failing: don't wait long.
    const res = await fetch(SCOPE + 'offline.json', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (res.ok) return (await res.json()).enabled !== false;
  } catch {
    /* offline, or no file: keep going */
  }
  return true;
}

// Saves one file of this build into the cache (from an older build's copy when it's a hashed file, which never changes).
async function saveFile(cache, rel) {
  const url = SCOPE + rel;
  if (await cache.match(url)) return;
  let res = null;
  if (same(rel)) {
    for (const k of (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE)) {
      res = await (await caches.open(k)).match(url);
      if (res) break;
    }
  }
  // The page and unhashed files skip the browser's own cache (GitHub Pages lets it keep them for 10 minutes).
  res ||= await fetch(url, same(rel) ? undefined : { cache: 'reload' });
  if (rel === '' && !(res.ok && (await isOurs(res)))) {
    // Another build's page: a server in between still has the old one. An
    // address it hasn't seen can get past it; else this copy waits for later.
    res = await fetch(`${url}?v=${BUILD}`, { cache: 'reload' });
    if (res.ok && !(await isOurs(res))) throw new Error('the live page is another build’s');
  }
  if (!res.ok) throw new Error(`${rel}: ${res.status}`);
  await cache.put(url, res.clone());
}

async function saveAll(cache, files, parallel) {
  const queue = [...files];
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let rel; (rel = queue.shift()); ) await saveFile(cache, rel);
    }),
  );
}

async function save() {
  // The kill switch is on: install without saving anything.
  if (!(await enabled())) return;
  const cache = await caches.open(CACHE);
  await saveAll(cache, MANIFEST.filter((rel) => !optional(rel)), 6);
  if (!(await cache.match(FIRST))) await cache.put(FIRST, new Response('yes'));
  // The page last, so a copy of the app only exists once everything it uses is saved.
  await saveFile(cache, '');
}

// The same, on a device that's out of storage: copies of other builds that
// were never finished go, and it tries once more. If there's still no room,
// this one's half goes too, so the storage isn't left full by a copy that
// can't be used.
async function saveWithRoom() {
  try {
    await save();
  } catch (e) {
    if (!isFull(e)) throw e;
    await dropUnfinished();
    await save().catch(async (again) => {
      if (isFull(again)) await caches.delete(CACHE);
      throw again;
    });
  }
}

// Saved copies of other builds, the newest first (caches.keys() is oldest first).
const otherCopies = async () => (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE).reverse();
// The page of another build's copy, if that copy can open: the main code file the page loads is in it too.
async function pageOf(name) {
  const cache = await caches.open(name);
  const copy = await cache.match(SCOPE);
  if (!copy) return null;
  const main = /assets\/index-[\w-]+\.js/.exec(await copy.clone().text())?.[0];
  return main && !(await cache.match(SCOPE + main)) ? null : copy;
}
async function dropUnfinished() {
  for (const k of await otherCopies()) if (!(await pageOf(k))) await caches.delete(k);
}

// Part pictures: saved quietly after the copy is complete (the page asks on
// each visit, so a stop halfway picks up next time), never holding up an install.
async function saveExtras() {
  const cache = await current();
  if (cache) await saveAll(cache, MANIFEST.filter(optional), 2).catch(() => {});
}

self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      // Keep the newest other complete copy: pages open now came from it. Drop the rest.
      const others = await otherCopies();
      let keep = null;
      for (const k of others) if (!keep && (await pageOf(k))) keep = k;
      keep ||= others[0]; // none can open, but a page on screen may still need its files
      for (const k of others) if (k !== keep) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
// Not waited for: activation holds up the page's requests, and the switch is
// also checked on every page load.
self.addEventListener('activate', () => {
  killCheck(true).catch(() => {});
});

// The kill switch. Off: delete the saved copies; unregister unless this
// device has notifications on (they live on this worker), in which case it
// stays, saving nothing.
let lastCheck = 0;
async function killCheck(force) {
  if (!BUILD || (!force && Date.now() - lastCheck < 60000)) return;
  lastCheck = Date.now();
  if (await enabled()) return;
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) || k === FONTS || k === READER) await caches.delete(k);
  const sub = await self.registration.pushManager?.getSubscription().catch(() => null);
  if (!sub) await self.registration.unregister();
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'check') event.waitUntil(killCheck(true));
  if (event.data?.type === 'ensure') event.waitUntil(enabled().then((on) => on && ensure()).catch(() => {}));
  if (event.data?.type === 'skip') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!BUILD || req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (!url.pathname.startsWith(SCOPE_PATH) || url.pathname.startsWith(NESTED)) return;
    const rel = url.pathname.slice(SCOPE_PATH.length);
    // Never from a copy.
    if (['sw.js', 'version.json', 'offline.json'].includes(rel)) return;
    if (rel.startsWith('reader/')) return void event.respondWith(reader(req, url, rel));
    if (req.mode === 'navigate' || rel === '' || rel === 'index.html') event.respondWith(page(event));
    else event.respondWith(file(req, url));
    return;
  }
  // The display-name fonts (Google Fonts): keep what was seen, refresh quietly.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') event.respondWith(font(event));
});

// This build's saved copy, once it's complete (the page is saved last).
let complete = false;
async function current() {
  if (!(await caches.has(CACHE))) return null;
  const cache = await caches.open(CACHE);
  if (!complete) {
    const copy = await cache.match(SCOPE);
    if (!copy) return null;
    if (!(await isOurs(copy))) {
      // Another build's page got in here: out with it. 'ensure' gets the right one.
      await cache.delete(SCOPE);
      return null;
    }
    complete = true;
  }
  return cache;
}

// Whether the saved copy is too old to come first (the rules at the top).
// Both notes are kept in this build's own cache:
//   first   written when the copy is saved. Taken away when the other one
//           can't be written: deleting always works, also with the storage full.
//   behind  { code, at } another build is live, since when. at 0: the person
//           already got it with Update, so the saved copy never comes first again.
const FIRST = SCOPE + 'first';
const BEHIND = SCOPE + 'behind';
async function behind(cache) {
  if (!(await cache.match(FIRST))) return true;
  try {
    const { code, at } = await (await cache.match(BEHIND)).json();
    return !!code && Date.now() - at > BEHIND_MAX;
  } catch {
    return false;
  }
}
async function noteBehind(cache, code, at) {
  const write = async () => {
    await cache.put(BEHIND, new Response(JSON.stringify({ code, at })));
    if (!(await cache.match(FIRST))) await cache.put(FIRST, new Response('yes'));
  };
  try {
    await write();
  } catch {
    // No room. A new version being saved right now would only lose its half:
    // that one cleans up after itself (saveWithRoom).
    if (!self.registration.installing) await dropUnfinished();
    await write().catch(() => cache.delete(FIRST));
  }
}
// Asked behind a page that opened from the saved copy (or instead of it); the
// answer counts from the next one.
async function lookAhead(cache) {
  const res = await fetch(`${SCOPE}version.json?t=${Date.now()}`, { cache: 'no-store' });
  const code = res.ok ? (await res.json()).code : '';
  if (!code) return;
  if (code === BUILD) {
    await cache.delete(BEHIND);
    if (!(await cache.match(FIRST))) await cache.put(FIRST, new Response('yes'));
    return;
  }
  const known = await cache.match(BEHIND);
  if (!known) await noteBehind(cache, code, Date.now());
}

const soon = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(no, ms))]);
async function olderPage() {
  for (const k of await otherCopies()) {
    const copy = await pageOf(k);
    if (copy) return copy;
  }
  return null;
}

async function page(event) {
  const req = event.request;
  const cache = await current();
  if (!cache) {
    // No copy of this build (still saving, or the kill switch): the network,
    // or the build before it if that's still here.
    const older = await olderPage();
    if (!older) return fetch(req);
    return soon(fetch(req), SLOW).catch(() => older);
  }
  event.waitUntil(killCheck(false));
  const saved = () => cache.match(SCOPE, { ignoreSearch: true, ignoreVary: true });
  const asked = new URL(req.url).searchParams.get('v');
  // Also when the network comes first: up to date again, so does the copy.
  // (Not for Update: newer() below writes what that one finds.)
  if (!asked || asked === BUILD) event.waitUntil(lookAhead(cache).catch(() => {}));
  if (asked === BUILD || (!asked && !(await behind(cache)))) {
    const copy = await saved();
    if (copy) return copy;
  }
  // An update (?v=) is asked for by hand: give the network longer.
  const wait = asked ? 10000 : SLOW;
  try {
    const res = await soon(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), wait);
    if (res.ok && !res.redirected) {
      // Update got a newer page: until that version is saved whole (then its
      // own worker takes over), opening asks the network first, or the old
      // version and its Update screen would be back every time.
      if (asked) event.waitUntil(newer(res.clone(), cache, asked).catch(() => {}));
      return res;
    }
    // GitHub Pages hiccups (5xx, 404) shouldn't hide the app.
    return (await saved()) || res;
  } catch {
    return (await saved()) || Response.error();
  }
}
async function newer(res, cache, code) {
  if (!(await isOurs(res))) await noteBehind(cache, code, 0);
}

async function file(req, url) {
  const cache = await current();
  // ignoreVary: a host that answers "Vary: Origin" (vite preview does) would
  // otherwise never match the page's own script requests, which carry an Origin.
  const how = { ignoreSearch: true, ignoreVary: true };
  const hit = await cache?.match(req, how);
  if (hit) return hit;
  const rel = url.pathname.slice(SCOPE_PATH.length);
  // A page still open on the build before this one.
  if (same(rel)) {
    for (const k of await otherCopies()) {
      const old = await (await caches.open(k)).match(req, how);
      if (old) return old;
    }
  }
  const res = await fetch(req);
  // Something from this build that wasn't in the list: keep it for next time.
  if (cache && res.ok && same(rel)) cache.put(req, res.clone()).catch(() => {});
  return res;
}

async function reader(req, url, rel) {
  const cache = await caches.open(READER);
  const key = url.origin + url.pathname;
  const hit = await cache.match(key, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) {
    const copy = res.clone();
    const mine = SCOPE + rel.split('/').slice(0, 2).join('/') + '/';
    // (Out of room is fine: it's asked for again next time.)
    (async () => {
      await cache.put(key, copy);
      for (const old of await cache.keys()) if (!old.url.startsWith(mine)) await cache.delete(old);
    })().catch(() => {});
  }
  return res;
}

async function font(event) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(event.request);
  const fresh = fetch(event.request)
    .then((res) => {
      // Opaque (no-cors) answers are fine for a font; error pages aren't.
      if (res.ok || res.type === 'opaque') cache.put(event.request, res.clone()).catch(() => {});
      return res;
    })
    .catch(() => hit || Response.error());
  event.waitUntil(fresh.catch(() => {}));
  return hit || fresh;
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data?.json() || {};
  } catch {
    payload = { data: { title: event.data?.text() || 'FTC 32313' } };
  }
  const d = { ...(payload.notification || {}), ...(payload.data || {}) };
  // Buttons, where the phone shows them (Android, computers; iPhone doesn't):
  // [{ id, title, open?, post? }] from the server (functions/index.js notify).
  let actions = [];
  try {
    actions = JSON.parse(d.actions || '[]').filter((a) => a && a.id && a.title);
  } catch {
    actions = [];
  }
  const max = self.Notification?.maxActions ?? 2;
  // The Home Screen icon's number: unread notifications, counted by the server.
  const count = Number(d.badge);
  const badge = Number.isFinite(count) && self.navigator.setAppBadge ? self.navigator.setAppBadge(count).catch(() => {}) : null;
  event.waitUntil(
    Promise.all([
      badge,
      self.registration.showNotification(d.title || 'FTC 32313 Tasks', {
        body: d.body || '',
        tag: d.tag || undefined,
        icon: 'icon-192.png',
        badge: 'icon-192.png',
        data: { open: d.open || '', actions },
        ...(actions.length && max > 0 && { actions: actions.slice(0, max).map((a) => ({ action: a.id, title: a.title })) }),
      }),
    ]),
  );
});

// Opens the site (or the open tab) at a place in the app ('task:…', 'checkin:…').
async function openAt(open) {
  const url = new URL(self.registration.scope);
  if (open) url.searchParams.set('open', open);
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const tab = windows.find((w) => w.url.startsWith(self.registration.scope));
  if (tab) {
    await tab.focus();
    tab.postMessage({ type: 'open', open });
  } else {
    await self.clients.openWindow(url.href);
  }
}

// A button that answers without opening the app (the check-in's Yes / No
// lab today): posts to the server function (a callable, with the one-time
// token the server put in the button), then says what was saved. If that
// fails, the app opens where the notification points instead.
async function post(btn, open) {
  try {
    const res = await fetch(btn.post.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: btn.post.body || {} }),
    });
    const out = (await res.json())?.result;
    if (!res.ok || !out?.ok) throw new Error(out?.title || 'not saved');
    await self.registration.showNotification(out.title || 'Saved', { body: out.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag: 'checkin-saved', data: { open, actions: [] } });
  } catch {
    await openAt(open);
  }
}

// Tapping a notification opens the site (or the open tab) at the right place;
// a button does what it says.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const open = event.notification.data?.open || '';
  const btn = event.action ? (event.notification.data?.actions || []).find((a) => a.id === event.action) : null;
  if (btn?.post?.url) event.waitUntil(post(btn, open));
  else event.waitUntil(openAt(btn?.open || open));
});
