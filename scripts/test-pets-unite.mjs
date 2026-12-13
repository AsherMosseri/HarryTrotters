// Pets kept under two of a person's names (shared/pets.js mergePetDocs,
// functions/petsUnite.js): one doc, every pet once, nothing lost.
import { mergePetDocs, petsIn, docOf, petsInOrder } from '../functions/shared/pets.js';

import { checks } from './assert.mjs';

const { ok, done } = checks();
const pet = (name, adoptedAt, foodAt = adoptedAt, cared = 0) => ({ species: 'dog', name, adoptedAt, food: { v: 50, at: foodAt }, fun: { v: 50, at: foodAt }, cared });

// Old name's doc has the first pet; the new name's doc has a gift.
const oldDoc = docOf('Kasha J', [pet('Noodle', 100)]);
const newDoc = docOf('Kasha Jurasic', [pet('Pip', 200)]);
const m = mergePetDocs('Kasha Jurasic', [newDoc, oldDoc]);
const list = petsIn(m);
ok(list.length === 2, 'two pets', list.length);
ok(m.person === 'Kasha Jurasic', 'person is current name');
ok(list.map((p) => p.name).sort().join() === 'Noodle,Pip', 'both kept');
ok(list[0].name === 'Noodle' && list[1].name === 'Pip', 'first pet stays first (oldest), not the current doc');
ok(list[1].person === 'Kasha Jurasic', 'second pet carries person');

// The same pet in both docs: the copy cared for last wins, care count max.
const a = docOf('Kasha J', [pet('Noodle', 100, 500, 7)]);
const b = docOf('Kasha Jurasic', [pet('Noodle', 100, 900, 3)]);
const d = petsIn(mergePetDocs('Kasha Jurasic', [a, b]));
ok(d.length === 1, 'duplicate once', d.length);
ok(d[0].food.at === 900, 'latest care kept');
ok(d[0].cared === 7, 'care count max');
const d2 = petsIn(mergePetDocs('Kasha Jurasic', [b, a]));
ok(d2[0].food.at === 900 && d2[0].cared === 7, 'order does not change the winner');

// Three pets over two docs, with extra/more kept.
const x = docOf('A', [pet('One', 1), pet('Two', 2)]);
const y = docOf('B', [pet('Three', 3), pet('Two', 2, 50)]);
const z = petsIn(mergePetDocs('B', [y, x]));
ok(z.length === 3, 'three pets', z.map((p) => p.name).join());
ok(z.filter((p) => p.name === 'Two').length === 1 && z.find((p) => p.name === 'Two').food.at === 50, 'Two once, later copy');

// The real-pet photo (3.3.2 bug): Kasha's first pet showed the photo, then a
// gift came under her new name; the merge must keep Noodle first, with its photo.
{
  const old = docOf('Kasha J', [{ ...pet('Noodle', 100), photoAsPet: true }]);
  const gift = docOf('Kasha Jurasic', [pet('Pip', 200)]);
  const merged = mergePetDocs('Kasha Jurasic', [gift, old]);
  const l = petsIn(merged);
  ok(l[0].name === 'Noodle' && l[0].photoAsPet === true, 'photo pet first after merge');
  ok(petsInOrder(merged), 'merged doc in order');
  // A doc an earlier merge left out of order: repaired, photo back on top.
  const broken = docOf('Kasha Jurasic', [pet('Pip', 200), { ...pet('Noodle', 100), photoAsPet: true }]);
  ok(!petsInOrder(broken), 'broken doc detected');
  const fixed = petsIn(mergePetDocs('Kasha Jurasic', [broken]));
  ok(fixed[0].name === 'Noodle' && fixed[0].photoAsPet === true && fixed[1].name === 'Pip', 'repair puts Noodle first with photo');
  ok(fixed.length === 2, 'repair keeps every pet');
  // A pet in both docs, photo on the older copy only: the photo stays.
  const p1 = docOf('Kasha J', [{ ...pet('Noodle', 100, 300), photoAsPet: true }]);
  const p2 = docOf('Kasha Jurasic', [pet('Noodle', 100, 900)]);
  const kept = petsIn(mergePetDocs('Kasha Jurasic', [p2, p1]));
  ok(kept[0].photoAsPet === true && kept[0].food.at === 900, 'photo survives the newer copy');
  // Normal docs (adopt, hatch, gift all append newer pets) are in order.
  ok(petsInOrder(docOf('A', [pet('One', 1), pet('Two', 2), pet('Three', 3)])), 'normal doc in order');
  ok(petsIn(mergePetDocs('A', [docOf('A', [{ species: 'cat', name: 'X' }, pet('One', 1)])]))[0].name === 'One', 'missing adoptedAt goes last');
}

// One doc in: same pets back.
const one = petsIn(mergePetDocs('A', [x]));
ok(one.map((p) => p.name).join() === 'One,Two', 'single doc unchanged');
ok(mergePetDocs('A', []) === null, 'empty is null');
ok(petsIn(mergePetDocs('A', [null, x])).length === 2, 'nulls skipped');

done();
