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
export const some = (key, m) => (Object.keys(m).length ? { [key]: m } : {});
const isTime = (x) => typeof x === 'number' && x > 0;
const times = (m, keys = null) => Object.fromEntries(Object.entries(isMap(m) ? m : {}).filter(([k, v]) => isTime(v) && (!keys || keys.includes(k))));

// A look someone picked, in three parts that are kept and put together one by
// one: the colors, the season's look, and light or dark. Each is { v, at }: v
// is the value as text (so saving it replaces the old one whole), and `at`
// says how sure it is that it's theirs. The higher one wins:
//   a time   they picked it, then
//   2 or so  it was on a device only they use, from before picks had a time
//   1        the same, and it's what everyone starts with: they may never have picked it
//   0        a guess: it was on a device other people may have used too
export const GUESS = 0;
export const STARTING = 1;
export const CARRIED = 2;
export const LOOK_PARTS = ['palette', 'season', 'theme'];
const cleanPicks = (m) => Object.fromEntries(LOOK_PARTS.filter((p) => isMap(m?.[p]) && typeof m[p].v === 'string' && typeof m[p].at === 'number' && m[p].at >= 0).map((p) => [p, { v: m[p].v, at: m[p].at }]));

// A look as its three parts of text, and one part back again. A custom theme
// too long to save goes without its colors: a new device shows Team navy.
const MAX = 2000;
export function lookValues({ palette = '', season = null, theme = 'system', custom = null } = {}) {
  const colors = palette === 'custom' && custom ? JSON.stringify({ custom }) : '';
  return { palette: colors && colors.length <= MAX ? colors : JSON.stringify(palette || ''), season: JSON.stringify(season || null), theme: JSON.stringify(theme || 'system') };
}
export function readValue(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
// A whole look kept as one text (`pick`, with one time) is read as three parts.
function wholePick({ pick, at }) {
  const look = typeof pick === 'string' ? readValue(pick) : null;
  const v = isMap(look) ? lookValues(look) : {};
  return Object.fromEntries(Object.entries(v).map(([p, text]) => [p, { v: text, at: isTime(at) ? at : CARRIED }]));
}
export function cleanLook(l) {
  if (!isMap(l)) return {};
  return {
    ...(l.first === true && { first: true }),
    ...(typeof l.season === 'string' && l.season && { season: l.season }),
    ...some('picks', mergePicks(cleanPicks(l.picks), wholePick(l))),
  };
}

// The map as saved, with anything of the wrong kind left out.
export function cleanSeen(s) {
  if (!isMap(s)) return {};
  return {
    ...(isTime(s.welcome) && { welcome: s.welcome }),
    ...(typeof s.version === 'string' && s.version && { version: s.version }),
    ...some('flow', times(s.flow, FLOW_STEPS)),
    ...some('look', cleanLook(s.look)),
    ...(isTime(s.coin) && { coin: s.coin }),
    ...(isTime(s.film) && { film: s.film }),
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
// Each part of the look: the surer one, or the later pick. The same on both
// sides: the account's stays.
function mergePicks(a = {}, b = {}) {
  const out = {};
  for (const p of LOOK_PARTS) {
    const part = a[p] && !(b[p]?.at >= a[p].at) ? a[p] : b[p];
    if (part) out[p] = part;
  }
  return out;
}
function mergeLook(a = {}, b = {}) {
  const season = [a.season, b.season].filter(Boolean).sort().at(-1);
  return cleanLook({ first: !!(a.first || b.first), season, picks: mergePicks(a.picks, b.picks) });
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
    film: Math.max(a.film || 0, b.film || 0),
    tips: latest(a.tips, b.tips),
  });
}
