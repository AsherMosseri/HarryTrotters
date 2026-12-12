// A small game-tree search the board games share (checkers, reversi,
// mancala, Nine Men's Morris, dots and boxes): alpha-beta over a game's own
// moves(st) and apply(st, move). It copes with turns that don't pass (a
// multi-jump, a box that gives another turn, a mill's removal): whoever's
// turn it is in a position decides whether that position is maximized or
// minimized for the side the search is for. A node budget keeps every move
// quick on the server.

export const WIN = 1e6;

// The value of st for `root` (higher is better), looking `depth` moves on.
// game: { moves, apply }; score(st, root) → number for positions that aren't over.
export function search(game, st, depth, root, score, ctx, alpha = -Infinity, beta = Infinity) {
  if (++ctx.nodes > ctx.max) ctx.out = true;
  if (ctx.out || depth <= 0) return score(st, root);
  const list = game.moves(st);
  if (!list.length) return score(st, root);
  const maxing = st.turn === root;
  let best = maxing ? -Infinity : Infinity;
  for (const m of ctx.order ? ctx.order(st, list) : list) {
    const r = game.apply(st, m);
    if (r.error) continue;
    const v = r.over ? endValue(r.over, root, depth) : search(game, r.state, depth - 1, root, score, ctx, alpha, beta);
    if (maxing) {
      if (v > best) best = v;
      if (best > alpha) alpha = best;
    } else {
      if (v < best) best = v;
      if (best < beta) beta = best;
    }
    if (alpha >= beta || ctx.out) break;
  }
  return best === Infinity || best === -Infinity ? score(st, root) : best;
}
// A finished game: a win sooner is better, a loss later is better.
export const endValue = (over, root, depth = 0) => (over.winner == null ? 0 : over.winner === root ? WIN + depth : -WIN - depth);

// Trotbot's pick: every move scored `depth` deep; moves within `noise` of
// the best are picked between at random, and now and then (`slip`) any move.
export function bestMove(game, st, { depth = 2, noise = 0, slip = 0, max = 20000, order = null, score }, rng) {
  const list = game.moves(st);
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  if (slip && rng() < slip) return list[Math.floor(rng() * list.length)];
  const root = st.turn;
  const ctx = { nodes: 0, max, out: false, order };
  const scored = [];
  for (const m of order ? order(st, list) : list) {
    const r = game.apply(st, m);
    if (r.error) continue;
    const v = r.over ? endValue(r.over, root, depth) : search(game, r.state, depth - 1, root, score, ctx);
    scored.push({ m, v: v + (noise ? (rng() * 2 - 1) * noise : 0) });
  }
  if (!scored.length) return list[0];
  scored.sort((a, b) => b.v - a.v);
  return scored[0].m;
}

export const pickOf = (rng, list) => list[Math.floor(rng() * list.length)];
