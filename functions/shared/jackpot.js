// The daily jackpot in #arcade (4.0). An optional ticket (5 coins unless
// team management changes it in the coin settings, 1–100) for today's
// jackpot; up to 5 tickets a person a day (also in the coin settings). Every
// ticket goes into one pot, kept in jackpot/{day} (a team day, '2026-12-12').
// At 6 PM team time the server draws one winner, weighted by tickets, with
// secure randomness; the winner gets the whole pot (cut at their ceiling,
// like every casino win). A day is drawn once: jackpotDraws/{day} is created
// in the draw's transaction, and a draw that finds it does nothing. Only one
// person in it: their tickets go back, no winner. Nobody: nothing happens.
//
// Tickets are a bet held until the draw (casino.js holdEntry, "Bet held:
// Jackpot 10 (playing)"); the draw settles everyone's held line with their
// result through the server's payOut (arcade.js moneyLine / capMoney), so it
// counts on the weekly casino board and in each person's stats like any game.
//
// No Firebase in here: the server (functions/index.js play, functions/
// jackpot.js) and demo mode run the same rules.

import { JACKPOT_DEFAULTS, JACKPOT_LIMITS, jackpotSettings, nextMidnight, teamDay } from './coins.js';
import { zonedMs } from './matches.js';
import { parseAmount } from './amount.js';
import { coinsText } from './coinText.js';

export const GAME = 'jackpot';
export const ICON = '🎰';
export const LABEL = 'Jackpot';
// The Controls switch (src/controls.js): off hides it and the server refuses tickets.
export const FEATURE = 'jackpot';
export const OFF_NOTE = ['🎰 The daily jackpot is off right now.', ''];
// Defaults, limits and the cleaned settings: coins.js (settings/team.coins.jackpot).
export { JACKPOT_DEFAULTS, JACKPOT_LIMITS, jackpotSettings };
// The draw, every day, team time (one schedule, not a setting).
export const DRAW_TIME = '18:00';
export const DRAW_TEXT = '6 PM';
// The scheduler can start a moment early: a day this close to its draw time counts as due.
export const DRAW_EARLY_MS = 2 * 60000;

// When a day's draw is (ms).
export const drawAtOf = (day) => zonedMs(`${day}T${DRAW_TIME}`);
// The day a ticket bought at `now` is for: today until the draw, then tomorrow's.
export function jackpotDay(now) {
  const today = teamDay(now);
  return now < drawAtOf(today) ? today : teamDay(nextMidnight(today));
}
// The day before (for "yesterday's winner").
export const dayBefore = (day) => teamDay(zonedMs(`${day}T12:00`) - 86400000);
// Everyone's held tickets for a day share this id (bankAfter hold / settles).
export const holdId = (day) => `jackpot-${day}`;

// A day's pot doc, empty.
export const emptyPot = (day) => ({ day, drawAt: drawAtOf(day), pot: 0, tickets: {}, paid: {}, buys: 0 });

// Whole, positive ticket counts only (anything else in the doc counts as none).
const count = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);
// [[name, tickets]] for everyone with tickets in, sorted by name (so a draw
// only depends on the random number, not on the order the doc kept).
export function entriesOf(pot) {
  return Object.entries(pot?.tickets || {})
    .map(([name, n]) => [name, count(n)])
    .filter(([name, n]) => name && n > 0)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
export const peopleIn = (pot) => entriesOf(pot).length;
export const ticketsOf = (pot, name) => count(pot?.tickets?.[name]);
// What someone paid in today (what goes back to them on a refund).
export const paidBy = (pot, name) => count(pot?.paid?.[name]);

// The pot under everyone's current name (settings/names renames): a person
// renamed during the day has one entry, with both names' tickets and coins.
export function renamePot(pot, rename = (n) => n) {
  if (!pot) return pot;
  const tickets = {};
  const paid = {};
  for (const [name, n] of Object.entries(pot.tickets || {})) if (count(n)) tickets[rename(name)] = (tickets[rename(name)] || 0) + count(n);
  for (const [name, n] of Object.entries(pot.paid || {})) if (count(n)) paid[rename(name)] = (paid[rename(name)] || 0) + count(n);
  return { ...pot, tickets, paid };
}

// How many tickets a word asks for: '' is none (just a look), 'max' / 'all'
// is as many as you can still buy (and afford). null: not a ticket count.
export function ticketWord(word, { left, price, balance }) {
  const w = String(word ?? '')
    .trim()
    .toLowerCase();
  if (!w) return 0;
  // At least 1 when there's one left, so not having the coins says so.
  if (w === 'max' || w === 'all') return left > 0 ? Math.max(1, Math.min(left, Math.floor(balance / price))) : 0;
  const n = parseAmount(w, { positive: true });
  return n && Number.isSafeInteger(n) ? n : null;
}

// Buying tickets for `pot` (the day's doc, or emptyPot). cfg: jackpotSettings.
// Returns { error: [title, body] } or { n, cost, pot } (the doc to save, without `open`).
export function buy(pot, { me, word, cfg, balance, now = Date.now() }) {
  const { price, perDay } = jackpotSettings(cfg);
  const have = ticketsOf(pot, me);
  const left = Math.max(0, perDay - have);
  const n = ticketWord(word, { left, price, balance: Math.max(0, Number(balance) || 0) });
  const per = `Tickets are ${coinsText(price)} coins, up to ${perDay} a day.`;
  if (n === null || (n === 0 && left)) return { error: ['How many tickets?', `${per} Try: /jackpot 2`] };
  if (!left) return { error: ['You have all your tickets for today.', `That’s ${perDay} a day. The draw is at ${DRAW_TEXT}.`] };
  if (n > left) return { error: [`You can buy ${left} more today.`, `${per} You have ${have}.`] };
  const cost = n * price;
  if (!(cost <= balance)) return { error: [`That’s ${coinsText(cost, balance)} coins. You have ${coinsText(Math.max(0, Math.floor(Number(balance) || 0)), cost)}.`, per] };
  const tickets = { ...(pot.tickets || {}), [me]: have + n };
  const paid = { ...(pot.paid || {}), [me]: paidBy(pot, me) + cost };
  return {
    n,
    cost,
    pot: { day: pot.day, drawAt: pot.drawAt, pot: count(pot.pot) + cost, tickets, paid, buys: count(pot.buys) + 1, lastAt: now },
  };
}

// The draw's outcome. rng: secureRandom on the server.
//   { kind: 'none' }                                  nobody entered
//   { kind: 'refund', name, refund }                  one person: their coins back
//   { kind: 'win', winner, tickets, of, people, pot } the winner (weighted by tickets)
export function drawResult(pot, rng) {
  const entries = entriesOf(pot);
  const total = entries.reduce((t, [, n]) => t + n, 0);
  if (!entries.length || !(count(pot?.pot) > 0)) return { kind: 'none' };
  if (entries.length === 1) return { kind: 'refund', name: entries[0][0], refund: count(pot.pot) };
  const winner = pickWeighted(entries, rng());
  return { kind: 'win', winner, tickets: ticketsOf(pot, winner), of: total, people: entries.length, pot: count(pot.pot) };
}
// One name from [[name, weight]], for u in [0, 1): each wins weight / total of the time.
export function pickWeighted(entries, u) {
  const total = entries.reduce((t, [, n]) => t + n, 0);
  let r = Math.floor(Math.min(Math.max(Number(u) || 0, 0), 1 - Number.EPSILON) * total);
  for (const [name, n] of entries) if ((r -= n) < 0) return name;
  return entries[entries.length - 1][0];
}

// The coins the draw moves, for the server's payOut ([{ name, delta, entry }]):
// everyone's held tickets are settled. The winner gets the pot (their result is
// the pot minus what they paid); everyone else's result is what they paid, lost;
// a refund gives it back at 0.
export function drawMoney(pot, result) {
  const line = (label, shown) => ({ game: GAME, icon: ICON, label: `${LABEL}: ${label}`, shown });
  if (result.kind === 'refund') return [{ name: result.name, delta: result.refund, entry: line('tickets back (nobody else entered)', 0) }];
  if (result.kind !== 'win') return [];
  return entriesOf(pot).map(([name]) => {
    const paid = paidBy(pot, name);
    if (name === result.winner) return { name, delta: result.pot, entry: line(`won ${result.pot - paid}`, result.pot - paid) };
    return { name, delta: 0, entry: line(`lost ${paid}`, -paid) };
  });
}

// "today's", or "Friday's" for a day drawn late.
const whose = (day, now) => (teamDay(now) === day ? 'today’s' : `${new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}’s`);
// Trotbot's post in #arcade. won: what the winner was paid (less than the pot
// only when their ceiling cut it); cut: the end of the line for that.
export function drawText(day, result, { now = Date.now(), won, cut = '' } = {}) {
  if (result.kind === 'refund') return `🎰 Only ${result.name} entered ${whose(day, now)} jackpot, so their ${coinsText(result.refund)} coins went back.`;
  if (result.kind !== 'win') return '';
  return `🎰 ${result.winner} won ${whose(day, now)} jackpot: ${coinsText(won ?? result.pot)} coins!${cut}`;
}

// What a bare /jackpot says (just a look): the pot, your tickets, the draw.
export function lookNote(pot, me, cfg) {
  const { price, perDay } = jackpotSettings(cfg);
  const mine = ticketsOf(pot, me);
  const people = peopleIn(pot);
  return {
    title: `🎰 Today’s jackpot: ${coinsText(count(pot?.pot))} coins`,
    body: `${people ? `${people} ${people === 1 ? 'person' : 'people'} in. ` : ''}You have ${mine} of ${perDay} tickets. Tickets are ${coinsText(price)} coins; the draw is at ${DRAW_TEXT}.${mine < perDay ? ' Try: /jackpot 1' : ''}`,
  };
}
// For the Arcade's sheet (casino.js ticketLines): how many you have now, the
// draw, and how many more you can buy that day. r: buy()'s answer.
export const ticketOf = (r, me, cfg) => ({ n: r.n, mine: r.pot.tickets[me], drawAt: r.pot.drawAt, left: Math.max(0, jackpotSettings(cfg).perDay - r.pot.tickets[me]) });
// What buying says when the day's card is already in chat.
export function boughtNote(n, mine, pot, openConv, conv) {
  return {
    title: `🎰 Bought ${n} ticket${n > 1 ? 's' : ''}`,
    body: `You have ${mine} in. Pot: ${coinsText(pot)} coins.${openConv === conv ? ' Today’s jackpot card is higher up in this channel.' : ` Today’s jackpot card is in #${openConv}.`}`,
    ...(openConv !== conv && { go: openConv }),
  };
}

// The days whose draw is due at `now`: pot docs (as { id, ...data }) not
// drawn yet, with a draw time that has come (looked back a week, so a missed
// run is caught up the next day).
export const DUE_WINDOW_MS = 7 * 86400000;
export const isDue = (pot, now) => !!pot && !pot.drawn && Number(pot.drawAt) > 0 && Number(pot.drawAt) - DRAW_EARLY_MS <= now;
