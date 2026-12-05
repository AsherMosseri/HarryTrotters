// Pet Jam's rules (3.4): judging your presses against the chart, combo,
// accuracy, score, health, hold notes, and the rival singing its turns.
// Plain JS with no screen, so scripts/test-petjam.mjs can play it.
//
// All times are seconds of play from the song's first beat (a practice song
// at 0.5x has its notes twice as far apart). The screen feeds it the song's
// clock (the audio clock, JamGame.jsx) and the times of key presses.

import { POINTS, gradeOf, accuracyOf } from '../../functions/shared/petjam.js';

// How far off a press can be (seconds, either way) for each judgment.
export const WINDOWS = { perfect: 0.045, great: 0.09, good: 0.135 };
// How each difficulty plays (3.5), on top of its chart: windows (the
// timing windows × this), drain (misses, extra presses and early let-gos
// cost this many times the health) and speed (the slowest the notes can
// scroll, whatever the setting: 1 slow to 4 fast). Easy to Hard play as in
// 3.4. Infinite starts like Easy and takes each part's difficulty.
export const PLAY_RULES = {
  easy: { windows: 1, drain: 1, speed: 0 },
  normal: { windows: 1, drain: 1, speed: 0 },
  hard: { windows: 1, drain: 1, speed: 0 },
  harder: { windows: 1, drain: 1.3, speed: 2.4 },
  wayharder: { windows: 1, drain: 1.6, speed: 2.8 },
  impossible: { windows: 0.75, drain: 2, speed: 3.2 },
  // 3.9: way past Impossible.
  nightmare: { windows: 0.6, drain: 2.75, speed: 3.6 },
};
export const playRules = (diff) => PLAY_RULES[diff] || PLAY_RULES.normal;
export const windowsFor = (diff) => {
  const k = playRules(diff).windows;
  return { perfect: WINDOWS.perfect * k, great: WINDOWS.great * k, good: WINDOWS.good * k };
};
// The scroll speed to play at: the setting, or the difficulty's slowest.
export const speedFor = (diff, setting) => Math.max(setting, playRules(diff).speed);
export const JUDGMENTS = ['perfect', 'great', 'good', 'miss'];
// Let go of a hold this close to its end and it still counts.
export const HOLD_GRACE = 0.12;
// Health is 0 to 1 (you start in the middle; 0 ends the song unless no-fail).
export const HEALTH = { start: 0.5, perfect: 0.025, great: 0.02, good: 0.01, miss: -0.07, ghost: -0.035, drop: -0.04, tail: 0.02, holdPerSec: 0.05 };

export function judgmentFor(err, w = WINDOWS) {
  const a = Math.abs(err);
  if (a <= w.perfect + 1e-9) return 'perfect';
  if (a <= w.great + 1e-9) return 'great';
  if (a <= w.good + 1e-9) return 'good';
  return null;
}

// A run's own copy of a chart note.
const runNote = (n, i, rate, offset, drain) => ({
  i,
  who: n.who,
  lane: n.lane,
  t: (offset + n.t) / rate,
  hold: n.hold / rate,
  end: (offset + n.t + n.hold) / rate,
  jump: !!n.jump,
  midi: n.midi,
  drain,
  state: 'wait', // wait, hit (a tap), held, done (a finished hold), drop, miss
  err: 0,
});

// A fresh run of a chart. rate: song speed (practice 0.5-1), ghostTap: a
// press with no note near is fine (off: it breaks the combo and costs a
// little health), noFail: health can't end the song, diff: the difficulty
// (its timing windows and how much a miss costs, PLAY_RULES). Infinite
// starts with an empty chart ({ notes: [], seconds: Infinity }) and adds
// its parts with extendRun.
export function newRun(chart, { rate = 1, ghostTap = true, noFail = false, diff = 'normal' } = {}) {
  const drain = playRules(diff).drain;
  const notes = chart.notes.map((n, i) => runNote(n, i, rate, 0, drain));
  const lanes = [[], [], [], []];
  const rival = [];
  for (const n of notes) (n.who === 'p' ? lanes[n.lane] : rival).push(n);
  const last = notes.reduce((m, n) => Math.max(m, n.end), 0);
  return {
    chart,
    rate,
    ghostTap,
    noFail,
    win: windowsFor(diff),
    drain,
    notes,
    lanes,
    ptr: [0, 0, 0, 0],
    rival,
    rptr: 0,
    held: [null, null, null, null],
    score: 0,
    judged: 0, // items judged so far (for the live accuracy)
    combo: 0,
    maxCombo: 0,
    counts: { perfect: 0, great: 0, good: 0, miss: 0 },
    drops: 0,
    ghosts: 0,
    health: HEALTH.start,
    status: 'play', // play, done, failed
    t: -Infinity,
    endT: Math.max(last, chart.seconds / rate) + 0.4,
  };
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
function hurt(s, dh) {
  s.health = clamp01(s.health + dh);
  if (s.health <= 0 && !s.noFail && s.status === 'play') s.status = 'failed';
}
function breakCombo(s) {
  s.combo = 0;
}

// More notes for a run (Infinite's next part): chart notes at `offset`
// seconds, all after the ones it has, played at that part's difficulty.
export function extendRun(s, notes, { offset = 0, diff = 'normal' } = {}) {
  const drain = playRules(diff).drain;
  for (const n of notes) {
    const r = runNote(n, s.notes.length, s.rate, offset, drain);
    s.notes.push(r);
    (r.who === 'p' ? s.lanes[r.lane] : s.rival).push(r);
  }
}

// You pressed a lane at time t. Returns what happened:
// { kind: 'perfect' | 'great' | 'good', err, note } for a hit, { kind: 'ghost' }
// for a press with no note near, or null when the song isn't playing.
export function press(s, lane, t) {
  if (s.status !== 'play' || lane < 0 || lane > 3) return null;
  const list = s.lanes[lane];
  let k = s.ptr[lane];
  while (k < list.length && list[k].state !== 'wait') k++;
  s.ptr[lane] = k;
  // The first note still waiting in this lane, if it's close enough.
  let note = null;
  for (let j = k; j < list.length; j++) {
    const n = list[j];
    if (n.state !== 'wait') continue;
    if (n.t - t > s.win.good) break;
    if (t - n.t <= s.win.good) {
      note = n;
      break;
    }
  }
  if (!note || s.held[lane]) {
    s.ghosts++;
    if (!s.ghostTap) {
      breakCombo(s);
      hurt(s, HEALTH.ghost * s.drain);
      return { kind: 'ghost', lane, hurt: true };
    }
    return { kind: 'ghost', lane, hurt: false };
  }
  const err = t - note.t;
  const kind = judgmentFor(err, s.win);
  note.err = err;
  note.state = note.hold > 0 ? 'held' : 'hit';
  note.kind = kind;
  if (note.hold > 0) s.held[lane] = note;
  s.counts[kind]++;
  s.score += POINTS[kind];
  s.judged++;
  s.combo++;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  hurt(s, HEALTH[kind]);
  return { kind, err, note, lane };
}

// You let go of a lane at time t. Returns { kind: 'tail' | 'drop', note } when
// it ends a hold, else null.
export function release(s, lane, t) {
  const n = s.held[lane];
  if (!n) return null;
  s.held[lane] = null;
  if (t >= n.end - HOLD_GRACE) return finishHold(s, n);
  n.state = 'drop';
  s.drops++;
  s.judged++;
  breakCombo(s);
  hurt(s, HEALTH.drop * n.drain);
  return { kind: 'drop', note: n, lane };
}

function finishHold(s, n) {
  n.state = 'done';
  s.score += POINTS.perfect;
  s.judged++;
  hurt(s, HEALTH.tail);
  return { kind: 'tail', note: n, lane: n.lane };
}

// Moves the song to time t: notes that went by are missed, holds held to
// the end finish, and the rival sings its notes. Returns what happened, in
// order: [{ kind: 'miss' | 'tail' | 'rival', note, lane }].
export function advance(s, t) {
  const out = [];
  if (s.status !== 'play') return out;
  const dt = Number.isFinite(s.t) ? Math.max(0, t - s.t) : 0;
  s.t = t;
  for (let lane = 0; lane < 4; lane++) {
    const h = s.held[lane];
    if (h) {
      if (t >= h.end) {
        s.held[lane] = null;
        out.push(finishHold(s, h));
      } else hurt(s, HEALTH.holdPerSec * dt);
    }
    const list = s.lanes[lane];
    let k = s.ptr[lane];
    while (k < list.length) {
      const n = list[k];
      if (n.state !== 'wait') {
        k++;
        continue;
      }
      if (t - n.t <= s.win.good) break;
      // Missed: the note, and its hold's end too.
      n.state = 'miss';
      s.counts.miss++;
      s.judged += n.hold > 0 ? 2 : 1;
      breakCombo(s);
      hurt(s, HEALTH.miss * n.drain);
      out.push({ kind: 'miss', note: n, lane });
      k++;
    }
    s.ptr[lane] = k;
  }
  while (s.rptr < s.rival.length && s.rival[s.rptr].t <= t) {
    const n = s.rival[s.rptr++];
    n.state = n.hold > 0 ? 'held' : 'hit';
    out.push({ kind: 'rival', note: n, lane: n.lane });
  }
  for (const n of s.rival) if (n.state === 'held' && t >= n.end) n.state = 'done';
  if (s.status === 'play' && t >= s.endT && s.held.every((x) => !x)) s.status = 'done';
  return out;
}

// The live accuracy (percent) over what's been judged so far.
export const liveAccuracy = (s) => (s.judged ? accuracyOf(s.score, s.judged * POINTS.perfect) : 100);

// The end of a run: { score, max, accuracy, grade, fullCombo, maxCombo, counts, drops, failed }.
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

// A perfect player, for tests and the screen checks: presses every note of
// yours dead on and holds each hold to its end. Returns the run. until:
// when to stop (an Infinite run has no end of its own).
export function autoPlay(s, step = 1 / 120, until = s.endT + 1) {
  const mine = s.notes.filter((n) => n.who === 'p');
  let k = 0;
  const holding = new Map();
  for (let t = -1; s.status === 'play' && t < until; t += step) {
    while (k < mine.length && mine[k].t <= t) {
      const n = mine[k++];
      press(s, n.lane, n.t);
      if (n.hold > 0) holding.set(n.lane, n.end);
    }
    for (const [lane, end] of holding)
      if (t >= end) {
        holding.delete(lane);
        release(s, lane, end);
      }
    advance(s, t);
  }
  return s;
}
