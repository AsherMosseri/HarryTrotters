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

export function chartMetrics(J, chart) {
  const L = J.layoutOf(J.songOf(chart.song) || chart.songObj);
  const out = { notes: 0, explained: 0, mapped: 0, repeats: 0, repeatsSame: 0, moves: 0, dist: 0, wild: 0, flat: 0 };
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
    const home = new Map([...count].map(([midi, c]) => [midi, c.indexOf(Math.max(...c))]));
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
        const byMove = p && p.midi != null && Math.sign(n.lane - p.lane) === Math.sign(n.midi - p.midi);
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
      }
    });
  }
  return out;
}

export function allMetrics(J, { only = null } = {}) {
  const sum = { notes: 0, explained: 0, mapped: 0, repeats: 0, repeatsSame: 0, moves: 0, dist: 0, wild: 0, flat: 0 };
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

export function metricsText(sum) {
  return [
    `explained ${((100 * sum.explained) / sum.notes).toFixed(1)}%`,
    `same lane for the same pitch ${((100 * sum.mapped) / sum.notes).toFixed(1)}%`,
    `repeats charted the same ${sum.repeats ? ((100 * sum.repeatsSame) / sum.repeats).toFixed(1) : '100.0'}%`,
    `average lane jump ${(sum.dist / sum.moves).toFixed(2)}`,
    `3-lane jumps not on a leap ${sum.wild}`,
    `same lane for a new pitch ${((100 * sum.flat) / sum.moves).toFixed(1)}% of moves`,
  ].join(', ');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const path = process.argv[2] || new URL('../functions/shared/petjam.js', import.meta.url).pathname;
  const J = await import(path);
  const { sum, per } = allMetrics(J);
  console.log(`${path}\n  all notes: ${metricsText(sum)} (${sum.notes} notes)`);
  const lead = allMetrics(J, { only: (n) => n.src === 'lead' }).sum;
  console.log(`  the written tune's notes only: ${metricsText(lead)} (${lead.notes} notes)`);
  for (const d of J.DIFFS) {
    const t = { notes: 0, explained: 0, mapped: 0, repeats: 0, repeatsSame: 0, moves: 0, dist: 0, wild: 0, flat: 0 };
    for (const s of J.SONGS) for (const k of Object.keys(t)) t[k] += per[`${s.id}:${d}`][k];
    console.log(`  ${d.padEnd(10)} ${metricsText(t)}`);
  }
}
