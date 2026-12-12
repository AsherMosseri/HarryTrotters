// The board games after chess (3.15) in demo mode: a demo teammate who
// answers a challenge on their own, like demoChess.js. They accept after a
// moment, then play each move a second or two in (Trotbot's medium level,
// from the game's own rules file), take a draw only when they're behind, and
// never resign. The game itself runs the same shared code as the server
// (arcade.js, through demoStore's play).
// Tests that play both sides themselves set localStorage 'demo-chess-manual'.
import { personId } from './diff.js';
import { BOARDS } from '../../functions/shared/boards.js';
import { sideOf } from '../../functions/shared/arcade.js';

export function demoBoards({ get, play }) {
  const driving = new Set();
  function drive({ conv, msgId, opp, ctx, game }) {
    try {
      if (localStorage.getItem('demo-chess-manual')) return;
    } catch {
      /* storage unavailable */
    }
    if (driving.has(msgId) || !BOARDS[game]) return;
    driving.add(msgId);
    const mod = BOARDS[game];
    const actor = { name: opp, uid: `demo-${personId(opp)}` };
    const card = () => ((get().chat || {})[conv] || []).find((x) => x.id === msgId)?.cmd || null;
    const step = async () => {
      const c = card();
      if (!c || c.status === 'done') return driving.delete(msgId);
      const g = c.game;
      if (c.status === 'open') {
        if (g.b === opp) await play({ action: 'move', conv, msgId, move: 'accept' }, actor, ctx);
      } else if (g.drawOffer && g.drawOffer !== opp) {
        const take = !!mod.botTakesDraw?.(g.st, sideOf(g, opp));
        await play({ action: 'move', conv, msgId, move: take ? 'draw' : 'nodraw' }, actor, ctx);
      } else if (g.turn === opp) {
        const u = mod.bot(g.st, 'medium', Math.random);
        if (u != null) await play({ action: 'move', conv, msgId, move: `m:${u}` }, actor, ctx);
      }
      setTimeout(step, 900 + Math.random() * 1200);
    };
    setTimeout(step, 1500 + Math.random() * 1000);
  }
  return { drive };
}
