import { useEffect, useState, useSyncExternalStore } from 'react';
import { VersionLogDialog } from './VersionLog.jsx';
import { Overlay } from './common.jsx';
import { NEXT } from '../next.js';
import { checkWorkerNow } from '../offline.js';
import { getHas4, mergeLog, subscribeHas4, topVersion, visibleLog } from '../versionGate.js';

const CHECK_EVERY = 60 * 1000;

// Loads the newest page, skipping Safari's cached copy of index.html.
export function loadNewVersion(version) {
  const url = new URL(location.href);
  url.searchParams.set('v', version || Date.now().toString(36));
  location.replace(url.toString());
}

// What's live right now: { version, release, changelog }, or null if it
// can't be reached (offline, or the local dev server).
async function fetchLive() {
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// The same release as this page: the same version log everyone can see and
// the same updateNow (vite.config.js LOG_ID / NOW_ID). An edit to the gated
// 4.0 entry changes neither, so it's only newer code: loaded quietly.
const sameRelease = (data) => !!data?.log && data.log === __LOG_ID__ && data.now === __NOW_ID__;

// Screens that keep the version and its log private (the shutdown screen):
// while one is up, a new version only offers a plain Refresh.
let quietScreens = 0;
const quietSubs = new Set();
const setQuiet = (d) => {
  quietScreens += d;
  quietSubs.forEach((f) => f());
};
export function useQuietUpdates() {
  useEffect(() => {
    setQuiet(1);
    return () => setQuiet(-1);
  }, []);
}
const subscribeQuiet = (f) => {
  quietSubs.add(f);
  return () => quietSubs.delete(f);
};

// The "Check for updates" button: 'new' (the update screen opens), 'latest',
// or 'offline'.
export async function checkForUpdate() {
  const live = await fetchLive();
  if (!live?.version) return { status: 'offline' };
  // The newest version this person can see (a 4.0 entry only once it's on for them).
  const release = topVersion(visibleLog(mergeLog(live.changelog, live.gated), getHas4())) || live.release;
  if (live.version === __BUILD_ID__ || sameRelease(live)) return { status: 'latest', release };
  window.dispatchEvent(new CustomEvent('update-found', { detail: live }));
  return { status: 'new', release };
}

// Checks version.json every minute (and whenever the app comes back to the
// foreground). If a newer version is live, blocks the page until it's reloaded.
export default function UpdateGate({ children }) {
  const [newVersion, setNewVersion] = useState(null);
  const [info, setInfo] = useState(null); // { release, changelog } of the new version
  const [plain, setPlain] = useState(false); // a plain update: just an Update button
  const [showLog, setShowLog] = useState(false);
  // The test copy (/next/): newer code shows a Refresh button right away
  // instead of waiting for the app to go to the background.
  const [codeReady, setCodeReady] = useState(null);
  const quiet = useSyncExternalStore(subscribeQuiet, () => quietScreens > 0);
  // 4.0 for whoever is signed in (src/versionGate.js): its entry shows only then.
  const four = useSyncExternalStore(subscribeHas4, getHas4);
  const log = info ? visibleLog(mergeLog(info.changelog, info.gated), four) : null;
  const release = (log && topVersion(log)) || info?.release;

  useEffect(() => {
    // Tidy the ?v= cache-buster out of the address bar after an update.
    const url = new URL(location.href);
    if (url.searchParams.has('v')) {
      url.searchParams.delete('v');
      history.replaceState(null, '', url.toString());
    }

    let stopped = false;
    // Newer code that isn't a new version (nothing in the version log): load
    // it quietly once the app is in the background, with no update screen.
    let quiet = null;
    const show = (data) => {
      if (stopped || !data?.version) return;
      if (data.version === __BUILD_ID__ || sameRelease(data)) {
        if (data.code && data.code !== __CODE_ID__) {
          quiet = data.code;
          checkWorkerNow();
          if (NEXT) setCodeReady(data.code);
        }
        return;
      }
      checkWorkerNow();
      setNewVersion(data.version);
      // Same version log, newer updateNow: just an Update button. (data.plain
      // is for pages from before log ids.)
      setPlain(data.log ? data.log === __LOG_ID__ : !!data.plain);
      if (Array.isArray(data.changelog)) setInfo({ release: data.release, changelog: data.changelog, gated: data.gated });
    };
    // Offline or the local dev server: try again later.
    const check = async () => {
      if (document.visibilityState === 'hidden') {
        if (quiet && !stopped) loadNewVersion(quiet);
        return;
      }
      show(await fetchLive());
    };
    const onFound = (e) => show(e.detail);
    check();
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('update-found', onFound);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      window.removeEventListener('update-found', onFound);
    };
  }, []);

  return (
    <>
      {children}
      {codeReady && !newVersion && (
        <Overlay>
          <button className="code-ready" onClick={() => loadNewVersion(codeReady)}>
            <span className="code-ready-dot" aria-hidden="true" />
            New update
            <b>Refresh</b>
          </button>
        </Overlay>
      )}
      {newVersion && quiet && (
        <Overlay>
          <div className="update-gate" role="alertdialog" aria-labelledby="update-title">
            <div className="gate-card update-quiet">
              <p className="gate-eyebrow">Update</p>
              <h1 id="update-title">Laying the groundwork for 3.0</h1>
              <p className="muted">
                Behind the scenes, we’ve been refining, polishing, and fine-tuning every corner of the app to pave the way for something
                bigger. Refresh to bring yours up to speed.
              </p>
              <button className="btn primary big-btn" onClick={() => loadNewVersion(newVersion)}>
                Refresh
              </button>
            </div>
          </div>
        </Overlay>
      )}
      {newVersion && !quiet && plain && (
        <Overlay>
          <div className="update-gate" role="alertdialog" aria-label="Update">
            <div className="gate-card update-plain">
              <button className="btn primary big-btn" onClick={() => loadNewVersion(newVersion)}>
                Update
              </button>
            </div>
          </div>
        </Overlay>
      )}
      {newVersion && !quiet && !plain && (
        <Overlay>
          <div className="update-gate" role="alertdialog" aria-labelledby="update-title">
            <div className="gate-card">
              <p className="gate-eyebrow">Update</p>
              <h1 id="update-title">{release ? `Version ${release} is ready` : 'New version available'}</h1>
              {log?.[0] && (
                <div className="update-whats-new">
                  <b>{log[0].title}</b>
                  <ul className="version-items">
                    {log[0].items.slice(0, 4).map((it) => (
                      <li key={it}>{it}</li>
                    ))}
                    {log[0].items.length > 4 && <li className="muted">and {log[0].items.length - 4} more…</li>}
                  </ul>
                </div>
              )}
              <p className="muted">Reload to get it. Everything you've saved is kept.</p>
              <button className="btn primary big-btn" onClick={() => loadNewVersion(newVersion)}>
                Update now
              </button>
              {log && (
                <button className="link-btn" onClick={() => setShowLog(true)}>
                  Full version log
                </button>
              )}
            </div>
          </div>
        </Overlay>
      )}
      {showLog && !quiet && log && <VersionLogDialog log={log} current={release} currentLabel="New" onClose={() => setShowLog(false)} />}
    </>
  );
}
