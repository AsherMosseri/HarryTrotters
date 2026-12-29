// A run you leave before it's over (Quit, Start over, or closing the games):
// what to save of it, or null when there's nothing (no points, or the run
// already ended and was saved then). "Best 5" showed while you played, and
// Quit threw the 5 away.
export function runLeft(g, ended) {
  if (!g || ended || g.status !== 'go' || !(g.score > 0)) return null;
  return { score: g.score, ms: Math.max(1000, Math.round(g.t * 1000)), mode: g.mode, seed: g.seed, status: g.status };
}

// Where leaving a game goes. `start` is how the pet games were opened,
// `playing` the game that was on. 'close' puts you back where you came from:
// a game tapped in the Arcade used to drop you in the Pet games menu, at its
// top. Games with a list to pick the next one from (levels, holes, maps,
// songs) go back to that list, and its X goes back to the Arcade.
export function afterGame(start, playing) {
  if (start?.from !== 'arcade' || start.game !== playing?.game) return 'menu';
  if (playing.songId || playing.own || playing.level) return 'menu';
  return 'close';
}
