// Beat Run, Beat Pads and Pit Drums (3.8):
// - Charts: the same every time (a fresh copy of the code makes the very
//   same ones); every note is a sound in the song (a sung note of Pet Jam's
//   chart at that difficulty, a snare hit, a drum the band plays).
// - Playable: spacing never below each game's floor, nothing to do during a
//   glide or a slide, at most two targets at once (Beat Pads, on the play
//   area and never on top of each other while both show), drumrolls that
//   can be mashed, time to see a target coming at every difficulty.
// - Each difficulty strictly harder than the one below (more notes, more
//   items, a higher rating).
// - A perfect player scores the chart's most at full speed and at half
//   (practice); a slightly-off player still passes; one who never presses
//   fails (unless no-fail).
// - Scores: cleanScore for every game, song and difficulty (and junk), bests,
//   boards, and nothing ever pays coins or touches a pet.
// Run: node scripts/test-rhythm-games.mjs   (VERBOSE=1 prints every check)
import * as B from '../functions/shared/beatGames.js';
import * as J from '../functions/shared/petjam.js';
import * as S from '../functions/shared/petgames.js';
import * as E from '../src/petgames/beat.js';
import { readFileSync } from 'node:fs';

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
const EPS = 1e-6;
const bad = (r) => !!r?.note;

// ---------- the same every time ----------
const Fresh = await import('../functions/shared/beatGames.js?fresh=' + Date.now());
for (const g of B.BEAT_GAMES)
  for (const s of J.SONGS)
    for (const d of J.DIFFS) {
      const a = B.beatChartOf(g, s.id, d);
      const b = Fresh.beatChartOf(g, s.id, d);
      ok(a && JSON.stringify(a) === JSON.stringify(b), `${g} ${s.id} ${d}: the same chart from a fresh copy`);
    }

// ---------- every note is a sound ----------
for (const s of J.SONGS) {
  const sps = J.stepSeconds(s);
  const band = J.bandOf(s);
  const bandAt = new Map();
  for (const e of band) {
    const k = Math.round(e.step * 2);
    if (!bandAt.has(k)) bandAt.set(k, []);
    bandAt.get(k).push(e);
  }
  const at = (step) => bandAt.get(Math.round(step * 2)) || [];
  const sungBy = (jamDiff) => {
    // What the singers sing in a chart's tune (Pet Jam's at chart.jamDiff, never above its own difficulty).
    const sungAt = new Map();
    for (const n of J.chartFor(s, jamDiff).notes) {
      const k = n.t.toFixed(5);
      if (!sungAt.has(k)) sungAt.set(k, []);
      sungAt.get(k).push(n);
    }
    return (t) => sungAt.get(t.toFixed(5)) || [];
  };
  for (const d of J.DIFFS) {
    // Beat Run
    const run = B.beatChartOf('run', s.id, d);
    ok(J.DIFFS.indexOf(run.jamDiff) >= 0 && J.DIFFS.indexOf(run.jamDiff) <= J.DIFFS.indexOf(d), `Run ${s.id} ${d}: sings Pet Jam's tune at ${run.jamDiff}`);
    let sung = sungBy(run.jamDiff);
    let wrong = run.notes.filter((n) => {
      if (Math.abs(n.t - n.step * sps) > EPS) return true;
      if (n.lane === 0) return !sung(n.t).some((m) => m.midi === n.midi) || (n.kind === 'hold' && !sung(n.t).some((m) => Math.abs(m.hold - n.hold) < EPS));
      if (n.lane === 1) return !at(n.step).some((e) => e.part === 'snare' && e.v >= 1 && Math.abs(e.step - n.step) < EPS);
      return true;
    });
    ok(wrong.length === 0, `Run ${s.id} ${d}: each jump is a sung note, each duck a snare hit (${wrong.length} not)`);
    // Beat Pads
    const pads = B.beatChartOf('pads', s.id, d);
    ok(J.DIFFS.indexOf(pads.jamDiff) >= 0 && J.DIFFS.indexOf(pads.jamDiff) <= J.DIFFS.indexOf(d), `Pads ${s.id} ${d}: sings Pet Jam's tune at ${pads.jamDiff}`);
    sung = sungBy(pads.jamDiff);
    wrong = pads.notes.filter((n) => !sung(n.t).some((m) => m.midi === n.midi) || Math.abs(n.t - n.step * sps) > EPS);
    ok(wrong.length === 0, `Pads ${s.id} ${d}: each target is a sung note (${wrong.length} not)`);
    // Pit Drums
    const drums = B.beatChartOf('drums', s.id, d);
    wrong = drums.notes.filter((n) => {
      if (Math.abs(n.t - n.step * sps) > EPS) return true;
      const here = at(n.step).filter((e) => Math.abs(e.step - n.step) < EPS);
      if (n.kind === 'roll') return !here.some((e) => e.part === 'snare');
      const parts = n.src.split('+');
      return !parts.every((p) => here.some((e) => e.part === p || (p === 'hat' && e.part === 'open')));
    });
    ok(wrong.length === 0, `Drums ${s.id} ${d}: each hit is a drum the band plays (${wrong.length} not)`);
    const laneOk = drums.notes.every((n) => (n.kind === 'roll' ? n.lane === -1 : n.lane === 0 || n.lane === 1));
    ok(laneOk, `Drums ${s.id} ${d}: lanes are the two paws (and -1 for a roll)`);
  }
}

// ---------- playable ----------
const sorted = (ns) => [...ns].sort((a, b) => a.t - b.t);
for (const s of J.SONGS)
  for (const d of J.DIFFS) {
    // Beat Run: one thing at a time, at least the gap apart (end of a glide to the next).
    const run = B.beatChartOf('run', s.id, d);
    const gapR = run.rules.more ? B.FLOORS.run : Math.max(B.FLOORS.run, run.rules.gap);
    const ns = sorted(run.notes);
    let tight = 0;
    for (let i = 1; i < ns.length; i++) if (ns[i].t - (ns[i - 1].t + ns[i - 1].hold) < gapR - EPS) tight++;
    ok(tight === 0, `Run ${s.id} ${d}: obstacles at least ${gapR.toFixed(2)} s apart (${tight} too close)`);
    ok(ns.every((n) => n.kind !== 'hold' || n.lane === 0), `Run ${s.id} ${d}: only jumps glide`);
    if (d === 'easy') ok(ns.every((n) => n.lane === 0), `Run ${s.id} easy: no ducking`);

    // Beat Pads
    const pads = B.beatChartOf('pads', s.id, d);
    const ps = sorted(pads.notes);
    const most = pads.rules.most;
    const gapP = pads.rules.more ? B.FLOORS.pads : Math.max(B.FLOORS.pads, pads.rules.gap);
    ok(ps.every((n) => n.x >= 0 && n.x <= 1 && n.y >= 0 && n.y <= 1 && (!n.path || n.path.every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1))), `Pads ${s.id} ${d}: every target on the play area`);
    const groups = [];
    for (const n of ps) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0].t - n.t) < EPS) g.push(n);
      else groups.push([n]);
    }
    ok(groups.every((g) => g.length <= most), `Pads ${s.id} ${d}: at most ${most} at once`);
    tight = 0;
    let during = 0;
    for (let i = 1; i < groups.length; i++) {
      const prev = groups[i - 1];
      const end = Math.max(...prev.map((n) => n.t + n.hold));
      if (groups[i][0].t - end < gapP - EPS) tight++;
      if (prev.some((n) => n.hold) && groups[i][0].t < end - EPS) during++;
    }
    ok(tight === 0 && during === 0, `Pads ${s.id} ${d}: taps at least ${gapP.toFixed(2)} s apart, nothing during a slide (${tight}, ${during})`);
    ok(ps.every((n) => n.kind !== 'hold' || (n.path && n.path.length >= 2)), `Pads ${s.id} ${d}: every slide has a path`);
    // Two targets that show at the same time never cover each other.
    const approach = B.beatRules('pads', d).approach;
    let overlap = 0;
    for (let i = 0; i < ps.length; i++)
      for (let j = i + 1; j < ps.length && ps[j].t - (ps[i].t + ps[i].hold) < approach; j++) {
        const a = ps[i];
        const b = ps[j];
        const pts = (n) => (n.path ? n.path : [[n.x, n.y]]);
        const dmin = Math.min(...pts(a).flatMap(([ax, ay]) => pts(b).map(([bx, by]) => Math.hypot(ax - bx, ay - by))));
        if (dmin < 2 * B.PAD_R - EPS) overlap++;
      }
    ok(overlap === 0, `Pads ${s.id} ${d}: targets on screen together never overlap (${overlap})`);
    ok(approach >= 0.5, `Pads ${d}: at least half a second to see a target coming`);

    // Pit Drums
    const drums = B.beatChartOf('drums', s.id, d);
    const taps = sorted(drums.notes.filter((n) => n.kind !== 'roll'));
    const rolls = drums.notes.filter((n) => n.kind === 'roll');
    const laneGap = drums.rules.more ? B.FLOORS.drums.lane : Math.max(B.FLOORS.drums.lane, drums.rules.lane);
    const anyGap = drums.rules.more ? B.FLOORS.drums.any : Math.max(B.FLOORS.drums.any, drums.rules.any);
    let laneTight = 0;
    let anyTight = 0;
    for (let i = 1; i < taps.length; i++) {
      const dt = taps[i].t - taps[i - 1].t;
      if (dt > EPS && dt < anyGap - EPS) anyTight++;
    }
    for (const lane of [0, 1]) {
      const l = taps.filter((n) => n.lane === lane);
      for (let i = 1; i < l.length; i++) if (l[i].t - l[i - 1].t < laneGap - EPS) laneTight++;
    }
    ok(laneTight === 0 && anyTight === 0, `Drums ${s.id} ${d}: one paw ${laneGap.toFixed(2)} s, any two hits ${anyGap.toFixed(2)} s apart (${laneTight}, ${anyTight})`);
    const pairs = new Map();
    for (const n of taps) pairs.set(n.t.toFixed(6), (pairs.get(n.t.toFixed(6)) || 0) + 1);
    ok([...pairs.values()].every((c) => c <= 2) && taps.every((n) => (pairs.get(n.t.toFixed(6)) === 2) === !!n.big), `Drums ${s.id} ${d}: a big hit is both paws at once, and only then`);
    ok(rolls.every((r) => taps.every((n) => n.t <= r.t - B.FLOORS.drums.any + EPS || n.t >= r.t + r.hold + B.FLOORS.drums.any - EPS)), `Drums ${s.id} ${d}: nothing else during a drumroll`);
    ok(rolls.every((r) => r.need >= 2 && r.need / r.hold <= 12 + EPS), `Drums ${s.id} ${d}: every drumroll can be mashed (12 hits a second at most)`);
    if (d === 'easy') ok(rolls.length === 0, `Drums ${s.id} easy: no drumrolls`);
  }

// ---------- strictly harder ----------
for (const g of B.BEAT_GAMES)
  for (const s of J.SONGS) {
    const cs = J.DIFFS.map((d) => B.beatChartOf(g, s.id, d));
    let up = true;
    let full = 0;
    for (let i = 1; i < cs.length; i++) {
      const [a, b] = [cs[i - 1], cs[i]];
      if (b.rules.full) {
        // Out of music: the same notes or more, never fewer (and harder by its play rules).
        full++;
        if (!(b.player >= a.player && b.items >= a.items && b.rating >= a.rating - EPS)) up = false;
      } else if (!(b.player > a.player && b.items > a.items && b.rating > a.rating)) up = false;
    }
    ok(up, `${g} ${s.id}: each difficulty harder than the one below (${cs.map((c) => c.player).join('/')}${full ? `, ${full} out of music` : ''})`);
    if (full) console.log(`  note: ${g} ${s.id} has ${full} difficult${full > 1 ? 'ies' : 'y'} out of music (${cs.map((c) => c.player).join('/')})`);
    ok(cs.filter((c) => c.rules.full).length <= 2, `${g} ${s.id}: at most two difficulties out of music`);
    ok(cs.every((c) => c.max === c.items * J.POINTS.perfect && c.notes.length > 0), `${g} ${s.id}: the most is 300 an item`);
    ok(cs.every((c) => c.notes.every((n, i) => i === 0 || n.t >= c.notes[i - 1].t)), `${g} ${s.id}: notes in time order`);
  }

// ---------- players ----------
const play = (g, s, d, opts = {}) => E.autoPlay(E.newBeatRun(B.beatChartOf(g, s.id, d), { diff: d, ...opts }));
for (const g of B.BEAT_GAMES)
  for (const s of J.SONGS)
    for (const d of J.DIFFS) {
      const c = B.beatChartOf(g, s.id, d);
      const r1 = E.resultOf(play(g, s, d));
      ok(r1.score === c.max && r1.fullCombo && r1.grade === J.GRADES[0][0], `${g} ${s.id} ${d}: a perfect player scores the most (${r1.score}/${c.max})`);
      const r2 = E.resultOf(play(g, s, d, { rate: 0.5, noFail: true }));
      ok(r2.score === c.max, `${g} ${s.id} ${d}: and at half speed (${r2.score}/${c.max})`);
    }
// A player who's a little off (up to 30 ms, either way, the same each run) still passes everything.
function sloppy(g, s, d) {
  const st = E.newBeatRun(B.beatChartOf(g, s.id, d), { diff: d });
  let k = 0;
  const off = () => (((k++ * 7919) % 61) - 30) / 1000;
  const plan = [];
  for (const n of st.notes) {
    if (n.kind === 'roll') for (let i = 0; i < Math.ceil(n.need * 0.8); i++) plan.push({ t: n.t + ((i + 0.5) / Math.ceil(n.need * 0.8)) * (n.end - n.t), n, roll: true });
    else plan.push({ t: n.t + off(), n });
  }
  plan.sort((a, b) => a.t - b.t);
  const holds = [];
  let p = 0;
  let id = 0;
  for (let t = -1; st.status === 'play' && t < st.endT + 1; t += 1 / 120) {
    while (p < plan.length && plan[p].t <= t) {
      const q = plan[p++];
      const src = `s${id++}`;
      if (q.roll) E.press(st, q.t, { lane: -1, src });
      else {
        E.press(st, q.t, { lane: q.n.lane, src, x: q.n.x != null ? q.n.x + 0.02 : null, y: q.n.y, r: B.PAD_R * 1.4 });
        if (q.n.hold > 0) holds.push({ src, end: q.n.end });
      }
    }
    for (const h of holds.splice(0).filter((h) => (t >= h.end ? (E.release(st, h.end, h.src), false) : true))) holds.push(h);
    E.advance(st, t);
  }
  return E.resultOf(st);
}
for (const g of B.BEAT_GAMES)
  for (const s of J.SONGS)
    for (const d of ['normal', 'impossible']) {
      const r = sloppy(g, s, d);
      ok(!r.failed && r.accuracy >= 80, `${g} ${s.id} ${d}: a player up to 30 ms off passes (${r.accuracy.toFixed(1)}%, ${r.grade})`);
    }
// 3.9 Nightmare: a lot harder than Impossible. Tighter (or as tight) rules,
// at least as much music, and how it plays: 0.6× the timing windows, a
// heavier miss and the fastest notes. The same 30 ms-off player does worse.
for (const g of B.BEAT_GAMES) {
  const i = B.beatRules(g, 'impossible');
  const n = B.beatRules(g, 'nightmare');
  const tighter =
    g === 'run' ? n.gap < i.gap && n.glide < i.glide && n.duck === 'sixteenths' :
    g === 'pads' ? n.gap < i.gap && n.slide < i.slide && n.approach < i.approach && n.approach >= 0.5 :
    n.any < i.any && n.lane <= i.lane && n.roll.min < i.roll.min && n.roll.rate > i.roll.rate && n.hats > 0;
  ok(tighter, `${g}: Nightmare's rules are tighter than Impossible's`);
  let worse = 0;
  for (const s of J.SONGS) {
    const ci = B.beatChartOf(g, s.id, 'impossible');
    const cn = B.beatChartOf(g, s.id, 'nightmare');
    ok(cn.items >= ci.items && cn.player >= ci.player && cn.rating >= ci.rating - EPS, `${g} ${s.id}: Nightmare has at least Impossible's music (${ci.items} → ${cn.items})`);
    const ri = sloppy(g, s, 'impossible');
    const rn = sloppy(g, s, 'nightmare');
    if (rn.accuracy < ri.accuracy || rn.failed) worse++;
  }
  ok(worse === J.SONGS.length, `${g}: a player 30 ms off does worse on Nightmare on every song (${worse}/${J.SONGS.length})`);
}
{
  const [pi, pn] = [E.playRules('impossible'), E.playRules('nightmare')];
  ok(pn.windows < pi.windows && pn.drain > pi.drain && pn.speed > pi.speed, `Nightmare plays tighter (${pn.windows}×), drains more and scrolls faster`);
}
// Old bests keep their levels: Impossible is still song × 10 + 5, Nightmare + 6.
ok(J.SONGS.every((s) => B.beatLevel(s.id, 'impossible') === s.id * 10 + 5 && B.beatLevel(s.id, 'nightmare') === s.id * 10 + 6), 'Levels: Impossible is still song × 10 + 5; Nightmare is + 6');
ok(B.BEAT_LEVELS.length === J.SONGS.length * 7 && B.beatOfLevel(16)?.diff === 'nightmare', 'Levels: seven a song');
{
  const kept = S.mergeBests({ run: { 15: { score: 3000, at: 1, v: B.BEAT_GEN } }, drums: { 16: { score: 300, at: 1, v: B.BEAT_GEN } } });
  ok(kept.run['15'] === 3000 && kept.drums['16'] === 300, 'Scores: an Impossible best is kept, and a Nightmare one counts');
}
// Pressing nothing.
for (const g of B.BEAT_GAMES) {
  const s = J.SONGS[1];
  const st = E.newBeatRun(B.beatChartOf(g, s.id, 'normal'), { diff: 'normal' });
  for (let t = -1; st.status === 'play' && t < st.endT + 1; t += 1 / 60) E.advance(st, t);
  ok(st.status === 'failed', `${g}: pressing nothing fails the song`);
  const nf = E.newBeatRun(B.beatChartOf(g, s.id, 'normal'), { diff: 'normal', noFail: true });
  for (let t = -1; nf.status === 'play' && t < nf.endT + 1; t += 1 / 60) E.advance(nf, t);
  ok(nf.status === 'done' && nf.score === 0, `${g}: no-fail plays to the end`);
}
// The engine's details.
{
  const s = J.SONGS[0];
  const c = B.beatChartOf('drums', s.id, 'normal');
  const first = c.notes.find((n) => n.kind === 'tap');
  const st = E.newBeatRun(c, { diff: 'normal' });
  ok(E.press(st, first.t, { lane: first.lane === 0 ? 1 : 0, src: 'a' })?.kind === 'ghost' || c.notes.some((n) => Math.abs(n.t - first.t) < EPS && n.lane !== first.lane), 'Drums: the wrong paw is not a hit');
  ok(E.press(st, first.t + 0.01, { lane: first.lane, src: 'b' })?.kind === 'perfect', 'Drums: the right paw 10 ms late is perfect');
  ok(E.press(st, first.t + 0.01, { lane: first.lane, src: 'c' })?.kind !== 'perfect' || c.notes.filter((n) => Math.abs(n.t - first.t) < EPS && n.lane === first.lane).length > 1, 'Drums: a note is hit only once');
  const p = B.beatChartOf('pads', s.id, 'normal');
  const n0 = p.notes[0];
  const sp = E.newBeatRun(p, { diff: 'normal' });
  ok(E.press(sp, n0.t, { x: n0.x + 0.3 > 1 ? n0.x - 0.3 : n0.x + 0.3, y: n0.y, r: B.PAD_R })?.kind === 'ghost', 'Pads: a tap far from the target misses it');
  ok(E.press(sp, n0.t, { x: n0.x + B.PAD_R * 0.8, y: n0.y, r: B.PAD_R * 1.2 })?.kind === 'perfect', 'Pads: a tap on its edge hits it');
  ok(B.rollPoints(10, 10) === 300 && B.rollPoints(5, 10) === 200 && B.rollPoints(1, 10) === 100 && B.rollPoints(0, 10) === 0, 'Drumroll points by the hits made');
}

// ---------- scores ----------
for (const g of B.BEAT_GAMES) {
  for (const s of J.SONGS)
    for (const d of J.DIFFS) {
      const level = B.beatLevel(s.id, d);
      const max = B.beatMax(g, level);
      ok(max === B.beatChartOf(g, s.id, d).max && max > 0, `${g} level ${level}: its most is its chart's`);
      const r = S.cleanScore({ game: g, level, value: max });
      ok(!bad(r) && r.value === max && r.mode === 'normal', `${g} level ${level}: the most is a fine score`);
      ok(bad(S.cleanScore({ game: g, level, value: max + 100 })) && bad(S.cleanScore({ game: g, level, value: 150 })) && bad(S.cleanScore({ game: g, level, value: 0 })), `${g} level ${level}: too much, not 100s, or nothing refused`);
    }
  for (const level of [0, 1, 9, 17, 19, 100, 101, 106, 10.5, '11', null, -11]) ok(bad(S.cleanScore({ game: g, level, value: 300 })), `${g}: level ${level} refused`);
  ok(bad(S.cleanScore({ game: g, level: 10, value: 300, mode: 'infinite', ms: 1000 })), `${g}: no Infinite`);
  ok(bad(S.cleanScore({ game: g, level: 10, value: '300' })) && bad(S.cleanScore({ game: g, level: 10, value: 300.5 })), `${g}: junk values refused`);
}
{
  const me = 'Pat';
  let r = S.scoreAfter(null, { game: 'run', mode: 'normal', level: 11, value: 3000 }, { me, now: 1 });
  ok(r.better && r.doc.run['11'].score === 3000 && r.doc.run['11'].v === B.BEAT_GEN, 'Scores: a first Beat Run best');
  r = S.scoreAfter(r.doc, { game: 'run', mode: 'normal', level: 11, value: 2000 }, { me, now: 2 });
  ok(!r.better && r.doc.run['11'].score === 3000, 'Scores: a lower one is not a best');
  r = S.scoreAfter(r.doc, { game: 'drums', mode: 'normal', level: 25, value: 9000 }, { me, now: 3 });
  ok(r.better && r.doc.run['11'].score === 3000 && r.doc.drums['25'].score === 9000, 'Scores: other games kept');
  r = S.scoreAfter(r.doc, { game: 'jam', level: 11, value: 4500 }, { me, now: 4 });
  ok(r.doc.run['11'].score === 3000 && r.doc.drums['25'].score === 9000, 'Scores: a Pet Jam best keeps the beat games');
  ok(!('coins' in r.doc) && !('food' in r.doc) && !('fun' in r.doc) && !('pet' in r.doc), 'Scores: nothing about coins or a pet');
  const old = { run: { 11: { score: 6000, at: 1, v: 0 } } };
  ok(S.mergeBests(old).run['11'] === undefined, 'Scores: a best from an older chart no longer counts');
  r = S.scoreAfter(old, { game: 'run', mode: 'normal', level: 11, value: 300 }, { me, now: 5 });
  ok(r.better && r.doc.run['11'].score === 300, 'Scores: and a new one replaces it');
  const m = S.mergeBests({ run: { 11: 600 }, beatV: B.BEAT_GEN }, { run: { 11: { score: 900, v: B.BEAT_GEN } }, pads: { 12: { score: 300, v: B.BEAT_GEN } } }, { run: { 11: 99999999 }, beatV: B.BEAT_GEN });
  ok(m.run['11'] === B.beatMax('run', 11) && m.pads['12'] === 300 && m.beatV === B.BEAT_GEN, 'Scores: bests merge (capped at the chart’s most)');
  ok(S.mergeBests({ run: { 11: 600 } }).run['11'] === undefined, 'Scores: a phone’s plain numbers without beatV don’t count');
  ok(S.bestsAt(m, 'run')['11'] === m.run['11'] && JSON.stringify(S.bestsAt({}, 'pads')) === '{}', 'Scores: bestsAt for a beat game');
  const docs = [
    { person: 'Pat', run: { 11: { score: 3000, at: 5, v: 1 } } },
    { person: 'Sam', run: { 11: { score: 4500, at: 3, v: 1 }, 12: { score: 300, at: 1, v: 1 } } },
    { person: 'Lee', run: { 11: { score: 4500, at: 2, v: 1 } } },
    { person: 'Old', run: { 11: { score: 9000, at: 1, v: 0 } } },
    { person: 'Big', run: { 11: { score: 99999999, at: 1, v: 1 } } },
  ];
  const board = S.boardOf(docs, 'run', { level: 11 });
  ok(board[0].name === 'Big' && board[0].best === B.beatMax('run', 11), 'Boards: a too-big score is cut to the most');
  ok(board.map((x) => x.name).join() === 'Big,Lee,Sam,Pat', `Boards: best first, earlier first on a tie, old charts left out (${board.map((x) => x.name).join()})`);
  ok(S.boardOf(docs, 'pads', { level: 11 }).length === 0 && S.boardOf(docs, 'run', { level: 12 }).length === 1, 'Boards: one per game and level');
}
// The server's score action pays nothing and changes no pet's food or fun
// (functions/petgames.js); since 3.12 it writes a pet only to add XP (withXp).
{
  const src = readFileSync(new URL('../functions/petgames.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/coins|\.food|\.fun\b/.test(src), 'Server: the score action never touches coins, food or fun');
  const petWrites = src.match(/tx\.set\(pets\.ref,[^\n]*/g) || [];
  ok(petWrites.length === 1 && petWrites.every((w) => w.includes('withXp(')), 'Server: a pet is only written to add XP');
  ok(S.GAMES.includes('run') && S.GAMES.includes('pads') && S.GAMES.includes('drums'), 'Server: the three games are known');
}

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
