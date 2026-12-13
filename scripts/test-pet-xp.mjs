// Pet XP (3.12, functions/shared/petxp.js and shared/pets.js):
// - a pet's level is its lab XP plus what it earned from games and feeding,
//   so on the day this ships nobody's pet drops a level (checked on a season
//   of real-looking lab time, several pets each, and odd stored values);
// - what a finished game and a pet item are worth, the daily caps, and a run
//   id paying once;
// - the XP lands on the right pet in a doc (first, extra, more), merges keep
//   the larger, a gift leaves it behind, and battles read the new level.
// Run: node scripts/test-pet-xp.mjs
import * as P from '../functions/shared/pets.js';
import * as X from '../functions/shared/petxp.js';
import { teamDay } from '../functions/shared/coins.js';

let failures = 0;
let passes = 0;
const check = (ok, label) => {
  if (ok) passes++;
  else {
    failures++;
    console.log('FAIL', label);
  }
};
const eq = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), `${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

const H = 3600000;
const D = 24 * H;
const NOW = Date.parse('2026-12-11T21:00:00Z');

// ---- 1. Levels on ship day: never lower, with a season of lab time ----
// The 3.11 level, pinned: lab time only.
const oldLevel = (pet, person, shifts, now) => P.levelOf(P.petXp(person, shifts, pet.adoptedAt || 0, now)).level;
// A seeded random, so the season is the same every run.
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const people = ['Asher Mosseri', 'Cooper Mlezcko', 'Sophia Bermudez', 'Shrey Kumar', 'Ira Kumar', 'Jackson Lucks', 'Matthew Kuehl'];
const shifts = [];
for (const person of people) {
  const keen = 0.3 + rnd() * 0.6;
  for (let d = 150; d >= 0; d--) {
    if (rnd() > keen) continue;
    const start = NOW - d * D - (4 + rnd() * 3) * H;
    const len = (0.5 + rnd() * 4) * H;
    shifts.push({ person, start, end: d === 0 && rnd() < 0.3 ? null : start + len });
    // Now and then a second shift that overlaps the first.
    if (rnd() < 0.1) shifts.push({ person, start: start + len / 2, end: start + len * 1.5 });
  }
}
let compared = 0;
for (const person of people) {
  const list = [0, 1, 2, 3].map((i) => ({ ...P.newPet('cat', `Pet ${i}`, NOW - (140 - i * 35) * D), person }));
  // As stored today (no XP yet), with XP, and with odd values a broken write might leave.
  for (const extra of [undefined, 0, 7, 250, -5, NaN, 'lots', null, 1e30]) {
    for (const pet of list) {
      const p = extra === undefined ? pet : { ...pet, xpEarned: extra };
      const before = oldLevel(pet, person, shifts, NOW);
      const after = P.petState(p, { shifts, now: NOW }).level;
      compared++;
      if (after < before) check(false, `${person}'s ${pet.name} with xpEarned ${extra} dropped from ${before} to ${after}`);
      if ((extra === undefined || extra === 0 || !(extra > 0)) && after !== before) check(false, `${person}'s ${pet.name} with xpEarned ${extra} changed level ${before} → ${after}`);
    }
  }
}
check(compared === people.length * 4 * 9, `compared ${compared} pets`);
{
  const person = 'Cooper Mlezcko';
  const pet = { ...P.newPet('dog', 'Biscuit', NOW - 100 * D), person };
  const lab = P.petXp(person, shifts, pet.adoptedAt, NOW);
  const st = P.petState({ ...pet, xpEarned: 40 }, { shifts, now: NOW });
  eq([st.labXp, st.earnedXp, st.xp], [lab, 40, lab + 40], 'petState: lab XP, earned XP and the total');
  check(st.level === P.levelOf(lab + 40).level, 'the level is from the total');
  check(P.totalXp(person, { ...pet, xpEarned: 40 }, shifts, NOW) === lab + 40, 'totalXp');
  eq(P.earnedXp({ xpEarned: 1e30 }), P.XP_MAX, 'a huge stored number is capped');
  eq([P.earnedXp({ xpEarned: 3.7 }), P.earnedXp({}), P.earnedXp(null), P.earnedXp({ xpEarned: '12' })], [3, 0, 0, 0], 'only whole positive numbers count');
}
// A brand new pet with no lab time: level 1, and earned XP alone grows it.
{
  const pet = { ...P.newPet('fox', 'Ember', NOW - H), person: 'Nobody Here' };
  eq(P.petState(pet, { shifts, now: NOW }).level, 1, 'new pet, no lab time: level 1');
  eq(P.petState({ ...pet, xpEarned: 6 }, { shifts, now: NOW }).level, 2, '6 earned XP: level 2');
  eq(P.petState({ ...pet, xpEarned: 24 }, { shifts, now: NOW }).level, 3, '24 earned XP: level 3');
}

// ---- 2. What a game is worth ----
eq(X.gameXp({ game: 'hop', mode: 'easy', level: 0 }), 1, 'Easy Hop: 1');
eq(X.gameXp({ game: 'hop', mode: 'normal', level: 0 }), 2, 'Normal Hop: 2');
eq(X.gameXp({ game: 'rally', mode: 'nightmare', level: 3 }), 7, 'Nightmare Rally: 7');
eq(X.gameXp({ game: 'rally', mode: 'nightmare', level: 3 }, true), 10, 'Nightmare Rally, new best: 10');
eq(X.gameXp({ game: 'stack', mode: 'infinite', level: 0 }), 4, 'Infinite counts like Harder: 4');
eq(X.gameXp({ game: 'defense', mode: 'hard', level: 2, stars: 3 }, true), 6, 'Hard Pet Defense, new best: 6');
// Pet Jam and the beat games keep the difficulty in the level (song × 10 + index).
eq(X.scoreMode({ game: 'jam', mode: 'normal', level: 32 }), 'hard', 'Jam level 32 is Hard');
eq(X.scoreMode({ game: 'drums', mode: 'normal', level: 16 }), 'nightmare', 'Drums level 16 is Nightmare');
eq(X.scoreMode({ game: 'pads', mode: 'normal', level: 10 }), 'easy', 'Pads level 10 is Easy');
eq(X.gameXp({ game: 'run', mode: 'normal', level: 15 }), 6, 'Beat Run Impossible: 6');
check(Object.values(X.FEED_XP).every((n) => n > 0) && P.PET_ITEMS.every((i) => X.feedXp(i.id) > 0), 'every pet item pays some XP');
eq(X.feedXp('perk'), 0, 'anything else pays none');

// ---- 3. The daily caps and paying a run once ----
{
  let doc = null;
  let paid = 0;
  const runs = [];
  for (let i = 0; i < 12; i++) {
    const run = `run-${String(i).padStart(4, '0')}`;
    runs.push(run);
    const r = X.xpPay(doc, 'games', 4, { now: NOW, run });
    paid += r.xp;
    if (r.ledger) doc = r.ledger;
  }
  eq(paid, X.GAME_XP_DAY, `games stop at ${X.GAME_XP_DAY} a day`);
  eq(doc.runs.length, 12, 'every run is remembered, even past the cap');
  const again = X.xpPay(doc, 'games', 4, { now: NOW, run: runs[0] });
  eq([again.xp, again.dup, again.ledger], [0, true, null], 'a run sent again pays nothing and changes nothing');
  const capped = X.xpPay(doc, 'games', 4, { now: NOW, run: 'run-new-one' });
  eq([capped.xp, capped.capped], [0, true], 'past the cap: 0, and it says so');
  eq(X.xpPay(doc, 'games', 4, { now: NOW }).xp, 0, 'no run id: no XP');
  eq(X.xpPay(null, 'games', 4, { now: NOW, run: 'bad id!' }).xp, 4, 'the cap is per run id given (cleanRun checks ids before this)');
  // The next team day: the count starts over, the paid runs are still known.
  const tomorrow = NOW + D;
  check(teamDay(tomorrow) !== teamDay(NOW), 'tomorrow is another team day');
  eq(X.xpPay(doc, 'games', 4, { now: tomorrow, run: 'run-tomorrow' }).xp, 4, 'a new day pays again');
  eq(X.xpPay(doc, 'games', 4, { now: tomorrow, run: runs[3] }).dup, true, 'yesterday’s run still pays nothing');
  eq(X.xpLeft(doc, 'games', NOW), 0, 'nothing left today');
  eq(X.xpLeft(doc, 'games', tomorrow), X.GAME_XP_DAY, 'all of it tomorrow');
  // Feeding has its own cap.
  let f = doc;
  let fed = 0;
  for (let i = 0; i < 6; i++) {
    const r = X.xpPay(f, 'feed', 4, { now: NOW });
    fed += r.xp;
    if (r.ledger) f = r.ledger;
  }
  eq(fed, X.FEED_XP_DAY, `feeding stops at ${X.FEED_XP_DAY} a day, apart from games`);
  eq(X.xpPay(null, 'feed', -3, { now: NOW }).xp, 0, 'a negative amount pays nothing');
  eq(X.xpPay(null, 'feed', 2.9, { now: NOW }).xp, 2, 'a fraction is rounded down');
  eq(X.xpPay(null, 'coins', 5, { now: NOW, run: 'run-0000' }).xp, 0, 'an unknown source pays nothing');
  // The remembered runs stay a bounded list.
  let big = null;
  for (let i = 0; i < 200; i++) big = X.xpPay(big, 'games', 1, { now: NOW, run: `r-${String(i).padStart(6, '0')}` }).ledger;
  eq(big.runs.length, X.RUNS_KEPT, `at most ${X.RUNS_KEPT} runs kept`);
  // A broken doc reads as empty.
  eq(X.ledgerNow({ day: teamDay(NOW), games: 'x', feed: -2, runs: 'nope' }, NOW), { day: teamDay(NOW), games: 0, feed: 0, runs: [] }, 'odd values read as 0');
}
eq([X.cleanRun('a1b2c3d4e5'), X.cleanRun('short'), X.cleanRun('has space in it'), X.cleanRun(12345678), X.cleanRun('x'.repeat(41))], ['a1b2c3d4e5', '', '', '', ''], 'run ids');

// ---- 4. On the right pet; merges, gifts, battles ----
{
  const a = P.newPet('cat', 'Mochi', NOW - 90 * D);
  const b = P.newPet('dog', 'Rex', NOW - 60 * D);
  const c = P.newPet('fox', 'Ember', NOW - 30 * D);
  const doc = P.docOf('Sophia Bermudez', [a, b, c]);
  const d1 = X.withXp(doc, 0, 5);
  eq(P.petsIn(d1).map((p) => p.xpEarned || 0), [5, 0, 0], 'the first pet');
  const d2 = X.withXp(d1, 1, 3);
  eq(P.petsIn(d2).map((p) => p.xpEarned || 0), [5, 3, 0], 'the second (extra)');
  const d3 = X.withXp(X.withXp(d2, 2, 4), 2, 4);
  eq(P.petsIn(d3).map((p) => p.xpEarned || 0), [5, 3, 8], 'the third (more), twice');
  eq(X.withXp(d3, 5, 9), d3, 'a pet that isn’t there: no change');
  eq(X.withXp(d3, 0, 0), d3, '0 XP: no change');
  eq(P.petsIn(d3).map((p) => p.name), ['Mochi', 'Rex', 'Ember'], 'order kept');
  // A finished game pays the pet played with (sent as born), not always the first.
  const list = P.petsIn(doc);
  eq(X.playingPet(list, c.adoptedAt), 2, 'game XP: the pet played with (third)');
  eq(X.playingPet(list, String(b.adoptedAt)), 1, 'game XP: born sent as text');
  eq(X.playingPet(list, undefined), 0, 'game XP: no born (older app) pays the first pet');
  eq(X.playingPet(list, 12345), 0, 'game XP: a pet that’s gone pays the first pet');
  eq(P.petsIn(X.withXp(doc, X.playingPet(list, c.adoptedAt), 4)).map((p) => p.xpEarned || 0), [0, 0, 4], 'game XP lands on the third pet');
  // The other moves keep it.
  const r = P.petEdit('rename', { born: c.adoptedAt, name: 'Blaze' }, { me: 'Sophia Bermudez', doc: d3, shifts, now: NOW });
  eq(P.petsIn(r.doc)[2].xpEarned, 8, 'a rename keeps its XP');
  const rel = P.petEdit('release', { born: a.adoptedAt }, { me: 'Sophia Bermudez', doc: d3, shifts, now: NOW });
  eq(P.petsIn(rel.doc).map((p) => p.xpEarned || 0), [3, 8], 'rehoming the first moves the next one up with its XP');
  // Two copies (a rename): the larger XP.
  const old = P.docOf('Sophia B', [{ ...a, xpEarned: 9 }]);
  const merged = P.mergePetDocs('Sophia Bermudez', [d3, old]);
  eq(P.petsIn(merged)[0].xpEarned, 9, 'merged copies keep the larger XP');
  const merged2 = P.mergePetDocs('Sophia Bermudez', [P.docOf('Sophia Bermudez', [a]), P.docOf('Sophia B', [a])]);
  eq('xpEarned' in P.petsIn(merged2)[0], false, 'no XP anywhere: none added');
  // A gift: its level starts over with the new owner (lab time and XP).
  const gift = P.giftOffer({ born: b.adoptedAt, to: 'Shrey Kumar' }, { me: 'Sophia Bermudez', doc: d3, to: 'Shrey Kumar', toOk: true, shifts, now: NOW });
  check(gift.ok, 'offer made');
  const acc = P.giftAccept(gift.gift, { me: 'Shrey Kumar', doc: null, giverDoc: d3, giver: 'Sophia Bermudez', shifts, now: NOW + H });
  eq([acc.ok, 'xpEarned' in acc.pet], [true, false], 'a given pet leaves its earned XP behind');
  // Room for another pet and the baby use the level with XP.
  const young = P.docOf('Nobody Here', [{ ...P.newPet('owl', 'Hoot', NOW - H) }]);
  eq(!!P.petEdit('adopt', { species: 'cat', name: 'Two' }, { me: 'Nobody Here', doc: young, shifts, now: NOW }).note, true, 'level 1: no room for another pet');
  const grown = X.withXp(young, 0, P.xpFor(P.GROW_LEVEL));
  eq(P.petEdit('adopt', { species: 'cat', name: 'Two' }, { me: 'Nobody Here', doc: grown, shifts, now: NOW }).ok, true, 'level 5 from XP: room for another');
  eq(P.levelsOf(P.petsIn(grown).map((p) => ({ ...p, person: 'Nobody Here' })), shifts, NOW)[0].level, P.GROW_LEVEL, 'levelsOf reads XP');
}

// ---- 5. Lines the app shows ----
eq(X.xpLine({ xp: 3 }, 'Biscuit'), '+3 XP for Biscuit', '+N XP line');
eq(X.xpLine({ xp: 0, xpCapped: true }, 'Biscuit'), 'Biscuit has all the XP it can get from this today.', 'capped line');
eq(X.xpLine({ xp: 0 }, 'Biscuit'), '', 'nothing to say');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
