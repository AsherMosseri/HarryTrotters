// How far this device's clock is from the server's (from the play
// function's answers), so live games like /crash show the server's timing.
// The server read its clock somewhere inside the round trip, so the best
// guess is its middle; quick round trips say the most, so a slow answer
// only replaces a quick one's guess after a while (the network may change).
let skew = 0;
let best = { rtt: Infinity, at: 0 };
export const setServerSkew = (serverNow, sentAt) => {
  if (!serverNow) return;
  const now = Date.now();
  if (sentAt == null) {
    if (best.rtt === Infinity) skew = serverNow - now;
    return;
  }
  const rtt = Math.max(0, now - sentAt);
  // A quick answer from a while ago counts for less: 20 ms a second.
  const bar = best.rtt + (now - best.at) / 50;
  if (rtt <= bar) {
    skew = serverNow - (sentAt + now) / 2;
    best = { rtt, at: now };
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
let fixes = 0;
const subs = new Set();
export const siteTime = (date, askedAt = Date.now()) => {
  const at = Date.parse(date || '');
  if (Date.now() - askedAt > TOO_SLOW) return;
  if (!at || Math.abs(at - serverNow()) < WRONG) return;
  const was = skew;
  setServerSkew(at);
  if (skew === was) return;
  fixes++;
  subs.forEach((f) => f());
};
export const clockFixes = () => fixes;
export const onClockFixed = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
