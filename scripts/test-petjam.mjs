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
import * as I from '../functions/shared/petjamInf.js';
import { MODE_BLURBS, modeLine } from '../functions/shared/petModes.js';
import { createHash } from 'node:crypto';

const SONGS_BY_ID = Object.fromEntries(J.SONGS.map((s) => [s.id, s]));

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
ok(J.DIFFS.join() === 'easy,normal,hard,harder,wayharder,impossible', 'the six shared difficulties, in order');
ok(J.DIFF_NAMES.wayharder === 'Way harder' && J.DIFF_NAMES.easy === 'Easy', 'difficulty names');
// The 3.5 charts (a hash of each one's notes): 3.6 charts every song again
// from its music, so each one changed (and JAM_KEPT, the charts still the
// same as before, is empty).
const CHARTS_35 = {
  10: '8a03dbf03ddd', 11: '1df087d36511', 12: 'fba5877458bd', 13: 'd39c17ecbe43', 14: '25fed347d256', 15: '744880cda238',
  20: '52f462b0217e', 21: 'c971af0d2352', 22: '2281d05e7a01', 23: '2ea7a1ed2596', 24: 'befd18e8dd59', 25: 'dd63d26d6d4e',
  30: 'e52a9bcd4a58', 31: 'e4468a5023db', 32: '37bb35ad40de', 33: 'c7e2478b6f42', 34: '294ecca90650', 35: '75f9e73fc522',
  40: 'ccbf12a2b7f2', 41: 'b063fa3718bd', 42: '24ceeba59308', 43: '88f8714b883b', 44: 'c80a1f5e182d', 45: '36cacf76e53c',
  50: '11dd3ec03dca', 51: 'f3c64539ef6a', 52: '8b55bd702467', 53: 'e7cee8820fcc', 54: '6c4f427a4fc0', 55: '7f67dbdef732',
};
const hashOf = (c) => createHash('sha1').update(JSON.stringify(c.notes)).digest('hex').slice(0, 12);
for (const lv of J.JAM_LEVELS) {
  const j = J.jamOfLevel(lv);
  const same = hashOf(J.chartOf(j.song, j.diff)) === CHARTS_35[lv];
  ok(same === lv in J.JAM_KEPT, `level ${lv}: ${same ? 'the same chart as 3.5, and kept' : 'a new chart, and marked as new'}`);
  ok(J.jamGenOf(lv) === (J.JAM_KEPT[lv] || J.JAM_GEN), `level ${lv}: its chart generation`);
}

// The band: what plays is plain data, in step order, on the grid.
for (const s of J.SONGS) {
  const band = J.bandOf(s);
  const L = J.layoutOf(s);
  ok(band.length > 0 && band.every((e, i) => i === 0 || e.step >= band[i - 1].step), `${s.name}: the band's sounds, in order`);
  ok(band.every((e) => e.step >= 0 && e.step < L.steps && near(e.step * 2, Math.round(e.step * 2))), `${s.name}: the band plays on sixteenths (32nds in fills)`);
  ok(band.every((e) => ['kick', 'snare', 'hat', 'open', 'crash', 'tom', 'bass', 'chord', 'arp', 'bell'].includes(e.part)), `${s.name}: known band parts`);
  ok(
    band.filter((e) => e.part === 'bass' || e.part === 'chord').every((e) => e.len > 0 && (e.part === 'bass' ? Number.isInteger(e.midi) : e.midis.every(Number.isInteger))),
    `${s.name}: bass and chords have notes and lengths`,
  );
  // Each answer ends with a drum fill, and the fill is in the band.
  const lastP = L.blocks.filter((b) => b.who === 'p');
  ok(
    lastP.every((b) => band.some((e) => e.part === 'tom' && e.step >= b.start + (b.bars - 1) * J.STEPS_PER_BAR && e.step < b.start + b.bars * J.STEPS_PER_BAR)),
    `${s.name}: a drum fill at the end of each answer`,
  );
  ok(JSON.stringify(band) === JSON.stringify(fresh.bandOf(fresh.songOf(s.id))), `${s.name}: the same band every time`);
}
ok(
  J.SONGS.some((s) => J.bandOf(s).some((e) => e.step % 1)),
  'some fills have 32nd notes',
);
const bassNotes = (s) => s.bass.replace(/[^RFO]/g, '').length;
ok(bassNotes(J.SONGS.find((s) => s.boss)) > Math.max(...J.SONGS.filter((s) => !s.boss).map(bassNotes)), 'the boss song has the busiest bass');

// What a chart's note stands for, at its step: the lead (the singer of that
// block sings that pitch then) or a band part that plays then.
const accentAt = (s, step, firstLead) => {
  const ev = J.bandOf(s).filter((e) => e.step === step);
  const has = (p) => ev.some((e) => e.part === p);
  const newChord = step % 16 === 0 && step >= 16 && J.chordAt(s, step) !== J.chordAt(s, step - 16);
  return has('crash') || (has('kick') && has('snare')) || (newChord && has('chord')) || step === firstLead;
};
const table = [];
const balance = [];
const contour = { good: 0, all: 0 };
const echoes = { same: 0, all: 0 };
for (const s of J.SONGS) {
  const sps = J.stepSeconds(s);
  const L = J.layoutOf(s);
  const band = J.bandOf(s);
  const heard = new Map();
  for (const e of band) heard.set(`${e.step}:${e.part}`, e);
  const sung = new Map(L.melody.map((n) => [`${n.who}:${n.step}`, n]));
  const blockOf = (step) => L.blocks.filter((b) => b.start <= step).pop();
  let prev = null;
  let prevStars = 0;
  const row = [s.name];
  const lanesUsed = [0, 0, 0, 0];
  for (const d of J.DIFFS) {
    const c = J.chartOf(s.id, d);
    const tag = `${s.name} ${d}`;
    const di = J.DIFFS.indexOf(d);
    const rules = J.diffRules(d);
    row.push(`${c.player}${c.holds ? ` (+${c.holds} holds)` : ''}`);
    ok(JSON.stringify(c) === JSON.stringify(fresh.chartOf(s.id, d)), `${tag}: the same chart every time`);
    ok(c.player > 0 && c.notes.length > c.player, `${tag}: notes for you and the rival`);
    let heardOk = true;
    let onBeat = true;
    let inLane = true;
    let ownBlock = true;
    const missing = [];
    for (const n of c.notes) {
      const b = blockOf(n.step);
      if (!b || b.who !== n.who) ownBlock = false;
      if (n.src === 'lead') {
        const m = sung.get(`${n.who}:${n.step}`);
        if (!m || m.midi !== n.midi || m.len !== n.len) heardOk = false;
      } else if (!heard.has(`${n.step}:${n.src}`)) {
        heardOk = false;
        missing.push(`${n.step}:${n.src}`);
      }
      if (n.src === 'bass' && heard.get(`${n.step}:bass`)?.midi !== n.midi) heardOk = false;
      if (!near(n.t, n.step * sps, 1e-5) || !near(n.step * 2, Math.round(n.step * 2))) onBeat = false;
      if (!(n.lane >= 0 && n.lane <= 3)) inLane = false;
      if (n.hold < 0 || n.hold >= n.len * sps || (n.hold > 0 && n.src !== 'lead')) heardOk = false;
      if (n.who === 'p') lanesUsed[n.lane]++;
    }
    ok(heardOk, `${tag}: every note is a sound you hear then (the lead, or the band's ${missing.slice(0, 3).join(' ') || 'parts'})`);
    ok(onBeat, `${tag}: every note on the song's sixteenths (or a 32nd in a fill)`);
    ok(inLane && ownBlock, `${tag}: lanes 0 to 3, each note in its own singer's turn`);
    // What each difficulty takes from the music.
    const mine = c.notes.filter((n) => n.who === 'p');
    const srcs = new Set(mine.map((n) => n.src));
    const lead = mine.filter((n) => n.src === 'lead');
    if (d === 'easy' || d === 'normal') ok(srcs.size === 1 && srcs.has('lead'), `${tag}: only the lead`);
    if (d === 'normal') ok(lead.every((n) => n.step % 2 === 0) && lead.length === L.melody.filter((m) => m.who === 'p' && m.step % 2 === 0).length, `${tag}: the lead's whole rhythm in eighths`);
    if (di >= 2) ok(lead.length === L.melody.filter((m) => m.who === 'p').length, `${tag}: every note of the lead`);
    if (d === 'easy') ok(lead.every((n) => n.step % 2 === 0), `${tag}: the lead's main notes, on the beat (or long ones on an eighth)`);
    if (d === 'hard') {
      const extra = mine.filter((n) => n.src !== 'lead');
      ok(extra.length > 0 && extra.every((n) => lead.some((x) => x.t === n.t)), `${tag}: second notes only with a lead note`);
      const first = new Map();
      for (const b of L.blocks) if (b.who === 'p') first.set(b.start, L.melody.find((m) => m.who === 'p' && m.step >= b.start)?.step);
      ok(extra.every((n) => accentAt(s, n.step, first.get(blockOf(n.step).start))), `${tag}: second notes only where the music accents`);
    }
    if (di >= 3) ok(['kick', 'snare', 'tom'].some((p) => srcs.has(p)), `${tag}: the drums get notes of their own`);
    if (di >= 4) ok(srcs.has('bass'), `${tag}: the bass line gets notes`);
    if (d === 'impossible') ok(srcs.has('hat') && srcs.has('chord'), `${tag}: hats and chords too`);
    if (di < 5) ok(mine.every((n) => n.step % 1 === 0), `${tag}: no 32nds below Impossible`);
    // Notes at once: one on Easy and Normal, two on Hard to Way harder, three on Impossible (holds count).
    const most = rules.most;
    let crowd = 0;
    for (const n of mine) {
      const at = mine.filter((x) => near(x.t, n.t, 1e-6) || (x.hold > 0 && x.t < n.t - 1e-6 && x.t + x.hold > n.t - 1e-6)).length;
      crowd = Math.max(crowd, at);
    }
    ok(crowd <= most, `${tag}: at most ${most} at once (most ${crowd})`);
    // Within a lane: never on top of each other, at least MIN_LANE_GAP apart
    // (so a hold never blocks the next note), no long fast jacks.
    let clean = true;
    let spaced = true;
    let closest = Infinity;
    let jacks = true;
    for (const who of ['p', 'r'])
      for (let lane = 0; lane < 4; lane++) {
        const list = c.notes.filter((n) => n.who === who && n.lane === lane);
        let run = 1;
        for (let i = 1; i < list.length; i++) {
          const gap = list[i].t - (list[i - 1].t + list[i - 1].hold);
          if (gap <= 1e-9) clean = false;
          if (gap < J.MIN_LANE_GAP - 1e-6) spaced = false;
          closest = Math.min(closest, gap);
          run = list[i].t - list[i - 1].t < J.JACK_FAST ? run + 1 : 1;
          if (run > J.JACK_MAX) jacks = false;
        }
      }
    ok(clean, `${tag}: no notes on top of each other in a lane`);
    ok(spaced, `${tag}: at least ${J.MIN_LANE_GAP * 1000} ms between notes in a lane, holds included (closest ${Math.round(closest * 1000)} ms)`);
    ok(jacks, `${tag}: never more than ${J.JACK_MAX} quick presses in a row in one lane`);
    ok(
      c.notes.every((n, i) => i === 0 || n.t >= c.notes[i - 1].t),
      `${tag}: in time order`,
    );
    ok(
      [0, 1, 2, 3].every((l) => mine.some((n) => n.lane === l)),
      `${tag}: you use all four lanes`,
    );
    ok(c.items === c.player + c.holds && c.max === c.items * J.ITEM_MAX, `${tag}: the most points is 300 for each note and hold end`);
    // The lead's lanes follow its tune: right going up, left going down,
    // the same lane on a repeat (unless too quick for one lane).
    let good = 0;
    let all = 0;
    for (const b of L.blocks) {
      if (b.who === 'n') continue;
      const ls = c.notes.filter((n) => n.who === b.who && n.src === 'lead' && n.step >= b.start && n.step < b.start + b.bars * 16);
      for (let i = 1; i < ls.length; i++) {
        const dm = Math.sign(ls[i].midi - ls[i - 1].midi);
        const dl = Math.sign(ls[i].lane - ls[i - 1].lane);
        all++;
        if (dm === dl || (dm === 0 && ls[i].t - ls[i - 1].t - ls[i - 1].hold < J.MIN_LANE_GAP)) good++;
      }
    }
    contour.good += good;
    contour.all += all;
    ok(good / all >= 0.85, `${tag}: the lead's lanes follow its tune (${((100 * good) / all).toFixed(0)}%)`);
    // The same phrase is charted the same way every time it comes back (the
    // lead's lanes always; the whole block when its chords are the same too).
    const shape = (b, all) =>
      JSON.stringify(
        c.notes
          .filter((n) => n.who === b.who && n.step >= b.start && n.step < b.start + b.bars * 16 && (all || n.src === 'lead'))
          .map((n) => [n.step - b.start, n.lane, n.hold, n.src]),
      );
    const seen = new Map();
    let sameLead = true;
    let sameAll = true;
    for (const b of L.blocks) {
      if (b.who === 'n') continue;
      const k = `${b.who}:${b.phrase}`;
      if (!seen.has(k)) seen.set(k, b);
      else {
        const a = seen.get(k);
        if (shape(a, false) !== shape(b, false)) sameLead = false;
        if (a.chords.join() === b.chords.join() && shape(a, true) !== shape(b, true)) sameAll = false;
      }
    }
    ok(sameLead && sameAll, `${tag}: the same phrase, the same lanes, every time`);
    // Your answer echoes the call: where you sing the call's tune (the same
    // note, coming from the same note), the same lanes.
    for (let i = 1; i < L.blocks.length; i++) {
      const b = L.blocks[i];
      const a = L.blocks[i - 1];
      if (b.who !== 'p' || a.who !== 'r') continue;
      const callList = c.notes.filter((n) => n.who === 'r' && n.src === 'lead' && n.step >= a.start && n.step < b.start);
      const call = new Map(callList.map((n, k) => [n.step - a.start, { n, prev: callList[k - 1] }]));
      const ans = c.notes.filter((n) => n.who === 'p' && n.src === 'lead' && n.step >= b.start && n.step < b.start + b.bars * 16);
      ans.forEach((n, k) => {
        const m = call.get(n.step - b.start);
        const p = ans[k - 1];
        if (!m || m.n.midi !== n.midi || (k > 0 && (!m.prev || !p || m.prev.midi !== p.midi || m.prev.step - a.start !== p.step - b.start))) return;
        echoes.all++;
        if (m.n.lane === n.lane) echoes.same++;
      });
    }
    // Strictly harder: more notes, more of them a second, more items, a higher rating.
    if (prev) {
      ok(c.player > prev.player && c.nps > prev.nps && c.items > prev.items, `${tag}: more notes than ${J.DIFFS[di - 1]} (${c.player} > ${prev.player}, ${c.nps.toFixed(2)} a second)`);
      ok(c.rating > prev.rating, `${tag}: harder than ${J.DIFFS[di - 1]} (rating ${c.rating.toFixed(1)} > ${prev.rating.toFixed(1)})`);
    }
    if (d === 'easy') ok(c.player <= J.chartOf(s.id, 'normal').player * J.EASY_SHARE, `${tag}: at most ${J.EASY_SHARE * 100}% of Normal’s notes`);
    prev = c;
    const stars = J.starsOf(c);
    ok(stars >= 1 && stars <= 5 && stars >= prevStars, `${tag}: 1-5 stars, not fewer than easier (${stars})`);
    if (d === 'easy') ok(stars === 1, `${tag}: Easy is one star`);
    if (d === 'impossible') ok(stars >= 4, `${tag}: Impossible is four or five stars`);
    prevStars = stars;
    // The singers sing the lead, only the lead, at every difficulty.
    ok(JSON.stringify(c.voice) === JSON.stringify(L.melody.map((n) => ({ who: n.who, step: n.step, len: n.len, midi: n.midi }))), `${tag}: the singers sing the lead, nothing added`);
  }
  table.push(row);
  const sum = lanesUsed.reduce((a, b) => a + b, 0);
  balance.push(`${s.name}: ${lanesUsed.map((x) => `${Math.round((100 * x) / sum)}%`).join(' ')}`);
  ok(lanesUsed.every((x) => x / sum >= 0.12 && x / sum <= 0.4), `${s.name}: lanes used evenly over the song (${lanesUsed.map((x) => Math.round((100 * x) / sum)).join('/')}%)`);
  ok(
    J.DIFFS.some((d) => J.chartOf(s.id, d).holds > 0),
    `${s.name}: some hold notes`,
  );
  const x = J.chartOf(s.id, 'impossible');
  const three = new Map();
  for (const n of x.notes) if (n.who === 'p') three.set(n.t, (three.get(n.t) || 0) + 1);
  ok([...three.values()].some((k) => k >= 3), `${s.name}: Impossible has three-note chords`);
}
ok(contour.good / contour.all >= 0.9, `the lead's lanes follow its tune: ${((100 * contour.good) / contour.all).toFixed(1)}% of moves`);
ok(echoes.same / echoes.all >= 0.75, `answers echo the call: ${((100 * echoes.same) / echoes.all).toFixed(1)}% of shared notes in the same lane`);
ok(
  J.SONGS.some((s) => J.chartOf(s.id, 'impossible').notes.some((n) => n.step % 1)),
  'Impossible has 32nd notes (from the fills)',
);
ok(J.chartOf(99, 'easy') === null && J.chartOf(1, 'extreme') === null, 'no chart for a song or difficulty that isn’t there');
console.log('  notes for you, per song and difficulty:');
console.log(`  ${['Song', ...J.DIFFS].join(' | ')}`);
for (const r of table) console.log(`  ${r.join(' | ')}`);
console.log(`  stars: ${J.SONGS.map((s) => `${s.name} ${J.DIFFS.map((d) => J.starsOf(J.chartOf(s.id, d))).join('')}`).join(', ')}`);
console.log(`  lanes (left to right, all difficulties): ${balance.join('; ')}`);
console.log(`  lead follows its tune: ${((100 * contour.good) / contour.all).toFixed(1)}%; answers echo the call: ${((100 * echoes.same) / echoes.all).toFixed(1)}%`);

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
ok(J.JAM_LEVELS.length === J.SONGS.length * 6, 'a board for every song and difficulty (six each)');
for (const lv of J.JAM_LEVELS) {
  const j = J.jamOfLevel(lv);
  const max = J.jamMax(lv);
  ok(j && J.jamLevel(j.song, j.diff) === lv, `level ${lv} round trip`);
  ok(max === J.chartOf(j.song, j.diff).max && max > 0 && max <= 150000 && max % 100 === 0, `level ${lv}: most points from the chart (${max})`);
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
for (const lv of [0, 1, 9, 16, 19, 60, 61, 10.5, '11', null, -11]) ok(P.cleanScore({ game: 'jam', level: lv, value: 300 }).note, `jam: level ${String(lv)} refused`);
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
  const m = P.mergeBests({ jam: { 11: 300, 12: 9e9, 99: 500, 21: { score: 900, v: 3 } }, jamV: 3 }, { jam: { 11: { score: 600, at: 1, v: 3 }, 21: -5 } });
  ok(m.jam['11'] === 600 && m.jam['21'] === 900 && m.jam['12'] === J.jamMax(12) && !('99' in m.jam), 'bests: the better of phone and server, capped, real levels only');
  const docs = [
    { person: 'A', jam: { 11: { score: 900, at: 5, v: 3 } } },
    { person: 'B', jam: { 11: { score: 1200, at: 9, v: 3 }, 12: { score: 300, at: 1, v: 3 } } },
    { person: 'C', jam: { 11: { score: 900, at: 2, v: 3 } } },
    { person: 'D', hop: { best: 5 } },
    { person: 'E', jam: { 11: { score: 9e9, at: 1, v: 3 } } },
  ];
  const b = P.boardOf(docs, 'jam', { level: 11 });
  ok(b.map((r) => r.name).join() === 'E,B,C,A' && b[0].best === J.jamMax(11), 'board: highest first, capped, ties to whoever was first');
  ok(P.boardOf(docs, 'jam', { level: 12 }).length === 1 && P.boardOf(docs, 'jam', { level: 13 }).length === 0 && P.boardOf(docs, 'jam', { level: 16 }).length === 0, 'board: one per song and difficulty');
  ok(P.boardOf(docs, 'hop').length === 1, 'the Hop board doesn’t mix in jam scores');
}

// ---------- how each difficulty plays ----------
{
  ok(J.DIFFS.every((d) => E.PLAY_RULES[d]), 'play rules for every difficulty');
  for (const d of ['easy', 'normal', 'hard']) {
    const r = E.playRules(d);
    ok(r.windows === 1 && r.drain === 1 && r.speed === 0, `${d}: plays as in 3.4 (same windows, health and speed)`);
  }
  const drains = J.DIFFS.map((d) => E.playRules(d).drain);
  ok(drains.every((x, i) => i === 0 || x >= drains[i - 1]) && E.playRules('harder').drain > 1 && E.playRules('impossible').drain > E.playRules('wayharder').drain, 'a miss costs more from Harder up, most on Impossible');
  const speeds = J.DIFFS.map((d) => E.playRules(d).speed);
  ok(speeds.every((x, i) => i === 0 || x >= speeds[i - 1]) && speeds[3] > 0 && E.speedFor('impossible', 1) === E.playRules('impossible').speed && E.speedFor('impossible', 4) === 4 && E.speedFor('easy', 1.3) === 1.3, 'Harder and up: a faster slowest note speed (a faster setting still wins)');
  const w = E.windowsFor('impossible');
  ok(w.perfect < E.WINDOWS.perfect && w.good < E.WINDOWS.good && w.good >= J.MIN_LANE_GAP, 'Impossible: tighter timing windows (but not tighter than the closest notes in a lane)');
  ok(E.windowsFor('wayharder').good === E.WINDOWS.good, 'Way harder keeps the usual windows');
  const one = () => tiny([{ t: 1 }, { t: 2 }]);
  const imp = E.newRun(one(), { diff: 'impossible' });
  ok(E.press(imp, 0, 1.04).kind === 'great' && E.press(imp, 0, 2.11).kind === 'ghost', 'Impossible: 40 ms off is Great, 110 ms off is not a hit');
  const nor = E.newRun(one());
  ok(E.press(nor, 0, 1.04).kind === 'perfect' && E.press(nor, 0, 2.11).kind === 'good', 'Normal: the same presses are Perfect and Good');
  // The same misses cost more health on the harder ones.
  const notes = Array.from({ length: 4 }, (_, i) => ({ t: 1 + i }));
  const after = (d) => {
    const s = E.newRun(tiny(notes), { diff: d });
    E.advance(s, 3.5);
    return s.health;
  };
  ok(after('normal') > after('harder') && after('harder') > after('wayharder') && after('wayharder') > after('impossible'), 'misses: Normal > Harder > Way harder > Impossible health left');
  ok(near(E.HEALTH.start - after('impossible'), (E.HEALTH.start - after('normal')) * 2, 1e-9), 'Impossible: twice the drain');
}
// A perfect player gets every point on every song and difficulty (each at its own windows).
for (const s of J.SONGS)
  for (const d of J.DIFFS) {
    const c = J.chartOf(s.id, d);
    const run = E.autoPlay(E.newRun(c, { diff: d }));
    const r = E.resultOf(run);
    ok(
      r.score === c.max && r.grade === 'S+' && r.fullCombo && r.accuracy === 100 && r.maxCombo === c.player && run.health > 0,
      `${s.name} ${d}: all Perfect is ${c.max}, S+ (${r.score}, ${r.grade})`,
    );
    const slow = E.resultOf(E.autoPlay(E.newRun(c, { rate: 0.5, diff: d })));
    ok(slow.score === c.max, `${s.name} ${d}: all Perfect at half speed too`);
  }

// ---------- Infinite ----------
{
  ok(P.INFINITE === 'infinite' && modeLine('jam', 'infinite') && J.DIFFS.every((d) => modeLine('jam', d) !== MODE_BLURBS[d]), 'Pet Jam has its own line for every difficulty and Infinite');
  const a = I.infTrack(4242);
  const b = I.infTrack(4242);
  const c = I.infTrack(77);
  a.upTo(400);
  b.upTo(400);
  c.upTo(400);
  const sig = (tr) => JSON.stringify(tr.parts.map((p) => [p.plan.song.id, p.plan.bpm, p.plan.level, p.song.phrases, p.chart.notes]));
  ok(sig(a) === sig(b), 'Infinite: the same seed, the same endless song');
  ok(sig(a) !== sig(c), 'Infinite: another seed, another song');
  const again = I.infPart(4242, 7, a.parts[7].start);
  ok(JSON.stringify(again.chart.notes) === JSON.stringify(a.parts[7].chart.notes) && near(I.infStart(4242, 7), a.parts[7].start, 1e-9), 'Infinite: any part can be made on its own, the same');
  const P0 = a.parts;
  const infContour = { good: 0, all: 0 };
  ok(P0.length >= 15, `Infinite: parts keep coming (${P0.length} in 400 s)`);
  ok(P0.every((p, i) => i === 0 || p.plan.song.id !== P0[i - 1].plan.song.id), 'Infinite: each part moves to another song’s style');
  ok(new Set(P0.slice(0, 5).map((p) => p.plan.song.id)).size === 5, 'Infinite: all five styles come by in the first five parts');
  ok(P0.every((p, i) => i === 0 || near(p.start, P0[i - 1].start + P0[i - 1].seconds, 1e-9)), 'Infinite: parts follow each other with no gaps');
  ok(new Set(P0.slice(5, 10).map((p) => p.plan.root)).size >= 1 && P0[5].plan.root !== SONGS_BY_ID[P0[5].plan.song.id].root, 'Infinite: the second round is in other keys');
  // It gets harder: the difficulty climbs, and so does the tempo against each song's own.
  const lv = P0.map((p) => J.DIFFS.indexOf(p.plan.level));
  ok(lv[0] === 0 && lv.every((x, i) => i === 0 || x >= lv[i - 1]) && lv[lv.length - 1] === 5, 'Infinite: Easy first, a step harder every two parts, up to Impossible');
  // Each round of five against each song's own tempo, on average.
  const fac = (from) => P0.slice(from, from + 5).reduce((x, p) => x + p.plan.bpm / p.plan.song.bpm, 0) / 5;
  ok(fac(0) < 1 && fac(0) < fac(5) && fac(5) < fac(10) && fac(10) > 1.2 && P0.every((p) => p.plan.bpm <= I.BPM_TOP), `Infinite: faster and faster (${fac(0).toFixed(2)}×, ${fac(5).toFixed(2)}×, ${fac(10).toFixed(2)}×; never past ${I.BPM_TOP} BPM)`);
  const rate = (from) => P0.slice(from, from + 2).reduce((x, p) => x + p.chart.items / p.seconds, 0) / 2;
  ok(rate(0) < rate(4) && rate(4) < rate(10), `Infinite: busier as it goes (${rate(0).toFixed(1)}, ${rate(4).toFixed(1)}, ${rate(10).toFixed(1)} notes a second)`);
  for (const p of P0) {
    ok(p.chart.notes.some((n) => n.who === 'p') && p.chart.notes.some((n) => n.who === 'r'), `Infinite part ${p.k}: both singers`);
    let spaced = true;
    for (const who of ['p', 'r'])
      for (let l = 0; l < 4; l++) {
        const list = p.chart.notes.filter((n) => n.who === who && n.lane === l);
        for (let i = 1; i < list.length; i++) if (list[i].t - list[i - 1].t - list[i - 1].hold < J.MIN_LANE_GAP - 1e-6) spaced = false;
      }
    ok(spaced, `Infinite part ${p.k}: at least ${J.MIN_LANE_GAP * 1000} ms between notes in a lane`);
    ok(p.song.fresh && !J.SONGS.includes(p.song), `Infinite part ${p.k}: a song of its own`);
    // Charted by the same charter from its own music: every note a sound
    // you hear (its new lead, or its style's band), the singers sing only the lead.
    const L = J.layoutOf(p.song);
    const heard = new Set(J.bandOf(p.song).map((e) => `${e.step}:${e.part}`));
    const sung = new Map(L.melody.map((n) => [`${n.who}:${n.step}`, n.midi]));
    ok(
      p.chart.notes.every((n) => (n.src === 'lead' ? sung.get(`${n.who}:${n.step}`) === n.midi : heard.has(`${n.step}:${n.src}`))),
      `Infinite part ${p.k}: every note is a sound you hear`,
    );
    ok(p.chart.voice.length === L.melody.length, `Infinite part ${p.k}: the singers sing the lead`);
    for (const b of L.blocks) {
      if (b.who === 'n') continue;
      const ls = p.chart.notes.filter((n) => n.who === b.who && n.src === 'lead' && n.step >= b.start && n.step < b.start + b.bars * 16);
      for (let i = 1; i < ls.length; i++) {
        const dm = Math.sign(ls[i].midi - ls[i - 1].midi);
        infContour.all++;
        if (dm === Math.sign(ls[i].lane - ls[i - 1].lane) || (dm === 0 && ls[i].t - ls[i - 1].t - ls[i - 1].hold < J.MIN_LANE_GAP)) infContour.good++;
      }
    }
  }
  ok(infContour.good / infContour.all >= 0.85, `Infinite: the lead's lanes follow its tune (${((100 * infContour.good) / infContour.all).toFixed(1)}%)`);
  // A perfect player never runs out of breath, and keeps scoring.
  const s = E.newRun({ notes: [], seconds: Infinity }, { diff: 'easy' });
  for (const p of P0) E.extendRun(s, p.chart.notes, { offset: p.start, diff: p.plan.level });
  const ran = E.autoPlay(s, 1 / 120, a.end + 2);
  ok(ran.status === 'play' && ran.counts.miss === 0 && ran.drops === 0 && ran.score === P0.reduce((x, p) => x + p.chart.max, 0), `Infinite: a perfect player gets every point (${ran.score}) and keeps going`);
  // Nobody plays: out of breath in the end (even on Easy's slow start).
  const idle = E.newRun({ notes: [], seconds: Infinity }, { diff: 'easy' });
  for (const p of P0) E.extendRun(idle, p.chart.notes, { offset: p.start, diff: p.plan.level });
  for (let t = 0; t < 400 && idle.status === 'play'; t += 0.05) E.advance(idle, t);
  ok(idle.status === 'failed', `Infinite: no presses runs out of breath (at ${Math.round(idle.t)} s)`);
  ok(E.resultOf(idle).t > 0 && E.resultOf(idle).t < 400, 'Infinite: how long you lasted');
  // The server's cap: notes a second from the start, for many seeds and a long run.
  let worst = 0;
  let worstRate = 0;
  for (const seed of [1, 2, 3, 99, 4242, 123456, 2 ** 32 - 1, 777, 31337, 8080]) {
    const tr = I.infTrack(seed);
    tr.upTo(seed === 1 ? 1800 : 700);
    const times = [];
    for (const p of tr.parts)
      for (const n of p.chart.notes)
        if (n.who === 'p') {
          times.push(p.start + n.t - E.WINDOWS.good);
          if (n.hold > 0) times.push(p.start + n.t + n.hold - E.HOLD_GRACE);
        }
    times.sort((x, y) => x - y);
    times.forEach((t, i) => {
      worst = Math.max(worst, i + 1 - (I.JAM_INF_ITEMS_PER_SEC * Math.max(0, t) + I.JAM_INF_ITEMS_EXTRA));
      if (t > 30) worstRate = Math.max(worstRate, (i + 1) / t);
    });
  }
  ok(worst <= 0, `Infinite: never more than ${I.JAM_INF_ITEMS_PER_SEC} notes a second (+${I.JAM_INF_ITEMS_EXTRA}) from the start (busiest ${worstRate.toFixed(2)} a second)`);
  ok(worstRate < I.JAM_INF_ITEMS_PER_SEC * 0.75, 'Infinite: the cap has room');
  console.log(`  Infinite: lead follows its tune ${((100 * infContour.good) / infContour.all).toFixed(1)}%; busiest ${worstRate.toFixed(2)} items a second from the start (cap ${I.JAM_INF_ITEMS_PER_SEC} + ${I.JAM_INF_ITEMS_EXTRA}); notes a second ${rate(0).toFixed(1)} → ${rate(4).toFixed(1)} → ${rate(10).toFixed(1)}`);
  // cleanScore and the board for Infinite.
  const okScore = P.cleanScore({ game: 'jam', mode: 'infinite', value: 12300, ms: 95000, seed: 4242 });
  ok(!okScore.note && okScore.value === 12300 && okScore.ms === 95000 && okScore.seed === 4242 && okScore.level === 0, 'Infinite: a real score is fine');
  ok(P.cleanScore({ game: 'jam', mode: 'infinite', value: ran.score, ms: Math.ceil(a.end * 1000), seed: 4242 }).value === ran.score, 'Infinite: a perfect run’s score is fine');
  ok(P.infJamMax(60000) === (60 * I.JAM_INF_ITEMS_PER_SEC + I.JAM_INF_ITEMS_EXTRA) * 300, 'Infinite: the most a minute can score');
  for (const [inp, why] of [
    [{ value: P.infJamMax(60000) + 300, ms: 60000, seed: 5 }, 'more than the time allows'],
    [{ value: 12350, ms: 95000, seed: 5 }, 'not a whole step'],
    [{ value: 0, ms: 95000, seed: 5 }, 'zero'],
    [{ value: 300, ms: 500, seed: 5 }, 'a run under a second'],
    [{ value: 300, ms: 4 * 3600000, seed: 5 }, 'over three hours'],
    [{ value: 300, ms: 95000 }, 'no seed'],
    [{ value: 300, ms: 95000, seed: 0 }, 'seed 0'],
    [{ value: 300, ms: 95000, seed: 1.5 }, 'a fractional seed'],
    [{ value: 300, ms: '95000', seed: 5 }, 'a time that isn’t a number'],
    [{ value: 1e15, ms: 3 * 3600000, seed: 5 }, 'huge'],
  ])
    ok(P.cleanScore({ game: 'jam', mode: 'infinite', ...inp }).note, `Infinite: ${why} refused`);
  let r = P.scoreAfter(null, okScore, { me: 'Cooper Mlezcko', now: 5 });
  ok(r.better && r.doc.inf.jam.best === 12300 && r.doc.inf.jam.ms === 95000 && r.doc.inf.jam.seed === 4242 && !Object.keys(r.doc.jam).length, 'Infinite: a best goes in inf.jam');
  const lower = P.scoreAfter(r.doc, P.cleanScore({ game: 'jam', mode: 'infinite', value: 9000, ms: 300000, seed: 9 }), { me: 'Cooper Mlezcko', now: 6 });
  ok(!lower.better && lower.doc.inf.jam.best === 12300, 'Infinite: a lower score isn’t kept, however long it lasted');
  r = P.scoreAfter(r.doc, P.cleanScore({ game: 'jam', level: 11, value: 900 }), { me: 'Cooper Mlezcko', now: 7 });
  ok(r.doc.inf.jam.best === 12300 && r.doc.jam['11'].score === 900, 'Infinite and a song’s best live side by side');
  const docs = [
    { person: 'A', inf: { jam: { best: 5000, ms: 61000, seed: 3, at: 4 } } },
    { person: 'B', inf: { jam: { best: 8000, ms: 70000, seed: 4, at: 9 }, hop: { best: 50, ms: 60000, at: 1 } } },
    { person: 'C', jam: { 11: { score: 900, at: 2 } } },
  ];
  const board = P.boardOf(docs, 'jam', { mode: 'infinite' });
  ok(board.map((x) => x.name).join() === 'B,A' && board[0].best === 8000 && board[0].ms === 70000, 'Infinite board: highest score first, with how long it lasted');
  ok(P.boardOf(docs, 'hop', { mode: 'infinite' }).map((x) => x.name).join() === 'B', 'the Hop Infinite board doesn’t mix in Jam');
  const m = P.mergeBests({ inf: { jam: { best: 300, ms: 2000, seed: 1 } } }, { inf: { jam: { best: 600, ms: 3000, seed: 2, at: 1 } } });
  ok(m.inf.jam.best === 600 && m.inf.jam.seed === 2, 'Infinite bests: the better of phone and server');
}

// ---------- old bests ----------
{
  // 3.6 charts every song again: a best from 3.4 or 3.5 (on the old charts)
  // drops off, never crashes; a best set since stays. JAM_KEPT would keep
  // an old chart's bests if it were still the same.
  ok(J.JAM_GEN === 3 && J.JAM_LEVELS.every((lv) => J.jamGenOf(lv) === 3), 'generations: every chart is new in 3.6');
  ok(J.JAM_LEVELS.every((lv) => !J.jamFits(lv) && !J.jamFits(lv, 2) && J.jamFits(lv, 3) && J.jamFits(lv, 4)), 'generations: only bests from 3.6 on fit');
  ok(!J.jamFits(99, 3) && !J.jamFits(11, 'x') && !J.jamFits(11, 2.5), 'generations: junk never fits');
  const old = { person: 'Old', jam: { 11: { score: 9000, at: 1 }, 13: { score: 13800, at: 1, v: 2 }, 12: { score: 300, at: 2, v: 3 } } };
  const m = P.mergeBests(old);
  ok(!('11' in m.jam) && !('13' in m.jam) && m.jam['12'] === 300 && m.jamV === J.JAM_GEN, 'old bests: 3.4 and 3.5 bests drop, a 3.6 one stays');
  ok(P.boardOf([old], 'jam', { level: 11 }).length === 0 && P.boardOf([old], 'jam', { level: 13 }).length === 0 && P.boardOf([old], 'jam', { level: 12 }).length === 1, 'old bests: off the boards');
  // On the phone: a record from 3.5 (jamV 2) or 3.4 (none) is all old.
  ok(Object.keys(P.mergeBests({ hop: 3, jam: { 11: 600, 33: 900 }, jamV: 2 }).jam).length === 0 && Object.keys(P.mergeBests({ jam: { 11: 600 } }).jam).length === 0, 'phone: old records drop off');
  const resaved = JSON.parse(JSON.stringify({ ...P.mergeBests({ jam: { 11: 600 }, jamV: 2 }), jam: { 11: 700 } }));
  ok(P.mergeBests(resaved).jam['11'] === 700, 'phone: a best set since is kept');
  // An old best that was at the old chart's top is more than the new chart can score: dropped, not capped.
  const huge = P.mergeBests({ jam: { 21: { score: 9e9, at: 1, v: 2 } } });
  ok(!('21' in huge.jam), 'an old best is dropped, never capped onto the new chart');
  // The server: an old best is replaced by any new one, even a lower one.
  const r = P.scoreAfter(old, P.cleanScore({ game: 'jam', level: 13, value: 300 }), { me: 'Old', now: 9 });
  ok(r.better && r.doc.jam['13'].score === 300 && r.doc.jam['13'].v === J.JAM_GEN, 'server: a new best replaces an old one');
  const r2 = P.scoreAfter(r.doc, P.cleanScore({ game: 'jam', level: 13, value: 200 }), { me: 'Old', now: 10 });
  ok(!r2.better, 'server: then only a better one');
  const r3 = P.scoreAfter(old, P.cleanScore({ game: 'jam', level: 12, value: 200 }), { me: 'Old', now: 9 });
  ok(!r3.better && r3.doc.jam['12'].score === 300, 'server: a 3.6 best still counts');
  // Junk never crashes.
  const junk = { person: 'J', jam: { 11: null, 12: 'x', 13: { score: 'a', v: 'b' }, 14: { score: 300, v: 2.5 }, 15: { score: 300, v: 3 } }, jamV: 'old' };
  let threw = false;
  try {
    P.mergeBests(junk);
    for (const lv of J.JAM_LEVELS) P.boardOf([junk], 'jam', { level: lv });
  } catch {
    threw = true;
  }
  ok(!threw && P.mergeBests(junk).jam['15'] === 300 && !('14' in P.mergeBests(junk).jam), 'junk bests never crash');
}
// The new difficulties are boards of their own.
for (const d of ['harder', 'wayharder', 'impossible']) {
  const lv = J.jamLevel(3, d);
  const c = P.cleanScore({ game: 'jam', level: lv, value: J.jamMax(lv) });
  ok(!c.note && c.level === lv && lv === 30 + J.DIFFS.indexOf(d), `Match Day ${d}: level ${lv}, its top score is fine`);
  const r = P.scoreAfter(null, c, { me: 'A', now: 1 });
  ok(P.boardOf([r.doc], 'jam', { level: lv })[0]?.best === J.jamMax(lv) && P.boardOf([r.doc], 'jam', { level: 31 }).length === 0, `Match Day ${d}: its own board`);
}

console.log(failures ? `${passes} passed, ${failures} failed` : `${passes} passed, 0 failed`);
if (failures) process.exit(1);
