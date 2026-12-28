// A best score survives Quit (Pet Hop, Pet Catch, Pet Stack): leaving in the
// middle of a run, or starting over, sends the run as it stands, once, and the
// server's checks (functions/shared/petgames.js cleanScore) take it exactly
// like a run that ended by itself.
// Run: node scripts/test-pet-quit.mjs
import { checks } from './assert.mjs';
import * as Hop from '../src/petgames/hop.js';
import * as Ca from '../src/petgames/catch.js';
import * as St from '../src/petgames/stack.js';
import { runLeft } from '../src/petgames/leave.js';
import { cleanScore, scoreAfter } from '../functions/shared/petgames.js';
import { DIFFS } from '../functions/shared/petModes.js';

const { eq, ok, done } = checks();

// What's left to save.
eq(runLeft({ status: 'ready', score: 0, t: 0 }, false), null, 'not started: nothing to save');
eq(runLeft({ status: 'go', score: 0, t: 4 }, false), null, 'no points yet: nothing to save');
eq(runLeft({ status: 'go', score: 5, t: 9.2, mode: 'easy', seed: 7 }, false), { score: 5, ms: 9200, mode: 'easy', seed: 7, status: 'go' }, 'left with 5: the 5 is saved, with how long it took');
eq(runLeft({ status: 'over', score: 5, t: 9.2 }, true), null, 'a run that ended was saved then: never twice');
eq(runLeft(null, false), null, 'no game yet');
eq(runLeft({ status: 'go', score: 1, t: 0.2, mode: 'normal' }, false).ms, 1000, 'at least a second, like at the end of a run');

// Any moment of a real run passes the server's checks, at every difficulty.
const games = {
  hop: { make: (mode) => Hop.newHop({ width: 60, seed: 11, mode }), step: (g) => Hop.step(g, g.status === 'ready' || Hop.smartFlap(g)), sent: (r) => (r.mode === 'infinite' ? { ms: r.ms } : {}) },
  catch: { make: (mode) => Ca.newCatch({ seed: 11, mode }), step: (g) => (g.status === 'ready' && (g.status = 'go'), Ca.step(g, Ca.botInput(g)), g.events.splice(0)), sent: (r) => (r.mode === 'infinite' ? { ms: r.ms, seed: r.seed } : { ms: r.ms }) },
  stack: { make: (mode) => St.newStack({ seed: 11, mode }), step: (g) => St.step(g, g.status === 'ready' || (St.canDrop(g) && Math.abs(g.piece.x - St.topOf(g).x) < 1.2)), sent: (r) => ({ ms: r.ms }) },
};
for (const [game, G] of Object.entries(games))
  for (const mode of [...DIFFS, 'infinite']) {
    const g = G.make(mode);
    let looked = 0;
    let bad = null;
    let last = null;
    for (let i = 0; i < 120 * 60 && !['over', 'won'].includes(g.status); i++) {
      G.step(g);
      if (i % 20) continue;
      const r = runLeft(g, false);
      if (!r) continue;
      looked++;
      const input = { game, level: 0, value: r.score, mode, ...G.sent(r) };
      const c = cleanScore(input);
      if (c.note) bad ||= `${r.score} at ${r.ms} ms: ${c.note.title}`;
      last = c;
    }
    ok(!bad, `${game} ${mode}: a run left at any moment is taken${bad ? ` (${bad})` : ''}`);
    if (looked) ok(scoreAfter(null, last, { me: 'Mia Chen', now: 1 }).better, `${game} ${mode}: and counts as a best`);
    else console.log(`(no points in ${game} ${mode} with this player)`);
  }
done();
