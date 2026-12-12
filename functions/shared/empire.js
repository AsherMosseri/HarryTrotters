// Parts Empire (3.15): an original property-trading dice game for 2–4
// players in #arcade, on a loop of robotics-lab spaces. Roll, move your pet
// around the loop, buy spaces, collect rent from anyone who lands on yours,
// own a whole group to raise its rent and add upgrades, trade with the
// others. It ends after a fixed number of rounds (or when all but one are
// out), and the most net worth wins (cash + what your spaces and upgrades
// cost). The money in it is the game's own "bucks", never Jackson coins; the
// optional Jackson-coin bet works like the other games (held at the start,
// the winner takes the pot, a tie gives them back). Trotbot can fill seats
// (easy, medium or hard), never with a bet.
//
// Everything here is plain functions on plain data (Firestore-safe: no
// nested arrays, no undefined), run by the play function on the server and
// by demo mode. Dice come from the rng passed in (secure on the server).
// Team management can rename any space or group and rewrite the card texts
// (settings/partsEmpire, through the empireBoard function): cleanBoard checks
// what they send, and a game copies the names it starts with.

import { secureRandom } from './rng.js';

export const SIZE = 36;
export const START_CASH = 1500;
export const SPONSOR = 200; // passing Kickoff
export const JAIL = 9;
export const TO_JAIL = 27;
export const JAIL_FEE = 50;
export const ROUNDS = 12;
export const MAX_LEVEL = 4;
export const MAX_SEATS = 4;
// Rent with 0–4 upgrades, as a multiple of the space's base rent (a whole
// group with no upgrades doubles it).
export const MULT = [1, 5, 14, 30, 45];
export const SUPPLIER_RENT = 25; // doubles for each one more you own
export const SERVICE_TIMES = [0, 4, 10]; // × the dice, by how many you own
export const LEVELS = ['easy', 'medium', 'hard'];
export const BOT = 'Trotbot';
export const isBot = (name) => /^Trotbot( \d)?$/.test(String(name || ''));
export const BOT_NAMES = ['Trotbot', 'Trotbot 2', 'Trotbot 3'];
export const PIECES = ['🐶', '🐱', '🐰', '🦊', '🐼', '🐸', '🐵', '🐧'];

// Groups, cheapest first: name, icon, upgrade cost.
export const GROUPS = {
  bin: { name: 'Parts Bin', icon: '🔩', up: 50 },
  wire: { name: 'Wiring', icon: '🔌', up: 50 },
  shop: { name: 'Machine Shop', icon: '⚙️', up: 100 },
  fab: { name: 'Fab Lab', icon: '🖨️', up: 100 },
  code: { name: 'Code Corner', icon: '💻', up: 150 },
  field: { name: 'The Field', icon: '🟩', up: 150 },
  outreach: { name: 'Outreach', icon: '🤝', up: 200 },
  comp: { name: 'Competitions', icon: '🏆', up: 200 },
};
export const GROUP_KEYS = Object.keys(GROUPS);

// The loop, from Kickoff. k: go, jail, free, tojail, prop, supplier,
// service, tip (Mentor Tip card), fault (Field Fault card), fee.
const P = (g, name, price, rent) => ({ k: 'prop', g, name, price, rent });
export const SPACES = [
  { k: 'go', name: 'Kickoff', icon: '🏁' },
  P('bin', 'Zip Tie Drawer', 60, 4),
  { k: 'tip', name: 'Mentor Tip', icon: '💡' },
  P('bin', 'Bolt Box', 60, 6),
  { k: 'fee', name: 'Registration Fee', icon: '💸', fee: 100 },
  { k: 'supplier', name: 'Parts Warehouse', icon: '📦', price: 200 },
  P('wire', 'Wire Spool', 100, 6),
  P('wire', 'Crimp Station', 100, 6),
  P('wire', 'Battery Shelf', 120, 8),
  { k: 'jail', name: 'Robot Inspection', icon: '🔧' },
  P('shop', 'Drill Press', 140, 10),
  { k: 'service', name: 'Charging Station', icon: '⚡', price: 150 },
  P('shop', 'Band Saw', 140, 10),
  P('shop', 'Lathe Corner', 160, 12),
  { k: 'fault', name: 'Field Fault', icon: '🤖' },
  P('fab', '3D Printer', 180, 14),
  P('fab', 'Filament Wall', 180, 14),
  P('fab', 'Laser Cutter', 200, 16),
  { k: 'free', name: 'Pit Area', icon: '🍕' },
  P('code', 'Laptop Desk', 220, 18),
  { k: 'tip', name: 'Mentor Tip', icon: '💡' },
  P('code', 'Driver Station', 220, 18),
  P('code', 'Vision Camera', 240, 20),
  { k: 'supplier', name: 'Shipping Dock', icon: '📦', price: 200 },
  P('field', 'Practice Field', 260, 22),
  P('field', 'Field Tiles', 260, 22),
  P('field', 'Game Elements', 280, 24),
  { k: 'tojail', name: 'Disqualified!', icon: '🚫' },
  P('outreach', 'Sponsor Booth', 300, 26),
  P('outreach', 'Demo Day', 300, 26),
  { k: 'service', name: 'Wi-Fi Router', icon: '⚡', price: 150 },
  P('outreach', 'Team Store', 320, 28),
  { k: 'fee', name: 'Broken Part Repair', icon: '💸', fee: 75 },
  P('comp', 'League Meet', 350, 35),
  P('comp', 'State Championship', 350, 35),
  P('comp', 'Worlds Stage', 400, 50),
];
export const BUYABLE = SPACES.map((s, i) => (s.price ? i : -1)).filter((i) => i >= 0);
export const ICON_OF = (s) => s.icon || GROUPS[s.g]?.icon || '';

// The cards. Effects stay as they are; team management can reword the text.
// t: cash (n: + collect / − pay), to (i: move there, collecting the sponsor
// check if you pass Kickoff), by (n spaces, back if negative), jail, pass
// (an Inspection Pass to keep), each (n: collect from each player, or pay
// each if negative), repairs (n per upgrade you own), supplier (to the next
// 📦 supplier).
export const TIP_CARDS = [
  { t: 'cash', n: 100, text: 'Your mentor finds a box of spare servos in the closet. Collect 100.' },
  { t: 'cash', n: 50, text: 'Code review caught a bug before it reached the field. Collect 50.' },
  { t: 'to', i: 0, text: 'Back to 🏁 Kickoff for a fresh start. Collect your sponsor check.' },
  { t: 'cash', n: 150, text: 'A local machine shop sponsors your team! Collect 150.' },
  { t: 'each', n: 20, text: 'You explained gear ratios to everyone. Each player pays you 20 for the lesson.' },
  { t: 'cash', n: 75, text: 'Your engineering notebook wins a judges’ award. Collect 75.' },
  { t: 'pass', text: 'Measure twice, cut once. Keep this Inspection Pass for a free way out of Robot Inspection.' },
  { t: 'to', i: 24, text: 'Carpool to the Practice Field. Collect 200 if you pass Kickoff.' },
  { t: 'cash', n: 25, text: 'Leftover pizza from the build session. Sell the slices for 25.' },
  { t: 'cash', n: 200, text: 'The grant came through! Collect 200.' },
  { t: 'supplier', text: 'Big sale on motors: go to the next 📦 supplier.' },
  { t: 'cash', n: 60, text: 'Your CAD model fits on the first try. Collect 60.' },
  { t: 'by', n: -3, text: 'You forgot the hex keys. Go back 3 spaces.' },
  { t: 'cash', n: -50, text: 'New team shirts! They look great. Pay 50.' },
  { t: 'cash', n: 40, text: 'A parent drops off a stash of filament. Collect 40.' },
  { t: 'to', i: 19, text: 'Time to write code: go to the Laptop Desk. Collect 200 if you pass Kickoff.' },
];
export const FAULT_CARDS = [
  { t: 'jail', text: 'Your robot drives right off the field. Go to 🔧 Robot Inspection.' },
  { t: 'cash', n: -50, text: 'Nobody charged the battery. Pay 50.' },
  { t: 'cash', n: -75, text: 'A wire came loose mid-match. Pay 75 to fix it.' },
  { t: 'cash', n: -40, text: 'Muddy shoes on the field tiles. Pay 40 for cleaning.' },
  { t: 'repairs', n: 25, text: 'The drivetrain needs repairs. Pay 25 for each upgrade you own.' },
  { t: 'by', n: -2, text: 'The code was on the wrong branch. Go back 2 spaces.' },
  { t: 'cash', n: -15, text: 'A hex key vanished into the carpet. Pay 15 for a new one.' },
  { t: 'to', i: 23, text: 'Shipping delay! Go to the 📦 Shipping Dock. Collect 200 if you pass Kickoff.' },
  { t: 'cash', n: -100, text: 'Over the weight limit. Pay 100 for lighter parts.' },
  { t: 'each', n: -20, text: 'A loose bumper delays the match. Pay each player 20 in apology snacks.' },
  { t: 'cash', n: -30, text: 'The laptop needs an update right before the match. Pay 30.' },
  { t: 'cash', n: -10, text: 'Zip ties everywhere! Pay 10 for more.' },
  { t: 'cash', n: 50, text: 'Surprise: the motor works after all. Collect 50.' },
  { t: 'cash', n: 30, text: 'You find a spare battery in your backpack. Collect 30.' },
  { t: 'pass', text: 'An Inspection Pass was hiding in the toolbox. Keep it for a free way out of Robot Inspection.' },
  { t: 'to', i: 29, text: 'The robot tips over at Demo Day. Go to Demo Day. Collect 200 if you pass Kickoff.' },
];

// ---------- the board's names (settings/partsEmpire) ----------

export const NAME_MAX = 30;
export const CARD_MAX = 160;
export const DEFAULT_BOARD = {
  spaces: SPACES.map((s) => s.name),
  groups: Object.fromEntries(GROUP_KEYS.map((g) => [g, GROUPS[g].name])),
  tip: TIP_CARDS.map((c) => c.text),
  fault: FAULT_CARDS.map((c) => c.text),
};
const tidy = (v) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
// What team management sent, checked: { board } or { error }. Every name 1–30
// characters, every card 1–160 (emoji welcome); counts must match.
export function cleanBoard(input) {
  const b = input && typeof input === 'object' ? input : {};
  const spaces = Array.isArray(b.spaces) ? b.spaces : [];
  const tip = Array.isArray(b.tip) ? b.tip : [];
  const fault = Array.isArray(b.fault) ? b.fault : [];
  const groups = b.groups && typeof b.groups === 'object' && !Array.isArray(b.groups) ? b.groups : {};
  if (spaces.length !== SIZE) return { error: `The board needs all ${SIZE} spaces.` };
  if (tip.length !== TIP_CARDS.length || fault.length !== FAULT_CARDS.length) return { error: 'Every card needs its words.' };
  const out = { spaces: [], groups: {}, tip: [], fault: [] };
  const len = (s) => [...s].length;
  for (let i = 0; i < SIZE; i++) {
    const s = tidy(spaces[i]);
    if (!s) return { error: `Space ${i + 1} needs a name.` };
    if (len(s) > NAME_MAX) return { error: `“${s.slice(0, 20)}…” is too long. Names are up to ${NAME_MAX} characters.` };
    out.spaces.push(s);
  }
  for (const g of GROUP_KEYS) {
    const s = tidy(groups[g]);
    if (!s) return { error: `The ${GROUPS[g].name} group needs a name.` };
    if (len(s) > NAME_MAX) return { error: `“${s.slice(0, 20)}…” is too long. Names are up to ${NAME_MAX} characters.` };
    out.groups[g] = s;
  }
  for (const [deck, list, label] of [
    ['tip', tip, 'Mentor Tip'],
    ['fault', fault, 'Field Fault'],
  ])
    for (let i = 0; i < list.length; i++) {
      const s = tidy(list[i]);
      if (!s) return { error: `${label} card ${i + 1} needs words.` };
      if (len(s) > CARD_MAX) return { error: `${label} card ${i + 1} is too long. Cards are up to ${CARD_MAX} characters.` };
      out[deck].push(s);
    }
  return { board: out };
}
// The board a new game uses: the saved one when it's good, else the default.
export function boardOf(saved) {
  if (!saved) return DEFAULT_BOARD;
  const c = cleanBoard(saved);
  return c.board || DEFAULT_BOARD;
}

// ---------- the game ----------

// A new game: seats [{ name, level? }], in turn order. names: the board's
// names now (boardOf). Returns the state.
export function init(seats, { rounds = ROUNDS, names = DEFAULT_BOARD, rng = secureRandom } = {}) {
  const pieces = [...PIECES];
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  return {
    players: seats.map((s, i) => ({ name: s.name, piece: s.piece || pieces[i], cash: START_CASH, pos: 0, jail: 0, out: false, passes: 0, idle: 0, ...(s.level && { level: s.level }) })),
    own: Array(SIZE).fill(-1),
    lvl: Array(SIZE).fill(0),
    turn: 0,
    round: 1,
    rounds,
    phase: 'roll',
    dbl: 0,
    again: false,
    dice: [0, 0],
    log: [],
    trade: null,
    names: { spaces: [...names.spaces], groups: { ...names.groups } },
  };
}

const copy = (st) => ({
  ...st,
  players: st.players.map((p) => ({ ...p })),
  own: [...st.own],
  lvl: [...st.lvl],
  dice: [...st.dice],
  log: [...st.log],
  trade: st.trade ? { ...st.trade, give: [...st.trade.give], get: [...st.trade.get] } : null,
});
export const nameOf = (st, i) => st.names?.spaces?.[i] || SPACES[i].name;
export const groupName = (st, g) => st.names?.groups?.[g] || GROUPS[g].name;
const first = (n) => (isBot(n) ? n : String(n).split(' ')[0]);
const say = (st, line) => {
  st.log = [...st.log, line].slice(-10);
};
export const active = (st) => st.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
export const groupSpaces = (g) => SPACES.map((s, i) => (s.g === g ? i : -1)).filter((i) => i >= 0);
export const ownsGroup = (st, g, who) => groupSpaces(g).every((i) => st.own[i] === who);
const countOwned = (st, k, who) => SPACES.reduce((n, s, i) => n + (s.k === k && st.own[i] === who ? 1 : 0), 0);
export function rentOf(st, i, roll = 7) {
  const s = SPACES[i];
  const o = st.own[i];
  if (o < 0 || st.players[o]?.out) return 0;
  if (s.k === 'prop') return st.lvl[i] ? s.rent * MULT[st.lvl[i]] : ownsGroup(st, s.g, o) ? s.rent * 2 : s.rent;
  if (s.k === 'supplier') return SUPPLIER_RENT * 2 ** (countOwned(st, 'supplier', o) - 1);
  if (s.k === 'service') return roll * SERVICE_TIMES[countOwned(st, 'service', o)];
  return 0;
}
export const upCost = (i) => GROUPS[SPACES[i].g]?.up || 0;
// What someone has: cash, plus what their spaces and upgrades cost.
export function worth(st, who) {
  const p = st.players[who];
  if (!p || p.out) return 0;
  let w = p.cash;
  for (const i of BUYABLE) if (st.own[i] === who) w += SPACES[i].price + st.lvl[i] * upCost(i);
  return w;
}
// A group with any upgrade can't be traded or sold space by space.
const groupBuilt = (st, g) => !!g && groupSpaces(g).some((i) => st.lvl[i] > 0);

// Paying: short of cash, upgrades then spaces go back to the bank at half
// what they cost until it's covered; still short, they're out (what's left
// goes to whoever they owed, and their spaces go back to the bank).
function raise(st, who, need) {
  const p = st.players[who];
  while (p.cash < need) {
    const built = BUYABLE.filter((i) => st.own[i] === who && st.lvl[i] > 0).sort((a, b) => st.lvl[b] - st.lvl[a] || upCost(a) - upCost(b));
    if (built.length) {
      const i = built[0];
      st.lvl[i]--;
      p.cash += Math.floor(upCost(i) / 2);
      continue;
    }
    const owned = BUYABLE.filter((i) => st.own[i] === who).sort((a, b) => SPACES[a].price - SPACES[b].price);
    if (!owned.length) return;
    const i = owned[0];
    st.own[i] = -1;
    p.cash += Math.floor(SPACES[i].price / 2);
    say(st, `${first(p.name)} sold ${nameOf(st, i)} to pay.`);
  }
}
function pay(st, who, amount, to = -1) {
  const p = st.players[who];
  if (amount <= 0) return true;
  if (p.cash < amount) raise(st, who, amount);
  if (p.cash >= amount) {
    p.cash -= amount;
    if (to >= 0) st.players[to].cash += amount;
    return true;
  }
  if (to >= 0) st.players[to].cash += p.cash;
  p.cash = 0;
  p.out = true;
  for (const i of BUYABLE)
    if (st.own[i] === who) {
      st.own[i] = -1;
      st.lvl[i] = 0;
    }
  if (st.trade && (st.trade.from === who || st.trade.to === who)) st.trade = null;
  say(st, `${first(p.name)} is out of bucks and out of the game.`);
  return false;
}

function goJail(st, who) {
  const p = st.players[who];
  p.pos = JAIL;
  p.jail = 1;
  st.again = false;
  st.dbl = 0;
  say(st, `${first(p.name)} goes to ${nameOf(st, JAIL)}.`);
}
// Moving forward (collecting the sponsor check past Kickoff) or back.
function moveTo(st, who, to, forward = true) {
  const p = st.players[who];
  if (forward && to < p.pos) {
    p.cash += SPONSOR;
    say(st, `${first(p.name)} passes ${nameOf(st, 0)}: +${SPONSOR}.`);
  }
  p.pos = to;
}
// Where you landed: rent, fees, cards, or a space to buy (phase 'buy').
function land(st, who, roll, depth = 0) {
  const p = st.players[who];
  const i = p.pos;
  const s = SPACES[i];
  if (s.k === 'tojail') return goJail(st, who);
  if (s.k === 'fee') {
    say(st, `${first(p.name)} pays the ${nameOf(st, i)}: ${s.fee}.`);
    return pay(st, who, s.fee);
  }
  if (s.k === 'tip' || s.k === 'fault') return drawCard(st, who, s.k, roll, depth);
  if (s.price) {
    const o = st.own[i];
    if (o < 0) {
      if (p.cash >= s.price) st.phase = 'buy';
      return;
    }
    if (o === who) return;
    const rent = rentOf(st, i, roll);
    if (!rent) return;
    say(st, `${first(p.name)} pays ${first(st.players[o].name)} ${rent} for ${nameOf(st, i)}.`);
    return pay(st, who, rent, o);
  }
}
function drawCard(st, who, deck, roll, depth) {
  const list = deck === 'tip' ? TIP_CARDS : FAULT_CARDS;
  const k = Math.floor(st._rng() * list.length);
  const c = list[k];
  st.card = { deck, k, who };
  const p = st.players[who];
  say(st, `${deck === 'tip' ? '💡' : '🤖'} ${first(p.name)}: ${st._texts?.[deck]?.[k] || c.text}`);
  if (c.t === 'cash') return c.n > 0 ? (p.cash += c.n) : pay(st, who, -c.n);
  if (c.t === 'pass') return (p.passes = (p.passes || 0) + 1);
  if (c.t === 'jail') return goJail(st, who);
  if (c.t === 'repairs') {
    const ups = BUYABLE.reduce((n, i) => n + (st.own[i] === who ? st.lvl[i] : 0), 0);
    return pay(st, who, ups * c.n);
  }
  if (c.t === 'each') {
    for (const j of active(st)) {
      if (j === who) continue;
      if (c.n > 0) pay(st, j, c.n, who);
      else if (!st.players[who].out) pay(st, who, -c.n, j);
    }
    return;
  }
  if (depth > 1) return;
  if (c.t === 'to') moveTo(st, who, c.i, true);
  if (c.t === 'by') moveTo(st, who, (p.pos + c.n + SIZE) % SIZE, c.n > 0);
  if (c.t === 'supplier') {
    let j = p.pos;
    do j = (j + 1) % SIZE;
    while (SPACES[j].k !== 'supplier');
    moveTo(st, who, j, true);
  }
  return land(st, who, roll, depth + 1);
}

// After a turn's roll is settled: roll again on doubles, else end the turn.
function settled(st) {
  if (st.phase === 'buy') return;
  const p = st.players[st.turn];
  st.phase = p.out ? 'end' : st.again ? 'roll' : 'end';
  if (p.out) nextTurn(st);
}
function nextTurn(st) {
  const live = active(st);
  st.trade = null;
  st.dbl = 0;
  st.again = false;
  if (live.length <= 1) return finish(st, 'last');
  const cur = st.turn;
  let j = cur;
  do j = (j + 1) % st.players.length;
  while (st.players[j].out);
  if (j <= cur) st.round++;
  if (st.round > st.rounds) return finish(st, 'rounds');
  st.turn = j;
  st.phase = 'roll';
}
// The end: most net worth wins (a tie at the top is a draw).
function finish(st, how) {
  const live = active(st);
  const scores = st.players.map((p, i) => (p.out ? -1 : worth(st, i)));
  const best = Math.max(...scores);
  const top = live.filter((i) => scores[i] === best);
  st.over = { how, winner: top.length === 1 ? top[0] : -1, worth: scores };
  st.phase = 'over';
  st.trade = null;
}
export const ranking = (st) =>
  st.players
    .map((p, i) => ({ i, name: p.name, worth: worth(st, i), out: p.out }))
    .sort((a, b) => (a.out !== b.out ? (a.out ? 1 : -1) : b.worth - a.worth));

// The moves a seat can make right now (for the app's buttons and the bot).
export function canBuild(st, who, i) {
  const s = SPACES[i];
  if (s?.k !== 'prop' || st.own[i] !== who || st.lvl[i] >= MAX_LEVEL || !ownsGroup(st, s.g, who)) return false;
  // Evenly: no space in the group more than one upgrade ahead.
  const lv = groupSpaces(s.g).map((j) => st.lvl[j]);
  return st.lvl[i] <= Math.min(...lv) && st.players[who].cash >= upCost(i);
}
export const canSell = (st, who, i) =>
  SPACES[i]?.price > 0 &&
  st.own[i] === who &&
  (st.lvl[i] > 0 ? st.lvl[i] >= Math.max(...groupSpaces(SPACES[i].g).map((j) => st.lvl[j])) : !groupBuilt(st, SPACES[i].g));
const tradeable = (st, who, i) => SPACES[i]?.price > 0 && st.own[i] === who && !groupBuilt(st, SPACES[i].g);

// One move by seat `who` (an index). move: roll, pay, pass, buy, skip, end,
// up:<space>, sell:<space>, offer:<seat>:<give,…>:<get,…>:<cash>, accept,
// decline, cancel, resign. Returns { error } or { state } (state.over when
// it ended: { how, winner (seat or -1), worth }). rng: dice and cards.
export function apply(st0, who, move, { rng = secureRandom, texts = null } = {}) {
  if (st0.phase === 'over') return { error: 'The game is over.' };
  const st = copy(st0);
  Object.defineProperty(st, '_rng', { value: rng, enumerable: false });
  Object.defineProperty(st, '_texts', { value: texts, enumerable: false });
  delete st.card;
  const p = st.players[who];
  if (!p || p.out) return { error: 'You’re not in this game.' };
  const m = String(move || '');
  const mine = st.turn === who;
  const done = () => {
    const out = { ...st };
    return { state: out };
  };
  if (m === 'resign') {
    say(st, `${first(p.name)} resigns.`);
    p.out = true;
    for (const i of BUYABLE)
      if (st.own[i] === who) {
        st.own[i] = -1;
        st.lvl[i] = 0;
      }
    if (st.trade && (st.trade.from === who || st.trade.to === who)) st.trade = null;
    if (active(st).length <= 1) finish(st, 'last');
    else if (mine) nextTurn(st);
    return done();
  }
  // Answering a trade (any time it's offered to you).
  if (m === 'accept' || m === 'decline') {
    const t = st.trade;
    if (!t || t.to !== who) return { error: 'There’s no trade for you to answer.' };
    st.trade = null;
    if (m === 'decline') {
      say(st, `${first(p.name)} said no to ${first(st.players[t.from].name)}’s trade.`);
      return done();
    }
    const err = tradeError(st, t);
    if (err) return { error: err };
    for (const i of t.give) st.own[i] = t.to;
    for (const i of t.get) st.own[i] = t.from;
    st.players[t.from].cash -= t.cash;
    st.players[t.to].cash += t.cash;
    say(st, `${first(st.players[t.from].name)} and ${first(p.name)} traded.`);
    return done();
  }
  if (!mine) return { error: `It’s ${first(st.players[st.turn].name)}’s turn.` };
  if (m === 'cancel') {
    if (!st.trade) return { error: 'There’s no trade to take back.' };
    st.trade = null;
    return done();
  }
  if (m.startsWith('offer:')) {
    if (st.phase === 'buy') return { error: 'Buy it or skip it first.' };
    if (st.trade) return { error: 'You already have a trade waiting.' };
    const [, toS, giveS, getS, cashS] = m.split(':');
    const to = Number(toS);
    const list = (s) => (s ? s.split(',').map(Number) : []);
    const t = { from: who, to, give: list(giveS), get: list(getS), cash: Number(cashS || 0) };
    if (!Number.isInteger(t.cash) || Math.abs(t.cash) > 100000) return { error: 'That’s not an amount.' };
    if ([...t.give, ...t.get].some((i) => !Number.isInteger(i))) return { error: 'Pick spaces to trade.' };
    if (new Set(t.give).size !== t.give.length || new Set(t.get).size !== t.get.length) return { error: 'Each space once.' };
    const err = tradeError(st, t);
    if (err) return { error: err };
    st.trade = t;
    say(st, `${first(p.name)} offers ${first(st.players[to].name)} a trade.`);
    return done();
  }
  if (m.startsWith('up:') || m.startsWith('sell:')) {
    if (st.phase === 'buy') return { error: 'Buy it or skip it first.' };
    const i = Number(m.split(':')[1]);
    if (!Number.isInteger(i) || i < 0 || i >= SIZE) return { error: 'Which space?' };
    if (m.startsWith('up:')) {
      if (SPACES[i].k !== 'prop' || st.own[i] !== who) return { error: 'You can only upgrade your own workshop spaces.' };
      if (!ownsGroup(st, SPACES[i].g, who)) return { error: `Own the whole ${groupName(st, SPACES[i].g)} group first.` };
      if (st.lvl[i] >= MAX_LEVEL) return { error: 'That one is fully upgraded.' };
      if (!canBuild(st, who, i)) return { error: p.cash < upCost(i) ? `An upgrade costs ${upCost(i)}.` : 'Upgrade the others in the group first.' };
      p.cash -= upCost(i);
      st.lvl[i]++;
      say(st, `${first(p.name)} upgrades ${nameOf(st, i)} (${st.lvl[i]}).`);
      return done();
    }
    if (!canSell(st, who, i)) return { error: st.own[i] !== who ? 'That’s not yours.' : 'Sell the group’s upgrades first, from the most built.' };
    if (st.lvl[i] > 0) {
      st.lvl[i]--;
      p.cash += Math.floor(upCost(i) / 2);
      say(st, `${first(p.name)} sells an upgrade on ${nameOf(st, i)}.`);
    } else {
      st.own[i] = -1;
      p.cash += Math.floor(SPACES[i].price / 2);
      say(st, `${first(p.name)} sells ${nameOf(st, i)} back for ${Math.floor(SPACES[i].price / 2)}.`);
      if (st.trade && [...st.trade.give, ...st.trade.get].includes(i)) st.trade = null;
    }
    return done();
  }
  if (m === 'pay' || m === 'pass') {
    if (st.phase !== 'roll' || !p.jail) return { error: 'You’re not in Robot Inspection.' };
    if (m === 'pass') {
      if (!p.passes) return { error: 'You don’t have an Inspection Pass.' };
      p.passes--;
      say(st, `${first(p.name)} uses an Inspection Pass.`);
    } else {
      if (p.cash < JAIL_FEE) return { error: `It costs ${JAIL_FEE} to be re-inspected.` };
      p.cash -= JAIL_FEE;
      say(st, `${first(p.name)} pays ${JAIL_FEE} to be re-inspected.`);
    }
    p.jail = 0;
    return done();
  }
  if (m === 'roll') {
    if (st.phase !== 'roll') return { error: st.phase === 'buy' ? 'Buy it or skip it first.' : 'End your turn.' };
    const a = 1 + Math.floor(rng() * 6);
    const b = 1 + Math.floor(rng() * 6);
    st.dice = [a, b];
    const doubles = a === b;
    if (p.jail) {
      if (doubles) {
        p.jail = 0;
        say(st, `${first(p.name)} rolls doubles (${a}, ${b}) and passes inspection.`);
      } else if (p.jail >= 3) {
        p.jail = 0;
        say(st, `${first(p.name)} rolls ${a}, ${b}: third try, pays ${JAIL_FEE}.`);
        if (!pay(st, who, JAIL_FEE)) {
          settled(st);
          return done();
        }
      } else {
        p.jail++;
        say(st, `${first(p.name)} rolls ${a}, ${b}: still in inspection.`);
        st.phase = 'end';
        return done();
      }
      st.again = false;
    } else {
      st.dbl = doubles ? st.dbl + 1 : 0;
      st.again = doubles;
      if (st.dbl >= 3) {
        say(st, `${first(p.name)} rolls a third doubles: too fast!`);
        goJail(st, who);
        st.phase = 'end';
        return done();
      }
    }
    moveTo(st, who, (p.pos + a + b) % SIZE, true);
    say(st, `${first(p.name)} rolls ${a} + ${b} to ${nameOf(st, p.pos)}.`);
    st.phase = 'moved';
    land(st, who, a + b);
    if (st.phase === 'moved') st.phase = 'x';
    settled(st);
    return done();
  }
  if (m === 'buy' || m === 'skip') {
    if (st.phase !== 'buy') return { error: 'There’s nothing to buy.' };
    const i = p.pos;
    if (m === 'buy') {
      if (p.cash < SPACES[i].price) return { error: `It costs ${SPACES[i].price}.` };
      p.cash -= SPACES[i].price;
      st.own[i] = who;
      say(st, `${first(p.name)} buys ${nameOf(st, i)} for ${SPACES[i].price}.`);
    }
    st.phase = 'x';
    settled(st);
    return done();
  }
  if (m === 'end') {
    if (st.phase === 'roll') return { error: st.again ? 'Doubles: roll again.' : 'Roll first.' };
    if (st.phase === 'buy') return { error: 'Buy it or skip it first.' };
    nextTurn(st);
    return done();
  }
  return { error: 'Pick a move.' };
}
function tradeError(st, t) {
  const to = st.players[t.to];
  if (!to || to.out || t.to === t.from) return 'Trade with someone still playing.';
  if (!t.give.length && !t.get.length) return 'Put a space in the trade.';
  if (t.give.some((i) => !tradeable(st, t.from, i))) return 'You can only give your own spaces (with no upgrades in their group).';
  if (t.get.some((i) => !tradeable(st, t.to, i))) return 'You can only ask for their spaces (with no upgrades in their group).';
  if (t.cash > 0 && st.players[t.from].cash < t.cash) return 'You don’t have that many bucks.';
  if (t.cash < 0 && to.cash < -t.cash) return `${first(to.name)} doesn’t have that many bucks.`;
  return '';
}

// ---------- Trotbot ----------

// How much a seat values owning a set of spaces (completing groups counts extra).
function valueFor(st, who, gain = [], lose = []) {
  const own = [...st.own];
  for (const i of lose) own[i] = -2;
  for (const i of gain) own[i] = who;
  let v = 0;
  for (const i of BUYABLE) if (own[i] === who) v += SPACES[i].price;
  for (const g of GROUP_KEYS) {
    const sp = groupSpaces(g);
    const mineN = sp.filter((i) => own[i] === who).length;
    if (mineN === sp.length) v += sp.reduce((t, i) => t + SPACES[i].price, 0);
    else if (mineN === sp.length - 1) v += 40;
  }
  return v;
}
// Trotbot's answer to a trade offered to it.
export function botTakes(st, t, level = 'medium') {
  const me = t.to;
  const before = valueFor(st, me);
  const after = valueFor(st, me, t.give, t.get) + t.cash;
  const edge = level === 'easy' ? 0 : level === 'hard' ? 80 : 30;
  // Never hand someone a whole group for nothing much.
  const them = t.from;
  const theyComplete = GROUP_KEYS.some((g) => !ownsGroup(st, g, them) && groupSpaces(g).every((i) => st.own[i] === them || t.get.includes(i)));
  return after - before > edge + (theyComplete && level !== 'easy' ? 200 : 0);
}
// Trotbot's next move on its turn.
export function bot(st, who, level = 'medium', rng = secureRandom) {
  const p = st.players[who];
  const reserve = level === 'easy' ? 400 : level === 'hard' ? 120 : 250;
  if (st.phase === 'buy') {
    const s = SPACES[p.pos];
    const left = p.cash - s.price;
    if (level === 'easy') return rng() < 0.6 && left >= 100 ? 'buy' : 'skip';
    const completes = s.g && groupSpaces(s.g).every((i) => i === p.pos || st.own[i] === who);
    return left >= (level === 'hard' ? 40 : 120) || (completes && left >= 0) ? 'buy' : 'skip';
  }
  if (st.phase === 'roll' && p.jail) {
    if (p.passes) return 'pass';
    // Early on, getting out to buy is worth it; later, inspection is a safe spot.
    const early = st.round <= Math.ceil(st.rounds / 2);
    if (level !== 'easy' && early && p.cash >= JAIL_FEE + reserve) return 'pay';
    return 'roll';
  }
  if (level !== 'easy') {
    const builds = BUYABLE.filter((i) => canBuild(st, who, i) && p.cash - upCost(i) >= reserve).sort((a, b) => SPACES[b].rent - SPACES[a].rent);
    if (builds.length) return `up:${builds[0]}`;
  }
  return st.phase === 'roll' ? 'roll' : 'end';
}

export const RULES =
  'Roll and move your pet around the lab. Buy the spaces you land on; anyone landing on yours pays rent. Own a whole group to double its rent and add upgrades. Pass Kickoff for a 200 sponsor check. Most net worth after the last round wins.';
