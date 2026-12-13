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
  blocked,
  cameraFor,
  doorAt,
  easeCamera,
  findPath,
  followPath,
  homeFor,
  keyDir,
  lineClear,
  nearestStand,
  newWanderer,
  pushOut,
  stepMove,
  tapTarget,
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

// Doors: the arcade and the food shop open things, and each has a spot to stand.
const ids = DOORS.map((d) => d.id);
ok(ids.includes('arcade') && ids.includes('food') && ids.includes('arcade-chat'), 'arcade, food shop and #arcade chat doors');
ok(DOORS.find((d) => d.id === 'arcade').open === 'games', 'the arcade opens the pet games');
ok(DOORS.find((d) => d.id === 'food').open === 'food', 'the food shop opens feeding');
ok(DOORS.find((d) => d.id === 'arcade-chat').open === 'chat', 'the side door opens #arcade');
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
  ok(tapTarget(lab.x + 30, lab.y + 30).building?.id === 'lab', 'the lab is just a building');
  const g = tapTarget(START.x, START.y);
  ok(g.ground && g.ground.x === START.x, 'open ground is just a place to walk');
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
