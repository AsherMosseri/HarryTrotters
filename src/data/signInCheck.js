// Is this device's saved sign-in still good? Starting doesn't wait for the
// server to say so (firebaseStore.js), so it's asked a moment later, behind the
// app. Firebase signs a device out by itself for two of the answers (the
// account is turned off or gone), but not for the others: the person would
// stay in the app, on old data, with nothing ever saved or loaded.
//
// Signed out only when the server has said no to this sign-in in so many
// words. Anything else (no connection, a timeout, too many requests, a quota,
// the server's own trouble, a word nobody knows) says nothing about the
// sign-in: it's asked again later.
const REFUSED = new Set(['user-disabled', 'user-token-expired', 'user-not-found', 'invalid-user-token', 'invalid-refresh-token', 'missing-refresh-token'].map((c) => `auth/${c}`));
export const isRefused = (code) => REFUSED.has(code);

// 'good', 'refused' or 'unknown'.
export async function askAbout(user) {
  try {
    await user.reload();
    return 'good';
  } catch (e) {
    if (e?.code !== 'auth/invalid-user-token') return isRefused(e?.code) ? 'refused' : 'unknown';
  }
  // Only the short-lived pass is no good: a new one settles it.
  try {
    await user.getIdToken(true);
    await user.reload();
    return 'good';
  } catch (e) {
    return isRefused(e?.code) ? 'refused' : 'unknown';
  }
}

const FIRST = 3000; // after the app has had a moment to open
const AGAIN = 60 * 1000; // no answer: ask again
const HOUR = 3600 * 1000; // a good one is asked again when the app is opened up after this long

// current(): who's signed in now. out(): sign this device out.
export function watchSignIn({ current, out, online = () => navigator.onLine !== false, first = FIRST, again = AGAIN, win = window, doc = document }) {
  let timer = null;
  let asking = false;
  let good = 0; // when, for whom
  let who = null;
  const later = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(ask, ms);
  };
  async function ask() {
    const user = current();
    if (asking || !online()) return; // 'online' asks again
    if (!user) return later(again); // not signed in (yet)
    asking = true;
    const said = await askAbout(user);
    asking = false;
    if (current() !== user) return; // someone else by now
    if (said === 'refused') return void out();
    if (said === 'unknown') return later(again);
    good = Date.now();
    who = user.uid;
  }
  const back = () => {
    if (doc.visibilityState === 'hidden') return;
    if (who !== current()?.uid || Date.now() - good > HOUR) later(0);
  };
  win.addEventListener('online', back);
  doc.addEventListener('visibilitychange', back);
  later(first);
}
