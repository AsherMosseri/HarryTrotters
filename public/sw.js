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
// - A saved copy that has been behind the live site for a day (a new one never
//   finished saving) stops coming first: then the network does (behind(), below).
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

const SCOPE = self.registration.scope; // https://host/path/
const SCOPE_PATH = new URL(SCOPE).pathname;
const PREFIX = `ftc-${SCOPE_PATH}|`;
const CACHE = PREFIX + BUILD;
const FONTS = `ftc-fonts|${SCOPE_PATH}`;
// The redesign's own worker (…/next/) is the one for pages under it.
const NESTED = SCOPE_PATH + 'next/';
// Waiting longer than this for the network on a page load falls back to the saved copy.
const SLOW = 5000;
// How long the saved copy may be behind the live site and still come first.
const BEHIND_MAX = 24 * 3600 * 1000;

// Files that never change under the same name, so an older build's copy is as good as a new download.
const same = (rel) => rel.startsWith('assets/') || rel.startsWith('parts/');
// Nice to have offline (part pictures), but not worth failing the install over.
const optional = (rel) => rel.startsWith('parts/');

self.addEventListener('install', (event) => {
  self.skipWaiting();
  if (!BUILD) return;
  event.waitUntil(
    save().catch(async (e) => {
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
    if (!(await current())) await save();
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
  // The page last, so a copy of the app only exists once everything it uses is saved.
  await saveFile(cache, '');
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
      // Keep the newest other complete copy (caches.keys() is oldest first):
      // pages open now came from it. Drop the rest.
      const others = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
      let keep = null;
      for (const k of others) if (await (await caches.open(k)).match(SCOPE)) keep = k;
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
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) || k === FONTS) await caches.delete(k);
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
    if (!(await cache.match(SCOPE))) return null;
    complete = true;
  }
  return cache;
}

// Whether the live site has had another build for a day already. Asked behind
// a page that opened from the saved copy; the answer counts from the next one.
const BEHIND = SCOPE + 'behind'; // kept in this build's own cache: { code, at }
async function behind(cache) {
  try {
    const { code, at } = await (await cache.match(BEHIND)).json();
    return !!code && Date.now() - at > BEHIND_MAX;
  } catch {
    return false;
  }
}
async function lookAhead(cache) {
  const res = await fetch(`${SCOPE}version.json?t=${Date.now()}`, { cache: 'no-store' });
  const code = res.ok ? (await res.json()).code : '';
  if (!code) return;
  if (code === BUILD) return void (await cache.delete(BEHIND));
  if (!(await cache.match(BEHIND))) await cache.put(BEHIND, new Response(JSON.stringify({ code, at: Date.now() })));
}

async function page(event) {
  const req = event.request;
  const cache = await current();
  if (!cache) return fetch(req); // no copy (kill switch, or still installing)
  event.waitUntil(killCheck(false));
  const saved = () => cache.match(SCOPE, { ignoreSearch: true, ignoreVary: true });
  const asked = new URL(req.url).searchParams.get('v');
  if (asked === BUILD || (!asked && !(await behind(cache)))) {
    const copy = await saved();
    if (copy) {
      event.waitUntil(lookAhead(cache).catch(() => {}));
      return copy;
    }
  }
  // An update (?v=) is asked for by hand: give the network longer.
  const wait = asked ? SLOW * 2 : SLOW;
  try {
    const res = await Promise.race([
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }),
      new Promise((_, no) => setTimeout(no, wait)),
    ]);
    // GitHub Pages hiccups (5xx, 404) shouldn't hide the app.
    if (res.ok && !res.redirected) return res;
    return (await saved()) || res;
  } catch {
    return (await saved()) || Response.error();
  }
}

async function file(req, url) {
  const cache = await current();
  if (!cache) return fetch(req);
  // ignoreVary: a host that answers "Vary: Origin" (vite preview does) would
  // otherwise never match the page's own script requests, which carry an Origin.
  const how = { ignoreSearch: true, ignoreVary: true };
  const hit = await cache.match(req, how);
  if (hit) return hit;
  const rel = url.pathname.slice(SCOPE_PATH.length);
  // A page still open on the build before this one.
  if (same(rel)) {
    for (const k of await caches.keys()) {
      const old = k.startsWith(PREFIX) && k !== CACHE && (await (await caches.open(k)).match(req, how));
      if (old) return old;
    }
  }
  const res = await fetch(req);
  // Something from this build that wasn't in the list: keep it for next time.
  if (res.ok && same(rel)) cache.put(req, res.clone()).catch(() => {});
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
