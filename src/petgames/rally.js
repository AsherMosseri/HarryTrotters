// Pet Rally's physics (3.2, rebuilt in 3.5): a little car with two sprung
// wheels on a side-view track (functions/shared/petRally.js builds the
// levels), with your pet riding in the seat as its own body. Plain math, no
// DOM, so the game screen and the tests (scripts/test-pet-games.mjs,
// scripts/test-pet-modes.mjs) run the very same thing. Meters and seconds,
// y up, angles counterclockwise. One fixed step (DT); the screen runs as many
// as fit in each frame, so it plays the same at any frame rate.
//
// - The body is one rigid piece (position, angle, spin). Each wheel is a
//   small mass held to its spot under the body by a spring and a damper:
//   stiff front to back, softer up and down (the suspension), with a bump
//   stop at the end of its travel.
// - A wheel touching the ground is pushed out of it, and grip turns its spin
//   into driving (limited by how hard it presses, and by the surface: ice
//   slips, mud drags).
// - Gas spins the wheels up; the motor's push back lifts the nose. Brake
//   slows them, then backs up slowly. In the air, Gas tips the car back and
//   Brake tips it forward.
// - The pet is a round body sitting in a seat: the seat pushes it up and
//   holds it front to back, and the car feels the same push back. A hard
//   landing, a big bump or a flip can lift it over the seat's rim: then it's
//   loose, flying on its own (it can still drop back into the seat). A loose
//   pet touching the ground ends the run ('fell'); so does a pet in its seat
//   touching the ground (the car flipped onto it: 'flipped'), falling into
//   the water ('splash') or no headway for 8 seconds ('stuck').
// - The difficulty (RALLY_MODES) sets the grip, the motor, how hard the
//   buttons tip the car, and the seat: Easy has a seat belt; higher up the
//   seat's rim is lower and it bounces more.
// - Moving track pieces: seesaws tip under the car's weight, pistons go up
//   and down, and old boards drop a moment after a wheel touches them.

import { extendLevel, groundAt, rallyMode } from '../../functions/shared/petRally.js';

export const DT = 1 / 240;
export const CAR = {
  g: 13.5,
  bodyM: 0.82, // (with the pet: 1, as before 3.5)
  bodyI: 0.38,
  wheelR: 0.36,
  wheelM: 0.22,
  anchors: [
    [-0.82, -0.36],
    [0.82, -0.36],
  ],
  kAlong: 2600,
  dAlong: 26,
  kSusp: 170,
  dSusp: 9,
  travel: 0.22, // how far a wheel can push up before it hits the stop
  grip: 1.15,
  drive: 2.6, // motor torque on each wheel at a standstill
  spinMax: 33, // wheel spin at top speed (rad/s): about 11.9 m/s
  brake: 5,
  reverse: 0.35, // backing up: this part of top speed
  airTilt: 10, // rad/s² from the buttons with no wheel on the ground
  groundTilt: 1.6, // a little from the buttons on the ground too
  maxSpin: 5.5,
  // Points on the body that bump the ground (body coordinates).
  hull: [
    [-1.08, -0.18],
    [1.12, -0.16],
    [-1.02, 0.32],
    [1.0, 0.24],
    [0, -0.34],
  ],
  // The pet: a ball this big and heavy, resting in the seat at `seat`
  // (body coordinates: its middle), held by these springs.
  pet: {
    m: 0.18,
    r: 0.44,
    seat: [-0.12, 0.6],
    kSeat: 900, // the seat cushion, up and down
    kSide: 420, // the seat's back and the dash, front to back
    kBelt: 1400, // the seat belt (Easy)
    slack: 0.05, // how far the belt lets it lift
    kHold: 400, // holding on: how it pulls back down (up to the mode's hold)
    cHold: 8,
  },
  // The body's box, for a loose pet landing on the car (body coordinates).
  box: { x0: -1.2, x1: 1.25, y0: -0.22, y1: 0.16 },
  // Where the pet's head was before 3.5 (kept for drawing).
  head: [-0.1, 0.8],
  headR: 0.3,
};

const rot = (x, y, c, s) => [x * c - y * s, x * s + y * c];
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// The handling for a difficulty: CAR with that mode's grip, motor and tilt,
// and its seat.
export function handling(mode) {
  const M = rallyMode(mode);
  // The seat's damping from its bounce: 0 soaks a bump up, 1 springs back.
  const zeta = clamp(0.95 - M.bounce * 1.15, 0.12, 0.95);
  const P = CAR.pet;
  return {
    ...CAR,
    grip: M.grip,
    drive: M.drive,
    spinMax: M.spinMax,
    airTilt: M.airTilt,
    belt: M.belt,
    rim: M.rim,
    toss: M.toss,
    hold: M.hold * CAR.pet.m * CAR.g,
    cSeat: 2 * zeta * Math.sqrt(P.kSeat * P.m),
    cSide: 2 * 0.6 * Math.sqrt(P.kSide * P.m),
    cBelt: 2 * 0.9 * Math.sqrt(P.kBelt * P.m),
  };
}

// The closest point on the ground to (x, y) within reach: { dist, nx, ny,
// seg } (the normal points out of the ground; seg: the segment's index), or null.
export function nearestGround(level, x, y, reach) {
  const { pts } = level;
  let lo = 0;
  let hi = pts.length - 1;
  const from = x - reach;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][0] <= from) lo = mid;
    else hi = mid;
  }
  let best = null;
  for (let i = lo; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    if (ax > x + reach) break;
    const ex = bx - ax;
    const ey = by - ay;
    const len2 = ex * ex + ey * ey || 1e-9;
    let t = ((x - ax) * ex + (y - ay) * ey) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t;
    const qy = ay + ey * t;
    let dx = x - qx;
    let dy = y - qy;
    let d = Math.hypot(dx, dy);
    // Under the ground: the normal is the segment's own (pointing up).
    const under = y < groundAt(level, x) - 1e-6;
    if (d < 1e-9 || under) {
      const l = Math.sqrt(len2);
      dx = -ey / l;
      dy = ex / l;
      if (dy < 0) {
        dx = -dx;
        dy = -dy;
      }
      d = under ? -Math.max(d, groundAt(level, x) - y) : 0;
    } else {
      dx /= d;
      dy /= d;
    }
    if (!best || d < best.dist) best = { dist: d, nx: dx, ny: dy, seg: i };
  }
  return best;
}

// A thin moving board from (ax, ay) to (bx, by), touched from above only:
// { dist, nx, ny, qx, qy } or null.
function onBoard(ax, ay, bx, by, x, y, reach) {
  if (x < Math.min(ax, bx) - reach || x > Math.max(ax, bx) + reach) return null;
  const ex = bx - ax;
  const ey = by - ay;
  const len = Math.hypot(ex, ey) || 1e-9;
  // The board's up side.
  const ux = -ey / len;
  const uy = ex / len;
  const side = (x - ax) * ux + (y - ay) * uy;
  if (side < -0.25 || side > reach) return null;
  let t = ((x - ax) * ex + (y - ay) * ey) / (len * len);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + ex * t;
  const qy = ay + ey * t;
  const dx = x - qx;
  const dy = y - qy;
  const d = Math.hypot(dx, dy);
  if (d > reach && side > 0) return null;
  // On top (or a little through it): straight up out of the board. Past an
  // end: out from the corner.
  if (side <= 0 || (t > 0 && t < 1) || d < 1e-6) {
    if (side <= 0 && (t <= 0 || t >= 1)) return null;
    return { dist: side, nx: ux, ny: uy, qx, qy };
  }
  return { dist: d, nx: dx / d, ny: dy / d, qx, qy };
}

// A piston's height and speed at time t.
export function pistonAt(p, t) {
  const w = (2 * Math.PI) / p.period;
  return { y: p.y + p.amp * Math.sin(w * t + p.phase), vy: p.amp * w * Math.cos(w * t + p.phase) };
}
// A seesaw's two ends at angle a: [x0, y0, x1, y1].
export function seesawEnds(s, a) {
  const c = Math.cos(a) * s.half;
  const n = Math.sin(a) * s.half;
  return [s.px - c, s.py - n, s.px + c, s.py + n];
}
function sawOf(D, i, s) {
  return D.saws[i] || (D.saws[i] = { a: s.tilt, w: 0 });
}
function plankOf(D, i) {
  return D.planks[i] || (D.planks[i] = { at: -1, drop: 0, vy: 0 });
}
// The moving pieces' state, for drawing: { saw(i) → angle, piston(p) → y,
// plank(i) → how far it has dropped (0: still there), shaking(i) }.
export function pieces(car, level) {
  return {
    saw: (i) => (car.dyn.saws[i] ? car.dyn.saws[i].a : level.seesaws[i].tilt),
    piston: (p) => pistonAt(p, car.t).y,
    plank: (i) => car.dyn.planks[i]?.drop || 0,
    shaking: (i) => {
      const st = car.dyn.planks[i];
      return !!st && st.at >= 0 && !st.drop;
    },
  };
}

// What's under (x, y) within reach: the ground, or a moving piece, whichever
// is closest: { dist, nx, ny, svx, svy (the surface's own speed), grip
// (× the tires'), mud, saw, plank }, or null.
function touching(car, level, x, y, reach) {
  let best = nearestGround(level, x, y, reach);
  if (best) {
    const k = level.kind[best.seg];
    best.svx = 0;
    best.svy = 0;
    best.grip = k === 'ice' ? (level.ice ?? 0.34) : k === 'mud' ? 0.95 : 1;
    best.mud = k === 'mud';
  }
  const D = car.dyn;
  for (let i = 0; i < level.seesaws.length; i++) {
    const s = level.seesaws[i];
    if (Math.abs(x - s.px) > s.half + reach + 0.5) continue;
    const st = sawOf(D, i, s);
    const [ax, ay, bx, by] = seesawEnds(s, st.a);
    const h = onBoard(ax, ay, bx, by, x, y, reach);
    if (h && (!best || h.dist < best.dist)) {
      const rx = h.qx - s.px;
      const ry = h.qy - s.py;
      best = { ...h, svx: -st.w * ry, svy: st.w * rx, grip: 1, saw: i, rx, ry };
    }
  }
  for (const p of level.pistons) {
    if (x < p.x0 - reach || x > p.x1 + reach) continue;
    const { y: py, vy } = pistonAt(p, car.t);
    const h = onBoard(p.x0, py, p.x1, py, x, y, reach);
    if (h && (!best || h.dist < best.dist)) best = { ...h, svx: 0, svy: vy, grip: 1 };
  }
  for (let i = 0; i < level.planks.length; i++) {
    const p = level.planks[i];
    if (x < p.x0 - reach || x > p.x1 + reach) continue;
    if (D.planks[i]?.drop > 0) continue;
    const h = onBoard(p.x0, p.y, p.x1, p.y, x, y, reach);
    if (h && (!best || h.dist < best.dist)) best = { ...h, svx: 0, svy: 0, grip: 1, plank: i };
  }
  return best;
}
// A wheel or the car touched a board: it starts to go.
function touchPlank(car, i) {
  const st = plankOf(car.dyn, i);
  if (st.at < 0) st.at = car.t;
}
// A push (jx, jy) on the car at the contact point pushes the seesaw back.
function pushSaw(car, level, hit, jx, jy) {
  if (hit.saw == null) return;
  const s = level.seesaws[hit.saw];
  const st = sawOf(car.dyn, hit.saw, s);
  const I = (1.6 * (2 * s.half) ** 2) / 12;
  st.w -= (hit.rx * jy - hit.ry * jx) / I;
}

export function newCar(level, mode = level?.mode || 'normal') {
  const x = level.startX;
  const gy = groundAt(level, x);
  const y = gy + CAR.wheelR - CAR.anchors[0][1] + 0.05;
  const [sx, sy] = CAR.pet.seat;
  return {
    x,
    y,
    a: 0,
    vx: 0,
    vy: 0,
    w: 0,
    wheels: CAR.anchors.map(([ax, ay]) => ({ x: x + ax, y: y + ay, vx: 0, vy: 0, spin: 0, turn: 0, ground: false, mud: false })),
    // The pet, in its seat to start with (lift: how far it's up off the seat).
    pet: { x: x + sx, y: y + sy, vx: 0, vy: 0, a: 0, w: 0, seated: true, lift: 0, out: -1, outA: 0, ground: -1 },
    mode,
    H: handling(mode),
    dyn: { saws: [], planks: [] },
    t: 0, // seconds since the start
    status: 'ready', // ready → go → won | fell | flipped | splash | stuck
    air: 0, // seconds with no wheel down
    best: x, // farthest x
    landed: 0, // how hard the last landing was (for a little shake)
  };
}

// The wind at x (+ pushes forward), gusting a little.
export function windAt(level, x, t) {
  for (const [x0, x1, f] of level.wind) if (x >= x0 && x <= x1) return f * (0.8 + 0.2 * Math.sin(t * 1.3 + x * 0.21));
  return 0;
}
const inWater = (level, x, y) => level.water.some(([x0, x1, wy]) => x > x0 && x < x1 && y < wy);

// One fixed step. input: { gas, brake } (booleans). Returns the car (changed).
// Once a run has ended it stands still, unless car.after is set: then the
// car and the pet play on with no buttons (so the screen can show the pet
// tumbling out before the "fell out" panel; see beatOver).
export function step(car, level, input = {}) {
  const ended = car.status !== 'go' && car.status !== 'ready';
  if (ended && !car.after) return car;
  if (car.status === 'ready') {
    if (!input.gas && !input.brake) return car;
    car.status = 'go';
  }
  if (level.infinite && level.x < car.x + 140) extendLevel(level, car.x + 200);
  const dt = DT;
  const C = car.H;
  // No driving once the pet is out (or the run is over).
  const hands = !ended && car.pet.seated;
  const gas = hands && !!input.gas && !input.brake;
  const brake = hands && !!input.brake && !input.gas;
  const c = Math.cos(car.a);
  const s = Math.sin(car.a);
  const wind = windAt(level, car.x, car.t);
  let fx = wind * 0.55;
  let fy = -C.g * C.bodyM;
  let tq = 0;
  let downCount = 0;

  // Springs between the body and each wheel.
  car.wheels.forEach((wh, i) => {
    const [lx, ly] = C.anchors[i];
    const [ox, oy] = rot(lx, ly, c, s);
    const ax = car.x + ox;
    const ay = car.y + oy;
    const avx = car.vx - car.w * oy;
    const avy = car.vy + car.w * ox;
    // In body axes: u along the body, v up through it.
    const dx = ax - wh.x;
    const dy = ay - wh.y;
    const du = dx * c + dy * s;
    const dv = -dx * s + dy * c;
    const rvx = avx - wh.vx;
    const rvy = avy - wh.vy;
    const ru = rvx * c + rvy * s;
    const rv = -rvx * s + rvy * c;
    const Fu = C.kAlong * du + C.dAlong * ru;
    let Fv = C.kSusp * dv + C.dSusp * rv;
    // The bump stop: a wheel pushed up past its travel meets the body.
    const comp = -dv - C.travel;
    if (comp > 0) Fv -= 2600 * comp + 40 * Math.max(0, -rv);
    const Fx = Fu * c - Fv * s;
    const Fy = Fu * s + Fv * c;
    wh.vx += (Fx / C.wheelM) * dt;
    wh.vy += (Fy / C.wheelM - C.g) * dt;
    fx -= Fx;
    fy -= Fy;
    tq -= ox * Fy - oy * Fx;
    if (wh.ground) downCount++;
  });

  // The pet: the seat pushes it, and it pushes the car back.
  const P = car.pet;
  const PP = C.pet;
  {
    const [sx, sy] = rot(PP.seat[0], PP.seat[1], c, s);
    const rx = P.x - car.x;
    const ry = P.y - car.y;
    // Where the pet is and how it moves, next to the seat (body axes).
    const dx = rx - sx;
    const dy = ry - sy;
    const du = dx * c + dy * s;
    const dv = -dx * s + dy * c;
    const rvx = P.vx - (car.vx - car.w * ry);
    const rvy = P.vy - (car.vy + car.w * rx);
    const ru = rvx * c + rvy * s;
    const rv = -rvx * s + rvy * c;
    let Fu = 0;
    let Fv = 0;
    if (!P.seated && Math.abs(du) < 0.3 && dv > -0.04 && dv < C.rim * 0.7 && rv <= 0.5) {
      // Dropped back into the seat.
      P.seated = true;
    }
    if (P.seated) {
      if (dv < 0) Fv += Math.max(0, -PP.kSeat * dv - C.cSeat * rv);
      if (C.belt && dv > PP.slack) Fv -= Math.max(0, PP.kBelt * (dv - PP.slack) + C.cBelt * rv);
      // The pet holds on (paws and claws), up to a point.
      else if (dv > 0) Fv -= Math.min(C.hold, PP.kHold * dv + PP.cHold * Math.max(0, rv));
      // The seat's back and the dash hold it less as it lifts out.
      const hold = clamp(1 - dv / C.rim, 0, 1);
      Fu = (-PP.kSide * du - C.cSide * ru) * hold;
      P.lift = dv;
      if (!C.belt && dv > C.rim) {
        P.seated = false;
        P.out = car.t;
        // How the car sat when the pet came out (for the tip afterwards).
        P.outA = Math.atan2(Math.sin(car.a), Math.cos(car.a));
        // A hard, level pop throws it over the side: over the dash, or over
        // the seat's back when it was already sliding back (toss: how far,
        // as a share of how fast it's going up). When the car is pitching
        // hard, the car's own turn already throws it.
        const dir = ru < -0.15 ? -1 : 1;
        const kick = dir * C.toss * Math.max(0, rv - 1) * clamp(1 - Math.abs(car.w) / 2, 0, 1);
        P.vx += kick * c;
        P.vy += kick * s;
        // It tumbles as it goes.
        P.w = car.w + clamp(-ru * 3 - dir * 4, -8, 8);
      }
    } else {
      // Loose: it can land on the car's body like on anything else.
      const B = C.box;
      const lu = rx * c + ry * s;
      const lv = -rx * s + ry * c;
      const gu = lu - clamp(lu, B.x0, B.x1);
      const gv = lv - clamp(lv, B.y0, B.y1);
      const d = Math.hypot(gu, gv);
      if (d < PP.r) {
        const nu = d > 1e-6 ? gu / d : 0;
        const nv = d > 1e-6 ? gv / d : 1;
        const vn = ru * nu + rv * nv;
        const k = Math.max(0, PP.kSeat * (PP.r - d) - (vn < 0 ? C.cSeat * vn : 0));
        Fu += nu * k - (ru - vn * nu) * 2;
        Fv += nv * k - (rv - vn * nv) * 2;
        // On the deck: it slides back to its seat (the deck dips toward it).
        if (nv > 0.7 && Math.abs(ru) < 0.6) Fu -= clamp(du * 4, -1, 1) * 0.6 * PP.m * C.g;
      }
    }
    if (Fu || Fv) {
      const Fx = Fu * c - Fv * s;
      const Fy = Fu * s + Fv * c;
      P.vx += (Fx / PP.m) * dt;
      P.vy += (Fy / PP.m) * dt;
      fx -= Fx;
      fy -= Fy;
      tq -= rx * Fy - ry * Fx;
    }
    P.vy -= C.g * dt;
    if (!P.seated) P.vx += ((wind * 0.1) / PP.m) * dt;
  }

  // The motor and the brakes, on the wheels; the body feels the push back.
  const J = 0.5 * C.wheelM * C.wheelR * C.wheelR;
  for (const wh of car.wheels) {
    let t = 0;
    if (gas) t = wh.spin < 0 ? C.brake : C.drive * Math.max(0, 1 - wh.spin / C.spinMax);
    else if (brake) {
      if (wh.spin > 0.6) t = -C.brake;
      else t = -C.drive * 0.8 * Math.max(0, 1 + wh.spin / (C.spinMax * C.reverse));
    } else t = -Math.sign(wh.spin) * Math.min((Math.abs(wh.spin) * J) / dt, 0.12);
    wh.spin += (t / J) * dt;
    if (wh.mud) wh.spin *= 1 - 2.2 * dt;
    if (gas || brake) tq += t * 0.55;
  }
  // Tipping from the buttons: strong in the air, a little on the ground.
  const tilt = gas ? 1 : brake ? -1 : 0;
  tq += tilt * (downCount ? C.groundTilt : C.airTilt) * C.bodyI;

  car.vx += (fx / C.bodyM) * dt;
  car.vy += (fy / C.bodyM) * dt;
  car.w += (tq / C.bodyI) * dt;
  car.w = Math.max(-C.maxSpin, Math.min(C.maxSpin, car.w)) * (1 - 0.15 * dt);
  car.vx *= 1 - (car.wheels[0].mud || car.wheels[1].mud ? 0.9 : 0.02) * dt;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.a += car.w * dt;
  P.x += P.vx * dt;
  P.y += P.vy * dt;
  P.a = P.seated ? car.a + clamp(P.lift, -0.1, 0.3) * 0.6 : P.a + P.w * dt;

  // Wheels: move, then the ground pushes back and grips.
  for (const wh of car.wheels) {
    wh.x += wh.vx * dt;
    wh.y += wh.vy * dt;
    wh.turn -= wh.spin * dt;
    wh.ground = false;
    wh.mud = false;
    const hit = touching(car, level, wh.x, wh.y, C.wheelR + 0.1);
    if (!hit || hit.dist >= C.wheelR) continue;
    wh.ground = true;
    wh.mud = !!hit.mud;
    if (hit.plank != null) touchPlank(car, hit.plank);
    const pen = C.wheelR - hit.dist;
    wh.x += hit.nx * pen;
    wh.y += hit.ny * pen;
    // Against the surface (it may be moving).
    const vn = (wh.vx - hit.svx) * hit.nx + (wh.vy - hit.svy) * hit.ny;
    let jn = 0;
    if (vn < 0) {
      jn = -vn * C.wheelM * 1.05;
      if (-vn > 4) car.landed = Math.max(car.landed, -vn);
      wh.vx -= hit.nx * vn * 1.05;
      wh.vy -= hit.ny * vn * 1.05;
    }
    // The tangent points forward (right) along the surface.
    const tx = hit.ny;
    const ty = -hit.nx;
    const slip = (wh.vx - hit.svx) * tx + (wh.vy - hit.svy) * ty - wh.spin * C.wheelR;
    const k = 1 / C.wheelM + (C.wheelR * C.wheelR) / J;
    let jt = -slip / k;
    const lim = C.grip * hit.grip * (jn + C.wheelM * C.g * Math.max(0, hit.ny) * dt);
    jt = Math.max(-lim, Math.min(lim, jt));
    wh.vx += (jt / C.wheelM) * tx;
    wh.vy += (jt / C.wheelM) * ty;
    wh.spin -= (jt * C.wheelR) / J;
    // The wheel's weight and push go into a seesaw.
    const wj = jn + C.wheelM * C.g * dt * Math.max(0, hit.ny);
    pushSaw(car, level, hit, hit.nx * wj + tx * jt, hit.ny * wj + ty * jt);
  }

  // The body's corners and belly bump the ground.
  const c2 = Math.cos(car.a);
  const s2 = Math.sin(car.a);
  for (const [lx, ly] of C.hull) {
    const [ox, oy] = rot(lx, ly, c2, s2);
    const hit = touching(car, level, car.x + ox, car.y + oy, 0.4);
    if (!hit || hit.dist >= 0.04) continue;
    if (hit.plank != null) touchPlank(car, hit.plank);
    const pen = 0.04 - hit.dist;
    car.x += hit.nx * pen;
    car.y += hit.ny * pen;
    const pvx = car.vx - car.w * oy - hit.svx;
    const pvy = car.vy + car.w * ox - hit.svy;
    const vn = pvx * hit.nx + pvy * hit.ny;
    if (vn >= 0) continue;
    const rn = ox * hit.ny - oy * hit.nx;
    const j = (-1.1 * vn) / (1 / C.bodyM + (rn * rn) / C.bodyI);
    car.vx += (j * hit.nx) / C.bodyM;
    car.vy += (j * hit.ny) / C.bodyM;
    car.w += (rn * j) / C.bodyI;
    if (-vn > 4) car.landed = Math.max(car.landed, -vn);
    // A little scrape along the ground.
    const tx = hit.ny;
    const ty = -hit.nx;
    const vt = pvx * tx + pvy * ty;
    const rt = ox * ty - oy * tx;
    let jt = -vt / (1 / C.bodyM + (rt * rt) / C.bodyI);
    const lim = 0.5 * j;
    jt = Math.max(-lim, Math.min(lim, jt));
    car.vx += (jt * tx) / C.bodyM;
    car.vy += (jt * ty) / C.bodyM;
    car.w += (rt * jt) / C.bodyI;
    pushSaw(car, level, hit, hit.nx * j + tx * jt, hit.ny * j + ty * jt);
  }

  // The moving pieces: seesaws turn (and stop at their ends), boards drop.
  for (let i = 0; i < level.seesaws.length; i++) {
    const sw = level.seesaws[i];
    const st = car.dyn.saws[i];
    if (!st) continue;
    // A heavy plank on a stiff pivot: it tips, but not too fast.
    st.w = clamp(st.w * (1 - 2.5 * dt), -0.9, 0.9);
    st.a += st.w * dt;
    if (st.a > sw.tilt) {
      st.a = sw.tilt;
      if (st.w > 0) st.w = -st.w * 0.15;
    } else if (st.a < -sw.tilt) {
      st.a = -sw.tilt;
      if (st.w < 0) st.w = -st.w * 0.15;
    }
  }
  for (let i = 0; i < car.dyn.planks.length; i++) {
    const st = car.dyn.planks[i];
    if (!st || st.at < 0 || st.drop > 20) continue;
    if (car.t - st.at > level.planks[i].hold) {
      st.vy += C.g * dt;
      st.drop += st.vy * dt + 1e-4;
    }
  }

  car.t += dt;
  car.air = car.wheels[0].ground || car.wheels[1].ground ? 0 : car.air + dt;
  // The pet touching the ground: out of the car, or in it with the car on top.
  const ph = touching(car, level, P.x, P.y, PP.r + 0.1);
  if (ph && ph.dist < PP.r * (P.seated ? 0.8 : 0.92)) P.ground = car.t;
  if (ended) {
    // After the end: a pet that's out lands, bounces a little and rolls.
    if (!P.seated && ph && ph.dist < PP.r) {
      P.x += ph.nx * (PP.r - ph.dist);
      P.y += ph.ny * (PP.r - ph.dist);
      const vn = P.vx * ph.nx + P.vy * ph.ny;
      if (vn < 0) {
        P.vx -= 1.35 * vn * ph.nx;
        P.vy -= 1.35 * vn * ph.ny;
      }
      const vt = P.vx * ph.ny - P.vy * ph.nx;
      const f = 1 - Math.min(1, 6 * dt);
      P.vx -= vt * ph.ny * (1 - f);
      P.vy += vt * ph.nx * (1 - f);
      P.w += (-vt / PP.r - P.w) * Math.min(1, 10 * dt);
    }
    return car;
  }
  // Stuck: no headway for a while (hung on an edge, or on its back).
  if (car.x > car.best + 0.4) {
    car.best = car.x;
    car.since = car.t;
  } else if (car.t - (car.since || 0) > 8) car.status = 'stuck';
  if (P.ground === car.t) car.status = P.seated ? 'flipped' : 'fell';
  else if (!P.seated && (P.y < level.killY || inWater(level, P.x, P.y))) car.status = 'fell';
  else if (car.y < level.killY || inWater(level, car.x, car.y + 0.3)) car.status = 'splash';
  else if (car.x >= level.flagX && P.seated) car.status = 'won';
  if (car.status !== 'go') car.endT = car.t;
  return car;
}

// After "fell out" or "flipped": has the screen shown enough of it to put up
// the panel? The pet that fell out: until it has landed and stopped, or
// 1.2 s after it left the seat (at least a moment after it lands). Flipped:
// a short beat. reduced (less motion): shorter. Other ends: at once.
export const BEAT = { fell: 1.2, flipped: 0.6, reduced: 0.5 };
export function beatOver(car, reduced = false) {
  const st = car.status;
  if (st !== 'fell' && st !== 'flipped') return st !== 'go' && st !== 'ready';
  const since = car.t - car.endT;
  if (reduced) return since >= (st === 'fell' ? BEAT.reduced : BEAT.reduced * 0.6);
  if (st === 'flipped') return since >= BEAT.flipped;
  const P = car.pet;
  const still = P.ground >= car.t - 0.05 && Math.hypot(P.vx, P.vy) < 0.6;
  return (still && since >= 0.3) || car.t - Math.max(0, P.out) >= BEAT.fell + 0.3 || since >= BEAT.fell;
}

// The pose to draw: body, wheels and the pet.
export function pose(car) {
  const c = Math.cos(car.a);
  const s = Math.sin(car.a);
  const [hx, hy] = rot(CAR.head[0], CAR.head[1], c, s);
  return {
    x: car.x,
    y: car.y,
    a: car.a,
    head: [car.x + hx, car.y + hy],
    pet: { x: car.pet.x, y: car.pet.y, a: car.pet.a, seated: car.pet.seated },
    wheels: car.wheels.map((w) => ({ x: w.x, y: w.y, turn: w.turn })),
  };
}

// Speed along the ground, for the speedometer (m/s).
export const speedOf = (car) => Math.hypot(car.vx, car.vy);
// How far a run got (whole meters from the start line): Infinite's score.
export const metersOf = (car, level) => Math.max(0, Math.floor(car.best - level.startX));

// ---------- drivers for the tests ----------
// The slope's angle under x.
function slopeAt(level, x) {
  return Math.atan2(groundAt(level, x + 0.6) - groundAt(level, x - 0.6), 1.2);
}
// Where the car comes down, flying from here: { x, slope }.
function landing(car, level) {
  let x = car.x;
  let y = car.y;
  let vx = car.vx;
  let vy = car.vy;
  for (let i = 0; i < 150; i++) {
    vy -= CAR.g * 0.02;
    x += vx * 0.02;
    y += vy * 0.02;
    if (y - 0.75 < groundAt(level, x)) break;
  }
  return { x, slope: slopeAt(level, x) };
}
// What's coming up within `far` meters.
export function ahead(level, x, far) {
  const out = { pit: false, saw: null, piston: false, crumble: false, cliff: false };
  for (const [x0, , , over] of level.water) if (over === 'gap' && x0 > x && x0 < x + far) out.pit = true;
  for (const s of level.seesaws) if (s.px + s.half > x - 1 && s.px - s.half < x + far) out.saw = s;
  for (const p of level.pistons) if (p.x1 > x - 1 && p.x0 < x + far) out.piston = true;
  for (const p of level.planks) if (p.x1 > x - 1 && p.x0 < x + far) out.crumble = true;
  for (const p of level.props) if (p.kind === 'edge' && p.x > x && p.x < x + far) out.cliff = true;
  return out;
}

// How fast it can take the ground ahead (over `far` meters) without flying
// off a crest: the curve's own speed limit.
function crestSpeed(level, x, far) {
  let v = Infinity;
  for (let d = 0.5; d <= far; d += 0.5) {
    const y0 = groundAt(level, x + d - 1);
    const y1 = groundAt(level, x + d);
    const y2 = groundAt(level, x + d + 1);
    const k = -(y0 - 2 * y1 + y2);
    if (k > 0.01) v = Math.min(v, Math.sqrt((CAR.g * 1.3) / k));
  }
  return v;
}

// A driver for the tests (and nothing else): mostly gas, but it reads the
// track like a careful player: full speed at jumps, easy over crests, slow
// on seesaws, pistons and before big drops, and in the air it tips the car
// to match the ground where it will land. level is optional.
export function botInput(car, level, opts = {}) {
  const a = Math.atan2(Math.sin(car.a), Math.cos(car.a));
  const air = car.air > 0.08;
  if (air) {
    const target = level ? clamp(landing(car, level).slope + (opts.aim ?? 0), -0.7, 0.6) : 0;
    const e = a - target + car.w * (opts.damp ?? 0.18);
    if (e > 0.12) return { brake: true };
    if (e < -0.12) return { gas: true };
    return {};
  }
  if (a > 0.75 && car.w > 0) return { brake: true };
  if (!level) return { gas: true };
  const v = car.vx;
  const keep = (lo, hi) => (v > hi ? { brake: true } : v < lo ? { gas: true } : {});
  const near = ahead(level, car.x, 7);
  // Seesaw: creep over the middle so it tips gently.
  if (near.saw) return keep(2.4, 3.2);
  const jump = ahead(level, car.x, opts.runUp ?? 26).pit || level.props.some((p) => p.kind === 'ramp' && p.x > car.x - 1 && p.x < car.x + (opts.runUp ?? 26) - 2);
  if (jump && !near.crumble) return { gas: true };
  if (near.piston) return keep(opts.piston ?? 3.5, (opts.piston ?? 3.5) + 1);
  if (near.cliff) return keep(opts.cliff ?? 4.5, (opts.cliff ?? 4.5) + 1);
  if (near.crumble) return { gas: true };
  const lim = crestSpeed(level, car.x, 9) * (opts.crest ?? 1);
  if (v > lim + 0.6) return { brake: true };
  if (v > lim) return {};
  return { gas: true };
}

// Runs a whole level with a driver: { status, ms, x, meters, car }.
// driver(car, level, i) → input.
export function simulate(level, driver = botInput, maxSeconds = 120, mode) {
  const car = newCar(level, mode);
  const steps = Math.round(maxSeconds / DT);
  for (let i = 0; i < steps && (car.status === 'go' || car.status === 'ready'); i++) step(car, level, driver(car, level, i));
  return { status: car.status, ms: Math.round(car.t * 1000), x: car.x, meters: metersOf(car, level), car };
}

// A copy of a car to try things on (the tests' planner).
export function cloneCar(car) {
  return {
    ...car,
    wheels: car.wheels.map((w) => ({ ...w })),
    pet: { ...car.pet },
    dyn: { saws: car.dyn.saws.map((s) => s && { ...s }), planks: car.dyn.planks.map((p) => p && { ...p }) },
  };
}
