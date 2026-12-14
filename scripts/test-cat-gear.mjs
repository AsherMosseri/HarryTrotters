// Cat gear (4.0, shared/pets.js SHOP_GEAR): bought with coins through the
// market's buy (shared/market.js buyCheck 'gear:<id>'), kept in petUnlocks,
// worn through Style (gearCheck), fits every pet, never an event reward.
// The server side (one transaction, double taps, two phones) is in
// scripts/emu-cat-gear.mjs.
// Run: node scripts/test-cat-gear.mjs
import { SHOP_GEAR, SPECIES, cleanGear, eventGearItem, gearCheck, gearFits, shopGearItem, PET_ITEMS } from '../functions/shared/pets.js';
import { buyCheck, CHAT_EXTRAS } from '../functions/shared/market.js';
import { earnedIds, unseenIds, cleanEvent } from '../functions/shared/events.js';
import { SOON } from '../functions/shared/v4.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  if (!ok || process.env.VERBOSE) console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ME = 'Mia Chen';
const NOW = 1765700000000;

// The list.
eq(SHOP_GEAR.length, 5, 'five pieces');
eq(SHOP_GEAR.map((g) => g.id), ['yarn-charm', 'whisker-mask', 'bell-collar', 'fishbone-necklace', 'cat-ears'], 'the five');
eq(new Set(SHOP_GEAR.map((g) => g.id)).size, 5, 'ids are unique');
eq(SHOP_GEAR.every((g) => Number.isInteger(g.price) && g.price > 0), true, 'whole, positive prices');
// In line with the market: more than a pet item (they're kept for good),
// about a shout-out or two at most.
const most = Math.max(...PET_ITEMS.map((x) => x.price));
const top = Math.max(...CHAT_EXTRAS.map((x) => x.price));
eq(SHOP_GEAR.every((g) => g.price > most && g.price <= top * 2), true, `prices between ${most + 1} and ${top * 2}`);
eq(SHOP_GEAR.every((g) => ['head', 'face', 'neck', 'extra'].includes(g.slot)), true, 'each in a slot the overlay draws');
eq(SHOP_GEAR.every((g) => eventGearItem(g.id) === g && shopGearItem(g.id) === g), true, 'found as kept gear (petUnlocks)');
eq(SPECIES.every((s) => SHOP_GEAR.every((g) => gearFits(g, s.id))), true, 'every piece fits every kind of pet');

// Buying.
const ctx = (over = {}) => ({ me: ME, aliases: [ME], balance: 100, now: NOW, v4: true, unlocks: null, ...over });
eq(buyCheck('gear:cat-ears', ctx({ v4: false })), { error: SOON }, 'without 4.0: Coming soon.');
eq(buyCheck('gear:cat-ears', ctx({ v4: undefined })).error, SOON, 'not told 4.0: Coming soon.');
eq(buyCheck('gear:crown', ctx()).error, 'That isn’t for sale.', 'level gear: not for sale');
eq(buyCheck('gear:knit-hat', ctx()).error, 'That isn’t for sale.', 'winter gear: not for sale');
eq(buyCheck('gear:pitcrew-cap', ctx()).error, 'That isn’t for sale.', 'event gear: not for sale');
eq(buyCheck('gear:', ctx()).error, 'That isn’t for sale.', 'nothing: not for sale');
eq(buyCheck('gear:cat-ears', ctx({ balance: 59 })).error, 'That’s 60 coins. You have 59.', 'not enough coins');
eq(buyCheck('gear:cat-ears', ctx({ balance: 0 })).error, 'That’s 60 coins. You have 0.', 'no coins');
eq(buyCheck('gear:cat-ears', ctx({ balance: -5 })).error?.startsWith('That’s 60 coins.'), true, 'a negative balance can’t buy');
const r = buyCheck('gear:cat-ears', ctx({ balance: 60 }));
eq([r.price, r.label, !!r.unlock, r.purchase, r.pet], [60, 'Cat ears', true, undefined, undefined], 'exactly enough: 60 coins, no purchase doc, no pet change');
eq(r.unlock.person, ME, 'the unlock doc is theirs');
eq(r.unlock.gear['cat-ears'], { event: 'market', title: 'Market', tier: 0, at: NOW, price: 60 }, 'in petUnlocks gear, tagged Market');
eq(r.unlock.seen['cat-ears'], NOW, 'seen: no “You earned…” toast for something bought');
eq(earnedIds(r.unlock), ['cat-ears'], 'counts as theirs for Style');
eq(unseenIds(r.unlock), [], 'nothing to celebrate');
// Twice.
eq(buyCheck('gear:cat-ears', ctx({ unlocks: r.unlock })).error, 'The Cat ears is already yours.', 'a second buy (another key, another phone): already yours');
// Other gear in the doc stays.
const had = { person: ME, gear: { 'knit-hat': { event: 'winter-2026', title: 'Winter', tier: 0, at: 1 } }, seen: { 'knit-hat': 1 } };
const r2 = buyCheck('gear:bell-collar', ctx({ unlocks: had }));
eq(Object.keys(r2.unlock.gear).sort(), ['bell-collar', 'knit-hat'], 'winter gear already there stays');
eq(r2.unlock.gear['knit-hat'], had.gear['knit-hat'], 'unchanged');
eq(r2.price, 40, 'the bell collar is 40');
// Huge balances: still the price.
eq(buyCheck('gear:yarn-charm', ctx({ balance: 1e100 })).price, 25, 'a googol balance pays 25');

// Wearing it.
eq(gearCheck({ head: 'cat-ears' }, 1, [], 'cat').error, 'Buy the Cat ears in the Market first.', 'not bought: Style says buy it first');
eq(gearCheck({ head: 'cat-ears', neck: 'fishbone-necklace' }, 1, ['cat-ears', 'fishbone-necklace'], 'cat').gear.head, 'cat-ears', 'bought: any level can wear it');
eq(gearCheck({ face: 'cat-ears' }, 1, ['cat-ears'], 'cat').error, 'That doesn’t go there.', 'in the wrong slot');
eq(gearCheck({ extra: 'yarn-charm', face: 'whisker-mask' }, 3, ['yarn-charm', 'whisker-mask'], 'frog').gear, { head: '', face: 'whisker-mask', neck: '', body: '', extra: 'yarn-charm', palette: '' }, 'a frog wears them too');
eq(cleanGear({ neck: 'bell-collar' }, 'goat').neck, 'bell-collar', 'kept on any pet');

// Never an event's reward.
const ev = cleanEvent({ title: 'Cat week', startDay: '2026-12-20', endDay: '2026-12-27', goalHours: 20, tiers: [{ hours: 10, label: 'Go', gear: 'cat-ears' }] }, { me: 'Asher Mosseri', now: NOW });
eq(ev.error, 'That reward isn’t one the app has.', 'an event can’t give cat gear away');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
