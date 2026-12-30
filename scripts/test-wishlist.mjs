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
const leonard = { name: 'Leonard Brandt', uid: 'u-c', admin: false };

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
eq(W.normalizeUrl('gobilda.com/mecanum-wheel-set'), 'https://gobilda.com/mecanum-wheel-set', 'https:// added');
eq(W.normalizeUrl('www.amazon.com/dp/B0ABCD'), 'https://www.amazon.com/dp/B0ABCD', 'www. too');
eq(W.normalizeUrl('javascript:alert(document.cookie)'), '', 'not a web address: refused');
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
// What a pasted link says itself: the store, and a name from its address.
const link = (u) => W.linkDetails(u);
eq(link('https://www.gobilda.com/5203-series-yellow-jacket-motor-435-rpm/'), { site: 'goBILDA', name: '5203 series yellow jacket motor 435 rpm' }, 'goBILDA: store and name');
eq(link('gobilda.com/mecanum-wheel-set/?utm_source=chat#reviews'), { site: 'goBILDA', name: 'Mecanum wheel set' }, 'no https, tracking and # left out');
eq(link('https://www.amazon.com/Heat-Shrink-Tubing-Kit/dp/B0ABCD1234/ref=sr_1_3?keywords=heat'), { site: 'Amazon', name: 'Heat Shrink Tubing Kit' }, 'Amazon: the name before /dp/');
eq(link('https://www.amazon.com/dp/B0ABCD1234'), { site: 'Amazon', name: '' }, 'an Amazon link with only a code: no name');
eq(link('https://amzn.to/3abcXYZ'), { site: 'Amazon', name: '' }, 'a short link: no name');
eq(link('https://www.homedepot.com/p/DEWALT-20V-MAX-Drill-Kit-DCD771/204279858'), { site: 'Home Depot', name: 'DEWALT 20V MAX Drill Kit DCD771' }, 'Home Depot: the name, not the number');
eq(link('https://www.revrobotics.com/rev-41-1600/'), { site: 'REV Robotics', name: 'REV-41-1600' }, 'REV: the part number as REV writes it');
eq(link('https://www.mcmaster.com/91290A115/'), { site: 'McMaster-Carr', name: '' }, 'a bare part code isn’t a name');
eq(link('https://limelightvision.io/products/limelight-3a'), { site: 'limelightvision.io', name: 'Limelight 3a' }, 'another store: its web address');
eq(link('https://shop.example.com/collections/tools/products/digital-calipers.html'), { site: 'shop.example.com', name: 'Digital calipers' }, 'the last part, without .html');
eq(link('https://example.com/a%20small%20gear%C3%A9'), { site: 'example.com', name: 'A small gearé' }, 'encoded letters read right');
eq(link('https://example.com/bad%E0%A4%A'), { site: 'example.com', name: '' }, 'broken encoding: no name, no crash');
eq(link('https://example.com/'), { site: 'example.com', name: '' }, 'a store’s home page: no name');
eq(link('mecanum wheels'), { site: '', name: '' }, 'words, not a link');
eq(link(''), { site: '', name: '' }, 'nothing');
{
  const long = link(`https://example.com/${'very-long-word-'.repeat(12)}end`).name;
  eq(long.length <= W.LIMITS.name && long.endsWith('word') || long.endsWith('long') || long.endsWith('very'), true, 'a long name stops at a whole word, within the limit');
}
for (const [what, word] of [['letters', 'a'.repeat(200)], ['Chinese', '麦'.repeat(120)]]) {
  const { name } = link(`https://example.com/${encodeURIComponent(word)}`);
  eq([name.length > 0 && name.length <= W.LIMITS.name, W.cleanWish({ name }, cats).error, name.isWellFormed()], [true, undefined, true], `one very long word (${what}): cut to what can be saved`);
}
eq(link(`https://example.com/${encodeURIComponent('abc ' + 'z'.repeat(90))}`).name, 'Abc', 'a short word, then a very long one: the short one');
{
  const { name } = link(`https://example.com/${'x'.repeat(79)}𠀀${'x'.repeat(20)}`);
  eq([name.length, name.isWellFormed()], [79, true], 'never cut through the middle of a character');
}
eq(W.cleanWish({ name: 'Calipers', category: '' }, cats).wish.category, 'other', 'no category picked: Other');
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
// Our own categories show the app's icons (4.0), never an emoji; one somebody
// picked is theirs and stays. What's saved doesn't change.
eq(cats.map((c) => !!W.ownIcon(c)), cats.map(() => true), 'the starting ten, as saved with their old emojis: the app’s icons');
eq(new Set(cats.map((c) => W.ownIcon(c))).size, cats.length, 'each a different one');
eq(W.ownIcon({ id: 'drivetrain', name: 'Wheels', icon: cats[0].icon }), W.ownIcon(cats[0]), 'renamed: still ours');
eq(W.ownIcon({ id: 'drivetrain', name: 'Drivetrain', icon: '🏁' }), '', 'an emoji somebody picked for one of ours');
eq(W.ownIcon({ id: 'c-1', name: 'Snacks', icon: cats[0].icon }), '', 'their own category with an emoji');
eq(W.ownIcon({ id: 'c-1', name: 'Snacks', icon: '' }), 'tag', 'no icon picked: a plain tag');
eq(W.categoryList([{ id: 'c-1', name: 'Snacks', icon: '' }])[0].icon, '', 'no icon picked is kept that way');
eq(W.categoryList(cats), cats, 'the saved list comes back exactly as it was');
// The editor's Save: what I did, on top of the newest saved list.
{
  const wishes = [
    { id: 'w1', category: 'intake' },
    { id: 'w2', category: 'drivetrain' },
    { id: 'w3', category: 'intake' },
    { id: 'w4', category: 'c-theirs' },
  ];
  const without = (list, id) => list.filter((c) => c.id !== id);
  const edit = (list, id, patch) => list.map((c) => (c.id === id ? { ...c, ...patch } : c));
  const add = (list, id, name = id) => [...list.slice(0, -1), { id, name, color: '#dc2626', icon: '🏁' }, list.at(-1)];
  const names = (r) => r.cats.map((c) => c.name).join();
  const idsOf = (l) => l.map((c) => c.id).join();
  const get = (r, id) => r.cats.find((c) => c.id === id);

  let r = W.mergeCategories(cats, without(cats, 'intake'), cats);
  eq([idsOf(r.cats), r.gone], [idsOf(without(cats, 'intake')), ['intake']], 'deleted: gone from the list');
  eq(W.wishesIn(wishes, r.gone), ['w1', 'w3'], 'only the deleted category’s wishes move to Other');
  r = W.mergeCategories(cats, without(cats, 'other'), cats);
  eq([r.cats.length, r.gone], [10, []], 'Other can’t be deleted');
  r = W.mergeCategories(cats, edit(cats, 'arm', { name: 'Lift', color: '#dc2626', icon: '🏁' }), cats);
  eq([get(r, 'arm'), r.gone], [{ id: 'arm', name: 'Lift', color: '#dc2626', icon: '🏁' }, []], 'rename and recolor keep the id and move nothing');

  const mine = edit(without(cats, 'spares'), 'tools', { name: 'Hand tools' });
  r = W.mergeCategories(cats, mine, add(cats, 'c-theirs', 'Field parts'));
  eq([names(r), r.gone], ['Drivetrain,Intake,Arm & lift,Electronics,Sensors & vision,Hand tools,Software,Team gear,Field parts,Other', ['spares']], 'they added one: it stays, with mine');
  eq(W.wishesIn(wishes, r.gone), [], 'and its wishes stay in it');
  r = W.mergeCategories(cats, mine, edit(cats, 'intake', { name: 'Pickup' }));
  eq([get(r, 'intake').name, get(r, 'tools').name], ['Pickup', 'Hand tools'], 'they renamed one: both names');
  r = W.mergeCategories(cats, edit(cats, 'tools', { name: 'Hand tools' }), edit(cats, 'tools', { color: '#dc2626' }));
  eq(get(r, 'tools'), { id: 'tools', name: 'Hand tools', color: '#dc2626', icon: '🔧' }, 'the same one: my name, their color');
  r = W.mergeCategories(cats, edit(cats, 'tools', { name: 'Hand tools' }), edit(cats, 'tools', { name: 'Workshop' }));
  eq(get(r, 'tools').name, 'Hand tools', 'both renamed it: the last Save');
  r = W.mergeCategories(cats, edit(cats, 'intake', { name: 'Pickup' }), without(cats, 'intake'));
  eq([get(r, 'intake'), r.gone], [undefined, []], 'they deleted one I renamed: it stays deleted');
  r = W.mergeCategories(cats, without(cats, 'intake'), without(cats, 'intake'));
  eq([idsOf(r.cats), r.gone], [idsOf(without(cats, 'intake')), ['intake']], 'both deleted the same one: gone once');
  r = W.mergeCategories(cats, add(cats, 'c-mine'), add(cats, 'c-theirs'));
  eq(idsOf(r.cats).endsWith('gear,c-mine,c-theirs,other'), true, 'both added one: both are there');
  r = W.mergeCategories(cats, W.placeCategory(cats, 'gear', 'drivetrain'), W.placeCategory(cats, 'software', 'intake'));
  eq(idsOf(r.cats), 'gear,drivetrain,software,intake,arm,electronics,sensors,tools,spares,other', 'both moved one: both moves count');

  const full = [...Array(28)].reduce((l, _, i) => add(l, `c${i}`), [cats.at(-1)]);
  r = W.mergeCategories(full, add(full, 'c-mine'), add(full, 'c-theirs'));
  eq([full.length, r.full, W.mergeCategories(full, add(full, 'c-mine'), full).full], [29, true, false], 'more than there’s room for: says so, and drops nobody’s');

  // Thousands of made-up edits by two people.
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  let added = 0;
  const change = (list, reorder = true) => {
    let l = list;
    for (let k = rnd(4); k > 0; k--) {
      const c = l[rnd(l.length)];
      const what = rnd(reorder ? 4 : 3);
      if (what === 0) l = add(l, `n${++added}`);
      else if (what === 1) l = c.id === 'other' ? l : without(l, c.id);
      else if (what === 2) l = edit(l, c.id, { [['name', 'color', 'icon'][rnd(3)]]: ['#16a34a', '#2563eb', '#ea580c'][rnd(3)] });
      else l = W.placeCategory(l, c.id, l[rnd(l.length)].id);
    }
    return l;
  };
  const bad = {};
  const must = (ok, what) => ok || (bad[what] = (bad[what] || 0) + 1);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (let i = 0; i < 4000; i++) {
    const [a, b] = [change(cats, i % 3 !== 0), change(cats, i % 3 !== 1)];
    const { cats: out } = W.mergeCategories(cats, a, b);
    const ids = out.map((c) => c.id);
    const has = (l, id) => l.some((c) => c.id === id);
    must(same(W.mergeCategories(cats, a, cats).cats, a), 'alone: my list exactly');
    must(same(W.mergeCategories(cats, cats, b).cats, b), 'I changed nothing: their list exactly');
    must(same(W.mergeCategories(cats, a, out).cats, out), 'the same Save again changes nothing');
    must(new Set(ids).size === ids.length, 'nothing twice');
    for (const { id } of [...cats, ...a, ...b]) must(has(out, id) === (has(cats, id) ? has(a, id) && has(b, id) : true), 'added by either is there, deleted by either is gone');
    for (const c of out) {
      const [w, x, y] = [cats, a, b].map((l) => l.find((q) => q.id === c.id));
      for (const k of ['name', 'color', 'icon']) must(c[k] === (!w ? (x || y)[k] : x[k] !== w[k] ? x[k] : y[k]), 'my change, else theirs');
    }
    const order = (l) => l.map((c) => c.id).filter((id) => has(cats, id) && ids.includes(id));
    if (i % 3 === 0) must(same(order(out), order(b)), 'only they moved things: their order');
    if (i % 3 === 1) must(same(order(out), order(a)), 'only I moved things: my order');
  }
  eq(bad, {}, 'two people’s edits, 4,000 ways');
}
eq(W.moveCategory(cats, 'intake', -1).slice(0, 2).map((c) => c.id), ['intake', 'drivetrain'], 'reorder up');
eq(W.moveCategory(cats, 'drivetrain', -1), cats, 'the first can’t go up');
eq(W.moveCategory(cats, 'other', 1), cats, 'the last can’t go down');
eq(new Set([...Array(200)].map(() => W.newCategoryId())).size, 200, 'two people’s new categories get different ids');
eq(/^c-[a-z0-9]{1,12}$/.test(W.newCategoryId()), true, 'an id the rules take');
eq(W.categoryOf(cats, 'nope').id, 'other', 'an unknown category shows as Other');

// ---------- a new wish, edits, votes ----------
const fresh = W.newWish(bare, leonard);
eq([fresh.status, fresh.partId, fresh.votes, fresh.by, fresh.byUid, fresh.photo], ['wished', '', {}, 'Leonard Brandt', 'u-c', null], 'a new wish: Wished, no part, no votes, who added it');
eq(W.canEditWish(fresh, leonard), true, 'the adder can edit');
eq(W.canEditWish(fresh, { name: 'Owen Parker', admin: false }), false, 'another teammate can’t');
eq(W.canEditWish(fresh, asher), true, 'team management can');
eq(W.canManageWishes(leonard), false, 'teammates don’t set status');
let votes = W.toggleVote({}, 'Asher Mosseri');
votes = W.toggleVote(votes, 'Owen Parker');
eq(votes, { 'Asher Mosseri': true, 'Owen Parker': true }, 'two people +1');
votes = W.toggleVote(votes, 'Asher Mosseri');
eq(votes, { 'Owen Parker': true }, 'tapping again takes yours back, and only yours');
eq(W.voteNames({ votes: { a: true, b: false } }), ['a'], 'only real votes count');
eq(W.votedBy({ votes }, 'Owen Parker'), true, 'voted');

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
const base = { name: 'Mecanum wheels', by: 'Leonard Brandt', status: 'wished' };
const news = (to, extra = {}) => W.wishNews(base, { ...base, status: to, statusBy: 'Asher Mosseri', ...extra });
eq(news('approved'), { to: 'Leonard Brandt', type: 'wish', title: 'Your wish was approved', body: 'Mecanum wheels', by: 'Asher Mosseri' }, 'the adder hears it’s approved');
eq(news('ordered').title, 'Your wish was ordered', 'ordered');
eq(news('got').title, 'Your wish is here', 'got it');
eq(news('notnow', { reason: 'After the qualifier' }).body, 'Mecanum wheels: After the qualifier', 'Not now with its reason');
eq(news('wished'), null, 'nothing for no change');
eq(W.wishNews({ ...base, status: 'approved' }, { ...base, status: 'wished', statusBy: 'Asher Mosseri' }), null, 'nothing for going back to Wished');
eq(news('approved', { statusBy: 'Leonard Brandt' }), null, 'nothing when it’s your own change');
eq(W.wishNews(null, base), null, 'a new wish pings nobody');
eq(W.wishNews(base, { ...base, name: 'Renamed' }), null, 'an edit pings nobody');
const rename = (n) => (n === 'Leonard Brandt' ? 'Leonard M' : n);
eq(news('approved', {}).to, 'Leonard Brandt', 'to the adder');
eq(W.wishNews(base, { ...base, status: 'approved', statusBy: 'Asher Mosseri' }, rename).to, 'Leonard M', 'to the adder’s current name');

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
  { id: 'a', name: 'Motor', why: 'faster', category: 'drivetrain', status: 'approved', priority: 'need', subteam: 'Mechanical', by: 'Leonard Brandt', price: 40, qty: 4, votes: { x: true }, createdAt: 5 * H, url: 'https://www.gobilda.com/m' },
  { id: 'b', name: 'Wheels', why: '', category: 'drivetrain', status: 'wished', priority: 'want', subteam: '', by: 'Owen Parker', price: 130, qty: 1, votes: { x: true, y: true, z: true }, createdAt: 9 * H, url: '' },
  { id: 'c', name: 'Camera', why: 'vision', category: 'sensors', status: 'wished', priority: 'nice', subteam: 'Programming', by: 'Leonard Brandt', price: null, qty: 1, votes: {}, createdAt: 7 * H, url: '' },
  { id: 'd', name: 'Sensor', why: '', category: 'sensors', status: 'got', priority: 'want', subteam: 'Programming', by: 'Arjun Mehta', price: 30, qty: 2, votes: { x: true }, createdAt: 1 * H, url: '' },
  { id: 'e', name: 'Horns', why: '', category: 'spares', status: 'notnow', priority: 'want', subteam: '', by: 'Leonard Brandt', price: 10, qty: 4, votes: {}, createdAt: 2 * H, url: '' },
  { id: 'f', name: 'Charger', why: '', category: 'removed-cat', status: 'approved', priority: 'need', subteam: 'Electrical', by: 'Owen Parker', price: 50, qty: 2, votes: { y: true }, createdAt: 3 * H, url: '', partId: 'p9' },
];
const ids = (l) => l.map((w) => w.id).join('');
const F = (f, me = 'Leonard Brandt', p = null) => ids(W.filterWishes(list, f, me, p));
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
eq(F({ q: 'owen' }), 'bf', 'search who added it');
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

// Dragging a category onto another one's place.
{
  const ids = (l) => l.map((c) => c.id).join();
  const abc = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  eq(ids(W.placeCategory(abc, 'a', 'c')), 'b,c,a,d', 'dragged down: lands in that place');
  eq(ids(W.placeCategory(abc, 'd', 'b')), 'a,d,b,c', 'dragged up');
  eq(ids(W.placeCategory(abc, 'b', 'b')), 'a,b,c,d', 'dropped on itself: no change');
  eq(ids(W.placeCategory(abc, 'x', 'b')), 'a,b,c,d', 'unknown: no change');
  eq(ids(abc), 'a,b,c,d', 'the list it was given stays as it was');
}

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
