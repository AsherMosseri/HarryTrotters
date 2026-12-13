// Jackson coins (named after Jackson, with his OK). What you've earned is
// worked out from the team's data, so it follows the tasks and shifts: move a
// task out of Done and its coins go away again. Spending, gifts, and Asher's
// bonuses are entries in the coins ledger (Firestore "coins").
//
// Earning: perTask for each task you were assigned that's done, if someone
// else created it (no paying yourself for tasks you made up), for at most
// tasksPerDay of them a team day; perQuarter for every full 15 minutes at the
// lab (4 an hour), at most dayCap hours a day.
// Everything since `start`. Days before RATES_FROM (the 3.0 launch) keep
// 2.75's rules, so nobody's balance changes at the launch.
// Nobody earns coins from ads (views and taps are still counted for the ads
// dashboard; they just don't pay).

import { mergedMs } from './hours.js';
import { nameKey } from './team.js';
import { BOT } from './groups.js';
import { secureRandom } from './rng.js';
import { parseAmount, readAmount } from './amount.js';
import { coinsText } from './coinText.js';

// The team day 3.0's earning rules start (4 an hour in 15-minute steps, cut
// at midnight, at most tasksPerDay paid tasks a day). Earlier days pay as
// 2.75 did: perHourBefore an hour, rounded down per day, each shift counted
// on the day it started, every finished task paid. The lead sets this to the
// launch day when 3.0 goes out.
export const RATES_FROM = '2026-11-01';

export const COIN_DEFAULTS = {
  perTask: 15,
  // Finished tasks that pay in one team day (Asher's call after the coin
  // audit: friends could make tasks for each other and farm them).
  tasksPerDay: 5,
  // Coins for each full 15 minutes at the lab. It replaced perHour (5 an
  // hour), which now only pays days before RATES_FROM (perHourBefore).
  perQuarter: 1,
  perHourBefore: 5,
  dayCap: 10,
  start: '2026-08-28',
  prices: { hour: 10, today: 25, week: 120, skip: 2 },
};

// Coins the server pays for games, quizzes, bingo, streaks and the like
// ('award' entries in the ledger, written only by functions/award.js): at most
// this many per person per team day from each source. A source missing here
// pays nothing, so every new way to earn has to be added on purpose.
export const AWARD_CAPS = {
  quiz: 30, // learning games (name that part, rules check, fix the bug…)
  daily: 10, // the daily question
  bingo: 25, // lab bingo rows
  predict: 20, // score predictions
  streak: 20, // streak milestones
  game: 20, // fun games (Tetris, Minesweeper, Battleship…), free #arcade prizes and /daily, together
  find: 40, // hidden coins (3.2): 5 a day at most, 3 to 6 each (the tokens limit them first)
  goal: 120, // daily and weekly goals (shared/goals.js): 3 a day (up to 50) and 2 a week (30 each)
};

// ---------- the coin rules: before 4.0 and with it ----------
// 4.0 (3.13–3.15, launched by the owner from Controls: settings/controls
// v4Live) brought a ceiling of 1,000,000, bet limits, and the same pay for
// everyone. Until it launches, only the owner plays by those; everyone else
// keeps the rules from before (3.13.0): a googol ceiling, no bet limit, and
// earnings that grow with the balance (EARN_SCALE). Every check below takes
// the rules of the person it's about (whoever bets, or takes the coins in):
// the server's rulesFor(name), demo mode's, the app's for the viewer. Left
// out, it's the 4.0 rules.
export const RULES_V4 = Object.freeze({ v4: true, max: 1000000, maxText: '1,000,000', betLimit: true, scale: false });
export const RULES_OLD = Object.freeze({ v4: false, max: 1e100, maxText: 'a googol', betLimit: false, scale: true });
export const coinRules = (v4) => (v4 ? RULES_V4 : RULES_OLD);

// Earnings that grow with your balance (3.2; the rules from before 4.0, and
// only for whoever still has them): "4 an hour means nothing if
// you have 18 quintillion". Every earning pays its normal amount or a share
// of the person's balance, whichever is bigger: about 0.01% of the balance for
// one ordinary earning of each kind. The numbers live here, in one place:
//   per: the normal amount that pays pct percent of the balance (an amount
//        twice that pays twice the share, so the daily limits, counted in
//        normal coins, still cap a day's share);
//   pct: that share, in percent.
// The balance is the lowest it's been in the last 24 hours (earnBalance), so
// coins passed around or borrowed for a moment don't earn more. Below zero:
// the normal amount. Never past the ceiling (rules.max). The server works it
// out and pays it (awards: functions/award.js; tasks and lab time: 'scale'
// entries, functions/earn.js; /work: the play function); the app only shows it.
// Most a rich person can earn in a day from everything together is about 0.5%.
// With the 4.0 rules (rules.scale false) everyone earns the base rates, and
// the 'scale' top-ups already written still count (withBoosts).
export const EARN_SCALE = {
  task: { per: 15, pct: 0.01 }, // a finished task: 0.01% (5 a day: 0.05%)
  hours: { per: 4, pct: 0.01 }, // an hour at the lab: 0.01% (10 hours: 0.1%)
  work: { per: 20, pct: 0.01 }, // /work (10 to 30, once an hour on shift)
  quiz: { per: 3, pct: 0.01 }, // learning games (30 a day: 0.1%)
  daily: { per: 5, pct: 0.01 }, // the daily question (10 a day: 0.02%)
  bingo: { per: 5, pct: 0.01 }, // lab bingo (25 a day: 0.05%)
  predict: { per: 5, pct: 0.01 }, // score predictions (20 a day: 0.04%)
  streak: { per: 10, pct: 0.01 }, // streak milestones (20 a day: 0.02%)
  game: { per: 5, pct: 0.01 }, // game prizes and /daily (20 a day: 0.04%)
  find: { per: 4, pct: 0.01 }, // a hidden coin (3 to 6; 5 a day: about 0.06%)
};
// What one earning pays: its normal amount (base) or its share of balance.
export function scaledPay(source, base, balance, rules = RULES_V4) {
  const s = EARN_SCALE[source];
  const b = Math.max(0, Math.floor(Number(base) || 0));
  if (!rules.scale || !s || !b || !(balance > 0) || !Number.isFinite(balance)) return b;
  const share = Math.floor(balance * (s.pct / 100) * (b / s.per));
  if (!(share > b)) return b;
  return Math.max(b, Math.min(share, Math.floor(ceilingRoom(balance, rules))));
}
// The balance earnings grow with: the lowest it's been in the last 24 hours
// (history: a wallet's lines, newest or any order).
export const EARN_WINDOW = 86400000;
// Walked back exactly (whole coins as BigInt): with huge balances, plain
// subtraction left rounding crumbs of billions behind, so the lowest could
// come out far from what it really was.
export function earnBalance(history = [], now = Date.now()) {
  const whole = (v) => (typeof v === 'number' && Number.isFinite(v) ? BigInt(Math.trunc(v)) : 0n);
  let bal = 0n;
  for (const x of history) bal += whole(x.amount);
  let low = bal;
  const recent = history.filter((x) => (x.at || 0) > now - EARN_WINDOW).sort((a, b) => (b.at || 0) - (a.at || 0));
  for (const x of recent) {
    bal -= whole(x.amount);
    if (bal < low) low = bal;
  }
  return recent.length ? Number(low) : sumCoins(history);
}
// The ledger doc that tops up a task's or a lab day's pay (written once by
// the server; it counts only while that task or day still pays).
export const scaleId = (kind, ref, name) => `scale-${kind}-${String(ref).replace(/[^\w-]/g, '_').slice(0, 120)}-${nameKey(name)}`;
// Lab time is paid per day; the 'scale' entry for a day is `hours:<day>`.
function withBoosts(name, earned, ledger = []) {
  const tops = new Map();
  for (const x of ledger) if (x.type === 'scale' && x.person === name && typeof x.ref === 'string') tops.set(x.ref, x);
  if (!tops.size) return earned;
  return earned.map((x) => {
    if (!(x.amount > 0)) return x;
    const top = tops.get(x.kind === 'task' ? `task:${x.id}` : x.kind === 'hours' ? `hours:${x.day}` : '');
    return top && top.amount > 0 ? { ...x, amount: x.amount + top.amount, boost: top.amount, base: x.amount } : x;
  });
}

// raw: settings/team.coins (team management's coin settings). season: the
// coin season (settings/coinSeason, written only by the server: the owner's
// reset, functions/coinSeason.js), or nothing.
export function coinSettings(raw, season = null) {
  // Old settings that no longer do anything (the hourly rate and ad money).
  // A perHour saved before 3.0 is the rate for days before RATES_FROM.
  const rest = { ...(raw || {}) };
  for (const k of ['perHour', 'viewsPerCoin', 'perTap', 'season']) delete rest[k];
  const before = Number(raw?.perHourBefore ?? raw?.perHour);
  return {
    ...COIN_DEFAULTS,
    ...rest,
    perHourBefore: Number.isFinite(before) && before >= 0 ? before : COIN_DEFAULTS.perHourBefore,
    prices: { ...COIN_DEFAULTS.prices, ...(raw?.prices || {}) },
    bets: betSettings(raw?.bets),
    weekly: weeklySettings(raw?.weekly),
    jackpot: jackpotSettings(raw?.jackpot),
    season: cleanSeason(season),
  };
}

// ---------- coin seasons (the reset) ----------
// A season starts everyone again at `start` coins without deleting anything:
// every balance counts only what happened after `from`, plus `start`. Tasks,
// lab time and ledger lines are counted by their time; the casino's bank docs
// had their net moved aside at the reset (pastNet[n], functions/coinSeason.js:
// huge old nets would swallow small new wins in the rounding), so only their
// lines after `from` and what came in since count. Undo puts it all back.
export const SEASON_START = 100;
export function cleanSeason(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = Math.floor(Number(raw.n));
  const from = Math.floor(Number(raw.from));
  if (!(n >= 1) || !(from > 0) || !Number.isFinite(from)) return null;
  const start = Math.floor(Number(raw.start ?? SEASON_START));
  return { n, from, start: start >= 0 && start <= 1000000 ? start : SEASON_START };
}
// A bank doc as this season counts it (marked, so it's only done once).
export function seasonBank(b, season) {
  if (!season || !b || b.seasoned === season.n) return b;
  const recent = (b.recent || []).filter((x) => x.hold || (x.at || 0) > season.from);
  // Moved aside at this season's reset, or a doc made since: its net is this
  // season's. Otherwise (a doc the reset didn't see) only its lines since count.
  const moved = !!b.pastNet && Object.prototype.hasOwnProperty.call(b.pastNet, String(season.n));
  const net = moved || (b.since || 0) > season.from ? b.net || 0 : sumCoins(recent);
  return { ...b, net, recent, since: Math.max(b.since || 0, season.from + 2), seasoned: season.n };
}
// The history line every balance starts the season with.
export const seasonLine = (season) => ({
  kind: 'season',
  at: season.from,
  amount: season.start,
  icon: '🌱',
  label: `New coin season: everyone starts at ${season.start}`,
});
const afterSeason = (season) => (x) => !season || (x.at || 0) > season.from;

// ---------- bet limits ----------
// Every game with a bet (casino, arcade challenges, chess, battles, heist,
// the lottery and jackpot tickets) takes at most pct% of your balance, at
// least `min`, never more than `max`. Team management can change them in the
// coin settings; the server checks every bet (functions/index.js play), demo
// mode runs the same check. Free games aren't touched.
export const BET_DEFAULTS = { pct: 50, min: 10, max: 1000 };
function betSettings(raw) {
  const r = raw || {};
  const int = (v, lo, hi, d) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  const min = int(r.min, 1, 1000000, BET_DEFAULTS.min);
  return { pct: int(r.pct, 1, 100, BET_DEFAULTS.pct), min, max: Math.max(min, int(r.max, 1, 1000000, BET_DEFAULTS.max)) };
}
// The most someone with `balance` can put on one bet.
// With the rules from before 4.0 (no bet limit): only the balance limits it.
export function maxBet(balance, cfg, rules = RULES_V4) {
  if (!rules.betLimit) return Infinity;
  const b = cfg?.bets || BET_DEFAULTS;
  const share = Math.floor((Math.max(0, Number(balance) || 0) * b.pct) / 100);
  return Math.min(b.max, Math.max(b.min, share));
}
// What a game's coin moves take from one person to start or join (its
// bets: negative deltas, arcade.js money), for the bet limit.
export const stakeOf = (money = [], name) => money.filter((x) => x.name === name && x.delta < 0).reduce((t, x) => t - x.delta, 0);
// null when `stake` is fine; otherwise [title, body] for the note.
// rules: the bettor's (no limit before 4.0).
export function betTooBig(stake, balance, cfg, rules = RULES_V4) {
  if (!rules.betLimit) return null;
  const most = maxBet(balance, cfg, rules);
  if (!(stake > most)) return null;
  const b = cfg?.bets || BET_DEFAULTS;
  return [
    `The most you can bet is ${coinsText(most)}.`,
    `Bets are up to ${b.pct}% of your coins (at least ${coinsText(b.min)}, never more than ${coinsText(b.max)}).`,
  ];
}

// ---------- the weekly casino tournament ----------
// Casino and arcade net winnings for the team's week (Monday to Sunday, New
// York). The bank doc keeps this week's (casino.bankAfter: week), so the board
// is just everyone's bank doc. Monday morning the server posts last week's
// winner in #arcade (functions/weekly.js). prize: what team management says
// the winner gets ("Pick the lab music for a week"); coins: an optional coin
// prize, paid once by the server.
function weeklySettings(raw) {
  const r = raw || {};
  const coins = Math.floor(Number(r.coins) || 0);
  return { prize: String(r.prize || '').slice(0, 120), coins: Math.min(1000, Math.max(0, coins)) };
}
// The daily jackpot (4.0, shared/jackpot.js): a ticket's price and how many
// tickets a person can buy a day, each a whole number from 1 to 100.
export const JACKPOT_DEFAULTS = { price: 5, perDay: 5 };
export const JACKPOT_LIMITS = { price: [1, 100], perDay: [1, 100] };
export function jackpotSettings(raw) {
  const r = raw || {};
  const int = (v, [lo, hi], d) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  return { price: int(r.price, JACKPOT_LIMITS.price, JACKPOT_DEFAULTS.price), perDay: int(r.perDay, JACKPOT_LIMITS.perDay, JACKPOT_DEFAULTS.perDay) };
}
// The Monday (a team day, '2026-12-07') of the week `ms` is in.
export function teamWeek(ms) {
  const day = teamDay(ms);
  const d = new Date(`${day}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86400000).toISOString().slice(0, 10);
}
// The Monday before (a week back).
export const weekBefore = (mon) => new Date(new Date(`${mon}T12:00:00Z`).getTime() - 7 * 86400000).toISOString().slice(0, 10);
// The board for the week starting `mon`: [{ name, net, played }], best first.
// banks: { name: bank doc } (coinsByName's bank, or the docs by name).
export function weeklyBoard(banks, mon) {
  return Object.entries(banks || {})
    .map(([name, b]) => ({ name: b?.name || name, w: b?.week }))
    .filter((r) => r.w && r.w.mon === mon && (r.w.played || 0) > 0)
    .map((r) => ({ name: r.name, net: r.w.net || 0, played: r.w.played || 0 }))
    .sort((a, b) => b.net - a.net || b.played - a.played || a.name.localeCompare(b.name));
}
// The same from raw bank docs (the server's read of the bank collection):
// docs under old names add up under the current name.
export function weeklyFromDocs(docs = [], mon, rename = (n) => n) {
  const by = {};
  for (const b of docs) {
    const w = b?.week;
    if (!w || w.mon !== mon || !b.name) continue;
    const name = rename(b.name);
    const had = by[name]?.week || { mon, net: 0, played: 0 };
    by[name] = { name, week: { mon, net: had.net + (w.net || 0), played: had.played + (w.played || 0) } };
  }
  return weeklyBoard(by, mon);
}
// The #arcade post for a finished week: "🏆 Last week’s casino board…".
export function weeklyPost(rows, { prize = '', paid = 0 } = {}) {
  const top = rows.slice(0, 3);
  if (!top.length) return '';
  const medal = ['🥇', '🥈', '🥉'];
  const sign = (n) => `${n >= 0 ? '+' : '−'}${coinsText(Math.abs(n))}`;
  const lines = top.map((r, i) => `${medal[i]} ${r.name} ${sign(r.net)}`);
  const win = top[0].name.split(' ')[0];
  const gift = [prize, paid > 0 ? `${coinsText(paid)} coins` : ''].filter(Boolean).join(' + ');
  return `🏆 Last week’s casino board: ${win} wins!${gift ? ` Prize: ${gift}.` : ''}\n${lines.join('\n')}\nA new week started this morning.`;
}
// A bank doc's week after a game result of `shown` coins.
export function weekAfter(week, shown, now) {
  const mon = teamWeek(now);
  const w = week && week.mon === mon ? week : { mon, net: 0, played: 0 };
  return { mon, net: (w.net || 0) + (Number(shown) || 0), played: (w.played || 0) + 1 };
}
// Big casino wins, said out loud: Trotbot posts "🎉 Cooper hit 8× on Crash"
// in #arcade for a win of at least 5× the bet and 100 coins, at most once an
// hour per person (bank.bigWinAt). Team management can turn it off in
// Controls (bigWins). The server and the demo both use this.
export const BIG_WIN = { times: 5, min: 100, gapMs: 60 * 60 * 1000 };
export function bigWinLine(name, gameLabel, bet, net, lastAt, now) {
  bet = Number(bet) || 0;
  net = Number(net) || 0;
  if (bet <= 0 || net < BIG_WIN.min) return '';
  const times = (bet + net) / bet;
  if (times < BIG_WIN.times) return '';
  if (lastAt && now - lastAt < BIG_WIN.gapMs) return '';
  const x = times >= 10 ? Math.floor(times) : Math.floor(times * 10) / 10;
  return `🎉 ${String(name).split(' ')[0]} hit ${x}× on ${gameLabel}`;
}
// Coins an hour at the lab (for the help text and the Coins page).
export const perHourOf = (cfg) => cfg.perQuarter * 4;

// Coins for one day's lab time. Paid per day, not per shift: the day's shifts
// are merged first (overlaps count once), capped at dayCap hours, then paid
// for each full 15 minutes. So two 10-minute shifts in a day earn 1 coin
// (20 minutes), where rounding each shift down would pay nothing.
export const QUARTER_MIN = 15;
export function coinsForMinutes(minutes, cfg) {
  const counted = Math.min(Math.max(0, minutes), cfg.dayCap * 60);
  return Math.floor(counted / QUARTER_MIN) * cfg.perQuarter;
}

// Days are the team's days (New York), on every phone and on the server, so
// the daily hour cap and the start date land the same everywhere.
export const TEAM_TZ = 'America/New_York';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TEAM_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const clockFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TEAM_TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
});
export const teamDay = (ms) => dayFmt.format(ms);
// Midnight at the start of a team day ('2026-08-28'), in ms.
export function teamMidnight(day) {
  const [y, m, d] = day.split('-').map(Number);
  const want = Date.UTC(y, m - 1, d);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(clockFmt.formatToParts(t).map((x) => [x.type, x.value]));
    t -= Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - want;
  }
  return t;
}
// Midnight at the end of a team day (the next day's start). 26 hours on from
// the day's midnight is always inside the next day, even when the clocks
// change (days of 23 or 25 hours).
export const nextMidnight = (day) => teamMidnight(teamDay(teamMidnight(day) + 26 * 3600000));
const startMs = (cfg) => teamMidnight(cfg.start);
// A time as ms: the server reads Firestore Timestamps (task times are set by
// the server clock), the app reads numbers.
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : 0);

// Everything someone has earned, newest first: [{ at, amount, icon, label, kind }].
export function earnedItems(name, { tasks = [], shifts = [], cfg, now = Date.now() }) {
  const from = startMs(cfg);
  // Where 3.0's rules start. A ratesFrom in settings/team.coins overrides it
  // (the emulator tests use that); the constant is what ships.
  const switchDay = cfg.ratesFrom || RATES_FROM;
  const switchAt = teamMidnight(switchDay);
  const items = [];
  // From RATES_FROM, tasks pay for the first tasksPerDay finished each team day, in the order
  // they were finished (then by id), so the same ones always count, here and
  // on the server. Later ones still show, at 0. Moving a task out of Done and
  // back gives it a new finish time, so it lines up again behind the others.
  const done = [];
  for (const t of tasks) {
    if (t.status !== 'done' || t.deletedAt || !(t.assignees || []).includes(name) || t.createdBy === name) continue;
    const at = toMs(t.completedAt) || toMs(t.updatedAt) || toMs(t.createdAt);
    if (at < from) continue;
    done.push({ t, at });
  }
  done.sort((a, b) => a.at - b.at || String(a.t.id || '').localeCompare(String(b.t.id || '')));
  const perDay = new Map();
  for (const { t, at } of done) {
    // Before the switch every finished task paid (2.75).
    if (at < switchAt) {
      items.push({ kind: 'task', id: t.id, at, amount: cfg.perTask, icon: '✅', label: t.title || 'A task' });
      continue;
    }
    const day = teamDay(at);
    const n = (perDay.get(day) || 0) + 1;
    perDay.set(day, n);
    const cap = cfg.tasksPerDay ?? COIN_DEFAULTS.tasksPerDay;
    const over = n > cap;
    items.push({
      kind: 'task',
      id: t.id,
      at,
      amount: over ? 0 : cfg.perTask,
      icon: '✅',
      label: t.title || 'A task',
      ...(over && { note: `Daily task limit (${cap} a day)` }),
    });
  }
  // Lab time, added up per day (overlapping shifts count once), capped, and
  // paid per full 15 minutes of the day (coinsForMinutes). A shift that runs
  // past midnight is cut at midnight, so each day counts only its own time:
  // otherwise a shift from 11 PM to 11 AM and another from midnight to 11 AM
  // would land on different days and the same hours would pay twice.
  // Before RATES_FROM it's 2.75's way: each shift on the day it started,
  // merged and capped per day, perHourBefore an hour rounded down. Time past
  // the switch's midnight counts on the new days.
  const oldDays = new Map();
  const byDay = new Map();
  for (const s of shifts) {
    if (s.person !== name || !s.start || s.start < from) continue;
    let start = s.start;
    const end = Math.max(s.start, s.end ?? now);
    if (start < switchAt) {
      const key = teamDay(start);
      oldDays.set(key, [...(oldDays.get(key) || []), { start, end: Math.min(end, switchAt) }]);
      if (end <= switchAt) continue;
      start = switchAt;
    }
    for (let day = teamDay(start), i = 0; i < 400; i++) {
      const next = nextMidnight(day);
      const piece = { start: Math.max(start, teamMidnight(day)), end: Math.min(end, next) };
      byDay.set(day, [...(byDay.get(day) || []), piece]);
      if (end <= next) break;
      day = teamDay(next);
    }
  }
  const dayOf = ([key, list]) => [key, { minutes: mergedMs(list, now) / 60000, at: Math.max(...list.map((s) => s.end || now)) }];
  for (const [key, d] of [...oldDays].map(dayOf)) {
    const minutes = Math.min(d.minutes, cfg.dayCap * 60);
    const amount = Math.floor((minutes * cfg.perHourBefore) / 60);
    if (amount > 0) {
      const hours = Math.round((minutes / 60) * 10) / 10;
      items.push({
        kind: 'hours',
        at: d.at,
        amount,
        icon: '⏱',
        label: `${hours} h at the lab`,
        day: key,
        capped: d.minutes > minutes,
        note: `before 3.0: ${cfg.perHourBefore} an hour`,
      });
    }
  }
  const days = new Map([...byDay].map(dayOf));
  for (const [key, d] of days) {
    const minutes = Math.min(d.minutes, cfg.dayCap * 60);
    const amount = coinsForMinutes(d.minutes, cfg);
    if (amount > 0) {
      const hours = Math.round((minutes / 60) * 10) / 10;
      items.push({ kind: 'hours', at: d.at, amount, icon: '⏱', label: `${hours} h at the lab`, day: key, capped: d.minutes > minutes });
    }
  }
  return items.sort((a, b) => b.at - a.at);
}

// Spending: ad breaks and skips (the app), market buys and tournament
// entries (the server).
const SPEND_ICON = { skip: '⏭', market: '🛍️', tournament: '🏆' };
// Someone's entries in the ledger, as signed amounts.
export function ledgerItems(name, ledger = []) {
  const out = [];
  // A group gift (/give @Programming 10) is one ledger entry per person, and
  // one line for the giver: "Gave 10 each to @Programming (5 people)" −50.
  const batches = new Map();
  for (const x of ledger) {
    if (x.type === 'gift' && x.from === name && x.batch) {
      const b = batches.get(x.batch);
      if (b) {
        b.amount -= x.amount;
        b.n += 1;
        b.same = b.same && x.amount === b.each;
        b.at = Math.max(b.at, x.at);
        continue;
      }
      const item = { kind: 'gift-out', at: x.at, amount: -x.amount, icon: '🎁', label: '' };
      Object.assign(item, { n: 1, each: x.amount, same: true, group: x.group || 'a group', note: x.note || '' });
      batches.set(x.batch, item);
      out.push(item);
      continue;
    }
    if (x.type === 'spend' && x.person === name)
      out.push({ kind: 'spend', at: x.at, amount: -x.amount, icon: SPEND_ICON[x.what] || '🚫', label: x.label || 'Spent', what: x.what || '' });
    // Coins back from the market (functions/market.js): a declined perk, a
    // cancelled tournament. Only the server writes these. Also a game result
    // put right by the owner (functions/disputes.js: a report's refund, or
    // Refund / Take back on the card, which is negative): `game` files it
    // under Casino, `reverses` marks the casino line it undoes.
    else if (x.type === 'refund' && x.person === name)
      out.push({
        kind: 'refund',
        at: x.at,
        amount: x.amount,
        icon: '↩️',
        label: x.label || 'Refund',
        ...(x.game ? { game: String(x.game) } : {}),
        ...(x.reverses ? { reverses: String(x.reverses) } : {}),
      });
    else if (x.type === 'gift' && x.from === name)
      out.push({ kind: 'gift-out', at: x.at, amount: -x.amount, icon: '🎁', label: `To ${x.to}${x.note ? `: “${x.note}”` : ''}` });
    else if (x.type === 'gift' && x.to === name)
      out.push({ kind: 'gift-in', at: x.at, amount: x.amount, icon: '🎁', label: `From ${x.from}${x.note ? `: “${x.note}”` : ''}` });
    else if (x.type === 'award' && x.person === name)
      out.push({ kind: 'award', at: x.at, amount: x.amount, icon: '★', label: x.label || 'Earned' });
    else if (x.type === 'prize' && x.person === name)
      out.push({
        kind: 'prize',
        at: x.at,
        amount: x.amount,
        icon: x.what === 'wheel' ? '🎡' : x.what === 'tournament' ? '🏆' : '🎮',
        label: x.label || 'Prize',
        what: x.what || '',
      });
    // Loans (functions/loans.js, shared/loans.js): only the server writes these.
    else if (x.type === 'loan' && (x.to === name || x.from === name)) out.push(loanItem(name, x));
    else if (x.type === 'grant' && x.to === name)
      out.push({
        kind: 'grant',
        at: x.at,
        amount: x.amount,
        icon: x.amount >= 0 ? '⭐' : '⚠️',
        label: x.note || (x.amount >= 0 ? 'Bonus' : 'Taken away'),
        ...(x.reverses ? { reverses: String(x.reverses) } : {}),
      });
  }
  for (const b of batches.values()) {
    const who = `${b.group} (${b.n} ${b.n === 1 ? 'person' : 'people'})`;
    b.label = `${b.same ? `Gave ${b.each} each to` : 'Gave to'} ${who}${b.note ? `: “${b.note}”` : ''}`;
    delete b.n;
    delete b.each;
    delete b.same;
    delete b.group;
    delete b.note;
  }
  return out;
}

// How many casino and economy lines a bank doc keeps (a line is ~100 bytes).
// Bets held for games still going are always kept, on top.
export const RECENT_CAP = 60;
export function keepRecent(list) {
  const holds = list.filter((x) => x.hold);
  const rest = list.filter((x) => !x.hold).slice(0, Math.max(0, RECENT_CAP - holds.length));
  return [...holds, ...rest].sort((a, b) => b.at - a.at);
}

// A loan's coins as a history line. A side with no name is the bank, which
// makes the coins it lends and keeps nothing it's paid back. Interest is part
// of the payments (100 borrowed at 10%: +100, then −110 paid back).
function loanItem(name, x) {
  const mine = x.to === name; // coins coming to this person
  const them = mine ? x.from : x.to;
  const labels = mine
    ? {
        lend: them ? `Loan from ${them}` : 'Loan from the bank',
        repay: `${them} repaid`,
        collect: `${them} repaid (due date)`,
        forgive: them ? `${them} forgave your loan` : 'The bank forgave your loan',
        extend: them ? `${them} extended your loan` : 'The bank extended your loan',
      }
    : {
        lend: `Loan to ${them}`,
        repay: them ? `Loan repaid to ${them}` : 'Loan repaid to the bank',
        collect: them ? `Loan repaid to ${them} (due date)` : 'Loan repaid to the bank (due date)',
        forgive: `Forgave ${them}’s loan`,
        extend: `Extended ${them}’s loan`,
      };
  return { kind: 'loan', at: x.at, amount: mine ? x.amount : -x.amount, icon: them ? '🤝' : '🏦', label: labels[x.what] || 'Loan', what: x.what || '' };
}

// Casino and economy commands (daily, work, bets…), from the person's bank
// doc, which only the server writes: its latest entries, plus one line for
// everything older so the total matches.
export function bankItems(name, bank = {}, season = null) {
  const b = seasonBank(bank[name], season);
  if (!b) return [];
  const recent = bankRecent(b);
  // Whatever the latest entries don't cover. Also when the net is 0 (a bet
  // held for a game still running can cancel out an earlier win): the history
  // always adds up to the bank's net, which is what the server counts.
  const net = b.net || 0;
  const older = net - sumCoins(recent);
  // Past 2^53 the bank's net (added one result at a time) and the exact sum
  // of its lines can differ by rounding alone: a few coins on a balance of
  // quadrillions. That is no older line, so none is shown (the same on the
  // app and the server, so both still count the same).
  const noise = Math.abs(net) >= EXACT_LIMIT && Math.abs(older) <= Number.EPSILON * Math.abs(net) * (recent.length + 2);
  if (older && !noise)
    recent.push({
      kind: 'casino',
      at: Math.min(...recent.map((x) => x.at), b.since || 1) - 1,
      amount: older,
      icon: '🎰',
      label: 'Earlier casino and economy',
    });
  return recent;
}
const bankRecent = (b) =>
  (b.recent || []).map((x) => ({
    kind: 'casino',
    at: x.at,
    amount: x.amount,
    icon: x.icon || '🎰',
    label: x.label || 'Casino',
    ...(x.hold && { held: true }),
    // The game card it came from ('conv/msgId', 3.1.1 on): the owner's
    // Reverse on this line goes through the card (functions/disputes.js).
    ...(x.card && { card: x.card }),
  }));

export function wallet(name, data) {
  // The coin season (cfg.season): only what came after its start counts, plus
  // the start itself.
  const season = data.cfg?.season || null;
  const keep = afterSeason(season);
  // Tasks and lab days with a top-up for a big balance (3.2) count it in.
  const earned = withBoosts(name, earnedItems(name, data), data.ledger).filter(keep);
  const ledger = [...ledgerItems(name, data.ledger).filter(keep), ...bankItems(name, data.bank, season)];
  const history = [...earned, ...ledger, ...(season ? [seasonLine(season)] : [])].sort((a, b) => b.at - a.at);
  // sumCoins: the same total whatever order the entries came in.
  return { balance: sumCoins(history), earned: sumCoins(earned), history };
}

// Which part of the history an entry belongs to (the Everyone view's chips).
export function historyGroup(x) {
  if (x.kind === 'casino' || (x.kind === 'refund' && x.game)) return 'casino';
  if (x.kind === 'gift-in' || x.kind === 'gift-out') return 'gifts';
  if (x.kind === 'prize') return 'prizes';
  if (x.kind === 'loan') return 'loans';
  if (x.kind === 'refund' || (x.kind === 'spend' && (x.what === 'market' || x.what === 'tournament'))) return 'market';
  if (x.kind === 'spend') return 'spent';
  return 'earned'; // tasks, hours, awards, bonuses
}

// Where a balance comes from: entries and coins by kind, for comparing the
// app's numbers with the server's (the coinCheck function) category by
// category. Kinds with nothing in them are left out.
export function breakdown(history) {
  const lists = {};
  for (const x of history) (lists[x.kind] || (lists[x.kind] = [])).push(x);
  const out = {};
  for (const [kind, list] of Object.entries(lists)) out[kind] = { n: list.length, coins: sumCoins(list) };
  return out;
}

// The kinds where two breakdowns differ: [{ kind, app, server, diff }].
export function breakdownGaps(app, server) {
  return [...new Set([...Object.keys(app), ...Object.keys(server)])]
    .map((kind) => ({ kind, app: app[kind]?.coins || 0, server: server[kind]?.coins || 0, appN: app[kind]?.n || 0, serverN: server[kind]?.n || 0 }))
    .map((r) => ({ ...r, diff: r.app - r.server }))
    // Past 2^53 a rounding-sized difference is no difference (coinsAgree).
    .filter((r) => !coinsAgree(r.app, r.server) || r.appN !== r.serverN);
}

// Who earned the most (tasks, hours, and bonuses; gifts don't count).
export function leaderboard(roster, data, since = 0) {
  // Never before the coin season started.
  const season = data.cfg?.season;
  if (season) since = Math.max(since, season.from + 1);
  return roster
    .map((name) => {
      const items = [...withBoosts(name, earnedItems(name, data), data.ledger), ...ledgerItems(name, data.ledger).filter((x) => x.kind === 'grant')];
      return { name, coins: items.filter((x) => x.at >= since).reduce((t, x) => t + x.amount, 0) };
    })
    .sort((a, b) => b.coins - a.coins);
}

// When this person's paid ad break ends (0 if none), from their purchases.
export function adFreeUntil(name, ledger = []) {
  return ledger.reduce(
    (m, x) => ((x.type === 'spend' || x.type === 'prize') && x.person === name && x.until ? Math.max(m, x.until) : m),
    0,
  );
}

// Prizes this person has won today (games and the wheel have daily limits).
export function prizesToday(name, ledger = [], what, now = Date.now()) {
  const midnight = teamMidnight(teamDay(now));
  return ledger.filter((x) => x.type === 'prize' && x.person === name && x.at >= midnight && (!what || x.what === what));
}

// Everything under people's current names, so coins follow a rename: shifts
// and ledger entries keep the name they were saved with, and the server keeps
// writing to the bank doc of the current name (an old one stays as it was and
// is added in). bank: the bank docs, as a list; a doc that has an `id` counts
// once however many times it's listed (a rename that only changes capitals or
// spacing points at the same doc as the new name). names: the team's current
// names; a bank doc whose id is one of theirs (bank/{nameKey}) is theirs even
// if the name saved in it is spelled differently, the way the server reads it.
export function coinsByName({ shifts = [], ledger = [], bank = [] }, rename = (n) => n, names = []) {
  const same = (n) => (n ? rename(n) : n);
  const owner = new Map(names.map((n) => [nameKey(n), n]));
  const banks = {};
  const seen = new Set();
  for (const b of bank) {
    if (!b) continue;
    if (b.id) {
      if (seen.has(b.id)) continue;
      seen.add(b.id);
    }
    const name = (b.id && owner.get(b.id)) || (b.name ? same(b.name) : '');
    if (!name) continue;
    const prev = banks[name];
    banks[name] = !prev
      ? { ...b, name }
      : {
          ...(b.name === name ? b : prev),
          name,
          net: (prev.net || 0) + (b.net || 0),
          recent: keepRecent([...(prev.recent || []), ...(b.recent || [])]),
          since: Math.min(prev.since || b.since || 0, b.since || prev.since || 0) || undefined,
        };
  }
  return {
    shifts: shifts.map((s) => (s.person && same(s.person) !== s.person ? { ...s, person: same(s.person) } : s)),
    ledger: ledger.map((x) =>
      ['person', 'from', 'to'].some((k) => x[k] && same(x[k]) !== x[k])
        ? { ...x, ...(x.person && { person: same(x.person) }), ...(x.from && { from: same(x.from) }), ...(x.to && { to: same(x.to) }) }
        : x,
    ),
    bank: banks,
  };
}

// Finished-task data under current names, deleted tasks left out.
export function coinTasks(tasks = [], rename = (n) => n) {
  return tasks
    .filter((t) => !t.deletedAt)
    .map((t) =>
      t.assignees?.some((n) => rename(n) !== n) || (t.createdBy && rename(t.createdBy) !== t.createdBy)
        ? { ...t, assignees: [...new Set((t.assignees || []).map(rename))], ...(t.createdBy && { createdBy: rename(t.createdBy) }) }
        : t,
    );
}

// The one way raw documents become wallet() input. The app (every screen) and
// the server (every bet, buy and gift) both build it here, so the same
// documents always give the same balance. bank: the bank docs as a list, each
// with its id; names: everyone's current name.
export function coinInput({ tasks, shifts, ledger, bank, rename, cfg, names, now }) {
  // Each bank doc as the coin season counts it, before docs under old names
  // are added together (each doc had its own net moved aside at the reset).
  const season = cfg?.season || null;
  return {
    tasks: coinTasks(tasks, rename),
    ...coinsByName({ shifts, ledger, bank: season ? (bank || []).map((b) => seasonBank(b, season)) : bank }, rename, names),
    cfg,
    ...(now !== undefined && { now }),
  };
}

// What the server works out for one person from the documents it just read:
// their ledger entries (any spelling they've had) and bank docs. data: the
// cached tasks, shifts and settings (functions/index.js coinData).
export function freshWallet(name, data, { ledger = [], banks = [], now = Date.now() } = {}) {
  const input = coinInput({
    tasks: data.tasks,
    shifts: data.shifts,
    ledger,
    bank: banks,
    rename: data.rename,
    cfg: data.cfg,
    names: [name],
    // Counted to the minute, like the app, so a running shift reads the same.
    now: Math.floor(now / 60000) * 60000,
  });
  return { ...wallet(name, input), ledger: input.ledger, bank: input.bank[name] || null, bankDocs: banks.map((b) => ({ id: b.id || '', name: b.name, net: b.net || 0 })) };
}

// The bank docs to read for someone besides their own (bank/{nameKey}):
// the ones under their old names, each once. Names that differ only in
// capitals, spaces or punctuation are the same doc.
export function oldBankIds(name, aliases) {
  const mine = nameKey(name);
  return [...new Set(aliases.map(nameKey))].filter((id) => id && id !== mine);
}

// Gifts and ad prizes are paid by the server (the play function), which
// checks them against the real balance and today's limits; demo mode runs the
// same checks. Each returns the ledger entry to add, or { error }.
// The most anyone can hold with the 4.0 rules: 1,000,000 (the coin reset; it
// was a googol from 3.1.5, and balances got so big they meant nothing; it's
// still a googol for whoever has the rules from before 4.0: RULES_OLD). Coins sent to someone
// (gifts, /request, loans, refunds, the owner's Add/Set) that would put them
// over are refused; game wins are cut so the balance ends at MAX_BALANCE
// (capWin); awards (games, goals, quizzes) are cut to what fits. Earned coins
// (tasks, lab time) aren't checked: they can't come near it. A balance over
// it from before the reset can't take in more (ceilingRoom is 0).
// The sums below still handle huge numbers exactly (sumCoins, setParts):
// history from before the reset has them.
export const MAX_BALANCE = 1000000;
// Up to here every whole number is exact (2^53, Number.MAX_SAFE_INTEGER + 1).
export const EXACT_LIMIT = 2 ** 53;
// No limit on an amount below the ceiling: /give,
// /request, group gifts, teammate loans, the bank and the owner's add / take
// away / set. The balance checks still apply.
export const NO_LIMIT = MAX_BALANCE;
export const GIFT_MAX = NO_LIMIT;
// A whole number of coins, of any size up to the ceiling (either sign):
// below 2^53 an exact integer; past it any finite double, all of which are
// whole. NaN, Infinity and fractions below 2^53 are not.
export const wholeCoins = (n) => typeof n === 'number' && Number.isInteger(n) && Math.abs(n) <= MAX_BALANCE;
// How many more coins someone with `balance` can take in (never below 0).
// rules: theirs (coinRules); the ceiling is rules.max (a googol before 4.0).
export const ceilingRoom = (balance, rules = RULES_V4) => Math.max(0, rules.max - (Number(balance) || 0));
// Would adding `amount` put someone with `balance` over the ceiling? Against
// the room left, not balance + amount: at a googol a small credit would
// vanish in the rounding (1e100 + 10 is 1e100) and never look "over".
export const overCeiling = (balance, amount, rules = RULES_V4) => amount > 0 && amount > ceilingRoom(balance, rules);
// The note for a refused credit: "That would put Cooper over 1,000,000 coins."
// ("…over a googol coins." with the rules from before 4.0.)
export const MAX_TEXT = MAX_BALANCE.toLocaleString('en-US');
export const overMax = (rules = RULES_V4) => `That’s more than ${rules.maxText}.`;
export const OVER_MAX = overMax(RULES_V4);
export const ceilingNote = (name, body = 'Nobody can hold more than that.', rules = RULES_V4) => ({
  error: `That would put ${String(name || 'them').split(' ')[0]} over ${rules.maxText} coins.`,
  body,
});
// The end of a history line for a win cut at the ceiling: " (capped at 1,000,000)".
export const cappedText = (rules = RULES_V4) => ` (capped at ${rules.maxText})`;
// Do two balances agree? Exactly, below 2^53. Past it they are approximate
// doubles: within a billionth of the balance counts as the same.
export function coinsAgree(a, b) {
  if (a === b) return true;
  const big = Math.max(Math.abs(Number(a) || 0), Math.abs(Number(b) || 0));
  return Number.isFinite(big) && big >= EXACT_LIMIT && Math.abs(a - b) <= 1e-9 * big;
}
// Adds up coin amounts (amount(x) for each x) the same way everywhere, in
// any order: the app's wallet and the server's (both call wallet() below)
// must land on the same number for the same entries even when the entries
// come back in a different order. Below 2^53 every step is exact. When any
// amount or running total reaches 2^53, it adds them again exactly (BigInt,
// whole parts) and rounds once at the end, so the result never depends on
// the order.
export function sumCoins(list, amount = (x) => x.amount) {
  let t = 0;
  let exact = true;
  for (const x of list) {
    const v = amount(x);
    t += v;
    if (!(Math.abs(v) < EXACT_LIMIT && Math.abs(t) < EXACT_LIMIT)) {
      exact = false;
      break;
    }
  }
  if (exact) return t;
  let whole = 0n;
  let rest = 0;
  for (const x of list) {
    const v = amount(x);
    if (typeof v !== 'number' || !Number.isFinite(v)) return list.reduce((s, y) => s + amount(y), 0);
    const w = Math.trunc(v);
    whole += BigInt(w);
    rest += v - w;
  }
  return Number(whole) + rest;
}
// The owner's Set to (3.1.5): the grants that bring someone with these
// history lines to exactly `target`. One grant of target − balance is enough
// below 2^53; past it the balance is rounded (3e45 hides a few quadrillion),
// so the gap is worked out exactly (BigInt) and written as the fewest doubles
// that add up to it exactly (one, or a few: a big one and its rounding).
// [] when they're already there.
export function setParts(target, list, amount = (x) => x.amount) {
  let have = 0n;
  for (const x of list) {
    const v = amount(x);
    if (typeof v === 'number' && Number.isFinite(v)) have += BigInt(Math.trunc(v));
  }
  let gap = BigInt(Math.trunc(target)) - have;
  const parts = [];
  while (gap !== 0n && parts.length < 8) {
    const d = Number(gap);
    parts.push(d);
    gap -= BigInt(d);
  }
  return parts;
}
// A game's result for someone whose balance before it was `before`: a win
// is cut so they end at MAX_BALANCE at most (never below 0); a loss or a
// push is unchanged.
export const capWin = (net, before, rules = RULES_V4) => (net > 0 ? Math.min(net, ceilingRoom(before, rules)) : net);
// The prize wheel's slices, in the order AdGames.jsx draws them, and how
// likely each one is. The server spins it (prizeEntry); the app only shows
// where it landed, so it can't pick the +10.
export const WHEEL = [
  { coins: 1, weight: 25 },
  { coins: 2, weight: 20 },
  { coins: 0, weight: 13 },
  { coins: 5, weight: 8 },
  { coins: 0, hour: true, weight: 8 },
  { coins: 3, weight: 12 },
  { coins: 0, weight: 12 },
  { coins: 10, weight: 2 },
];
export function spinWheel(rng = secureRandom) {
  let r = rng() * WHEEL.reduce((t, s) => t + s.weight, 0);
  const i = WHEEL.findIndex((s) => (r -= s.weight) < 0);
  return i < 0 ? WHEEL.length - 1 : i;
}
export const GAME_PRIZE_MAX = 20;
const text = (v, n) => String(v || '').slice(0, n);

// amount: a number, or the text of one ("2k", "1,000"; amount.js).
// toBalance: what the person it goes to has (the server reads it fresh), for
// the ceiling (rules.max); left out, it isn't checked. toRules: the coin
// rules of the person it goes to (their ceiling, and the most one gift can be).
export function giftEntry(from, { to, amount, note }, { roster, balance, toBalance, toRules = RULES_V4, now = Date.now() }) {
  const n = typeof amount === 'string' ? (parseAmount(amount) ?? (readAmount(amount)?.over ? Infinity : NaN)) : Number(amount);
  if (!roster.includes(to)) return { error: 'Who’s that?' };
  if (to === from) return { error: 'That’s you.', body: 'Your coins are already yours.' };
  if (n === Infinity && typeof amount === 'string') return { error: overMax(toRules), body: 'Nobody can hold more than that.' };
  if (!Number.isInteger(n) || n < 1) return { error: 'Send at least 1 coin.' };
  if (n > toRules.max) return { error: overMax(toRules), body: 'Nobody can hold more than that.' };
  if (n > balance) return { error: `You only have ${coinsText(balance)} coins.` };
  if (typeof toBalance === 'number' && overCeiling(toBalance, n, toRules)) return ceilingNote(to, undefined, toRules);
  return { type: 'gift', from, to, amount: n, note: text(note, 140).trim(), at: now };
}

// A gift to a group (/give @Programming 10): the same checks as one /give
// to each person, then the whole total against the balance. Any size, up to
// the whole team (no group cap since 3.1.5). All or nothing:
// { entries } (one gift entry per person, sharing a batch id, so the giver's
// history shows one line) or { error, body } saying who and why.
// people: who it goes to (already worked out from the server's own team).
// balances: { name: balance } of the people it goes to, for the ceiling
// (MAX_BALANCE); anyone left out isn't checked. rulesOf(name): each one's
// coin rules (the 4.0 rules when left out).
export function groupGiftEntries(from, { people = [], amount, note, batch, group }, { roster, balance, balances = {}, rulesOf = () => RULES_V4, now = Date.now() }) {
  if (!people.length) return { error: 'Nobody to give to.', body: `${group || 'That group'} has nobody in it besides you.` };
  const entries = [];
  for (const to of people) {
    if (!roster.includes(to) || to === BOT)
      return { error: `${to} can’t get coins right now.`, body: `They aren’t on the team. Nothing was sent.` };
    const e = giftEntry(from, { to, amount, note }, { roster, balance: Infinity, toBalance: balances[to], toRules: rulesOf(to), now });
    if (e.error) return { error: e.error, body: [e.body, people.length > 1 ? 'Nothing was sent.' : ''].filter(Boolean).join(' ') };
    entries.push({ ...e, batch: String(batch || ''), group: String(group || '').slice(0, 80) });
  }
  const total = sumCoins(entries);
  if (total > balance)
    return {
      error: `That’s ${coinsText(total)} coins (${coinsText(entries[0].amount)} each for ${entries.length} ${entries.length === 1 ? 'person' : 'people'}).`,
      body: `You have ${coinsText(balance)}. Nothing was sent.`,
    };
  return { entries, total };
}

// The daily limit on ad game prizes, from the Ads screen's choice (0, 5, 10
// or 20): never more than 20, whatever the settings doc says.
export const GAME_CAP_MAX = 20;
export const gameCapOf = (cap) => (cap == null ? 10 : Math.max(0, Math.min(GAME_CAP_MAX, Math.floor(Number(cap)) || 0)));
// Ad prizes only while those ads are on for that person (ads: the Ads
// screen's settings, settings/team.ads). Team management can preview ads, so
// they aren't held to the list. Gives a note's [title, body], or null.
export function adPrizeOff(ads, what, name, { admin = false, rename = (n) => n } = {}) {
  const a = ads || {};
  const off = ['No prizes right now.', 'Ads are off.'];
  if (a.paused) return off;
  if (what === 'game' && a.games?.on === false) return off;
  if (what === 'wheel' && a.wheel?.on === false) return off;
  const has = (list) => (Array.isArray(list) ? list : []).some((n) => rename(String(n)) === name);
  const chosen = a.everyone ? !has(a.except) : has(a.people);
  return chosen || admin ? null : off;
}

// balance, rules: with the person's coin rules, a prize pays up to their
// ceiling at most (left out: no check, as before).
export function prizeEntry(name, { what, amount, label }, { ledger, gameCap, now = Date.now(), rng = secureRandom, balance, rules }) {
  const room = rules && typeof balance === 'number' ? Math.floor(ceilingRoom(balance, rules)) : Infinity;
  if (what === 'wheel') {
    if (prizesToday(name, ledger, 'wheel', now).length) return { error: 'You already spun the wheel today.' };
    // seg: the slice it landed on, for the app to turn the wheel to.
    const seg = spinWheel(rng);
    const { coins: won, hour } = WHEEL[seg];
    if (hour) return { type: 'prize', person: name, what, amount: 0, label: 'Prize wheel: 1 hour with no ads', until: now + 3600000, seg, at: now };
    const n = Math.min(won, room);
    return { type: 'prize', person: name, what, amount: n, label: n ? `Prize wheel: +${n}` : 'Prize wheel: nothing', seg, at: now };
  }
  if (what === 'game') {
    const left = Math.max(0, gameCapOf(gameCap) - prizesToday(name, ledger, 'game', now).reduce((t, x) => t + x.amount, 0));
    const want = Math.min(left, GAME_PRIZE_MAX, Math.max(0, Math.floor(Number(amount)) || 0));
    const n = Math.min(want, room);
    if (!n) return { error: want && !room ? 'You’re at the most anyone can hold.' : left ? 'No prize this time.' : 'That’s all the game prizes for today.' };
    return { type: 'prize', person: name, what, amount: n, label: text(label, 80) || 'Ad game prize', at: now };
  }
  return { error: 'Unknown prize.' };
}

// A history line's identity, for the owner's Reverse (CoinsEveryone.jsx): a
// grant that reverses a line stores this key, so the line shows as reversed
// and can't be reversed twice by mistake.
export const historyKey = (x) => `${x.kind || ''}|${x.at || 0}|${x.amount || 0}|${String(x.label || '').slice(0, 120)}`;
