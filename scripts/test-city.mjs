// Pet City (src/city.js) and super-fat pets on this device (src/petFat.js):
// walking, bumping, finding the way, doors, the camera, wandering pets, and
// the fatness math (growth, easing back down, broken stored values).
// Run: node scripts/test-city.mjs
import {
  BUILDINGS,
  CIRCLES,
  DOORS,
  OPEN_CELLS,
  PET_R,
  START,
  TODAY_AREA,
  WORLD,
  BEDS,
  BENCHES,
  FOUNTAIN,
  LAMPS,
  OPENS,
  SNOWMAN,
  TREES,
  blocked,
  cameraFor,
  clearSpot,
  doorAt,
  doorOpens,
  doorStep,
  doorUnder,
  easeCamera,
  findPath,
  followPath,
  homeFor,
  keyDir,
  lineClear,
  nearestStand,
  newWanderer,
  pushOut,
  setSnow,
  stepMove,
  tapTarget,
  townFor,
  walkIn,
  wanderStep,
  zoomFor,
} from '../src/city.js';
import { FAT_KEY, FAT_FLOOR, HALF_LIFE_H, fatAdd, fatLevelOf, fatNow, fatScale, fatWiden, fills, readFat, shownScale, writeFat } from '../src/petFat.js';

let passes = 0;
let failures = 0;
const ok = (cond, msg) => {
  if (cond) passes++;
  else {
    failures++;
    console.log('FAIL', msg);
  }
};
const near = (a, b, eps, msg) => ok(Math.abs(a - b) <= eps, `${msg}: got ${a}, want ${b} ±${eps}`);

// ---------- the map ----------
ok(!blocked(START.x, START.y), 'your pet starts somewhere open');
for (const b of BUILDINGS) {
  ok(blocked(b.x + b.w / 2, b.y + b.h / 2), `${b.name} (${b.id}) is solid`);
  ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= WORLD.w && b.y + b.h <= WORLD.h, `${b.id} is inside the world`);
}
for (let i = 0; i < BUILDINGS.length; i++)
  for (let j = i + 1; j < BUILDINGS.length; j++) {
    const a = BUILDINGS[i];
    const c = BUILDINGS[j];
    ok(a.x + a.w < c.x || c.x + c.w < a.x || a.y + a.h < c.y || c.y + c.h < a.y, `${a.id} and ${c.id} don't overlap`);
  }
ok(blocked(5, 500) && blocked(WORLD.w - 3, 500) && blocked(500, WORLD.h - 1), 'the edges of the world are walls');
ok(CIRCLES.every((c) => blocked(c.x, c.y)), 'trees and the fountain are solid');
ok(OPEN_CELLS.length > 600, `plenty of open ground (${OPEN_CELLS.length} cells)`);

// Doors: every building with a door opens something, and the rest have no door.
const doorOf = (id) => DOORS.find((d) => d.id === id);
ok(doorOf('arcade')?.open === 'arcade', 'the arcade opens the Arcade');
ok(doorOf('food')?.open === 'food', 'the food shop opens feeding');
ok(doorOf('arcade-chat')?.open === 'chat', 'the side door opens the Arcade chat');
ok(doorOf('lab')?.open === 'lab', 'the lab opens the Shifts page');
ok(doorOf('house2')?.open === 'home', 'the green house opens your own pet');
ok(DOORS.length === 5 && BUILDINGS.every((b) => !b.door === !b.open), 'a building has a door only when it opens something');
{
  const all = { arcade: true, chat: true, lab: true };
  ok(doorOpens('arcade', all) === 'arcade', 'with the Arcade page: the Arcade');
  ok(doorOpens('arcade', { ...all, arcade: false }) === 'games', 'without the Arcade page (no 4.0): the pet games, as before');
  for (const k of ['food', 'chat', 'lab', 'home', 'games']) ok(doorOpens(k, {}) === k, `${k} opens itself`);
  const names = Object.values(OPENS);
  ok(new Set(names.map((n) => n.toLowerCase().replace(/[^a-z ]/g, '').trim())).size === names.length, 'no two places read the same');
  ok(OPENS.chat === 'Arcade chat' && OPENS.games === 'Pet games' && OPENS.arcade === 'Arcade', 'Arcade, Arcade chat and Pet games');
}
for (const d of DOORS) {
  ok(!blocked(d.stand.x, d.stand.y), `${d.id}: its stand spot is open`);
  ok(doorAt(d.stand.x, d.stand.y)?.id === d.id, `${d.id}: standing there counts as at the door`);
  // Reachable from the start.
  const path = findPath(START, d.stand);
  let p = { ...START, path };
  for (let i = 0; i < 2000 && p.path.length; i++) p = followPath(p, p.path, 230, 1 / 60);
  ok(doorAt(p.x, p.y)?.id === d.id, `${d.id}: you can walk there from the start (ended at ${p.x.toFixed(0)}, ${p.y.toFixed(0)})`);
}
ok(doorAt(START.x, START.y) === null, 'not at a door at the start');

// ---------- solid things: nobody stands on one ----------
ok(clearSpot(START.x, START.y), 'your pet starts clear of everything');
ok(LAMPS.length === 10 && LAMPS.every((l) => blocked(l.x, l.y) && !clearSpot(l.x, l.y + 24)), 'lamp posts are solid, and nobody stops in front of one');
ok(BENCHES.every((q) => blocked(q.x + q.w / 2, q.y + q.h / 2)) && BEDS.every((q) => blocked(q.x + q.w / 2, q.y + q.h / 2)), 'benches and flower beds are solid');
{
  // The fountain: a pet's whole picture (72 up from its feet, 40 to each side) stays off the stone.
  let over = 0;
  for (let a = 0; a < 360; a += 5)
    for (let d = 0; d < 260; d += 4) {
      const x = FOUNTAIN.x + Math.cos((a * Math.PI) / 180) * d;
      const y = FOUNTAIN.y + Math.sin((a * Math.PI) / 180) * d;
      if (blocked(x, y)) continue;
      // The nearest point of the picture's middle to the fountain's center.
      const cx = Math.min(Math.max(FOUNTAIN.x, x - 24), x + 24);
      const cy = Math.min(Math.max(FOUNTAIN.y, y - 60), y + 6);
      if (Math.hypot(cx - FOUNTAIN.x, cy - FOUNTAIN.y) < FOUNTAIN.r - 2) over++;
    }
  ok(over === 0, `no open spot puts a pet over the fountain (${over})`);
}
// In winter the snowman is solid too; in the other seasons it isn't there.
{
  setSnow(false);
  ok(!blocked(SNOWMAN.x, SNOWMAN.y), 'no snowman: just grass');
  const n = OPEN_CELLS.length;
  setSnow(true);
  ok(blocked(SNOWMAN.x, SNOWMAN.y) && !clearSpot(SNOWMAN.x, SNOWMAN.y - 30), 'in winter the snowman is solid');
  ok(OPEN_CELLS.length < n, 'the way-finder knows too');
  setSnow(false);
  ok(OPEN_CELLS.length === n, 'and it melts');
}
for (const snow of [false, true]) {
  setSnow(snow);
  // Every open cell can be walked to from the start: no pocket to get stuck in.
  let lost = 0;
  for (const i of OPEN_CELLS) {
    if (i % 7) continue;
    const to = { x: (i % 48) * 30 + 15, y: Math.floor(i / 48) * 30 + 15 };
    const path = findPath(START, to);
    let p = { ...START, path };
    for (let k = 0; k < 4000 && p.path.length; k++) p = followPath(p, p.path, 230, 1 / 60);
    if (Math.hypot(p.x - to.x, p.y - to.y) > 3) lost++;
  }
  ok(lost === 0, `every open spot can be reached${snow ? ' in the snow' : ''} (${lost} can't)`);
  // And from anywhere a pet can be, one tap on a door gets it there.
  let far = 0;
  let k = 0;
  for (let x = 12; x < WORLD.w; x += 24)
    for (let y = 12; y < WORLD.h; y += 12) {
      if (blocked(x, y)) continue;
      const d = DOORS[k++ % DOORS.length];
      let p = { x, y, path: findPath({ x, y }, d.stand) };
      for (let n = 0; n < 1500 && p.path.length; n++) p = followPath(p, p.path, 230, 1 / 60);
      if (doorAt(p.x, p.y)?.id !== d.id) far++;
    }
  ok(k > 1000 && far === 0, `every door can be reached from every spot${snow ? ' in the snow' : ''} (${far} of ${k} can't)`);
  // From inside anything solid, the first step gets you out (never stuck).
  let stuck = 0;
  for (const c of [...LAMPS, ...TREES, FOUNTAIN, SNOWMAN, ...[...BENCHES, ...BEDS, ...BUILDINGS].map((q) => ({ x: q.x + q.w / 2, y: q.y + q.h / 2 }))]) {
    let p = { x: c.x, y: c.y };
    for (let k = 0; k < 3; k++) p = stepMove(p.x, p.y, 2, 0);
    if (blocked(p.x, p.y, PET_R - 0.5)) stuck++;
  }
  ok(stuck === 0, `your pet can't get stuck inside something${snow ? ' in the snow' : ''} (${stuck})`);
}
setSnow(false);

// ---------- bumping ----------
const arcade = BUILDINGS.find((b) => b.id === 'arcade');
{
  // Walk straight up into the arcade's front: stop at the wall.
  let p = { x: arcade.x + 60, y: arcade.y + arcade.h + 60 };
  for (let i = 0; i < 200; i++) p = stepMove(p.x, p.y, 0, -4);
  near(p.y, arcade.y + arcade.h + PET_R, 1, 'stops at the wall');
  ok(!blocked(p.x, p.y, PET_R - 0.5), 'never inside a wall');
  // Diagonal into the wall slides along it.
  const before = p.x;
  for (let i = 0; i < 20; i++) p = stepMove(p.x, p.y, 3, -3);
  ok(p.x > before + 40, 'a diagonal slides along the wall');
  ok(!blocked(p.x, p.y, PET_R - 0.5), 'still not inside');
}
{
  const out = pushOut(arcade.x + 5, arcade.y + arcade.h / 2);
  ok(!blocked(out.x, out.y, PET_R - 0.01), 'pushOut gets a pet out of a building');
  near(out.x, arcade.x - PET_R, 1, 'out through the nearest side');
  const t = CIRCLES[1];
  const o2 = pushOut(t.x + 1, t.y);
  ok(Math.hypot(o2.x - t.x, o2.y - t.y) >= PET_R + t.r - 0.01, 'pushOut gets a pet out of a tree');
  // Exactly on a tree's center: still gets out.
  const o3 = pushOut(t.x, t.y);
  ok(Math.hypot(o3.x - t.x, o3.y - t.y) >= PET_R + t.r - 0.01, 'out of a tree from its very center');
}
ok(!lineClear({ x: 320, y: 100 }, { x: 320, y: 600 }), 'no straight line through the arcade');
ok(lineClear({ x: 100, y: 515 }, { x: 1300, y: 515 }), 'the main street is clear end to end');

// ---------- finding the way ----------
{
  // From behind the arcade to in front of it: around, never through.
  const from = { x: 320, y: 120 };
  ok(!blocked(from.x, from.y), 'behind the arcade is open');
  const to = { x: 320, y: 600 };
  const path = findPath(from, to);
  ok(path.length >= 2, `a way round (${path.length} points)`);
  let at = from;
  let clear = true;
  for (const q of path) {
    if (!lineClear(at, q, PET_R - 1)) clear = false;
    at = q;
  }
  ok(clear, 'every leg of the way is clear');
  const end = path.at(-1);
  near(end.x, to.x, 0.01, 'ends where you tapped (x)');
  near(end.y, to.y, 0.01, 'ends where you tapped (y)');
  let p = { ...from, path };
  let steps = 0;
  for (; steps < 3000 && p.path.length; steps++) {
    p = followPath(p, p.path, 230, 1 / 60);
    if (blocked(p.x, p.y, PET_R - 0.5)) break;
  }
  ok(!p.path.length && Math.hypot(p.x - to.x, p.y - to.y) < 2, `walks there (${steps} frames)`);
}
{
  // A tap inside a building: the nearest spot outside.
  const s = nearestStand(arcade.x + 50, arcade.y + arcade.h - 5);
  ok(!blocked(s.x, s.y), 'a tap in a wall becomes an open spot');
  ok(Math.hypot(s.x - (arcade.x + 50), s.y - (arcade.y + arcade.h - 5)) < 40, 'and a near one');
  const off = nearestStand(-500, 99999);
  ok(!blocked(off.x, off.y), 'a tap off the map lands on the map');
}
{
  const p = followPath({ x: 100, y: 515 }, [{ x: 300, y: 515 }], 100, 0.5);
  near(p.x, 150, 0.01, 'walks at its speed');
  ok(p.path.length === 1 && p.dir === 1, 'still on the way, facing right');
  const q = followPath({ x: 300, y: 515 }, [{ x: 200, y: 515 }], 100, 2);
  ok(q.path.length === 0 && q.x === 200 && q.dir === -1, 'arrives and stops, facing left');
}

// ---------- taps ----------
{
  const t1 = tapTarget(arcade.x + 100, arcade.y + 60);
  ok(t1.door?.id === 'arcade', 'tapping the arcade walks to its door');
  const t2 = tapTarget(arcade.x + arcade.w - 10, arcade.y + 100);
  ok(t2.door?.id === 'arcade-chat', 'tapping near the side door goes to #arcade chat');
  const food = BUILDINGS.find((b) => b.id === 'food');
  ok(tapTarget(food.x + 30, food.y + 30).door?.id === 'food', 'tapping the food shop walks to its door');
  const lab = BUILDINGS.find((b) => b.id === 'lab');
  ok(tapTarget(lab.x + 30, lab.y + 30).door?.id === 'lab', 'tapping the lab walks to its door');
  const h2 = BUILDINGS.find((b) => b.id === 'house2');
  ok(tapTarget(h2.x + 20, h2.y + 40).door?.id === 'house2', 'tapping the green house walks to its door');
  for (const id of ['house1', 'house3']) {
    const h = BUILDINGS.find((b) => b.id === id);
    ok(tapTarget(h.x + 70, h.y + 120).building?.id === id, `${id} is only scenery`);
  }
  const fo = tapTarget(FOUNTAIN.x, FOUNTAIN.y);
  ok(fo.ground && !blocked(fo.ground.x, fo.ground.y), 'the fountain is only scenery: your pet walks up to it');
  const g = tapTarget(START.x, START.y);
  ok(g.ground && g.ground.x === START.x, 'open ground is just a place to walk');
}

// Your own pet standing in front of a door: the door wins on the door itself,
// and your pet anywhere else.
for (const d of DOORS) {
  const front = BUILDINGS.find((b) => b.id === d.building);
  const bottom = front.y + front.h;
  ok(doorUnder(d.x, bottom - 30)?.id === d.id && doorUnder(d.x + 15, bottom - 5)?.id === d.id, `${d.id}: a tap on the door is the door`);
  ok(doorUnder(d.stand.x, d.stand.y - 20)?.id === d.id, `${d.id}: your pet standing at it is over the door`);
  ok(!doorUnder(d.x, bottom - 100) && !doorUnder(d.x + 60, bottom - 30) && !doorUnder(d.x, bottom + 70), `${d.id}: not the wall beside it, nor the street`);
}
// Going in: only through the door you were heading for (or walked into with
// the keys), not every door you pass.
{
  const lab = doorOf('lab');
  ok(walkIn(lab.stand.x, lab.stand.y, [])?.id === 'lab', 'arrived at a door: in');
  ok(walkIn(lab.stand.x - 20, lab.stand.y, [lab.stand])?.id === 'lab', 'on the way to its spot: in');
  ok(walkIn(lab.stand.x, lab.stand.y, [{ x: lab.stand.x + 400, y: lab.stand.y + 60 }]) === null, 'only passing by: not in');
  ok(walkIn(START.x, START.y, []) === null, 'no door here');
}

// ---------- your spot in town ----------
{
  // In once, until you've stepped away: also for the page under the full
  // screen, which finds your pet at the door you just closed.
  const { me } = townFor('Someone at the door');
  Object.assign(me, doorOf('food').stand);
  ok(doorStep(me)?.id === 'food' && me.path.length === 0, 'stepped up to the food shop: in');
  ok(doorStep(me) === null, 'still standing there: not again');
  ok(doorStep(townFor('Someone at the door').me) === null, 'nor when the same town shows on the page');
  Object.assign(me, { x: START.x, y: START.y });
  ok(doorStep(me) === null, 'stepped away');
  Object.assign(me, doorOf('food').stand);
  ok(doorStep(me)?.id === 'food', 'and back: in again');
}
{
  const t = townFor('A teammate');
  ok(t.me.x === START.x && t.me.y === START.y, 'the first visit starts at the start');
  t.me.x = 1020;
  t.me.y = 700;
  Object.assign(t.me, doorOf('lab').stand, { path: [{ x: 5, y: 5 }], moving: true });
  const again = townFor('A teammate');
  ok(again.me.x === doorOf('lab').stand.x && again.me.y === doorOf('lab').stand.y, 'opened again (full screen, or back from a page): the same spot');
  ok(!again.me.moving && !again.me.path.length, 'standing still');
  ok(again.me === t.me && again.pets === t.pets, 'full screen and the page share one town');
  t.me.x = FOUNTAIN.x;
  t.me.y = FOUNTAIN.y;
  const freed = townFor('A teammate').me;
  ok(!blocked(freed.x, freed.y), 'a spot inside something solid moves to an open one');
  ok(townFor('Someone else').me.x === START.x, 'each person has their own');
}

// ---------- keys ----------
{
  const k = keyDir(new Set(['right', 'down']));
  near(Math.hypot(k.dx, k.dy), 1, 1e-9, 'diagonal keys are not faster');
  const n = keyDir(new Set(['left', 'right']));
  ok(n.dx === 0 && n.dy === 0, 'left and right cancel');
}

// ---------- the camera ----------
{
  ok(zoomFor(390) < 1 && zoomFor(390) >= 0.6, 'a phone zooms out a bit');
  ok(zoomFor(1180) === 1, 'an iPad sees it 1:1');
  ok(zoomFor(360, true) < zoomFor(360), 'the Today card is zoomed further out');
  ok(zoomFor(874, false, 426) < 1 && zoomFor(874, false, 426) >= 0.6, 'a short, wide view zooms out to see enough of the town');
  const c = cameraFor(10, 10, 390, 600, 0.7);
  ok(c.x === 0 && c.y === 0, 'kept inside the world at the top left');
  const c2 = cameraFor(WORLD.w, WORLD.h, 390, 600, 0.7);
  near(c2.x, WORLD.w - 390 / 0.7, 1e-9, 'kept inside at the right');
  near(c2.y, WORLD.h - 600 / 0.7, 1e-9, 'kept inside at the bottom');
  const c3 = cameraFor(700, 500, 390, 600, 0.7);
  near(c3.x + 390 / 0.7 / 2, 700, 1e-9, 'centered on your pet');
  const huge = cameraFor(700, 500, 5000, 5000, 1);
  ok(huge.x < 0 && huge.y < 0, 'a view bigger than the world centers the world');
  const e = easeCamera({ x: 0, y: 0 }, { x: 100, y: 0 }, 1 / 60, 7);
  ok(e.x > 0 && e.x < 100, 'the camera eases');
  const snap = easeCamera({ x: 0, y: 0 }, { x: 100, y: 50 }, 1 / 60, 0);
  ok(snap.x === 100 && snap.y === 50, 'with Reduce Motion it jumps');
}

// ---------- the other pets ----------
{
  const a = homeFor('Asher Mosseri:1');
  const b2 = homeFor('Asher Mosseri:1');
  ok(a.x === b2.x && a.y === b2.y, 'a pet keeps its own spot');
  ok(!blocked(a.x, a.y), 'its spot is open');
  let spread = new Set();
  for (let i = 0; i < 40; i++) spread.add(JSON.stringify(homeFor(`p${i}:${i}`)));
  ok(spread.size > 30, `pets spread out (${spread.size} spots for 40)`);
  const t = homeFor('Leonard:5', TODAY_AREA);
  ok(t.x >= TODAY_AREA.x - 10 && t.x <= TODAY_AREA.x + TODAY_AREA.w + 10 && t.y >= TODAY_AREA.y - 10 && t.y <= TODAY_AREA.y + TODAY_AREA.h + 10, 'on the Today card, pets stand in the strip it shows');
  // Many pets: each home, and each spot a stroll ends at, is clear of every
  // lamp, bench, flower bed, tree, the fountain and the doors.
  for (const snow of [false, true]) {
    setSnow(snow);
    let badHome = 0;
    let badStop = 0;
    let badStep = 0;
    for (let i = 0; i < 60; i++) {
      const w = newWanderer(`crowd${i}:${i}`);
      if (!clearSpot(w.x, w.y)) badHome++;
      for (let k = 0; k < 60 * 40; k++) {
        const was = w.moving;
        wanderStep(w, 1 / 60);
        if (blocked(w.x, w.y, PET_R - 0.5)) badStep++;
        if (was && !w.moving && !clearSpot(w.x, w.y)) badStop++;
      }
    }
    ok(badHome === 0 && badStop === 0 && badStep === 0, `60 pets stay off things${snow ? ' in the snow' : ''} (${badHome} homes, ${badStop} stops, ${badStep} steps on something)`);
    let cardBad = 0;
    const spots = new Set();
    for (let i = 0; i < 40; i++) {
      const h = homeFor(`card${i}:${i}`, TODAY_AREA, 1.65);
      spots.add(`${Math.round(h.x)} ${Math.round(h.y)}`);
      if (!clearSpot(h.x, h.y, 1.65)) cardBad++;
    }
    ok(cardBad === 0 && spots.size > 20, `the bigger pets on the Today card too (${cardBad} on something, ${spots.size} spots)`);
  }
  setSnow(false);
  const w = newWanderer('Jordan:9');
  let moved = 0;
  let inside = 0;
  for (let i = 0; i < 60 * 60; i++) {
    const x = w.x;
    const y = w.y;
    wanderStep(w, 1 / 60);
    moved += Math.hypot(w.x - x, w.y - y);
    if (blocked(w.x, w.y, PET_R - 0.5)) inside++;
  }
  ok(moved > 50, `a wanderer strolls around (${moved.toFixed(0)} units in a minute)`);
  ok(inside === 0, 'and never walks into a wall');
  const w2 = newWanderer('Jordan:9');
  const w3 = newWanderer('Jordan:9');
  for (let i = 0; i < 600; i++) {
    wanderStep(w2, 1 / 60);
    wanderStep(w3, 1 / 60);
  }
  ok(w2.x === w3.x && w2.y === w3.y, 'the same pet wanders the same way');
}

// ---------- super-fat, on this device ----------
const H = 3600000;
const t0 = 1_800_000_000_000;
ok(fatNow(null) === 0 && fatNow(undefined) === 0, 'no entry: normal');
ok(fatNow({ v: 'x', at: t0 }, t0) === 0 && fatNow({ v: NaN, at: t0 }, t0) === 0 && fatNow({ v: 5 }, t0) === 0, 'broken entries: normal');
ok(fatNow({ v: -3, at: t0 }, t0) === 0, 'negative: normal');
ok(fatNow({ v: Infinity, at: t0 }, t0) === 0, 'infinite: normal');
ok(fatNow({ v: 1e9, at: t0 }, t0) === 400, 'a huge stored number is held to the ceiling');
let e = fatAdd(null, t0);
ok(e.v === 1 && e.at === t0, 'the first helping is level 1');
for (let i = 0; i < 9; i++) e = fatAdd(e, t0);
ok(e.v === 10, 'ten helpings, level 10');
ok(fatAdd(e, t0, 1e9).v === 20, 'one helping adds at most 10');
ok(fatAdd(e, t0, -5).v === 11 && fatAdd(e, t0, NaN).v === 11, 'a bad step counts as one');
near(fatNow(e, t0 + HALF_LIFE_H * H), 5, 1e-9, 'half gone after the half-life');
near(fatNow(e, t0 + 2 * HALF_LIFE_H * H), 2.5, 1e-9, 'a quarter left after two');
ok(fatNow({ v: 30, at: t0 }, t0 + 5 * 24 * H) === 0, 'even a lot is gone in five days');
ok(fatNow({ v: 1, at: t0 }, t0 + 3 * HALF_LIFE_H * H) === 0, `below ${FAT_FLOOR} counts as normal`);
ok(fatNow({ v: 4, at: t0 + H }, t0) === 4, 'a time in the future (a clock change) does not grow it');
ok(fatScale(0) === 1 && fatScale(-2) === 1 && fatScale(NaN) === 1, 'level 0: normal size');
ok(fatScale(1) > 1 && fatScale(2) > fatScale(1), 'each level is bigger');
ok(fatScale(20) * 76 > 844, `20 helpings covers a phone (${(fatScale(20) * 76).toFixed(0)} px)`);
ok(Number.isFinite(fatScale(400)) && Number.isFinite(fatScale(1e9)), 'never infinite');
ok(shownScale(100, 76, 390, 844) <= (844 * 1.5) / 76 + 1e-9, 'drawn no bigger than fills the screen');
ok(shownScale(2, 76, 390, 844) === fatScale(2), 'a little fat is drawn as is');
ok(shownScale(0, 76, 390, 844) === 1, 'normal is 1');
ok(fills(fatScale(30), 76, 390, 844) && !fills(fatScale(1), 76, 390, 844), 'fills tells when it covers the screen');
ok(fatWiden(0) === 1 && fatWiden(100) === fatWiden(6) && fatWiden(3) > 1, 'a bit wider, up to a point');

// Storage: a fake localStorage, including one that throws.
const mem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
{
  const st = mem();
  ok(JSON.stringify(readFat(st)) === '{}', 'empty storage: nothing');
  const now = Date.now();
  writeFat({ 123: { v: 3, at: now }, 456: { v: 0.1, at: now } }, st);
  const back = readFat(st);
  ok(back['123']?.v === 3 && !('456' in back), 'saved, and pets back to normal are dropped');
  near(fatLevelOf(123, back), 3, 0.01, 'level by adoptedAt');
  ok(fatLevelOf(999, back) === 0, 'another pet: normal');
  writeFat({}, st);
  ok(!st.m.has(FAT_KEY), 'nothing left: the key is removed');
  st.setItem(FAT_KEY, '[1,2]');
  ok(JSON.stringify(readFat(st)) === '{}', 'a list is not a map');
  st.setItem(FAT_KEY, '{oops');
  ok(JSON.stringify(readFat(st)) === '{}', 'broken JSON: nothing');
  const bad = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
  ok(JSON.stringify(readFat(bad)) === '{}', 'storage that throws: read is empty');
  let threw = false;
  try {
    writeFat({ 1: { v: 2, at: Date.now() } }, bad);
  } catch {
    threw = true;
  }
  ok(!threw, 'storage that throws: write is quiet');
}

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
