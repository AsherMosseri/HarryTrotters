// One photo per pet (3.9.2, functions/shared/petphotos.js): which doc a pet's
// photo lives in, and the pet field carried through submit, approve, decline,
// take down and remove.
import { cleanBorn, decideCheck, petSlot, photoPets, removeCheck, slotFor, submitCheck } from '../functions/shared/petphotos.js';
import { mergePetDocs, petsIn, petsInOrder } from '../functions/shared/pets.js';

let ok = 0;
let bad = 0;
const check = (c, m) => {
  if (c) ok++;
  else {
    bad++;
    console.log('FAIL', m);
  }
};

check(cleanBorn('12') === 12 && cleanBorn(0) === 0 && cleanBorn(-3) === 0 && cleanBorn(1.5) === 0 && cleanBorn('x') === 0 && cleanBorn(2 ** 60) === 0, 'cleanBorn takes only a safe whole number above 0');
check(petSlot('priya', 0) === 'priya' && petSlot('priya', 5) === 'priya--5', 'petSlot: the first pet is the person id, others id--born');
check(slotFor('priya') === 'priya', 'no pet given: the first pet’s slot (as before)');
check(slotFor('priya', { born: 5, lead: true }) === 'priya', 'the first pet uses the person’s slot');
check(slotFor('priya', { born: 7, lead: false }) === 'priya--7', 'another pet gets its own slot');
check(slotFor('priya', { born: 7, lead: true, ownExists: true }) === 'priya--7', 'a pet that already has its own slot keeps it after becoming first');
check(/^[\w-]{1,80}$/.test(slotFor('asher-mosseri', { born: Date.now(), lead: false })), 'slot ids pass the server’s id check for photoDecide');

const file = { url: 'u', path: 'petphotos/a/b.png', w: 100, h: 100 };
const sub = submitCheck({ caption: 'Mochi' }, { me: 'Priya', off: false, mine: null, file, day: '2026-12-11', now: 1, pet: 7 });
check(sub.request?.pet === 7, 'a pet’s photo request says which pet');
const lead = submitCheck({}, { me: 'Priya', off: false, mine: null, file, day: '2026-12-11', now: 1 });
check(lead.request && !('pet' in lead.request), 'the first pet’s request has no pet field (as before)');
const appr = decideCheck({ decision: 'approve' }, { request: sub.request, live: null, me: 'Asher', now: 2 });
check(appr.live?.pet === 7, 'approving keeps which pet it is for');
const leadAppr = decideCheck({ decision: 'approve' }, { request: lead.request, live: null, me: 'Asher', now: 2 });
check(leadAppr.live && !('pet' in leadAppr.live), 'the first pet’s approved photo has no pet field');
const down = decideCheck({ decision: 'remove', note: 'blurry' }, { request: appr.request, live: appr.live, me: 'Asher', now: 3 });
check(down.live === null && down.request.pet === 7, 'taking it down keeps the pet on the record');
const dec = decideCheck({ decision: 'decline' }, { request: sub.request, live: null, me: 'Asher', now: 3 });
check(dec.request.pet === 7 && dec.request.status === 'declined', 'declining keeps the pet');
const rem = removeCheck({ request: appr.request, live: appr.live, me: 'Priya' });
check(rem.request.pet === 7 && rem.request.status === 'removed', 'removing your own keeps the pet on the record');
// The daily limit is per slot (each pet's doc counts its own tries).
let mine = null;
for (let i = 0; i < 3; i++) mine = submitCheck({}, { me: 'Priya', off: false, mine, file, day: 'd', now: i, pet: 7 }).request;
check(!!submitCheck({}, { me: 'Priya', off: false, mine, file, day: 'd', now: 9, pet: 7 }).note, 'three photos a day for one pet');
check(!submitCheck({}, { me: 'Priya', off: false, mine: null, file, day: 'd', now: 9, pet: 8 }).note, 'another pet still has its own three');


// The second pet on screen is the second pet to the server too (Kasha: "I
// can't change the photo of my second pet"). The app shows a doc whose pets
// are out of order in order (src/market.js); the server used the stored order,
// so a pet shown second could be first to it, and its photo went to the first
// pet's slot and never showed on the pet it was for.
const appOrder = (doc) => petsIn(petsInOrder(doc) ? doc : mergePetDocs(doc.person, [doc])); // as src/market.js does
const ordered = { person: 'Kasha', species: 'cat', name: 'Mochi', adoptedAt: 100, extra: { species: 'pig', name: 'Pudding', adoptedAt: 200 } };
const jumbled = { person: 'Kasha', species: 'pig', name: 'Pudding', adoptedAt: 200, extra: { species: 'cat', name: 'Mochi', adoptedAt: 100 } };
check(photoPets(ordered).map((p) => p.name).join() === 'Mochi,Pudding', 'pets in order stay in order');
check(photoPets(jumbled).map((p) => p.name).join() === appOrder(jumbled).map((p) => p.name).join(), 'out of order: the server sees the same order the app shows');
check(photoPets(jumbled)[1].name === 'Pudding', 'the pet shown second is second to the server');
const slotOfPet = (doc, born, ownExists = false) => {
  const list = photoPets(doc);
  const i = list.findIndex((p) => p.adoptedAt === born);
  return slotFor('kasha', { born, lead: i === 0, ownExists });
};
check(slotOfPet(jumbled, 200) === 'kasha--200', 'the second pet’s photo goes in its own slot, even when the stored doc has it first');
check(slotOfPet(jumbled, 100) === 'kasha', 'and the first pet’s in the person’s slot');
check(slotOfPet(jumbled, 200, true) === 'kasha--200', 'changing a second pet’s photo that is already up replaces that one');
check(photoPets(null).length === 0, 'no pets doc: no pets');

console.log(`${ok} passed, ${bad} failed`);
if (bad) process.exit(1);
