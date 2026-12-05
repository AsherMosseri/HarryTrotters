// Play your own song (3.8): the analysis and the charts, on test tracks
// made from numbers (scripts/ownSongTracks.mjs, so the right answers are
// known), each written to a WAV file and read back like a song from a
// phone would be.
// - The beat: the tempo within 1%, every beat within 15 ms; a song with
//   no drums gets the "not much beat" note, the others don't.
// - Charts: the same every time; every note on a real sound; a part that
//   comes back charted exactly the same; lanes that follow the tune (up is
//   right, the same note the same lane); Pet Jam's hand rules (a lane's
//   gap, jacks, at most `most` at once, the difficulty's spacing); each
//   difficulty strictly harder (or marked full); a perfect player gets the
//   most at full and half speed.
// - Beat Run, Beat Pads and Pit Drums charts for the song: the same checks
//   that matter (strictly harder or full, a perfect player gets the most).
// - Nothing is sent anywhere: the own-song code never imports Firebase.
// Run: node scripts/test-own-song.mjs   (VERBOSE=1 prints every check;
// OWN_WAV_DIR=dir keeps the WAV files there)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TRACKS, makeTrack, readWav, wavOf } from './ownSongTracks.mjs';
import { analyzeSamples, downmix, tapTempo } from '../src/petgames/ownSong/analyze.js';
import { OWN_RULES, WEAK_BEAT, ownSong } from '../src/petgames/ownSong/chart.js';
import * as J from '../functions/shared/petjam.js';
import * as Jam from '../src/petgames/jam.js';
import * as B from '../functions/shared/beatGames.js';
import * as E from '../src/petgames/beat.js';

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
const dir = process.env.OWN_WAV_DIR || join(tmpdir(), 'own-song-wav');
mkdirSync(dir, { recursive: true });

const report = [];
for (const name of Object.keys(TRACKS)) {
  const tr = makeTrack(name);
  const path = join(dir, `${name}.wav`);
  writeFileSync(path, wavOf(tr.x, tr.sr));
  const { x, sr } = readWav(readFileSync(path));
  const t0 = performance.now();
  const { samples, sr: rate } = downmix([x], sr);
  const feats = analyzeSamples(samples, rate);
  const ms = performance.now() - t0;
  const g = feats.grid;
  const T = TRACKS[name];
  // ---------- the beat ----------
  if (T.ambient) {
    ok(g.beatiness < WEAK_BEAT, `${name}: not much beat (${g.beatiness})`);
  } else {
    ok(g.beatiness >= WEAK_BEAT, `${name}: a clear beat (${g.beatiness})`);
    ok(Math.abs(g.bpm / tr.bpm - 1) <= 0.01, `${name}: tempo ${g.bpm} within 1% of ${tr.bpm}`);
    const per = 60 / g.bpm;
    let worst = 0;
    for (const b of tr.beats) worst = Math.max(worst, Math.abs(g.beat0 + Math.round((b - g.beat0) / per) * per - b));
    ok(worst <= 0.015, `${name}: every beat within 15 ms (worst ${(worst * 1000).toFixed(1)} ms)`);
  }
  // ---------- the charts ----------
  const made = ownSong(feats, { name, hash: name });
  const again = ownSong(analyzeSamples(downmix([readWav(readFileSync(path)).x], sr).samples, rate), { name, hash: name });
  const { song } = made;
  const lead = song.own.lead;
  const row = { name, bpm: g.bpm, true: tr.bpm, beatiness: g.beatiness, ms: Math.round(ms) };
  let below = null;
  for (const d of J.DIFFS) {
    const c = made.chart(d);
    const R = OWN_RULES[d];
    ok(JSON.stringify(c) === JSON.stringify(again.chart(d)), `${name} ${d}: the same every time`);
    const mine = c.notes;
    ok(mine.length > 0, `${name} ${d}: has notes`);
    // Hand rules.
    let handBad = null;
    const lanes = [0, 1, 2, 3].map(() => ({ end: -Infinity, t: -Infinity, run: 0 }));
    const at = new Map();
    for (const n of mine) {
      const L = lanes[n.lane];
      if (n.t - L.end < J.MIN_LANE_GAP - EPS) handBad ??= `lane ${n.lane} again ${(n.t - L.end).toFixed(3)} s after at ${n.t}`;
      L.run = n.t - L.t < J.JACK_FAST ? L.run + 1 : 1;
      if (L.run > J.JACK_MAX) handBad ??= `${L.run} quick in lane ${n.lane} at ${n.t}`;
      L.t = n.t;
      L.end = n.t + n.hold;
      at.set(n.t, (at.get(n.t) || 0) + 1);
    }
    ok(!handBad, `${name} ${d}: Pet Jam's hand rules${handBad ? ` (${handBad})` : ''}`);
    ok(Math.max(...at.values()) <= R.most, `${name} ${d}: at most ${R.most} at once`);
    const ts = [...at.keys()].sort((a, b) => a - b);
    let tight = null;
    for (let i = 1; i < ts.length; i++) {
      const prev = mine.find((n) => n.t === ts[i - 1]);
      if (ts[i] - ts[i - 1] < R.gap - EPS) tight ??= `${(ts[i] - ts[i - 1]).toFixed(3)} s at ${ts[i]}`;
      if (prev.hold && ts[i] - (prev.t + prev.hold) < Math.max(R.gap, J.MIN_LANE_GAP) - EPS) tight ??= `after a hold at ${prev.t}`;
    }
    ok(!tight, `${name} ${d}: spacing at least ${R.gap} s${tight ? ` (${tight})` : ''}`);
    ok(d !== 'easy' || mine.every((n) => n.step % 4 === 0), `${name} easy: on the beats`);
    ok(d !== 'normal' || mine.every((n) => n.step % 2 === 0), `${name} normal: on the eighths`);
    // On a real sound: a tune note or a drum (within 20 ms).
    const sounds = [...tr.notes.map((n) => n.t), ...tr.beats, ...tr.beats.map((b) => b + tr.spb / 2)];
    if (!T.ambient) {
      const off = mine.filter((n) => !sounds.some((s) => Math.abs(s - (n.t + lead)) <= 0.02)).length;
      ok(off <= mine.length * 0.02, `${name} ${d}: notes on real sounds (${off} of ${mine.length} not)`);
    }
    // Strictly harder, or full.
    if (below) ok(c.rules.full || (c.player > below.player && c.items > below.items && c.rating > below.rating), `${name} ${d}: harder than ${below.diff} (${below.player}/${below.items}/${below.rating.toFixed(2)} -> ${c.player}/${c.items}/${c.rating.toFixed(2)})${c.rules.full ? ' full' : ''}`);
    // A perfect player.
    for (const rate of [1, 0.5]) {
      const run = Jam.autoPlay(Jam.newRun(c, { rate, diff: d }));
      ok(run.score === c.max && run.status === 'done', `${name} ${d} x${rate}: a perfect player gets the most (${run.score}/${c.max})`);
    }
    // Repeats: true bars that play the same music as another, with the same
    // bars before and after (where a part starts or ends can differ; the
    // song's last bar too), charted the same.
    if (!T.ambient) {
      const barSec = tr.spb * 4;
      const notesIn = (bar) => {
        const a = tr.lead + bar * barSec - lead;
        return mine.filter((n) => n.t >= a - 0.03 && n.t < a + barSec - 0.03).map((n) => `${Math.round((n.t - a) / (barSec / 16))}:${n.lane}:${n.hold.toFixed(2)}${n.jump ? 'j' : ''}`).join(' ');
      };
      let pairs = 0;
      let same = 0;
      for (let i = 1; i < T.bars; i++)
        for (let j = i + 1; j < T.bars; j++)
          if (T.form[i] === T.form[j] && T.form[i - 1] === T.form[j - 1] && j + 1 < T.bars && T.form[i + 1] === T.form[j + 1]) {
            pairs++;
            if (notesIn(i) === notesIn(j)) same++;
            else if (process.env.VERBOSE) console.log('    differ', d, i, j, '\n     ', notesIn(i), '\n     ', notesIn(j));
          }
      ok(pairs === 0 || same === pairs, `${name} ${d}: repeated parts charted the same (${same} of ${pairs})`);
      row[`rep_${d}`] = `${same}/${pairs}`;
      // Contour: a tune note to the next one: higher goes right (or stays),
      // lower left (or stays), the same note the same lane.
      const tune = (n) => tr.notes.find((x) => Math.abs(x.t - (n.t + lead)) <= 0.02);
      const main = mine.filter((n) => !n.jump);
      let pairsC = 0;
      let agree = 0;
      for (let i = 1; i < main.length; i++) {
        const a = tune(main[i - 1]);
        const b = tune(main[i]);
        if (!a || !b) continue;
        pairsC++;
        const dm = Math.sign(b.midi - a.midi);
        const dl = Math.sign(main[i].lane - main[i - 1].lane);
        if (dm === 0 ? dl === 0 : dl === dm || dl === 0) agree++;
      }
      const pct = pairsC ? (agree / pairsC) * 100 : 100;
      row[`contour_${d}`] = `${pct.toFixed(0)}%`;
      ok(pct >= 75, `${name} ${d}: lanes follow the tune (${pct.toFixed(1)}% of ${pairsC})`);
    }
    row[d] = `${c.player}n ${c.holds}h ${c.rating.toFixed(2)}${c.rules.full ? ' full' : ''}`;
    below = c;
  }
  // ---------- the other rhythm games ----------
  for (const game of B.BEAT_GAMES) {
    let prev = null;
    for (const d of J.DIFFS) {
      const c = B.beatChartFor(game, song, d, { jamOf: made.chart });
      ok(c && c.notes.length > 0, `${name} ${game} ${d}: a chart`);
      ok(JSON.stringify(c) === JSON.stringify(B.beatChartFor(game, again.song, d, { jamOf: again.chart })), `${name} ${game} ${d}: the same every time`);
      if (prev) ok(c.rules.full || (c.player > prev.player && c.items > prev.items && c.rating > prev.rating), `${name} ${game} ${d}: harder (${prev.player}/${prev.items} -> ${c.player}/${c.items})${c.rules.full ? ' full' : ''}`);
      const run = E.autoPlay(E.newBeatRun(c, { diff: d }));
      ok(run.score === c.max, `${name} ${game} ${d}: a perfect player gets the most (${run.score}/${c.max})`);
      row[`${game}_${d}`] = c.player;
      prev = c;
    }
  }
  report.push(row);
}

// 3.9: a Nightmare chart from the same table (every difficulty has a row),
// never looser than Impossible.
{
  const [i, n] = [OWN_RULES.impossible, OWN_RULES.nightmare];
  ok(J.DIFFS.every((d) => OWN_RULES[d]), 'own songs: a chart rule for every difficulty, Nightmare too');
  ok(n.grid <= i.grid && n.strong < i.strong && n.gap <= i.gap && n.gap >= J.MIN_LANE_GAP && n.hold < i.hold && n.most >= i.most && n.dbl < i.dbl, 'own songs: Nightmare takes softer sounds, shorter holds and more two at once than Impossible');
}

// Tap tempo: the middle gap.
ok(tapTempo([0, 0.5, 1, 1.5, 2.01]) === 120, 'tap tempo 120');
ok(tapTempo([0, 0.5]) === null, 'tap tempo needs four taps');

// Device only: nothing in the own-song code reaches Firebase.
const own = join(new URL('../src/petgames/ownSong/', import.meta.url).pathname);
for (const f of readdirSync(own)) {
  const src = readFileSync(join(own, f), 'utf8');
  ok(!/firebase|firestore|getStorage|fetch\(|sendBeacon|XMLHttpRequest/.test(src), `ownSong/${f}: nothing sent anywhere`);
}

if (process.env.VERBOSE || failures) for (const r of report) console.log(JSON.stringify(r));
console.log(`\n${passes} passed, ${failures} failed (WAV files in ${dir})`);
process.exit(failures ? 1 : 0);
