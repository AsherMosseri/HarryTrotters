// How far this device's clock is from the server's (from the play
// function's answers), so live games like /crash show the server's timing.
// The server read its clock somewhere inside the round trip, so the best
// guess is its middle; quick round trips say the most, so a slow answer
// only replaces a quick one's guess after a while (the network may change).
let skew = 0;
let best = { rtt: Infinity, at: 0 };
let checked = false;
let fixes = 0;
const subs = new Set();
// Whoever waits for a day (the launch film, New Year's) hears when the clock
// turned out to be this far off, whichever answer said so.
const FAR_OFF = 5000;
const setSkew = (to) => {
  const far = Math.abs(to - skew) > FAR_OFF;
  skew = to;
  if (!far) return;
  fixes++;
  subs.forEach((f) => f());
};
export const setServerSkew = (serverNow, sentAt) => {
  if (!serverNow) return;
  checked = true;
  const now = Date.now();
  if (sentAt == null) {
    if (best.rtt === Infinity) setSkew(serverNow - now);
    return;
  }
  const rtt = Math.max(0, now - sentAt);
  // A quick answer from a while ago counts for less: 20 ms a second.
  const bar = best.rtt + (now - best.at) / 50;
  if (rtt <= bar) {
    best = { rtt, at: now };
    setSkew(serverNow - (sentAt + now) / 2);
  }
};
export const serverNow = () => Date.now() + skew;

// The time our own site gave with version.json (UpdateGate.jsx asks for it on
// every open and each minute). Only right to the second or so, so it's used
// for one thing: a clock that's plainly wrong (days ahead, say), until the
// play function has answered. askedAt: when it was asked for. An answer that
// sat there while the device slept says what time it was then, not now.
const WRONG = 60 * 60 * 1000;
const TOO_SLOW = 60 * 1000;
export const siteTime = (date, askedAt = Date.now()) => {
  const at = Date.parse(date || '');
  if (Date.now() - askedAt > TOO_SLOW) return;
  if (!at) return;
  checked = true;
  if (Math.abs(at - serverNow()) >= WRONG) setServerSkew(at);
};
// Has anybody confirmed the time since the app was opened?
export const clockChecked = () => checked;
export const clockFixes = () => fixes;
export const onClockFixed = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
