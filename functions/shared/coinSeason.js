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

// A bank doc at the reset that starts season n: its net is moved aside
// (pastNet[n]) except bets still held for games going on, which stay (the
// game's result settles them in the new season). Done once per season.
export function bankAtReset(bank, n) {
  const key = String(n);
  if (bank?.pastNet && Object.prototype.hasOwnProperty.call(bank.pastNet, key)) return null;
  const held = sumCoins((bank?.recent || []).filter((x) => x.hold));
  // This week's casino board starts again too (old huge wins would top it
  // all week); what it had is kept for undo.
  return {
    ...bank,
    net: held,
    pastNet: { ...(bank?.pastNet || {}), [key]: (bank?.net || 0) - held },
    week: null,
    pastWeek: { ...(bank?.pastWeek || {}), [key]: bank?.week || null },
  };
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
