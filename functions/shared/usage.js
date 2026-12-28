// The owner's Usage page: who uses the app and what for, from data the app
// already keeps (no new tracking). The server (functions/usage.js) and demo
// mode collect the same kinds of events and summarize them here:
//   chat     a message in a channel or DM (not #arcade)
//   arcade   a message or game card in #arcade
//   tasks    a day someone opened, moved or commented on tasks (labTouches)
//   shifts   a lab shift started
//   lablogs  a lab log written
//   market   something bought in the Market (marketEvents: the coins spent there)
//   scouting a scouting entry
//   tasksMade      a task made (createdBy, createdAt)
//   tasksDone      a task finished (completedAt; its first person, or whoever finished it)
//   milestonesMade a milestone made (createdBy, createdAt)
//   learn    a question answered in Learn, or an auto path run (learnEvents)
//   city     a day someone walked around Pet City (cityVisits)
// An event is { name, feature, day } (a team day, 'YYYY-MM-DD') or with `at`
// (ms) instead of day. Only the team's people count (bots and old names left
// out). Counts only: what anyone wrote is never read into the summary.

import { teamDay, teamWeek } from './coins.js';
import { CASINO } from './casino.js';
import { ICON as ARCADE_ICON, LABEL as ARCADE_LABEL, MULTI } from './arcade.js';
import { nameKey, sameName } from './team.js';

export const USAGE_FEATURES = [
  ['chat', 'Chat'],
  ['arcade', '#arcade games'],
  ['tasks', 'Tasks'],
  ['shifts', 'Lab shifts'],
  ['lablogs', 'Lab logs'],
  ['market', 'Market'],
  ['scouting', 'Scouting'],
  ['tasksMade', 'Tasks made'],
  ['tasksDone', 'Tasks finished'],
  ['milestonesMade', 'Milestones made'],
  ['learn', 'Learn'],
  ['city', 'Pet City'],
];
export const USAGE_WEEKS = 10;
// The cache on the server is good for this long.
export const USAGE_TTL = 10 * 60000;

const DAY = 86400000;
const addDays = (day, n) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);

// The first team day counted: the Monday USAGE_WEEKS - 1 weeks before this week's.
export function usageFrom(now, weeks = USAGE_WEEKS) {
  return addDays(teamWeek(now), -7 * (weeks - 1));
}

// Who counts as the team: the Roster (roles docs, not removed) and team
// management, each once under their name now. Having signed in (people docs)
// isn't enough: a test name or a spare account would make the team look
// bigger, and "of the team" smaller, than it is. Those are in `others`, so
// the page can say who it left out. Someone taken off the Roster is in neither.
export function usageTeam({ people = [], roles = [], managers = [], rename = (n) => n } = {}) {
  const team = [];
  const add = (list, name) => {
    const now = rename(name || '');
    if (nameKey(now) && !list.some((n) => sameName(n, now))) list.push(now);
  };
  // Taken off wins over a leftover doc under an old name (like onTeam).
  const out = roles.filter((r) => r?.removed).map((r) => rename(r.name || ''));
  for (const r of roles) if (r && !r.removed && !out.some((n) => sameName(n, rename(r.name || '')))) add(team, r.name);
  for (const m of managers) add(team, m);
  const others = [];
  for (const p of people) if (p && ![...team, ...out].some((n) => sameName(n, rename(p.name || '')))) add(others, p.name);
  return { team, others };
}
// "Of the team this week", in whole percent.
export const teamShare = (active, size) => (size > 0 ? Math.round((active / size) * 100) : 0);
// A bar's height, in percent of the tallest one's. Anything above 0 shows.
export const barPct = (n, max) => (n > 0 ? Math.max(4, Math.min(100, (n / (max || n)) * 100)) : 0);

// Everything bought in the Market, from the coin ledger: each buy (pet food
// and gear, perks, candy, extras) and each tournament entry is one 'spend'
// line. (The purchases docs only cover perks, candy and extras.)
export const marketEvents = (ledger = []) =>
  ledger.filter((x) => x?.type === 'spend' && ['market', 'tournament'].includes(x.what)).map((x) => ({ name: x.person, feature: 'market', at: Number(x.at) }));

// Learn, one event per person per day with n questions answered. daily: the
// daily question's answers; states: everyone's quizState docs, whose `days`
// counts practice answers and auto runs per day (learnDays). Days from before
// that was kept only have the answers that paid (ledger) and the last one, so
// a day takes the largest of the three. A renamed person can have a state doc
// under each name with the same days in it, which must not count twice.
export function learnEvents({ daily = [], ledger = [], states = [], rename = (n) => n } = {}) {
  const row = () => new Map(); // 'name\nday' -> n
  const put = (map, name, day, n, join) => {
    const who = rename(name || '');
    if (!who || !day || !(n > 0)) return;
    const key = `${who}\n${day}`;
    map.set(key, join(map.get(key) || 0, n));
  };
  const sum = (a, b) => a + b;
  const kept = row();
  const paid = row();
  const asked = row();
  for (const s of states) {
    if (!s) continue;
    if (s.days && typeof s.days === 'object') for (const [day, n] of Object.entries(s.days)) put(kept, s.name, day, Number(n), Math.max);
    for (const at of [s.lastAnswerAt, s.auto?.at]) if (Number(at) > 0) put(kept, s.name, teamDay(Number(at)), 1, Math.max);
  }
  for (const x of ledger) if (x?.type === 'award' && x.source === 'quiz') put(paid, x.person, teamDay(Number(x.at)), 1, sum);
  for (const a of daily) if (a) put(asked, a.name, a.day, 1, sum);
  return [...new Set([...kept.keys(), ...paid.keys(), ...asked.keys()])].map((key) => {
    const [name, day] = key.split('\n');
    return { name, feature: 'learn', day, n: Math.max(kept.get(key) || 0, paid.get(key) || 0) + (asked.get(key) || 0) };
  });
}
// A quizState's `days` after one more answer now: { day: count }, only the
// days the Usage page can show.
export function learnDays(days, now = Date.now()) {
  const from = usageFrom(now);
  const today = teamDay(now);
  const out = Object.fromEntries(Object.entries(days || {}).filter(([d]) => d >= from));
  out[today] = (Number(out[today]) || 0) + 1;
  return out;
}

// Went quiet: active on 3 or more days in the 14 before last, and on a third
// of that (or fewer) in the last 14.
export const wentQuiet = (recent, prior) => prior >= 3 && recent <= Math.floor(prior / 3);

// The summary: { from, today, days: [{ day, active }], weeks: [{ mon, active,
// features: { id: count } }], features: [{ id, label, weeks: [count], people:
// [count] }], people: [{ name, last, recent, prior, quiet, top }] }.
// people: the team's names now (usageTeam); others: accounts left out of it,
// passed through for the page to list; rename: an old name to the current one.
export function buildUsage(events, { now = Date.now(), people = [], others = [], rename = (n) => n, weeks = USAGE_WEEKS } = {}) {
  const today = teamDay(now);
  const from = usageFrom(now, weeks);
  const team = new Set(people);
  const dayList = [];
  for (let d = from; d <= today; d = addDays(d, 1)) dayList.push(d);
  const monList = Array.from({ length: weeks }, (_, i) => addDays(from, 7 * i));
  const ids = USAGE_FEATURES.map(([id]) => id);
  // name -> day -> feature -> count
  const by = new Map();
  for (const e of events || []) {
    if (!e || !ids.includes(e.feature)) continue;
    const name = rename(e.name || '');
    if (!team.has(name)) continue;
    const day = e.day || (Number.isFinite(e.at) ? teamDay(e.at) : '');
    if (!day || day < from || day > today) continue;
    if (!by.has(name)) by.set(name, new Map());
    const days = by.get(name);
    if (!days.has(day)) days.set(day, {});
    const f = days.get(day);
    f[e.feature] = (f[e.feature] || 0) + (e.n || 1);
  }
  const activeOn = (day) => [...by.values()].filter((d) => d.has(day)).length;
  const days = dayList.map((day) => ({ day, active: activeOn(day) }));
  const weekOf = (day) => monList.filter((m) => m <= day).pop();
  const weekRows = monList.map((mon) => {
    const end = addDays(mon, 6);
    const who = new Set();
    const features = Object.fromEntries(ids.map((id) => [id, 0]));
    const users = Object.fromEntries(ids.map((id) => [id, new Set()]));
    for (const [name, d] of by)
      for (const [day, f] of d) {
        if (day < mon || day > end) continue;
        who.add(name);
        for (const [id, n] of Object.entries(f)) {
          features[id] += n;
          users[id].add(name);
        }
      }
    return { mon, active: who.size, features, users: Object.fromEntries(ids.map((id) => [id, users[id].size])) };
  });
  const features = USAGE_FEATURES.map(([id, label]) => ({
    id,
    label,
    weeks: weekRows.map((w) => w.features[id]),
    people: weekRows.map((w) => w.users[id]),
  }));
  // Per person: the last day they did anything, and active days in the last
  // 14 days against the 14 before.
  const recentFrom = addDays(today, -13);
  const priorFrom = addDays(today, -27);
  const rows = people.map((name) => {
    const d = by.get(name) || new Map();
    const list = [...d.keys()].sort();
    const recent = list.filter((x) => x >= recentFrom).length;
    const prior = list.filter((x) => x >= priorFrom && x < recentFrom).length;
    const totals = {};
    for (const f of d.values()) for (const [id, n] of Object.entries(f)) totals[id] = (totals[id] || 0) + n;
    const top = Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([id]) => id);
    return { name, last: list.length ? list[list.length - 1] : null, recent, prior, quiet: wentQuiet(recent, prior), top };
  });
  rows.sort((a, b) => Number(b.quiet) - Number(a.quiet) || (b.last || '').localeCompare(a.last || '') || a.name.localeCompare(b.name));
  return {
    from,
    today,
    days,
    weeks: weekRows.map(({ mon, active, features: f }) => ({ mon, active, features: f })),
    features,
    people: rows,
    others,
    weekOfToday: weekOf(today),
  };
}

// ---------- barely used games (owner only) ----------
// Every casino, arcade and board game, with its plays in the last 30 days and
// the last time it was played, least played first. Fewer than 5 plays in 30
// days (or none) is "barely used", for the owner's Turn off (the Commands
// page's settings/team.commands.off; every game's command is its id).
// Pet games aren't here: the server keeps only their best scores, not plays.
export const BARELY = { days: 30, plays: 5 };
const CASINO_GAMES = {
  slots: ['🎰', 'Slots'],
  dice: ['🎲', 'Dice'],
  coinflip: ['🪙', 'Coin flip'],
  roulette: ['🎡', 'Roulette'],
  blackjack: ['🃏', 'Blackjack'],
  crash: ['🚀', 'Crash'],
  mines: ['💣', 'Mines'],
  highlow: ['🔼', 'High-low'],
  lottery: ['🎟️', 'Lottery'],
  jackpot: ['🎰', 'Daily jackpot'],
};
// [{ id, icon, label, group: 'casino' | 'arcade' }], casino first.
export const USAGE_GAMES = [
  ...CASINO.map((id) => ({ id, icon: CASINO_GAMES[id]?.[0] || '🎲', label: CASINO_GAMES[id]?.[1] || id, group: 'casino' })),
  ...MULTI.map((id) => ({ id, icon: ARCADE_ICON[id] || '🎲', label: ARCADE_LABEL[id] || id, group: id === 'challenge' ? 'casino' : 'arcade' })),
];
const GAME_IDS = new Set(USAGE_GAMES.map((g) => g.id));
// Pooled games: one card a round (lottery) or a day (jackpot), so their plays
// are the people in each draw (cmd.draw.people), not the cards.
export const POOLED = ['lottery', 'jackpot'];

// How a game that never got going ended (cmd.game.how): said no, called back,
// ran out of time, or its pet was gone.
export const CALLED_OFF = ['declined', 'cancelled', 'expired', 'gone'];

// One #arcade message as a play: a game card someone posted ({ game, at, n: 1 }),
// a lottery or jackpot draw ({ n: the people in it }), or null (anything else,
// Trotbot's other posts, a pooled game's card, a game called off).
export function playOf(m) {
  const game = m?.cmd?.name;
  if (!game || !GAME_IDS.has(game)) return null;
  const at = Number(m.at) || 0;
  if (POOLED.includes(game)) {
    const n = Math.floor(Number(m.cmd?.draw?.people) || 0);
    return m.cmd?.draw && n > 0 ? { game, at, n } : null;
  }
  if (m.bot || m.by === 'Trotbot' || !m.by) return null;
  if (CALLED_OFF.includes(m.cmd.game?.how)) return null;
  return { game, at, n: 1 };
}

// plays: [{ game, at, n? }] (n defaults to 1); totals: { game: all-time plays }
// (playTotals, optional; 0 when it isn't known). Returns [{ id, icon, label, group, plays, last,
// total, barely }] least played first (then the longest since played, never
// first), then by name. last: ms, or null for none in the 30 days.
export function gameUsage(plays = [], { now = Date.now(), totals = {}, days = BARELY.days, min = BARELY.plays } = {}) {
  const from = now - days * 86400000;
  const by = new Map(USAGE_GAMES.map((g) => [g.id, { plays: 0, last: null }]));
  for (const p of plays || []) {
    const row = p && by.get(p.game);
    const at = Number(p?.at);
    if (!row || !Number.isFinite(at) || at < from || at > now + 60000) continue;
    const n = p.n == null ? 1 : Math.max(0, Math.floor(Number(p.n) || 0));
    if (!n) continue;
    row.plays += n;
    row.last = Math.max(row.last || 0, at);
  }
  return USAGE_GAMES.map((g) => {
    const r = by.get(g.id);
    // Both count the same plays, so all time is never less than the 30 days
    // (it can be read a moment before a new one comes in).
    const known = Math.max(0, Math.floor(Number(totals?.[g.id]) || 0));
    const total = known && Math.max(known, r.plays);
    return { ...g, plays: r.plays, last: r.last, total, barely: r.plays < min };
  }).sort((a, b) => a.plays - b.plays || (a.last || 0) - (b.last || 0) || a.label.localeCompare(b.label));
}
// All-time plays per game, { game: plays }: the same plays, with no 30 days.
// (Not the bank docs' stats: they only count games with coins on them, and
// once for each player.)
export function playTotals(plays = []) {
  const out = {};
  for (const p of plays || []) if (p?.game) out[p.game] = (out[p.game] || 0) + (p.n ?? 1);
  return out;
}
