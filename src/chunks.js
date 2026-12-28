// Pieces of the app's code that load when they're first needed (Robot, Learn,
// Scout, the pet games…). On a bad connection one of those files can fail to
// come. That used to reload the whole app on the spot, even for a file it was
// only fetching ahead of time: Today was up, and then the loading screen
// started over. Now a failed piece is simply asked for again, and the app
// reloads by itself only when its files are gone because a newer version is
// live (and then once: reloadOnceForNewVersion).

// After a new deploy, a page loaded earlier can ask for code files that no
// longer exist. Reload once to pick up the new version instead of failing.
// Only once it's known that a newer version is live (chunks.js): a file that
// didn't come over a bad connection isn't a reason to start the app over.
// code: that version's build id, when known (public/sw.js opens it from the
// saved copy if it has it already).
export function reloadOnceForNewVersion(code) {
  const key = 'reloaded-for-new-version';
  // Offline (the pits' Wi-Fi dropped), a file fails because there's no
  // network, not because there's a new version; reloading would leave a blank
  // page instead of the app that was working.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 60000) return false;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return false;
  }
  const url = new URL(location.href);
  url.searchParams.set('v', code || Date.now().toString(36));
  location.replace(url.toString());
  return true;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TRIES = [800, 2500, 6000];

// The build that's live, when it isn't this page's ('' when it is, or can't tell).
export async function newerIsLive() {
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const code = res.ok ? (await res.json()).code : '';
    return code && code !== __CODE_ID__ ? code : '';
  } catch {
    return '';
  }
}

// load: () => import('…'). Tries again a few times; `newer` and `reload` are for the tests.
export async function chunk(load, { tries = TRIES, newer = newerIsLive, reload = reloadOnceForNewVersion } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await load();
    } catch (e) {
      const live = await newer();
      if (live && reload(live)) return new Promise(() => {}); // on its way out
      if (i >= tries.length) throw e;
      await wait(tries[i]);
    }
  }
}
