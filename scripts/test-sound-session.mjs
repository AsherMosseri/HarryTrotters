// The one sound setting Pet Jam's players share (src/petgames/soundSession.js).
// A teammate's iPad had the app's music player stuck on its lock screen.
// Run: node scripts/test-sound-session.mjs
import { createSoundSession } from '../src/petgames/soundSession.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  if (got === want) pass++;
  else {
    fail++;
    console.log(`FAIL ${msg}: got ${got}, want ${want}`);
  }
};
const target = () => {
  const ls = new Set();
  return { hidden: false, ls, addEventListener: (t, f) => ls.add(`${t}`) && (ls[t] = f), removeEventListener: (t) => ls.delete(t), fire(t) { if (ls.has(t)) ls[t](); } };
};
const sound = () => ({ asleep: 0, awake: 0, sleep() { this.asleep++; }, wake() { this.awake++; } });
const setup = (type = 'auto') => {
  const nav = { type };
  const doc = target();
  const win = target();
  return { nav, doc, win, S: createSoundSession({ session: () => nav, doc, win }) };
};

{
  const { nav, S } = setup();
  const leave = S.add(sound());
  eq(nav.type, 'playback', 'open: plays through the silent switch');
  leave();
  eq(nav.type, 'auto', 'closed: back to normal');
}
{
  // The bug: the beat check is still open when the game's own sound opens.
  const { nav, S } = setup();
  const a = S.add(sound());
  const b = S.add(sound());
  a();
  eq(nav.type, 'playback', 'the game still open: still playing');
  b();
  eq(nav.type, 'auto', 'overlapping sounds closed: back to normal, not stuck as a music player');
  b();
  a();
  eq(nav.type, 'auto', 'closing twice changes nothing');
  const c = S.add(sound());
  eq(nav.type, 'playback', 'and it opens again');
  c();
  eq(nav.type, 'auto', 'and closes again');
}
{
  const { nav, doc, win, S } = setup('ambient');
  const x = sound();
  const y = sound();
  const lx = S.add(x);
  const ly = S.add(y);
  doc.hidden = true;
  doc.fire('visibilitychange');
  win.fire('pagehide');
  eq(`${x.asleep}${y.asleep}`, '11', 'locked: every sound stops, once');
  eq(nav.type, 'ambient', 'locked: not a music player');
  doc.hidden = false;
  doc.fire('visibilitychange');
  win.fire('pageshow');
  eq(`${x.awake}${y.awake}`, '11', 'back: every sound wakes, once');
  eq(nav.type, 'playback', 'back: through the silent switch again');
  doc.hidden = true;
  doc.fire('visibilitychange');
  lx();
  ly();
  eq(nav.type, 'ambient', 'closed while locked: back to what it was');
  doc.hidden = false;
  doc.fire('visibilitychange');
  eq(nav.type, 'ambient', 'nothing open: coming back changes nothing');
  eq(doc.ls.size + win.ls.size, 0, 'nothing left listening');
}
{
  const S = createSoundSession({ session: () => null });
  const leave = S.add(sound());
  leave();
  eq(S.size, 0, 'no such setting on this device: fine');
}
{
  // Something with its own sound covers the whole app (src/film).
  const { nav, doc, S } = setup();
  const a = sound();
  const leave = S.add(a);
  const uncover = S.cover();
  eq(nav.type, 'ambient', 'covered: not a music player');
  eq(a.asleep, 1, 'covered: the game goes quiet');
  doc.hidden = true;
  doc.fire('visibilitychange');
  eq(nav.type, 'auto', 'covered, then locked: nothing for the lock screen');
  eq(a.asleep, 1, 'already quiet');
  doc.hidden = false;
  doc.fire('visibilitychange');
  eq(nav.type, 'ambient', 'back: still covered');
  eq(a.awake, 0, 'back: the game stays quiet');
  uncover();
  uncover();
  eq(nav.type, 'playback', 'uncovered: the game’s own again');
  eq(a.awake, 1, 'uncovered: the game wakes, once');
  leave();
  eq(nav.type, 'auto', 'closed: back to normal');
}
{
  const { nav, doc, S } = setup();
  const uncover = S.cover();
  eq(nav.type, 'ambient', 'covered with no game open');
  uncover();
  eq(nav.type, 'auto', 'uncovered: back to normal');
  const a = sound();
  const leave = S.add(a);
  const un2 = S.cover();
  leave();
  eq(nav.type, 'ambient', 'the game closes while covered: still covered');
  un2();
  eq(nav.type, 'auto', '…then back to normal');
  const b = sound();
  const leave2 = S.add(b);
  const un3 = S.cover();
  doc.hidden = true;
  doc.fire('visibilitychange');
  un3();
  eq(nav.type, 'auto', 'uncovered while locked: nothing starts on the lock screen');
  eq(b.awake, 0, '…and the game stays quiet');
  doc.hidden = false;
  doc.fire('visibilitychange');
  eq(b.awake, 1, '…until the app is back');
  leave2();
}
{
  // Someone asked the cover for its sound (a tap on its button, or the press
  // that opened it): from then on it's like a game's, through the silent switch.
  const { nav, doc, win, S } = setup();
  let asleep = 0;
  const cover = { sleep: () => asleep++ };
  const uncover = S.cover(cover);
  eq(nav.type, 'ambient', 'it started by itself: the silent switch is respected');
  uncover.asked();
  eq(nav.type, 'playback', 'asked for: heard on silent too');
  doc.hidden = true;
  doc.fire('visibilitychange');
  win.fire('pagehide');
  eq(nav.type, 'auto', 'locked: no player on the lock screen');
  eq(asleep, 1, 'locked: its sound sleeps, once');
  uncover.asked();
  eq(nav.type, 'auto', 'asked while locked: still nothing for the lock screen');
  doc.hidden = false;
  doc.fire('visibilitychange');
  win.fire('pageshow');
  eq(nav.type, 'playback', 'back on screen: heard again');
  uncover();
  eq(nav.type, 'auto', 'closed: back to normal');
  eq(doc.ls.size + win.ls.size, 0, 'closed: nothing left listening');
  uncover.asked();
  eq(nav.type, 'auto', 'a tap that comes after it closed changes nothing');
  const again = S.cover(cover);
  eq(nav.type, 'ambient', 'the next one starts by itself: respected again');
  again();
}
{
  const { nav, doc, win, S } = setup();
  const uncover = S.cover();
  doc.hidden = true;
  doc.fire('visibilitychange');
  eq(nav.type, 'auto', 'never asked, then locked: no player either');
  uncover();
  eq([nav.type, doc.ls.size + win.ls.size].join(), 'auto,0', 'closed while locked: back to normal, nothing listening');
  doc.hidden = false;
  doc.fire('visibilitychange');
  eq(nav.type, 'auto', '…and opening the app changes nothing');
  doc.hidden = true;
  const un2 = S.cover();
  un2.asked();
  eq(nav.type, 'auto', 'covered in the background: no player');
  un2();
}
{
  // Asked for, over a game that's open.
  const { nav, doc, S } = setup();
  const a = sound();
  const leave = S.add(a);
  const uncover = S.cover();
  uncover.asked();
  doc.hidden = true;
  doc.fire('visibilitychange');
  doc.hidden = false;
  doc.fire('visibilitychange');
  eq([nav.type, a.asleep, a.awake].join(), 'playback,1,0', 'asked for over a game: the game stays quiet');
  uncover();
  eq([nav.type, a.awake].join(), 'playback,1', '…and wakes after');
  leave();
  eq(nav.type, 'auto', '…then back to normal');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
