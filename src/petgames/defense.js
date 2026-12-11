// Pet Defense (3.11): the game itself, as plain math (no DOM), so the game
// screen and scripts/test-pet-defense.mjs run exactly the same thing. The
// maps, towers, junk, waves and difficulties are in
// functions/shared/petDefense.js.
//
// Fixed steps of DT. Everything is decided by the map, the mode and what
// you do (no luck), so the same moves always play out the same way.
//
//   g = newDefense({ map, mode })
//   act(g, { do: 'build', pad, kind } | { do: 'upgrade', pad } | { do: 'sell', pad }
//          | { do: 'pet', pad } | { do: 'start' } | { do: 'next' })  → '' or why not
//   step(g)   one DT
//
// g.status: ready (place towers, then Start) → go → won | lost.
// g.events: what happened this step (for sounds and effects), cleared by step.
import { CHAIN_HOP, COLS, DEF_INF_MAP, JUNK, LIFE_PTS, LOB_TIME, PET, ROWS, SELL_BACK, TOWERS, defRules, mapOf, starsFor, waveBonus, waveOf } from '../../functions/shared/petDefense.js';
import { INFINITE, modeOr } from '../../functions/shared/petModes.js';

export const DT = 1 / 60;
export { COLS, ROWS };
// After a wave has all come out: the next one starts when the board is
// clear, or this long after the last one came out, whichever is first.
export const BREAK = 8;
// Scrap for sending the next wave early: for each second left of the wait.
export const EARLY_SCRAP = 1;

// A lane's points with the distance along it to each.
function laneOf(points) {
  const segs = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    segs.push({ x0, y0, x1, y1, len, at: total });
    total += len;
  }
  return { points, segs, total };
}
// Where on a lane something is after going d along it.
export function posAt(lane, d) {
  if (d <= 0) return { x: lane.points[0][0], y: lane.points[0][1] };
  for (const s of lane.segs) {
    if (d <= s.at + s.len) {
      const f = (d - s.at) / s.len;
      return { x: s.x0 + (s.x1 - s.x0) * f, y: s.y0 + (s.y1 - s.y0) * f };
    }
  }
  const [x, y] = lane.points[lane.points.length - 1];
  return { x, y };
}
// Every pad of a map: the tower pads, then the pet's own spot.
export const padsOf = (map) => [...map.pads, map.pet];

export function newDefense({ map = 1, mode = 'normal' } = {}) {
  const m = modeOr(mode);
  const id = m === INFINITE ? DEF_INF_MAP : map;
  const M = mapOf(id) || mapOf(1);
  const R = defRules(m, 1);
  const pads = padsOf(M);
  return {
    mapId: M.id,
    map: M,
    mode: m,
    lanes: M.lanes.map(laneOf),
    pads,
    t: 0,
    status: 'ready',
    wave: 0, // waves started
    waves: m === INFINITE ? 0 : R.waves, // 0: no end
    waveT: 0, // seconds since the current wave started
    current: null, // the current wave: { spawns, dur, next (index) }
    waitLeft: 0, // seconds until the next wave starts on its own (once this one is all out)
    cleared: 0, // waves fully dealt with (Infinite's score)
    junk: [],
    towers: {}, // pad index → { kind, level, cd, aim, spent }
    pet: { pad: pads.length - 1, from: null, moveLeft: 0, cd: 0, bark: PET.bark, aim: 0 },
    shots: [], // for the screen: { kind, x0, y0, x1, y1, life, ... }
    lobs: [], // gears in the air: { x, y, left, dmg, splash, pierce }
    lives: R.lives,
    livesStart: R.lives,
    scrap: R.scrap,
    score: 0,
    stopped: 0,
    leaked: 0,
    spent: 0,
    nextId: 1,
    events: [],
    stars: 0,
  };
}

const towerAt = (g, pad) => g.towers[pad] || null;
export const levelOf = (t) => TOWERS[t.kind].levels[t.level - 1];
export const upgradeCost = (t) => (t.level < 3 ? TOWERS[t.kind].levels[t.level].cost : null);
export const sellValue = (t) => Math.floor(t.spent * SELL_BACK);
const padXY = (g, i) => ({ x: g.pads[i][0] + 0.5, y: g.pads[i][1] + 0.5 });
export const petXY = (g) => {
  const to = padXY(g, g.pet.pad);
  if (!g.pet.moveLeft || g.pet.from == null) return to;
  const from = padXY(g, g.pet.from);
  const f = 1 - g.pet.moveLeft / PET.move;
  return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, hop: Math.sin(f * Math.PI) };
};

// What you do. '' when done, or why not (for the screen).
export function act(g, a) {
  if (g.status === 'won' || g.status === 'lost') return 'The game is over.';
  const pad = a.pad;
  const okPad = Number.isInteger(pad) && pad >= 0 && pad < g.pads.length;
  if (a.do === 'start') {
    if (g.status !== 'ready') return 'Already going.';
    g.status = 'go';
    startWave(g);
    return '';
  }
  if (a.do === 'next') {
    if (g.status !== 'go' || !g.current || g.current.next < g.current.spawns.length || g.waveT < g.current.dur) return 'Not yet.';
    if (g.waves && g.wave >= g.waves) return 'That was the last wave.';
    g.scrap += Math.round(g.waitLeft * EARLY_SCRAP);
    startWave(g);
    return '';
  }
  if (!okPad) return 'Pick a spot.';
  if (a.do === 'build') {
    const T = TOWERS[a.kind];
    if (!T) return 'Pick a tower.';
    if (towerAt(g, pad)) return 'Something is already there.';
    if (g.pet.pad === pad || g.pet.from === pad) return 'Your pet is there.';
    const cost = T.levels[0].cost;
    if (g.scrap < cost) return 'Not enough scrap.';
    g.scrap -= cost;
    g.spent += cost;
    g.towers[pad] = { kind: a.kind, level: 1, cd: 0.2, aim: 0, spent: cost };
    g.events.push({ e: 'build', pad });
    return '';
  }
  if (a.do === 'upgrade') {
    const t = towerAt(g, pad);
    if (!t) return 'Nothing to upgrade.';
    const cost = upgradeCost(t);
    if (cost == null) return 'It’s as good as it gets.';
    if (g.scrap < cost) return 'Not enough scrap.';
    g.scrap -= cost;
    g.spent += cost;
    t.spent += cost;
    t.level++;
    g.events.push({ e: 'upgrade', pad });
    return '';
  }
  if (a.do === 'sell') {
    const t = towerAt(g, pad);
    if (!t) return 'Nothing to sell.';
    g.scrap += sellValue(t);
    delete g.towers[pad];
    g.events.push({ e: 'sell', pad });
    return '';
  }
  if (a.do === 'pet') {
    if (towerAt(g, pad)) return 'A tower is there.';
    if (pad === g.pet.pad) return '';
    g.pet.from = g.pet.pad;
    g.pet.pad = pad;
    g.pet.moveLeft = PET.move;
    g.events.push({ e: 'pet', pad });
    return '';
  }
  return 'What?';
}

function startWave(g) {
  g.wave++;
  const bonus = waveBonus(g.mode, g.wave);
  g.scrap += bonus;
  const w = waveOf(g.mapId, g.mode, g.wave);
  g.current = { ...w, next: 0 };
  g.waveT = 0;
  g.waitLeft = BREAK;
  g.events.push({ e: 'wave', n: g.wave, bonus });
}

function spawn(g, s) {
  const j = JUNK[s.kind];
  const lane = g.lanes[s.lane] || g.lanes[0];
  const p = posAt(lane, 0);
  g.junk.push({
    id: g.nextId++,
    kind: s.kind,
    lane: s.lane,
    d: 0,
    x: p.x,
    y: p.y,
    hp: s.hp,
    max: s.hp,
    speed: s.speed,
    scrap: s.scrap,
    armor: j.armor,
    air: j.air,
    slow: 0,
    slowLeft: 0,
    stun: 0,
    hit: 0,
    wave: g.wave,
  });
}

const inRange = (x, y, r, j) => (j.x - x) ** 2 + (j.y - y) ** 2 <= r * r;
// The one furthest along (nearest the door) in range, or null.
function firstIn(g, x, y, r, air) {
  let best = null;
  for (const j of g.junk) {
    if (j.hp <= 0 || (j.air && !air) || j.d <= 0.05) continue;
    if (!inRange(x, y, r, j)) continue;
    const left = g.lanes[j.lane].total - j.d;
    if (!best || left < best.left) best = { j, left };
  }
  return best?.j || null;
}
function hurt(g, j, dmg, pierce = 0) {
  if (j.hp <= 0) return;
  const real = Math.max(1, dmg - Math.max(0, j.armor - pierce));
  j.hp -= real;
  j.hit = 0.12;
  if (j.hp <= 0) {
    g.scrap += j.scrap;
    g.score += JUNK[j.kind].pts;
    g.stopped++;
    g.events.push({ e: 'stop', kind: j.kind, x: j.x, y: j.y });
  }
}

export function step(g) {
  g.events = [];
  if (g.status !== 'go') return;
  g.t += DT;
  g.waveT += DT;
  // Junk comes out.
  const w = g.current;
  if (w) {
    while (w.next < w.spawns.length && w.spawns[w.next].t <= g.waveT) spawn(g, w.spawns[w.next++]);
  }
  // Junk moves.
  for (const j of g.junk) {
    if (j.hp <= 0) continue;
    if (j.hit > 0) j.hit -= DT;
    if (j.stun > 0) {
      j.stun -= DT;
      continue;
    }
    const slow = j.slowLeft > 0 ? j.slow : 0;
    if (j.slowLeft > 0) j.slowLeft -= DT;
    j.d += j.speed * (1 - slow) * DT;
    const lane = g.lanes[j.lane];
    const p = posAt(lane, j.d);
    j.x = p.x;
    j.y = p.y;
    if (j.d >= lane.total) {
      j.hp = 0;
      j.leaked = true;
      const cost = JUNK[j.kind].lives;
      g.lives = Math.max(0, g.lives - cost);
      g.leaked++;
      g.events.push({ e: 'leak', kind: j.kind, lives: cost });
    }
  }
  // Towers.
  for (const [k, t] of Object.entries(g.towers)) {
    const L = levelOf(t);
    const T = TOWERS[t.kind];
    const { x, y } = padXY(g, Number(k));
    t.cd -= DT;
    if (t.cd > 0) continue;
    if (t.kind === 'coil') {
      let any = false;
      for (const j of g.junk) {
        if (j.hp <= 0 || !inRange(x, y, L.range, j) || j.d <= 0.05) continue;
        any = true;
        j.slow = Math.max(j.slowLeft > 0 ? j.slow : 0, L.slow);
        j.slowLeft = 0.7;
        hurt(g, j, L.dmg);
      }
      t.cd = 1 / L.rate;
      if (any) g.shots.push({ kind: 'coil', x0: x, y0: y, r: L.range, life: 0.35, max: 0.35 });
      continue;
    }
    const target = firstIn(g, x, y, L.range, T.air);
    if (!target) {
      t.cd = 0;
      continue;
    }
    t.cd = 1 / L.rate;
    t.aim = Math.atan2(target.y - y, target.x - x);
    if (t.kind === 'bolt') {
      g.shots.push({ kind: 'bolt', x0: x, y0: y, x1: target.x, y1: target.y, life: 0.09, max: 0.09 });
      hurt(g, target, L.dmg);
      g.events.push({ e: 'shot', kind: 'bolt' });
    } else if (t.kind === 'arc') {
      const hitList = [target];
      let last = target;
      while (hitList.length < L.chain) {
        let next = null;
        let nd = Infinity;
        for (const j of g.junk) {
          if (j.hp <= 0 || hitList.includes(j) || j.d <= 0.05) continue;
          const d = (j.x - last.x) ** 2 + (j.y - last.y) ** 2;
          if (d <= CHAIN_HOP * CHAIN_HOP && d < nd) {
            nd = d;
            next = j;
          }
        }
        if (!next) break;
        hitList.push(next);
        last = next;
      }
      const pts = [[x, y], ...hitList.map((j) => [j.x, j.y])];
      g.shots.push({ kind: 'arc', pts, life: 0.18, max: 0.18 });
      hitList.forEach((j, i) => hurt(g, j, i ? Math.round(L.dmg * 0.8) : L.dmg, 2));
      g.events.push({ e: 'shot', kind: 'arc' });
    } else if (t.kind === 'lobber') {
      // Aimed where the target will be when the gear lands.
      const lane = g.lanes[target.lane];
      const ahead = target.stun > 0 ? target.d : target.d + target.speed * (1 - (target.slowLeft > 0 ? target.slow : 0)) * LOB_TIME;
      const p = posAt(lane, ahead);
      g.lobs.push({ x0: x, y0: y, x: p.x, y: p.y, left: LOB_TIME, dmg: L.dmg, splash: L.splash, pierce: L.pierce });
      g.events.push({ e: 'shot', kind: 'lobber' });
    }
  }
  // Gears land.
  for (const l of g.lobs) {
    l.left -= DT;
    if (l.left > 0) continue;
    for (const j of g.junk) if (j.hp > 0 && !j.air && j.d > 0.05 && inRange(l.x, l.y, l.splash, j)) hurt(g, j, l.dmg, l.pierce);
    g.shots.push({ kind: 'boom', x0: l.x, y0: l.y, r: l.splash, life: 0.3, max: 0.3 });
    g.events.push({ e: 'boom' });
  }
  g.lobs = g.lobs.filter((l) => l.left > 0);
  // The pet.
  const pet = g.pet;
  if (pet.moveLeft > 0) {
    pet.moveLeft = Math.max(0, pet.moveLeft - DT);
    if (!pet.moveLeft) pet.from = null;
  } else {
    const { x, y } = padXY(g, pet.pad);
    pet.cd -= DT;
    pet.bark -= DT;
    if (pet.bark <= 0) {
      let any = false;
      for (const j of g.junk) {
        if (j.hp > 0 && j.d > 0.05 && inRange(x, y, PET.range, j)) {
          j.stun = Math.max(j.stun, PET.stun);
          any = true;
        }
      }
      if (any) {
        pet.bark = PET.bark;
        g.shots.push({ kind: 'bark', x0: x, y0: y, r: PET.range, life: 0.5, max: 0.5 });
        g.events.push({ e: 'bark' });
      } else pet.bark = 0;
    }
    if (pet.cd <= 0) {
      const target = firstIn(g, x, y, PET.range, PET.air);
      if (target) {
        pet.cd = 1 / PET.rate;
        pet.aim = target.x < x ? -1 : 1;
        hurt(g, target, PET.dmg);
        g.shots.push({ kind: 'nip', x0: x, y0: y, x1: target.x, y1: target.y, life: 0.15, max: 0.15 });
        g.events.push({ e: 'nip' });
      } else pet.cd = 0;
    }
  }
  for (const s of g.shots) s.life -= DT;
  g.shots = g.shots.filter((s) => s.life > 0);
  g.junk = g.junk.filter((j) => j.hp > 0);
  // Lost?
  if (g.lives <= 0) {
    g.status = 'lost';
    g.events.push({ e: 'lost' });
    return;
  }
  // A wave is dealt with once all of it has come out and none of it is left
  // (in order: a wave doesn't count before the one ahead of it).
  while (g.cleared < g.wave) {
    const k = g.cleared + 1;
    if (k === g.wave && (!w || w.next < w.spawns.length)) break;
    if (g.junk.some((j) => j.wave === k)) break;
    g.cleared = k;
    g.events.push({ e: 'cleared', n: k });
  }
  // The next wave, or the end.
  if (w && w.next >= w.spawns.length && g.waveT >= w.dur) {
    const clear = !g.junk.length && !g.lobs.length;
    g.waitLeft = Math.max(0, g.waitLeft - DT);
    if (g.waves && g.wave >= g.waves) {
      if (clear) win(g);
      return;
    }
    if (clear || g.waitLeft <= 0) startWave(g);
  }
}

function win(g) {
  g.status = 'won';
  g.stars = starsFor(g.lives, g.livesStart);
  g.score += g.lives * LIFE_PTS;
  g.events.push({ e: 'won' });
}

// Run until something happens (tests): steps until the status changes or `sec` passes.
export function runFor(g, sec) {
  const n = Math.round(sec / DT);
  for (let i = 0; i < n && (g.status === 'go' || g.status === 'ready'); i++) step(g);
}
// How a finished run is sent: { value, stars, ms } (a win), or Infinite's { value: waves cleared, ms }.
export function resultOf(g) {
  const ms = Math.max(1000, Math.round(g.t * 1000));
  if (g.mode === INFINITE) return { value: g.cleared, ms };
  return g.status === 'won' ? { value: g.score, stars: g.stars, ms } : null;
}
