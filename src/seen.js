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
//
// What the map holds and how two are put together is in functions/shared/seen.js:
// the server does the same when someone is renamed on the Roster.
import { cleanSeen, isMap, mergeSeen, some } from '../functions/shared/seen.js';

export { cleanSeen, mergeSeen };

// A look saved as text (myLook.js lookText), as a look again (null: not one).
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

// What this device says this person has seen. The welcome has no name on it
// (one per device), so on a shared iPad it counts only for someone who has
// used it before. The look is their own record (myLook.js). newHere: 'due' for
// someone brand new here who hasn't closed the welcome, 'seen' once they have.
export function deviceSeen({ version = null, welcomed = false, newHere = null, flow = null, look = null, coin = 0, tips = null, now = Date.now() } = {}) {
  const mine = usedHere({ version, flow });
  const saw = newHere === 'seen' || (!newHere && mine && !!welcomed);
  return cleanSeen({ welcome: saw ? now : 0, version, flow, look, coin, tips });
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

// What the account's listener has said so far. A record that's only in this
// device's offline copy, or that still has something of ours waiting to be
// sent, can't say whether the account had one before today: on a bad
// connection the app's own first write looked like one, and a brand new member
// missed the welcome. So `loaded` waits for the server's own copy. had: there
// was a record the first time the server answered. exists: there's one now.
export const HEARD_NOTHING = { seen: {}, exists: false, had: false, loaded: false };
export function heard(prev, { seen, had, loaded, pending = false }) {
  const answered = prev.loaded || (loaded && !pending);
  // Once the server has answered, going offline doesn't undo it.
  return { seen, exists: had, had: prev.loaded ? prev.had : answered && had, loaded: answered };
}
// May the app save how far they've read each chat (it does that by itself on
// the first open, on this same record)? Not before the server has answered,
// for someone who hasn't used this device: that write would hide that they're new.
export const maySaveReads = ({ loaded, mine }) => !!loaded || !!mine;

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
