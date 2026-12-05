// Pet Stack, Pet Catch and Pet Putt (3.6):
// - Each game's difficulties step up, and Infinite ramps from Easy on into
//   Nightmare (3.9) and past it; the same seed plays the same.
// - Nightmare: a lot harder than Impossible in each game, and still beaten:
//   a perfect-timing Stack player stacks 300 with no cuts, the Catch
//   autopilot gets through, and the exact Putt solver sinks every hole in par.
// - Pet Stack: cuts and perfect drops; a player who's off by up to 50 ms
//   stacks a decent tower at every difficulty (Impossible included); a part
//   can't be dropped faster than the server allows.
// - Pet Catch: every wave is fair (each part can be reached from the last,
//   hazards stay off the way), what a missed part costs at each difficulty,
//   and an autopilot gets through all the waves at every difficulty.
// - Pet Putt: 18 holes with pars; a solver sinks every hole within par + 2
//   (and the difficulty's limit) at every difficulty, a careful one (good to
//   a degree and a little power either way) at Normal and Impossible; no
//   ball goes through a wall at full power or rolls forever; Infinite's
//   holes are the same for a seed and can be sunk.
// - Scores: cleanScore for every game, difficulty and Infinite (and junk);
//   bests per difficulty; Putt's holes open in order; boards.
// Run: node scripts/test-pet-newgames.mjs   (QUICK=1 skips the slow solver runs;
// VERBOSE=1 prints every check, with its numbers)
import * as St from '../src/petgames/stack.js';
import * as Ca from '../src/petgames/catch.js';
import * as Pu from '../src/petgames/putt.js';
import { rng } from '../src/petgames/hop.js';
import { STACK_INF_STEP, STACK_LOCK, STACK_MODES, STACK_SEC, stackMax, stackRules } from '../functions/shared/petStack.js';
import { CATCH_MODES, CATCH_WAVES, HEARTS, PART_POINTS, catchMax, catchRules } from '../functions/shared/petCatch.js';
import { BALL_R, PUTT_COUNT, PUTT_HOLES, PUTT_INF_SPARE, PUTT_MODES, PUTT_PARS_V1, buildPuttInf, puttInfMax, puttLimit, puttRules, spareAfter } from '../functions/shared/petPutt.js';
import { DIFFS, INFINITE, MODES, MODE_LINES, modeLine } from '../functions/shared/petModes.js';
import * as S from '../functions/shared/petgames.js';

const QUICK = process.env.QUICK === '1';
let failures = 0;
let passes = 0;
function ok(cond, label) {
  if (cond) {
    passes++;
    if (process.env.VERBOSE) console.log('ok  ', label);
  } else {
    failures++;
    console.log('FAIL', label);
  }
}
const bad = (x) => !!x?.note;
const NEW = ['stack', 'catch', 'putt'];

// ---------- modes ----------
ok(NEW.every((g) => MODES.every((m) => MODE_LINES[g][m] && modeLine(g, m) === MODE_LINES[g][m])), 'Modes: each new game has a line for every mode');
ok(NEW.every((g) => /beaten/.test(MODE_LINES[g].impossible)), 'Modes: Impossible says it can be beaten, in every new game');
ok(NEW.every((g) => S.GAMES.includes(g)), 'Scores: the new games are pet games');

// ---------- Pet Stack ----------
{
  const R = DIFFS.map((m) => STACK_MODES[m]);
  let up = true;
  for (let i = 1; i < R.length; i++) {
    const [a, b] = [R[i - 1], R[i]];
    if (!(b.speed > a.speed && b.speedMax > a.speedMax && b.tol < a.tol && b.width < a.width && b.grow <= a.grow && b.growAfter >= a.growAfter && b.jitter >= a.jitter)) up = false;
  }
  ok(up, 'Stack: each difficulty is faster, with a smaller perfect window and a narrower start');
  const i0 = stackRules(INFINITE, 0);
  const i5 = stackRules(INFINITE, STACK_INF_STEP * 5);
  ok(i0.speedNow === STACK_MODES.easy.speed && i0.width === STACK_MODES.easy.width, 'Stack Infinite: starts at Easy');
  ok(Math.abs(i5.speedNow - STACK_MODES.impossible.speedMax) < 1e-9 || Math.abs(i5.speed - STACK_MODES.impossible.speed) < 1e-9, 'Stack Infinite: reaches Impossible');
  let ramps = true;
  for (let h = 1; h < 200; h++) if (stackRules(INFINITE, h).speedNow < stackRules(INFINITE, h - 1).speedNow - 1e-9 || stackRules(INFINITE, h).tol > stackRules(INFINITE, h - 1).tol + 1e-9) ramps = false;
  ok(ramps && stackRules(INFINITE, 999).speedNow > STACK_MODES.nightmare.speedMax, 'Stack Infinite: never gets easier, and goes past Nightmare');
  const i6 = stackRules(INFINITE, STACK_INF_STEP * 6);
  ok(Math.abs(i6.speedNow - STACK_MODES.nightmare.speedMax) < 1e-9 && i6.wobble === STACK_MODES.nightmare.wobble && i6.grow === 0, 'Stack Infinite: reaches Nightmare (its top speed, the wobble, no growing back)');
  const [si, sn] = [STACK_MODES.impossible, STACK_MODES.nightmare];
  ok(sn.speed >= si.speed * 1.2 && sn.tol < si.tol * 0.8 && sn.width <= si.width * 0.8 && sn.grow === 0 && sn.wobble > 0 && DIFFS.every((m) => m === 'nightmare' || !STACK_MODES[m].wobble), `Stack Nightmare: a lot faster (${sn.speed} vs ${si.speed}), a smaller window, a narrower start, no regrow, and only it wobbles`);
  // A cut: the part is as wide as what stayed on; a perfect drop keeps it all.
  const g = St.newStack({ seed: 7, mode: 'normal' });
  const w0 = St.topOf(g).w;
  while (!(g.piece && g.piece.age >= STACK_LOCK && Math.abs(g.piece.x - St.topOf(g).x - 8) < 0.6)) St.step(g);
  const off = g.piece.x - St.topOf(g).x;
  St.step(g, true);
  ok(g.score === 1 && Math.abs(St.topOf(g).w - (w0 - Math.abs(off))) < 0.6 && g.chunks.length === 1, `Stack: an 8-unit-off drop cuts 8 off (${w0} → ${St.topOf(g).w.toFixed(2)})`);
  for (let i = 0; i < 4000 && !(g.piece && g.piece.age >= STACK_LOCK && Math.abs(g.piece.x - St.topOf(g).x) < 0.5); i++) St.step(g);
  const w1 = St.topOf(g).w;
  St.step(g, true);
  ok(g.score === 2 && St.topOf(g).w === w1 && g.last.perfect && g.combo === 1, 'Stack: a perfect drop keeps the whole width');
  // Misses: a part dropped clear of the tower ends the run.
  const m = St.newStack({ seed: 3, mode: 'impossible' });
  for (let i = 0; i < 4000 && !(m.piece && m.piece.age >= STACK_LOCK && Math.abs(m.piece.x - St.topOf(m).x) > St.topOf(m).w + 1); i++) St.step(m);
  St.step(m, true);
  ok(m.status === 'over' && m.score === 0, 'Stack: a drop that misses the tower ends the run');
  // Perfect runs grow it back (up to the start width).
  const p = St.newStack({ seed: 5, mode: 'easy' });
  p.tower[0].w = 30;
  p.piece.w = 30;
  let grew = 0;
  for (let i = 0; i < 120 * 60 && p.score < 12; i++) {
    const drop = St.canDrop(p) && Math.abs(p.piece.x - St.topOf(p).x) < 0.4;
    St.step(p, drop);
    if (drop && p.last?.grew) grew++;
  }
  ok(grew >= 3 && St.topOf(p).w > 30 && St.topOf(p).w <= STACK_MODES.easy.width, `Stack: perfect drops in a row grow it back (${grew} times, to ${St.topOf(p).w})`);
}
{
  // A player off by up to E seconds either way on each drop.
  const play = (mode, seed, E = 0.05, cap = 200) => {
    const g = St.newStack({ seed, mode });
    const r = rng(seed * 77 + 1);
    for (let i = 0; g.status !== 'over' && g.score < cap && i < 120 * 4000; i++) St.step(g, St.botDrop(g, () => (r() * 2 - 1) * E));
    return g;
  };
  const avg = {};
  const NEED = { easy: 150, normal: 60, hard: 35, harder: 20, wayharder: 14, impossible: 9, nightmare: 4 };
  for (const mode of DIFFS) {
    const scores = [1, 2, 3, 4, 5].map((s) => play(mode, s).score);
    avg[mode] = scores.reduce((a, b) => a + b, 0) / scores.length;
    ok(Math.min(...scores) >= NEED[mode], `Stack ${mode}: a player off by up to 50 ms stacks ${NEED[mode]}+ (${scores.join(', ')})`);
  }
  ok(DIFFS.every((m, i) => i === 0 || avg[m] < avg[DIFFS[i - 1]]), `Stack: the same player does worse at each step up (${DIFFS.map((m) => avg[m].toFixed(0)).join(', ')})`);
  const inf = [1, 2, 3].map((s) => play(INFINITE, s, 0.05, 999));
  ok(inf.every((g) => g.score >= 25 && g.status === 'over'), `Stack Infinite: the same player gets well up, and it ends (${inf.map((g) => g.score).join(', ')})`);
  // Nightmare can be beaten: a player with perfect timing (drops on the step
  // the part is nearest the spot, speed changes and all) stacks 300, no cuts.
  for (const seed of [1, 2, 3]) {
    const g = St.newStack({ seed, mode: 'nightmare' });
    let cuts = 0;
    for (let i = 0; g.status !== 'over' && g.score < 300 && i < 120 * 4000; i++) {
      const d = perfectDrop(g);
      St.step(g, d);
      if (d && g.last && !g.last.perfect) cuts++;
    }
    ok(g.score >= 300 && g.status !== 'over' && cuts === 0, `Stack nightmare: perfect timing stacks 300 with no cuts (seed ${seed}: ${g.score}, ${cuts} cut)`);
  }
  // Same seed and taps: the same tower.
  const a = play('impossible', 42);
  const b = play('impossible', 42);
  ok(a.score === b.score && a.t === b.t && a.tower.every((t, i) => t.x === b.tower[i].x && t.w === b.tower[i].w && t.kind === b.tower[i].kind), 'Stack: the same seed and taps build the same tower');
  const c = St.newStack({ seed: 43, mode: 'impossible' });
  ok(c.piece.v !== St.newStack({ seed: 42, mode: 'impossible' }).piece.v || c.piece.kind !== St.newStack({ seed: 42, mode: 'impossible' }).piece.kind, 'Stack: another seed, other parts');
  // Dropping the moment each part can drop (cut or not): never more than
  // the server's time check allows.
  for (const mode of ['easy', 'impossible', INFINITE]) {
    const g = St.newStack({ seed: 9, mode });
    let fair = true;
    for (let i = 0; i < 120 * 120 && g.status !== 'over'; i++) {
      const p = g.piece;
      const t = St.topOf(g);
      St.step(g, !!p && Math.abs(p.x - t.x) < t.w * 0.8);
      if (g.status === 'go' && g.score > stackMax(Math.max(1000, Math.round(g.t * 1000)))) fair = false;
    }
    const each = g.score > 1 ? g.t / (g.score - 1) : STACK_SEC;
    ok(fair && each >= STACK_SEC - 1e-6, `Stack ${mode}: dropping as fast as it lets you, each part takes ${STACK_SEC}s or more (${each.toFixed(3)}s, ${g.score} parts)`);
  }
}

// A perfect Stack player: drops on the step where the part will be nearest
// the top (the part moves, then lands, in the same step).
function perfectDrop(g) {
  const p = g.piece;
  if (!p || g.status !== 'go' && g.status !== 'ready') return false;
  const t = St.topOf(g);
  const next = (q) => {
    const age = q.age + St.DT;
    let x = q.x + q.dir * St.speedOf(q, age) * St.DT;
    let dir = q.dir;
    if (x > St.W / 2 + St.RANGE) [x, dir] = [2 * (St.W / 2 + St.RANGE) - x, -1];
    if (x < St.W / 2 - St.RANGE) [x, dir] = [2 * (St.W / 2 - St.RANGE) - x, 1];
    return { ...q, x, dir, age };
  };
  const a = next(p);
  const b = next(a);
  return a.age >= STACK_LOCK && Math.abs(a.x - t.x) < 3 && Math.abs(a.x - t.x) <= Math.abs(b.x - t.x);
}

// ---------- Pet Catch ----------
{
  const R = DIFFS.map((m) => CATCH_MODES[m]);
  let up = true;
  for (let i = 1; i < R.length; i++) {
    const [a, b] = [R[i - 1], R[i]];
    if (!(b.fall > a.fall && b.rate > a.rate && b.hazard > a.hazard && b.bin < a.bin && b.spark >= a.spark && b.pet >= a.pet)) up = false;
  }
  ok(up, 'Catch: each difficulty drops things faster and more often, with more hazards and a smaller bin');
  ok(CATCH_MODES.easy.miss === 'none' && CATCH_MODES.normal.miss === 'combo' && CATCH_MODES.hard.miss === 'combo' && ['harder', 'wayharder', 'impossible', 'nightmare'].every((m) => CATCH_MODES[m].miss === 'heart'), 'Catch: a miss costs nothing at Easy, the streak at Normal and Hard, a heart from Harder up');
  const [ci, cn] = [CATCH_MODES.impossible, CATCH_MODES.nightmare];
  ok(cn.fall >= ci.fall * 1.25 && cn.rate >= ci.rate * 1.2 && cn.bin <= ci.bin * 0.85 && cn.hazard > ci.hazard && cn.fake > 0 && DIFFS.every((m) => m === 'nightmare' || !CATCH_MODES[m].fake), `Catch Nightmare: a lot faster falls (${cn.fall} vs ${ci.fall}), more parts, a smaller bin, more hazards, and fake gold only here`);
  ok(PART_POINTS.golden > Math.max(PART_POINTS.bolt, PART_POINTS.gear, PART_POINTS.wheel, PART_POINTS.battery), 'Catch: a golden gear is worth the most');
  const i0 = catchRules(INFINITE, 0);
  ok(i0.rateNow === CATCH_MODES.easy.rate && i0.fall === CATCH_MODES.easy.fall && i0.miss === 'none', 'Catch Infinite: wave 1 is Easy');
  let ramps = true;
  for (let w = 1; w < 40; w++) {
    const a = catchRules(INFINITE, w - 1);
    const b = catchRules(INFINITE, w);
    if (b.rateNow < a.rateNow - 1e-9 || b.fall < a.fall - 1e-9 || b.bin > a.bin + 1e-9) ramps = false;
  }
  ok(ramps && catchRules(INFINITE, 30).rateNow > CATCH_MODES.nightmare.rate && catchRules(INFINITE, 30).fake === CATCH_MODES.nightmare.fake, 'Catch Infinite: every wave is at least as hard as the last, and it goes on past Nightmare (fakes too)');
  // Fair waves: each part in reach of the one before; hazards off the way.
  let fair = true;
  let why = '';
  for (const mode of [...DIFFS, INFINITE])
    for (const seed of [1, 2, 3])
      for (let wave = 0; wave < (mode === INFINITE ? 14 : CATCH_WAVES); wave++) {
        const Rr = catchRules(mode, wave);
        const q = planOf(seed, mode, wave);
        const parts = q.filter((it) => !it.hazard).sort((a, b) => a.land - b.land);
        let px = Ca.W / 2;
        let pl = 0;
        for (const it of parts) {
          if (Math.abs(it.x - px) > Rr.pet * 0.7 * (it.land - pl) + Rr.bin * 0.6 + 1e-6) {
            fair = false;
            why = `${mode} wave ${wave}: a part out of reach`;
          }
          px = it.x;
          pl = it.land;
        }
        for (const h of q.filter((it) => it.hazard))
          for (const p of parts)
            if (Math.abs(p.land - h.land) < 0.8 && Math.abs(p.x - h.x) < Rr.bin + Ca.ITEM_R + 4 - 1e-6) {
              fair = false;
              why = `${mode} wave ${wave}: a hazard on a part`;
            }
      }
  ok(fair, `Catch: every wave is fair ${why}`);
  // The plan doesn't depend on how you play: wave 4 after playing waves 1-3.
  const a = Ca.newCatch({ seed: 11, mode: 'hard' });
  let seen = null;
  for (let i = 0; i < 120 * 200 && !seen && a.status === 'go' || (i === 0 && a.status === 'ready'); i++) {
    Ca.step(a, Ca.botInput(a));
    if (a.wave === 3 && !a.gap && a.waveT === 0) seen = a.queue.map((it) => `${it.kind}@${it.x.toFixed(3)},${it.at.toFixed(3)}`).join();
  }
  const planned = planOf(11, 'hard', 3).map((it) => `${it.kind}@${it.x.toFixed(3)},${it.at.toFixed(3)}`).join();
  ok(seen && seen === planned, 'Catch: the same seed drops the same things, however you played the waves before');
}
{
  const play = (mode, seed, input = Ca.botInput, secs = 400) => {
    const g = Ca.newCatch({ seed, mode });
    for (let i = 0; i < 120 * secs && g.status !== 'over' && g.status !== 'won'; i++) Ca.step(g, input(g));
    return g;
  };
  for (const mode of DIFFS) {
    const runs = [1, 2, 3, 4, 5].map((s) => play(mode, s));
    const won = runs.filter((g) => g.status === 'won').length;
    ok(won >= 4, `Catch ${mode}: the autopilot gets through all ${CATCH_WAVES} waves (${won}/5, scores ${runs.map((g) => g.score).join(', ')})`);
    ok(runs.every((g) => g.score <= catchMax(mode, Math.round(g.t * 1000))), `Catch ${mode}: every score fits the server's check`);
  }
  // Misses: nothing at Easy, the streak at Normal, a heart from Harder up.
  const still = (mode, secs) => {
    const g = Ca.newCatch({ seed: 4, mode });
    const seen = { miss: 0, heart: 0, broke: 0, zap: 0 };
    for (let i = 0; i < 120 * secs && g.status === 'go' || (i === 0 && g.status === 'ready'); i++) {
      Ca.step(g, g.status === 'ready' ? { go: true } : {});
      for (const e of g.events) {
        if (e.at !== g.t) continue;
        if (e.type === 'miss') {
          seen.miss++;
          if (e.heart) seen.heart++;
          if (e.broke) seen.broke++;
        }
        if (e.type === 'zap') seen.zap++;
      }
    }
    return { g, seen };
  };
  const e = still('easy', 30);
  ok(e.seen.miss > 3 && !e.seen.heart && !e.seen.broke && e.g.hearts === HEARTS - e.seen.zap, `Catch Easy: a missed part costs nothing (${e.seen.miss} missed, ${e.g.hearts} hearts)`);
  const n = still('normal', 30);
  ok(n.seen.miss > 3 && !n.seen.heart && n.seen.broke === n.seen.miss, `Catch Normal: a missed part breaks the streak, no heart (${n.seen.miss} missed)`);
  const h = still('harder', 60);
  ok(h.seen.heart >= 1 && h.g.status === 'over' && h.g.hearts === 0, `Catch Harder: a missed part costs a heart (${h.seen.heart} of ${h.seen.miss}), and standing still runs out`);
  // Nightmare: fake gold gears fall (a hazard), and catching one costs a heart.
  {
    const kinds = new Set();
    for (const seed of [1, 2, 3]) for (let w = 0; w < CATCH_WAVES; w++) planOf(seed, 'nightmare', w).forEach((it) => kinds.add(it.kind));
    ok(kinds.has('fake') && planOf(1, 'nightmare', 2).filter((it) => it.kind === 'fake').every((it) => it.hazard), 'Catch Nightmare: fake gold gears fall, as hazards');
    const g = Ca.newCatch({ seed: 5, mode: 'nightmare' });
    let zapped = null;
    for (let i = 0; i < 120 * 200 && !zapped && (g.status === 'go' || g.status === 'ready'); i++) {
      const fake = g.items?.find((it) => it.kind === 'fake');
      Ca.step(g, g.status === 'ready' ? { go: true } : fake ? { target: fake.x } : Ca.botInput(g));
      zapped = g.events.find((e) => e.at === g.t && e.type === 'zap' && e.fake) || null;
    }
    ok(!!zapped, 'Catch Nightmare: catching a fake gold gear is a zap (a heart)');
  }
  const inf = [1, 2, 3].map((s) => play(INFINITE, s, Ca.botInput, 900));
  ok(inf.every((g) => g.status === 'over' && g.wave >= 6), `Catch Infinite: the autopilot gets past wave 6, and it ends (${inf.map((g) => `wave ${g.wave + 1}: ${g.score}`).join(', ')})`);
  ok(inf.every((g) => g.score <= catchMax(INFINITE, Math.round(g.t * 1000))), 'Catch Infinite: every score fits the server check');
  const x = play(INFINITE, 77, Ca.botInput, 120);
  const y = play(INFINITE, 77, Ca.botInput, 120);
  ok(x.score === y.score && x.t === y.t && x.wave === y.wave, 'Catch Infinite: the same seed and moves play the same');
}
// The plan for one wave: a game moved to just before it, then one step.
function planOf(seed, mode, wave) {
  const g = Ca.newCatch({ seed, mode });
  g.status = 'go';
  g.wave = wave;
  g.gap = Ca.DT / 2;
  Ca.step(g, {});
  return g.queue.map((it) => ({ ...it }));
}

// ---------- Pet Putt ----------
{
  ok(PUTT_HOLES.length === 18 && PUTT_COUNT === 18 && PUTT_HOLES.every((h, i) => h.id === i + 1), 'Putt: 18 holes, numbered in order');
  ok(new Set(PUTT_HOLES.map((h) => h.name)).size === 18 && PUTT_HOLES.every((h) => h.par >= 2 && h.par <= 5 && h.tip), 'Putt: each hole has its own name, a par of 2 to 5 and a tip');
  // 3.9: par is what a careful player takes (1 or 2 on every hole): par 2.
  ok(PUTT_HOLES.every((h) => h.par === 2) && PUTT_PARS_V1.reduce((a, b) => a + b, 0) === 43, 'Putt: every hole is par 2 now (36, was 43)');
  const [pi, pn] = [PUTT_MODES.impossible, PUTT_MODES.nightmare];
  ok(pn.guide === 0 && pn.cupR <= pi.cupR * 0.9 && pn.capture < pi.capture && pn.mu < pi.mu && pn.move > pi.move && PUTT_HOLES.every((h) => puttLimit(h.par, 'nightmare') === h.par), `Putt Nightmare: no guide, a smaller cup (${pn.cupR} vs ${pi.cupR}), a faster green, faster parts, and par is the most`);
  ok(PUTT_HOLES.every((h) => h.where === 'lab' || h.where === 'field'), 'Putt: every hole is in the lab or at the field');
  const R = DIFFS.map((m) => PUTT_MODES[m]);
  let up = true;
  for (let i = 1; i < R.length; i++) {
    const [a, b] = [R[i - 1], R[i]];
    if (!(b.cupR < a.cupR && b.capture < a.capture && b.mu < a.mu && b.guide < a.guide && b.move > a.move)) up = false;
  }
  ok(up, 'Putt: each difficulty has a smaller cup, a faster green, a shorter guide and faster moving parts');
  ok(DIFFS.every((m, i) => i === 0 || PUTT_HOLES.every((h) => puttLimit(h.par, m) <= puttLimit(h.par, DIFFS[i - 1]))) && PUTT_HOLES.every((h) => puttLimit(h.par, 'impossible') === h.par + 1), 'Putt: fewer strokes allowed at each step up (par + 1 at Impossible)');
  // Every tee and cup is somewhere the ball can be, and the cup can be reached.
  ok(PUTT_HOLES.every((h) => Pu.fieldOf(h).at(h.tee[0], h.tee[1]) < Infinity), 'Putt: every hole can be played from the tee to the cup');
  // Moving parts never pin the ball against a wall: they leave room for it.
  let room = true;
  for (const h of PUTT_HOLES) {
    for (const sp of h.spinners)
      for (const w of h.walls) {
        const d = segDist(sp.x, sp.y, w);
        if (d < sp.len + 2 * BALL_R + 0.4 && d > 0.01) room = false;
      }
    for (const c of h.carts)
      for (const sgn of [-1, 1]) {
        const r = [c.r[0] + sgn * c.dx, c.r[1] + sgn * c.dy, c.r[2] + sgn * c.dx, c.r[3] + sgn * c.dy];
        for (const w of h.walls) {
          const d = rectSegDist(r, w);
          if (d > 0.01 && d < 2 * BALL_R + 0.4) room = false;
        }
        for (const p of h.posts) {
          const d = Math.hypot(Math.max(r[0] - p.x, 0, p.x - r[2]), Math.max(r[1] - p.y, 0, p.y - r[3])) - p.r;
          if (d > 0.01 && d < 2 * BALL_R + 0.4) room = false;
        }
      }
  }
  ok(room, 'Putt: spinners and carts always leave the ball room against the walls');
  // A fixed step: the same putt does the same thing.
  const h9 = PUTT_HOLES[8];
  const a = Pu.trial(Pu.newPutt({ hole: h9, mode: 'normal' }), -1.1, 0.83);
  const b = Pu.trial(Pu.newPutt({ hole: h9, mode: 'normal' }), -1.1, 0.83);
  ok(a.x === b.x && a.y === b.y && a.t === b.t, 'Putt: the same putt rolls the same');
  // Full power every way, from the tee and a few spots: never through a wall, never forever.
  let tunnel = 0;
  let forever = 0;
  let rolls = 0;
  for (const hole of PUTT_HOLES) {
    const field = Pu.fieldOf(hole);
    const spots = [hole.tee];
    const r = rng(hole.id);
    while (spots.length < 4) {
      const x = r() * 100;
      const y = r() * 150;
      const i = Math.floor(y) * 100 + Math.floor(x);
      if (field.free[i]) spots.push([Math.floor(x) + 0.5, Math.floor(y) + 0.5]);
    }
    for (const [sx, sy] of spots)
      for (let d = 0; d < 360; d += 10) {
        const g = Pu.newPutt({ hole, mode: 'impossible' });
        g.ball.x = sx;
        g.ball.y = sy;
        g.t = g.lock + d * 0.01;
        Pu.putt(g, (d * Math.PI) / 180, 1);
        rolls++;
        let steps = 0;
        while (g.status === 'roll' && steps < Pu.ROLL_MAX / Pu.DT + 10) {
          Pu.step(g);
          steps++;
          if (steps % 2 === 0 && !inside(hole, g.ball.x, g.ball.y)) {
            tunnel++;
            break;
          }
        }
        if (g.status === 'roll' || g.rollT >= Pu.ROLL_MAX - 0.01) forever++;
      }
  }
  ok(!tunnel, `Putt: ${rolls} full-power putts never leave the hole or go into a block (${tunnel} did)`);
  ok(!forever, `Putt: every one of them comes to rest well within ${Pu.ROLL_MAX}s (${forever} didn't)`);
}
// Sinks a hole with the solver; returns the strokes (or 99).
function solve(hole, mode, { careful = false, k = 0, spare } = {}) {
  const g = Pu.newPutt({ hole, mode, k, spare });
  g.t = g.lock;
  while (g.status === 'aim') {
    const s = Pu.planShot(g, { careful });
    g.t += s.wait;
    Pu.putt(g, s.angle, s.power);
    while (g.status === 'roll') Pu.step(g);
  }
  return { strokes: g.status === 'sunk' ? g.strokes : 99, limit: g.limit };
}
if (!QUICK) {
  const t0 = Date.now();
  for (const mode of DIFFS) {
    const res = PUTT_HOLES.map((h) => [h, solve(h, mode)]);
    const badOnes = res.filter(([h, r]) => r.strokes > h.par + 2 || r.strokes > r.limit);
    ok(!badOnes.length, `Putt ${mode}: the solver sinks every hole within par + 2 and the limit (${res.map(([h, r]) => r.strokes).join(' ')}${badOnes.length ? `; not: ${badOnes.map(([h]) => h.id).join(', ')}` : ''})`);
    if (mode === 'nightmare') ok(res.every(([h, r]) => r.strokes <= h.par), `Putt nightmare: the exact solver sinks every hole in par or better (${res.map(([, r]) => r.strokes).join(' ')})`);
  }
  for (const mode of ['normal', 'impossible']) {
    const res = PUTT_HOLES.map((h) => [h, solve(h, mode, { careful: true })]);
    const badOnes = res.filter(([h, r]) => r.strokes > h.par + 2 || r.strokes > r.limit);
    ok(!badOnes.length, `Putt ${mode}: a careful solver (any putt off by 1.5° or 4% power still works) sinks every hole within par + 2 (${res.map(([h, r]) => r.strokes).join(' ')})`);
    const total = res.reduce((n, [, r]) => n + r.strokes, 0);
    const par = PUTT_HOLES.reduce((n, h) => n + h.par, 0);
    ok(res.every(([h, r]) => r.strokes <= h.par) && par - total <= 12, `Putt ${mode}: par is a real target: the careful solver makes par on every hole, but beats it by only ${par - total} (12 at most)`);
    console.log(`  (careful at ${mode}: ${total} strokes for a par of ${par})`);
  }
  console.log(`  (Putt solver runs: ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
{
  // Infinite: holes from a seed.
  const A = buildPuttInf(1234, 5);
  const B = buildPuttInf(1234, 5);
  const C = buildPuttInf(1235, 5);
  ok(JSON.stringify(A) === JSON.stringify(B), 'Putt Infinite: the same seed and hole make the same hole');
  ok(JSON.stringify(A.walls) !== JSON.stringify(C.walls) || JSON.stringify(A.cup) !== JSON.stringify(C.cup), 'Putt Infinite: another seed, another hole');
  let ramps = true;
  for (let k = 1; k < 30; k++) {
    const a = puttRules(INFINITE, k - 1);
    const b = puttRules(INFINITE, k);
    if (b.cupR > a.cupR + 1e-9 || b.guide > a.guide + 1e-9 || b.mu > a.mu + 1e-9 || b.move < a.move - 1e-9) ramps = false;
  }
  ok(ramps && puttRules(INFINITE, 0).cupR === PUTT_MODES.easy.cupR && puttRules(INFINITE, 40).cupR < PUTT_MODES.nightmare.cupR && puttRules(INFINITE, 40).guide === 0, 'Putt Infinite: starts at Easy and gets harder every hole, on past Nightmare');
  const things = (k) => [0, 1, 2, 3, 4, 5, 6, 7].map((s) => buildPuttInf(s + 1, k)).reduce((n, h) => n + h.posts.length + h.zones.length + h.carts.length + h.spinners.length, 0);
  ok(things(20) > things(0), `Putt Infinite: more in the way further on (${things(0)} → ${things(20)} over 8 courses)`);
  ok(spareAfter(PUTT_INF_SPARE, 3, 2) === PUTT_INF_SPARE + 1 && spareAfter(PUTT_INF_SPARE, 3, 5) === PUTT_INF_SPARE - 2 && puttLimit(3, INFINITE, 2) === 5, 'Putt Infinite: a birdie adds a spare stroke, a bogey takes one, a hole can take par + spare');
  let played = 0;
  let sunk = 0;
  let inside2 = true;
  const seeds = QUICK ? [1] : [1, 2, 3];
  for (const seed of seeds)
    for (let k = 0; k < (QUICK ? 4 : 16); k += QUICK ? 1 : 3) {
      const h = buildPuttInf(seed, k);
      if (Pu.fieldOf(h).at(h.tee[0], h.tee[1]) === Infinity) inside2 = false;
      const r = solve(h, INFINITE, { k, spare: 3 });
      played++;
      if (r.strokes <= h.par + 2) sunk++;
    }
  ok(inside2, 'Putt Infinite: every hole can be played from the tee to the cup');
  ok(sunk === played, `Putt Infinite: the solver sinks every sampled hole within par + 2 (${sunk}/${played})`);
}

// ---------- scores ----------
{
  const ms = 60000;
  for (const g of ['stack', 'catch']) {
    for (const mode of MODES) {
      const max = g === 'stack' ? stackMax(ms) : catchMax(mode, ms);
      const r = S.cleanScore({ game: g, mode, value: 10, ms, ...(mode === INFINITE && g === 'catch' ? { seed: 5 } : {}) });
      ok(!bad(r) && r.value === 10 && r.ms === ms && r.mode === mode, `cleanScore ${g} ${mode}: a fair score`);
      ok(bad(S.cleanScore({ game: g, mode, value: max + 1, ms, seed: 5 })), `cleanScore ${g} ${mode}: more than a minute allows is out`);
      ok(bad(S.cleanScore({ game: g, mode, value: 10, seed: 5 })) && bad(S.cleanScore({ game: g, mode, value: 10, ms: 500, seed: 5 })), `cleanScore ${g} ${mode}: no time, or under a second, is out`);
    }
    ok(bad(S.cleanScore({ game: g, mode: INFINITE, value: 10, ms, seed: 0 })) === (g === 'catch'), `cleanScore ${g} Infinite: ${g === 'catch' ? 'needs its seed' : 'no seed needed'}`);
  }
  ok(stackMax(60000) < 200 && stackMax(60000) >= 60 / STACK_SEC, `Stack: a minute allows ${stackMax(60000)} parts`);
  ok(catchMax('easy', 60000) < catchMax('impossible', 60000) && catchMax('normal', 9e6) === catchMax('normal', 120000), 'Catch: the cap grows with the difficulty, and a difficulty’s run is only so long');
  for (const mode of DIFFS)
    for (const h of [1, 9, 18]) {
      const lim = S.cleanScore({ game: 'putt', mode, level: h, value: puttLimit(PUTT_HOLES[h - 1].par, mode) });
      ok(!bad(lim) && lim.level === h, `cleanScore putt ${mode} hole ${h}: the most strokes allowed is fine`);
      ok(bad(S.cleanScore({ game: 'putt', mode, level: h, value: puttLimit(PUTT_HOLES[h - 1].par, mode) + 1 })) && bad(S.cleanScore({ game: 'putt', mode, level: h, value: 0 })), `cleanScore putt ${mode} hole ${h}: more than the limit, or 0, is out`);
    }
  ok(bad(S.cleanScore({ game: 'putt', level: 19, value: 3 })) && bad(S.cleanScore({ game: 'putt', level: 0, value: 3 })) && bad(S.cleanScore({ game: 'putt', value: 3 })), 'cleanScore putt: holes 1 to 18 only');
  ok(!bad(S.cleanScore({ game: 'putt', mode: INFINITE, value: 5, ms: 60000, seed: 9 })) && bad(S.cleanScore({ game: 'putt', mode: INFINITE, value: puttInfMax(60000) + 1, ms: 60000, seed: 9 })) && bad(S.cleanScore({ game: 'putt', mode: INFINITE, value: 5, ms: 60000 })), 'cleanScore putt Infinite: holes within the time, with the course seed');
  const junk = [null, undefined, '5', 5.5, -1, NaN, Infinity, 1e20, [], {}, true];
  let safe = true;
  for (const g of NEW)
    for (const mode of [...MODES, 'nope', 5, null])
      for (const v of junk)
        for (const extra of [{}, { ms: v }, { level: v }, { seed: v }, { ms: 60000, level: 3, seed: v }]) {
          let r;
          try {
            r = S.cleanScore({ game: g, mode, value: v, ...extra });
          } catch {
            safe = false;
          }
          if (r && !r.note && !(Number.isInteger(r.value) && r.value > 0)) safe = false;
        }
  ok(safe, 'cleanScore: junk never throws and never gets through');
  ok(bad(S.cleanScore({ game: 'golf', value: 3 })), 'cleanScore: an unknown game is out');
}
{
  const me = 'Asher Mosseri';
  const at = (doc, score) => S.scoreAfter(doc, S.cleanScore(score), { me, now: 1000 });
  let r = at(null, { game: 'stack', mode: 'hard', value: 12, ms: 30000 });
  ok(r.better && r.doc.stack.hard.best === 12 && r.doc.stack.hard.ms === 30000, 'Stack: a first best');
  const old = { person: me, hop: { best: 5, at: 1 }, rally: { 1: { ms: 9000, at: 1 } }, jam: { 11: { score: 600, at: 1, v: 3 } }, inf: { hop: { best: 4, ms: 9000, at: 1 } } };
  r = at(old, { game: 'catch', mode: 'normal', value: 900, ms: 60000 });
  ok(r.better && r.doc.hop.best === 5 && r.doc.rally['1'].ms === 9000 && r.doc.jam['11'].score === 600 && r.doc.inf.hop.best === 4 && r.doc.catch.normal.best === 900, 'Scores: a new game’s best keeps everything else');
  const r2 = at(r.doc, { game: 'catch', mode: 'normal', value: 800, ms: 60000 });
  ok(!r2.better && r2.doc.catch.normal.best === 900, 'Catch: a lower score isn’t a best');
  const r3 = at(r2.doc, { game: 'stack', mode: 'easy', value: 3, ms: 9000 });
  ok(r3.doc.catch.normal.best === 900 && r3.doc.stack.easy.best === 3, 'Scores: each game keeps its own bests');
  // Putt: holes in order; a harder clear opens the easier ones; fewer strokes is better.
  ok(bad(at(null, { game: 'putt', mode: 'normal', level: 2, value: 3 })), 'Putt: hole 2 needs hole 1 first');
  let p = at(null, { game: 'putt', mode: 'hard', level: 1, value: 3 });
  ok(p.better && !bad(at(p.doc, { game: 'putt', mode: 'normal', level: 2, value: 2 })), 'Putt: hole 1 at Hard opens hole 2 at Normal');
  ok(bad(at(p.doc, { game: 'putt', mode: 'harder', level: 2, value: 2 })), 'Putt: …but not at Harder');
  p = at(p.doc, { game: 'putt', mode: 'hard', level: 1, value: 2 });
  ok(p.better && p.doc.putt.hard['1'].s === 2, 'Putt: fewer strokes is a new best');
  ok(!at(p.doc, { game: 'putt', mode: 'hard', level: 1, value: 4 }).better, 'Putt: more strokes is not');
  p = at(p.doc, { game: 'putt', mode: INFINITE, value: 6, ms: 90000, seed: 4 });
  ok(p.doc.inf.putt.best === 6 && p.doc.inf.putt.seed === 4 && p.doc.putt.hard['1'].s === 2, 'Putt Infinite: its own best, with the course');
  // mergeBests: a phone's record and the server's.
  const m = S.mergeBests(
    { stack: { hard: { best: 14, ms: 30000 }, nope: { best: 9, ms: 1 } }, catch: { easy: { best: 50 } }, putt: { normal: { 1: 3, 2: 2, 40: 1, 3: 99 } } },
    { stack: { hard: { best: 12, ms: 20000, at: 1 } }, catch: { easy: { best: 70, ms: 9000, at: 1 } }, putt: { normal: { 1: { s: 2, at: 1 } } }, inf: { catch: { best: 300, ms: 20000, seed: 3 } } },
  );
  ok(m.stack.hard.best === 14 && !m.stack.nope && m.catch.easy.best === 70 && m.putt.normal['1'] === 2 && m.putt.normal['2'] === 2 && !m.putt.normal['40'] && !m.putt.normal['3'] && m.inf.catch.best === 300, 'mergeBests: the best of both, and nothing out of range');
  ok(S.puttCleared(m.putt.normal) === 2 && S.bestsAt(m, 'stack', 'hard').best === 14 && S.bestsAt(m, 'catch', 'harder') === null, 'mergeBests: holes in a row, bests at a difficulty');
  // 3.9's par 2: a best made under the old par (6 on hole 7 at Hard, its old
  // limit) still counts, and keeps the holes after it open; a new 6 is out.
  {
    const kept = S.mergeBests({ putt: { hard: { 7: 6, 8: 7 }, nightmare: { 1: 2, 2: 3 } } });
    ok(kept.putt.hard['7'] === 6 && kept.putt.hard['8'] === undefined, 'Putt: a best from before the par change still counts (within its old limit)');
    ok(bad(S.cleanScore({ game: 'putt', mode: 'hard', level: 7, value: 6 })) && !bad(S.cleanScore({ game: 'putt', mode: 'hard', level: 7, value: 5 })), 'Putt: a new score keeps to the new limit');
    ok(kept.putt.nightmare['1'] === 2 && kept.putt.nightmare['2'] === undefined, 'Putt Nightmare: par is the most');
  }
  let threw = false;
  try {
    S.mergeBests({ stack: 5, catch: { easy: null }, putt: { normal: null, hard: 'x', easy: { 1: { s: 'a' } } } });
  } catch {
    threw = true;
  }
  ok(!threw, 'mergeBests: junk never crashes');
  // Boards.
  const docs = [
    { person: 'A', stack: { normal: { best: 20, ms: 40000, at: 5 } }, putt: { normal: { 1: { s: 2, at: 1 }, 2: { s: 3, at: 2 } } }, inf: { putt: { best: 4, ms: 50000, at: 1 } } },
    { person: 'B', stack: { normal: { best: 25, ms: 50000, at: 6 }, hard: { best: 9, ms: 30000, at: 6 } }, putt: { normal: { 1: { s: 3, at: 1 }, 2: { s: 3, at: 2 }, 4: { s: 1, at: 3 } } } },
    { person: 'C', catch: { normal: { best: 700, ms: 60000, at: 1 } }, putt: { normal: { 1: { s: 2, at: 1 }, 2: { s: 2, at: 2 } } }, inf: { putt: { best: 7, ms: 80000, at: 1 } } },
    { person: 'D', stack: { nightmare: { best: 11, ms: 30000, at: 7 } }, catch: { nightmare: { best: 900, ms: 60000, at: 7 } }, putt: { nightmare: { 1: { s: 1, at: 1 }, 2: { s: 2, at: 2 } } } },
  ];
  ok(S.boardOf(docs, 'stack', { mode: 'nightmare' }).map((r) => `${r.name}${r.best}`).join() === 'D11' && S.boardOf(docs, 'catch', { mode: 'nightmare' }).map((r) => r.name).join() === 'D', 'Board: Stack and Catch Nightmare, their own boards');
  ok(S.boardOf(docs, 'putt', { mode: 'nightmare' }).map((r) => `${r.name}${r.cleared}:${r.total}`).join() === 'D2:3' && !S.boardOf(docs, 'putt', { mode: 'normal' }).some((r) => r.name === 'D'), 'Board: Putt Nightmare, its own board');
  const sb = S.boardOf(docs, 'stack', { mode: 'normal' });
  ok(sb.map((r) => r.name).join() === 'B,A' && sb[0].best === 25, 'Board: Stack, highest first');
  ok(S.boardOf(docs, 'stack', { mode: 'hard' }).map((r) => r.name).join() === 'B', 'Board: Stack, per difficulty');
  ok(S.boardOf(docs, 'catch', { mode: 'normal' }).map((r) => r.name).join() === 'C', 'Board: Catch');
  const pb = S.boardOf(docs, 'putt', { mode: 'normal' });
  ok(pb.map((r) => `${r.name}${r.cleared}:${r.total}`).join() === 'C2:4,A2:5,B2:6', `Board: Putt, holes in a row then fewest strokes (${pb.map((r) => `${r.name}${r.cleared}:${r.total}`).join()})`);
  ok(S.boardOf(docs, 'putt', { mode: INFINITE }).map((r) => r.name).join() === 'C,A', 'Board: Putt Infinite, most holes first');
}

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);

function segDist(x, y, w) {
  const dx = w[2] - w[0];
  const dy = w[3] - w[1];
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((x - w[0]) * dx + (y - w[1]) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - w[0] - dx * t, y - w[1] - dy * t);
}
// How close a rectangle comes to a line (0: touching or crossing).
function rectSegDist(r, w) {
  let best = Infinity;
  for (let i = 0; i <= 200; i++) {
    const x = w[0] + ((w[2] - w[0]) * i) / 200;
    const y = w[1] + ((w[3] - w[1]) * i) / 200;
    best = Math.min(best, Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3])));
  }
  return best;
}
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// The ball's middle is on the floor and not in a block (and not through a wall).
function inside(hole, x, y) {
  if (!hole.floor.some((p) => inPoly(x, y, p))) return false;
  if (hole.blocks.some((p) => inPoly(x, y, p))) return false;
  return hole.walls.every((w) => segDist(x, y, w) > BALL_R * 0.5);
}
