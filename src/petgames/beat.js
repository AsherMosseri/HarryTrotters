// The rules of Beat Run, Beat Pads and Pit Drums (3.8): judging your presses
// against a chart (shared/beatGames.js), with Pet Jam's timing windows,
// points, combo, health and difficulties (jam.js), so the whole family
// plays the same. Plain JS with no screen, so scripts/test-rhythm-games.mjs
// can play it.
//
// A press says where it came from (src: a key or a finger, so letting go of
// that one ends its hold) and what it can hit: a lane (Run 0 jump, 1 duck;
// Pit Drums 0 left, 1 right), or any target (-1), with a spot on the play
// area for Beat Pads (x, y and how far a target reaches, r). A drumroll
// counts every press while it lasts (either paw) and is judged at its end.

import { POINTS, gradeOf, accuracyOf } from '../../functions/shared/petjam.js';
import { rollPoints } from '../../functions/shared/beatGames.js';
import { HEALTH, HOLD_GRACE, judgmentFor, playRules, windowsFor } from './jam.js';

export { WINDOWS, HOLD_GRACE, playRules, speedFor } from './jam.js';

// The words Low and High at the bottom corners of the screen (.pb-sides in
// petgames.css): how far up they start and how tall they are.
export const SIDE_LABEL = { bottom: 56, height: 18 };
// Where the pet stands in Pit Drums (the middle of its feet): beside the left
// drum, and above the word Low, which it used to stand on.
export function drumsPet(L) {
  return { x: Math.max(L.cs * 0.55 + 8, L.x[0] - L.laneW / 2 - L.cs * 0.6), y: Math.min(L.floorY, L.h - SIDE_LABEL.bottom - SIDE_LABEL.height - 4) };
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));

// A fresh run of a chart. rate: song speed (practice 0.5-1); noFail: health
// can't end it (practice); ghostTap: a press with nothing to hit is fine.
export function newBeatRun(chart, { rate = 1, noFail = false, ghostTap = true, diff = 'normal' } = {}) {
  const drain = playRules(diff).drain;
  const notes = chart.notes.map((n, i) => ({
    i,
    lane: n.lane,
    kind: n.kind,
    t: n.t / rate,
    hold: n.hold / rate,
    end: (n.t + n.hold) / rate,
    need: n.need || 0,
    hits: 0,
    x: n.x,
    y: n.y,
    path: n.path,
    big: !!n.big,
    src: n.src,
    state: 'wait', // wait, hit, held, done, drop, miss, roll (a drumroll going on)
    err: 0,
  }));
  const last = notes.reduce((m, n) => Math.max(m, n.end), 0);
  return {
    chart,
    rate,
    noFail,
    ghostTap,
    win: windowsFor(diff),
    drain,
    notes,
    ptr: 0,
    held: new Map(), // src → note
    score: 0,
    judged: 0,
    combo: 0,
    maxCombo: 0,
    counts: { perfect: 0, great: 0, good: 0, miss: 0 },
    drops: 0,
    ghosts: 0,
    health: HEALTH.start,
    status: 'play',
    t: -Infinity,
    endT: Math.max(last, chart.seconds / rate) + 0.4,
  };
}

function hurt(s, dh) {
  s.health = clamp01(s.health + dh);
  if (s.health <= 0 && !s.noFail && s.status === 'play') s.status = 'failed';
}
const near = (n, x, y, r) => n.x == null || x == null || Math.hypot(n.x - x, n.y - y) <= r;

// You pressed at time t. input: { lane, src, x, y, r }. Returns { kind:
// 'perfect' | 'great' | 'good', err, note } for a hit, { kind: 'roll', note }
// for a drumroll hit, { kind: 'ghost' } for nothing near, or null.
export function press(s, t, input = {}) {
  if (s.status !== 'play') return null;
  const { lane = -1, src = 'any', x = null, y = null, r = 0.1 } = input;
  const busy = s.held.has(src);
  let note = null;
  if (!busy) {
    for (let k = s.ptr; k < s.notes.length; k++) {
      const n = s.notes[k];
      if (n.t - t > s.win.good) break;
      if (n.state !== 'wait' || n.kind === 'roll' || t - n.t > s.win.good) continue;
      if (n.lane !== -1 && lane !== -1 && n.lane !== lane) continue;
      if (!near(n, x, y, r)) continue;
      // Notes held by another finger or key can't be pressed again.
      note = n;
      break;
    }
  }
  // A drumroll going on counts the press (and a hit note counts for it too).
  const roll = rollAt(s, t);
  if (roll) roll.hits++;
  if (!note) {
    if (roll) return { kind: 'roll', note: roll, lane };
    s.ghosts++;
    if (!s.ghostTap) {
      s.combo = 0;
      hurt(s, HEALTH.ghost * s.drain);
      return { kind: 'ghost', lane, hurt: true };
    }
    return { kind: 'ghost', lane, hurt: false };
  }
  const err = t - note.t;
  const kind = judgmentFor(err, s.win);
  note.err = err;
  note.kind2 = kind;
  note.state = note.hold > 0 ? 'held' : 'hit';
  if (note.hold > 0) s.held.set(src, note);
  s.counts[kind]++;
  s.score += POINTS[kind];
  s.judged++;
  s.combo++;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  hurt(s, HEALTH[kind]);
  return { kind, err, note, lane: note.lane };
}
function rollAt(s, t) {
  for (let k = s.ptr; k < s.notes.length; k++) {
    const n = s.notes[k];
    if (n.t - t > s.win.good) break;
    if (n.kind === 'roll' && (n.state === 'wait' || n.state === 'roll') && t >= n.t - s.win.good && t <= n.end + s.win.good) {
      n.state = 'roll';
      return n;
    }
  }
  return null;
}

// You let go (of the key or finger src) at time t: ends its hold.
export function release(s, t, src = 'any') {
  const n = s.held.get(src);
  if (!n) return null;
  s.held.delete(src);
  if (t >= n.end - HOLD_GRACE) return finishHold(s, n);
  n.state = 'drop';
  s.drops++;
  s.judged++;
  s.combo = 0;
  hurt(s, HEALTH.drop * s.drain);
  return { kind: 'drop', note: n, lane: n.lane };
}
function finishHold(s, n) {
  n.state = 'done';
  s.score += POINTS.perfect;
  s.judged++;
  hurt(s, HEALTH.tail);
  return { kind: 'tail', note: n, lane: n.lane };
}
function finishRoll(s, n) {
  const pts = rollPoints(n.hits, n.need);
  const kind = pts === POINTS.perfect ? 'perfect' : pts === POINTS.great ? 'great' : pts === POINTS.good ? 'good' : 'miss';
  n.state = kind === 'miss' ? 'miss' : 'done';
  n.kind2 = kind;
  s.counts[kind]++;
  s.score += pts;
  s.judged++;
  if (kind === 'miss') {
    s.combo = 0;
    hurt(s, HEALTH.miss * s.drain);
  } else {
    s.combo++;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    hurt(s, HEALTH[kind]);
  }
  return { kind: kind === 'miss' ? 'miss' : 'rollEnd', judged: kind, note: n, lane: -1 };
}

// Moves the song to time t: notes that went by are missed, holds held to
// the end finish, drumrolls that ended are judged. Returns what happened.
export function advance(s, t) {
  const out = [];
  if (s.status !== 'play') return out;
  const dt = Number.isFinite(s.t) ? Math.max(0, t - s.t) : 0;
  s.t = t;
  for (const [src, h] of [...s.held]) {
    if (t >= h.end) {
      s.held.delete(src);
      out.push(finishHold(s, h));
    } else hurt(s, HEALTH.holdPerSec * dt);
  }
  let k = s.ptr;
  for (let j = s.ptr; j < s.notes.length; j++) {
    const n = s.notes[j];
    if (n.t - t > s.win.good + 1) break;
    if (n.kind === 'roll') {
      if ((n.state === 'wait' || n.state === 'roll') && t > n.end + s.win.good) out.push(finishRoll(s, n));
    } else if (n.state === 'wait' && t - n.t > s.win.good) {
      n.state = 'miss';
      n.kind2 = 'miss';
      s.counts.miss++;
      s.judged += n.hold > 0 ? 2 : 1;
      s.combo = 0;
      hurt(s, HEALTH.miss * s.drain);
      out.push({ kind: 'miss', note: n, lane: n.lane });
    }
  }
  // Past notes that are all settled can be skipped next time.
  while (k < s.notes.length && s.notes[k].state !== 'wait' && s.notes[k].state !== 'roll' && s.notes[k].state !== 'held') k++;
  s.ptr = k;
  if (s.status === 'play' && t >= s.endT && s.held.size === 0) s.status = 'done';
  return out;
}

export const liveAccuracy = (s) => (s.judged ? accuracyOf(s.score, s.judged * POINTS.perfect) : 100);

export function resultOf(s) {
  const max = s.chart.max;
  return {
    score: s.score,
    max,
    t: Number.isFinite(s.t) ? Math.max(0, s.t) : 0,
    accuracy: accuracyOf(s.score, max),
    grade: gradeOf(s.score, max),
    fullCombo: s.status !== 'failed' && s.counts.miss === 0 && s.drops === 0,
    maxCombo: s.maxCombo,
    counts: { ...s.counts },
    drops: s.drops,
    failed: s.status === 'failed',
  };
}

// A perfect player: every note dead on (a target right on its spot, each
// hold to its end, each drumroll mashed evenly). For tests and the screen checks.
export function autoPlay(s, step = 1 / 120, until = s.endT + 1) {
  const plan = [];
  s.notes.forEach((n) => {
    if (n.kind === 'roll') for (let i = 0; i < n.need; i++) plan.push({ t: n.t + ((i + 0.5) / n.need) * (n.end - n.t), n, roll: true });
    else plan.push({ t: n.t, n });
  });
  plan.sort((a, b) => a.t - b.t || a.n.i - b.n.i);
  let k = 0;
  let id = 0;
  const holding = new Map();
  for (let t = -1; s.status === 'play' && t < until; t += step) {
    while (k < plan.length && plan[k].t <= t) {
      const p = plan[k++];
      const src = `bot${id++}`;
      if (p.roll) press(s, p.t, { lane: -1, src });
      else {
        press(s, p.n.t, { lane: p.n.lane, src, x: p.n.x, y: p.n.y, r: 0.01 });
        if (p.n.hold > 0) holding.set(src, p.n.end);
      }
    }
    for (const [src, end] of holding)
      if (t >= end) {
        holding.delete(src);
        release(s, end, src);
      }
    advance(s, t);
  }
  return s;
}
