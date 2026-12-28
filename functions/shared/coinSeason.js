// Coin seasons (the owner's reset): the pure part, shared by the server
// (functions/coinSeason.js) and demo mode. Nothing is deleted: a season is a
// start time and a starting balance (settings/coinSeason), and every balance
// counts only what came after (shared/coins.js wallet). The season that ends
// is saved as coinSeasons/{n}: everyone's final balance, rank and a few stats.
//
// Seasons are numbered from 1: before the first reset everyone is in Season 1
// (there is no settings/coinSeason yet), so the first reset saves Season 1
// and starts Season 2.

import { SEASON_START, cleanSeason, sumCoins } from './coins.js';

export const RESET_WORD = 'RESET';

// The season after `cur` (the settings/coinSeason doc, or nothing).
export function nextSeason(cur, { now, by, start = SEASON_START }) {
  const was = cleanSeason(cur);
  const ending = was ? was.n : 1;
  return {
    ending,
    doc: {
      n: ending + 1,
      from: now,
      start,
      by: String(by || ''),
      at: now,
      // What undo puts back (the season before, or none).
      prev: was ? { ...stripPrev(cur), prev: cur.prev || null } : null,
    },
  };
}
const stripPrev = (d) => ({ n: d.n, from: d.from, start: d.start ?? SEASON_START, by: d.by || '', at: d.at || d.from });

// What undo writes back to settings/coinSeason: the season before, or "none" ({ n: 0 }).
export function previousSeason(cur) {
  const p = cur?.prev;
  return p && cleanSeason(p) ? { ...p } : { n: 0, undoneAt: 0 };
}

// A bank doc at the reset that starts season n: its whole net is moved
// aside (pastNet[n]), and every bet still held for a game going on goes back
// to the season that ends (the reset ends those games with no payout, so
// nothing from the old season lands in the new one: endAtReset). The held
// lines say so. Done once per season.
export function bankAtReset(bank, n) {
  const key = String(n);
  if (bank?.pastNet && Object.prototype.hasOwnProperty.call(bank.pastNet, key)) return null;
  const held = sumCoins((bank?.recent || []).filter((x) => x.hold));
  // This week's casino board starts again too (old huge wins would top it
  // all week); what it had is kept for undo.
  return {
    ...bank,
    net: 0,
    recent: (bank?.recent || []).map(heldBack),
    pastNet: { ...(bank?.pastNet || {}), [key]: (bank?.net || 0) - held },
    week: null,
    pastWeek: { ...(bank?.pastWeek || {}), [key]: bank?.week || null },
  };
}
// A "Bet held: Mines 50 (playing)" line, closed by the reset.
function heldBack(x) {
  if (!x?.hold) return x;
  const { hold: _h, ...rest } = x;
  return { ...rest, label: String(x.label || '').replace(/^Bet held: (.+) (\d+) \(playing\)$/, '$1: ended by the coin reset, $2 back last season') };
}

// A live game's card at the reset (gameSecrets: everything going on): it
// ends with no payout, so a bet from the old season can't pay in the new one.
// cmd: the card's cmd. Gives back the card's update, or null (already over).
// Casino games show their bet back (it went back to the old season); arcade
// games and pet battles read "Canceled"; a tournament is called off.
export function endAtReset(cmd, n) {
  if (!cmd || !cmd.name) return null;
  if (cmd.name === 'tourney') {
    const g = cmd.game || {};
    // Over and paid (or called off) already: nothing to do.
    if (g.status === 'cancelled' || (g.status === 'done' && g.paid)) return null;
    return { 'cmd.status': 'cancelled', 'cmd.game.status': 'cancelled', 'cmd.game.how': 'season', 'cmd.game.pot': 0, 'cmd.game.season': n, pinned: false };
  }
  if (cmd.status === 'done') return null;
  // A casino game going on: its bet back.
  if (LIVE_CASINO.includes(cmd.name)) return { 'cmd.status': 'done', 'cmd.payout': Number(cmd.bet) || 0, 'cmd.net': 0, 'cmd.season': n };
  return { 'cmd.status': 'done', 'cmd.game.status': 'done', 'cmd.game.how': 'cancelled', 'cmd.game.winner': '', 'cmd.game.season': n };
}
const LIVE_CASINO = ['blackjack', 'crash', 'mines', 'highlow'];

// The Friday lottery at the reset: the tickets were bought with old-season
// coins, so the round starts over empty (same draw time); a new card is
// posted with the next ticket.
export function lotteryAtReset(lot, n) {
  if (!lot) return null;
  return { pot: 0, tickets: {}, drawAt: lot.drawAt || null, round: lot.round || 1, last: lot.last || null, open: null, resetSeason: n };
}

// Undo of season n: what was moved aside comes back.
export function bankAtUndo(bank, n) {
  const key = String(n);
  if (!bank?.pastNet || !Object.prototype.hasOwnProperty.call(bank.pastNet, key)) return null;
  const { [key]: moved, ...rest } = bank.pastNet;
  const { [key]: oldWeek = null, ...weeks } = bank.pastWeek || {};
  return { ...bank, net: (bank.net || 0) + (moved || 0), pastNet: rest, week: weekBack(bank.week, oldWeek), pastWeek: weeks };
}
// The week's board after an undo: the moved week comes back, added to what
// was played since if it's the same week.
function weekBack(now, old) {
  if (!old) return now || null;
  if (!now) return old;
  if (now.mon !== old.mon) return now.mon > old.mon ? now : old;
  return { mon: now.mon, net: (now.net || 0) + (old.net || 0), played: (now.played || 0) + (old.played || 0) };
}

// The hall of fame for the season that ends: rows { name, balance, earned,
// casino, played, best }, ranked by balance. Numbers past 1e15 are kept as
// they are (they're doubles), shown short in the app.
export function seasonSnapshot(rows, { n, from = null, to, by }) {
  const people = rows
    .filter((r) => r && r.name)
    .map((r) => ({
      name: r.name,
      balance: num(r.balance),
      earned: num(r.earned),
      casino: num(r.casino),
      played: Math.max(0, Math.floor(num(r.played))),
      best: num(r.best),
    }))
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name))
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const most = (k) => people.reduce((m, r) => (!m || r[k] > m[k] ? r : m), null);
  return {
    n,
    from,
    to,
    by: String(by || ''),
    people: people.slice(0, 200),
    stats: {
      people: people.length,
      richest: people[0] ? { name: people[0].name, balance: people[0].balance } : null,
      topEarner: most('earned') && most('earned').earned > 0 ? { name: most('earned').name, earned: most('earned').earned } : null,
      bestWin: most('best') && most('best').best > 0 ? { name: most('best').name, best: most('best').best } : null,
      mostPlayed: most('played') && most('played').played > 0 ? { name: most('played').name, played: most('played').played } : null,
    },
  };
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

// The reset's options, as the owner ticked them (the confirm step in the app).
export function resetOptions(d = {}) {
  return {
    confirmed: String(d.confirm || '').trim() === RESET_WORD,
    cancelLoans: d.cancelLoans !== false,
    clearExtras: d.clearExtras === true,
  };
}

// Launch 4.0 pressed when it's already on: what the owner reads.
export const alreadyOn = (n) => ({ note: { title: '4.0 is already on for everyone.', body: `This press changed nothing.${n >= 2 ? ` Coin season ${n} is on.` : ''}` } });

// A season that started this recently most likely came with the launch, so
// launching again (after turning 4.0 off) doesn't offer another one by default.
const FRESH_SEASON = 7 * 86400000;
export const freshSeason = (season, now = Date.now()) => !!season && season.n >= 2 && now - (season.from || 0) < FRESH_SEASON;
