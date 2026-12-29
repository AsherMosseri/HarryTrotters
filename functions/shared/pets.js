// Pets (H3) and the team mascot. Everything here is plain math on the team's
// data, the same in the app, demo mode and on the server:
//
// - A pet grows (levels) with XP: its owner's lab time since adoption
//   (every full 15 minutes of a day's lab time, overlaps once, 10 h a day at
//   most, like coins, plus a little extra for each school day at the lab),
//   and since 3.12 also pet games and feeding (shared/petxp.js; the server
//   keeps that part on the pet as xpEarned). Coins never buy levels.
// - It has two needs, food and fun (0–100), that slowly run down. Pet items
//   from the market fill them; the server records each one on the pet's doc
//   (pets/{personId}, written only by the server), so a phone can't fake them.
// - Its mood comes from those needs and from showing up: it misses you after
//   a few school days away. Since 3.3 a pet left with no food and no fun
//   for a week dies (shared/petdeath.js has that rule).
//
// The mascot (the team's robot on Today) runs on the whole team's last five
// school days: lab hours, tasks finished, lab logs, and teammates on a streak.

import { nextMidnight, teamDay, teamMidnight } from './coins.js';
import { addDay, shiftDays, streaksOf } from './streaks.js';
import { canBreak, isSchoolDay, isTeamDay, wasExamDay } from './school.js';
import { sameName } from './team.js';

// food: what it likes best (on its card and in "Pet items"; any item still
// feeds any pet, this is just for fun).
export const SPECIES = [
  { id: 'cat', name: 'Cat', food: 'tuna' },
  { id: 'dog', name: 'Dog', food: 'peanut butter biscuits' },
  { id: 'bunny', name: 'Bunny', food: 'carrot tops' },
  { id: 'fox', name: 'Fox', food: 'blackberries' },
  { id: 'owl', name: 'Owl', food: 'crunchy crickets' },
  { id: 'frog', name: 'Frog', food: 'fruit flies' },
  { id: 'panda', name: 'Panda', food: 'bamboo shoots' },
  { id: 'monkey', name: 'Proboscis monkey', food: 'mango leaves' },
  { id: 'cassowary', name: 'Cassowary', food: 'figs' },
  { id: 'redpanda', name: 'Red panda', food: 'bamboo leaves' },
  { id: 'hedgehog', name: 'Hedgehog', food: 'mealworms' },
  { id: 'chicken', name: 'Chicken', food: 'corn' },
  // also: other words for it, so "Request a pet" knows it's already here.
  { id: 'gem', name: 'Gem', food: 'sunshine', also: ['gemstone', 'crystal', 'jewel', 'green amethyst', 'prasiolite'] },
  { id: 'goat', name: 'Goat', food: 'clover', also: ['billy goat', 'nanny goat', 'pygmy goat'] },
  { id: 'molerat', name: 'Naked mole rat', food: 'sweet potato', also: ['mole rat', 'mole-rat', 'naked mole-rat', 'sand puppy'] },
  { id: 'starmole', name: 'Star-nosed mole', food: 'earthworms', also: ['star nosed mole', 'starnosed mole', 'mole'] },
  { id: 'goldendoodle', name: 'Goldendoodle', food: 'pupcakes', also: ['doodle', 'golden doodle', 'groodle'] },
  { id: 'pig', name: 'Pig', food: 'apples', also: ['piggy', 'hog', 'piglet', 'swine', 'potbellied pig', 'pot-bellied pig'] },
];
export const isSpecies = (id) => SPECIES.some((s) => s.id === id);
// Kinds of pet that came with 4.0 (3.13): adopted only once 4.0 is on for you.
export const V4_SPECIES = ['pig'];
export const speciesFor = (v4) => (v4 ? SPECIES : SPECIES.filter((s) => !V4_SPECIES.includes(s.id)));
export const speciesOf = (id) => SPECIES.find((s) => s.id === id) || null;

// Pet items (sold in the market). food/fun: how much each fills.
export const PET_ITEMS = [
  { id: 'snack', name: 'Snack', desc: 'A quick bite.', price: 4, food: 25 },
  { id: 'meal', name: 'Full meal', desc: 'Fills it right up.', price: 9, food: 60 },
  { id: 'toy', name: 'New toy', desc: 'Something to chase.', price: 5, fun: 30 },
  { id: 'park', name: 'Trip to the park', desc: 'A whole afternoon out.', price: 10, fun: 60 },
  { id: 'treat', name: 'Treat', desc: 'A bit of both.', price: 6, food: 15, fun: 15 },
];
export const petItem = (id) => PET_ITEMS.find((x) => x.id === id) || null;

// How much each need runs down a day, and where a new pet starts.
export const DECAY = { food: 15, fun: 12 };
export const START_NEED = 80;
// Over this, a need is full: the market won't sell more of what fills it
// (unless you feed a full pet anyway, below).
export const FULL = 95;
// Overfeeding (3.2.14): a full pet can be fed anyway, and food then goes past
// 100, up to STUFFED. Past CHUBBY it looks rounder, past VERY_CHUBBY rounder
// still, until it runs back down (15 a day). Fun still stops at 100.
export const STUFFED = 160;
export const CHUBBY = 105;
export const VERY_CHUBBY = 130;
const DAY = 86400000;
const TOP = { food: STUFFED, fun: 100 };
const clamp = (n, top = 100) => Math.max(0, Math.min(top, n));

// A need right now: stored as { v, at } and running down since then.
export function needNow(pet, key, now = Date.now()) {
  const n = pet?.[key];
  if (!n || !Number.isFinite(n.v)) return 0;
  return Math.round(clamp(n.v - (DECAY[key] * Math.max(0, now - (n.at || now))) / DAY, TOP[key] || 100));
}
// Does this item fill nothing that isn't full (food and fun right now)? Then
// feeding it is overfeeding: food past 100 (shared by the app's buttons).
export function overfeeds(item, food, fun) {
  const fills = (k, have) => (item?.[k] || 0) > 0 && have < FULL;
  return !fills('food', food) && !fills('fun', fun);
}
// An item that only adds fun (a toy, a park trip) when fun is already full:
// it would change nothing, so it isn't sold (shared by the app's buttons).
export const funFull = (pet, item, now = Date.now()) => !(item?.food > 0) && (item?.fun || 0) > 0 && needNow(pet, 'fun', now) >= FULL;
// 0 (normal), 1 (chubby) or 2 (very chubby), from food right now.
export const chubbyOf = (food) => (food >= VERY_CHUBBY ? 2 : food >= CHUBBY ? 1 : 0);

// A pet after an item: { food, fun } as stored ({ v, at }), or { error }.
// With 4.0 (v4: the owner, or everyone once it launches) a full pet can always
// be fed (it still costs coins): when the item fills nothing that isn't full,
// its food goes past 100, up to STUFFED (and stays there once stuffed), and
// fun stays at 100; `extra` changes nothing. Before 4.0 (v4 false, the rules
// from 3.12): a full pet refuses it ("is full"), unless it's food and the
// app asked to feed it anyway (extra: food past 100, up to STUFFED, until it
// can't eat another bite). The caller says which (shared code stays pure).
export function careAfter(pet, item, now = Date.now(), { extra = false, v4 = true } = {}) {
  if (!pet) return { error: 'Adopt a pet first.' };
  if (!item) return { error: 'That isn’t a pet item.' };
  const food = needNow(pet, 'food', now);
  const fun = needNow(pet, 'fun', now);
  if (!v4 && overfeeds(item, food, fun)) {
    if (!extra || !(item.food > 0)) return { error: `${pet.name || 'Your pet'} is full.`, body: 'Save your coins for when it needs something.' };
    if (food >= STUFFED - 5) return { error: `${pet.name || 'Your pet'} can’t eat another bite.`, body: 'Wait a day or two.' };
    return {
      food: { v: clamp(food + item.food, STUFFED), at: now },
      fun: { v: clamp(fun + (item.fun || 0)), at: now },
    };
  }
  // A toy or park trip (fun, no food) for a pet whose fun is already full
  // can't do anything: refused before the sale, so no coins go (they used to
  // go, and fun stayed at 100). Food still feeds a full pet, below.
  if (funFull(pet, item, now)) return { error: `${pet.name || 'Your pet'}’s fun is already full.`, body: 'Save your coins for when it’s bored.' };
  if (overfeeds(item, food, fun))
    return {
      food: { v: Math.max(food, clamp(food + (item.food || 0), STUFFED)), at: now },
      fun: { v: clamp(fun + (item.fun || 0)), at: now },
    };
  // Ordinary feeding fills up to 100 (a pet already past it keeps what it has).
  return {
    food: { v: Math.max(food, clamp(food + (item.food || 0))), at: now },
    fun: { v: clamp(fun + (item.fun || 0)), at: now },
  };
}

// Growth: xp from lab time since adoption (shifts under current names; a
// shift running when the pet was adopted counts from then).
export const XP_PER_QUARTER = 1;
// A school day at the lab. Only the school calendar (shared/school.js
// isSchoolDay), not team management's meet days: pet levels decide pet
// battles, and the calendar work doesn't change any odds.
export const XP_PER_SCHOOL_DAY = 4;
const DAY_CAP_MIN = 600;
export function petXp(person, shifts = [], adoptedAt = 0, now = Date.now()) {
  const byDay = new Map();
  for (const s of shifts) {
    if (s.person !== person || !Number.isFinite(s.start)) continue;
    const end = s.end ?? now;
    if (end <= adoptedAt) continue;
    const start = Math.max(s.start, adoptedAt);
    const day = teamDay(start);
    byDay.set(day, [...(byDay.get(day) || []), [start, Math.min(end, now)]]);
  }
  let xp = 0;
  for (const [day, spans] of byDay) {
    // Overlapping shifts count once.
    spans.sort((a, b) => a[0] - b[0]);
    let ms = 0;
    let [cs, ce] = spans[0];
    for (const [s, e] of spans.slice(1)) {
      if (s <= ce) ce = Math.max(ce, e);
      else {
        ms += ce - cs;
        [cs, ce] = [s, e];
      }
    }
    ms += ce - cs;
    const minutes = Math.min(Math.max(0, ms / 60000), DAY_CAP_MIN);
    xp += Math.floor(minutes / 15) * XP_PER_QUARTER;
    if (minutes >= 15 && isSchoolDay(day)) xp += XP_PER_SCHOOL_DAY;
  }
  return xp;
}
// Level 2 at 6 xp (about an hour and a half), 3 at 24, 5 at 96 and 10 at 486,
// the curve it always had. Past level 10 (3.2), every level costs the same 60
// xp, about four 3-hour lab days (16 xp a day): level 30 at 1,686 (~105 lab
// days), the level 50 Royal crown at 2,886 (~180, about a school year) and the
// level 100 jersey at 5,886 (~370). Any xp is the same level or higher than
// before 3.2, never lower.
export const MAX_LEVEL = 100;
export const CURVE_BEND = 10;
export const XP_PER_LEVEL = 60;
// What a pet earned from games and feeding (3.12, shared/petxp.js), kept on
// the pet by the server; anything odd reads as 0.
export const XP_MAX = 1e7;
export function earnedXp(pet) {
  const n = pet?.xpEarned;
  return Number.isFinite(n) && n > 0 ? Math.min(XP_MAX, Math.floor(n)) : 0;
}
// A pet's whole XP: lab time since it came to its owner, plus what it earned.
export const totalXp = (person, pet, shifts = [], now = Date.now()) => petXp(person, shifts, pet?.adoptedAt || 0, now) + earnedXp(pet);
export const xpFor = (level) => (level <= CURVE_BEND ? 6 * (level - 1) ** 2 : xpFor(CURVE_BEND) + (level - CURVE_BEND) * XP_PER_LEVEL);
export function levelOf(xp) {
  const x = Math.max(0, Number(xp) || 0);
  const bend = xpFor(CURVE_BEND);
  const raw = x < bend + XP_PER_LEVEL ? 1 + Math.floor(Math.sqrt(x / 6)) : CURVE_BEND + Math.floor((x - bend) / XP_PER_LEVEL);
  const level = Math.min(MAX_LEVEL, raw);
  const from = xpFor(level);
  const to = level >= MAX_LEVEL ? from : xpFor(level + 1);
  return { level, xp, from, to, progress: to > from ? (xp - from) / (to - from) : 1 };
}
// How grown-up it looks: baby, young, grown.
export const stageOf = (level) => (level >= 6 ? 'grown' : level >= 3 ? 'young' : 'baby');

// School days since the owner was last at the lab (today not counted, so
// it doesn't miss you in the morning). Before any shift: since adoption.
// Weekends, days off, breaks and summer never count, and neither do team
// management's changes (a school day marked off, a meet day missed:
// shared/school.js canBreak).
export function schoolDaysAway(person, shifts = [], adoptedAt = 0, now = Date.now()) {
  const today = teamDay(now);
  const days = shiftDays(person, shifts, now);
  if (days.has(today)) return 0;
  const since = teamDay(adoptedAt || now);
  let away = 0;
  for (let d = addDay(today, -1), i = 0; i < 120 && d >= since; d = addDay(d, -1), i++) {
    if (days.has(d)) break;
    if (canBreak(d)) away++;
  }
  return away;
}

// Everything the app shows about a pet.
export function petState(pet, { shifts = [], now = Date.now() } = {}) {
  if (!pet) return null;
  const person = pet.person;
  const food = needNow(pet, 'food', now);
  const fun = needNow(pet, 'fun', now);
  const away = schoolDaysAway(person, shifts, pet.adoptedAt, now);
  const lab = petXp(person, shifts, pet.adoptedAt || 0, now);
  const earned = earnedXp(pet);
  const lv = levelOf(lab + earned);
  const score = Math.round((Math.min(food, 100) + fun) / 2 - Math.max(0, away - 2) * 15);
  const mood = score >= 60 ? 'happy' : score >= 30 ? 'ok' : 'sad';
  const needs = [];
  if (food < 30) needs.push('hungry');
  if (fun < 30) needs.push('bored');
  if (away >= 3) needs.push('misses the lab');
  return { ...lv, labXp: lab, earnedXp: earned, stage: stageOf(lv.level), food, fun, away, score, mood, needs, chubby: chubbyOf(food) };
}

// "Biscuit is hungry and bored", "Biscuit misses the lab", for the profile.
// (It said "misses you", which next to a full bowl read as a mistake: it means
// three school days with no lab time. Days off and breaks never count.)
export function moodLine(name, st) {
  if (!st) return '';
  const wants = [st.food < 30 && 'hungry', st.fun < 30 && 'bored'].filter(Boolean);
  const line = wants.length ? `${name} is ${wants.join(' and ')}` : '';
  if (st.away >= 3) return line ? `${line}, and misses the lab` : `${name} misses the lab`;
  const plump = st.chubby === 2 ? ' and very chubby' : st.chubby === 1 ? ' and a little chubby' : '';
  return line || (st.mood === 'happy' ? `${name} is happy${plump}` : `${name} is doing OK${plump}`);
}

// The mascot: how the team's last five school days went, against goals for
// five school days. Only school days count (shared/school.js), so a weekend
// never drains it: Saturday, Sunday and Monday morning all judge the same 5
// school days, and anything done on a weekend or a day off still helps. On a
// break (5+ days in a row without school: Thanksgiving, winter and spring
// break, summer) the robot is resting: it keeps the charge it had on the last
// school day, still counts what the team does over the break, and asks for
// nothing. On a school day it shows the better of this morning's charge and
// today with the 4 school days before, so a quiet morning doesn't drain it.
// Goals are for 5 school days; with fewer to look back on (the start of the
// school year) they shrink to match. "School days" here are team days
// (shared/school.js isTeamDay): a school day team management marked off is
// a day off, and a meet day is a school day. Exam weeks are like breaks, and
// here that goes for Dec 14-18 2026 as well: everything else keeps counting
// that one, but the robot is only a picture (it pays, costs and saves
// nothing), and it sat near empty all winter break over an exam week.
export const MASCOT_GOALS = { hours: 25, tasks: 6, logs: 10, streaks: 4 };
export const MASCOT_SCHOOL_DAYS = 5;
const BREAK_DAYS = 5;
const WEIGHTS = { hours: 0.35, tasks: 0.25, logs: 0.2, streaks: 0.2 };
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : 0);
const robotDay = (day) => isTeamDay(day) && !wasExamDay(day);
// Whether today is part of a run of BREAK_DAYS or more days without school.
// A weekend or a long weekend isn't a break.
export function onSchoolBreak(today) {
  if (robotDay(today)) return false;
  let run = 1;
  for (let d = addDay(today, -1); run < BREAK_DAYS && !robotDay(d); d = addDay(d, -1)) run++;
  for (let d = addDay(today, 1); run < BREAK_DAYS && !robotDay(d); d = addDay(d, 1)) run++;
  return run >= BREAK_DAYS;
}
// The last n school days before today, newest first (a year back at most).
function schoolDaysBefore(today, n) {
  const out = [];
  for (let d = addDay(today, -1), i = 0; out.length < n && i < 370; d = addDay(d, -1), i++) if (robotDay(d)) out.push(d);
  return out;
}
// Lab hours in [from, to): each person's shifts merged (overlaps once).
function teamHours(shifts, from, to) {
  const byPerson = new Map();
  for (const s of shifts) {
    if (!s.person || !Number.isFinite(s.start)) continue;
    const start = Math.max(s.start, from);
    const end = Math.min(s.end ?? to, to);
    if (end <= start) continue;
    byPerson.set(s.person, [...(byPerson.get(s.person) || []), [start, end]]);
  }
  let ms = 0;
  for (const spans of byPerson.values()) {
    spans.sort((a, b) => a[0] - b[0]);
    let [cs, ce] = spans[0];
    for (const [s, e] of spans.slice(1)) {
      if (s <= ce) ce = Math.max(ce, e);
      else {
        ms += ce - cs;
        [cs, ce] = [s, e];
      }
    }
    ms += ce - cs;
  }
  return Math.round((ms / 3600000) * 10) / 10;
}
export function mascotState({ shifts = [], tasks = [], logs = [], roster = [], now = Date.now() } = {}) {
  const today = teamDay(now);
  const school = robotDay(today);
  const back = schoolDaysBefore(today, MASCOT_SCHOOL_DAYS);
  const onBreak = onSchoolBreak(today);
  // How a stretch of time went. days: the school days in it (goals scale to
  // them). streakAt: when to check streaks (anyone on one at any of them).
  const measure = (from, to, days, streakAt) => {
    const fromDay = teamDay(from);
    const scale = days ? days / MASCOT_SCHOOL_DAYS : 1;
    const have = {
      hours: teamHours(shifts, from, to),
      tasks: tasks.filter((t) => t.status === 'done' && !t.deletedAt && toMs(t.completedAt) >= from && toMs(t.completedAt) < to).length,
      logs: logs.filter((l) => (l.day || '') >= fromDay && (l.day || '') <= teamDay(to - 1) && !l.quick).length,
      streaks: roster.filter((n) =>
        streakAt.some((t) => {
          const st = streaksOf(n, shifts, t);
          return st.daily >= 2 || st.weekly >= 3;
        }),
      ).length,
    };
    const goalOf = (k) => Math.max(1, Math.round(MASCOT_GOALS[k] * scale));
    const parts = Object.keys(MASCOT_GOALS).map((k) => ({ key: k, have: have[k], goal: goalOf(k), pct: Math.min(1, have[k] / goalOf(k)) }));
    const energy = Math.round(100 * parts.reduce((t, p) => t + p.pct * WEIGHTS[p.key], 0));
    return { energy, parts, days };
  };
  const startOf = (list) => teamMidnight(list[list.length - 1]);
  const lastSchoolEnd = back.length ? [nextMidnight(back[0]) - 1] : [];
  let best;
  if (!back.length && !school) {
    // Nothing to look back on (before the school year): the last 7 days.
    best = measure(now - 7 * DAY, now, 0, [now]);
  } else if (!school) {
    // A weekend, a day off or a break: the last 5 school days, plus anything
    // done since. Streaks as of the last school day still count, so a week
    // off doesn't break anyone's weekly streak here.
    best = measure(startOf(back), now, back.length, [now, ...lastSchoolEnd]);
  } else {
    // A school day: the better of the 5 school days before today (how it
    // stood this morning) and today with the 4 before it (today so far).
    const recent = [today, ...back.slice(0, MASCOT_SCHOOL_DAYS - 1)];
    const withToday = measure(startOf(recent), now, recent.length, [now]);
    const before = back.length ? measure(startOf(back), teamMidnight(today), back.length, lastSchoolEnd) : null;
    best = before && before.energy > withToday.energy ? before : withToday;
  }
  const { energy, parts } = best;
  const mood = energy >= 70 ? 'happy' : energy >= 35 ? 'ok' : 'sad';
  // What would cheer it up most: the biggest gaps first.
  const tip = (p) => {
    const n = Math.ceil(p.goal - p.have);
    if (p.key === 'hours') return `${n} more lab ${n === 1 ? 'hour' : 'hours'} as a team`;
    if (p.key === 'tasks') return `Finish ${n} more ${n === 1 ? 'task' : 'tasks'}`;
    if (p.key === 'logs') return `${n} more lab ${n === 1 ? 'log' : 'logs'}`;
    return `${n} more ${n === 1 ? 'teammate' : 'teammates'} on a streak`;
  };
  // Resting over a break: nothing to ask for.
  const tips = onBreak
    ? []
    : parts
        .filter((p) => p.pct < 1)
        .sort((a, b) => (1 - b.pct) * WEIGHTS[b.key] - (1 - a.pct) * WEIGHTS[a.key])
        .slice(0, 3)
        .map(tip);
  return { energy, mood, parts, tips, onBreak, exams: onBreak && wasExamDay(today), schoolDays: best.days };
}

// ---------------------------------------------------------------------------
// Levels unlock cosmetic things (nothing here touches coins or helps anyone):
// a title for each stretch of levels, gear to dress the pet in, fur tints,
// a ring around its little chat badge, and one baby per pet at level 10.
// The tables, the checks and the pet/gift moves are plain functions of the
// data, so the app, demo mode and the server (functions/market.js) agree.
// ---------------------------------------------------------------------------

export const TITLES = [
  { level: 1, title: 'Rookie' },
  { level: 3, title: 'Sidekick' },
  { level: 5, title: 'Regular' },
  { level: 10, title: 'Veteran' },
  { level: 13, title: 'Pit Crew' },
  { level: 16, title: 'Ace' },
  { level: 20, title: 'Champion' },
  { level: 25, title: 'Legend' },
  { level: 30, title: 'Hall of Famer' },
  { level: 40, title: 'Icon' },
  { level: 50, title: 'Royalty' },
  { level: 60, title: 'Titan' },
  { level: 75, title: 'Mythic' },
  { level: 90, title: 'Immortal' },
  { level: 100, title: 'All-Star' },
];
export const titleOf = (level) => [...TITLES].reverse().find((t) => t.level <= (level || 1))?.title || TITLES[0].title;

// slot: where it goes. One of each slot at a time (the palette tints the fur).
export const GEAR_SLOTS = [
  { id: 'head', name: 'Head' },
  { id: 'face', name: 'Face' },
  { id: 'neck', name: 'Neck' },
  { id: 'body', name: 'Outfit' },
  { id: 'extra', name: 'Extra' },
  { id: 'palette', name: 'Fur tint' },
];
export const GEAR = [
  { id: 'bandana', name: 'Bandana', slot: 'neck', level: 2 },
  { id: 'cap', name: 'Team cap', slot: 'head', level: 4 },
  { id: 'bowtie', name: 'Bow tie', slot: 'neck', level: 6 },
  { id: 'safety', name: 'Safety glasses', slot: 'face', level: 7 },
  { id: 'sunset', name: 'Sunset', slot: 'palette', level: 8 },
  { id: 'hardhat', name: 'Hard hat', slot: 'head', level: 10 },
  { id: 'headset', name: 'Headset', slot: 'head', level: 12 },
  { id: 'medal', name: 'Medal', slot: 'neck', level: 15 },
  { id: 'midnight', name: 'Midnight', slot: 'palette', level: 15 },
  { id: 'crimson', name: 'Crimson', slot: 'palette', level: 15 },
  { id: 'sunglasses', name: 'Sunglasses', slot: 'face', level: 18 },
  { id: 'goldmedal', name: 'Gold medal', slot: 'neck', level: 22 },
  { id: 'crown', name: 'Crown', slot: 'head', level: 25 },
  { id: 'golden', name: 'Golden', slot: 'palette', level: 25 },
  { id: 'monocle', name: 'Monocle', slot: 'face', level: 28 },
  { id: 'halo', name: 'Halo', slot: 'extra', level: 30 },
  // Past 30 (3.2): a grander crown than the level 25 one, and the team jersey.
  // species: only pets of these kinds can wear it (the jersey is the goat's).
  { id: 'royalcrown', name: 'Royal crown', slot: 'head', level: 50 },
  { id: 'jersey', name: 'Number 12 jersey', slot: 'body', level: 100, species: ['goat'] },
];
export const gearItem = (id) => GEAR.find((g) => g.id === id) || null;
// Whether this kind of pet can wear it (no species: everyone can; no pet given: yes).
export const gearFits = (g, species) => !g?.species || !species || g.species.includes(species);
// Who a species-only piece is for, in words ("Goats only"), or ''.
const kindsOf = (g) => g.species.map((id) => `${(speciesOf(id)?.name || id).toLowerCase()}s`).join(' and ');
export const gearOnly = (g) => (g?.species ? `${kindsOf(g).replace(/^./, (c) => c.toUpperCase())} only` : '');
export const unlockedGear = (level, species) => GEAR.filter((g) => g.level <= (level || 1) && gearFits(g, species));

// Event gear (team events, shared/events.js): limited items that a pet of any
// level can wear, but only for a person who earned it in the event (the
// server keeps that list in petUnlocks/{personId}). Not part of GEAR, so the
// level path and "next unlock" never mention it. `earn` finishes the sentence
// "Earn it in …" on the locked tile.
export const EVENT_GEAR = [
  { id: 'medal-nov14', name: 'Nov 14 medal', slot: 'neck', earn: 'Competition week' },
  { id: 'pitcrew-cap', name: 'Pit crew cap', slot: 'head', earn: 'Competition week' },
];
// Winter gear (4.0, shared/winter.js): free in the Market from Dec 1 to the
// end of February, taken through the server like event gear (petUnlocks, no
// coins either way) and kept for good once taken. look: the look it goes with
// ('winter' for the everyday pieces). Never an event's reward.
export const SEASON_GEAR = [
  { id: 'knit-hat', name: 'Knit hat', slot: 'head', season: 'winter', look: 'winter' },
  { id: 'earmuffs', name: 'Earmuffs', slot: 'head', season: 'winter', look: 'winter' },
  { id: 'winter-scarf', name: 'Winter scarf', slot: 'neck', season: 'winter', look: 'winter' },
  { id: 'holiday-hat', name: 'Holiday hat', slot: 'head', season: 'winter', look: 'christmas' },
  { id: 'dreidel-charm', name: 'Dreidel charm', slot: 'extra', season: 'winter', look: 'hanukkah' },
  { id: 'kwanzaa-scarf', name: 'Kwanzaa scarf', slot: 'neck', season: 'winter', look: 'kwanzaa' },
  { id: 'ny-glasses', name: '2027 glasses', slot: 'face', season: 'winter', look: 'newyear' },
];
export const seasonGearItem = (id) => SEASON_GEAR.find((g) => g.id === id) || null;
// Cat gear (4.0): bought with coins in the Market's Pets shelf, through the
// same buy as pet items (functions/market.js, 'gear:<id>', in the sale's
// transaction), and kept for good in petUnlocks like event gear. Drawn for
// the cat first, but it sits on any pet the way all the other gear does
// (PetGear.jsx works from each pet's anchors). Never an event's reward.
// price: coins, about what a few days of lab time earns.
export const SHOP_GEAR = [
  { id: 'yarn-charm', name: 'Yarn ball charm', slot: 'extra', price: 25, shop: 'cat' },
  { id: 'whisker-mask', name: 'Whisker mask', slot: 'face', price: 35, shop: 'cat' },
  { id: 'bell-collar', name: 'Bell collar', slot: 'neck', price: 40, shop: 'cat' },
  { id: 'fishbone-necklace', name: 'Fish bone necklace', slot: 'neck', price: 45, shop: 'cat' },
  { id: 'cat-ears', name: 'Cat ears', slot: 'head', price: 60, shop: 'cat' },
];
export const shopGearItem = (id) => SHOP_GEAR.find((g) => g.id === id) || null;
// Gear a person keeps in petUnlocks: event gear, winter gear and cat gear.
export const eventGearItem = (id) => EVENT_GEAR.find((g) => g.id === id) || seasonGearItem(id) || shopGearItem(id);
// Buying a piece (shared/market.js buyCheck 'gear:<id>'): their petUnlocks
// doc (or null) with it added, marked seen (bought, not won: no "You
// earned…" toast for it later).
export function gearBought(doc, g, person, now = Date.now()) {
  return {
    ...(doc || {}),
    person: doc?.person || person,
    gear: { ...(doc?.gear || {}), [g.id]: { event: 'market', title: 'Market', tier: 0, at: now, price: g.price } },
    seen: { ...(doc?.seen || {}), [g.id]: now },
  };
}
// Any piece a pet can wear, level gear or event gear.
const anyGear = (id) => gearItem(id) || eventGearItem(id);

// The ring around the small badge next to a name in chat.
export const RINGS = [
  { level: 10, id: 'bronze', name: 'Bronze ring' },
  { level: 20, id: 'silver', name: 'Silver ring' },
  { level: 30, id: 'gold', name: 'Gold ring' },
  { level: 50, id: 'platinum', name: 'Platinum ring' },
  { level: 75, id: 'diamond', name: 'Diamond ring' },
  { level: 100, id: 'allstar', name: 'All-Star ring' },
];
export const ringOf = (level) => [...RINGS].reverse().find((r) => r.level <= (level || 1))?.id || '';

// A pet can have one baby, once, from this level.
export const BABY_LEVEL = 10;
// How many pets a person can have (3.2): another one (adopted, a baby or a
// gift) once every pet they have is at GROW_LEVEL or more. No fixed number,
// just a safety limit of MAX_PETS.
export const GROW_LEVEL = 5;
export const MAX_PETS = 20;
// Why a person can't get another pet right now ({ note }), or null.
// pets: [{ name, level }] for every pet they have.
export function roomBlock(pets) {
  if (pets.length >= MAX_PETS) return note(`You have ${MAX_PETS} pets.`, 'That’s the most one person can have. Give one to a teammate first.');
  const young = pets.filter((p) => (p.level || 1) < GROW_LEVEL).sort((a, b) => (a.level || 1) - (b.level || 1));
  if (!young.length) return null;
  const who = young.map((p) => `${p.name || 'Your pet'} is level ${p.level || 1}`);
  const list = who.length > 2 ? `${who.slice(0, 2).join(', ')}, and ${who.length - 2} more aren’t there yet` : who.join(' and ');
  return note(
    `Grow your pets to level ${GROW_LEVEL} first.`,
    `You can get another pet once every pet you have is level ${GROW_LEVEL} or more. ${list}.`,
  );
}

// What the next level-up brings (gear or a ring), or null at the top.
export function nextUnlock(level, species) {
  const lv = level || 1;
  const all = [
    ...GEAR.filter((g) => gearFits(g, species)).map((g) => ({ kind: 'gear', id: g.id, name: g.name, slot: g.slot, level: g.level })),
    ...RINGS.map((r) => ({ kind: 'ring', id: r.id, name: r.name, slot: 'ring', level: r.level })),
  ].filter((u) => u.level > lv);
  all.sort((a, b) => a.level - b.level);
  return all[0] || null;
}
// Every level that brings something, for the "Level path" list.
// species: leave out gear that kind of pet can't wear.
export function levelPath(species) {
  const rows = new Map();
  const row = (level) => {
    if (!rows.has(level)) rows.set(level, { level, title: '', unlocks: [] });
    return rows.get(level);
  };
  for (const t of TITLES) row(t.level).title = t.title;
  for (const g of GEAR) if (gearFits(g, species)) row(g.level).unlocks.push({ kind: 'gear', name: g.name, slot: g.slot, only: gearOnly(g) });
  for (const r of RINGS) row(r.level).unlocks.push({ kind: 'ring', name: r.name, slot: 'ring' });
  row(GROW_LEVEL).unlocks.push({ kind: 'room', name: 'Counts toward another pet', slot: 'room' });
  row(BABY_LEVEL).unlocks.push({ kind: 'baby', name: 'Can have a baby', slot: 'baby' });
  return [...rows.values()].sort((a, b) => a.level - b.level);
}

// What a pet wears: an id or '' for each slot.
export const emptyGear = () => ({ head: '', face: '', neck: '', body: '', extra: '', palette: '' });
// species: drop anything that kind of pet can't wear.
export function cleanGear(gear, species) {
  const out = emptyGear();
  for (const s of GEAR_SLOTS) {
    const g = anyGear(gear?.[s.id]);
    if (g && g.slot === s.id && gearFits(g, species)) out[s.id] = g.id;
  }
  return out;
}
// A gear choice, checked against the pet's level: { gear } or { error }.
// earned: the event gear its owner has earned (ids); event gear needs it at
// any level, and level gear never does.
export function gearCheck(gear, level, earned = [], species) {
  if (!gear || typeof gear !== 'object') return { error: 'Pick what to wear.' };
  const out = emptyGear();
  for (const s of GEAR_SLOTS) {
    const id = gear[s.id];
    if (id === undefined || id === null || id === '') continue;
    const e = eventGearItem(String(id));
    if (e) {
      if (e.slot !== s.id) return { error: 'That doesn’t go there.' };
      if (!earned.includes(e.id)) return { error: e.price ? `Buy the ${e.name} in the Market first.` : e.season ? `Take the ${e.name} in the Market first.` : `${e.name} is limited. Earn it in ${e.earn}.` };
      out[s.id] = e.id;
      continue;
    }
    const g = gearItem(String(id));
    if (!g || g.slot !== s.id) return { error: 'That doesn’t go there.' };
    if (!gearFits(g, species)) return { error: `The ${g.name} is just for ${kindsOf(g)}.` };
    if (g.level > level) return { error: `${g.name} unlocks at level ${g.level}.` };
    out[s.id] = g.id;
  }
  return { gear: out };
}

// ---- Pets in a doc: pets/{personId} holds a person's first pet at the top,
// the second (a baby, or a gift) in `extra`, and any more after that in the
// list `more` (3.2; older apps read the first two as before). Each pet is
// told apart by when it was born or came to its owner (adoptedAt).
const note = (title, body = '') => ({ note: { title, body } });
const first = (n) => (n || 'Someone').split(' ')[0];
export const cleanPetName = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);

const bare = (p) => {
  const { person: _p, extra: _e, more: _m, id: _i, ...rest } = p || {};
  return rest;
};
export function petsIn(doc) {
  if (!doc) return [];
  const { extra, more, ...main } = doc;
  const rest = [extra, ...(Array.isArray(more) ? more : [])].filter((p) => p && typeof p === 'object');
  return [main, ...rest.map((p) => ({ ...bare(p), person: doc.person }))];
}
export function docOf(person, list) {
  if (!list.length) return null;
  const [a, b, ...rest] = list;
  const { extra: _e, more: _m, ...top } = a;
  return { ...top, person, ...(b && { extra: bare(b) }), ...(rest.length && { more: rest.map(bare) }) };
}
// A person's pets kept in more than one doc, one per name they've gone by
// (a rename, then a gift or a baby under the new name): one doc, every pet
// once. `docs` in order of preference (the current name's first). A pet in
// two docs keeps the copy cared for last, with the higher care count.
const lastCare = (p) => Math.max(p?.food?.at || 0, p?.fun?.at || 0, p?.caredAt || 0);
// The merged pets go in the order they came (adoptedAt, oldest first), which
// is the order one doc always keeps them in: adopt, hatch and gifts all add a
// pet after the newest. So the first pet (the one on the profile, the only
// one that can show the real-pet photo) stays first. 3.3.2 put the current
// name's pets first instead, which could push someone's first pet (and its
// photo) down the list; reading such a doc through here puts it back.
const bornKey = (p) => (Number.isFinite(p?.adoptedAt) ? p.adoptedAt : Infinity);
export function mergePetDocs(person, docs) {
  const byBorn = new Map();
  for (const d of (docs || []).filter(Boolean))
    for (const p of petsIn(d)) {
      const k = Number.isFinite(p.adoptedAt) ? p.adoptedAt : `?${byBorn.size}`;
      const had = byBorn.get(k);
      if (!had) byBorn.set(k, p);
      else {
        const later = lastCare(p) > lastCare(had) ? p : had;
        const photo = had.photoAsPet === true || p.photoAsPet === true;
        const xp = Math.max(earnedXp(had), earnedXp(p));
        byBorn.set(k, { ...later, cared: Math.max(had.cared || 0, p.cared || 0), ...(photo && { photoAsPet: true }), ...(xp && { xpEarned: xp }) });
      }
    }
  const list = [...byBorn.values()].map((p, i) => [p, i]).sort((a, b) => bornKey(a[0]) - bornKey(b[0]) || a[1] - b[1]);
  return docOf(person, list.map(([p]) => p));
}
// Whether a doc's pets are in the order they came (see mergePetDocs).
export function petsInOrder(doc) {
  const list = petsIn(doc);
  return list.every((p, i) => i === 0 || bornKey(list[i - 1]) <= bornKey(p));
}
// The doc with one pet (by its place in petsIn) changed.
export function withPet(doc, i, patch) {
  const list = petsIn(doc);
  return docOf(doc.person, list.map((p, k) => (k === i ? { ...p, ...patch } : p)));
}
const pickPet = (list, born) => (born === undefined || born === null ? 0 : list.findIndex((p) => p.adoptedAt === Number(born)));
export const newPet = (species, name, now) => ({
  species,
  name,
  adoptedAt: now,
  food: { v: START_NEED, at: now },
  fun: { v: START_NEED, at: now },
  inChat: true,
  cared: 0,
  gear: emptyGear(),
  babyBorn: false,
});
const levelAt = (pet, shifts, now) => levelOf(totalXp(pet.person, pet, shifts, now)).level;

// Why a pet can't have its baby yet, or null. levels: [{ name, level }] for
// every pet its owner has (the baby needs room, like any new pet).
export function hatchBlock(pet, level, levels = []) {
  if (level < BABY_LEVEL) return note(`${pet.name} isn’t ready yet.`, `A pet can have a baby at level ${BABY_LEVEL}.`);
  if (pet.babyBorn) return note(`${pet.name} already had a baby.`, 'Each pet can have just one.');
  return roomBlock(levels);
}
// Each of a person's pets with its level now, for roomBlock and hatchBlock.
export const levelsOf = (list, shifts = [], now = Date.now()) => list.map((p) => ({ name: p.name, level: levelAt(p, shifts, now) }));

// The moves on your own pets: adopt, rename, inChat, photoAsPet, release,
// style, hatch. photoAsPet (3.2.12): the approved photo of your real pet shows
// in place of the drawn one (each pet has its own photo since 3.9.2).
// doc: your pets doc (or null). earned: the event gear you have earned.
// Returns { note }, { unknown } or
// { ok, doc } (doc: what to save, or null to delete it), plus `born` for a baby.
// v4: 4.0 is on for me (the owner, or everyone once it launches): the pig
// (3.13) can be adopted only then. Anyone who already has one keeps it.
export function petEdit(action, input = {}, { me, doc, shifts = [], earned = [], now = Date.now(), v4 = true }) {
  const list = petsIn(doc);
  const name = cleanPetName(input.name);
  if (action === 'adopt') {
    const block = roomBlock(levelsOf(list.map((p) => ({ ...p, person: me })), shifts, now));
    if (block) return block;
    if (!isSpecies(input.species) || (!v4 && V4_SPECIES.includes(input.species))) return note('Pick a pet.');
    if (!name) return note('Give your pet a name.');
    const born = Math.max(now, ...list.map((p) => (p.adoptedAt || 0) + 1));
    return { ok: true, doc: docOf(me, [...list, newPet(input.species, name, born)]), born };
  }
  if (!['rename', 'inChat', 'photoAsPet', 'release', 'style', 'hatch'].includes(action)) return { unknown: true };
  if (!list.length) return note('You don’t have a pet.');
  const i = pickPet(list, input.born);
  if (i < 0) return note('That pet isn’t yours anymore.');
  const pet = { ...list[i], person: me };
  const swap = (patch, more = []) => ({
    ok: true,
    doc: docOf(me, [...list.map((p, k) => (k === i ? { ...p, ...patch } : p)), ...more]),
  });
  if (action === 'rename') return name ? swap({ name }) : note('Give your pet a name.');
  if (action === 'inChat') return swap({ inChat: input.on === true });
  // Any pet can show its own photo (3.9.2: one photo per pet).
  if (action === 'photoAsPet') return swap({ photoAsPet: input.on === true });
  // Releasing the first pet moves the next one up to the top of the doc.
  if (action === 'release') return { ok: true, doc: docOf(me, list.filter((_, k) => k !== i)) };
  const level = levelAt(pet, shifts, now);
  if (action === 'style') {
    const g = gearCheck(input.gear, level, earned, pet.species);
    return g.error ? note(g.error) : swap({ gear: g.gear });
  }
  // hatch: one baby per pet, from level 10, when there's room for another pet.
  const block = hatchBlock(pet, level, levelsOf(list.map((p) => ({ ...p, person: me })), shifts, now));
  if (block) return block;
  if (!name) return note('Give the baby a name.');
  const born = Math.max(now, ...list.map((p) => (p.adoptedAt || 0) + 1));
  const r = swap({ babyBorn: true }, [{ ...newPet(pet.species, name, born), person: me }]);
  return { ...r, born };
}

// ---- Giving a pet to a teammate (petGifts/{id}). An offer waits a week.
export const GIFT_DAYS = 7;
export const giftOpen = (g, now = Date.now()) => !!g && g.status === 'pending' && (g.at || 0) + GIFT_DAYS * DAY > now;

// A new offer: { note } or { ok, gift }.
// to: the teammate (current name); toOk: they have joined the app and are let
// in. gifts: offers already made by you (any status).
export function giftOffer(input = {}, { me, doc, to, toOk, gifts = [], shifts = [], now = Date.now() }) {
  const list = petsIn(doc);
  if (!list.length) return note('You don’t have a pet.');
  const i = pickPet(list, input.born);
  if (i < 0) return note('That pet isn’t yours anymore.');
  const pet = { ...list[i], person: me };
  if (!to) return note('Pick a teammate.');
  if (sameName(to, me)) return note('That’s you.', 'Pick a teammate to give it to.');
  if (!toOk) return note(`${first(to)} isn’t on the team in the app yet.`, 'They need to be signed in and let in first.');
  if (gifts.some((g) => giftOpen(g, now) && g.pet?.adoptedAt === pet.adoptedAt))
    return note(`${pet.name} is already offered.`, 'Cancel that offer to change it.');
  return {
    ok: true,
    gift: {
      from: me,
      to,
      pet: {
        species: pet.species,
        name: pet.name,
        gear: cleanGear(pet.gear),
        adoptedAt: pet.adoptedAt,
        level: levelAt(pet, shifts, now),
        babyBorn: pet.babyBorn === true,
      },
      at: now,
      status: 'pending',
    },
  };
}

// The recipient says yes, if there's room for another pet (roomBlock). doc:
// your pets doc; giverDoc: theirs; giver: their current name; shifts: for
// your pets' levels. Returns { note } (with `status` when the offer itself is now
// void or out of time) or { ok, doc, giverDoc, pet }.
export function giftAccept(gift, { me, doc, giverDoc, giver, shifts = [], now = Date.now() }) {
  if (!gift || gift.status !== 'pending') return note('That offer is already settled.');
  if (!giftOpen(gift, now)) return { ...note('That offer ran out.', `Offers last ${GIFT_DAYS} days.`), status: 'expired' };
  const list = petsIn(doc);
  const block = roomBlock(levelsOf(list.map((p) => ({ ...p, person: me })), shifts, now));
  if (block) return block;
  const theirs = petsIn(giverDoc);
  const j = theirs.findIndex((p) => p.adoptedAt === gift.pet?.adoptedAt);
  if (j < 0) return { ...note(`${gift.pet?.name || 'That pet'} isn’t with ${first(giver)} anymore.`), status: 'void' };
  const { person: _p, ...kept } = theirs[j];
  // It keeps its name, needs and whether it had a baby; its level starts over
  // with the new owner's lab time (and the XP it earned from games and
  // feeding stays behind too, 3.12), and its gear was for the level it had.
  // The giver's photo was of their real pet, so it doesn't come along.
  // Its neglect clock (shared/petdeath.js) was its old owner's; it starts fresh.
  const { photoAsPet: _photo, neglect: _neglect, xpEarned: _xp, ...pet0 } = kept;
  const pet = { ...pet0, adoptedAt: Math.max(now, ...list.map((p) => (p.adoptedAt || 0) + 1)), gear: emptyGear(), cared: 0, inChat: true };
  return { ok: true, doc: docOf(me, [...list, pet]), giverDoc: docOf(giver, theirs.filter((_, k) => k !== j)), pet };
}

// Cancel (the giver) or decline (the recipient): { note } or { ok, status }.
export function giftEnd(kind, gift, { me, rename = (n) => n, now = Date.now() }) {
  if (!gift) return note('That offer is gone.');
  if (rename(kind === 'cancel' ? gift.from : gift.to) !== me) return note('That isn’t yours to answer.');
  if (gift.status !== 'pending') return note('That offer is already settled.');
  if (!giftOpen(gift, now)) return { ...note('That offer ran out.', `Offers last ${GIFT_DAYS} days.`), status: 'expired' };
  return { ok: true, status: kind === 'cancel' ? 'cancelled' : 'declined' };
}
