// Pets kept under two of a person's names (shared/pets.js mergePetDocs,
// functions/petsUnite.js): one doc, every pet once, nothing lost.
import { mergePetDocs, petsIn, docOf, petsInOrder } from '../functions/shared/pets.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => (cond ? pass++ : (fail++, console.log('FAIL', name, extra)));
const pet = (name, adoptedAt, foodAt = adoptedAt, cared = 0) => ({ species: 'dog', name, adoptedAt, food: { v: 50, at: foodAt }, fun: { v: 50, at: foodAt }, cared });

// Old name's doc has the first pet; the new name's doc has a gift.
const oldDoc = docOf('Kasha J', [pet('Noodle', 100)]);
const newDoc = docOf('Kasha Jurasic', [pet('Pip', 200)]);
const m = mergePetDocs('Kasha Jurasic', [newDoc, oldDoc]);
const list = petsIn(m);
ok('two pets', list.length === 2, list.length);
ok('person is current name', m.person === 'Kasha Jurasic');
ok('both kept', list.map((p) => p.name).sort().join() === 'Noodle,Pip');
ok('first pet stays first (oldest), not the current doc', list[0].name === 'Noodle' && list[1].name === 'Pip');
ok('second pet carries person', list[1].person === 'Kasha Jurasic');

// The same pet in both docs: the copy cared for last wins, care count max.
const a = docOf('Kasha J', [pet('Noodle', 100, 500, 7)]);
const b = docOf('Kasha Jurasic', [pet('Noodle', 100, 900, 3)]);
const d = petsIn(mergePetDocs('Kasha Jurasic', [a, b]));
ok('duplicate once', d.length === 1, d.length);
ok('latest care kept', d[0].food.at === 900);
ok('care count max', d[0].cared === 7);
const d2 = petsIn(mergePetDocs('Kasha Jurasic', [b, a]));
ok('order does not change the winner', d2[0].food.at === 900 && d2[0].cared === 7);

// Three pets over two docs, with extra/more kept.
const x = docOf('A', [pet('One', 1), pet('Two', 2)]);
const y = docOf('B', [pet('Three', 3), pet('Two', 2, 50)]);
const z = petsIn(mergePetDocs('B', [y, x]));
ok('three pets', z.length === 3, z.map((p) => p.name).join());
ok('Two once, later copy', z.filter((p) => p.name === 'Two').length === 1 && z.find((p) => p.name === 'Two').food.at === 50);

// The real-pet photo (3.3.2 bug): Kasha's first pet showed the photo, then a
// gift came under her new name; the merge must keep Noodle first, with its photo.
{
  const old = docOf('Kasha J', [{ ...pet('Noodle', 100), photoAsPet: true }]);
  const gift = docOf('Kasha Jurasic', [pet('Pip', 200)]);
  const merged = mergePetDocs('Kasha Jurasic', [gift, old]);
  const l = petsIn(merged);
  ok('photo pet first after merge', l[0].name === 'Noodle' && l[0].photoAsPet === true);
  ok('merged doc in order', petsInOrder(merged));
  // A doc an earlier merge left out of order: repaired, photo back on top.
  const broken = docOf('Kasha Jurasic', [pet('Pip', 200), { ...pet('Noodle', 100), photoAsPet: true }]);
  ok('broken doc detected', !petsInOrder(broken));
  const fixed = petsIn(mergePetDocs('Kasha Jurasic', [broken]));
  ok('repair puts Noodle first with photo', fixed[0].name === 'Noodle' && fixed[0].photoAsPet === true && fixed[1].name === 'Pip');
  ok('repair keeps every pet', fixed.length === 2);
  // A pet in both docs, photo on the older copy only: the photo stays.
  const p1 = docOf('Kasha J', [{ ...pet('Noodle', 100, 300), photoAsPet: true }]);
  const p2 = docOf('Kasha Jurasic', [pet('Noodle', 100, 900)]);
  const kept = petsIn(mergePetDocs('Kasha Jurasic', [p2, p1]));
  ok('photo survives the newer copy', kept[0].photoAsPet === true && kept[0].food.at === 900);
  // Normal docs (adopt, hatch, gift all append newer pets) are in order.
  ok('normal doc in order', petsInOrder(docOf('A', [pet('One', 1), pet('Two', 2), pet('Three', 3)])));
  ok('missing adoptedAt goes last', petsIn(mergePetDocs('A', [docOf('A', [{ species: 'cat', name: 'X' }, pet('One', 1)])]))[0].name === 'One');
}

// One doc in: same pets back.
const one = petsIn(mergePetDocs('A', [x]));
ok('single doc unchanged', one.map((p) => p.name).join() === 'One,Two');
ok('empty is null', mergePetDocs('A', []) === null);
ok('nulls skipped', petsIn(mergePetDocs('A', [null, x])).length === 2);

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
