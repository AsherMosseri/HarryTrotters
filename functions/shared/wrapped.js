// Season Wrapped (4.0): a look back at the whole season, as a story of
// full-screen slides, for each person and for the team. Team management opens
// it at the end of the season (functions/wrapped.js); until then nobody sees
// anything, and managers can preview it to check the numbers.
//
// This file is the math and the words, with no Firebase or React in it, so
// the server, demo mode and the tests all use the same:
//
//   seasonFloor(now), defaultStart, seasonWindow(start, now)
//                           the season: from its start to the day it opens
//   computeWrapped(input)   every person's numbers and the team's, from the
//                           season's raw data (under current names)
//   slidesFor(me, team)     the story, slide by slide (empty ones left out)
//   titleFor(...)           a kind personality title from your own mix
//   shareCard(me, team, w)  the card shared in chat (functions/wrapped.js)
//
// Privacy: no DM is ever read (the server only reads team channels), a
// person's chat numbers are only their own messages and reactions, team
// totals count only channels everyone can see, and deleted messages never
// count. No ranks anywhere: personal slides compare you only to yourself.
// Your hours with the app open (appTime.js) are yours alone: onlyMyTime takes
// everyone else's out of what team management's preview gets.

import { HOUR, mergedMs } from './hours.js';
import { addDay, dayAdds, weekStart } from './streaks.js';
import { canBreak, weekCanBreak } from './school.js';
import { nextMidnight, sumCoins, teamDay, teamMidnight } from './coins.js';
import { seasonOf } from './matches.js';
import { coinsText } from './coinText.js';
import { levelOf, petsIn, stageOf, totalXp } from './pets.js';
import { petBests } from './arcadeHome.js';
import { appLine, appMs, appTimeLabel } from './appTime.js';

export const WRAPPED_DOC = 'wrapped'; // settings/wrapped: open or not, the season, its dates
export const WRAPPED_LINK = 'wrapped'; // a notification's open: opens the story
export const WRAPPED_POST = (sid) => `wrapped-${sid}`; // Trotbot's post in #general
export const WRAPPED_CONV = 'general';
// How long an opening (computing everyone's numbers) holds the lock before
// another tap may try again.
export const OPEN_LOCK_MS = 9 * 60000;
// Joined this many days after the team's first day: "You joined late".
export const LATE_DAYS = 28;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (s) => typeof s === 'string' && DAY_RE.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const timeOf = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : v instanceof Date ? v.getTime() : 0);
const first = (n) => String(n || '').split(' ')[0];

// ---------- the season window ----------
// The FTC season the app already uses (shared/matches.js seasonOf): it turns
// over in August, so a season's earliest start is August 1.
export const seasonFloor = (now) => `${seasonOf(now)}-08-01`;
// Is the season done, or close to it (April through July, the team's days)?
// Until then team management's Wrapped card is only in the account menu.
export const wrappedSeason = (now) => {
  const month = Number(teamDay(now).slice(5, 7));
  return month >= 4 && month <= 7;
};
// The default start: the first day anyone clocked in this season (the shifts),
// or August 1 when there's no shift yet. Team management can change it in the
// preview before opening.
export function defaultStart(now, firstShiftMs = 0) {
  const floor = seasonFloor(now);
  const day = firstShiftMs > 0 ? teamDay(firstShiftMs) : '';
  return day && day >= floor && day <= teamDay(now) ? day : floor;
}
// The season id (the FTC season's year, '2026'), from its first day.
export const seasonIdOf = (from) => String(seasonOf(teamMidnight(from) + 12 * HOUR));
// { from, to, fromMs, toMs, sid, days } for a start day and now (the day it
// opens is the last day), or { error }.
export function seasonWindow(start, now) {
  const today = teamDay(now);
  if (!isDay(start)) return { error: 'Pick the day the season started.' };
  if (start > today) return { error: 'The start can’t be in the future.' };
  if (start < addDay(today, -400)) return { error: 'That’s more than a season ago.' };
  const fromMs = teamMidnight(start);
  const toMs = Math.min(now, nextMidnight(today));
  return { from: start, to: today, fromMs, toMs, sid: seasonIdOf(start), days: dayCount(start, today) };
}
// Why this season can't be opened, in plain words ('' when it can): it starts
// the day it ends (an iPad's date picker fills in today by itself), or there's
// nothing in it. team: computeWrapped's numbers, when they're worked out.
export const emptySeason = (team) => !team || !['ms', 'tasks', 'logs', 'messages', 'matches', 'scouted', 'arcadeWins'].some((k) => team[k] > 0);
export function openProblem(win, team) {
  if (win.from >= win.to) return 'That’s today, so there’s no season to show yet. Pick the day the season started.';
  if (team !== undefined && emptySeason(team)) return `Nothing happened from ${rangeText(win.from, win.to).replace(' – ', ' to ')}, so there’s nothing to show. Pick an earlier day.`;
  return '';
}
export const dayCount = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000) + 1;
// "Sep 8, 2026 – Apr 20, 2027"
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
export const dayText = (day, year = true) => {
  if (!isDay(day)) return '';
  const [y, m, d] = day.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}${year ? `, ${y}` : ''}`;
};
export const weekdayText = (day) => {
  if (!isDay(day)) return '';
  const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
  return `${WEEKDAYS[wd].slice(0, -1)}, ${dayText(day, false)}`;
};
export const monthText = (month) => MONTHS_LONG[Number(String(month).slice(5, 7)) - 1] || '';
export const rangeText = (from, to) => `${dayText(from)} – ${dayText(to)}`;

// ---------- emoji ----------
const PICTO = /\p{Extended_Pictographic}/u;
const SKIN = /[\u{1F3FB}-\u{1F3FF}]/gu;
let segmenter = null;
// Every emoji in a text, in order (skin tones folded into the plain one).
export function emojisIn(text) {
  const s = String(text || '');
  if (!s || !PICTO.test(s)) return [];
  segmenter ||= typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
  const parts = segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
  return parts
    .filter((g) => PICTO.test(g) && !/^[\d#*]/.test(g))
    .map((g) => {
      const e = g.replace(SKIN, '').replace(/\uFE0F/g, '');
      // One spelling per emoji: ❤ and ❤️ are the same heart, shown as an emoji.
      return /\p{Emoji_Presentation}/u.test(e) ? e : `${e}\uFE0F`;
    });
}
const isEmojiKey = (k) => emojisIn(k).length === 1 && k.replace(/\uFE0F/g, '').length <= 12;

// ---------- areas (the lab log's, src/labLog.js AREAS) ----------
export const AREA_LABEL = { general: 'General', coding: 'Coding', mechanical: 'Mechanical', cad: 'CAD', electrical: 'Electrical', assembly: 'Assembly', outreach: 'Outreach' };
const AREA_OF_SUBTEAM = { Programming: 'coding', Mechanical: 'mechanical', CAD: 'cad', Electrical: 'electrical', Assembly: 'assembly' };
const areaOfSubteam = (s) => AREA_OF_SUBTEAM[s || ''] || 'general';

// ---------- lab time ----------
// One person's shifts, cut to the window and split at team midnights:
// Map day → [{ start, end }].
function dayPieces(shifts, fromMs, toMs) {
  const byDay = new Map();
  for (const s of shifts) {
    if (!Number.isFinite(s.start)) continue;
    let start = Math.max(s.start, fromMs);
    const end = Math.min(Math.max(s.start, s.end ?? toMs), toMs);
    if (end <= start) continue;
    for (let day = teamDay(start), i = 0; i < 400 && start < end; i++) {
      const next = nextMidnight(day);
      const piece = { start, end: Math.min(end, next), area: s.area || '' };
      byDay.set(day, [...(byDay.get(day) || []), piece]);
      start = next;
      day = teamDay(next);
    }
  }
  return byDay;
}
// Longest run of days in a row with time at the lab, and of weeks in a row,
// with the same rules as shared/streaks.js: days and weeks without school
// never break a run, a week off with lab time still adds a week, and from
// Dec 28 2026 a day off with lab time adds a day (dayAdds).
export function longestStreaks(days, from, to) {
  let daily = 0;
  let cur = 0;
  for (let d = from, i = 0; d <= to && i < 800; d = addDay(d, 1), i++) {
    if (days.has(d)) {
      if (dayAdds(d)) daily = Math.max(daily, ++cur);
    } else if (canBreak(d)) cur = 0;
  }
  const weeks = new Set([...days].map(weekStart));
  let weekly = 0;
  let run = 0;
  for (let w = weekStart(from), i = 0; w <= to && i < 120; w = addDay(w, 7), i++) {
    if (weeks.has(w)) weekly = Math.max(weekly, ++run);
    else if (weekCanBreak(w)) run = 0;
  }
  return { daily, weekly };
}
// The time two people were at the lab together (merged spans, two pointers).
function overlapMs(a, b) {
  let i = 0;
  let j = 0;
  let t = 0;
  while (i < a.length && j < b.length) {
    const s = Math.max(a[i][0], b[j][0]);
    const e = Math.min(a[i][1], b[j][1]);
    if (e > s) t += e - s;
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return t;
}
function mergedSpans(pieces) {
  const spans = pieces.map((p) => [p.start, p.end]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [s, e] of spans) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

// ---------- coins (read only: nothing here pays anything) ----------
// Coins earned in the window: tasks, lab time, games and quizzes, prizes
// (the earned lines a balance is made of, shared/coins.js), not gambling or gifts.
export const EARNED_KINDS = ['task', 'hours', 'award', 'prize'];
export function coinsEarned(lines, fromMs, toMs) {
  const keep = (lines || []).filter((x) => EARNED_KINDS.includes(x.kind) && x.amount > 0 && x.at >= fromMs && x.at < toMs);
  return sumCoins(keep);
}

// ---------- pets ----------
// Your top pet (the highest level), from your pets doc (shared/pets.js).
// shifts: all of yours (a pet's XP counts lab time since it was adopted).
export function petHighlight(person, doc, shifts = [], now = Date.now()) {
  let best = null;
  for (const pet of petsIn(doc)) {
    if (!pet || !pet.name || pet.dead || pet.diedAt) continue;
    const level = levelOf(totalXp(person, pet, shifts, now)).level;
    if (!best || level > best.level) best = { name: String(pet.name).slice(0, 40), species: pet.species || 'cat', level, stage: stageOf(level) };
  }
  return best;
}
// Your favorite pet game: the one you have the most bests in (the most
// difficulties played), with its best (Normal's when there is one).
export function petGameHighlight(doc) {
  const by = new Map();
  for (const b of petBests(doc)) by.set(b.game, [...(by.get(b.game) || []), b]);
  let pickGame = null;
  for (const [game, list] of by) if (!pickGame || list.length > by.get(pickGame).length) pickGame = game;
  if (!pickGame) return null;
  const list = by.get(pickGame);
  const b = list.find((x) => x.mode === 'normal') || list.reduce((m, x) => (x.value > m.value ? x : m), list[0]);
  return { game: b.game, name: b.name, value: b.value, text: b.text, mode: b.mode, modes: list.length };
}

// ---------- everything ----------
// input (all under current names, from the server's reads or demo mode):
//   window: seasonWindow(...)
//   people: the roster's names (who gets a Wrapped)
//   shifts: [{ person, start, end, subteam }]
//   tasks: [{ status, completedAt, assignees, deletedAt }]
//   logs: [{ person, day, photos, areas, workedWith }]
//   messages: [{ conv, priv, by, at, text, deleted, bot, cmd, photo, reactions }]
//             (team channels only; never DMs)
//   arcade: [{ id, at, by, cmd, deleted }] (#arcade's game cards) and
//   resultOf(m, me): shared/arcadeHome.js's
//   scout: [{ createdBy, createdAt, team }]
//   runs: [{ createdBy, date, type, drivers, auto, teleop, endgame, matchNumber }]
//   competitions: [{ name, start, end? }]
//   pets: { name: { name, species, level, stage } } (their top pet)
//   petGames: { name: { name, value, text } } (their favorite pet game)
//   coins: { name: coins earned }
//   results: settings/team.pastResults ({ [event code]: { rank: { rank, of, wins, losses, ties } } })
// Returns { team, people: { [name]: stats } }.
export function computeWrapped(input) {
  const w = input.window;
  const { fromMs, toMs, from, to } = w;
  const inWin = (ms) => ms >= fromMs && ms < toMs;
  const inDays = (d) => isDay(d) && d >= from && d <= to;
  const people = [...new Set((input.people || []).filter(Boolean))];
  const known = new Set(people);
  const mk = () => new Map(people.map((n) => [n, []]));

  // Lab time, per person and day, with each day's area from that day's log.
  const logsBy = mk();
  for (const l of input.logs || []) if (known.has(l.person) && inDays(l.day)) logsBy.get(l.person).push(l);
  const shiftsBy = mk();
  for (const s of input.shifts || []) if (known.has(s.person)) shiftsBy.get(s.person).push({ ...s, area: areaOfSubteam(s.subteam) });
  const lab = new Map();
  const teamDays = new Map(); // day → { ms, people: Set }
  const spansBy = new Map();
  for (const name of people) {
    const pieces = dayPieces(shiftsBy.get(name), fromMs, toMs);
    const logOn = new Map(logsBy.get(name).map((l) => [l.day, l]));
    const heat = {};
    const areas = {};
    const months = {};
    const weekdays = [0, 0, 0, 0, 0, 0, 0];
    let night = 0;
    let morning = 0;
    let busiest = null;
    const all = [];
    for (const [day, list] of pieces) {
      const ms = mergedMs(list, toMs);
      if (ms < 60000) continue;
      all.push(...list);
      heat[day] = Math.round(ms / 60000);
      const logAreas = (logOn.get(day)?.areas || []).filter((a) => AREA_LABEL[a]);
      if (logAreas.length) for (const a of logAreas) areas[a] = (areas[a] || 0) + ms / logAreas.length;
      else {
        const a = list[0].area || 'general';
        areas[a] = (areas[a] || 0) + ms;
      }
      const month = day.slice(0, 7);
      months[month] = (months[month] || 0) + ms;
      weekdays[new Date(`${day}T12:00:00Z`).getUTCDay()] += ms;
      const mid = teamMidnight(day);
      // Night: 7 PM to 5 AM; morning: 5 AM to noon.
      const late = [
        { start: mid, end: mid + 5 * HOUR },
        { start: mid + 19 * HOUR, end: mid + 24 * HOUR },
      ];
      const early = [{ start: mid + 5 * HOUR, end: mid + 12 * HOUR }];
      const cut = (spans) => mergedMs(spans.flatMap((span) => list.map((p) => ({ start: Math.max(p.start, span.start), end: Math.min(p.end, span.end) }))).filter((p) => p.end > p.start), toMs);
      night += cut(late);
      morning += cut(early);
      if (!busiest || ms > busiest.ms) busiest = { day, ms };
      const td = teamDays.get(day) || { ms: 0, people: new Set() };
      td.ms += ms;
      td.people.add(name);
      teamDays.set(day, td);
    }
    const ms = Object.values(heat).reduce((t, m) => t + m * 60000, 0);
    const days = new Set(Object.keys(heat));
    const streak = longestStreaks(days, from, to);
    const areaList = Object.entries(areas)
      .map(([id, v]) => ({ id, label: AREA_LABEL[id], ms: Math.round(v) }))
      .sort((a, b) => b.ms - a.ms || a.id.localeCompare(b.id));
    const monthList = Object.entries(months)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, ms: Math.round(v) }));
    const best = monthList.reduce((b, m) => (!b || m.ms > b.ms ? m : b), null);
    const before = best ? monthList[monthList.indexOf(best) - 1] || null : null;
    const wd = weekdays.indexOf(Math.max(...weekdays));
    spansBy.set(name, mergedSpans(all));
    lab.set(name, {
      ms,
      days: days.size,
      heat,
      streakDays: streak.daily,
      streakWeeks: streak.weekly,
      busiest: busiest && { day: busiest.day, ms: Math.round(busiest.ms) },
      topWeekday: ms > 0 ? WEEKDAYS[wd] : '',
      areas: areaList.slice(0, 5),
      topArea: areaList[0] && ms > 0 ? { ...areaList[0], share: Math.round((areaList[0].ms / ms) * 100) } : null,
      months: monthList,
      bestMonth: best && monthList.length > 1 ? { ...best, before: before ? before.ms : null, beforeMonth: before ? before.month : '' } : null,
      nightShare: ms > 0 ? Math.round((night / ms) * 100) : 0,
      morningShare: ms > 0 ? Math.round((morning / ms) * 100) : 0,
      firstDay: [...days].sort()[0] || '',
    });
  }

  // Worked with most: time at the lab together, and the people your logs
  // name (half an hour each). Only people you were with; never a ranking of you.
  const withBy = new Map(people.map((n) => [n, new Map()]));
  for (let i = 0; i < people.length; i++)
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i];
      const b = people[j];
      const t = overlapMs(spansBy.get(a), spansBy.get(b));
      if (t > 0) {
        withBy.get(a).set(b, (withBy.get(a).get(b) || 0) + t);
        withBy.get(b).set(a, (withBy.get(b).get(a) || 0) + t);
      }
    }
  for (const name of people)
    for (const l of logsBy.get(name))
      for (const o of new Set(l.workedWith || []))
        if (known.has(o) && o !== name) withBy.get(name).set(o, (withBy.get(name).get(o) || 0) + HOUR / 2);

  // Tasks finished (any assignee, once each), lab logs and their photos.
  const tasksBy = new Map(people.map((n) => [n, 0]));
  let teamTasks = 0;
  const teamTaskDays = {};
  const taskFirst = new Map();
  for (const t of input.tasks || []) {
    if (t.status !== 'done' || t.deletedAt) continue;
    const at = timeOf(t.completedAt);
    if (!inWin(at)) continue;
    teamTasks++;
    const td = teamDay(at);
    teamTaskDays[td] = (teamTaskDays[td] || 0) + 1;
    for (const n of new Set(t.assignees || []))
      if (known.has(n)) {
        tasksBy.set(n, tasksBy.get(n) + 1);
        const d = teamDay(at);
        if (!taskFirst.has(n) || d < taskFirst.get(n)) taskFirst.set(n, d);
      }
  }

  // Chat: your own messages in team channels (not deleted, not Trotbot's, not
  // game cards), the emoji in them and the reactions you gave. Team totals
  // count only channels everyone can see.
  const chat = new Map(people.map((n) => [n, { messages: 0, emoji: new Map(), photos: 0, reactions: 0, first: '' }]));
  let teamMessages = 0;
  let teamChatPhotos = 0;
  // The team's emoji: only channels everyone can see (never a private
  // channel, never a DM), like the other team totals.
  const teamEmoji = new Map();
  const bumpTeam = (e) => teamEmoji.set(e, (teamEmoji.get(e) || 0) + 1);
  for (const m of input.messages || []) {
    if (!m || m.deleted || !inWin(timeOf(m.at))) continue;
    // Reactions you gave (on anything that's still there).
    for (const [e, who] of Object.entries(m.reactions || {})) {
      if (!isEmojiKey(e) || !who || typeof who !== 'object') continue;
      for (const n of new Set(Object.values(who)))
        if (known.has(n)) {
          const c = chat.get(n);
          c.reactions++;
          const k = emojisIn(e)[0];
          c.emoji.set(k, (c.emoji.get(k) || 0) + 1);
          if (!m.priv) bumpTeam(k);
        }
    }
    if (m.bot || m.cmd || !known.has(m.by)) continue;
    const c = chat.get(m.by);
    c.messages++;
    const d = teamDay(timeOf(m.at));
    if (!c.first || d < c.first) c.first = d;
    if (m.photo) c.photos++;
    for (const e of emojisIn(m.text)) c.emoji.set(e, (c.emoji.get(e) || 0) + 1);
    if (!m.priv) {
      teamMessages++;
      if (m.photo) teamChatPhotos++;
      for (const e of emojisIn(m.text)) bumpTeam(e);
    }
  }

  // The Arcade: wins (from the game cards, shared/arcadeHome.js resultOf).
  const wins = new Map(people.map((n) => [n, new Map()]));
  const resultOf = input.resultOf || (() => null);
  for (const m of input.arcade || []) {
    if (!m || m.deleted || !inWin(timeOf(m.at))) continue;
    const r = resultOf(m, '');
    if (!r || !r.win || !known.has(r.who)) continue;
    const g = wins.get(r.who).get(r.game) || { game: r.game, title: r.title, icon: r.icon, wins: 0 };
    g.wins++;
    wins.get(r.who).set(r.game, g);
  }

  // Competition: scouting, the match log, matches and events.
  const scoutBy = new Map(people.map((n) => [n, { n: 0, teams: new Set(), days: new Set() }]));
  const teamTeams = new Set();
  let teamScouted = 0;
  for (const e of input.scout || []) {
    const at = timeOf(e.createdAt);
    if (!inWin(at)) continue;
    teamScouted++;
    if (Number(e.team) > 0) teamTeams.add(Number(e.team));
    if (!known.has(e.createdBy)) continue;
    const s = scoutBy.get(e.createdBy);
    s.n++;
    if (Number(e.team) > 0) s.teams.add(Number(e.team));
    s.days.add(teamDay(at));
  }
  const runs = (input.runs || []).filter((r) => inDays(r.date));
  const total = (r) => (Number(r.auto) || 0) + (Number(r.teleop) || 0) + (Number(r.endgame) || 0);
  const matchRuns = runs.filter((r) => r.type === 'match');
  const logsByRun = new Map(people.map((n) => [n, 0]));
  for (const r of runs) if (known.has(r.createdBy)) logsByRun.set(r.createdBy, logsByRun.get(r.createdBy) + 1);
  const comps = (input.competitions || []).filter((c) => c && isDay(c.start) && c.start <= to && (c.end || c.start) >= from);
  const compDays = (c) => {
    const out = [];
    for (let d = c.start, i = 0; d <= (c.end || c.start) && i < 7; d = addDay(d, 1), i++) out.push(d);
    return out;
  };
  const teamBest = matchRuns.reduce((b, r) => (!b || total(r) > total(b) ? r : b), null);
  const busiestTeam = [...teamDays].reduce((b, [day, v]) => (!b || v.people.size > b.people || (v.people.size === b.people && v.ms > b.ms) ? { day, people: v.people.size, ms: v.ms } : b), null);

  // Each person.
  const out = {};
  const raw = {};
  for (const name of people) {
    const L = lab.get(name);
    const c = chat.get(name);
    const sc = scoutBy.get(name);
    const atLab = new Set(Object.keys(L.heat));
    const there = (d) => atLab.has(d) || sc.days.has(d);
    const drove = (r) => (r.drivers || []).includes(name);
    const events = comps.filter((cp) => compDays(cp).some((d) => there(d) || runs.some((r) => r.date === d && drove(r)))).map((cp) => ({ name: cp.name, start: cp.start }));
    const mine = matchRuns.filter((r) => drove(r) || there(r.date));
    const best = mine.reduce((b, r) => (!b || total(r) > total(b) ? r : b), null);
    const emoji = [...c.emoji].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const withList = [...withBy.get(name)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3);
    const winList = [...wins.get(name).values()].sort((a, b) => b.wins - a.wins || a.game.localeCompare(b.game));
    const logs = logsBy.get(name);
    const logPhotos = logs.reduce((t, l) => t + (Array.isArray(l.photos) ? l.photos.length : 0), 0);
    const pet = input.pets?.[name] || null;
    const petGame = input.petGames?.[name] || null;
    const coins = Number(input.coins?.[name]) || 0;
    const firstDay = [L.firstDay, c.first, taskFirst.get(name), logs.map((l) => l.day).sort()[0], [...sc.days].sort()[0]].filter(Boolean).sort()[0] || '';
    const stats = {
      name,
      first: first(name),
      lab: L,
      work: {
        tasks: tasksBy.get(name),
        logs: logs.length,
        photos: logPhotos + c.photos,
        logPhotos,
        withMost: withList.map(([n, ms]) => ({ name: n, ms: Math.round(ms) })),
      },
      comp: {
        scouted: sc.n,
        teams: sc.teams.size,
        matchLogs: logsByRun.get(name),
        drove: matchRuns.filter(drove).length,
        best: best ? { total: total(best), date: best.date, label: best.matchNumber || '', auto: Number(best.auto) || 0, teleop: Number(best.teleop) || 0, endgame: Number(best.endgame) || 0 } : null,
        events,
      },
      fun: {
        pet: pet && pet.name ? { name: String(pet.name).slice(0, 40), species: pet.species || 'cat', level: Number(pet.level) || 1, stage: pet.stage || 'young' } : null,
        petGame: petGame && petGame.value > 0 ? petGame : null,
        arcadeWins: winList.reduce((t, g) => t + g.wins, 0),
        arcadeBest: winList[0] || null,
        coins: coins > 0 ? coins : 0,
        messages: c.messages,
        reactions: c.reactions,
        topEmoji: emoji[0] ? { e: emoji[0][0], n: emoji[0][1] } : null,
        emoji: emoji.slice(0, 5).map(([e, n]) => ({ e, n })),
      },
      app: { ms: appMs(input.appTime?.[name], from, to) },
      firstDay,
    };
    raw[name] = stats;
  }
  // Team averages, only to pick each person's title (never shown).
  const active = people.filter((n) => isActive(raw[n]));
  const avg = averages(active.map((n) => raw[n]));
  const teamFirst = active.map((n) => raw[n].firstDay).filter(Boolean).sort()[0] || from;
  for (const name of people) {
    const s = raw[name];
    const empty = !isActive(s);
    const late = !empty && s.firstDay && dayCount(teamFirst, s.firstDay) > LATE_DAYS + 1;
    out[name] = { ...s, empty, late: !!late, title: titleFor(s, avg) };
  }

  const teamMs = [...teamDays.values()].reduce((t, v) => t + v.ms, 0);
  const teamHeat = Object.fromEntries([...teamDays].map(([d, v]) => [d, Math.round(v.ms / 60000)]));
  const teamMonths = {};
  for (const [d, v] of teamDays) teamMonths[d.slice(0, 7)] = (teamMonths[d.slice(0, 7)] || 0) + v.ms;
  const team = {
    people: active.length,
    ms: Math.round(teamMs),
    labDays: teamDays.size,
    tasks: teamTasks,
    logs: people.reduce((t, n) => t + raw[n].work.logs, 0),
    photos: people.reduce((t, n) => t + raw[n].work.logPhotos, 0) + teamChatPhotos,
    messages: teamMessages,
    matches: matchRuns.length,
    practice: runs.filter((r) => (r.type || 'practice') === 'practice').length,
    best: teamBest ? { total: total(teamBest), date: teamBest.date, label: teamBest.matchNumber || '', auto: Number(teamBest.auto) || 0, teleop: Number(teamBest.teleop) || 0, endgame: Number(teamBest.endgame) || 0 } : null,
    scouted: teamScouted,
    teamsScouted: teamTeams.size,
    busiest: busiestTeam ? { day: busiestTeam.day, people: busiestTeam.people, ms: Math.round(busiestTeam.ms) } : null,
    heat: teamHeat,
    months: Object.entries(teamMonths)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, ms]) => ({ month, ms: Math.round(ms) })),
    arcadeWins: people.reduce((t, n) => t + raw[n].fun.arcadeWins, 0),
    pets: people.filter((n) => raw[n].fun.pet).length,
  };
  // For the team's interactive slides (Drive the season, trivia, the crew,
  // the mosaic): days, the team's emoji, titles (no numbers) and photos.
  const teamDayList = [...teamDays.keys()].sort();
  team.firstDay = teamDayList[0] || from;
  team.tasksByDay = teamTaskDays;
  team.matchesByDay = {};
  for (const r of matchRuns) team.matchesByDay[r.date] = (team.matchesByDay[r.date] || 0) + 1;
  const taskTop = Object.entries(teamTaskDays).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
  team.bestTaskDay = taskTop ? { day: taskTop[0], n: taskTop[1] } : null;
  team.topMonth = team.months.reduce((b, x) => (!b || x.ms > b.ms ? x : b), null);
  const emojiList = [...teamEmoji].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  team.topEmoji = emojiList[0] ? { e: emojiList[0][0], n: emojiList[0][1] } : null;
  team.emoji = emojiList.slice(0, 5).map(([e, n]) => ({ e, n }));
  const results = input.results && typeof input.results === 'object' ? input.results : {};
  team.events = comps
    .filter((c) => (c.end || c.start) <= to)
    .map((c) => {
      const r = c.code && results[c.code]?.rank;
      const rank = r && Number(r.rank) > 0 ? { rank: Number(r.rank), of: Number(r.of) || 0, wins: Number(r.wins) || 0, losses: Number(r.losses) || 0, ties: Number(r.ties) || 0 } : null;
      return { name: c.name, start: c.start, ...(rank && { result: rank }) };
    });
  // Everyone with a Wrapped, as name and title only (no numbers), in a
  // shuffled order (the app shuffles again each time).
  team.crew = shuffled(
    people.filter((n) => !out[n].empty).map((n) => ({ name: n, title: out[n].title.name, emoji: out[n].title.emoji })),
    `crew-${from}`,
  );
  team.photoUrls = photoList(logsInWin(input.logs, known, inDays));
  return { team, people: out };
}

// The season's lab log photos, newest first (only links the app can show).
export const MOSAIC_MAX = 60;
export const photoUrlOk = (u) => typeof u === 'string' && ((/^https:\/\/[^\s"'<>]+$/.test(u) && u.length <= 2000) || (/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/.test(u) && u.length <= 4000));
const logsInWin = (logs, known, inDays) => (logs || []).filter((l) => l && known.has(l.person) && inDays(l.day));
export function photoList(logs) {
  const out = [];
  const sorted = [...logs].sort((a, b) => b.day.localeCompare(a.day) || timeOf(b.at) - timeOf(a.at));
  for (const l of sorted)
    for (const p of Array.isArray(l.photos) ? l.photos : []) {
      const u = p && (p.thumbUrl || p.url);
      if (photoUrlOk(u) && !out.includes(u)) out.push(u);
      if (out.length >= MOSAIC_MAX) return out;
    }
  return out;
}
// A shuffle that's the same for the same key (no order of anything).
export function shuffled(list, key) {
  const a = [...list];
  let h = seed(key) || 1;
  for (let i = a.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    const j = h % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const isActive = (s) => s.lab.ms > 0 || s.work.tasks > 0 || s.work.logs > 0 || s.fun.messages > 0 || s.comp.scouted > 0 || s.comp.matchLogs > 0 || s.fun.arcadeWins > 0;

// ---------- titles ----------
// A personality title from your own mix of the season: whatever you did most
// of, next to what's usual on the team. Always kind, never a ranking (it never
// says how you compare, only what kind of season you had).
export const TITLES = {
  owl: { name: 'The Night Owl', emoji: '🦉', line: 'The lab lights stay on because of you.' },
  bird: { name: 'The Early Bird', emoji: '🐤', line: 'First one in, coffee optional.' },
  fixer: { name: 'The Fixer', emoji: '🔧', line: 'Tasks go in. Done comes out.' },
  scout: { name: 'The Scout', emoji: '🔭', line: 'You saw every robot coming.' },
  storyteller: { name: 'The Storyteller', emoji: '📓', line: 'Future you will thank you for those logs.' },
  regular: { name: 'The Lab Regular', emoji: '🏠', line: 'The lab basically saves your chair.' },
  streak: { name: 'The Streak Keeper', emoji: '🔥', line: 'Week after week, you showed up.' },
  hype: { name: 'The Hype Squad', emoji: '📣', line: 'You kept the chat alive.' },
  petpal: { name: 'The Pet Whisperer', emoji: '🐾', line: 'Your pet thinks you’re the best. It’s right.' },
  arcade: { name: 'The Arcade Legend', emoji: '🕹️', line: 'Game on. Always.' },
  camera: { name: 'The Photographer', emoji: '📸', line: 'The season, in your pictures.' },
  driver: { name: 'The Driver', emoji: '🎮', line: 'Hands on the controller when it counted.' },
  connector: { name: 'The Connector', emoji: '🤝', line: 'You made the team feel like a team.' },
  spark: { name: 'The Spark', emoji: '✨', line: 'Small start, big energy. Next season is yours.' },
};
const METRICS = {
  regular: (s) => s.lab.ms / HOUR,
  streak: (s) => s.lab.streakWeeks,
  fixer: (s) => s.work.tasks,
  storyteller: (s) => s.work.logs,
  camera: (s) => s.work.photos,
  connector: (s) => s.work.withMost.length && s.work.withMost[0].ms / HOUR,
  scout: (s) => s.comp.scouted,
  driver: (s) => s.comp.drove,
  hype: (s) => s.fun.messages,
  arcade: (s) => s.fun.arcadeWins,
  petpal: (s) => (s.fun.pet ? s.fun.pet.level : 0),
};
// The least that counts for a title (so one message isn't "The Hype Squad").
const MIN = { regular: 10, streak: 3, fixer: 5, storyteller: 4, camera: 4, connector: 5, scout: 5, driver: 2, hype: 20, arcade: 5, petpal: 5 };
export function averages(list) {
  const out = {};
  for (const [k, f] of Object.entries(METRICS)) {
    const vals = list.map(f).filter((v) => v > 0);
    out[k] = vals.length ? vals.reduce((t, v) => t + v, 0) / vals.length : 0;
  }
  return out;
}
export function titleFor(s, avg = {}) {
  let bestId = '';
  let best = 0;
  for (const [k, f] of Object.entries(METRICS)) {
    const v = Number(f(s)) || 0;
    if (v < MIN[k]) continue;
    const r = v / Math.max(avg[k] || 0, MIN[k]);
    if (r > best) {
      best = r;
      bestId = k;
    }
  }
  // Mostly at night (or mornings), with real time at the lab: that's who you are.
  if (s.lab.ms >= 10 * HOUR && s.lab.nightShare >= 40) bestId = 'owl';
  else if (s.lab.ms >= 10 * HOUR && s.lab.morningShare >= 45 && bestId !== 'fixer') bestId = 'bird';
  const id = bestId || 'spark';
  return { id, ...TITLES[id] };
}

// ---------- words ----------
const hrs = (ms) => Math.round((ms / HOUR) * 10) / 10;
export const hoursNum = (ms) => {
  const h = hrs(ms);
  return h >= 100 ? String(Math.round(h)) : h.toFixed(1).replace(/\.0$/, '');
};
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
// A small stable number from a name, so the same person always gets the same lines.
export function seed(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
const pick = (list, key) => list[seed(key) % list.length];

// Hours: the playful line and a fun comparison.
export function hoursLines(ms, key = '') {
  const h = hrs(ms);
  const days = Math.round((h / 24) * 10) / 10;
  const movies = Math.floor(h / 2);
  const tease =
    h >= 150
      ? pick(['Your bed filed a missing person report.', 'Your bed misses you.', 'At this point the lab should charge you rent.'], key)
      : h >= 60
        ? pick(['Your bed misses you.', 'The robot knows your footsteps.', 'The lab chairs know your name.'], key)
        : h >= 20
          ? pick(['Solid. The robot noticed.', 'That’s real time, and it shows.', 'The lab was glad to see you.'], key)
          : pick(['Every hour counted.', 'Quality over quantity.', 'Short visits, real work.'], key);
  return {
    big: hoursNum(ms),
    inDays: days >= 1 ? `That’s ${days} whole days.` : `That’s ${Math.max(1, Math.round(h * 60))} minutes.`,
    tease,
    compare: movies >= 2 ? `Or ${plural(movies, 'movie')} back to back.` : '',
  };
}
export function tasksLines(n, key = '') {
  const inches = n * 2;
  const feet = Math.round((inches / 12) * 10) / 10;
  return {
    compare: n >= 6 ? `Stacked like pizza boxes, that’s ${feet} feet of done.` : n > 0 ? `${plural(n, 'pizza box', 'pizza boxes')} of done. Still warm.` : '',
    tease: n >= 40 ? pick(['The task board is scared of you.', 'Done column? More like your column.'], key) : n >= 10 ? pick(['Look at that Done column go.', 'Checked, checked, checked.'], key) : 'Every one moved the robot forward.',
  };
}
export function messagesLines(n) {
  const pages = Math.round((n * 9) / 250);
  return pages >= 2 ? `About ${plural(pages, 'page')} of a novel, if novels had this many emoji.` : n > 0 ? 'Short and sweet.' : '';
}
// Three guesses for your hours (one is right), the same every time for you.
export function guessChoices(ms, key = '') {
  const h = Math.max(1, Math.round(ms / HOUR));
  const low = Math.max(1, Math.round(h * 0.55));
  const high = Math.max(low + 2, Math.round(h * 1.6));
  const set = [...new Set([low, h, high])];
  while (set.length < 3) set.push(set[set.length - 1] + 3);
  const order = seed(`${key}guess`) % 3;
  const list = [...set].sort((a, b) => a - b);
  // Rotate so the right one isn't always in the middle.
  const turned = [...list.slice(order), ...list.slice(0, order)];
  return { choices: turned, answer: h };
}

// The preview's numbers, with nobody's hours in the app but the one looking's.
export const onlyMyTime = (people, me) => Object.fromEntries(Object.entries(people).map(([name, { app, ...x }]) => [name, name === me ? { app, ...x } : x]));

// ---------- the story ----------
// Each slide: { id, group, kind (its layout and motion), ...what it shows }.
// Empty ones are left out; someone with nothing gets a warm slide instead.
export const GROUPS = [
  ['intro', 'Hello'],
  ['lab', 'Lab time'],
  ['work', 'Work'],
  ['comp', 'Competition'],
  ['fun', 'Fun'],
  ['team', 'The team'],
  ['end', 'Your season'],
];
export function slidesFor(me, team, win) {
  const s = [];
  const add = (x) => s.push(x);
  const key = me?.name || '';
  add({ id: 'intro', group: 'intro', kind: 'intro', from: win?.from || '', to: win?.to || '', days: win ? dayCount(win.from, win.to) : 0, late: !!me?.late, firstDay: me?.firstDay || '', empty: !!me?.empty });
  if (me && !me.empty) {
    const L = me.lab;
    if (L.ms >= HOUR) {
      add({ id: 'lab-guess', group: 'lab', kind: 'guess', ...guessChoices(L.ms, key) });
      add({ id: 'lab-hours', group: 'lab', kind: 'count', ms: L.ms, days: L.days, ...hoursLines(L.ms, key) });
    } else if (L.ms > 0) add({ id: 'lab-hours', group: 'lab', kind: 'count', ms: L.ms, days: L.days, ...hoursLines(L.ms, key) });
    if (L.days >= 2) add({ id: 'lab-streak', group: 'lab', kind: 'heat', heat: L.heat, from: win?.from, to: win?.to, weeks: L.streakWeeks, daily: L.streakDays });
    if (L.busiest && L.days >= 2) add({ id: 'lab-busiest', group: 'lab', kind: 'busiest', day: L.busiest.day, ms: L.busiest.ms, weekday: L.topWeekday });
    if (L.topArea && L.areas.length) add({ id: 'lab-area', group: 'lab', kind: 'donut', areas: L.areas, top: L.topArea });
    if (L.bestMonth) add({ id: 'lab-month', group: 'lab', kind: 'bars', months: L.months, best: L.bestMonth });
    const W = me.work;
    if (W.tasks > 0) add({ id: 'work-tasks', group: 'work', kind: 'stack', n: W.tasks, ...tasksLines(W.tasks, key) });
    if (W.logs > 0 || W.photos > 0) add({ id: 'work-logs', group: 'work', kind: 'polaroid', logs: W.logs, photos: W.photos });
    if (W.withMost.length) add({ id: 'work-with', group: 'work', kind: 'avatars', people: W.withMost });
    const C = me.comp;
    if (C.scouted > 0) add({ id: 'comp-scout', group: 'comp', kind: 'scope', n: C.scouted, teams: C.teams });
    if (C.matchLogs > 0) add({ id: 'comp-log', group: 'comp', kind: 'tally', n: C.matchLogs, drove: C.drove });
    if (C.best) add({ id: 'comp-best', group: 'comp', kind: 'scoreboard', best: C.best });
    if (C.events.length) add({ id: 'comp-events', group: 'comp', kind: 'tickets', events: C.events });
    const F = me.fun;
    if (F.pet) add({ id: 'fun-pet', group: 'fun', kind: 'pet', pet: F.pet, game: F.petGame });
    if (F.arcadeWins > 0) add({ id: 'fun-arcade', group: 'fun', kind: 'pixel', wins: F.arcadeWins, best: F.arcadeBest });
    if (F.coins > 0) add({ id: 'fun-coins', group: 'fun', kind: 'coins', coins: F.coins, text: coinsText(F.coins) });
    if (F.messages > 0 || F.topEmoji) add({ id: 'fun-chat', group: 'fun', kind: 'emoji', messages: F.messages, emoji: F.topEmoji, list: F.emoji, reactions: F.reactions, line: messagesLines(F.messages) });
    if (me.app?.ms >= 60000) add({ id: 'fun-app', group: 'fun', kind: 'phone', ms: me.app.ms, when: appTimeLabel(win?.sid), line: appLine(me.app.ms) });
  } else add({ id: 'warm', group: 'intro', kind: 'warm' });
  if (team && team.people > 0) {
    add({ id: 'team-drive', group: 'team', kind: 'drive', ...driveFor(team, win) });
    add({ id: 'team-build', group: 'team', kind: 'build', parts: robotParts(team) });
    const questions = triviaFor(team, key);
    if (questions.length) add({ id: 'team-trivia', group: 'team', kind: 'trivia', questions });
    if (team.crew?.length) add({ id: 'team-crew', group: 'team', kind: 'crew', crew: team.crew });
    add({ id: 'team-mosaic', group: 'team', kind: 'mosaic', photos: (team.photoUrls || []).filter(photoUrlOk).slice(0, MOSAIC_MAX), crew: (team.crew || []).map((c) => c.name) });
  }
  if (me && !me.empty) add({ id: 'title', group: 'end', kind: 'title', title: me.title });
  add({ id: 'summary', group: 'end', kind: 'summary' });
  return s;
}

// ---------- the team's slides ----------
const ordinal = (n) => {
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
};
export const resultText = (r) => (r && r.rank > 0 ? `Finished ${ordinal(r.rank)}${r.of > 0 ? ` of ${r.of}` : ''}${r.wins + r.losses + r.ties > 0 ? ` · ${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''} record` : ''}` : '');
const clampDay = (d, from, to) => (d < from ? from : d > to ? to : d);
// Drive the season: the road from the first lab day to the day it opened,
// the moments along it (by date), and the team's totals day by day for the
// dashboard (they tick up as the robot drives).
export function driveFor(team, win) {
  const to = win?.to || team.firstDay;
  const from = team.firstDay && team.firstDay <= to ? team.firstDay : win?.from || to;
  const m = [];
  const at = (day) => clampDay(day, from, to);
  m.push({ id: 'first', day: from, icon: '🔑', title: 'Day one', line: `${weekdayText(from)}. The first lab day of the season.` });
  for (const e of team.events || []) if (isDay(e.start)) m.push({ id: `event-${e.start}`, day: at(e.start), icon: '🏟️', title: e.name, line: resultText(e.result) || 'We showed up and competed. 💪' });
  if (team.busiest?.people > 1) m.push({ id: 'packed', day: at(team.busiest.day), icon: '👥', title: 'Packed house', line: `${team.busiest.people} of us at the lab at once. Elbow room: none.` });
  if (team.best) m.push({ id: 'best', day: at(team.best.date), icon: '🏆', title: 'Best match', line: `${team.best.total} points${team.best.label ? ` in ${team.best.label}` : ''}. What a match.` });
  if (team.topMonth && team.months?.length > 1) m.push({ id: 'month', day: at(`${team.topMonth.month}-15`), icon: '📈', title: `${monthText(team.topMonth.month)} mode`, line: `Our biggest month: ${hoursNum(team.topMonth.ms)} hours together.` });
  if (team.bestTaskDay?.n >= 2) m.push({ id: 'tasks', day: at(team.bestTaskDay.day), icon: '✅', title: 'Done-est day', line: `${team.bestTaskDay.n} tasks finished in one day.` });
  m.push({ id: 'end', day: to, icon: '🎁', title: 'Wrapped!', line: 'And here we are. What a ride.' });
  m.sort((a, b) => a.day.localeCompare(b.day) || (a.id === 'first' ? -1 : b.id === 'first' ? 1 : a.id === 'end' ? 1 : b.id === 'end' ? -1 : 0));
  return { from, to, moments: m, heat: team.heat || {}, tasksByDay: team.tasksByDay || {}, matchesByDay: team.matchesByDay || {}, totals: { ms: team.ms, tasks: team.tasks, matches: team.matches } };
}
// Build the robot: each part unlocks one of the team's numbers.
export function robotParts(team) {
  const n = (v) => Number(v) || 0;
  const fmt = (v) => n(v).toLocaleString('en-US');
  const hoursText = (ms) => (ms / HOUR >= 100 ? Math.round(ms / HOUR).toLocaleString('en-US') : hoursNum(ms));
  const part = (id, name, value, label, line, none) => ({ id, name, value: id === 'battery' ? hoursText(n(value)) : fmt(value), label, line: n(value) > 0 ? line : none });
  return [
    part('chassis', 'Chassis', team.labDays, team.labDays === 1 ? 'day at the lab' : 'days at the lab', 'Built on a lot of showing up.', 'Every robot starts with a frame.'),
    part('wheels', 'Wheels', team.matches, team.matches === 1 ? 'match played' : 'matches played', 'Every match, rolled.', 'Ready to roll next season.'),
    part('battery', 'Battery', team.ms, 'hours in the lab', 'Fully charged by all that lab time.', 'Charging up for next season.'),
    part('arm', 'Arm', team.tasks, team.tasks === 1 ? 'task finished' : 'tasks finished', 'This arm moved the whole task board.', 'Reaching for next season.'),
    part('claw', 'Claw', team.teamsScouted, team.teamsScouted === 1 ? 'team scouted' : 'teams scouted', 'Grabbed notes on every robot we saw.', 'Ready to grab some notes.'),
    part('camera', 'Camera', team.photos, team.photos === 1 ? 'photo' : 'photos', 'Snap, snap, snap. The season, saved.', 'Lens cap still on. Next season!'),
    part('sign', 'Number plate', team.logs, team.logs === 1 ? 'lab log' : 'lab logs', 'Every log is part of our story.', 'The story starts here.'),
  ];
}
// Team trivia: up to three quick questions with believable wrong answers
// (never the right one), the same for the same person each time.
const FALLBACK_EMOJI = ['😂', '👍', '🔥', '🎉', '🤖', '💯', '🙌', '✅'];
export function triviaFor(team, key = '') {
  const qs = [];
  const nums = (right, ups) => {
    const out = [];
    for (const k of ups) {
      let v = Math.max(1, Math.round(right * k));
      while (v === right || out.includes(v)) v += right >= 20 ? 5 : 1;
      out.push(v);
    }
    return out;
  };
  // What day was the lab most packed? Other real lab days as the wrong ones.
  if (team.busiest?.people > 1) {
    const others = Object.keys(team.heat || {})
      .filter((d) => d !== team.busiest.day)
      .sort((a, b) => Math.abs(dayCount(a, team.busiest.day)) - Math.abs(dayCount(b, team.busiest.day)) || a.localeCompare(b));
    const pickD = [others[Math.floor(others.length * 0.3)], others[Math.floor(others.length * 0.7)]].filter(Boolean);
    if (new Set(pickD).size === 2) qs.push({ id: 'packed', q: 'What day was the lab the most packed?', answer: weekdayText(team.busiest.day), wrong: pickD.map(weekdayText), say: `${team.busiest.people} of us, all at once.` });
  }
  if (team.topEmoji) {
    const wrong = [...(team.emoji || []).slice(1).map((x) => x.e), ...FALLBACK_EMOJI].filter((e, i, l) => e !== team.topEmoji.e && l.indexOf(e) === i).slice(0, 2);
    qs.push({ id: 'emoji', q: 'What was the team’s most used emoji?', answer: team.topEmoji.e, wrong, say: `Used ${team.topEmoji.n.toLocaleString('en-US')} times in the team chat.`, big: true });
  }
  if (team.best?.total > 0) qs.push({ id: 'best', q: 'What was our best match score?', answer: String(team.best.total), wrong: nums(team.best.total, [0.78, 1.17]).map(String), say: `${team.best.total} points${team.best.label ? ` in ${team.best.label}` : ''}. 🏆` });
  if (team.topMonth && team.months?.length >= 3) {
    const wrong = team.months.filter((x) => x.month !== team.topMonth.month).sort((a, b) => b.ms - a.ms || a.month.localeCompare(b.month)).slice(0, 2).map((x) => monthText(x.month));
    if (wrong.length === 2) qs.push({ id: 'month', q: 'Which month had the most lab hours?', answer: monthText(team.topMonth.month), wrong, say: `${hoursNum(team.topMonth.ms)} hours in ${monthText(team.topMonth.month)}.` });
  }
  const hours = Math.round(team.ms / HOUR);
  if (hours >= 5) qs.push({ id: 'hours', q: 'About how many hours did we spend at the lab together?', answer: hours.toLocaleString('en-US'), wrong: nums(hours, [0.6, 1.45]).map((v) => v.toLocaleString('en-US')), say: 'That’s a lot of lab time. 🐴' });
  if (team.tasks >= 3) qs.push({ id: 'tasks', q: 'How many tasks did the team finish?', answer: team.tasks.toLocaleString('en-US'), wrong: nums(team.tasks, [0.62, 1.4]).map((v) => v.toLocaleString('en-US')), say: 'Done, done and done. ✅' });
  return qs.slice(0, 3).map((x) => {
    const choices = [x.answer, ...x.wrong.filter((w) => w !== x.answer)].slice(0, 3);
    return { id: x.id, q: x.q, say: x.say, big: !!x.big, answer: x.answer, choices: shuffled(choices, `${key}-${x.id}`) };
  });
}

// The season in numbers (only what's there).
export function teamNumbers(team) {
  return [
    ['⏱️', hoursNum(team.ms), 'hours at the lab'],
    ['✅', team.tasks.toLocaleString('en-US'), 'tasks finished'],
    ['📓', team.logs.toLocaleString('en-US'), 'lab logs'],
    ['🏁', team.matches.toLocaleString('en-US'), 'matches played'],
    ['🔭', team.teamsScouted.toLocaleString('en-US'), 'teams scouted'],
    ['💬', team.messages.toLocaleString('en-US'), 'messages'],
    ['📸', team.photos.toLocaleString('en-US'), 'photos'],
    ['🏟️', team.events.length.toLocaleString('en-US'), team.events.length === 1 ? 'event' : 'events'],
  ].filter(([, v]) => v !== '0');
}
// Your top stats for the summary card and the saved picture (up to four).
export function topStats(me) {
  if (!me || me.empty) return [];
  const out = [];
  if (me.lab.ms > 0) out.push(['⏱️', hoursNum(me.lab.ms), 'hours at the lab']);
  if (me.work.tasks > 0) out.push(['✅', String(me.work.tasks), me.work.tasks === 1 ? 'task finished' : 'tasks finished']);
  if (me.lab.streakWeeks > 1) out.push(['🔥', String(me.lab.streakWeeks), 'weeks in a row']);
  if (me.comp.scouted > 0) out.push(['🔭', String(me.comp.scouted), 'matches scouted']);
  if (me.work.logs > 0) out.push(['📓', String(me.work.logs), me.work.logs === 1 ? 'lab log' : 'lab logs']);
  if (me.fun.arcadeWins > 0) out.push(['🕹️', String(me.fun.arcadeWins), me.fun.arcadeWins === 1 ? 'Arcade win' : 'Arcade wins']);
  if (me.fun.messages > 0) out.push(['💬', me.fun.messages.toLocaleString('en-US'), 'messages']);
  return out.slice(0, 4);
}

// ---------- the share card (functions/wrapped.js posts it) ----------
// Built from the stored numbers only: what it says is what the server worked out.
export const shareKey = (sid) => `wrapped-${sid}`;
export const shareMsgId = (sid, pid) => `wrapped-${sid}-${pid}`.slice(0, 140);
export function shareCard(me, win) {
  const stats = topStats(me).map(([icon, value, label]) => ({ icon, value, label }));
  const title = me?.title || TITLES.spark;
  return {
    kind: 'wrapped',
    icon: title.emoji,
    title: `Season Wrapped ${win.sid}`,
    persona: title.name,
    line: `${first(me.name)}’s season: ${title.name}`,
    stats,
    from: win.from,
    to: win.to,
    sid: win.sid,
    button: 'Watch yours',
    open: WRAPPED_LINK,
  };
}
// Trotbot's post in #general when it opens.
export function newsCard(win) {
  return {
    kind: 'wrapped',
    news: true,
    icon: '🎁',
    title: `Season Wrapped ${win.sid}`,
    line: 'The season Wrapped is here! Your season, slide by slide.',
    from: win.from,
    to: win.to,
    sid: win.sid,
    button: 'Watch yours',
    open: WRAPPED_LINK,
  };
}
// The notification everyone gets.
export const openNote = (win) => ({
  type: 'announcement',
  title: 'The season Wrapped is here 🎁',
  body: `Your ${win.sid} season, slide by slide. Tap to watch.`,
  open: WRAPPED_LINK,
  tag: `wrapped-${win.sid}`,
});
