// The robot wishlist (Build → Wishlist): things the team would like to get,
// sorted into categories, with a +1 from each person who wants it too. Team
// management approves, orders and turns them into Parts. The app, the demo
// and the server (notifications, a part arriving) share these rules.
import { secureRandom } from './rng.js';
import { SUBTEAMS } from './team.js';

export const WISH_STATUSES = [
  { id: 'wished', label: 'Wished', color: 'var(--st-backlog)' },
  { id: 'approved', label: 'Approved', color: 'var(--st-todo)' },
  { id: 'ordered', label: 'Ordered', color: 'var(--st-progress)' },
  { id: 'got', label: 'Got it', color: 'var(--st-done)' },
  { id: 'notnow', label: 'Not now', color: 'var(--st-blocked)' },
];
export const STATUS_IDS = WISH_STATUSES.map((s) => s.id);
// Finished: hidden until "Show finished" is on.
export const CLOSED = ['got', 'notnow'];
// The usual next step for team management's one-tap button.
export const NEXT_STATUS = { wished: 'approved', approved: 'ordered', ordered: 'got' };

export const WISH_PRIORITIES = [
  { id: 'nice', label: 'Nice to have', rank: 0 },
  { id: 'want', label: 'Want', rank: 1 },
  { id: 'need', label: 'Need', rank: 2 },
];
const PRIORITY_IDS = WISH_PRIORITIES.map((p) => p.id);
const PRIORITY_RANK = Object.fromEntries(WISH_PRIORITIES.map((p) => [p.id, p.rank]));

export const OTHER = 'other';
export const DEFAULT_CATEGORIES = [
  { id: 'drivetrain', name: 'Drivetrain', color: '#2563eb', icon: '🛞' },
  { id: 'intake', name: 'Intake', color: '#16a34a', icon: '🌀' },
  { id: 'arm', name: 'Arm & lift', color: '#ea580c', icon: '🦾' },
  { id: 'electronics', name: 'Electronics', color: '#ca8a04', icon: '🔌' },
  { id: 'sensors', name: 'Sensors & vision', color: '#9333ea', icon: '📷' },
  { id: 'tools', name: 'Tools', color: '#64748b', icon: '🔧' },
  { id: 'spares', name: 'Spares', color: '#0d9488', icon: '📦' },
  { id: 'software', name: 'Software', color: '#0284c7', icon: '💻' },
  { id: 'gear', name: 'Team gear', color: '#db2777', icon: '👕' },
  { id: OTHER, name: 'Other', color: '#78716c', icon: '✨' },
];
// The app's own icon for each (shell/icons.jsx), shown by 4.0 instead of the
// emoji above. The emoji is still what's saved: nothing stored changes, and
// 3.12 shows it as before.
const OWN_ICONS = { drivetrain: 'wheel', intake: 'repeat', arm: 'arm', electronics: 'bolt', sensors: 'camera', tools: 'wrench', spares: 'parts', software: 'code', gear: 'shirt', [OTHER]: 'more' };
// The icon to show for a category, or '' when its emoji is one somebody
// picked (theirs, so it stays). No emoji picked: a plain tag.
export function ownIcon(cat) {
  const ours = DEFAULT_CATEGORIES.find((c) => c.id === cat.id);
  if (ours && (!cat.icon || cat.icon === ours.icon)) return OWN_ICONS[cat.id];
  return cat.icon ? '' : 'tag';
}
// What the category editor offers.
export const CATEGORY_COLORS = ['#2563eb', '#0284c7', '#0d9488', '#16a34a', '#65a30d', '#ca8a04', '#ea580c', '#dc2626', '#db2777', '#9333ea', '#64748b', '#78716c'];
export const CATEGORY_ICONS = ['🛞', '🌀', '🦾', '🔌', '📷', '🔧', '📦', '💻', '👕', '✨', '⚙️', '🔋', '🧲', '🪛', '🔩', '🧰', '🎮', '🏁', '🛠️', '📐', '🖨️', '🧪', '🎒', '🏆'];

export const LIMITS = { name: 80, why: 300, reason: 200, url: 2000, catName: 30, cats: 30, qty: 999, price: 100000 };

// A link as Parts saves it: https:// added when it's missing. Anything that
// still isn't a web address (spaces, nothing after the scheme) is dropped.
export function normalizeUrl(raw) {
  let url = String(raw || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  if (!/^https?:\/\/[^\s/]+\.[^\s/]+\S*$/i.test(url) || url.length > LIMITS.url) return '';
  // The browser has the last word: "javascript:a.b" passes the check above.
  try {
    new URL(url);
  } catch {
    return '';
  }
  return url;
}

// The vendors Parts suggests, and the web sites they sell from.
export const VENDORS = ['goBILDA', 'REV Robotics', 'AndyMark', 'ServoCity', 'McMaster-Carr', 'Amazon', 'Home Depot'];
const VENDOR_SITES = [
  ['gobilda', 'goBILDA'],
  ['revrobotics', 'REV Robotics'],
  ['andymark', 'AndyMark'],
  ['servocity', 'ServoCity'],
  ['mcmaster', 'McMaster-Carr'],
  ['amazon', 'Amazon'],
  ['amzn', 'Amazon'],
  ['homedepot', 'Home Depot'],
];
// The vendor a link is from (by its web site), or '' when it isn't one of them.
export function guessVendor(url) {
  let host = '';
  try {
    host = new URL(normalizeUrl(url)).hostname.toLowerCase();
  } catch {
    return '';
  }
  const labels = host.split('.');
  for (const [site, vendor] of VENDOR_SITES) if (labels.includes(site)) return vendor;
  return '';
}
// Short site name for a link chip: "gobilda.com".
export function linkSite(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// What a pasted product link says by itself, with nothing looked up: the
// store ("goBILDA", or its web address) and a name read from the address
// (…/mecanum-wheel-set/ → "Mecanum wheel set"), '' when it only has a code.
const NOT_A_NAME = new Set(['products', 'product', 'collections', 'collection', 'categories', 'category', 'item', 'items', 'shop', 'store', 'catalog', 'search', 'ref', 'index']);
export function linkDetails(raw) {
  const none = { site: '', name: '' };
  const url = normalizeUrl(raw);
  if (!url || /\s/.test(String(raw).trim())) return none;
  let parts;
  try {
    parts = new URL(url).pathname.split('/').filter(Boolean);
  } catch {
    return none;
  }
  const site = guessVendor(url) || linkSite(url);
  let best = '';
  let most = 0;
  for (const part of parts) {
    let text;
    try {
      text = decodeURIComponent(part);
    } catch {
      continue;
    }
    if (/^rev-\d{2}-\d{4}$/i.test(text)) return { site, name: text.toUpperCase() };
    text = text
      .replace(/\.(html?|php|aspx?)$/i, '')
      .replace(/[-_+\s]+/g, ' ')
      .trim();
    // Words, not codes: "limelight 3a" has one, B0ABCD1234 and ref=sr_1_3 none.
    const words = text.split(' ').filter((w) => /^\p{L}{3,}$/u.test(w));
    if (!words.length || /[=&]/.test(text) || NOT_A_NAME.has(text.toLowerCase())) continue;
    // The longest one; the later one when they tie (…/tools/drill-kit).
    if (words.length >= most) {
      best = text;
      most = words.length;
    }
  }
  // Too long: up to a whole word, or cut short when it's all one word (never
  // through the middle of a character that counts as two).
  if (best.length > LIMITS.name) best = best.slice(0, LIMITS.name + 1).replace(/\s+\S*$/, '').slice(0, LIMITS.name).replace(/[\uD800-\uDBFF]$/, '');
  return { site, name: best && best[0].toUpperCase() + best.slice(1) };
}

const money2 = (n) => Math.round(n * 100) / 100;
// A price typed in ("$12.50", "12", "") → dollars (two decimals), or null.
export function readPrice(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(LIMITS.price, money2(n));
}
export function readQty(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(LIMITS.qty, n);
}

// The category list as saved (settings/wishlist), or the starting one. Bad
// entries are dropped and Other is always there (it's where removed
// categories' wishes go).
export function categoryList(saved) {
  const list = Array.isArray(saved) && saved.length ? saved : DEFAULT_CATEGORIES;
  const seen = new Set();
  const out = [];
  for (const c of list) {
    if (!c || typeof c.id !== 'string' || !c.id || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push({
      id: c.id,
      name: String(c.name || '').trim().slice(0, LIMITS.catName) || 'Untitled',
      color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '#78716c',
      icon: typeof c.icon === 'string' ? c.icon.slice(0, 8) : '',
    });
  }
  if (!seen.has(OTHER)) out.push(DEFAULT_CATEGORIES.find((c) => c.id === OTHER));
  return out.slice(0, LIMITS.cats);
}
export const categoryOf = (cats, id) => cats.find((c) => c.id === id) || cats.find((c) => c.id === OTHER) || DEFAULT_CATEGORIES.at(-1);

// A new category's id (stays the same when it's renamed). Random, so two
// people adding one at the same time don't get the same id.
export function newCategoryId(taken = []) {
  let id;
  do id = `c-${secureRandom().toString(36).slice(2, 10)}`;
  while (taken.includes(id));
  return id;
}

// The ids that kept their order between two lists: the longest run of `ids`
// that's still in the order `was` had them. The rest are the ones moved.
function kept(ids, was) {
  const at = ids.map((id) => was.indexOf(id));
  const len = ids.map(() => 1);
  const prev = ids.map(() => -1);
  let end = -1;
  at.forEach((v, i) => {
    for (let j = 0; j < i; j++)
      if (at[j] < v && len[j] + 1 > len[i]) {
        len[i] = len[j] + 1;
        prev[i] = j;
      }
    if (end < 0 || len[i] > len[end]) end = i;
  });
  const out = new Set();
  for (let i = end; i >= 0; i = prev[i]) out.add(ids[i]);
  return out;
}

// The category editor's Save. Someone else may have saved while it was open,
// so only what this person did goes onto the newest list: start is the list
// the editor opened with, mine what it says now, now the newest saved one.
//   - what I added, renamed, recolored, moved or deleted is applied to `now`
//   - what they added, renamed, recolored, moved or deleted stays that way
//   - the same name (or color, or icon) changed by both: the last Save wins
// Returns { cats, gone, full }. gone: the categories I deleted, whose wishes
// move to Other. full: with theirs and mine there'd be more than there's
// room for, so nothing should be saved.
export function mergeCategories(start, mine, now) {
  const [s, m, n] = [start, mine, now].map(categoryList);
  const ids = (list) => list.map((c) => c.id);
  const was = new Map(s.map((c) => [c.id, c]));
  const gone = ids(s).filter((id) => !ids(m).includes(id));
  const theirs = new Set(ids(n));
  const stayed = kept(
    ids(m).filter((id) => was.has(id)),
    ids(s),
  );
  // Mine, in my order. One they deleted meanwhile stays deleted.
  const use = m.filter((c) => theirs.has(c.id) || !was.has(c.id));
  const placed = new Set(use.filter((c) => !theirs.has(c.id) || (was.has(c.id) && !stayed.has(c.id))).map((c) => c.id));
  const cats = n
    .filter((c) => !gone.includes(c.id) && !placed.has(c.id))
    .map((c) => {
      const [a, b] = [was.get(c.id), m.find((x) => x.id === c.id)];
      return a && b ? withMine(c, a, b) : c;
    });
  // The ones I added or moved go after the one they follow in my list.
  use.forEach((c, i) => {
    if (!placed.has(c.id)) return;
    const fresh = was.has(c.id) ? withMine(n.find((x) => x.id === c.id), was.get(c.id), c) : c;
    const after = i ? cats.findIndex((x) => x.id === use[i - 1].id) + 1 : 0;
    cats.splice(after, 0, fresh);
  });
  return { cats, gone, full: cats.length > LIMITS.cats };
}
// Their copy of a category, with the fields I changed.
function withMine(theirs, was, mine) {
  const out = { ...theirs };
  for (const k of ['name', 'color', 'icon']) if (mine[k] !== was[k]) out[k] = mine[k];
  return out;
}
// The wishes in these categories (they move to Other when the categories go).
export const wishesIn = (wishes, gone) => wishes.filter((w) => gone.includes(w.category)).map((w) => w.id);

export function moveCategory(cats, id, by) {
  const i = cats.findIndex((c) => c.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= cats.length) return cats;
  const out = [...cats];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// Dragged: the category takes the place of the one it was dropped on.
export function placeCategory(cats, id, overId) {
  const from = cats.findIndex((c) => c.id === id);
  const to = cats.findIndex((c) => c.id === overId);
  if (from < 0 || to < 0 || from === to) return cats;
  const out = [...cats];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

// What a person typed into the wish form, checked and tidied. Returns
// { wish } with the fields to save, or { error } in plain words.
export function cleanWish(form, cats = DEFAULT_CATEGORIES) {
  const name = String(form.name || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) return { error: 'Give it a name.' };
  if (name.length > LIMITS.name) return { error: `Keep the name under ${LIMITS.name} letters.` };
  const why = String(form.why || '').trim();
  if (why.length > LIMITS.why) return { error: `Keep “why” under ${LIMITS.why} letters.` };
  const rawUrl = String(form.url || '').trim();
  const url = normalizeUrl(rawUrl);
  if (rawUrl && !url) return { error: 'That link doesn’t look like a web address.' };
  return {
    wish: {
      name,
      category: cats.some((c) => c.id === form.category) ? form.category : OTHER,
      why,
      url,
      price: readPrice(form.price),
      qty: readQty(form.qty),
      priority: PRIORITY_IDS.includes(form.priority) ? form.priority : 'want',
      subteam: SUBTEAMS.includes(form.subteam) ? form.subteam : '',
    },
  };
}

// A brand-new wish as saved (the store adds createdAt).
export function newWish(fields, actor) {
  return {
    ...fields,
    photo: fields.photo || null,
    status: 'wished',
    statusBy: '',
    statusAt: 0,
    reason: '',
    partId: '',
    votes: {},
    by: actor.name,
    byUid: actor.uid,
  };
}

export const canEditWish = (wish, actor) => !!actor && (!!actor.admin || wish.by === actor.name);
export const canManageWishes = (actor) => !!actor?.admin;

// Votes: { [name]: true }, one per person. Toggling adds or removes only yours.
export const voteNames = (w) => Object.keys(w.votes || {}).filter((n) => w.votes[n]);
export const votedBy = (w, name) => !!w.votes?.[name];
export function toggleVote(votes, name) {
  const out = { ...(votes || {}) };
  if (out[name]) delete out[name];
  else out[name] = true;
  return out;
}

// Team management sets a status ("Not now" can say why).
export function statusPatch(to, actor, reason = '', now = Date.now()) {
  if (!STATUS_IDS.includes(to)) throw new Error(`Unknown status ${to}`);
  return { status: to, statusBy: actor.name, statusAt: now, reason: to === 'notnow' ? String(reason || '').trim().slice(0, LIMITS.reason) : '' };
}

// "Add to Parts": the parts entry an approved wish becomes.
export function partFromWish(w) {
  const qty = readQty(w.qty);
  return {
    name: w.name,
    vendor: guessVendor(w.url),
    partNumber: '',
    qty,
    unitCost: w.price == null ? 0 : readPrice(w.price),
    url: w.url || '',
    status: 'needed',
    subteam: w.subteam || '',
    taskId: '',
    notes: w.why ? `From the wishlist: ${w.why}`.slice(0, 500) : 'From the wishlist',
    wishId: w.id,
  };
}
export const canAddToParts = (w) => w.status === 'approved' && !w.partId;

// A linked part changed: what the wish becomes (or null for no change).
// Ordered moves an approved wish along; Arrived means Got it. A wish set to
// Not now, or already further along, stays.
export function wishStatusFromPart(wishStatus, partStatus) {
  if (partStatus === 'arrived' && ['approved', 'ordered'].includes(wishStatus)) return 'got';
  if (partStatus === 'ordered' && wishStatus === 'approved') return 'ordered';
  return null;
}
// What the list shows: a linked part that has arrived is Got it even before
// the server has caught up.
export function shownStatus(w, partsById) {
  const p = w.partId && partsById ? partsById[w.partId] : null;
  return (p && wishStatusFromPart(w.status, p.status)) || w.status;
}

// The notification the person who added a wish gets when its status moves
// (not for their own change, and not for going back to Wished).
const NEWS = {
  approved: 'Your wish was approved',
  ordered: 'Your wish was ordered',
  got: 'Your wish is here',
  notnow: 'Your wish is on hold for now',
};
export function wishNews(before, after, rename = (n) => n) {
  if (!before || !after || before.status === after.status || !NEWS[after.status]) return null;
  const to = rename(after.by || '');
  const by = rename(after.statusBy || '');
  if (!to || to === by) return null;
  const body = after.status === 'notnow' && after.reason ? `${after.name}: ${after.reason}` : after.name;
  return { to, type: 'wish', title: NEWS[after.status], body: String(body).slice(0, 180), by };
}

export const wishTotal = (w) => (w.price == null ? 0 : readPrice(w.price) * readQty(w.qty));

// The list on screen. f: { cats: [ids], status, priority, subteam, mine, q, showClosed }.
export function filterWishes(wishes, f = {}, me = '', partsById = null) {
  const q = String(f.q || '')
    .trim()
    .toLowerCase();
  return wishes.filter((w) => {
    const s = shownStatus(w, partsById);
    if (f.status ? s !== f.status : !f.showClosed && CLOSED.includes(s)) return false;
    if (f.cats?.length && !f.cats.includes(w.category)) return false;
    if (f.priority && w.priority !== f.priority) return false;
    if (f.subteam && w.subteam !== f.subteam) return false;
    if (f.mine && w.by !== me) return false;
    if (q && !`${w.name} ${w.why} ${w.subteam} ${w.by} ${linkSite(w.url)}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export const SORTS = [
  ['votes', 'Most wanted'],
  ['newest', 'Newest'],
  ['priority', 'Priority'],
  ['price', 'Price'],
];
const at = (w) => w.createdAt || 0;
export function sortWishes(list, by = 'votes') {
  const cmp = {
    votes: (a, b) => voteNames(b).length - voteNames(a).length || PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || at(b) - at(a),
    newest: (a, b) => at(b) - at(a),
    priority: (a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || voteNames(b).length - voteNames(a).length || at(b) - at(a),
    price: (a, b) => wishTotal(b) - wishTotal(a) || at(b) - at(a),
  }[by] || ((a, b) => at(b) - at(a));
  return [...list].sort(cmp);
}

// Sections for "By category": the category order, only ones with wishes.
export function groupByCategory(list, cats) {
  const known = new Set(cats.map((c) => c.id));
  return cats
    .map((cat) => {
      const items = list.filter((w) => (known.has(w.category) ? w.category : OTHER) === cat.id);
      return { cat, items, total: money2(items.reduce((s, w) => s + wishTotal(w), 0)) };
    })
    .filter((g) => g.items.length);
}

// The figures at the top: wishes still open, and what's approved but not
// bought yet (once ordered it's in Parts' spending).
export function wishTotals(wishes, partsById = null) {
  let open = 0;
  let approved = 0;
  let approvedCount = 0;
  const byStatus = {};
  for (const w of wishes) {
    const s = shownStatus(w, partsById);
    byStatus[s] = (byStatus[s] || 0) + 1;
    if (!CLOSED.includes(s)) open++;
    if (s === 'approved') {
      approved += wishTotal(w);
      approvedCount++;
    }
  }
  return { open, approved: money2(approved), approvedCount, byStatus, closed: (byStatus.got || 0) + (byStatus.notnow || 0) };
}
