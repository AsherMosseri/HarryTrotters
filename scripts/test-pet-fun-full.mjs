// Toys and park trips when the pet's fun is already full
// (functions/shared/pets.js careAfter, functions/shared/market.js buyCheck).
// They used to sell anyway: coins went, fun stayed at 100. Now the sale is
// refused before any coins move, with the reason; food still works on a
// full pet (4.0 overfeeding), and nothing about prices changes.
import { careAfter, petItem, FULL, PET_ITEMS, funFull } from '../functions/shared/pets.js';
import { buyCheck } from '../functions/shared/market.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const now = 1e12;
const pet = (food, fun) => ({ name: 'Pickles', food: { v: food, at: now }, fun: { v: fun, at: now } });
const toy = petItem('toy');
const park = petItem('park');

eq(careAfter(pet(50, 100), toy, now).error, 'Pickles’s fun is already full.', 'a toy for a pet at 100 fun: refused, with the reason');
eq(careAfter(pet(50, FULL), park, now).error, 'Pickles’s fun is already full.', 'a park trip at 95 (full): refused');
eq(careAfter(pet(50, FULL - 1), toy, now).fun.v, 100, 'at 94 a toy still helps: sold, fun to 100');
eq(careAfter(pet(100, 100), toy, now, { v4: false }).error, 'Pickles is full.', 'before 4.0: the old "is full" stays as it was');
ok(!careAfter(pet(100, 100), petItem('meal'), now).error, '4.0: food for a full pet still sells (overfeeding)');
ok(!careAfter(pet(100, 100), petItem('treat'), now).error, '4.0: a treat (food and fun) still sells to a full pet: its food goes past 100');
eq(careAfter(pet(30, 100), petItem('treat'), now).food.v, 45, 'a treat for a hungry pet with full fun: food goes up');
ok(funFull(pet(50, 100), toy, now) && funFull(pet(50, 96), park, now), 'funFull: a fun-only item for a full pet');
ok(!funFull(pet(50, 100), petItem('treat'), now), 'funFull: not for an item with food');
ok(!funFull(pet(50, 40), toy, now), 'funFull: not when fun has room');

// The sale: refused before the price is worked out, so the transaction writes nothing.
const sale = buyCheck('pet:toy', { me: 'Sam', balance: 100, pet: pet(50, 100), now, v4: true });
eq(sale.error, 'Pickles’s fun is already full.', 'buyCheck refuses the toy');
eq(sale.price, undefined, 'and has no price to charge');
eq(buyCheck('pet:park', { me: 'Sam', balance: 100, pet: pet(50, 40), now, v4: true }).price, 10, 'a park trip that helps still costs 10');
eq(PET_ITEMS.map((i) => [i.id, i.price]), [['snack', 4], ['meal', 9], ['toy', 5], ['park', 10], ['treat', 6]], 'prices unchanged');
done();
