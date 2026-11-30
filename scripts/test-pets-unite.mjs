// Pets kept under two of a person's names (shared/pets.js mergePetDocs,
// functions/petsUnite.js): one doc, every pet once, nothing lost.
import { mergePetDocs, petsIn, docOf } from '../functions/shared/pets.js';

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
ok('current doc first', list[0].name === 'Pip');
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

// One doc in: same pets back.
const one = petsIn(mergePetDocs('A', [x]));
ok('single doc unchanged', one.map((p) => p.name).join() === 'One,Two');
ok('empty is null', mergePetDocs('A', []) === null);
ok('nulls skipped', petsIn(mergePetDocs('A', [null, x])).length === 2);

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
