// The version log as each person sees it. An entry with gate: 'v4' (4.0,
// which bundles 3.13–3.15) shows only to people who have 4.0 (shared/v4.js
// has4: the owner, or everyone once he launches it): in the Update now
// prompt, the What's new card, the version log and Help's version chip.
// Without 4.0 the newest version you see is the newest one without a gate,
// so nothing says 4.0 until it's on for you. Plain JS (no imports) so the
// tests and vite.config.js can use it.

export const gatedOut = (v, four) => !!v?.gate && !(v.gate === 'v4' && four);
// The log without what isn't on for you (newest first, like the log itself).
export const visibleLog = (log = [], four = false) => log.filter((v) => !gatedOut(v, four));
// The newest version you can see.
export const topVersion = (log = [], four = false) => visibleLog(log, four)[0]?.version || '';

// Compares two versions ('3.12.0', '3.2.10', '4.0.0'; '3.0' is 3.0.0):
// negative, 0 or positive. Anything that isn't a version sorts first.
export function cmpVersion(a, b) {
  const parts = (v) => (/^\d+(\.\d+)*$/.test(String(v || '')) ? String(v).split('.').map(Number) : null);
  const x = parts(a);
  const y = parts(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

// The What's new entries for someone who last saw `seen`: every visible
// version newer than it. Never seen anything: just the newest. A seen version
// that's newer than everything you can see (someone who saw 3.15's card
// before 3.13–3.15 became 4.0) means there's nothing new.
export function newSince(log = [], seen, four = false) {
  const list = visibleLog(log, four);
  if (!seen) return list.slice(0, 1);
  return list.filter((v) => cmpVersion(v.version, seen) > 0);
}
// What was seen, but never past the newest version this person can see
// (top): someone who saw 3.13 to 3.15 while they were public, before the 4.0
// gate, still gets What's new for the next public release.
export const seenFor = (seen, top) => (seen && top && cmpVersion(seen, top) > 0 ? top : seen);
// Is `top` newer than what was seen (so "seen" should move up to it)?
export const isNewer = (top, seen) => !seen || cmpVersion(top, seen) > 0;

// version.json's release for everyone: the newest entry without a gate (so
// its release and changelog don't say 4.0 before it launches; versions of
// the app from before this gate show changelog[0] on their Update screen).
// The gated entries are listed apart, whole, in `gated`: the Update screen of
// people who have 4.0 needs them. So the file does carry the 4.0 notes (as
// the app's code does, in changelog.js); only what's shown is gated.
export const publicRelease = (log = []) => topVersion(log, false);
export const publicLog = (log = []) => ({ release: publicRelease(log), changelog: visibleLog(log, false), gated: log.filter((v) => v.gate) });
// The whole log back from version.json's two lists, newest first.
export const mergeLog = (changelog = [], gated = []) =>
  [...(Array.isArray(gated) ? gated : []), ...(Array.isArray(changelog) ? changelog : [])].sort((a, b) => cmpVersion(b.version, a.version));

// Whether 4.0 is on for whoever is signed in on this device, for the parts
// of the app outside the workspace (the Update now prompt). Off until the
// workspace says otherwise.
let four = false;
const subs = new Set();
export function setHas4(v) {
  if (four === !!v) return;
  four = !!v;
  subs.forEach((f) => f());
}
export const getHas4 = () => four;
export const subscribeHas4 = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
