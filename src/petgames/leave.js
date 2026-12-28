// A run you leave before it's over (Quit, Start over, or closing the games):
// what to save of it, or null when there's nothing (no points, or the run
// already ended and was saved then). "Best 5" showed while you played, and
// Quit threw the 5 away.
export function runLeft(g, ended) {
  if (!g || ended || g.status !== 'go' || !(g.score > 0)) return null;
  return { score: g.score, ms: Math.max(1000, Math.round(g.t * 1000)), mode: g.mode, seed: g.seed, status: g.status };
}
