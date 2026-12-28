// "Seen" follows the account, not the device: the welcome, the newest What's
// new, the first-open flow's steps (firstOpen.js), the look someone picked,
// the coin season card and the page tips (tour/chapters.js). They used to be kept
// only in localStorage, so a new phone, or the app's new web address, showed
// them all again. No React and no store here, so the test
// (scripts/test-seen.mjs) runs it in node; useSeen.js wires it up.
//
// On the account they're one small map, `seen`, on the person's own chatReads
// record. That record is already read every time the app opens and only they
// can read or write it, so this adds no read, and one write when something
// changes:
//   { welcome: ms, version: '4.0.0', flow: { hello, look, tour }, coin: n,
//     look: { first, season, at, pick }, tips: { [id]: ms } }
// This device keeps its own copy too: nothing flashes while the account's
// loads, and what was seen before this existed is carried over once.
//
// Not here, because they're about the device: whether this phone was asked
// about notifications and location (the flow's notify and locate steps).
import { cmpVersion } from './versionGate.js';

const FLOW_STEPS = ['hello', 'look', 'tour'];
const isMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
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
const some = (key, m) => (Object.keys(m).length ? { [key]: m } : {});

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

// The colors on this device as text (null: what everyone starts with, so not
// a pick). Text, so saving a new pick replaces the old one whole.
export function pickText({ palette = '', season = null, theme = 'system', custom = null } = {}) {
  if (!palette && !season && (!theme || theme === 'system')) return null;
  const text = JSON.stringify({ palette, season, theme, ...(palette === 'custom' && custom && { custom }) });
  return text.length <= 2000 ? text : null;
}
export function readPick(text) {
  try {
    const p = JSON.parse(text);
    return isMap(p) ? { palette: typeof p.palette === 'string' ? p.palette : '', season: isMap(p.season) ? p.season : null, theme: ['light', 'dark'].includes(p.theme) ? p.theme : 'system', custom: isMap(p.custom) ? p.custom : null } : null;
  } catch {
    return null;
  }
}

// Has this person used the app on this device before? Their own last version
// seen (its key carries their name; personalKeys.js) says so.
export const usedHere = ({ version = null, flow = null } = {}) => !!version || !!(isMap(flow) && flow.hello);

// What this device says this person has seen. The welcome and the look have
// no name on them (one per device), so on a shared iPad they count only for
// someone who has used it before. newHere: 'due' for someone brand new here
// who hasn't closed the welcome, 'seen' once they have.
export function deviceSeen({ version = null, welcomed = false, newHere = null, flow = null, look = null, pick = null, coin = 0, tips = null, now = Date.now() } = {}) {
  const mine = usedHere({ version, flow });
  const saw = newHere === 'seen' || (!newHere && mine && !!welcomed);
  const picked = mine && newHere !== 'due' ? { ...(isMap(look) ? look : {}), ...(!look?.pick && pick && pickText(pick) && { pick: pickText(pick) }) } : {};
  return cleanSeen({ welcome: saw ? now : 0, version, flow, look: picked, coin, tips });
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

// What the account is missing (null: nothing, so nothing is written). A time
// that only differs is not news: when it was seen first doesn't matter.
export function seenPatch(all, account) {
  const have = cleanSeen(account);
  const out = {};
  if (all.welcome && !have.welcome) out.welcome = all.welcome;
  if (all.version && all.version !== have.version) out.version = all.version;
  if (all.coin && all.coin !== have.coin) out.coin = all.coin;
  Object.assign(
    out,
    some('flow', Object.fromEntries(Object.entries(all.flow || {}).filter(([k]) => !have.flow?.[k]))),
    some('tips', Object.fromEntries(Object.entries(all.tips || {}).filter(([k, v]) => !(have.tips?.[k] >= v)))),
  );
  const look = Object.fromEntries(Object.entries(all.look || {}).filter(([k, v]) => have.look?.[k] !== v));
  if (Object.keys(look).length) out.look = look;
  return Object.keys(out).length ? out : null;
}

// Who this is, as far as the welcome goes:
//   'wait'   the account's copy isn't in (offline, or the read failed): decide
//            nothing and show nothing, because they may have seen it already
//   'new'    a brand new account: the welcome
//   'known'  everyone else, even with nothing saved: never the welcome
// loaded: the server has answered. had: their record had something in it when
// it first came in (the app marks chats read by itself on the first open, so
// later it always has). joined: when they first joined on any device.
const NEW_FOR = 24 * 60 * 60 * 1000;
export function accountKind({ loaded, had, seen, mine = false, peopleIn = true, joined = null, newHere = null, now = Date.now() }) {
  if (!loaded) return 'wait';
  const s = cleanSeen(seen);
  if (s.welcome || s.flow || newHere === 'seen') return 'known';
  if (newHere === 'due') return 'new';
  if (had || mine || Object.keys(s).length) return 'known';
  if (!peopleIn) return 'wait';
  return joined && now - joined > NEW_FOR ? 'known' : 'new';
}
