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

// The game commands that came with 4.0 (3.15): the seven board games
// (shared/boards.js BOARD_GAMES) and Parts Empire. Nobody without 4.0 can
// start, accept or join one; moves in a game already going still work.
export const V4_GAMES = ['checkers', 'reversi', 'dots', 'mancala', 'fiveinrow', 'backgammon', 'morris', 'empire'];
// Their commands in the app, with the board games picker, tournaments and
// the daily jackpot (shared/jackpot.js; the server refuses its tickets too).
export const V4_COMMANDS = [...V4_GAMES, 'games', 'tournament', 'jackpot'];
// What someone without 4.0 hears when they try one.
export const SOON = 'Coming soon.';

// The weekly casino post covers a week only once 4.0 is live, and only a
// whole week that started after the launch (so launch day never posts an
// old week of numbers from before the reset). mon: the week's Monday ('2026-12-07');
// monStart: when that Monday started (ms); live, at: settings/controls
// v4Live and v4LiveAt (missing: launched long ago).
export function weekCounts({ live, at }, monStart) {
  if (!live) return false;
  return !(Number(at) > 0) || monStart >= Number(at);
}
