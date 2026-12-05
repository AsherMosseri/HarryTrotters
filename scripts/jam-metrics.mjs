// Pet Jam: how "intentional" the charts are (3.7). Used by
// scripts/test-petjam.mjs, and on its own to compare two versions of the
// charter:  node scripts/jam-metrics.mjs [path/to/functions/shared/petjam.js]
//
// For every song and difficulty, both singers, each sung block:
// - explained: the share of notes whose lane is explained by what you hear:
//   the lane that pitch has in that block (its most usual lane there), or a
//   move that follows the tune (higher = right, lower = left, the same pitch =
//   the same lane). A second note pressed with another (a harmony) is
//   explained when it sits on the side of its pitch. A note with no pitch (a
//   drum hit) is never explained.
// - same lane: the stricter part of that: the share of notes in the lane
//   their pitch has in that block (a stable pitch-to-lane map).
// - repeats: the share of repeated blocks (the same singer, phrase and
//   chords) charted exactly like the first time.
// - jump: the average lane distance from one press to the next.
// - wild: lane jumps of 3 (one edge to the other) that are not on a leap in
//   the tune (a fourth or more), including any from a note with no pitch.
// - flat: moves to another pitch that stay in the same lane (the tune moved
//   and the chart didn't).

const LEAP = 5; // semitones: a fourth or more

// The notes pressed one after another (one per moment: the sung note, not
// the harmony or band note with it).
function mainOf(group) {
  return group.find((n) => n.src === 'lead') || group.find((n) => n.src !== 'harmony' && n.midi != null) || group[0];
}

// A block's pitch map: each pitch's lane, higher pitches never left of
// lower ones, keeping as many notes as can be in their lane (a tie: the
// lower lane).
export function monotoneMap(count) {
  const pitches = [...count.keys()].sort((a, b) => a - b);
  if (!pitches.length) return new Map();
  const best = pitches.map(() => [0, 0, 0, 0]);
  const from = pitches.map(() => [0, 0, 0, 0]);
  pitches.forEach((m, i) => {
    for (let l = 0; l < 4; l++) {
      let top = -1;
      if (i === 0) top = 0;
      else for (let pl = 0; pl <= l; pl++) if (best[i - 1][pl] > top) [top, from[i][l]] = [best[i - 1][pl], pl];
      best[i][l] = top + count.get(m)[l];
    }
  });
  const out = new Map();
  let l = best[pitches.length - 1].indexOf(Math.max(...best[pitches.length - 1]));
  for (let i = pitches.length - 1; i >= 0; i--) {
    out.set(pitches[i], l);
    l = from[i][l];
  }
  return out;
}

// A move against the tune (pitch up, lane left, or the other way), at
// mains[i]: 'roll' when a scale run that stepped a lane at a time into the
// edge (two steps) starts a new stair two lanes back (the run's third step
// or later, with the run going on after it);
// 'turn' when it turns back where the tune breaks (a new bar, after a rest,
// after a long note; never on a leap); else 'stray'.
// (A step: up to three semitones, for the harmonic scale’s wide step.)
const isStep = (a, b) => b.midi !== a.midi && Math.abs(b.midi - a.midi) <= 3;
export function backKind(mains, i) {
  const [a, b] = [mains[i - 1], mains[i]];
  const up = Math.sign(b.midi - a.midi);
  if (i >= 3 && isStep(a, b) && Math.abs(b.lane - a.lane) === 2) {
    const run = [1, 2].every((k) => isStep(mains[i - k - 1], mains[i - k]) && Math.sign(mains[i - k].midi - mains[i - k - 1].midi) === up);
    const into = a.lane - mains[i - 2].lane === up && mains[i - 2].lane - mains[i - 3].lane === up && a.lane === (up > 0 ? 3 : 0);
    const c = mains[i + 1];
    const more = c && isStep(b, c) && Math.sign(c.midi - b.midi) === up;
    if (run && into && more) return 'roll';
  }
  if (Math.abs(b.midi - a.midi) < LEAP && ((b.step % 16) < 1e-9 || b.step - (a.step + a.len) >= 2 - 1e-9 || a.len >= 4 - 1e-9)) return 'turn';
  return 'stray';
}

export function chartMetrics(J, chart) {
  const L = J.layoutOf(J.songOf(chart.song) || chart.songObj);
  const out = { notes: 0, explained: 0, mapped: 0, repeats: 0, repeatsSame: 0, moves: 0, dist: 0, wild: 0, flat: 0, back: 0, roll: 0, turn: 0, stray: 0 };
  const shapes = new Map();
  for (const b of L.blocks) {
    if (b.who === 'n') continue;
    const end = b.start + b.bars * J.STEPS_PER_BAR;
    const ns = chart.notes.filter((n) => n.who === b.who && n.step >= b.start - 1e-9 && n.step < end - 1e-9);
    // The same phrase again: charted the same?
    const key = `${b.who}:${b.phrase}:${b.chords.join()}`;
    const shape = JSON.stringify(ns.map((n) => [Math.round((n.step - b.start) * 1e4), n.lane, n.hold, n.midi ?? null, n.len, n.src]));
    if (shapes.has(key)) {
      out.repeats++;
      if (shapes.get(key) === shape) out.repeatsSame++;
    } else shapes.set(key, shape);
    // Moments in time order.
    const groups = [];
    for (const n of ns) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0].t - n.t) < 1e-6) g.push(n);
      else groups.push([n]);
    }
    const mains = groups.map(mainOf);
    // Each pitch's usual lane in this block (the sung line only).
    const count = new Map();
    for (const m of mains) {
      if (m.midi == null) continue;
      const c = count.get(m.midi) || [0, 0, 0, 0];
      c[m.lane]++;
      count.set(m.midi, c);
    }
    const home = monotoneMap(count);
    groups.forEach((g, i) => {
      const m = mains[i];
      const p = i > 0 ? mains[i - 1] : null;
      for (const n of g) {
        out.notes++;
        if (n.midi == null) continue;
        if (n !== m) {
          if (m.midi != null && Math.sign(n.lane - m.lane) === Math.sign(n.midi - m.midi) && n.midi !== m.midi) out.explained++;
          continue;
        }
        const byMap = home.get(n.midi) === n.lane;
        const byMove = p && p.midi != null && (Math.sign(n.lane - p.lane) === Math.sign(n.midi - p.midi) || backKind(mains, i) === 'roll');
        if (byMap) out.mapped++;
        if (byMap || byMove) out.explained++;
      }
      if (p) {
        const dl = Math.abs(m.lane - p.lane);
        out.moves++;
        out.dist += dl;
        const leap = m.midi != null && p.midi != null && Math.abs(m.midi - p.midi) >= LEAP;
        if (dl === 3 && !leap) out.wild++;
        if (dl === 0 && m.midi != null && p.midi != null && m.midi !== p.midi) out.flat++;
        if (dl !== 0 && m.midi != null && p.midi != null && m.midi !== p.midi && Math.sign(m.lane - p.lane) !== Math.sign(m.midi - p.midi)) {
          out.back++;
          const kind = backKind(mains, i);
          if (kind === 'roll') out.roll++;
          else if (kind === 'turn') out.turn++;
          else out.stray++;
        }
      }
    });
  }
  return out;
}

export function allMetrics(J, { only = null } = {}) {
  const sum = { notes: 0, explained: 0, mapped: 0, repeats: 0, repeatsSame: 0, moves: 0, dist: 0, wild: 0, flat: 0, back: 0, roll: 0, turn: 0, stray: 0 };
  const per = {};
  for (const s of J.SONGS)
    for (const d of J.DIFFS) {
      const c = J.chartOf(s.id, d);
      const chart = only ? { ...c, notes: c.notes.filter(only) } : c;
      const m = chartMetrics(J, chart);
      per[`${s.id}:${d}`] = m;
      for (const k of Object.keys(sum)) sum[k] += m[k];
    }
  return { sum, per };
}

// Sequences: two half bars of one singer's sung line (three notes or
// more, in different places, not a plain scale run) with the same rhythm
// and the same scale steps between the notes, moved up or down. Charted as the same lane shape (the
// same moves)? { pairs, same }, over every song and difficulty.
export function sequenceMetrics(J) {
  let pairs = 0;
  let same = 0;
  for (const s of J.SONGS) {
    const deg = new Map();
    for (let d = -21; d <= 42; d++) deg.set(J.degreeToMidi(s, d), d);
    for (const d of J.DIFFS) {
      const c = J.chartOf(s.id, d);
      const units = new Map();
      for (const b of J.layoutOf(s).blocks) {
        if (b.who === 'n') continue;
        for (let h = 0; h < b.bars * 2; h++) {
          const a = b.start + h * 8;
          const ns = c.notes.filter((n) => n.who === b.who && n.src !== 'harmony' && n.step >= a && n.step < a + 8);
          if (ns.length < 3) continue;
          // (A plain scale run is a stair or a roll, by where it is in the run: not a sequence.)
          const steps = ns.slice(1).map((n, i) => deg.get(n.midi) - deg.get(ns[i].midi));
          if (steps.every((x) => x === steps[0] && Math.abs(x) === 1)) continue;
          const key = `${b.who}|${ns.map((n, i) => `${n.step - a}:${n.len}:${i ? deg.get(n.midi) - deg.get(ns[i - 1].midi) : ''}`).join(',')}`;
          const moves = ns.map((n, i) => (i ? n.lane - ns[i - 1].lane : 0)).join();
          if (!units.has(key)) units.set(key, new Map());
          // One of each place and pitch (a phrase sung again is a repeat, not a sequence).
          units.get(key).set(`${b.phrase}:${h}:${ns[0].midi}`, { first: ns[0].midi, moves });
        }
      }
      for (const list of units.values()) {
        const xs = [...list.values()];
        for (let i = 0; i < xs.length; i++)
          for (let j = i + 1; j < xs.length; j++) {
            if (xs[i].first === xs[j].first) continue;
            pairs++;
            if (xs[i].moves === xs[j].moves) same++;
          }
      }
    }
  }
  return { pairs, same };
}

export function metricsText(sum) {
  return [
    `explained ${((100 * sum.explained) / sum.notes).toFixed(1)}%`,
    `same lane for the same pitch ${((100 * sum.mapped) / sum.notes).toFixed(1)}%`,
    `repeats charted the same ${sum.repeats ? ((100 * sum.repeatsSame) / sum.repeats).toFixed(1) : '100.0'}%`,
    `average lane jump ${(sum.dist / sum.moves).toFixed(2)}`,
    `3-lane jumps not on a leap ${sum.wild}`,
    `same lane for a new pitch ${((100 * sum.flat) / sum.moves).toFixed(1)}% of moves`,
    `against the tune ${((100 * sum.back) / sum.moves).toFixed(1)}% of moves (${sum.roll} a run starting over, ${sum.turn} turning back at a break, ${sum.stray} anywhere else)`,
  ].join(', ');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const path = process.argv[2] || new URL('../functions/shared/petjam.js', import.meta.url).pathname;
  const J = await import(path);
  const { sum, per } = allMetrics(J);
  console.log(`${path}\n  all notes: ${metricsText(sum)} (${sum.notes} notes)`);
  const seq = sequenceMetrics(J);
  console.log(`  sequences (the same bit of tune moved up or down): ${seq.same} of ${seq.pairs} charted as the same lane shape`);
  const lead = allMetrics(J, { only: (n) => n.src === 'lead' }).sum;
  console.log(`  the written tune's notes only: ${metricsText(lead)} (${lead.notes} notes)`);
  for (const d of J.DIFFS) {
    const t = { notes: 0, explained: 0, mapped: 0, repeats: 0, repeatsSame: 0, moves: 0, dist: 0, wild: 0, flat: 0, back: 0, roll: 0, turn: 0, stray: 0 };
    for (const s of J.SONGS) for (const k of Object.keys(t)) t[k] += per[`${s.id}:${d}`][k];
    console.log(`  ${d.padEnd(10)} ${metricsText(t)}`);
  }
}
