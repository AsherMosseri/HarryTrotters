// Chess (3.11) in demo mode: a demo teammate who answers a chess challenge on
// their own. They accept after a moment, then play each move a second or two
// in (Trotbot's medium level, from functions/shared/chess.js), take a draw
// only when they're behind, and never resign. The game itself runs the same
// shared code as the server (arcade.js, through demoStore's play).
// Tests that play both sides themselves set localStorage 'demo-chess-manual'.
import { personId } from './diff.js';
import * as chess from '../../functions/shared/chess.js';

export function demoChess({ get, play }) {
  const driving = new Set();
  function drive({ conv, msgId, opp, ctx }) {
    try {
      if (localStorage.getItem('demo-chess-manual')) return;
    } catch {
      /* storage unavailable */
    }
    if (driving.has(msgId)) return;
    driving.add(msgId);
    const actor = { name: opp, uid: `demo-${personId(opp)}` };
    const card = () => ((get().chat || {})[conv] || []).find((x) => x.id === msgId)?.cmd || null;
    const step = async () => {
      const c = card();
      if (!c || c.status === 'done') return driving.delete(msgId);
      const g = c.game;
      if (c.status === 'open') {
        if (g.b === opp) await play({ action: 'move', conv, msgId, move: 'accept' }, actor, ctx);
      } else if (g.drawOffer && g.drawOffer !== opp) {
        const r = chess.replay(g.moves || []);
        const take = !r.error && chess.botTakesDraw(r.state, g.white === opp ? 'w' : 'b');
        await play({ action: 'move', conv, msgId, move: take ? 'draw' : 'nodraw' }, actor, ctx);
      } else if (g.turn === opp) {
        const r = chess.replay(g.moves || []);
        const u = !r.error && !r.result.over ? chess.botMove(r.state, 'medium', Math.random) : null;
        if (u) await play({ action: 'move', conv, msgId, move: `m:${u}` }, actor, ctx);
      }
      setTimeout(step, 1200 + Math.random() * 1500);
    };
    setTimeout(step, 1500 + Math.random() * 1000);
  }
  return { drive };
}
