// 4.0: everything from 3.13, 3.14 and 3.15 (auto shifts and the lab location
// check, overfeeding and the pig, the candy shop, goals, the weekly casino
// board, big win posts, a calmer Today, the coin rules of the reset, the
// board games, tournaments and Parts Empire) is on only for the owner until
// he launches it from Controls (settings/controls.v4Live). Then it's on for
// everyone. The app (src/controls.js), the server (functions/v4.js v4For) and
// demo mode all decide it the same way, here.

// Is 4.0 on for this person? controls: settings/controls (or nothing);
// isOwner: they're the owner (REQUESTS_TO), signed in as himself.
export const has4 = (controls, isOwner) => controls?.v4Live === true || !!isOwner;

// 4.0 launches by itself on Monday, January 4, 2027 at 7:45 AM New York time
// (functions/launch.js), the same as the owner's Launch 4.0 with a new
// coin season (functions/coinSeason.js launchReset). Not if it's on already, and not if it was launched before
// (v4LiveAt): turned back off after a launch, it stays off. at: 12:45 UTC
// (New York is UTC-5 in January). cron: every 5 minutes, 7 AM to midnight,
// January 4 to 10, so a missed run tries again; `at` keeps it from going early.
export const V4_LAUNCH = { at: Date.UTC(2027, 0, 4, 12, 45), cron: '*/5 7-23 4-10 1 *', text: 'Monday, January 4 at 7:45 AM' };
const WEEK = 7 * 86400000;
export const autoLaunchDue = (controls, now) =>
  now >= V4_LAUNCH.at && now < V4_LAUNCH.at + WEEK && controls?.v4Live !== true && !(Number(controls?.v4LiveAt) > 0);
// Will it still launch by itself (for Controls)?
export const autoLaunchAhead = (controls, now) => now < V4_LAUNCH.at + WEEK && controls?.v4Live !== true && !(Number(controls?.v4LiveAt) > 0);

// The game commands that came with 4.0 (3.15): the seven board games
// (shared/boards.js BOARD_GAMES) and Parts Empire. Nobody without 4.0 can
// start, accept or join one; moves in a game already going still work.
export const V4_GAMES = ['checkers', 'reversi', 'dots', 'mancala', 'fiveinrow', 'backgammon', 'morris', 'empire'];
// Their commands in the app, with the board games picker, tournaments and
// the daily jackpot (shared/jackpot.js; the server refuses its tickets too).
export const V4_COMMANDS = [...V4_GAMES, 'games', 'tournament', 'jackpot'];
// What someone without 4.0 hears when they try one.
export const SOON = 'Coming soon.';

// A chat message that came with 4.0, hidden from someone without it (the
// owner can try these out before the launch): a board game or Parts Empire
// card, a tournament's card or its result (four: true), a big-win post
// (bigwin-<id>), a daily jackpot card, an Arcade share card. me: the viewer; a jackpot card about
// them (their own tickets, their win or refund) still shows: those are theirs
// from when it was public, before the gate.
export function v4Message(m, me = '') {
  const name = m?.cmd?.name;
  if (name === 'jackpot') return !(me && (m.by === me || (m.mentions || []).includes(me)));
  return V4_GAMES.includes(name) || name === 'tourney' || name === 'share' || String(m?.id || '').startsWith('bigwin-') || m?.four === true;
}

// The weekly casino post covers a week only once 4.0 is live, and only a
// whole week that started after the launch (so launch day never posts an
// old week of numbers from before the reset). mon: the week's Monday ('2026-12-07');
// monStart: when that Monday started (ms); live, at: settings/controls
// v4Live and v4LiveAt (missing: launched long ago).
export function weekCounts({ live, at }, monStart) {
  if (!live) return false;
  return !(Number(at) > 0) || monStart >= Number(at);
}
