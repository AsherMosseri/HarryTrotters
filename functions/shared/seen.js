// What someone has seen (the "seen" map on their chatReads record): what it
// may hold, and how two of them are put together. Used by the app for this
// device and the account (src/seen.js has the whole story), and by onRename
// for a person's old name and new one, so both follow the same rule: seen on
// either is seen.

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

const FLOW_STEPS = ['hello', 'look', 'tour'];
export const isMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isTime = (x) => typeof x === 'number' && x > 0;
const times = (m, keys = null) => Object.fromEntries(Object.entries(isMap(m) ? m : {}).filter(([k, v]) => isTime(v) && (!keys || keys.includes(k))));

function cleanLook(l) {
  if (!isMap(l)) return {};
  return {
    ...(l.first === true && { first: true }),
    ...(typeof l.season === 'string' && l.season && { season: l.season }),
    ...(isTime(l.at) && { at: l.at }),
    ...(typeof l.pick === 'string' && { pick: l.pick }),
  };
}
export const some = (key, m) => (Object.keys(m).length ? { [key]: m } : {});

// The map as saved, with anything of the wrong kind left out.
export function cleanSeen(s) {
  if (!isMap(s)) return {};
  return {
    ...(isTime(s.welcome) && { welcome: s.welcome }),
    ...(typeof s.version === 'string' && s.version && { version: s.version }),
    ...some('flow', times(s.flow, FLOW_STEPS)),
    ...some('look', cleanLook(s.look)),
    ...(isTime(s.coin) && { coin: s.coin }),
    ...some('tips', times(s.tips)),
  };
}

const earliest = (a, b) => (a && b ? Math.min(a, b) : a || b);
function mergeTimes(a = {}, b = {}) {
  const out = { ...a, ...b };
  for (const k of Object.keys(a)) out[k] = earliest(a[k], b[k]);
  return out;
}
// Tips keep the latest time: showing them again moves their start.
function latest(a = {}, b = {}) {
  const out = { ...a, ...b };
  for (const k of Object.keys(b)) out[k] = Math.max(a[k] || 0, b[k]);
  return out;
}
// The last look picked wins. With no times (looks from before there were any),
// the account's stays.
function mergeLook(a = {}, b = {}) {
  const [from, other] = (a.at || 0) > (b.at || 0) ? [a, b] : [b, a];
  const season = [a.season, b.season].filter(Boolean).sort().at(-1);
  const at = Math.max(a.at || 0, b.at || 0);
  const pick = from.pick ?? other.pick;
  return cleanLook({ first: !!(a.first || b.first), season, at, pick });
}

// Both together: something seen on either is seen.
export function mergeSeen(device, account) {
  const a = cleanSeen(device);
  const b = cleanSeen(account);
  return cleanSeen({
    welcome: earliest(a.welcome, b.welcome),
    version: cmpVersion(a.version, b.version) > 0 ? a.version : b.version || a.version,
    flow: mergeTimes(a.flow, b.flow),
    look: mergeLook(a.look, b.look),
    coin: Math.max(a.coin || 0, b.coin || 0),
    tips: latest(a.tips, b.tips),
  });
}
