// Pet Jam's sound plays through an iPhone's or iPad's silent switch, like a
// game should. The device has one setting for the whole app, and while it says
// 'playback' the app is a music player: it gets the player on the lock screen
// and can keep sounding with the screen off. So it's only that while a game's
// sound is open and the app is on screen.
//
// Everything open shares this. (Each used to put back what it found: with one
// opened before the last one closed, that was 'playback', and the app stayed a
// music player until it was closed. A teammate's iPad had it stuck on the lock
// screen.)
//
// add(sound): sound has sleep() and wake(). Returns the remove function.
export function createSoundSession({ session = () => null, doc = null, win = null } = {}) {
  const open = new Set();
  let before = null; // the setting from before the first one opened
  let away = false;
  const set = (type) => {
    try {
      const s = session();
      if (s) s.type = type;
    } catch {
      /* not there */
    }
  };
  const type = () => {
    try {
      return session()?.type || null;
    } catch {
      return null;
    }
  };
  const hide = () => {
    if (away) return;
    away = true;
    for (const s of open) s.sleep();
    set(before || 'auto');
  };
  const show = () => {
    if (!away) return;
    away = false;
    set('playback');
    for (const s of open) s.wake();
  };
  const seen = () => (doc?.hidden ? hide() : show());
  return {
    add(sound) {
      if (!open.size) {
        before = type();
        away = false;
        set('playback');
        doc?.addEventListener('visibilitychange', seen);
        win?.addEventListener('pagehide', hide);
        win?.addEventListener('pageshow', seen);
      }
      open.add(sound);
      if (doc?.hidden) hide();
      return () => {
        if (!open.delete(sound) || open.size) return;
        doc?.removeEventListener('visibilitychange', seen);
        win?.removeEventListener('pagehide', hide);
        win?.removeEventListener('pageshow', seen);
        set(before || 'auto');
      };
    },
    get size() {
      return open.size;
    },
  };
}

export const soundSession = createSoundSession({
  session: () => (typeof navigator !== 'undefined' ? navigator.audioSession : null),
  doc: typeof document !== 'undefined' ? document : null,
  win: typeof window !== 'undefined' ? window : null,
});
