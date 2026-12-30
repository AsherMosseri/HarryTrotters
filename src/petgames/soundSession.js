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
// cover(sound): something with sound of its own is over the whole app (the
// launch film, src/film). What's open goes quiet, and the app isn't a music
// player meanwhile, so a phone on silent stays quiet. Unless someone asks for
// the sound (asked()): then it's heard like a game's, and only on screen.
// sound, if given, has sleep(). Returns the function that gives it all back:
// still not on a locked screen, only once the app is on screen.
export function createSoundSession({ session = () => null, doc = null, win = null } = {}) {
  const open = new Set();
  let before = null; // the setting from before any of it
  let away = false;
  let covers = 0;
  let wanted = false; // someone asked for the cover's sound
  const over = new Set(); // the covers' own sounds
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
  const loud = () => set(covers && !wanted ? 'ambient' : 'playback');
  const hide = () => {
    if (away) return;
    away = true;
    if (!covers) for (const s of open) s.sleep();
    for (const s of over) s.sleep();
    set(before || 'auto');
  };
  const show = () => {
    if (!away) return;
    away = false;
    loud();
    if (!covers) for (const s of open) s.wake();
  };
  const seen = () => (doc?.hidden ? hide() : show());
  const idle = () => !open.size && !covers;
  const begin = () => {
    if (!idle()) return;
    before = type();
    away = false;
    doc?.addEventListener('visibilitychange', seen);
    win?.addEventListener('pagehide', hide);
    win?.addEventListener('pageshow', seen);
  };
  const end = () => {
    if (!idle()) return;
    doc?.removeEventListener('visibilitychange', seen);
    win?.removeEventListener('pagehide', hide);
    win?.removeEventListener('pageshow', seen);
    set(before || 'auto');
  };
  return {
    add(sound) {
      begin();
      open.add(sound);
      if (!away) loud();
      if (covers) sound.sleep();
      if (doc?.hidden) hide();
      return () => {
        if (open.delete(sound)) end();
      };
    },
    cover(sound = null) {
      begin();
      if (!covers++) {
        wanted = false;
        if (!away) for (const s of open) s.sleep();
      }
      if (sound) over.add(sound);
      if (!away) loud();
      if (doc?.hidden) hide();
      let on = true;
      const uncover = () => {
        if (!on) return;
        on = false;
        if (sound) over.delete(sound);
        if (--covers) return;
        if (!open.size) return end();
        if (away) return;
        loud();
        for (const s of open) s.wake();
      };
      uncover.asked = () => {
        if (!on) return;
        wanted = true;
        if (!away) loud();
      };
      return uncover;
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
