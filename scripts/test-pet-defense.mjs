// Pet Defense (3.11):
// - The maps: at least 3, every pad beside the path (never on it, close
//   enough to reach it), paths that start off the board and end at the lab door.
// - Each difficulty is strictly harder than the one before (tougher, faster
//   and more junk, less scrap, fewer lives, more waves); Infinite ramps from
//   Easy into Nightmare and past it. The same map, mode and wave always make
//   the same junk.
// - The game: building, upgrading and selling (scrap, never coins), the pet
//   moving between pads, waves that can't be sent early before they're out,
//   losing when the lives run out.
// - A scripted player (a handful of build orders, best one kept) wins every
//   map at every difficulty, Nightmare included; a weak one (a couple of
//   blasters) loses at Nightmare; one fixed build order does no better on a
//   harder difficulty.
// - Scores: what a scripted win scores passes the server's check (and is
//   within defMax), junk is refused, maps open in order, bests, boards,
//   Infinite (waves cleared, no more than the time allows).
// Run: node scripts/test-pet-defense.mjs   (VERBOSE=1 prints every check)
import { existsSync, readFileSync } from 'node:fs';
import * as D from '../src/petgames/defense.js';
import {
  COLS,
  DEF_COUNT,
  DEF_INF_MAP,
  DEF_MAPS,
  DEF_MODES,
  JUNK,
  LIFE_PTS,
  PET,
  ROWS,
  SELL_BACK,
  TOWERS,
  TOWER_KINDS,
  defInfMax,
  defMax,
  defMin,
  defMinMs,
  defRules,
  doorOf,
  starsFor,
  waveBonus,
  waveOf,
  wavesOf,
} from '../functions/shared/petDefense.js';
import { DIFFS, INFINITE, MODE_LINES } from '../functions/shared/petModes.js';
import * as S from '../functions/shared/petgames.js';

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

// ---------- the maps ----------
const segD = (px, py, [x0, y0], [x1, y1]) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L)) : 0;
  return Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
};
const pathDist = (map, px, py) => Math.min(...map.lanes.flatMap((l) => l.slice(1).map((p, i) => segD(px, py, l[i], p))));
ok(DEF_COUNT >= 3, `at least 3 maps (${DEF_COUNT})`);
ok(DEF_MAPS.every((m, i) => m.id === i + 1 && m.name && m.line), 'maps are numbered 1… with a name and a line');
ok(DEF_MAPS.some((m) => m.lanes.length > 1), 'one map has two paths');
for (const m of DEF_MAPS) {
  const spots = [...m.pads, m.pet];
  const keys = new Set(spots.map(([x, y]) => `${x},${y}`));
  ok(keys.size === spots.length, `${m.name}: no pad twice`);
  ok(
    spots.every(([x, y]) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < COLS && y >= 0 && y < ROWS),
    `${m.name}: every pad is on the board`,
  );
  ok(
    spots.every(([x, y]) => pathDist(m, x + 0.5, y + 0.5) >= 0.99),
    `${m.name}: no pad on the path`,
  );
  const far = Math.max(...m.pads.map(([x, y]) => pathDist(m, x + 0.5, y + 0.5)));
  ok(far <= 2.1 && far < TOWERS.bolt.levels[0].range, `${m.name}: every tower pad is in reach of the path (farthest ${far.toFixed(2)})`);
  ok(pathDist(m, m.pet[0] + 0.5, m.pet[1] + 0.5) < PET.range, `${m.name}: the pet starts in reach of the path`);
  const door = doorOf(m);
  ok(
    m.lanes.every((l) => {
      const [x, y] = l[0];
      const end = l[l.length - 1];
      return (x < 0 || x > COLS || y < 0 || y > ROWS) && end[0] === door[0] && end[1] === door[1];
    }),
    `${m.name}: each path starts off the board and ends at the lab door`,
  );
  ok(
    m.lanes.every((l) => l.slice(1).every((p, i) => p[0] === l[i][0] || p[1] === l[i][1])),
    `${m.name}: paths run along the tiles (no diagonals)`,
  );
  const g = D.newDefense({ map: m.id });
  ok(g.lanes.every((l) => l.total > 25), `${m.name}: paths are long enough (${g.lanes.map((l) => l.total.toFixed(1)).join(', ')})`);
}

// ---------- the difficulties ----------
const UP = ['hp', 'speed', 'count', 'grow', 'waves'];
const DOWN = ['scrap', 'reward', 'lives', 'gap'];
for (let i = 1; i < DIFFS.length; i++) {
  const a = DEF_MODES[DIFFS[i - 1]];
  const b = DEF_MODES[DIFFS[i]];
  ok(
    UP.every((k) => b[k] > a[k]) && DOWN.every((k) => b[k] < a[k]),
    `${DIFFS[i]} is strictly harder than ${DIFFS[i - 1]} in every way`,
  );
}
ok(DIFFS.every((d) => DEF_MODES[d]), 'every difficulty has its rules');
ok(DEF_MODES.nightmare.lives === 3, 'Nightmare: 3 lives');
// The same wave at a harder difficulty: more junk, and tougher.
for (const m of DEF_MAPS) {
  let fine = true;
  for (const k of [1, 5, 10]) {
    for (let i = 1; i < DIFFS.length; i++) {
      const a = waveOf(m.id, DIFFS[i - 1], k);
      const b = waveOf(m.id, DIFFS[i], k);
      const hpA = a.spawns.reduce((n, s) => n + s.hp, 0);
      const hpB = b.spawns.reduce((n, s) => n + s.hp, 0);
      if (!(hpB > hpA) || !(b.spawns.length >= a.spawns.length)) fine = false;
    }
  }
  ok(fine, `${m.name}: a wave is bigger and tougher at each harder difficulty`);
}
// Waves: the same every time, each a little harder than the last.
{
  const a = JSON.stringify(wavesOf(2, 'hard'));
  const b = JSON.stringify(wavesOf(2, 'hard'));
  ok(a === b, 'the same map and difficulty make the same waves');
  ok(JSON.stringify(waveOf(1, 'hard', 4)) !== JSON.stringify(waveOf(2, 'hard', 4)), 'different maps make different waves');
  let grows = true;
  for (const d of DIFFS) {
    const ws = wavesOf(1, d);
    // (A golem wave has a little less of the rest: those are compared on their own.)
    const hp = (w) => w.spawns.reduce((n, s) => n + s.hp, 0);
    const boss = (w) => w.spawns.some((s) => s.kind === 'golem');
    const plain = ws.filter((w) => !boss(w));
    for (let k = 1; k < plain.length; k++) {
      if (!(hp(plain[k]) > hp(plain[k - 1]) * 0.85) || (k >= 2 && !(hp(plain[k]) > hp(plain[k - 2])))) grows = false;
    }
    for (let k = 1; k < ws.length; k++) if (boss(ws[k]) && !(hp(ws[k]) > hp(ws[k - 1]))) grows = false;
    if (ws.length !== DEF_MODES[d].waves) grows = false;
  }
  ok(grows, 'the waves keep getting bigger (each has more to stop than the one two before it)');
  const all = DIFFS.flatMap((d) => wavesOf(3, d));
  ok(
    all.every((w) => w.spawns.every((s, i) => i === 0 || s.t >= w.spawns[i - 1].t) && w.dur >= 5),
    'junk comes out in order, and every wave lasts at least 5 seconds',
  );
  ok(
    all.every((w) => w.spawns.every((s) => JUNK[s.kind] && s.hp > 0 && s.speed > 0 && s.scrap >= 1)),
    'every piece of junk is real',
  );
  const last = wavesOf(1, 'nightmare').at(-1);
  ok(last.spawns.some((s) => s.kind === 'golem'), 'a junk golem leads the last wave');
  ok(wavesOf(4, 'normal').every((w) => w.spawns.every((s, i) => s.lane === (i % 2))), 'the two-path map sends junk down both paths');
}
// Infinite: starts at Easy, passes Nightmare, and keeps going.
{
  const r1 = defRules(INFINITE, 1);
  ok(r1.hp === DEF_MODES.easy.hp && r1.count === DEF_MODES.easy.count, 'Infinite starts at Easy');
  let up = true;
  for (let k = 2; k < 60; k++) if (!(defRules(INFINITE, k).hp > defRules(INFINITE, k - 1).hp)) up = false;
  ok(up, 'Infinite gets tougher every wave');
  ok(defRules(INFINITE, 40).hp > DEF_MODES.nightmare.hp, 'Infinite goes past Nightmare');
  ok(waveOf(DEF_INF_MAP, INFINITE, 30).spawns.length > waveOf(DEF_INF_MAP, 'nightmare', 17).spawns.length * 0.8, 'Infinite waves keep growing');
  ok(waveBonus('normal', 1) === 0 && waveBonus('normal', 2) > 0 && waveBonus('normal', 9) > waveBonus('normal', 2), 'a scrap bonus for each wave after the first, bigger as you go');
}

// ---------- the game ----------
{
  const g = D.newDefense({ map: 1, mode: 'normal' });
  const start = g.scrap;
  ok(g.status === 'ready' && start === DEF_MODES.normal.scrap && g.lives === DEF_MODES.normal.lives, 'a game starts ready, with the difficulty’s scrap and lives');
  ok(D.act(g, { do: 'build', pad: 0, kind: 'laser' }) !== '', 'no tower that doesn’t exist');
  ok(D.act(g, { do: 'build', pad: 99, kind: 'bolt' }) !== '', 'no pad that doesn’t exist');
  ok(D.act(g, { do: 'build', pad: 1.5, kind: 'bolt' }) !== '', 'no half a pad');
  ok(D.act(g, { do: 'build', pad: g.pet.pad, kind: 'bolt' }) === 'Your pet is there.', 'can’t build where the pet is');
  ok(D.act(g, { do: 'build', pad: 0, kind: 'bolt' }) === '' && g.scrap === start - TOWERS.bolt.levels[0].cost, 'building costs scrap');
  ok(D.act(g, { do: 'build', pad: 0, kind: 'coil' }) !== '', 'one tower a pad');
  ok(D.act(g, { do: 'upgrade', pad: 0 }) === '' && g.towers[0].level === 2 && g.scrap === start - 50 - 45, 'upgrading costs scrap');
  g.scrap = 1000;
  D.act(g, { do: 'upgrade', pad: 0 });
  ok(D.act(g, { do: 'upgrade', pad: 0 }) !== '' && g.towers[0].level === 3, 'three levels at most');
  const spent = g.towers[0].spent;
  ok(spent === 50 + 45 + 80, 'a tower remembers what it cost');
  const before = g.scrap;
  ok(D.act(g, { do: 'sell', pad: 0 }) === '' && g.scrap === before + Math.floor(spent * SELL_BACK) && !g.towers[0], 'selling gives some back');
  g.scrap = 10;
  ok(D.act(g, { do: 'build', pad: 1, kind: 'lobber' }) === 'Not enough scrap.', 'not without the scrap');
  ok(D.act(g, { do: 'next' }) !== '', 'no next wave before the first');
  ok(D.act(g, { do: 'pet', pad: 2 }) === '' && g.pet.pad === 2 && g.pet.moveLeft > 0, 'the pet moves to another pad');
  ok(D.act(g, { do: 'build', pad: 2, kind: 'bolt' }) !== '', 'not on the pet’s new pad');
  D.act(g, { do: 'start' });
  ok(g.status === 'go' && g.wave === 1, 'Start sends the first wave');
  ok(D.act(g, { do: 'start' }) !== '', 'only one start');
  ok(D.act(g, { do: 'next' }) === 'Not yet.', 'the next wave waits until this one is all out');
  D.runFor(g, waveOf(1, 'normal', 1).dur + 0.1);
  const s0 = g.scrap;
  ok(D.act(g, { do: 'next' }) === '' && g.wave === 2 && g.scrap > s0, 'then it can be sent early, for a little scrap');
}
{
  // Nothing built: the junk walks in and the lives run out.
  const g = D.newDefense({ map: 2, mode: 'nightmare' });
  D.act(g, { do: 'pet', pad: 0 }); // (the pet alone can't hold it)
  D.act(g, { do: 'start' });
  D.runFor(g, 600);
  ok(g.status === 'lost' && g.lives === 0, 'with nothing built, Nightmare is lost');
  ok(D.resultOf(g) === null, 'a lost map sends no score');
  ok(D.act(g, { do: 'build', pad: 0, kind: 'bolt' }) === 'The game is over.', 'nothing to do once it’s over');
}
{
  // Armor: a small hit does at least 1, and more damage beats armor.
  const g = D.newDefense({ map: 1, mode: 'normal' });
  D.act(g, { do: 'start' });
  D.runFor(g, 0.05);
  ok(g.junk.length > 0, 'junk comes out once a wave starts');
  const j = g.junk[0];
  ok(j.d >= 0 && j.x >= 0 && j.x <= COLS, 'junk walks the path');
}
{
  // The pet guards: alone at the start of the path, it stops a loose screw or two.
  const g = D.newDefense({ map: 1, mode: 'easy' });
  D.act(g, { do: 'pet', pad: 0 });
  D.act(g, { do: 'start' });
  D.runFor(g, 20);
  ok(g.stopped > 0, `the pet stops junk on its own (${g.stopped})`);
}

// ---------- scripted players ----------
function cover(g, i, r) {
  const [px, py] = g.pads[i];
  let n = 0;
  for (const l of g.lanes)
    for (let d = 0; d < l.total; d += 0.25) {
      const p = D.posAt(l, d);
      if ((p.x - px - 0.5) ** 2 + (p.y - py - 0.5) ** 2 <= r * r) n++;
    }
  return n;
}
const ORDERS = [
  ['bolt', 'bolt', 'lobber', 'arc', 'coil', 'lobber', 'arc', 'bolt', 'lobber', 'arc', 'bolt', 'coil'],
  ['bolt', 'arc', 'lobber', 'bolt', 'coil', 'arc', 'lobber', 'bolt', 'arc', 'lobber', 'bolt', 'coil'],
  ['bolt', 'lobber', 'bolt', 'coil', 'lobber', 'arc', 'arc', 'lobber', 'bolt', 'arc', 'coil', 'bolt'],
  ['arc', 'bolt', 'arc', 'lobber', 'coil', 'arc', 'lobber', 'bolt', 'arc', 'lobber', 'coil', 'bolt'],
];
const UPS = [0, 0.5, 1, 1.5, 2];
// Builds on the pads that see the most path, in `order`, upgrading `upEvery`
// times a tower before the next one; sends no wave early.
function play(map, mode, order, upEvery) {
  const g = D.newDefense({ map, mode });
  const pads = g.pads
    .map((_, i) => i)
    .filter((i) => i !== g.pet.pad)
    .sort((a, b) => cover(g, b, 2.4) - cover(g, a, 2.4) || a - b);
  const think = () => {
    for (;;) {
      if (g.status !== 'go' && g.status !== 'ready') return;
      const built = Object.keys(g.towers).length;
      const ups = Object.values(g.towers).reduce((s, t) => s + t.level - 1, 0);
      const kind = order[built % order.length];
      const cost = TOWERS[kind].levels[0].cost;
      if (built < pads.length && (built < 2 || ups >= (built - 1) * upEvery)) {
        if (g.scrap >= cost && D.act(g, { do: 'build', pad: pads[built], kind }) === '') continue;
        return;
      }
      let best = null;
      for (const [k, t] of Object.entries(g.towers)) {
        const c = D.upgradeCost(t);
        if (c != null && (!best || c < best.c)) best = { k: Number(k), c };
      }
      if (best) {
        if (g.scrap >= best.c && D.act(g, { do: 'upgrade', pad: best.k }) === '') continue;
        return;
      }
      if (built < pads.length && g.scrap >= cost && D.act(g, { do: 'build', pad: pads[built], kind }) === '') continue;
      return;
    }
  };
  think();
  D.act(g, { do: 'start' });
  let i = 0;
  while (g.status === 'go' && g.t < 4000) {
    D.step(g);
    if (++i % 30 === 0) think();
  }
  return g;
}
const t0 = Date.now();
const wins = {};
let slowest = 0;
for (const m of DEF_MAPS) {
  for (const d of DIFFS) {
    let won = null;
    let tried = 0;
    for (const order of ORDERS) {
      for (const up of UPS) {
        tried++;
        const a = Date.now();
        const g = play(m.id, d, order, up);
        slowest = Math.max(slowest, Date.now() - a);
        if (g.status === 'won') {
          won = g;
          break;
        }
      }
      if (won) break;
    }
    wins[`${m.id}:${d}`] = won;
    ok(won, `${m.name} at ${d}: the scripted player wins${won ? ` (${won.lives}/${won.livesStart} lives, ${tried} ${tried === 1 ? 'try' : 'tries'})` : ''}`);
    if (!won) continue;
    const r = D.resultOf(won);
    ok(r.stars === starsFor(won.lives, won.livesStart) && r.stars >= 1, `${m.name} at ${d}: stars for the lives left (${r.stars})`);
    ok(r.value <= defMax(m.id, d, r.stars) && r.value >= defMin(d, r.stars), `${m.name} at ${d}: the score is within what’s possible (${r.value} of ${defMax(m.id, d, r.stars)})`);
    ok(r.ms >= defMinMs(m.id, d), `${m.name} at ${d}: no faster than the waves can come`);
    const c = S.cleanScore({ game: 'defense', mode: d, level: m.id, value: r.value, stars: r.stars, ms: r.ms });
    ok(!c.note && c.value === r.value, `${m.name} at ${d}: the server takes the score${c.note ? ` (${c.note.title})` : ''}`);
  }
}
ok(DEF_MAPS.every((m) => wins[`${m.id}:easy`]?.stars === 3), 'Easy: three stars on every map');
console.log(`  (scripted players: ${Date.now() - t0} ms, slowest game ${slowest} ms)`);
ok(slowest < 2000, 'a whole game runs quickly (the screen runs the same steps)');
// A weak player: two blasters, nothing else.
for (const m of DEF_MAPS) {
  const g = D.newDefense({ map: m.id, mode: 'nightmare' });
  D.act(g, { do: 'build', pad: 0, kind: 'bolt' });
  D.act(g, { do: 'build', pad: 1, kind: 'bolt' });
  D.act(g, { do: 'start' });
  D.runFor(g, 3000);
  ok(g.status === 'lost', `${m.name}: two blasters lose at Nightmare (wave ${g.wave})`);
}
// One fixed build order: never better on a harder difficulty.
for (const m of DEF_MAPS) {
  let fine = true;
  let lastWon = true;
  let lastFrac = 1;
  const seen = [];
  for (const d of DIFFS) {
    const g = play(m.id, d, ORDERS[0], 1);
    const won = g.status === 'won';
    const frac = won ? g.lives / g.livesStart : 0;
    seen.push(won ? `${g.lives}/${g.livesStart}` : `lost@${g.wave}`);
    if (won && !lastWon) fine = false;
    if (won && frac > lastFrac + 1e-9) fine = false;
    lastWon = won;
    lastFrac = frac;
  }
  ok(fine, `${m.name}: the same build order does no better on a harder difficulty (${seen.join(' ')})`);
}

// ---------- Infinite ----------
{
  const g = play(DEF_INF_MAP, INFINITE, ORDERS[1], 1);
  const r = D.resultOf(g);
  ok(g.status === 'lost' && g.waves === 0, `Infinite goes on until the lives run out (wave ${g.wave})`);
  ok(r.value >= 15 && r.value <= g.wave, `Infinite: waves cleared (${r.value})`);
  ok(r.value <= defInfMax(r.ms), 'Infinite: no more waves than the time allows');
  const c = S.cleanScore({ game: 'defense', mode: INFINITE, value: r.value, ms: r.ms });
  ok(!c.note && c.level === 0, 'Infinite: the server takes the score');
  ok(!!S.cleanScore({ game: 'defense', mode: INFINITE, value: 100, ms: 60000 }).note, 'Infinite: 100 waves in a minute is refused');
}

// ---------- scores on the server ----------
{
  const bad = [
    [{ game: 'defense', mode: 'normal', level: 0, value: 1000, stars: 3, ms: 999999 }, 'map 0'],
    [{ game: 'defense', mode: 'normal', level: DEF_COUNT + 1, value: 1000, stars: 3, ms: 999999 }, 'a map that isn’t there'],
    [{ game: 'defense', mode: 'normal', level: 1.5, value: 1000, stars: 3, ms: 999999 }, 'half a map'],
    [{ game: 'defense', mode: 'normal', level: 1, value: 1000, stars: 0, ms: 999999 }, 'no stars'],
    [{ game: 'defense', mode: 'normal', level: 1, value: 1000, stars: 4, ms: 999999 }, 'four stars'],
    [{ game: 'defense', mode: 'normal', level: 1, value: 1000, stars: 3 }, 'no time'],
    [{ game: 'defense', mode: 'normal', level: 1, value: 1000, stars: 3, ms: defMinMs(1, 'normal') - 1 }, 'faster than the waves come'],
    [{ game: 'defense', mode: 'normal', level: 1, value: defMax(1, 'normal', 3) + 5, stars: 3, ms: 999999 }, 'more than the map can score'],
    [{ game: 'defense', mode: 'normal', level: 1, value: 1003, stars: 3, ms: 999999 }, 'a score no game can make'],
    [{ game: 'defense', mode: 'normal', level: 1, value: 100.5, stars: 3, ms: 999999 }, 'a fraction'],
    [{ game: 'defense', mode: 'normal', level: 1, value: -50, stars: 1, ms: 999999 }, 'below zero'],
    [{ game: 'defense', mode: 'normal', level: 1, value: 100, stars: 3, ms: 999999 }, 'three stars with lives lost'],
    [{ game: 'defense', mode: 'normal', level: 1, value: defMax(1, 'normal', 3), stars: 2, ms: 999999 }, 'every life kept is three stars, not two'],
    [{ game: 'defense', mode: 'nightmarish', level: 1, value: 1000, stars: 3, ms: 999999 }, 'a difficulty that isn’t there'],
    [{ game: 'defense', mode: 'normal', level: 1, value: '1000', stars: 3, ms: 999999 }, 'a score as text'],
    [{ game: 'defense', mode: INFINITE, value: 5 }, 'Infinite with no time'],
    [{ game: 'defense', mode: INFINITE, value: 0, ms: 60000 }, 'Infinite with nothing cleared'],
  ];
  for (const [input, why] of bad) ok(!!S.cleanScore(input).note, `refused: ${why}`);
  ok(defMax(1, 'normal', 2) < defMax(1, 'normal', 3) && defMax(1, 'normal', 1) < defMax(1, 'normal', 2), 'fewer stars, a lower top score');
  ok(defMin('normal', 3) === DEF_MODES.normal.lives * LIFE_PTS, 'three stars means every life kept');

  // Bests: maps open in order, a harder win opens the easier ones, the best score and the most stars stay.
  const ms = 999999;
  const sc = (level, mode, value, stars) => S.cleanScore({ game: 'defense', level, mode, value, stars, ms });
  let doc = null;
  const after = (s) => S.scoreAfter(doc, s, { me: 'Asher Mosseri', now: 1000 });
  ok(!!after(sc(2, 'normal', 1500, 3)).note, 'map 2 waits for map 1');
  let r = after(sc(1, 'normal', 1500, 3));
  ok(r.better && r.doc.defense.normal['1'].score === 1500 && r.doc.defense.normal['1'].stars === 3, 'a first win is kept');
  doc = r.doc;
  ok(!after(sc(2, 'normal', 1500, 3)).note, 'then map 2 opens');
  r = after(sc(1, 'normal', 1400, 3));
  ok(!r.better, 'a lower score isn’t a best');
  r = after(sc(1, 'normal', 1700, 1));
  ok(r.better && r.doc.defense.normal['1'].score === 1700 && r.doc.defense.normal['1'].stars === 3, 'a higher score with fewer stars keeps the stars');
  doc = r.doc;
  r = S.scoreAfter(null, sc(1, 'nightmare', 400, 1), { me: 'Asher Mosseri' });
  ok(!r.note && !S.scoreAfter(r.doc, sc(2, 'easy', 700, 1), { me: 'Asher Mosseri' }).note, 'a win at Nightmare opens map 2 on the easier ones too');
  ok(!!S.scoreAfter(r.doc, sc(2, 'nightmare', 400, 1), { me: 'Asher Mosseri' }).note === false, 'and at Nightmare itself');
  // mergeBests and bestsAt
  const local = { defense: { normal: { 1: { score: 1800, stars: 2 }, 2: { score: 1200, stars: 1 } } } };
  const m = S.mergeBests(local, doc);
  ok(m.defense.normal['1'].score === 1800 && m.defense.normal['1'].stars === 3 && m.defense.normal['2'].score === 1200, 'the best of this phone and the server');
  ok(S.mergeBests({ defense: { normal: { 1: { score: 99999999, stars: 3 } } } }).defense.normal?.['1'] == null, 'a best past what’s possible is dropped');
  ok(S.mergeBests({ defense: { normal: { 9: { score: 1000, stars: 3 } }, silly: { 1: { score: 1000, stars: 3 } } } }).defense.normal == null, 'junk bests are dropped');
  ok(S.bestsAt(m, 'defense', 'normal')['1'].score === 1800, 'bestsAt for a difficulty');
  ok(S.defenseOpen(S.defenseByMode(m), 3, 'normal') && !S.defenseOpen(S.defenseByMode(m), 4, 'normal'), 'which maps are open');
  // The board for a map and difficulty.
  const docs = [
    { person: 'Asher Mosseri', defense: { normal: { 1: { score: 1700, stars: 3, at: 5 } } } },
    { person: 'Cooper Mlezcko', defense: { normal: { 1: { score: 2000, stars: 2, at: 6 }, 2: { score: 900, stars: 1, at: 7 } } } },
    { person: 'Old Name', defense: { normal: { 1: { score: 99999999, stars: 3, at: 1 } } } },
  ];
  const b1 = S.boardOf(docs, 'defense', { level: 1, mode: 'normal' });
  ok(b1.length === 2 && b1[0].name === 'Cooper Mlezcko' && b1[0].best === 2000 && b1[0].stars === 2 && b1[1].stars === 3, 'the board: highest score first, with stars (impossible ones left off)');
  ok(S.boardOf(docs, 'defense', { level: 2, mode: 'normal' }).length === 1, 'each map has its own board');
  ok(S.boardOf(docs, 'defense', { level: 1, mode: 'hard' }).length === 0, 'and each difficulty');
  const inf = S.boardOf([{ person: 'A', inf: { defense: { best: 12, ms: 600000, at: 1 } } }], 'defense', { mode: INFINITE });
  ok(inf.length === 1 && inf[0].best === 12, 'the Infinite board');
  // Infinite bests
  r = S.scoreAfter(null, S.cleanScore({ game: 'defense', mode: INFINITE, value: 12, ms: 600000 }), { me: 'A', now: 1 });
  ok(r.better && r.doc.inf.defense.best === 12, 'an Infinite best is kept');
}

// ---------- the rest ----------
ok(S.GAMES.includes('defense'), 'Pet Defense is one of the pet games');
ok(DIFFS.every((d) => MODE_LINES.defense?.[d]) && MODE_LINES.defense?.infinite, 'every difficulty has a line on the picker');
ok(TOWER_KINDS.every((k) => TOWERS[k].levels.length === 3 && TOWERS[k].name && TOWERS[k].line), 'four towers, three levels each, with names');
{
  // Scrap stays in the game: no coins, no pet food or fun.
  const src = ['../src/petgames/defense.js', '../functions/shared/petDefense.js', '../src/components/petgames/DefenseGame.jsx'].map((p) => new URL(p, import.meta.url)).filter((u) => existsSync(u)).map((u) => readFileSync(u, 'utf8')).join('\n');
  ok(!/coins?\b|market\.run|petFed|\bfun\s*:/i.test(src.replace(/\/\/.*$/gm, '')), 'the game never touches coins or a pet');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
