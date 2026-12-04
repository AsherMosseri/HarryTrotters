// Pet Jam (3.4), the rhythm sing-off in the pet games:
// - Songs: at least five, each with its own tempo, key, drums, bass and a
//   melody where both singers take turns.
// - Charts: made from the melody, the same every time, notes on the song's
//   beat grid at each difficulty, lanes 0-3, holds that end before the next
//   note in their lane, Easy ≤ Normal ≤ Hard.
// - Judging: the timing windows, combo, accuracy, score, health, grades,
//   hold notes (held, let go early, missed), ghost tapping, the rival's turns,
//   practice speed.
// - Settings: keys (defaults, conflicts, pause keys refused), cleaning
//   whatever is in storage, saving and reading back.
// - Scores (shared/petgames.js, the server's checks): cleanScore 'jam', the
//   most each song and difficulty can score, only a better best is kept, the
//   other games' bests stay, the boards.
// Run: node scripts/test-petjam.mjs
import * as J from '../functions/shared/petjam.js';
import * as P from '../functions/shared/petgames.js';
import * as E from '../src/petgames/jam.js';
import * as K from '../src/petgames/jamSettings.js';

let failures = 0;
let passes = 0;
function ok(cond, label) {
  if (cond) passes++;
  else {
    failures++;
    console.log('FAIL', label);
  }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---------- songs ----------
ok(J.SONGS.length >= 5, 'at least five songs');
ok(new Set(J.SONGS.map((s) => s.id)).size === J.SONGS.length && new Set(J.SONGS.map((s) => s.slug)).size === J.SONGS.length, 'song ids and slugs are unique');
ok(new Set(J.SONGS.map((s) => s.mood)).size === J.SONGS.length, 'every song has its own mood');
ok(new Set(J.SONGS.map((s) => s.stage)).size === J.SONGS.length, 'every song has its own stage');
ok(
  J.SONGS.some((s) => s.boss),
  'there is a boss song',
);
for (const s of J.SONGS) {
  ok(s.bpm >= 70 && s.bpm <= 180, `${s.name}: a sane tempo (${s.bpm})`);
  ok(s.drums.main.k.length === 16 && s.drums.main.s.length === 16 && s.drums.main.h.length === 16 && s.bass.length === 16, `${s.name}: one bar of drums and bass`);
  const L = J.layoutOf(s);
  ok(L.blocks.some((b) => b.who === 'r') && L.blocks.some((b) => b.who === 'p'), `${s.name}: both singers get turns`);
  // Call and response: the rival sings before you do.
  const firstR = L.blocks.findIndex((b) => b.who === 'r');
  const firstP = L.blocks.findIndex((b) => b.who === 'p');
  ok(firstR < firstP, `${s.name}: the rival starts`);
  ok(L.steps % J.STEPS_PER_BAR === 0, `${s.name}: whole bars`);
  const sec = J.songSeconds(s);
  ok(sec >= 55 && sec <= 150, `${s.name}: about a minute or two (${J.clockText(sec)})`);
  for (const n of L.melody) ok(n.step >= 0 && n.step < L.steps && n.len >= 1 && Number.isInteger(n.midi), `${s.name}: a melody note in the song`);
  for (const [name, text] of Object.entries(s.phrases)) {
    const p = J.parsePhrase(s, text);
    ok(p.steps % J.STEPS_PER_BAR === 0 && p.notes.length > 0, `${s.name} ${name}: whole bars of melody`);
  }
}
ok(J.parsePhrase(J.SONGS[0], '8: 1 - . 3').notes.length === 2 && J.parsePhrase(J.SONGS[0], '8: 1 - . 3').notes[0].len === 4, 'parse: "-" holds, "." rests, 8: is eighths');
ok(J.degreeToMidi({ root: 60, scale: 'major' }, 8) === 72 && J.degreeToMidi({ root: 60, scale: 'major' }, 0) === 59, 'degrees wrap by octave');
let threw = false;
try {
  J.parsePhrase(J.SONGS[0], '1 x 3');
} catch {
  threw = true;
}
ok(threw, 'parse: a bad token is an error, not a silent note');

// ---------- charts ----------
const fresh = await import(`../functions/shared/petjam.js?again=${Date.now()}`);
for (const s of J.SONGS) {
  const sps = J.stepSeconds(s);
  const L = J.layoutOf(s);
  const onset = new Map(L.melody.map((n) => [`${n.who}:${n.step}`, n]));
  let prev = 0;
  let prevStars = 0;
  for (const d of J.DIFFS) {
    const c = J.chartOf(s.id, d);
    const tag = `${s.name} ${d}`;
    ok(JSON.stringify(c) === JSON.stringify(fresh.chartOf(s.id, d)), `${tag}: the same chart every time`);
    ok(c.player > 0 && c.notes.length > c.player, `${tag}: notes for you and the rival`);
    const grid = { easy: 4, normal: 2, hard: 1 }[d];
    let good = true;
    let onBeat = true;
    let inLane = true;
    for (const n of c.notes) {
      const m = onset.get(`${n.who}:${n.step}`);
      if (!m || m.midi !== n.midi) good = false;
      if (n.step % grid !== 0 || !near(n.t, n.step * sps, 1e-6)) onBeat = false;
      if (!(n.lane >= 0 && n.lane <= 3)) inLane = false;
      if (n.hold < 0 || n.hold >= n.len * sps) good = false;
      if (n.jump && (d !== 'hard' || n.step % J.STEPS_PER_BAR !== 0)) good = false;
    }
    ok(good, `${tag}: every note is a note of the melody (a jump only on Hard, on a bar)`);
    ok(onBeat, `${tag}: every note is on the song's beat grid`);
    ok(inLane, `${tag}: lanes 0 to 3`);
    // Within a lane, a note never starts before the one before it ends.
    let clean = true;
    for (const who of ['p', 'r'])
      for (let lane = 0; lane < 4; lane++) {
        const list = c.notes.filter((n) => n.who === who && n.lane === lane);
        for (let i = 1; i < list.length; i++) if (list[i].t <= list[i - 1].t + list[i - 1].hold + 1e-9) clean = false;
      }
    ok(clean, `${tag}: no notes on top of each other in a lane`);
    ok(
      c.notes.every((n, i) => i === 0 || n.t >= c.notes[i - 1].t),
      `${tag}: in time order`,
    );
    // Every lane gets used.
    ok(
      [0, 1, 2, 3].every((l) => c.notes.some((n) => n.who === 'p' && n.lane === l)),
      `${tag}: you use all four lanes`,
    );
    ok(c.items === c.player + c.holds && c.max === c.items * J.ITEM_MAX, `${tag}: the most points is 300 for each note and hold end`);
    ok(c.player >= prev, `${tag}: at least as many notes as the easier one (${c.player} ≥ ${prev})`);
    prev = c.player;
    const stars = J.starsOf(c);
    ok(stars >= 1 && stars <= 5 && stars >= prevStars, `${tag}: 1-5 stars, not fewer than easier (${stars})`);
    prevStars = stars;
  }
  ok(
    J.chartOf(s.id, 'hard').notes.some((n) => n.jump),
    `${s.name}: Hard has some double notes`,
  );
  ok(
    J.DIFFS.some((d) => J.chartOf(s.id, d).holds > 0),
    `${s.name}: some hold notes`,
  );
}
ok(J.chartOf(99, 'easy') === null && J.chartOf(1, 'extreme') === null, 'no chart for a song or difficulty that isn’t there');

// ---------- judging ----------
ok(E.judgmentFor(0) === 'perfect' && E.judgmentFor(0.045) === 'perfect' && E.judgmentFor(-0.045) === 'perfect', 'judge: ±45 ms is Perfect');
ok(E.judgmentFor(0.046) === 'great' && E.judgmentFor(-0.09) === 'great', 'judge: up to ±90 ms is Great');
ok(E.judgmentFor(0.1) === 'good' && E.judgmentFor(-0.135) === 'good', 'judge: up to ±135 ms is Good');
ok(E.judgmentFor(0.14) === null && E.judgmentFor(-0.2) === null, 'judge: further off is not a hit');

const tiny = (notes, seconds = 8) => {
  const list = notes.map((n) => ({ who: 'p', lane: 0, step: 0, len: 1, hold: 0, midi: 60, ...n }));
  const mine = list.filter((n) => n.who === 'p');
  const holds = mine.filter((n) => n.hold > 0).length;
  return { notes: list, player: mine.length, holds, items: mine.length + holds, max: (mine.length + holds) * 300, seconds };
};
{
  const s = E.newRun(tiny([{ t: 1 }, { t: 2 }, { t: 3 }, { t: 4 }]));
  ok(E.press(s, 0, 1.0).kind === 'perfect', 'press dead on: Perfect');
  ok(E.press(s, 0, 2.06).kind === 'great', '60 ms late: Great');
  ok(E.press(s, 0, 2.88).kind === 'good', '120 ms early: Good');
  ok(s.combo === 3 && s.maxCombo === 3, 'combo counts hits');
  const ev = E.advance(s, 4.2);
  ok(ev.length === 1 && ev[0].kind === 'miss', 'a note that goes by is a Miss');
  ok(s.combo === 0 && s.maxCombo === 3, 'a miss breaks the combo; the best combo stays');
  ok(s.score === 600 && s.judged === 4, 'score 300 + 200 + 100 + 0');
  ok(E.liveAccuracy(s) === 50, 'accuracy: 600 of 1200 is 50%');
  E.advance(s, 9);
  const r = E.resultOf(s);
  ok(r.grade === 'D' && r.accuracy === 50 && !r.fullCombo && r.counts.perfect === 1 && r.counts.miss === 1, 'the result: grade, accuracy, counts');
  ok(s.status === 'done', 'the song ends after its last note');
}
{
  // One press can't hit two notes; the earliest waiting note is hit first.
  const s = E.newRun(tiny([{ t: 1 }, { t: 1.1 }]));
  ok(E.press(s, 0, 1.05).note.t === 1, 'the earlier of two close notes is hit first');
  ok(E.press(s, 0, 1.1).note.t === 1.1, 'then the next one');
  ok(E.press(s, 1, 1.1).kind === 'ghost', 'another lane has nothing to hit');
}
{
  // Health: misses bring it down; with no presses at all you run out.
  const notes = Array.from({ length: 30 }, (_, i) => ({ t: 1 + i * 0.25 }));
  const s = E.newRun(tiny(notes, 10));
  for (let t = 0; t < 10 && s.status === 'play'; t += 0.05) E.advance(s, t);
  ok(s.status === 'failed' && s.health === 0, 'no presses: out of breath');
  const p = E.newRun(tiny(notes, 10), { noFail: true });
  for (let t = 0; t < 12; t += 0.05) E.advance(p, t);
  ok(p.status === 'done' && p.score === 0 && E.resultOf(p).grade === 'D', 'practice (no-fail): the song still ends');
  const g = E.newRun(tiny(notes, 10));
  for (const n of notes) E.press(g, 0, n.t);
  ok(g.health === 1, 'hits fill health (up to full)');
}
{
  // Holds.
  const mk = () => E.newRun(tiny([{ t: 1, hold: 1, len: 8 }]));
  let s = mk();
  E.press(s, 0, 1);
  ok(s.held[0] && s.notes[0].state === 'held', 'a hold is held after its start is hit');
  E.advance(s, 1.5);
  ok(E.release(s, 0, 2.0).kind === 'tail' && s.score === 600, 'held to the end: its end counts too');
  s = mk();
  E.press(s, 0, 1);
  ok(E.release(s, 0, 1.9).kind === 'tail', 'let go just before the end (within 120 ms): still counts');
  s = mk();
  E.press(s, 0, 1.02);
  const r = E.release(s, 0, 1.5);
  ok(r.kind === 'drop' && s.score === 300 && s.drops === 1 && s.combo === 0, 'let go early: the end is lost and the combo breaks');
  s = mk();
  E.press(s, 0, 1);
  const ev = E.advance(s, 2.01);
  ok(ev.some((e) => e.kind === 'tail') && s.score === 600 && !s.held[0], 'still holding at the end: it finishes by itself');
  s = mk();
  E.advance(s, 1.3);
  ok(s.counts.miss === 1 && s.judged === 2 && s.score === 0, 'a missed hold misses its end too');
  ok(E.resultOf(s).max === 600, 'a hold is worth two items');
}
{
  // Ghost tapping.
  const on = E.newRun(tiny([{ t: 2 }, { t: 3 }]), { ghostTap: true });
  E.press(on, 0, 2);
  const h0 = on.health;
  const r1 = E.press(on, 1, 2.5);
  ok(r1.kind === 'ghost' && !r1.hurt && on.combo === 1 && on.health === h0, 'ghost tapping on: an extra press costs nothing');
  const off = E.newRun(tiny([{ t: 2 }, { t: 3 }]), { ghostTap: false });
  E.press(off, 0, 2);
  const h1 = off.health;
  const r2 = E.press(off, 1, 2.5);
  ok(r2.kind === 'ghost' && r2.hurt && off.combo === 0 && off.health < h1, 'ghost tapping off: an extra press breaks the combo');
  ok(off.score === 300 && off.judged === 1, 'an extra press is never counted as a note');
}
{
  // The rival sings its own notes; they never score for you.
  const s = E.newRun(tiny([{ who: 'r', t: 0.5, lane: 2 }, { who: 'r', t: 0.8, lane: 1, hold: 0.4 }, { t: 2 }]));
  const ev = E.advance(s, 0.6);
  ok(ev.length === 1 && ev[0].kind === 'rival' && ev[0].lane === 2, 'the rival sings on time');
  E.advance(s, 3);
  ok(s.score === 0 && s.counts.miss === 1 && s.rival.every((n) => n.state === 'hit' || n.state === 'done'), 'the rival’s notes are not yours to hit or miss');
}
{
  // Practice speed: half speed is twice as long.
  const c = J.chartOf(1, 'normal');
  const a = E.newRun(c);
  const b = E.newRun(c, { rate: 0.5 });
  ok(near(b.notes[5].t, a.notes[5].t * 2) && near(b.endT - 0.4, (a.endT - 0.4) * 2, 1e-6), 'practice at 0.5x: notes twice as far apart');
}
// A perfect player gets every point on every song and difficulty.
for (const s of J.SONGS)
  for (const d of J.DIFFS) {
    const c = J.chartOf(s.id, d);
    const run = E.autoPlay(E.newRun(c));
    const r = E.resultOf(run);
    ok(
      r.score === c.max && r.grade === 'S+' && r.fullCombo && r.accuracy === 100 && r.maxCombo === c.player,
      `${s.name} ${d}: all Perfect is ${c.max}, S+ (${r.score}, ${r.grade})`,
    );
    const slow = E.resultOf(E.autoPlay(E.newRun(c, { rate: 0.5 })));
    ok(slow.score === c.max, `${s.name} ${d}: all Perfect at half speed too`);
  }

// ---------- grades ----------
ok(J.gradeOf(1000, 1000) === 'S+' && J.gradeOf(999, 1000) === 'S' && J.gradeOf(950, 1000) === 'S', 'grades: S+ only for everything, S from 95%');
ok(
  J.gradeOf(949, 1000) === 'A' && J.gradeOf(900, 1000) === 'A' && J.gradeOf(800, 1000) === 'B' && J.gradeOf(700, 1000) === 'C' && J.gradeOf(699, 1000) === 'D',
  'grades: A 90, B 80, C 70, D below',
);
ok(J.gradeOf(0, 0) === 'D' && J.accuracyOf(1, 3) === 33.33, 'grade and accuracy edge cases');

// ---------- settings ----------
{
  const d = K.cleanSettings(null);
  ok(
    JSON.stringify(d.keys) ===
      JSON.stringify([
        ['KeyD', 'ArrowLeft'],
        ['KeyF', 'ArrowDown'],
        ['KeyJ', 'ArrowUp'],
        ['KeyK', 'ArrowRight'],
      ]),
    'default keys: D F J K and the arrows',
  );
  ok(d.ghostTap && !d.downscroll && !d.middlescroll && d.skin === 'paws' && d.colorPreset === 'team' && d.offsetMs === 0 && !d.practice, 'defaults');
  ok(
    K.SKINS.length >= 4 &&
      K.SKINS.some(([id]) => id === 'paws') &&
      K.SKINS.some(([id]) => id === 'gears') &&
      K.SKINS.some(([id]) => id === 'gems') &&
      K.SKINS.some(([id]) => id === 'circles'),
    'at least four note skins',
  );
  ok(
    K.COLOR_PRESETS.some(([id]) => id === 'clear'),
    'a color-blind-friendly preset',
  );
  ok(K.laneOfKey(d.keys, 'KeyJ') === 2 && K.laneOfKey(d.keys, 'ArrowRight') === 3 && K.laneOfKey(d.keys, 'KeyQ') === -1, 'keys to lanes');
  ok(K.conflictsOf(d.keys).size === 0, 'no clashes by default');
  const b = K.bindKey(d.keys, 0, 0, 'KeyF');
  ok(b.keys[0][0] === 'KeyF' && K.conflictsOf(b.keys).has('KeyF') && /two lanes/.test(b.note), 'binding a used key shows the clash');
  ok(K.bindKey(d.keys, 1, 0, 'Escape').keys === d.keys && /pauses/.test(K.bindKey(d.keys, 1, 0, 'Escape').note), 'Escape is the pause key, not a lane');
  ok(K.bindKey(d.keys, 1, 0, 'Enter').keys === d.keys, 'Enter too');
  ok(K.bindKey(d.keys, 2, 1, 'Space').keys[2][1] === 'Space' && !K.bindKey(d.keys, 2, 1, 'Space').note, 'Space can be a lane key');
  ok(K.keyLabel('KeyD') === 'D' && K.keyLabel('ArrowLeft') === '←' && K.keyLabel('Digit4') === '4' && K.keyLabel('') === '–', 'key names');
  const junk = K.cleanSettings({
    keys: [['Escape', 'KeyA'], 'x', ['', 'KeyB'], [1, 2]],
    speed: 99,
    noteSize: -4,
    laneOpacity: NaN,
    skin: 'arrows',
    colorPreset: 'custom',
    colors: ['#ff0000', 'red', '#00ff00', '#0000ff'],
    offsetMs: 12.6,
    practiceRate: 0.1,
    ghostTap: 'yes',
    downscroll: true,
  });
  ok(
    junk.keys[0][0] === 'KeyD' && junk.keys[0][1] === 'KeyA' && junk.keys[1][0] === 'KeyF' && junk.keys[2][0] === '' && junk.keys[3][0] === 'KeyK',
    'bad keys go back to the defaults (an empty slot stays empty)',
  );
  ok(junk.speed === 4 && junk.noteSize === 0.7 && junk.laneOpacity === d.laneOpacity && junk.practiceRate === 0.5 && junk.offsetMs === 13, 'numbers are kept in range');
  ok(junk.skin === 'paws' && junk.ghostTap === true && junk.downscroll === true, 'unknown skin and non-true/false go back to the defaults');
  ok(JSON.stringify(junk.colors) === JSON.stringify(d.colors), 'a custom color that isn’t a color: the defaults');
  const mine = K.cleanSettings({ colorPreset: 'custom', colors: ['#FF0000', '#00ff00', '#0000ff', '#123456'] });
  ok(mine.colors[0] === '#ff0000' && mine.colorPreset === 'custom', 'custom colors are kept');
  ok(
    K.cleanSettings({ colorPreset: 'clear', colors: ['#000000', '#000000', '#000000', '#000000'] }).colors[0] === K.COLOR_PRESETS.find(([id]) => id === 'clear')[2][0],
    'a preset uses its own colors',
  );
  // Storage.
  const box = new Map();
  const storage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)) };
  ok(JSON.stringify(K.readSettings(storage)) === JSON.stringify(d), 'nothing saved: the defaults');
  K.saveSettings({ ...d, downscroll: true, skin: 'gems', keys: b.keys }, storage);
  const back = K.readSettings(storage);
  ok(back.downscroll && back.skin === 'gems' && back.keys[0][0] === 'KeyF', 'saved settings come back');
  box.set(K.SETTINGS_KEY, '{not json');
  ok(JSON.stringify(K.readSettings(storage)) === JSON.stringify(d), 'a broken save: the defaults');
  const broken = {
    getItem: () => {
      throw new Error('no');
    },
    setItem: () => {
      throw new Error('no');
    },
  };
  ok(K.readSettings(broken).skin === 'paws' && K.saveSettings(d, broken).skin === 'paws', 'no storage at all still works');
}

// ---------- scores (the server's checks) ----------
ok(P.GAMES.includes('jam'), "'jam' is a pet game");
ok(J.JAM_LEVELS.length === J.SONGS.length * 3, 'a board for every song and difficulty');
for (const lv of J.JAM_LEVELS) {
  const j = J.jamOfLevel(lv);
  const max = J.jamMax(lv);
  ok(j && J.jamLevel(j.song, j.diff) === lv, `level ${lv} round trip`);
  ok(max === J.chartOf(j.song, j.diff).max && max > 0 && max <= 100000 && max % 100 === 0, `level ${lv}: most points from the chart (${max})`);
  const top = P.cleanScore({ game: 'jam', level: lv, value: max });
  ok(top.value === max && top.level === lv && !top.note, `level ${lv}: the top score is fine`);
  ok(P.cleanScore({ game: 'jam', level: lv, value: max + 100 }).note, `level ${lv}: more than the top is refused`);
}
ok(P.cleanScore({ game: 'jam', level: 11, value: 100 }).value === 100, 'the smallest real score (one Good)');
for (const [v, why] of [
  [0, 'zero'],
  [-300, 'negative'],
  [150, 'not a whole step'],
  [300.5, 'fractional'],
  ['300', 'a string'],
  [1e12, 'huge'],
  [Infinity, 'infinite'],
])
  ok(P.cleanScore({ game: 'jam', level: 11, value: v }).note, `jam: ${why} score refused`);
for (const lv of [0, 1, 9, 13, 14, 60, 61, 10.5, '11', null, -11]) ok(P.cleanScore({ game: 'jam', level: lv, value: 300 }).note, `jam: level ${String(lv)} refused`);
{
  const now = 1000;
  let r = P.scoreAfter(null, P.cleanScore({ game: 'jam', level: 21, value: 5000 }), { me: 'Cooper Mlezcko', now });
  ok(r.better && r.doc.jam['21'].score === 5000 && r.doc.jam['21'].at === now, 'a first jam score is a best');
  const withHop = { ...r.doc, hop: { best: 9, at: 1 }, rally: { 1: { ms: 9000, at: 1 } } };
  r = P.scoreAfter(withHop, P.cleanScore({ game: 'jam', level: 21, value: 4000 }), { me: 'Cooper Mlezcko', now: 2000 });
  ok(!r.better && r.doc.jam['21'].score === 5000, 'a lower jam score is not kept');
  r = P.scoreAfter(withHop, P.cleanScore({ game: 'jam', level: 22, value: 4000 }), { me: 'Cooper Mlezcko', now: 2000 });
  ok(
    r.better && r.doc.jam['21'].score === 5000 && r.doc.jam['22'].score === 4000 && r.doc.hop.best === 9 && r.doc.rally['1'].ms === 9000,
    'another song’s score keeps everything else',
  );
  const h = P.scoreAfter(r.doc, P.cleanScore({ game: 'hop', value: 12 }), { me: 'Cooper Mlezcko', now: 3000 });
  ok(h.better && h.doc.jam['22'].score === 4000, 'a Pet Hop best keeps the jam scores');
  const ra = P.scoreAfter(r.doc, P.cleanScore({ game: 'rally', level: 2, value: 20000 }), { me: 'Cooper Mlezcko', now: 3000 });
  ok(ra.better && ra.doc.jam['21'].score === 5000, 'a Pet Rally best keeps the jam scores');
  ok(
    !('food' in r.doc) && !('fun' in r.doc) && !('coins' in r.doc) && Object.keys(r.doc).sort().join() === 'hop,jam,person,rally',
    'a score doc holds only scores (no food, fun, level or coins)',
  );
}
{
  const m = P.mergeBests({ jam: { 11: 300, 12: 9e9, 99: 500, 21: { score: 900 } } }, { jam: { 11: { score: 600, at: 1 }, 21: -5 } });
  ok(m.jam['11'] === 600 && m.jam['21'] === 900 && m.jam['12'] === J.jamMax(12) && !('99' in m.jam), 'bests: the better of phone and server, capped, real levels only');
  const docs = [
    { person: 'A', jam: { 11: { score: 900, at: 5 } } },
    { person: 'B', jam: { 11: { score: 1200, at: 9 }, 12: { score: 300, at: 1 } } },
    { person: 'C', jam: { 11: { score: 900, at: 2 } } },
    { person: 'D', hop: { best: 5 } },
    { person: 'E', jam: { 11: { score: 9e9, at: 1 } } },
  ];
  const b = P.boardOf(docs, 'jam', { level: 11 });
  ok(b.map((r) => r.name).join() === 'E,B,C,A' && b[0].best === J.jamMax(11), 'board: highest first, capped, ties to whoever was first');
  ok(P.boardOf(docs, 'jam', { level: 12 }).length === 1 && P.boardOf(docs, 'jam', { level: 13 }).length === 0, 'board: one per song and difficulty');
  ok(P.boardOf(docs, 'hop').length === 1, 'the Hop board doesn’t mix in jam scores');
}

console.log(failures ? `${passes} passed, ${failures} failed` : `${passes} passed, 0 failed`);
if (failures) process.exit(1);
