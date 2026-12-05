// 3.7 robot wishlist (functions/shared/wishlist.js): checking and tidying a
// wish, links and vendors, categories (remove → Other, reorder, the saved
// list), votes, statuses and who hears about them, Add to Parts, a part
// arriving, and the filters, sorts, groups and totals on the page.
// Run: node scripts/test-wishlist.mjs
import * as W from '../functions/shared/wishlist.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const cats = W.DEFAULT_CATEGORIES;
const asher = { name: 'Asher Mosseri', uid: 'u-a', admin: true };
const cooper = { name: 'Cooper Mlezcko', uid: 'u-c', admin: false };

// ---------- a wish, checked and tidied ----------
const form = { name: '  Mecanum   wheels ', category: 'drivetrain', why: ' strafe! ', url: 'gobilda.com/x', price: '$129.995', qty: '2', priority: 'need', subteam: 'Mechanical' };
eq(
  W.cleanWish(form, cats).wish,
  { name: 'Mecanum wheels', category: 'drivetrain', why: 'strafe!', url: 'https://gobilda.com/x', price: 130, qty: 2, priority: 'need', subteam: 'Mechanical' },
  'trims, adds https://, rounds the price to cents, reads the quantity',
);
eq(W.cleanWish({ name: '   ' }).error, 'Give it a name.', 'a name is needed');
eq(!!W.cleanWish({ name: 'x'.repeat(81) }).error, true, 'a very long name is refused');
eq(!!W.cleanWish({ name: 'ok', why: 'y'.repeat(301) }).error, true, 'a very long why is refused');
eq(W.cleanWish({ name: 'ok', url: 'not a link' }).error, 'That link doesn’t look like a web address.', 'a link that isn’t one is refused');
const bare = W.cleanWish({ name: 'Zip ties' }, cats).wish;
eq(bare, { name: 'Zip ties', category: 'other', why: '', url: '', price: null, qty: 1, priority: 'want', subteam: '' }, 'only a name: Other, Want, no price, 1');
eq(W.cleanWish({ name: 'x', category: 'nope', priority: 'urgent', subteam: 'Cooking', qty: '-3', price: '-5' }, cats).wish, { ...bare, name: 'x' }, 'unknown category, priority, subteam and bad numbers fall back');
eq(W.readPrice('1,299.50'), 1299.5, 'price with a comma');
eq(W.readPrice('abc'), null, 'price that isn’t a number');
eq(W.readPrice(''), null, 'no price');
eq(W.readPrice(0), 0, 'free is a price');
eq(W.readPrice('99999999'), 100000, 'price ceiling');
eq(W.readQty('2.7'), 2, 'quantity is whole');
eq(W.readQty('5000'), 999, 'quantity ceiling');
eq(W.readQty(''), 1, 'no quantity is 1');

// ---------- links and vendors ----------
eq(W.normalizeUrl('http://andymark.com/p'), 'http://andymark.com/p', 'http kept');
eq(W.normalizeUrl('HTTPS://www.REVrobotics.com/rev-41'), 'HTTPS://www.REVrobotics.com/rev-41', 'already a link');
eq(W.normalizeUrl('localhost'), '', 'no dot: not a web address');
eq(W.normalizeUrl(''), '', 'no link');
eq(W.guessVendor('https://www.gobilda.com/5203'), 'goBILDA', 'goBILDA');
eq(W.guessVendor('revrobotics.com/rev-31-1595/'), 'REV Robotics', 'REV, link with no https');
eq(W.guessVendor('https://www.andymark.com/products/x'), 'AndyMark', 'AndyMark');
eq(W.guessVendor('https://www.servocity.com/x'), 'ServoCity', 'ServoCity');
eq(W.guessVendor('https://www.mcmaster.com/91251A540/'), 'McMaster-Carr', 'McMaster-Carr');
eq(W.guessVendor('https://www.amazon.com/dp/B0'), 'Amazon', 'Amazon');
eq(W.guessVendor('https://amzn.to/3abc'), 'Amazon', 'Amazon short link');
eq(W.guessVendor('https://www.amazon.co.uk/dp/B0'), 'Amazon', 'Amazon in another country');
eq(W.guessVendor('https://www.homedepot.com/p/1'), 'Home Depot', 'Home Depot');
eq(W.guessVendor('https://limelightvision.io/products/limelight-3a'), '', 'not one of Parts’ vendors');
eq(W.guessVendor('https://notgobilda.com/x'), '', 'a look-alike site isn’t goBILDA');
eq(W.guessVendor(''), '', 'no link, no vendor');
eq(W.VENDORS.every((v) => typeof v === 'string'), true, 'Parts’ vendor list is shared');
eq(W.linkSite('https://www.gobilda.com/a/b'), 'gobilda.com', 'link chip shows the site');

// ---------- categories ----------
eq(W.categoryList(null).map((c) => c.id), cats.map((c) => c.id), 'nothing saved: the starting ten');
eq(
  cats.map((c) => c.name),
  ['Drivetrain', 'Intake', 'Arm & lift', 'Electronics', 'Sensors & vision', 'Tools', 'Spares', 'Software', 'Team gear', 'Other'],
  'the starting categories',
);
eq(W.categoryList([{ id: 'a', name: 'A', color: '#123456', icon: '🔧' }]).map((c) => c.id), ['a', 'other'], 'Other is always there');
eq(W.categoryList([{ id: 'a', name: '', color: 'red' }, { id: 'a', name: 'dup' }, null, { name: 'no id' }]).map((c) => [c.id, c.name, c.color]), [['a', 'Untitled', '#78716c'], ['other', 'Other', '#78716c']], 'bad entries are fixed or dropped');
const wishes = [
  { id: 'w1', category: 'intake' },
  { id: 'w2', category: 'drivetrain' },
  { id: 'w3', category: 'intake' },
  { id: 'w4', category: 'gone-already' },
];
const r1 = W.removeCategory(cats, 'intake', wishes);
eq(r1.cats.some((c) => c.id === 'intake'), false, 'removed from the list');
eq(r1.moves, ['w1', 'w3', 'w4'], 'its wishes (and any with a category already gone) move to Other');
eq(W.removeCategory(cats, 'other', wishes).moves, [], 'Other can’t be removed');
eq(W.removeCategory(cats, 'other', wishes).cats.length, 10, 'Other stays');
const renamed = cats.map((c) => (c.id === 'arm' ? { ...c, name: 'Lift', color: '#dc2626', icon: '🏁' } : c));
eq(W.saveCategories(renamed, wishes).cats.find((c) => c.id === 'arm'), { id: 'arm', name: 'Lift', color: '#dc2626', icon: '🏁' }, 'rename and recolor keep the id');
eq(W.saveCategories(renamed, [{ id: 'x', category: 'arm' }]).moves, [], 'renaming moves nothing');
eq(W.moveCategory(cats, 'intake', -1).slice(0, 2).map((c) => c.id), ['intake', 'drivetrain'], 'reorder up');
eq(W.moveCategory(cats, 'drivetrain', -1), cats, 'the first can’t go up');
eq(W.moveCategory(cats, 'other', 1), cats, 'the last can’t go down');
eq(W.newCategoryId('Field Elements', ['c-field-elements']), 'c-field-elements-2', 'new ids don’t clash');
eq(W.categoryOf(cats, 'nope').id, 'other', 'an unknown category shows as Other');

// ---------- a new wish, edits, votes ----------
const fresh = W.newWish(bare, cooper);
eq([fresh.status, fresh.partId, fresh.votes, fresh.by, fresh.byUid, fresh.photo], ['wished', '', {}, 'Cooper Mlezcko', 'u-c', null], 'a new wish: Wished, no part, no votes, who added it');
eq(W.canEditWish(fresh, cooper), true, 'the adder can edit');
eq(W.canEditWish(fresh, { name: 'Jackson Lucks', admin: false }), false, 'another teammate can’t');
eq(W.canEditWish(fresh, asher), true, 'team management can');
eq(W.canManageWishes(cooper), false, 'teammates don’t set status');
let votes = W.toggleVote({}, 'Asher Mosseri');
votes = W.toggleVote(votes, 'Jackson Lucks');
eq(votes, { 'Asher Mosseri': true, 'Jackson Lucks': true }, 'two people +1');
votes = W.toggleVote(votes, 'Asher Mosseri');
eq(votes, { 'Jackson Lucks': true }, 'tapping again takes yours back, and only yours');
eq(W.voteNames({ votes: { a: true, b: false } }), ['a'], 'only real votes count');
eq(W.votedBy({ votes }, 'Jackson Lucks'), true, 'voted');

// ---------- status ----------
eq(W.statusPatch('approved', asher, 'ignored', 5), { status: 'approved', statusBy: 'Asher Mosseri', statusAt: 5, reason: '' }, 'approve');
eq(W.statusPatch('notnow', asher, '  Over budget ', 6).reason, 'Over budget', 'Not now keeps its reason');
let threw = false;
try {
  W.statusPatch('lost', asher);
} catch {
  threw = true;
}
eq(threw, true, 'an unknown status is refused');
eq(W.STATUS_IDS, ['wished', 'approved', 'ordered', 'got', 'notnow'], 'the statuses');
eq([W.NEXT_STATUS.wished, W.NEXT_STATUS.approved, W.NEXT_STATUS.ordered], ['approved', 'ordered', 'got'], 'the usual flow');
const base = { name: 'Mecanum wheels', by: 'Cooper Mlezcko', status: 'wished' };
const news = (to, extra = {}) => W.wishNews(base, { ...base, status: to, statusBy: 'Asher Mosseri', ...extra });
eq(news('approved'), { to: 'Cooper Mlezcko', type: 'wish', title: 'Your wish was approved', body: 'Mecanum wheels', by: 'Asher Mosseri' }, 'the adder hears it’s approved');
eq(news('ordered').title, 'Your wish was ordered', 'ordered');
eq(news('got').title, 'Your wish is here', 'got it');
eq(news('notnow', { reason: 'After the qualifier' }).body, 'Mecanum wheels: After the qualifier', 'Not now with its reason');
eq(news('wished'), null, 'nothing for no change');
eq(W.wishNews({ ...base, status: 'approved' }, { ...base, status: 'wished', statusBy: 'Asher Mosseri' }), null, 'nothing for going back to Wished');
eq(news('approved', { statusBy: 'Cooper Mlezcko' }), null, 'nothing when it’s your own change');
eq(W.wishNews(null, base), null, 'a new wish pings nobody');
eq(W.wishNews(base, { ...base, name: 'Renamed' }), null, 'an edit pings nobody');
const rename = (n) => (n === 'Cooper Mlezcko' ? 'Cooper M' : n);
eq(news('approved', {}).to, 'Cooper Mlezcko', 'to the adder');
eq(W.wishNews(base, { ...base, status: 'approved', statusBy: 'Asher Mosseri' }, rename).to, 'Cooper M', 'to the adder’s current name');

// ---------- Add to Parts, and the part arriving ----------
const approved = { id: 'w9', name: 'Viper slide kit', url: 'https://www.gobilda.com/viper', price: 89.99, qty: 2, subteam: 'Assembly', why: 'Reach the high basket', status: 'approved', partId: '' };
eq(
  W.partFromWish(approved),
  { name: 'Viper slide kit', vendor: 'goBILDA', partNumber: '', qty: 2, unitCost: 89.99, url: 'https://www.gobilda.com/viper', status: 'needed', subteam: 'Assembly', taskId: '', notes: 'From the wishlist: Reach the high basket', wishId: 'w9' },
  'the part: name, vendor from the link, qty, unit cost, link, subteam, Needed, linked back',
);
eq(W.partFromWish({ id: 'w', name: 'Hoodies', price: null, qty: 1, url: '' }).unitCost, 0, 'no price: $0 each');
eq(W.partFromWish({ id: 'w', name: 'Hoodies', price: null, qty: 1, url: '' }).vendor, '', 'no link: no vendor');
eq(W.canAddToParts(approved), true, 'an approved wish can go to Parts');
eq(W.canAddToParts({ ...approved, partId: 'p1' }), false, 'only once');
eq(W.canAddToParts({ ...approved, status: 'wished' }), false, 'not before it’s approved');
eq(W.wishStatusFromPart('approved', 'ordered'), 'ordered', 'part ordered: the wish is Ordered');
eq(W.wishStatusFromPart('approved', 'arrived'), 'got', 'part arrived: Got it');
eq(W.wishStatusFromPart('ordered', 'arrived'), 'got', 'ordered, then arrived: Got it');
eq(W.wishStatusFromPart('notnow', 'arrived'), null, 'Not now stays');
eq(W.wishStatusFromPart('got', 'ordered'), null, 'never goes back');
eq(W.wishStatusFromPart('approved', 'needed'), null, 'Needed changes nothing');
const parts = { p1: { id: 'p1', status: 'arrived' }, p2: { id: 'p2', status: 'needed' } };
eq(W.shownStatus({ status: 'ordered', partId: 'p1' }, parts), 'got', 'shows Got it as soon as the part has arrived');
eq(W.shownStatus({ status: 'approved', partId: 'p2' }, parts), 'approved', 'a needed part leaves it');
eq(W.shownStatus({ status: 'approved', partId: 'gone' }, parts), 'approved', 'a deleted part leaves it');

// ---------- filters, sorts, groups, totals ----------
const H = 3600000;
const list = [
  { id: 'a', name: 'Motor', why: 'faster', category: 'drivetrain', status: 'approved', priority: 'need', subteam: 'Mechanical', by: 'Cooper Mlezcko', price: 40, qty: 4, votes: { x: true }, createdAt: 5 * H, url: 'https://www.gobilda.com/m' },
  { id: 'b', name: 'Wheels', why: '', category: 'drivetrain', status: 'wished', priority: 'want', subteam: '', by: 'Jackson Lucks', price: 130, qty: 1, votes: { x: true, y: true, z: true }, createdAt: 9 * H, url: '' },
  { id: 'c', name: 'Camera', why: 'vision', category: 'sensors', status: 'wished', priority: 'nice', subteam: 'Programming', by: 'Cooper Mlezcko', price: null, qty: 1, votes: {}, createdAt: 7 * H, url: '' },
  { id: 'd', name: 'Sensor', why: '', category: 'sensors', status: 'got', priority: 'want', subteam: 'Programming', by: 'Shrey Kumar', price: 30, qty: 2, votes: { x: true }, createdAt: 1 * H, url: '' },
  { id: 'e', name: 'Horns', why: '', category: 'spares', status: 'notnow', priority: 'want', subteam: '', by: 'Cooper Mlezcko', price: 10, qty: 4, votes: {}, createdAt: 2 * H, url: '' },
  { id: 'f', name: 'Charger', why: '', category: 'removed-cat', status: 'approved', priority: 'need', subteam: 'Electrical', by: 'Jackson Lucks', price: 50, qty: 2, votes: { y: true }, createdAt: 3 * H, url: '', partId: 'p9' },
];
const ids = (l) => l.map((w) => w.id).join('');
const F = (f, me = 'Cooper Mlezcko', p = null) => ids(W.filterWishes(list, f, me, p));
eq(F({}), 'abcf', 'Got it and Not now hidden by default');
eq(F({ showClosed: true }), 'abcdef', 'shown with the toggle');
eq(F({ status: 'got' }), 'd', 'picking a closed status shows it');
eq(F({ cats: ['sensors'] }), 'c', 'one category');
eq(F({ cats: ['sensors', 'drivetrain'], showClosed: true }), 'abcd', 'two categories');
eq(F({ priority: 'need' }), 'af', 'priority');
eq(F({ subteam: 'Programming', showClosed: true }), 'cd', 'subteam');
eq(F({ mine: true }), 'ac', 'mine');
eq(F({ q: 'VISION' }), 'c', 'search the why, any case');
eq(F({ q: 'gobilda' }), 'a', 'search the link’s site');
eq(F({ q: 'jackson' }), 'bf', 'search who added it');
eq(F({}, 'x', { p9: { status: 'arrived' } }), 'abc', 'a wish whose part arrived counts as Got it');
eq(ids(W.sortWishes(list, 'votes')), 'bafdec', 'most wanted (ties: priority, then newest)');
eq(ids(W.sortWishes(list, 'newest')), 'bcafed', 'newest');
eq(ids(W.sortWishes(list, 'priority')), 'afbdec', 'priority (ties: votes, newest)');
eq(ids(W.sortWishes(list, 'price')), 'abfdec', 'price (the total: price × qty)');
eq(W.wishTotal(list[0]), 160, 'total is price × qty');
eq(W.wishTotal(list[2]), 0, 'no price counts as 0');
const g = W.groupByCategory(W.filterWishes(list, { showClosed: true }), cats);
eq(
  g.map((x) => [x.cat.id, ids(x.items), x.total]),
  [
    ['drivetrain', 'ab', 290],
    ['sensors', 'cd', 60],
    ['spares', 'e', 40],
    ['other', 'f', 100],
  ],
  'groups in category order with totals; a wish in a removed category is under Other',
);
const t = W.wishTotals(list);
eq([t.open, t.approved, t.approvedCount, t.closed], [4, 260, 2, 2], 'totals: open wishes, approved and not bought yet');
eq(W.wishTotals(list, { p9: { status: 'ordered' } }).approved, 160, 'once its part is ordered it’s not counted as waiting');
eq(W.wishTotals([]).open, 0, 'nothing yet');
eq(
  W.wishTotals([{ status: 'approved', price: 0.1, qty: 3 }, { status: 'approved', price: 0.2, qty: 1 }]).approved,
  0.5,
  'cents add up without float noise',
);

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
