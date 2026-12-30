// The market (F1): what Jackson coins buy. Four shelves:
//   pet items  care for your pet (pets.js); never levels
//   perks      real-life perks team management adds (perks/{id}); buying
//              one asks them to approve it, and a decline refunds it
//   chat extras short-lived fun (a shout-out on Today, glowing messages,
//              bigger super reactions); nothing that's free today
//   game entries tournaments (tournaments/{id}): pay the entry, the pot goes
//              to the best score when it ends
// Only the server sells anything (functions/market.js): it reads the balance
// fresh and writes the spend itself. These checks are shared with demo mode.

import { MAX_BALANCE, RULES_V4, capWin, overMax, teamMidnight, teamDay } from './coins.js';
import { OVER_GOOGOL, amountTip, joinAmount, readAmount } from './amount.js';
import { weekStart } from './streaks.js';
import { PET_ITEMS, careAfter, gearBought, petItem, shopGearItem } from './pets.js';
import { SOON } from './v4.js';
import { coinsText } from './coinText.js';

export { PET_ITEMS };

// Ideas team management can add with one tap (name, short description, price).
export const PERK_IDEAS = [
  { name: 'Pick the lab music', desc: 'You choose what plays in the lab for one meeting.', price: 60 },
  { name: 'First pick of tasks', desc: 'Choose your task first at the next meeting.', price: 80 },
  { name: 'Skip cleanup once', desc: 'Someone else sweeps up after one meeting.', price: 120 },
  { name: 'Choose the team snack', desc: 'Pick the snack for the next meeting.', price: 100 },
  { name: 'Name the next robot part', desc: 'Your name for the next big part we build.', price: 150 },
  { name: 'Drive the robot first', desc: 'First turn on the controller at the next practice.', price: 90 },
  { name: 'Shout-out in announcements', desc: 'Team management gives you a shout-out in #announcements.', price: 50 },
  { name: 'Pick the next team lunch spot', desc: 'You choose where the team eats next time.', price: 200 },
  { name: 'Choose a practice drill', desc: 'Pick one drill or challenge for practice.', price: 70 },
  { name: 'Name a CAD file', desc: 'Your name on the next new assembly in CAD.', price: 40 },
  { name: 'Sticker on the robot', desc: 'Put one (approved) sticker on the robot.', price: 180 },
  { name: 'Lab DJ for a week', desc: 'Your playlist all week.', price: 220 },
  { name: 'Choose the next team photo pose', desc: 'Everyone strikes your pose.', price: 60 },
  { name: 'Coach for a drill', desc: 'Run one practice drill as coach.', price: 110 },
  { name: 'Front seat on the trip', desc: 'Front seat on the next team trip.', price: 120 },
  { name: 'Pick the scrimmage team name', desc: 'Name our alliance for a practice scrimmage.', price: 80 },
  { name: 'First pick of new parts', desc: 'First to try the next parts that arrive.', price: 90 },
  { name: 'Choose the whiteboard quote', desc: 'Your quote on the lab whiteboard for a week.', price: 50 },
  { name: 'Pick the meeting game', desc: 'Pick the warm-up game at the next meeting.', price: 60 },
  { name: 'Wear the team hat', desc: 'The silly team hat is yours for a meeting.', price: 40 },
  { name: 'Leave 10 minutes early', desc: 'Once, with team management’s OK.', price: 150 },
];

// Chat extras. Each lasts `hours` from when you buy it.
export const CHAT_EXTRAS = [
  {
    id: 'banner',
    name: 'Shout-out on Today',
    desc: 'Your message across the top of Today, for everyone, for a day.',
    price: 40,
    hours: 24,
    text: 80,
  },
  { id: 'glow', name: 'Glowing messages', desc: 'Your chat messages glow for a day.', price: 25, hours: 24 },
  { id: 'mega', name: 'Mega super reactions', desc: 'Your super reactions burst bigger for a day.', price: 20, hours: 24 },
];
export const chatExtra = (id) => CHAT_EXTRAS.find((x) => x.id === id) || null;
// Shout-outs on Today at once, so the page doesn't fill with them.
export const BANNERS_MAX = 3;

export const PERK_MAX_PRICE = 5000;
export const STATUSES = { pending: 'Waiting for OK', approved: 'Approved', redeemed: 'Done', declined: 'Declined, refunded' };

const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const int = (v) => (v === '' || v == null ? null : Math.floor(Number(v)));

// A perk as team management saves it (perks/{id}), or { error }.
export function cleanPerk(p) {
  const name = text(p.name, 60);
  const price = int(p.price);
  const stock = int(p.stock);
  const limit = int(p.limit);
  if (!name) return { error: 'Give it a name.' };
  if (!Number.isInteger(price) || price < 1 || price > PERK_MAX_PRICE) return { error: `Price: 1 to ${coinsText(PERK_MAX_PRICE)} coins.` };
  if (stock != null && !(stock >= 0 && stock <= 1000)) return { error: 'How many: up to 1000, or leave it empty.' };
  if (limit != null && !(limit >= 1 && limit <= 100)) return { error: 'Each person: 1 to 100, or leave it empty.' };
  return {
    name,
    desc: text(p.desc, 200),
    price,
    stock,
    limit,
    per: p.per === 'week' ? 'week' : 'season',
    // Candy is handed over by the owner: no OK step, just "waiting" until it is.
    approval: p.candy ? false : p.approval !== false,
    active: p.active !== false,
    ...(p.candy && { candy: true, emoji: [...text(p.emoji, 16)].slice(0, 2).join('') || '🍬' }),
  };
}

// ---------- the candy shop ----------
// Real candy the owner keeps at the lab. Each item is a perk doc with
// candy: true and an emoji (perks/candy-<key>). The five below are the
// starting list: they show to the owner, off, until he turns each on (that
// saves the doc). stock is what's left right now (null: no limit); the
// server takes one off in the same transaction as the sale, and puts it back
// if the owner cancels. A purchase waits ("Waiting for Asher") until it's
// handed over: the owner taps Handed over, or the buyer taps I got it.
export const CANDY_SEED = [
  { key: 'gum', name: 'Gum', emoji: '🫧', price: 15, stock: null },
  { key: 'small-candy', name: 'Small candy', emoji: '🍬', price: 30, stock: null },
  { key: 'small-chocolate', name: 'Small chocolate', emoji: '🍫', price: 50, stock: null },
  { key: 'medium-candy', name: 'Medium candy', emoji: '🍭', price: 80, stock: null },
  { key: 'medium-chocolate', name: 'Medium chocolate', emoji: '🍫', price: 120, stock: null },
  { key: 'candy-box', name: 'Small box of candy', emoji: '🎁', price: 2000, stock: 3 },
];
export const candyId = (key) => `candy-${key}`;
// The shelf: saved candy docs, then the starting items not saved yet (off,
// seed: true), cheapest first.
export function candyShelf(perks = []) {
  const saved = perks.filter((p) => p.candy && !p.deleted);
  const ids = new Set(saved.map((p) => p.id));
  const seeds = CANDY_SEED.filter((c) => !ids.has(candyId(c.key))).map(({ key, ...c }) => ({
    id: candyId(key),
    ...c,
    desc: '',
    limit: null,
    per: 'season',
    approval: false,
    active: false,
    candy: true,
    seed: true,
  }));
  return [...saved, ...seeds].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
}
export const candyStatus = (s, owner = 'Asher') =>
  ({ waiting: `Waiting for ${owner}`, handed: 'Handed over', cancelled: 'Canceled, refunded' })[s] || s;
// The buyer saying they got it: { patch } (or same: true), or { error }.
export function candyGotCheck(purchase, { aliases = [], now = Date.now() } = {}) {
  if (!purchase?.candy) return { error: 'That order is gone.' };
  if (!aliases.includes(purchase.person)) return { error: 'That’s someone else’s candy.' };
  if (purchase.status === 'handed') return { same: true };
  if (purchase.status !== 'waiting') return { error: 'That order was canceled.' };
  return { patch: { status: 'handed', handedBy: purchase.person, handedAt: now, got: true } };
}

// The purchases that still count against stock and limits: not declined,
// not cancelled (candy refunded) and not cleared by a coin reset.
const counts = (x) => !['declined', 'cancelled', 'cleared'].includes(x.status);
// The Monday this week started, team time.
export const weekFrom = (now) => teamMidnight(weekStart(teamDay(now)));

// What buying `item` costs and writes, or { error }. item: 'pet:<id>',
// 'perk:<id>', 'extra:<id>' or 'gear:<id>' (cat gear, 4.0).
// ctx: { me, aliases (every name me has gone by), balance, pet (doc or null),
//        perk (doc or null, for a perk), purchases (every purchase of this
//        item), now, text (a shout-out's message) }
// Returns { price, label, purchase?, pet?, unlock? } (pet: the pet's new
// needs; unlock: the petUnlocks doc with the gear bought).
export function buyCheck(item, ctx) {
  const { me, balance, now = Date.now() } = ctx;
  const aliases = ctx.aliases || [me];
  const mine = (ctx.purchases || []).filter((x) => aliases.includes(x.person));
  const [kind, id] = String(item || '').split(/:(.*)/s);
  const afford = (price) => (price > balance ? { error: `That’s ${coinsText(price, balance)} coins. You have ${coinsText(balance, price)}.` } : null);

  if (kind === 'pet') {
    const it = petItem(id);
    if (!it) return { error: 'That isn’t for sale.' };
    // ctx.v4: 4.0 is on for the buyer (overfeeding; the old "is full" before it).
    const after = careAfter(ctx.pet, it, now, { extra: ctx.extra === true, v4: ctx.v4 !== false });
    if (after.error) return after;
    return afford(it.price) || { price: it.price, label: `${it.name} for ${ctx.pet.name}`, pet: after };
  }

  // Cat gear (4.0): once each, kept in petUnlocks. ctx.unlocks: the buyer's
  // petUnlocks doc as read in the sale's transaction, so a second buy (a
  // double tap with a new key, a second phone) finds it there and pays nothing.
  if (kind === 'gear') {
    if (!ctx.v4) return { error: SOON };
    const g = shopGearItem(id);
    if (!g) return { error: 'That isn’t for sale.' };
    if (ctx.unlocks?.gear?.[g.id]) return { error: `The ${g.name} is already yours.`, body: 'Put it on in Style.' };
    return afford(g.price) || { price: g.price, label: g.name, unlock: gearBought(ctx.unlocks || null, g, me, now) };
  }

  if (kind === 'perk') {
    const p = ctx.perk;
    if (!p || p.active === false || p.deleted) return { error: p?.candy ? 'That candy isn’t for sale right now.' : 'That perk isn’t for sale right now.' };
    // The candy shop came with 4.0: nobody else buys candy until it's on for them.
    if (p.candy && ctx.v4 === false) return { error: 'That isn’t for sale right now.' };
    // Candy: stock is what's left now (the server takes one off with the sale).
    if (p.candy && p.stock != null && p.stock <= 0) return { error: `Out of stock: ask ${ctx.owner || 'Asher'} to restock.` };
    const sold = (ctx.purchases || []).filter(counts).length;
    if (!p.candy && p.stock != null && sold >= p.stock) return { error: 'Sold out.', body: 'Team management can add more.' };
    if (p.limit != null) {
      const from = p.per === 'week' ? weekFrom(now) : 0;
      const had = mine.filter((x) => counts(x) && x.at >= from).length;
      if (had >= p.limit)
        return {
          error: p.per === 'week' ? 'That’s your limit this week.' : 'That’s your limit.',
          body: `${p.limit} per person${p.per === 'week' ? ' a week' : ''}.`,
        };
    }
    return (
      afford(p.price) || {
        price: p.price,
        label: p.name,
        purchase: {
          item,
          kind: 'perk',
          name: p.name,
          price: p.price,
          person: me,
          status: p.candy ? 'waiting' : p.approval === false ? 'approved' : 'pending',
          at: now,
          ...(p.candy && { candy: true, emoji: p.emoji || '🍬' }),
        },
        ...(p.candy && p.stock != null && { stockLeft: p.stock - 1 }),
      }
    );
  }

  if (kind === 'extra') {
    const x = chatExtra(id);
    if (!x) return { error: 'That isn’t for sale.' };
    // Yours, still running (turned off or not): one at a time.
    const live = (ctx.purchases || []).filter((p) => p.status === 'active' && p.until > now);
    const myLive = live.find((p) => aliases.includes(p.person));
    if (myLive)
      return {
        error: 'You already have this.',
        body: `It lasts until ${nyClock(myLive.until)}.${myLive.paused ? ' It’s turned off: turn it back on in the Market.' : ''}`,
      };
    const msg = x.text ? text(ctx.text, x.text) : '';
    if (x.text && !msg) return { error: 'Write your shout-out first.' };
    // A shout-out turned off isn't on Today, so it doesn't take a place.
    if (id === 'banner' && live.filter((p) => extraOn(p, now)).length >= BANNERS_MAX) return { error: 'Today is full of shout-outs.', body: 'Try again in a few hours.' };
    return (
      afford(x.price) || {
        price: x.price,
        label: x.name,
        purchase: {
          item,
          kind: 'extra',
          name: x.name,
          price: x.price,
          person: me,
          status: 'active',
          at: now,
          until: now + x.hours * 3600000,
          ...(msg && { text: msg }),
        },
      }
    );
  }
  return { error: 'That isn’t for sale.' };
}

// The ledger entry for a purchase (the server writes it, never the app).
export const spendEntry = (me, item, price, label, now) => ({
  type: 'spend',
  person: me,
  amount: price,
  what: 'market',
  item,
  label: `Market: ${label}`.slice(0, 80),
  at: now,
});
// Coins back: a declined perk, a cancelled tournament, or one nobody scored in.
export const refundEntry = (person, amount, label, item, now) => ({
  type: 'refund',
  person,
  amount,
  item,
  label: `Refund: ${label}`.slice(0, 80),
  at: now,
});

// Team management moving a perk purchase along: the new status, or { error }.
export function decideCheck(purchase, status) {
  if (!purchase || purchase.kind !== 'perk') return { error: 'That purchase is gone.' };
  // Candy: handed over, or cancelled (coins back, and one back in stock).
  if (purchase.candy) {
    if (!['handed', 'cancelled'].includes(status)) return { error: 'Unknown choice.' };
    if (purchase.status !== 'waiting') return { error: `It’s already ${candyStatus(purchase.status).toLowerCase()}.` };
    return { status, refund: status === 'cancelled', restock: status === 'cancelled' };
  }
  const from = purchase.status;
  const ok = { approved: ['pending'], declined: ['pending', 'approved'], redeemed: ['pending', 'approved'] }[status];
  if (!ok) return { error: 'Unknown choice.' };
  if (!ok.includes(from)) return { error: `It’s already ${STATUSES[from]?.toLowerCase() || from}.` };
  return { status, refund: status === 'declined' };
}

const nyClock = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

// A chat extra that's on right now: bought, not taken down, its time not run
// out, and not turned off by the buyer (3.2.7: paused). Every reader of chat
// extras goes through this, so one turned off is off everywhere.
export const extraOn = (p, now = Date.now()) => p?.kind === 'extra' && p.status === 'active' && p.until > now && !p.paused;

// Chat extras running now: glow (name → { at, until, offs }: their messages
// sent in that time glow, except while it was turned off), mega (names whose
// super reactions burst bigger) and banners (Today's shout-outs). rename:
// purchases keep the name they were bought under.
export function activeExtras(purchases = [], now = Date.now(), rename = (n) => n) {
  const out = { glow: new Map(), mega: new Set(), banners: [] };
  for (const p of purchases) {
    if (!extraOn(p, now)) continue;
    const id = p.item.slice('extra:'.length);
    const who = rename(p.person);
    if (id === 'banner') out.banners.push({ ...p, person: who });
    else if (id === 'glow') out.glow.set(who, { at: p.at, until: p.until, offs: p.offs || [] });
    else if (id === 'mega') out.mega.add(who);
  }
  out.banners.sort((a, b) => a.at - b.at);
  return out;
}
// Does this chat message glow (its author bought glowing messages, and sent
// it while they were on, not while they were turned off)?
export const glows = (extras, m) => {
  const g = extras?.glow.get(m.by);
  return !!g && m.at >= g.at && m.at <= g.until && !(g.offs || []).some((o) => m.at >= o.from && m.at < o.to);
};

// Turning your own chat extra off or back on (3.2.7), while its time hasn't
// run out. The clock keeps running while it's off, and there's no refund.
// p: the purchase; on: true to turn it back on. ctx: { aliases (every name
// the caller has gone by), now, purchases (every live purchase of the same
// item, for the shout-out limit) }.
// Returns { patch } to write, { same: true } when it's already that way (so
// asking twice is fine), or { error }.
export const OFFS_MAX = 50;
export function extraSwitchCheck(p, on, { aliases = [], now = Date.now(), purchases = [] } = {}) {
  if (!p || p.kind !== 'extra') return { error: 'That chat extra is gone.' };
  if (!aliases.includes(p.person)) return { error: 'That isn’t yours.' };
  if (p.status !== 'active') return { error: 'Team management took that one down.' };
  if (!(p.until > now)) return { error: 'It already ran out.' };
  if (on === !p.paused) return { same: true };
  if (!on) return { patch: { paused: true, pausedAt: now } };
  if (p.item === 'extra:banner' && purchases.filter((x) => extraOn(x, now)).length >= BANNERS_MAX)
    return { error: 'Today is full of shout-outs.', body: 'Try again in a few hours.' };
  const from = Number(p.pausedAt) || now;
  return { patch: { paused: false, pausedAt: null, offs: [...(p.offs || []), { from, to: now }].slice(-OFFS_MAX) } };
}
// What the market's Play button types in #arcade for a tournament (the game
// command reads it to play that tournament's seed).
export const playLine = (t) => `/${TOURNAMENT_GAMES[t.game]?.cmd || t.game} tournament ${t.id}`;

// ---------- tournaments ----------
// tournaments/{id}: { game, title, entry, pot, status: 'open'|'done',
//   opensAt, endsAt, players: { [name]: { joinedAt, best, at, voided? } },
//   review: { [game id]: { name, score, at, why } }, winners, by,
//   deleted?: true (3.2.7: off the lists, kept for the record) }
// The fun-games side plays them and saves each player's best; `better` says
// whether a high or a low score wins. The seed the games come from is in
// tournamentSecrets/{id} (server only), never on the doc the team reads.
// review: runs held for team management (too fast for a person, see
// funGames.reviewReason); they count only once cleared. voided: team
// management threw out that player's result ({ by, at }).
export const TOURNAMENT_GAMES = {
  tetris: { name: 'Tetris', better: 'high', unit: 'points', cmd: 'tetris' },
  minesweeper: { name: 'Minesweeper', better: 'low', unit: 'seconds', cmd: 'minesweep' },
};
// No limit on the entry since 3.2.7, other than the most anyone can hold
// (a googol, coins.js MAX_BALANCE).
export const ENTRY_MAX = MAX_BALANCE;
const HOUR = 3600000;

// The entry as team management types it: "50", "2.5k", "1,000", "7Sx",
// "2.5e40" or "googol" (amount.js, the same as the rest of the app). Returns
// { entry } (whole coins, 1 to rules.max: the ceiling of whoever sets it) or { error }.
export function readEntry(v, rules = RULES_V4) {
  const word = typeof v === 'number' ? v : joinAmount(v).replace(/\s+/g, '');
  if (word === '') return { error: 'How much is the entry?' };
  const r = readAmount(word);
  if (!r) return { error: 'Type the entry like 50, 2.5k or 1,000.' };
  if (r.over) return { error: OVER_GOOGOL };
  if (r.amount === undefined) return { error: amountTip(word) };
  if (!(r.amount >= 1)) return { error: 'The entry is at least 1 coin.' };
  if (r.amount > rules.max) return { error: overMax(rules) };
  return { entry: r.amount };
}

// A new tournament from team management's form, or { error }.
export function newTournament(form, { by, now = Date.now(), seed, rules = RULES_V4 }) {
  const g = TOURNAMENT_GAMES[form.game];
  if (!g) return { error: 'Pick a game.' };
  const read = readEntry(form.entry, rules);
  if (read.error) return read;
  const { entry } = read;
  const opensAt = Math.max(now, Number(form.opensAt) || now);
  const endsAt = Number(form.endsAt);
  if (!Number.isFinite(endsAt) || endsAt < opensAt + HOUR) return { error: 'It has to run at least an hour.' };
  if (endsAt > now + 14 * 24 * HOUR) return { error: 'Two weeks at most.' };
  return {
    game: form.game,
    title: text(form.title, 60) || `${g.name} tournament`,
    entry,
    pot: 0,
    // Not on the doc the team reads: the server moves it to tournamentSecrets.
    seed: String(seed),
    better: g.better,
    status: 'open',
    opensAt,
    endsAt,
    players: {},
    winners: [],
    by,
    at: now,
  };
}

// Joining: the player's name and the new pot, or { error }.
export function joinCheck(t, { me, aliases = [me], balance, now = Date.now() }) {
  if (!t || t.status !== 'open') return { error: 'That tournament is over.' };
  if (now >= t.endsAt) return { error: 'That tournament just ended.' };
  if (aliases.some((n) => t.players?.[n])) return { error: 'You’re already in.' };
  if (t.entry > balance) return { error: `The entry is ${coinsText(t.entry, balance)} coins. You have ${coinsText(balance, t.entry)}.` };
  return { pot: Number(potOf({ ...t, players: { ...t.players, [me]: {} } })), player: { joinedAt: now, best: null, at: null } };
}

// The pot, exactly (a BigInt): every player paid the same entry, so it's the
// entry times the players (voided ones too: their entry stays in). Past 2^53
// a running pot + entry in doubles would round; this never does. The doc's
// pot is this rounded to a double, for showing.
export const potOf = (t) => BigInt(Math.trunc(Number(t.entry) || 0)) * BigInt(Object.keys(t.players || {}).length);

// The largest double that's at most n (a positive BigInt).
function doubleAtMost(n) {
  const d = Number(n);
  if (BigInt(d) <= n) return d;
  const f = new Float64Array([d]);
  new BigUint64Array(f.buffer)[0] -= 1n;
  return f[0];
}
// Coin amounts (doubles, none below 1) that add up to exactly n: one below
// 2^53, or past it a big one and what its rounding left (a few at most). Each
// is a ledger line, so the wallet's exact sum (coins.js sumCoins) comes to n.
export function exactParts(n) {
  let left = BigInt(n);
  const out = [];
  while (left > 0n && out.length < 12) {
    const d = doubleAtMost(left);
    out.push(d);
    left -= BigInt(d);
  }
  return out;
}

// Who wins: the pot to the best score (ties split; a leftover coin goes to
// whoever got there first). Nobody scored: everyone gets the entry back.
// rename: players keep the name they joined with.
// A voided result doesn't count (the pot goes to the next best), and a voided
// player gets no refund.
export function payoutOf(t, rename = (n) => n) {
  const better = t.better || TOURNAMENT_GAMES[t.game]?.better || 'high';
  const players = Object.entries(t.players || {})
    .filter(([, p]) => !p.voided)
    .map(([name, p]) => ({ name: rename(name), ...p }));
  const scored = players.filter((p) => Number.isFinite(p.best));
  if (!scored.length) return { winners: [], pays: [], refunds: players.map((p) => ({ name: p.name, amount: t.entry })) };
  const best = better === 'low' ? Math.min(...scored.map((p) => p.best)) : Math.max(...scored.map((p) => p.best));
  const top = scored.filter((p) => p.best === best).sort((a, b) => (a.at || 0) - (b.at || 0));
  // Split exactly (BigInt), so a pot past 2^53 is paid to the coin: each
  // share is one ledger line, or a few that add up to it (parts).
  const pot = potOf(t);
  const k = BigInt(top.length);
  const each = pot / k;
  const extra = pot - each * k;
  return {
    winners: top.map((p) => p.name),
    best,
    pays: top
      .map((p, i) => {
        const share = each + (BigInt(i) < extra ? 1n : 0n);
        const parts = exactParts(share);
        return { name: p.name, amount: Number(share), ...(parts.length > 1 && { parts }) };
      })
      .filter((p) => p.amount > 0),
    refunds: [],
  };
}
// The ledger amounts for one payout: its parts, or the amount itself.
export const payParts = (p) => p.parts || [p.amount];
export const prizeLabel = (t) => `Tournament: ${t.title}`.slice(0, 80);

// Deleting a tournament (3.2.7, team management): only a cancelled or
// finished one (an open one is cancelled first, which refunds it). It's
// flagged deleted, never removed. { ok }, { same: true } if it already
// was, or { error }.
export function deleteCheck(t) {
  if (!t) return { error: 'That tournament is gone.' };
  if (t.deleted) return { same: true };
  if (t.status !== 'done') return { error: 'Cancel it first (everyone gets their entry back), or wait for it to pay out.' };
  return { ok: true };
}
// The tournaments the lists show: not deleted ones.
export const listedTournaments = (list = []) => list.filter((t) => !t.deleted);

// Prizes or entries back near the ceiling (coins.js MAX_BALANCE): each pays
// up to what keeps its person at a googol, counting what they already
// got from this list. have: { name: balance now }. Ones cut to 0 are left out.
// rulesOf(name): each person's coin rules (their own ceiling).
export function capPays(pays = [], have = {}, rulesOf = () => RULES_V4) {
  const left = { ...have };
  const out = [];
  for (const p of pays) {
    const amount = typeof left[p.name] === 'number' ? capWin(p.amount, left[p.name], rulesOf(p.name) || RULES_V4) : p.amount;
    if (typeof left[p.name] === 'number') left[p.name] += amount;
    // Cut: one line of what's left to a googol (its exact parts don't apply).
    if (amount > 0) out.push(amount < p.amount ? { name: p.name, amount, capped: true } : p);
  }
  return out;
}

// Results in order, best first (voided ones left out), and the voided names.
export function standings(t) {
  const low = (t.better || TOURNAMENT_GAMES[t.game]?.better) === 'low';
  const players = Object.entries(t.players || {}).map(([name, p]) => ({ name, ...p }));
  return {
    ranked: players
      .filter((p) => !p.voided && Number.isFinite(p.best))
      .sort((a, b) => (low ? a.best - b.best : b.best - a.best) || (a.at || 0) - (b.at || 0)),
    voided: players.filter((p) => p.voided),
  };
}
// Runs waiting for team management, oldest first.
export const pendingReview = (t) =>
  Object.entries(t.review || {})
    .map(([id, r]) => ({ id, ...r }))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
// The payout waits (up to REVIEW_WAIT after the end) while a run held for
// review would win or tie if it were cleared, so clearing it still matters.
export const REVIEW_WAIT = 48 * HOUR;
export function reviewHolds(t, now = Date.now()) {
  if (now > t.endsAt + REVIEW_WAIT) return false;
  const low = (t.better || TOURNAMENT_GAMES[t.game]?.better) === 'low';
  const top = standings(t).ranked[0]?.best;
  return pendingReview(t).some(
    (r) => !t.players?.[r.name]?.voided && Number.isFinite(r.score) && (top == null || (low ? r.score <= top : r.score >= top)),
  );
}
// Clearing a held run: the player's new best and when it was set (or null if
// it isn't better than what they have).
export function clearedBest(t, run) {
  const p = t.players?.[run.name];
  if (!p || p.voided || !Number.isFinite(run.score)) return null;
  const low = (t.better || TOURNAMENT_GAMES[t.game]?.better) === 'low';
  if (p.best != null && !(low ? run.score < p.best : run.score > p.best)) return null;
  return { best: run.score, at: run.at };
}
