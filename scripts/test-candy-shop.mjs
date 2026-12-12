// The candy shop: candy items are perk docs with candy: true and an emoji.
// The starting six show to the owner, off, until he turns each on; stock is
// what's left now, taken off in the sale's transaction (stockLeft); an order
// waits for the owner until it's handed over, and a cancel refunds it and
// puts one back. The server (functions/market.js) and demo mode share these.
// Run: node scripts/test-candy-shop.mjs
import * as M from '../functions/shared/market.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const NOW = Date.UTC(2026, 11, 10, 17);

// The starting list.
const seed = M.candyShelf([]);
eq(seed.map((c) => [c.name, c.price, c.stock]), [
  ['Gum', 15, null],
  ['Small candy', 30, null],
  ['Small chocolate', 50, null],
  ['Medium candy', 80, null],
  ['Medium chocolate', 120, null],
  ['Small box of candy', 2000, 3],
], 'six items, cheapest first (gum); the box has 3');
eq(seed.every((c) => c.active === false && c.seed && c.candy && c.emoji), true, 'all hidden until turned on, each with an emoji');
eq(seed[1].id, 'candy-small-candy', 'fixed ids');
const saved = { id: 'candy-small-candy', name: 'Gummy bears', emoji: '🐻', price: 35, stock: 10, active: true, candy: true };
const shelf = M.candyShelf([saved, { id: 'perk1', name: 'Pick the lab music', price: 60 }]);
eq(shelf.length, 6, 'a saved item replaces its starting one; perks stay off this shelf');
eq(shelf.find((c) => c.id === 'candy-small-candy').name, 'Gummy bears', 'renamed and repriced');
eq(M.candyShelf([{ ...saved, deleted: true }]).find((c) => c.id === 'candy-small-candy').seed, true, 'a deleted one shows as a starting item again');

// Saving: candy keeps its emoji, never needs an OK.
const clean = M.cleanPerk({ name: ' Medium candy ', emoji: '🍭', price: '80', stock: '', candy: true, approval: true });
eq([clean.name, clean.price, clean.stock, clean.approval, clean.candy, clean.emoji], ['Medium candy', 80, null, false, true, '🍭'], 'cleaned');
eq(M.cleanPerk({ name: 'X', price: 5, candy: true, emoji: '' }).emoji, '🍬', 'a default emoji');
eq('candy' in M.cleanPerk({ name: 'Perk', price: 5 }), false, 'a perk stays a perk');
eq(M.cleanPerk({ name: 'Box', price: 2000, stock: 3, candy: true }).stock, 3, 'a number in stock');

// Buying.
const box = { id: 'candy-candy-box', name: 'Small box of candy', emoji: '🎁', price: 2000, stock: 3, active: true, candy: true, approval: false };
const ctx = (extra = {}) => ({ me: 'Maya Cohen', balance: 5000, now: NOW, owner: 'Asher', purchases: [], ...extra });
let r = M.buyCheck('perk:candy-candy-box', ctx({ perk: box }));
eq([r.price, r.stockLeft, r.purchase.status, r.purchase.candy, r.purchase.emoji], [2000, 2, 'waiting', true, '🎁'], 'one taken off, waiting for Asher');
r = M.buyCheck('perk:candy-candy-box', ctx({ perk: { ...box, stock: 0 } }));
eq(r.error, 'Out of stock: ask Asher to restock.', 'out of stock');
// Past sales don't count against live stock (it's already been taken off).
r = M.buyCheck('perk:candy-candy-box', ctx({ perk: { ...box, stock: 1 }, purchases: [1, 2, 3].map(() => ({ person: 'Sam', status: 'waiting', at: NOW })) }));
eq(r.stockLeft, 0, 'the last one sells');
r = M.buyCheck('perk:candy-small-candy', ctx({ perk: { ...saved, stock: null } }));
eq([r.price, 'stockLeft' in r], [35, false], 'no limit: nothing to take off');
eq(M.buyCheck('perk:candy-candy-box', ctx({ perk: box, balance: 1999 })).error, 'That’s 2,000 coins. You have 1,999.', 'not enough coins');
eq(M.buyCheck('perk:candy-candy-box', ctx({ perk: { ...box, active: false } })).error, 'That candy isn’t for sale right now.', 'hidden: not for sale');
eq(M.buyCheck('perk:candy-candy-box', ctx({ perk: null })).error, 'That perk isn’t for sale right now.', 'a starting item never turned on has no doc: not for sale');

// Handing over and cancelling.
const order = { kind: 'perk', candy: true, item: 'perk:candy-candy-box', name: 'Small box of candy', price: 2000, person: 'Maya Cohen', status: 'waiting' };
eq(M.decideCheck(order, 'handed'), { status: 'handed', refund: false, restock: false }, 'handed over');
eq(M.decideCheck(order, 'cancelled'), { status: 'cancelled', refund: true, restock: true }, 'cancelled: coins back, one back in stock');
eq(M.decideCheck({ ...order, status: 'handed' }, 'cancelled').error, 'It’s already handed over.', 'no refund after it was handed over');
eq(M.decideCheck({ ...order, status: 'cancelled' }, 'cancelled').error, 'It’s already cancelled, refunded.', 'no double refund');
eq(M.decideCheck(order, 'approved').error, 'Unknown choice.', 'candy has no approve step');
eq(M.decideCheck({ ...order, candy: undefined, status: 'pending' }, 'approved').status, 'approved', 'perks still work');

// The buyer marking it received.
eq(M.candyGotCheck(order, { aliases: ['Maya Cohen'], now: NOW }).patch, { status: 'handed', handedBy: 'Maya Cohen', handedAt: NOW, got: true }, 'buyer: I got it');
eq(M.candyGotCheck(order, { aliases: ['Sam Lee'] }).error, 'That’s someone else’s candy.', 'only the buyer');
eq(M.candyGotCheck({ ...order, status: 'handed' }, { aliases: ['Maya Cohen'] }).same, true, 'twice: nothing changes');
eq(M.candyGotCheck({ ...order, status: 'cancelled' }, { aliases: ['Maya Cohen'] }).error, 'That order was cancelled.', 'a cancelled order stays cancelled');

eq(M.candyStatus('waiting', 'Asher'), 'Waiting for Asher', 'status text');
eq(M.candyStatus('handed'), 'Handed over', 'status text');

console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
