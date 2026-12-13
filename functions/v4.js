// Is 4.0 on for someone (shared/v4.js has the rule)? settings/controls.v4Live
// (the owner's Launch 4.0 in Controls), kept at most 20 seconds like the coin
// data, or they're the owner. Every server gate for 3.13–3.15 asks v4For, and
// every coin check takes rulesFor(name): the 4.0 coin rules for whoever has
// it, the rules from before for everyone else (shared/coins.js coinRules).

import { coinRules } from './shared/coins.js';
import { isOwnerName } from './shared/team.js';

export const V4_CACHE_MS = 20000;

// renamer: the server's (the owner's name now, if he's been renamed).
export function v4Functions({ db, owner, renamer = null, clock = { now: () => Date.now() } }) {
  let cache = { at: -Infinity, live: false, liveAt: 0 };
  async function state() {
    const now = clock.now();
    if (now - cache.at < V4_CACHE_MS) return cache;
    const d = (await db.doc('settings/controls').get()).data() || {};
    cache = { at: now, live: d.v4Live === true, liveAt: Number(d.v4LiveAt) || 0 };
    return cache;
  }
  async function v4For(name) {
    if (name && name === owner) return true;
    const s = await state();
    if (s.live) return true;
    return !!name && !!renamer && isOwnerName(name, await renamer());
  }
  return {
    state,
    v4For,
    rulesFor: async (name) => coinRules(await v4For(name)),
    // For tests and after a launch from this instance.
    clear: () => {
      cache = { at: -Infinity, live: false, liveAt: 0 };
    },
  };
}
