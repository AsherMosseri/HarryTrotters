import { browserIsOnline, needsInternet, settleLeftover, trackWrite } from '../connection.js';
import { chunk, reloadOnceForNewVersion } from '../chunks.js';
import { hearing } from './heard.js';
import { offlineStore } from './needsServer.js';

// Picks the backend: ?demo in the URL runs fully offline with sample data.
export const isDemo = new URLSearchParams(location.search).has('demo');

export async function loadStore() {
  try {
    if (isDemo) return hearing(demoOffline((await chunk(() => import('./demoStore.js'))).demoStore));
    return hearing((await chunk(() => import('./firebaseStore.js'))).firebaseStore);
  } catch (e) {
    // The app is still starting (nothing is on the screen but the loading
    // screen): one fresh load can fix it.
    if (reloadOnceForNewVersion()) return new Promise(() => {});
    throw e;
  }
}

// Demo mode behaves like the real app with no connection while it pretends to
// be offline (?demo&offline, or the switch on the demo banner): see
// needsServer.js. Changes "send" a moment after it's back.
function demoOffline(store) {
  let back = null;
  const whenOnline = () =>
    (back ||= new Promise((resolve) => {
      const wait = setInterval(() => {
        if (!browserIsOnline()) return;
        clearInterval(wait);
        back = null;
        setTimeout(resolve, 900);
      }, 200);
    }));
  // Anything left from a visit that closed "offline" sends once it's online.
  settleLeftover(whenOnline());
  return offlineStore(store, { online: browserIsOnline, refusal: () => needsInternet(), track: trackWrite, whenOnline });
}
