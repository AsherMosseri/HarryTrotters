// The pet games' difficulties and Infinite (3.5):
// - Modes: seven difficulties in a fixed order (Pet Jam's level numbers use
//   it; 3.9's Nightmare is added at the end, so the others keep their
//   numbers) plus Infinite, with a line for each in Hop and Rally.
// - Pet Hop: each difficulty is faster, narrower and heavier than the one
//   before; moving towers from Harder up, every one at Impossible; a careful
//   autopilot still passes gaps at every difficulty (so Impossible can be
//   beaten); Nightmare (3.9) adds gusts and out-of-step towers, and an exact
//   planner (every tap or not, replayed through the real game) still gets
//   through 40 gaps; Infinite starts at Easy and ramps on into Nightmare;
//   the same seed plays the same.
// - Pet Rally physics: a fixed step plays the same whatever the frame size;
//   nothing tunnels or blows up at high speed; the pet falls out on a hard
//   landing and stays in on gentle driving (and with Easy's seat belt);
//   higher difficulties lose the pet more easily.
// - Pet Rally levels: 20 named levels, the first 10 the same as before,
//   the new ones with the new pieces; every level is finished at every
//   difficulty by a scripted driver (it switches between a few driving
//   styles, looking ahead, when one isn't enough: Impossible needs a
//   near-perfect run), never faster than the server allows.
// - Infinite Rally: the same seed lays the same track however it's laid,
//   another seed a different one, it gets harder further on, and a scripted
//   driver gets a good way along.
// - Scores (shared/petgames.js): cleanScore for every game, difficulty and
//   Infinite; bests per difficulty; old bests read as Normal; levels open
//   in order per difficulty (a harder clear opens the easier ones); boards
//   per difficulty and for Infinite.
// Run: node scripts/test-pet-modes.mjs
import * as Hop from '../src/petgames/hop.js';
import * as Rally from '../src/petgames/rally.js';
import { CLASSIC_COUNT, INF_TIER, RALLY_COUNT, RALLY_LENGTHS, RALLY_LEVELS, RALLY_MODES, buildInfinite, buildLevel, extendLevel, groundAt } from '../functions/shared/petRally.js';
import { DIFFS, INFINITE, MODES, MODE_LINES, diffIndex, modeLine, modeOr } from '../functions/shared/petModes.js';
import * as S from '../functions/shared/petgames.js';

let failures = 0;
let passes = 0;
function ok(cond, label) {
  if (cond) passes++;
  else {
    failures++;
    console.log('FAIL', label);
  }
}
const bad = (x) => !!x?.note;

// ---------- modes ----------
ok(DIFFS.join() === 'easy,normal,hard,harder,wayharder,impossible,nightmare' && MODES.length === 8 && MODES[7] === INFINITE, 'Modes: seven difficulties in order, then Infinite');
ok(diffIndex('impossible') === 5 && diffIndex('nightmare') === 6, 'Modes: Nightmare is added at the end (the others keep their numbers)');
ok(diffIndex('easy') === 0 && diffIndex('normal') === 1 && diffIndex('hard') === 2, 'Modes: Easy, Normal, Hard keep Pet Jam’s numbers');
ok(MODES.every((m) => modeLine('hop', m) && modeLine('rally', m) && modeLine('jam', m)), 'Modes: every mode has a line for each game');
ok(/beaten/.test(MODE_LINES.hop.impossible) && /beaten/.test(MODE_LINES.rally.impossible), 'Modes: Impossible says it can be beaten');
ok(modeOr('nope') === 'normal' && modeOr('harder') === 'harder', 'Modes: anything unknown reads as Normal');

// ---------- Pet Hop ----------
{
  const R = DIFFS.map((m) => Hop.HOP_MODES[m]);
  let up = true;
  for (let i = 1; i < R.length; i++) {
    const [a, b] = [R[i - 1], R[i]];
    if (!(b.speed > a.speed && b.speedMax >= a.speedMax && b.gap < a.gap && b.gapMin < a.gapMin && b.g > a.g && b.spacing <= a.spacing && b.move >= a.move)) up = false;
  }
  ok(up, 'Hop: each difficulty is faster, narrower and heavier than the one before');
  ok(Hop.HOP_MODES.normal.speed === Hop.HOP.speed && Hop.HOP_MODES.normal.gap === Hop.HOP.gap && Hop.HOP_MODES.normal.g === Hop.HOP.g, 'Hop: Normal is the classic game');
  ok(!Hop.HOP_MODES.hard.move && Hop.HOP_MODES.harder.move > 0 && Hop.HOP_MODES.impossible.moving === 1, 'Hop: moving towers from Harder, every tower at Impossible');
  // A gap always fits the pet with room to spare, even a moving one at its tightest.
  const pet = Hop.HOP.r * 2;
  ok(DIFFS.every((m) => Hop.HOP_MODES[m].gapMin > pet * 2.3), 'Hop: the smallest gap is still more than twice the pet');
  const i0 = Hop.hopRules('infinite', 0);
  const i5 = Hop.hopRules('infinite', Hop.INF_STEP * 5);
  const i6 = Hop.hopRules('infinite', Hop.INF_STEP * 6);
  const i9 = Hop.hopRules('infinite', 999);
  ok(i0.speedNow === Hop.HOP_MODES.easy.speed && i0.gapNow === Hop.HOP_MODES.easy.gap, 'Hop Infinite: starts at Easy');
  ok(i5.speedNow === Hop.HOP_MODES.impossible.speed && Math.abs(i5.gapNow - Hop.HOP_MODES.impossible.gap) < 1e-9, 'Hop Infinite: reaches Impossible');
  ok(i6.speedNow === Hop.HOP_MODES.nightmare.speed && Math.abs(i6.gapNow - Hop.HOP_MODES.nightmare.gap) < 1e-9 && i6.gust === Hop.HOP_MODES.nightmare.gust, 'Hop Infinite: then Nightmare, gusts and all');
  ok(i9.speedNow === Hop.HOP_MODES.nightmare.speedMax && i9.gapNow === Hop.HOP_MODES.nightmare.gapMin, 'Hop Infinite: then past it, and no further');
  const [hi, hn] = [Hop.HOP_MODES.impossible, Hop.HOP_MODES.nightmare];
  ok(hn.speed >= hi.speed * 1.3 && hn.gap < hi.gap && hn.gapMin < hi.gapMin && hn.move > hi.move && hn.moveHz > hi.moveHz && hn.gust > 0 && hn.opp === 1 && !hi.gust && !hi.opp, `Hop Nightmare: a lot faster (${hn.speed} vs ${hi.speed}), narrower, faster towers out of step, and gusts`);
  ok(DIFFS.every((m) => m === 'nightmare' || !Hop.HOP_MODES[m].gust), 'Hop: only Nightmare has wind');
  let ramps = true;
  for (let s = 1; s < 100; s++) if (Hop.hopRules('infinite', s).speedNow < Hop.hopRules('infinite', s - 1).speedNow || Hop.hopRules('infinite', s).gapNow > Hop.hopRules('infinite', s - 1).gapNow + 1e-9) ramps = false;
  ok(ramps, 'Hop Infinite: never gets easier as the score goes up');
}
{
  const play = (mode, seed, width, smart) => {
    const g = Hop.newHop({ width, seed, mode });
    for (let i = 0; i < 120 * 240 && g.status !== 'over' && g.score < 60; i++) Hop.step(g, smart ? i % Hop.EVERY === 0 && Hop.smartFlap(g) : Hop.botFlap(g) && i % 6 === 0);
    return g;
  };
  const avg = {};
  for (const mode of [...DIFFS, INFINITE]) {
    const smart = [];
    const simple = [];
    let fair = true;
    for (const [seed, width] of [
      [1, 60],
      [2, 100],
      [3, 160],
    ]) {
      const g = play(mode, seed, width, true);
      smart.push(g.score);
      simple.push(play(mode, seed, width, false).score);
      const R = Hop.hopRules(mode, 0);
      for (const t of g.towers) if (t.top < Hop.HOP.margin - 1e-6 || t.bottom > Hop.GROUND - Hop.HOP.margin + 1e-6 || (!t.amp && mode !== INFINITE && R.move && R.moving === 1)) fair = false;
    }
    avg[mode] = simple.reduce((a, b) => a + b, 0) / simple.length;
    const need = mode === 'nightmare' ? 5 : mode === 'impossible' ? 8 : mode === 'wayharder' ? 10 : 20;
    ok(Math.min(...smart) >= need, `Hop ${mode}: a careful player passes ${need}+ gaps (${smart.join(', ')})`);
    ok(fair, `Hop ${mode}: every gap stays clear of the top and the ground`);
  }
  ok(avg.easy > avg.normal && avg.normal > avg.hard && avg.hard > avg.impossible && avg.nightmare <= 2, `Hop: a simple player does worse at each step up (${DIFFS.map((m) => avg[m].toFixed(1)).join(', ')})`);
  // Nightmare can be beaten: an exact planner (tapping at most every 3
  // steps, 40 a second) finds a way through 40 gaps, replayed in the game.
  for (const [seed, width] of [
    [1, 60],
    [3, 160],
    [5, 80],
  ]) {
    const r = planHop('nightmare', seed, width, 40, Hop.EVERY);
    ok(r.ok, `Hop nightmare: an exact planner gets through 40 gaps (seed ${seed}, width ${width}: ${r.score} gaps, ${r.taps} taps)`);
  }
  const a = Hop.newHop({ width: 80, seed: 42, mode: 'impossible' });
  const b = Hop.newHop({ width: 80, seed: 42, mode: 'impossible' });
  for (let i = 0; i < 4000; i++) {
    const f = i % Hop.EVERY === 0 && Hop.smartFlap(a);
    Hop.step(a, f);
    Hop.step(b, f);
  }
  ok(a.score === b.score && a.y === b.y && a.towers.length === b.towers.length && a.towers.every((t, i) => t.top === b.towers[i].top), 'Hop: the same seed and taps play the same, moving towers too');
}

// An exact Hop planner: the towers don't depend on the pet, so a ghost run
// records them, then every tap or no tap is tried at each step (states
// merged on a fine grid), and the taps it finds are replayed in the game.
function planHop(mode, seed, width, gaps, every = 1) {
  const { DT, GROUND, HOP } = Hop;
  const ghost = Hop.newHop({ width, seed, mode });
  Hop.step(ghost, true);
  const [y0, vy0] = [ghost.y, ghost.vy];
  const frames = [];
  while (ghost.score < gaps && frames.length < 120 * 300) {
    const R = Hop.hopRules(ghost.mode, ghost.score);
    const near = ghost.towers.find((t) => Math.abs(t.x - ghost.x) < HOP.towerW / 2 + HOP.r + 2);
    ghost.y = near ? (near.top + near.bottom) / 2 : 44;
    ghost.vy = 0;
    const f = { g: R.g, flap: R.flap, fall: R.fall, wind: Hop.windAt(ghost, ghost.t + DT, R) };
    Hop.step(ghost, false);
    if (ghost.status === 'over') return { ok: false, score: -1, taps: 0 };
    f.towers = ghost.towers.filter((t) => Math.abs(t.x - ghost.x) < HOP.towerW / 2 + HOP.r + 1).map((t) => [t.x - HOP.towerW / 2, t.x + HOP.towerW / 2, t.top, t.bottom]);
    frames.push(f);
  }
  const px = ghost.x;
  const box = (cy, nx, a, b) => {
    const ny = Math.max(a, Math.min(cy, b));
    return (px - nx) ** 2 + (cy - ny) ** 2 < HOP.r * HOP.r;
  };
  const hit = (y, f) => y >= GROUND - HOP.r || f.towers.some(([x0, x1, top, bot]) => box(y, Math.max(x0, Math.min(px, x1)), -50, top) || box(y, Math.max(x0, Math.min(px, x1)), bot, GROUND + 50));
  const layers = [[{ y: y0, vy: vy0, p: -1, tap: 0 }]];
  for (let k = 0; k < frames.length; k++) {
    const f = frames[k];
    const seen = new Set();
    const next = [];
    layers[k].forEach((s, i) => {
      for (const tap of k % every === 0 ? [0, 1] : [0]) {
        let vy = Math.min(f.fall, (tap ? f.flap : s.vy) + (f.g + f.wind) * DT);
        let y = s.y + vy * DT;
        if (y < HOP.r) [y, vy] = [HOP.r, Math.max(0, vy)];
        const key = Math.round(y * 20) * 100000 + Math.round(vy * 2);
        if (hit(y, f) || seen.has(key)) continue;
        seen.add(key);
        next.push({ y, vy, p: i, tap });
      }
    });
    if (!next.length) return { ok: false, score: 0, taps: 0 };
    layers.push(next);
  }
  const taps = [];
  for (let k = layers.length - 1, i = 0; k > 0; i = layers[k][i].p, k--) taps.push(layers[k][i].tap);
  taps.reverse();
  const g = Hop.newHop({ width, seed, mode });
  Hop.step(g, true);
  for (const tap of taps) if (g.status !== 'over') Hop.step(g, !!tap);
  return { ok: g.status !== 'over' && g.score >= gaps, score: g.score, taps: taps.filter(Boolean).length };
}

// ---------- Pet Rally: physics ----------
const lv1 = buildLevel(1);
const live = (c) => c.status === 'go' || c.status === 'ready';
const finite = (c) => [c.x, c.y, c.a, c.vx, c.vy, c.w, c.pet.x, c.pet.y, ...c.wheels.flatMap((w) => [w.x, w.y, w.vx, w.vy])].every(Number.isFinite);
// Puts a car (and its wheels and pet) at height h above where it is, at angle a.
function lift(car, h, a = 0) {
  car.status = 'go';
  car.y += h;
  car.a = a;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const at = ([lx, ly]) => [car.x + lx * c - ly * s, car.y + lx * s + ly * c];
  [car.pet.x, car.pet.y] = at(Rally.CAR.pet.seat);
  car.wheels.forEach((w, i) => ([w.x, w.y] = at(Rally.CAR.anchors[i])));
  return car;
}
{
  // Fixed step: the same inputs give the same run, however the frames fall.
  const inputs = (i) => ({ gas: i % 400 < 330, brake: i % 400 >= 360 });
  const a = Rally.newCar(lv1);
  const b = Rally.newCar(lv1);
  for (let i = 0; i < 2400; i++) Rally.step(a, lv1, inputs(i));
  // b: driven from 60 fps frames of different lengths, through an accumulator.
  let acc = 0;
  let i = 0;
  const frames = [1 / 60, 1 / 30, 1 / 144, 1 / 60, 1 / 50];
  for (let f = 0; i < 2400; f++) {
    acc += frames[f % frames.length];
    while (acc >= Rally.DT && i < 2400) {
      Rally.step(b, lv1, inputs(i++));
      acc -= Rally.DT;
    }
  }
  ok(a.x === b.x && a.y === b.y && a.a === b.a && a.pet.x === b.pet.x && a.t === b.t, `Rally: a fixed step plays the same at any frame rate (x ${a.x.toFixed(4)} = ${b.x.toFixed(4)})`);
}
{
  // A drop from 25 m: it lands, nothing goes through the ground or blows up.
  for (const mode of ['easy', 'normal', 'impossible']) {
    const car = lift(Rally.newCar(lv1, mode), 25);
    car.vy = -12;
    car.wheels.forEach((w) => (w.vy = -12));
    car.pet.vy = -12;
    let deepest = -Infinity;
    let fastest = 0;
    for (let i = 0; i < 240 * 4 && live(car); i++) {
      Rally.step(car, lv1, {});
      for (const w of car.wheels) deepest = Math.max(deepest, groundAt(lv1, w.x) - w.y);
      fastest = Math.max(fastest, Math.hypot(car.vx, car.vy));
    }
    ok(finite(car) && deepest < 0 && car.y > groundAt(lv1, car.x) && fastest < 40, `Rally ${mode}: a 25 m drop lands without going through the ground (deepest wheel ${deepest.toFixed(2)} m, top speed ${fastest.toFixed(1)})`);
  }
  // Flat out at 35 m/s along bumps and into a jump: no tunneling.
  const lv = buildLevel(7);
  const car = Rally.newCar(lv);
  car.status = 'go';
  car.vx = 35;
  car.wheels.forEach((w) => (w.vx = 35));
  car.pet.vx = 35;
  let under = 0;
  for (let i = 0; i < 240 * 6 && live(car); i++) {
    Rally.step(car, lv, { gas: true });
    for (const w of car.wheels) if (!lv.water.some(([a, b]) => w.x > a && w.x < b)) under = Math.max(under, groundAt(lv, w.x) - w.y);
  }
  ok(finite(car) && under < Rally.CAR.wheelR, `Rally: flat out at 35 m/s, no wheel goes through the ground (${under.toFixed(2)} m)`);
}
{
  // The pet: stays in on gentle driving, falls out on a hard landing.
  const gentle = Rally.simulate(lv1, (c) => (c.vx < 5 ? { gas: true } : {}), 60, 'normal');
  ok(gentle.status === 'won' && gentle.car.pet.seated, `Rally: gentle driving keeps the pet in (${gentle.status})`);
  const drop = (mode, h, a = 0, v = 0) => {
    const car = lift(Rally.newCar(lv1, mode), h, a);
    car.vx = car.pet.vx = v;
    car.wheels.forEach((w) => (w.vx = v));
    let maxLift = 0;
    for (let i = 0; i < 240 * 3 && live(car); i++) {
      Rally.step(car, lv1, {});
      maxLift = Math.max(maxLift, car.pet.lift);
    }
    return { status: car.status, seated: car.pet.seated, maxLift };
  };
  for (const h of [1.5, 3, 4]) {
    const flat = drop('normal', h, 0, 8);
    ok(flat.status === 'go' && flat.seated, `Rally Normal: a level landing from ${h} m keeps the pet in (the seat soaks it up)`);
  }
  for (const h of [5, 6, 8]) {
    const flat = drop('normal', h, 0, 8);
    ok(flat.status === 'fell', `Rally Normal: a big level landing (${h} m) throws the pet out (${flat.status})`);
  }
  ok(drop('easy', 8, 0, 8).seated, 'Rally Easy: the seat belt holds the pet in on an 8 m level landing');
  // Level landings: the higher the difficulty, the smaller the drop it takes.
  const level = (mode) => {
    for (let h = 1; h <= 10; h += 0.25) if (drop(mode, h, 0, 8).status === 'fell') return h;
    return 99;
  };
  const lt = DIFFS.map(level);
  console.log('  (a level landing loses the pet from:', DIFFS.map((m, i) => `${m} ${lt[i] === 99 ? 'never' : lt[i] + ' m'}`).join(', '), ')');
  ok(lt[0] === 99 && lt[1] <= 5 && lt[1] > 4 && lt.slice(1).every((h, i) => i === 0 || h <= lt[i]) && lt[5] < lt[1] && lt[2] < lt[1], `Rally: a level landing throws the pet out from about 5 m at Normal, less above (${lt.join(', ')})`);
  // A sharp bump at full speed: it pops the pet out from Way harder up.
  const bump = (mode) => {
    const lv = buildLevel({ id: 99, name: 'Bump', tip: '', pieces: [['flat', 60], ['bumps', 3, 0.5, 1], ['flat', 40]] }, mode);
    return Rally.simulate(lv, () => ({ gas: true }), 30, mode).status;
  };
  ok(bump('normal') === 'won' && bump('easy') === 'won', 'Rally: a sharp bump at full speed keeps the pet in at Normal');
  ok(bump('wayharder') === 'fell' && bump('impossible') === 'fell', `Rally: a sharp bump at full speed pops the pet out at Way harder and Impossible (${bump('wayharder')}, ${bump('impossible')})`);
  // Nightmare (3.9): even a medium bump at full speed pops the pet out.
  const medium = (mode, size) => {
    const lv = buildLevel({ id: 99, name: 'Bump', tip: '', pieces: [['flat', 60], ['bumps', 3, size, 1], ['flat', 40]] }, mode);
    return Rally.simulate(lv, () => ({ gas: true }), 30, mode).status;
  };
  ok(medium('impossible', 0.4) === 'won' && medium('nightmare', 0.4) === 'fell' && medium('nightmare', 0.3) === 'fell', `Rally Nightmare: a medium bump pops the pet out; Impossible keeps it (${medium('impossible', 0.4)}, ${medium('nightmare', 0.4)}, ${medium('nightmare', 0.3)})`);
  {
    const [ri, rn] = [RALLY_MODES.impossible, RALLY_MODES.nightmare];
    ok(rn.grip < ri.grip && rn.rim < ri.rim && rn.wind > ri.wind && rn.hold < ri.hold && rn.crumble < ri.crumble && rn.pistons > ri.pistons && rn.ice < ri.ice && rn.gapScale > ri.gapScale, 'Rally Nightmare: less grip, a looser seat, stronger wind, boards that drop sooner, faster pistons, slicker ice, wider jumps');
  }
  const nose = drop('normal', 4, -0.8, 8);
  ok(nose.status === 'fell', `Rally Normal: a hard landing on the nose (4 m) and the pet falls out (${nose.status})`);
  const tail = drop('normal', 3, 0.8);
  ok(tail.status === 'fell', `Rally Normal: a hard landing on the back (3 m) bounces the pet out (${tail.status})`);
  const belt = drop('easy', 6, 0.8);
  ok(belt.status === 'go' && belt.seated, 'Rally Easy: the seat belt holds the pet in, even landing on the back from 6 m');
  // The higher the difficulty, the smaller the bad landing it takes.
  const threshold = (mode) => {
    for (let h = 0.5; h <= 10; h += 0.25) if (drop(mode, h, 0.8).status === 'fell') return h;
    return 99;
  };
  const th = DIFFS.map(threshold);
  console.log('  (a landing on the back loses the pet from:', DIFFS.map((m, i) => `${m} ${th[i] === 99 ? 'never' : th[i] + ' m'}`).join(', '), ')');
  ok(th[0] === 99 && th.slice(1).every((h, i) => i === 0 || h <= th[i]) && th[5] < th[1], `Rally: harder difficulties lose the pet on smaller bad landings (${DIFFS.map((m, i) => `${m} ${th[i]} m`).join(', ')})`);
  // Upside down: the run ends either way (fell out, or a bump on the head).
  for (const mode of ['normal', 'easy']) {
    const car = lift(Rally.newCar(lv1, mode), 0.7, Math.PI);
    for (let i = 0; i < 240 * 2 && live(car); i++) Rally.step(car, lv1, {});
    ok(car.status === 'fell' || car.status === 'flipped', `Rally ${mode}: landing upside down ends the run (${car.status})`);
  }
  // Once the pet is out: no driving, and after the end the car and the pet
  // play on (the screen shows it tumbling) until beatOver says to show the panel.
  {
    const a = lift(Rally.newCar(lv1, 'normal'), 6);
    a.vx = a.pet.vx = 8;
    a.wheels.forEach((w) => (w.vx = 8));
    while (a.pet.seated && a.t < 3) Rally.step(a, lv1, {});
    const b = Rally.cloneCar(a);
    for (let i = 0; i < 40; i++) {
      Rally.step(a, lv1, { gas: true });
      Rally.step(b, lv1, { brake: true });
    }
    ok(!a.pet.seated && a.x === b.x && a.wheels[0].spin === b.wheels[0].spin, 'Rally: Gas and Brake do nothing once the pet is out');
    while (live(a) && a.t < 6) Rally.step(a, lv1, {});
    ok(a.status === 'fell' && a.pet.ground === a.endT && !Rally.beatOver(a), `Rally: it fell out when it touched the ground, and the panel waits (${a.status})`);
    const reduced = Rally.cloneCar(a);
    a.after = true;
    reduced.after = true;
    const x0 = a.pet.x;
    let n = 0;
    while (!Rally.beatOver(a) && n < 240 * 3) {
      Rally.step(a, lv1, { gas: true });
      n++;
    }
    let r = 0;
    while (!Rally.beatOver(reduced, true) && r < 240 * 3) {
      Rally.step(reduced, lv1, {});
      r++;
    }
    const wait = n * Rally.DT;
    const fromOut = a.t - a.pet.out;
    ok(wait >= 0.3 && wait <= Rally.BEAT.fell + 1e-9 && fromOut <= Rally.BEAT.fell + 0.3 + 1e-9, `Rally: the "fell out" panel shows after the fall plays out (${wait.toFixed(2)} s after it landed, ${fromOut.toFixed(2)} s after it left the seat)`);
    ok(Math.abs(r * Rally.DT - Rally.BEAT.reduced) < 0.01, `Rally: with less motion, a shorter wait (${(r * Rally.DT).toFixed(2)} s)`);
    ok(a.status === 'fell' && a.pet.x !== x0 && finite(a) && groundAt(lv1, a.pet.x) < a.pet.y, 'Rally: after the end the pet tumbles on, and stays above the ground');
    const f = lift(Rally.newCar(lv1, 'normal'), 0.7, Math.PI);
    while (live(f) && f.t < 3) Rally.step(f, lv1, {});
    f.after = true;
    let k = 0;
    while (!Rally.beatOver(f) && k < 240 * 3) {
      Rally.step(f, lv1, {});
      k++;
    }
    ok(f.status !== 'flipped' || Math.abs(k * Rally.DT - Rally.BEAT.flipped) < 0.01, `Rally: "Flipped!" waits a short beat too (${f.status}, ${(k * Rally.DT).toFixed(2)} s)`);
    const w = Rally.newCar(lv1);
    w.status = 'won';
    ok(Rally.beatOver(w), 'Rally: other ends show at once');
  }
  // Higher difficulties: less grip, twitchier.
  const ms = DIFFS.map((m) => RALLY_MODES[m]);
  ok(ms.every((m, i) => i === 0 || (m.grip < ms[i - 1].grip && m.airTilt > ms[i - 1].airTilt && m.ice <= ms[i - 1].ice && m.gapScale > ms[i - 1].gapScale)), 'Rally: each difficulty has less grip, a twitchier car and wider gaps');
  ok(ms[0].belt && ms.slice(1).every((m, i) => !m.belt && (i === 0 || m.rim < ms[i].rim)), 'Rally: Easy has a seat belt; then the seat gets looser');
}

// ---------- Pet Rally: levels ----------
ok(RALLY_COUNT >= 20 && RALLY_LEVELS.every((l, i) => l.id === i + 1 && l.name && l.tip) && new Set(RALLY_LEVELS.map((l) => l.name)).size === RALLY_COUNT, `Rally: ${RALLY_COUNT} levels, each with its own name`);
ok(RALLY_LENGTHS.slice(0, CLASSIC_COUNT).map((x) => x.toFixed(2)).join() === '78.00,118.00,103.60,118.00,84.70,142.00,92.70,155.35,150.55,212.30', 'Rally: the first 10 levels are the same as before (old bests stay fair)');
{
  const NEW = ['seesaw', 'pistons', 'crumble', 'cliff', 'wind', 'on'];
  const used = new Set();
  for (const l of RALLY_LEVELS.slice(CLASSIC_COUNT)) {
    const kinds = l.pieces.map((p) => p[0]).filter((k) => NEW.includes(k));
    kinds.forEach((k) => used.add(k));
    ok(kinds.length > 0, `Rally ${l.id}: uses a new piece (${[...new Set(kinds)].join(', ')})`);
  }
  ok(NEW.every((k) => used.has(k)), 'Rally: every new piece is in some level');
  const lv = buildLevel(13);
  ok(lv.kind.includes('ice') && buildLevel(14).kind.includes('mud') && buildLevel(11).seesaws.length === 2 && buildLevel(16).planks.length > 10 && buildLevel(15).wind.length === 3, 'Rally: ice, mud, seesaws, falling boards and wind are laid');
  const wide = buildLevel(7, 'impossible').water[0];
  const norm = buildLevel(7, 'normal').water[0];
  ok(wide[1] - wide[0] > norm[1] - norm[0], 'Rally: gaps are wider at Impossible');
}

// The scripted driver: the test driver with one driving style, or, when no
// single style gets through, a planner that switches styles every half
// second (looking 3 s ahead, and backing up to try another when every style
// fails). Styles: how slow on pistons and drops, how it lands, how long its run-up is.
const STYLES = [{}, { piston: 2.2, cliff: 3.5, crest: 0.8 }, { piston: 1.5, cliff: 2.5, crest: 0.65 }, { damp: 0.3 }, { damp: 0.1 }, { aim: 0.15 }, { aim: -0.15 }, { aim: 0.25, damp: 0.1 }, { piston: 6, cliff: 8, crest: 1.2 }, { runUp: 40 }];
function roll(car, level, style, n) {
  const c = Rally.cloneCar(car);
  for (let i = 0; i < n && live(c); i++) Rally.step(c, level, Rally.botInput(c, level, style));
  return c;
}
function plan(level, mode, budget = 3000) {
  const SEG = Math.round(0.5 / Rally.DT);
  const LOOK = Math.round(3 / Rally.DT);
  const stack = [{ car: Rally.newCar(level, mode), tried: new Set() }];
  let nodes = 0;
  while (stack.length && nodes < budget) {
    const top = stack[stack.length - 1];
    if (!live(top.car)) {
      if (top.car.status === 'won') return { status: 'won', ms: Math.round(top.car.t * 1000) };
      stack.pop();
      continue;
    }
    if (top.car.t > 150) break;
    let best = null;
    for (let k = 0; k < STYLES.length; k++) {
      if (top.tried.has(k)) continue;
      nodes++;
      const end = roll(top.car, level, STYLES[k], LOOK);
      const score = end.status === 'won' ? 1e6 - end.t : live(end) ? end.x : -1e6 + end.x;
      if (!best || score > best.score) best = { k, score };
    }
    if (!best || best.score < -1e5) {
      stack.pop();
      continue;
    }
    top.tried.add(best.k);
    stack.push({ car: roll(top.car, level, STYLES[best.k], SEG), tried: new Set() });
  }
  return { status: 'failed', ms: 0 };
}
{
  const how = {};
  for (const mode of DIFFS) {
    const row = [];
    for (let n = 1; n <= RALLY_COUNT; n++) {
      let r = null;
      let by = '';
      for (let k = 0; k < STYLES.length && !r; k++) {
        const t = Rally.simulate(buildLevel(n, mode), (c, l) => Rally.botInput(c, l, STYLES[k]), 150, mode);
        if (t.status === 'won') {
          r = t;
          by = k ? `style ${k}` : 'driver';
        }
      }
      if (!r) {
        const p = plan(buildLevel(n, mode), mode);
        if (p.status === 'won') {
          r = p;
          by = 'planner';
        }
      }
      ok(!!r, `Rally ${n} at ${mode}: a scripted driver finishes it`);
      if (r) ok(r.ms >= S.rallyMinMs(n, mode) * 1.5, `Rally ${n} at ${mode}: a real time is well over the server's floor (${r.ms} vs ${S.rallyMinMs(n, mode)} ms)`);
      if (by !== 'driver') row.push(`${n}: ${by}`);
    }
    how[mode] = row;
  }
  // Easy and Normal need no tricks at all.
  ok(!how.easy.length && !how.normal.length, `Rally: Easy and Normal are finished by the plain test driver (${[...how.easy, ...how.normal].join('; ')})`);
  console.log('  (beyond the plain driver:', DIFFS.map((m) => `${m}: ${how[m].join(', ') || 'none'}`).join(' | '), ')');
}

// ---------- Infinite Rally ----------
{
  const a = buildInfinite(99);
  extendLevel(a, 3000);
  const b = buildInfinite(99);
  for (let x = 50; x < 3000; x += 23) extendLevel(b, x);
  extendLevel(b, 3000);
  ok(JSON.stringify(a.pts) === JSON.stringify(b.pts) && JSON.stringify(a.planks) === JSON.stringify(b.planks) && JSON.stringify(a.seesaws) === JSON.stringify(b.seesaws), 'Infinite: the same seed lays the same track, however it’s laid');
  const c = buildInfinite(100);
  extendLevel(c, 3000);
  ok(JSON.stringify(a.pts.slice(0, 200)) !== JSON.stringify(c.pts.slice(0, 200)), 'Infinite: another seed, another track');
  ok(a.pts.every((p, i) => i === 0 || p[0] > a.pts[i - 1][0]), 'Infinite: the ground goes left to right');
  ok(Math.max(...a.pts.map((p) => Math.abs(p[1]))) < 25, 'Infinite: the track stays near the start’s height');
  // Harder further on: the new pieces only show up later, and gaps get wider.
  const early = (arr, key = (o) => o.x0 ?? o.px ?? o[0]) => arr.filter((o) => key(o) < INF_TIER).length;
  ok(early(a.seesaws) + early(a.pistons) + early(a.planks) + early(a.wind) === 0 && !a.kind.slice(0, a.pts.findIndex((p) => p[0] > INF_TIER)).some((k) => k === 'ice' || k === 'mud'), 'Infinite: the first stretch is plain driving');
  let late = 0;
  for (const s of [99, 100, 101, 102]) {
    const t = buildInfinite(s);
    extendLevel(t, 3000);
    late += t.seesaws.length + t.pistons.length + t.planks.length + t.wind.length;
    const gaps = t.water.filter((w) => w[3] === 'gap').map((w) => [w[0], w[1] - w[0]]);
    const first = gaps.filter(([x]) => x < 800).map(([, w]) => w);
    const last = gaps.filter(([x]) => x > 1800).map(([, w]) => w);
    ok(first.length && last.length && Math.max(...last) > Math.max(...first), `Infinite ${s}: the jumps get wider (${Math.max(...first).toFixed(1)} m early, ${Math.max(...last).toFixed(1)} m late)`);
  }
  ok(late > 20, `Infinite: seesaws, pistons, falling boards and wind later on (${late})`);
  const runs = [1, 2, 3].map((s) => Rally.simulate(buildInfinite(s), Rally.botInput, 400, 'infinite'));
  ok(runs.every((r) => r.meters > 600 && r.status !== 'won'), `Infinite: the test driver gets a good way, then it ends (${runs.map((r) => `${r.meters} m ${r.status}`).join(', ')})`);
  ok(runs.every((r) => r.meters <= S.infRallyMax(r.ms)), 'Infinite: real runs are within the server’s distance cap');
  const again = Rally.simulate(buildInfinite(2), Rally.botInput, 400, 'infinite');
  ok(again.meters === runs[1].meters && again.ms === runs[1].ms, 'Infinite: the same seed and driving, the same run');
}

// ---------- scores ----------
{
  // Old calls (no mode) are Normal.
  const old = S.cleanScore({ game: 'hop', value: 12 });
  ok(old.mode === 'normal' && old.value === 12, 'Scores: a score with no difficulty is Normal');
  ok(bad(S.cleanScore({ game: 'hop', value: 12, mode: 'nope' })), 'Scores: an unknown difficulty is refused');
  ok(!bad(S.cleanScore({ game: 'hop', value: 12, mode: 'nightmare' })), 'Scores: a Nightmare score is fine');
  for (const mode of DIFFS) {
    ok(S.cleanScore({ game: 'hop', value: 5, mode }).mode === mode && bad(S.cleanScore({ game: 'hop', value: 0, mode })) && bad(S.cleanScore({ game: 'hop', value: 1000, mode })) && bad(S.cleanScore({ game: 'hop', value: 1.5, mode })), `Scores: Hop at ${mode}, in range only`);
    for (const n of [1, 11, RALLY_COUNT]) {
      const min = S.rallyMinMs(n, mode);
      ok(S.cleanScore({ game: 'rally', level: n, value: min, mode }).mode === mode && bad(S.cleanScore({ game: 'rally', level: n, value: min - 1, mode })) && bad(S.cleanScore({ game: 'rally', level: n, value: S.RALLY_MAX_MS + 1, mode })), `Scores: Rally ${n} at ${mode}, no faster than possible (${min} ms)`);
    }
    ok(bad(S.cleanScore({ game: 'rally', level: RALLY_COUNT + 1, value: 50000, mode })), `Scores: Rally at ${mode}, no level past the last`);
  }
  ok(S.rallyMinMs(7, 'impossible') !== S.rallyMinMs(7, 'normal'), 'Scores: Rally’s floor follows the difficulty (wider gaps, a faster car)');
  // Infinite.
  ok(bad(S.cleanScore({ game: 'hop', value: 30, mode: 'infinite' })), 'Scores: Infinite needs the run’s time');
  ok(S.cleanScore({ game: 'hop', value: 30, mode: 'infinite', ms: 40000 }).ms === 40000, 'Scores: Infinite Hop with a time');
  ok(bad(S.cleanScore({ game: 'hop', value: 80, mode: 'infinite', ms: 20000 })), 'Scores: Infinite Hop: no more gaps than the time allows');
  ok(bad(S.cleanScore({ game: 'hop', value: 30, mode: 'infinite', ms: 40000.5 })) && bad(S.cleanScore({ game: 'hop', value: 30, mode: 'infinite', ms: S.INF_MAX_MS + 1 })), 'Scores: Infinite time must be whole and sane');
  ok(S.cleanScore({ game: 'rally', value: 900, mode: 'infinite', ms: 120000, seed: 77 }).seed === 77, 'Scores: Infinite Rally with a time and its track');
  ok(bad(S.cleanScore({ game: 'rally', value: 900, mode: 'infinite', ms: 120000 })) && bad(S.cleanScore({ game: 'rally', value: 900, mode: 'infinite', ms: 120000, seed: 0 })) && bad(S.cleanScore({ game: 'rally', value: 900, mode: 'infinite', ms: 120000, seed: 2 ** 32 })), 'Scores: Infinite Rally needs a real seed');
  ok(bad(S.cleanScore({ game: 'rally', value: 2000, mode: 'infinite', ms: 30000, seed: 5 })) && bad(S.cleanScore({ game: 'rally', value: S.INF_RALLY_MAX + 1, mode: 'infinite', ms: S.INF_MAX_MS, seed: 5 })), 'Scores: Infinite Rally: no farther than the car can go in that time');
  ok(bad(S.cleanScore({ game: 'jam', level: 11, value: 300, mode: 'infinite', ms: 60000 })), 'Scores: Infinite Jam needs its song’s seed');
  ok(S.cleanScore({ game: 'jam', value: 300, mode: 'infinite', ms: 60000, seed: 9 }).seed === 9, 'Scores: Infinite Jam with a time and its song');
  ok(S.cleanScore({ game: 'jam', level: 11, value: 300 }).value === 300, 'Scores: Pet Jam as before');
}
{
  const me = 'Priya Mehta';
  // An old doc (before 3.5): its bests are Normal.
  const oldDoc = { person: me, hop: { best: 20, at: 1 }, rally: { 1: { ms: 9000, at: 1 }, 2: { ms: 12000, at: 1 } } };
  const m0 = S.mergeBests(oldDoc);
  ok(S.bestsAt(m0, 'hop', 'normal') === 20 && S.bestsAt(m0, 'rally', 'normal')['2'] === 12000 && S.bestsAt(m0, 'hop', 'hard') === 0 && !S.bestsAt(m0, 'hop', 'infinite'), 'Bests: old bests read as Normal, nothing at the others');
  ok(S.boardOf([oldDoc], 'hop', { mode: 'normal' })[0]?.best === 20 && S.boardOf([oldDoc], 'hop', { mode: 'hard' }).length === 0, 'Boards: old bests are on the Normal board only');
  let r = S.scoreAfter(oldDoc, { game: 'hop', mode: 'hard', level: 0, value: 9 }, { me, now: 2 });
  ok(r.better && r.doc.hopBy.hard.best === 9 && r.doc.hop.best === 20, 'Scores: a Hard best sits beside the Normal one');
  r = S.scoreAfter(r.doc, { game: 'hop', mode: 'hard', level: 0, value: 7 }, { me, now: 3 });
  ok(!r.better && r.doc.hopBy.hard.best === 9, 'Scores: a lower Hard score keeps the Hard best');
  ok(bad(S.scoreAfter(r.doc, { game: 'rally', mode: 'hard', level: 2, value: 13000 }, { me })), 'Scores: Rally Hard level 2 needs level 1 at Hard (or harder)');
  r = S.scoreAfter(r.doc, { game: 'rally', mode: 'impossible', level: 1, value: 9500 }, { me, now: 4 });
  ok(r.better && r.doc.rallyBy.impossible['1'].ms === 9500, 'Scores: Rally Impossible level 1 (level 1 is always open)');
  r = S.scoreAfter(r.doc, { game: 'rally', mode: 'hard', level: 2, value: 13000 }, { me, now: 5 });
  ok(r.better && r.doc.rallyBy.hard['2'].ms === 13000, 'Scores: clearing level 1 at Impossible opens level 2 at Hard');
  ok(bad(S.scoreAfter(r.doc, { game: 'rally', mode: 'impossible', level: 3, value: 20000 }, { me })), 'Scores: … but not level 3 at Impossible');
  ok(bad(S.scoreAfter(r.doc, { game: 'rally', mode: 'impossible', level: 2, value: 20000 }, { me })) === false, 'Scores: level 2 at Impossible is open');
  r = S.scoreAfter(r.doc, { game: 'rally', mode: 'infinite', level: 0, value: 400, ms: 60000, seed: 9 }, { me, now: 6 });
  ok(r.better && r.doc.inf.rally.best === 400 && r.doc.inf.rally.seed === 9, 'Scores: an Infinite Rally best keeps its time and track');
  r = S.scoreAfter(r.doc, { game: 'rally', mode: 'infinite', level: 0, value: 300, ms: 50000, seed: 10 }, { me, now: 7 });
  ok(!r.better && r.doc.inf.rally.best === 400, 'Scores: a shorter Infinite run keeps the best');
  r = S.scoreAfter(r.doc, { game: 'hop', mode: 'infinite', level: 0, value: 33, ms: 40000 }, { me, now: 8 });
  ok(r.better && r.doc.inf.hop.best === 33 && r.doc.inf.rally.best === 400 && r.doc.hop.best === 20 && r.doc.rally['2'].ms === 12000, 'Scores: everything kept side by side');
  const m = S.mergeBests(r.doc, { hopBy: { hard: 12, normal: 99, nope: 5 }, rallyBy: { hard: { 1: 9999 } }, inf: { hop: { best: 30, ms: 1 } } });
  ok(m.hopBy.hard === 12 && !('normal' in m.hopBy) && !('nope' in m.hopBy) && m.rallyBy.hard['1'] === 9999 && m.rallyBy.hard['2'] === 13000 && m.inf.hop.best === 33, 'Bests: the phone and the server, the better of each, per difficulty');
  const open = S.rallyByMode(m);
  ok(S.rallyOpen(open, 3, 'normal') && S.rallyOpen(open, 2, 'easy') && S.rallyOpen(open, 3, 'hard') && !S.rallyOpen(open, 3, 'harder') && S.rallyOpen(open, 2, 'impossible') && !S.rallyOpen(open, 3, 'impossible'), 'Levels open per difficulty');
}
{
  const docs = [
    { person: 'A', hop: { best: 10, at: 5 }, hopBy: { hard: { best: 6, at: 1 } }, inf: { rally: { best: 500, ms: 90000, seed: 1, at: 2 } } },
    { person: 'B', hop: { best: 12, at: 3 }, hopBy: { hard: { best: 8, at: 4 } }, rallyBy: { easy: { 1: { ms: 9000, at: 1 }, 2: { ms: 12000, at: 2 } } }, inf: { rally: { best: 800, ms: 120000, seed: 2, at: 3 }, hop: { best: 20, ms: 30000, at: 3 } } },
    { person: 'C', rally: { 1: { ms: 8000, at: 1 } }, rallyBy: { easy: { 1: { ms: 8000, at: 1 } } } },
  ];
  ok(S.boardOf(docs, 'hop', { mode: 'normal' }).map((r) => r.name).join() === 'B,A', 'Boards: Hop Normal');
  ok(S.boardOf(docs, 'hop', { mode: 'hard' }).map((r) => r.name).join() === 'B,A', 'Boards: Hop Hard, its own');
  ok(S.boardOf(docs, 'rally', { mode: 'easy' }).map((r) => `${r.name}${r.cleared}`).join() === 'B2,C1', 'Boards: Rally Easy, by levels then time');
  ok(S.boardOf(docs, 'rally', { mode: 'normal' }).map((r) => r.name).join() === 'C', 'Boards: Rally Normal, its own');
  ok(S.boardOf(docs, 'rally', { mode: 'infinite' }).map((r) => `${r.name}${r.best}`).join() === 'B800,A500', 'Boards: Infinite Rally, farthest first');
  ok(S.boardOf(docs, 'hop', { mode: 'infinite' }).map((r) => `${r.name}${r.best}`).join() === 'B20', 'Boards: Infinite Hop');
}

console.log(failures ? `${failures} FAILED, ${passes} passed` : `${passes} passed, 0 failed`);
process.exit(failures ? 1 : 0);
