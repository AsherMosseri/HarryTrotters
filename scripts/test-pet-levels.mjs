// Pets in 3.2 (functions/shared/pets.js):
// - levels go to 100 on the old curve: every xp keeps the level it had when
//   the top was 30 (nobody drops), and each level past 30 takes longer;
// - titles, rings, gear and nextUnlock past 30 (Royal crown at 50, the jersey
//   at 100 in the Outfit slot), and gear checks for the new slot;
// - more pets: another one (adopt, a baby or a gift) once every pet is
//   level 5, up to the safety limit of 20;
// - pets after the second live in the doc's `more` list, round trip intact,
//   and older docs (no `more`) read as before;
// - every species has art data (a name, a food) and the four new ones exist.
// Run: node scripts/test-pet-levels.mjs
import * as P from '../functions/shared/pets.js';

let failures = 0;
let passes = 0;
const check = (ok, label) => {
  if (ok) passes++;
  else {
    failures++;
    console.log('FAIL', label);
  }
};

// ---- levels ----
// The 3.1 code, pinned: level from xp with the top at 30.
const oldLevel = (xp) => Math.min(30, 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 6)));
check(P.MAX_LEVEL === 100, 'MAX_LEVEL is 100');
for (let xp = 0; xp <= 60000; xp++) {
  const now = P.levelOf(xp).level;
  if (now < oldLevel(xp)) check(false, `xp ${xp} dropped from ${oldLevel(xp)} to ${now}`);
  if (oldLevel(xp) < 10 && now !== oldLevel(xp)) check(false, `xp ${xp} changed level under 10: ${oldLevel(xp)} → ${now}`);
  const L = P.levelOf(xp);
  if (!(L.from <= xp && (L.level === 100 || xp < L.to))) check(false, `xp ${xp} outside its level ${L.level} (${L.from}-${L.to})`);
}
for (let l = 1; l <= 100; l++) if (P.levelOf(P.xpFor(l)).level !== l || (l > 1 && P.levelOf(P.xpFor(l) - 1).level !== l - 1)) check(false, `level ${l} starts at its xp`);
check(P.xpFor(30) === 1686 && P.xpFor(50) === 2886 && P.xpFor(100) === 5886, `3.2 curve: 30 at ${P.xpFor(30)}, 50 at ${P.xpFor(50)}, 100 at ${P.xpFor(100)}`);
check(P.levelOf(P.xpFor(100)).level === 100 && P.levelOf(1e12).level === 100, 'level 100 is the top');
check(P.levelOf(1e12).progress === 1, 'top level: full bar');
for (let l = 12; l <= 100; l++) if (P.xpFor(l) - P.xpFor(l - 1) !== 60) check(false, `level ${l} costs 60`);
check(P.xpFor(11) - P.xpFor(10) === 60 && P.xpFor(10) - P.xpFor(9) === 102, 'the bend at 10');
const mid = P.levelOf(P.xpFor(60) + 10);
check(mid.from === P.xpFor(60) && mid.to === P.xpFor(61) && mid.progress > 0 && mid.progress < 1, 'progress inside level 60');
check(true, 'every xp from 0 to 60,000 has a level at least as high as before');

// ---- titles, rings, gear, unlocks ----
check(P.titleOf(30) === 'Hall of Famer' && P.titleOf(49) === 'Icon' && P.titleOf(50) === 'Royalty' && P.titleOf(100) === 'All-Star', 'titles past 30');
check(P.ringOf(30) === 'gold' && P.ringOf(50) === 'platinum' && P.ringOf(75) === 'diamond' && P.ringOf(100) === 'allstar', 'rings past 30');
const crown = P.gearItem('royalcrown');
const jersey = P.gearItem('jersey');
check(crown && crown.level === 50 && crown.slot === 'head', 'Royal crown: head, level 50');
check(jersey && jersey.level === 100 && jersey.slot === 'body', 'jersey: outfit, level 100');
check(P.GEAR_SLOTS.some((s) => s.id === 'body'), 'Outfit slot');
check(P.nextUnlock(30)?.id === 'royalcrown' && P.nextUnlock(31)?.level === 50, 'after 30, the Royal crown is next');
check(P.nextUnlock(50)?.level === 75 && P.nextUnlock(99)?.id === 'jersey' && P.nextUnlock(100) === null, 'next unlocks to 100, none at the top');
check(P.gearCheck({ body: 'jersey' }, 99).error === 'Number 12 jersey unlocks at level 100.', 'jersey locked at 99');
check(P.gearCheck({ body: 'jersey', head: 'royalcrown' }, 100).gear?.body === 'jersey', 'jersey and crown at 100');
check(!!P.gearCheck({ head: 'jersey' }, 100).error && !!P.gearCheck({ body: 'royalcrown' }, 100).error, 'wrong slots refused');
check(P.cleanGear({ head: 'cap' }).body === '' && P.cleanGear({ body: 'jersey' }).body === 'jersey', 'cleanGear knows the body slot');
const path = P.levelPath();
check(path.at(-1).level === 100 && path.some((r) => r.level === 5 && r.unlocks.some((u) => u.kind === 'room')), 'level path to 100, room at 5');

// ---- species ----
for (const id of ['goat', 'molerat', 'starmole', 'goldendoodle', 'pig']) check(P.isSpecies(id), `species ${id}`);
check(P.speciesOf('pig')?.name === 'Pig' && P.speciesOf('pig').also.includes('piglet'), 'the pig has its other words');
check(P.SPECIES.every((s) => s.name && s.food), 'every species has a name and a food');
check(new Set(P.SPECIES.map((s) => s.id)).size === P.SPECIES.length, 'species ids unique');

// ---- docs with more pets ----
const me = 'Daniel Reyes';
const day = 86400000;
const now = Date.UTC(2026, 10, 5, 20);
// Lab shifts that give pets adopted 40 days ago plenty of levels (8 h a day).
const shifts = Array.from({ length: 30 }, (_, i) => {
  const start = now - (i + 1) * day;
  return { person: me, start, end: start + 8 * 3600000 };
});
const pet = (name, ago, extra = {}) => ({ ...P.newPet('cat', name, now - ago * day), ...extra });
const list = [pet('A', 40), pet('B', 39), pet('C', 38), pet('D', 37)];
const doc = P.docOf(me, list);
check(doc.extra?.name === 'B' && doc.more?.length === 2 && doc.more[1].name === 'D', 'docOf: first, extra, more');
check(!('person' in doc.extra) && doc.more.every((p) => !('person' in p) && !('more' in p)), 'docOf: no person or nesting below the top');
const back = P.petsIn(doc);
check(back.map((p) => p.name).join() === 'A,B,C,D' && back.every((p) => p.person === me), 'petsIn: round trip');
check(P.petsIn({ ...P.docOf(me, list.slice(0, 2)) }).length === 2 && !('more' in P.docOf(me, list.slice(0, 2))), 'two pets: no more list');
const older = { ...list[0], person: me, extra: { ...list[1] } };
check(P.petsIn(older).map((p) => p.name).join() === 'A,B', 'an older doc reads as before');
const fed = P.withPet(doc, 3, { cared: 9 });
check(P.petsIn(fed)[3].cared === 9 && P.petsIn(fed)[0].cared === 0 && P.petsIn(fed).length === 4, 'withPet changes one pet');

// ---- room for another pet ----
const lv = (...ls) => ls.map((level, i) => ({ name: `P${i}`, level }));
check(P.roomBlock([]) === null, 'no pets: room');
check(P.roomBlock(lv(5)) === null && P.roomBlock(lv(5, 12, 99)) === null, 'all at 5 or more: room');
check(!!P.roomBlock(lv(5, 4))?.note && P.roomBlock(lv(5, 4)).note.body.includes('P1 is level 4'), 'one under 5: blocked, named');
check(!!P.roomBlock(lv(...Array(20).fill(50)))?.note.title.includes('20'), 'safety limit 20');
check(P.roomBlock(lv(...Array(19).fill(50))) === null, '19 pets at 50: room for a 20th');

// adopt: needs room
const one = P.docOf(me, [pet('A', 40)]);
let r = P.petEdit('adopt', { species: 'goat', name: 'Clover' }, { me, doc: one, shifts, now });
check(r.ok && P.petsIn(r.doc).length === 2 && P.petsIn(r.doc)[1].species === 'goat', 'adopt a second pet when the first is level 5+');
const two = r.doc;
r = P.petEdit('adopt', { species: 'dog', name: 'Rex' }, { me, doc: two, shifts, now: now + 1000 });
check(!!r.note && r.note.body.includes('Clover is level 1'), 'adopt blocked by a new pet under 5');
r = P.petEdit('adopt', { species: 'dog', name: 'Rex' }, { me, doc: null, shifts, now });
check(r.ok && P.petsIn(r.doc).length === 1, 'first adopt as before');
r = P.petEdit('adopt', { species: 'nope', name: 'Rex' }, { me, doc: one, shifts, now });
check(r.note?.title === 'Pick a pet.', 'unknown species refused');

// a later shift grows Clover: then a third pet and a baby
const later = now + 10 * day;
const more = [...shifts, ...Array.from({ length: 5 }, (_, i) => ({ person: me, start: now + (i + 1) * day, end: now + (i + 1) * day + 8 * 3600000 }))];
r = P.petEdit('adopt', { species: 'starmole', name: 'Twinkle' }, { me, doc: two, shifts: more, now: later });
check(r.ok && P.petsIn(r.doc).length === 3 && r.doc.more?.[0].name === 'Twinkle', 'third pet once both are level 5+ (in `more`)');
const three = r.doc;
r = P.petEdit('hatch', { born: P.petsIn(three)[0].adoptedAt, name: 'Kit' }, { me, doc: three, shifts: more, now: later + 1000 });
check(!!r.note && r.note.body.includes('Twinkle is level 1'), 'baby blocked by a pet under 5');
r = P.petEdit('hatch', { born: P.petsIn(two)[0].adoptedAt, name: 'Kit' }, { me, doc: two, shifts: more, now: later });
check(r.ok && P.petsIn(r.doc).length === 3 && P.petsIn(r.doc)[0].babyBorn && P.petsIn(r.doc)[2].name === 'Kit', 'baby once every pet is 5+');
check(!!P.hatchBlock({ name: 'A', babyBorn: false }, 9, [])?.note && P.hatchBlock({ name: 'A', babyBorn: false }, 10, lv(10)) === null, 'hatchBlock: level 10 and room');
// release from the middle keeps the rest in order
r = P.petEdit('release', { born: P.petsIn(three)[1].adoptedAt }, { me, doc: three, shifts: more, now: later });
check(r.ok && P.petsIn(r.doc).map((p) => p.name).join() === 'A,Twinkle' && !r.doc.more, 'release the second of three');
// style the third pet
r = P.petEdit('style', { born: P.petsIn(three)[2].adoptedAt, gear: { head: 'cap' } }, { me, doc: three, shifts: more, now: later });
check(!!r.note, 'a level 1 third pet can’t wear a level 4 cap');

// gifts: accept needs room
const giverDoc = P.docOf('Leonard Brandt', [{ ...pet('Gifty', 50), person: 'Leonard Brandt' }]);
const gift = { from: 'Leonard Brandt', to: me, pet: { ...P.petsIn(giverDoc)[0] }, at: now, status: 'pending' };
r = P.giftAccept(gift, { me, doc: two, giverDoc, giver: 'Leonard Brandt', shifts, now: now + 1000 });
check(!!r.note && !r.status && r.note.body.includes('Clover'), 'gift waits while a pet is under 5');
r = P.giftAccept(gift, { me, doc: one, giverDoc, giver: 'Leonard Brandt', shifts, now: now + 1000 });
check(r.ok && P.petsIn(r.doc).length === 2 && r.giverDoc === null, 'gift accepted with room');
r = P.giftAccept(gift, { me, doc: three, giverDoc, giver: 'Leonard Brandt', shifts: more, now: later });
check(!!r.note, 'gift blocked for a three-pet owner with a level 1 pet');
const full = P.docOf(me, Array.from({ length: 20 }, (_, i) => pet(`N${i}`, 40 - i * 0.01)));
r = P.giftAccept(gift, { me, doc: full, giverDoc, giver: 'Leonard Brandt', shifts, now: now + 1000 });
check(!!r.note && r.note.title.includes('20'), 'gift blocked at 20 pets');

// The level 100 jersey is the goat's.
check(P.unlockedGear(100, 'goat').some((g) => g.id === 'jersey'), 'a level 100 goat has the jersey');
check(!P.unlockedGear(100, 'cat').some((g) => g.id === 'jersey'), 'a level 100 cat doesn’t');
check(P.unlockedGear(100, 'cat').some((g) => g.id === 'royalcrown'), 'everyone still gets the Royal crown');
check(P.gearCheck({ body: 'jersey' }, 100, [], 'goat').gear?.body === 'jersey', 'a goat can wear it');
check(P.gearCheck({ body: 'jersey' }, 100, [], 'cat').error === 'The Number 12 jersey is just for goats.', 'a cat can’t: ' + P.gearCheck({ body: 'jersey' }, 100, [], 'cat').error);
check(P.cleanGear({ body: 'jersey', head: 'crown' }, 'cat').body === '' && P.cleanGear({ body: 'jersey', head: 'crown' }, 'cat').head === 'crown', 'a cat already wearing it stops showing it, the rest stays');
check(P.cleanGear({ body: 'jersey' }, 'goat').body === 'jersey', 'a goat keeps it on');
check(P.nextUnlock(60, 'cat')?.kind === 'ring', 'a level 60 cat’s next unlock isn’t the jersey');
check(P.nextUnlock(80, 'goat')?.id === 'jersey', 'a level 80 goat’s next unlock is the jersey');
check(P.levelPath().find((r) => r.level === 100).unlocks.find((u) => u.name === 'Number 12 jersey')?.only === 'Goats only', 'the level path says Goats only');
check(!P.levelPath('cat').find((r) => r.level === 100).unlocks.some((u) => u.name === 'Number 12 jersey'), 'a cat’s level path leaves it out');

// 3.2.12: the photo as the pet (photoAsPet), on any pet since 3.9.2, and a
// gifted pet doesn't bring the giver's choice along.
{
  const two = P.docOf('Priya', [P.newPet('goat', 'Clover', 1), P.newPet('cat', 'Mochi', 2)]);
  let e = P.petEdit('photoAsPet', { on: true }, { me: 'Priya', doc: two, now: 10 });
  check(e.ok && P.petsIn(e.doc)[0].photoAsPet === true, 'photo as the first pet: on');
  check(P.petsIn(e.doc)[1].photoAsPet !== true, 'the second pet is untouched');
  const off = P.petEdit('photoAsPet', { on: false }, { me: 'Priya', doc: e.doc, now: 11 });
  check(off.ok && P.petsIn(off.doc)[0].photoAsPet === false, 'photo as the pet: off again');
  const notString = P.petEdit('photoAsPet', { on: 'yes' }, { me: 'Priya', doc: two, now: 12 });
  check(P.petsIn(notString.doc)[0].photoAsPet === false, 'only on: true turns it on');
  const second = P.petEdit('photoAsPet', { on: true, born: 2 }, { me: 'Priya', doc: two, now: 13 });
  // 3.9.2: every pet has its own photo, so any pet can show it.
  check(second.ok && P.petsIn(second.doc)[1].photoAsPet === true && P.petsIn(second.doc)[0].photoAsPet !== true, 'the second pet can show its own photo');
  check(!!P.petEdit('photoAsPet', { on: true }, { me: 'Priya', doc: null, now: 14 }).note, 'no pet: refused');
  const giver = P.docOf('Priya', [{ ...P.newPet('goat', 'Clover', 1), photoAsPet: true }]);
  const gift = { from: 'Priya', to: 'Sam', pet: { adoptedAt: 1, name: 'Clover' }, at: 100, status: 'pending' };
  const got = P.giftAccept(gift, { me: 'Sam', doc: null, giverDoc: giver, giver: 'Priya', now: 200 });
  check(got.ok && P.petsIn(got.doc)[0].photoAsPet === undefined, 'a gifted pet comes without the giver’s photo choice');
}

// 3.2.14: feeding a full pet makes it chubby, up to STUFFED, and it runs
// back down like any food. 3.13: a full pet can always be fed (no "is full",
// no "can't eat another bite"), for coins as usual.
{
  const now = 1e12;
  const full = { name: 'Bolt', food: { v: 96, at: now }, fun: { v: 50, at: now } };
  const meal = P.petItem('meal');
  const fed = P.careAfter(full, meal, now);
  check(!fed.error && fed.food?.v === 156 && fed.fun.v === 50, 'a full pet: Buy feeds it, food goes past 100');
  check(P.careAfter(full, meal, now, { extra: true }).food.v === 156, 'the old extra flag changes nothing');
  check(P.overfeeds(meal, 96, 50) && !P.overfeeds(meal, 40, 50), 'overfeeds: only when the item fills nothing');
  check(P.chubbyOf(156) === 2 && P.chubbyOf(110) === 1 && P.chubbyOf(100) === 0, 'chubby levels');
  const stuffed = { ...full, food: { v: 157, at: now } };
  const more = P.careAfter(stuffed, P.petItem('snack'), now);
  check(!more.error && more.food.v === P.STUFFED, 'stuffed: still eats, food stays clamped at STUFFED');
  const top = P.careAfter({ ...full, food: { v: P.STUFFED, at: now } }, meal, now);
  check(!top.error && top.food.v === P.STUFFED, 'at STUFFED: stays at STUFFED');
  const toy = P.PET_ITEMS.find((i) => i.fun && !i.food);
  if (toy) {
    const played = P.careAfter({ ...full, fun: { v: 99, at: now } }, toy, now);
    check(played.error === 'Bolt’s fun is already full.', 'a toy when fun is full: refused, so it costs nothing (it used to sell and change nothing)');
  }
  const later = { ...full, food: { v: 156, at: now } };
  check(P.needNow(later, 'food', now) === 156 && P.needNow(later, 'food', now + 4 * 86400000) === 96, 'it slims back down 15 a day');
  const st = P.petState({ ...later, person: 'Priya', adoptedAt: now - 1 }, { now });
  check(st.chubby === 2 && st.mood === 'happy' || st.chubby === 2, 'petState says how chubby');
  check(P.moodLine('Bolt', { ...st, food: 156, fun: 80, mood: 'happy', away: 0 }).includes('chubby'), 'the mood line mentions it');
  const normal = P.careAfter({ ...full, food: { v: 40, at: now } }, meal, now);
  check(normal.food.v === 100, 'ordinary feeding still stops at 100');
  const keep = P.careAfter({ ...full, food: { v: 120, at: now }, fun: { v: 10, at: now } }, P.petItem('treat'), now);
  check(keep.food.v === 120, 'a treat for fun doesn’t slim a chubby pet');
  check(Object.keys(fed).sort().join() === 'food,fun', 'only food and fun come back (nothing extra stored on the pet)');
}

console.log(`${failures ? 'FAILED' : 'OK'}: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
