// Pet XP (3.12): a pet's level comes from its XP, and XP comes from three
// places. Plain math, the same in the app, demo mode and on the server:
//
// - Lab time (shared/pets.js petXp): as before, every full 15 minutes of a
//   day's lab time since the pet came to you, plus a little for each school
//   day at the lab. It is worked out from the shift records each time, for
//   every pet, so it never needs storing and nobody's pet lost a level when
//   the other two came in: a pet's XP is its lab XP plus what it earned.
// - Pet games: a finished game (the pet callable's gameScore, with the run's
//   id) pays the person's first pet a little, more on harder difficulties
//   and for a new best (GAME_XP), up to GAME_XP_DAY a day.
// - Feeding: each pet item bought for a pet (market buy) pays that pet
//   (FEED_XP), up to FEED_XP_DAY a day.
//
// What a pet earned from games and feeding is kept on the pet itself
// (xpEarned, in pets/{personId}, written only by the server), so it travels
// with the pet through renames and family moves. The daily totals and the
// ids of the runs already paid are in petXp/{personId} (also only the
// server's): a run sent twice (a double tap, a retry, two phones) pays once.
// XP never pays or costs coins and never changes food or fun.

import { teamDay } from './coins.js';
import { DIFFS, INFINITE } from './petModes.js';
import { XP_MAX, earnedXp, petsIn, withPet } from './pets.js';

// A finished game: DONE for playing it through, the difficulty's extra
// (Infinite counts like Harder), and BEST more when it's a new best.
export const GAME_XP = {
  done: 1,
  best: 3,
  mode: { easy: 0, normal: 1, hard: 2, harder: 3, wayharder: 4, impossible: 5, nightmare: 6, [INFINITE]: 3 },
};
// Each pet item: about half its price in XP (a snack 2, a full meal 4).
export const FEED_XP = { snack: 2, meal: 4, toy: 2, park: 4, treat: 3 };
// The most XP a day from each (lab time has no cap of its own beyond the
// 10 hours a day it already counts). A 3-hour lab day is about 16 XP.
export const GAME_XP_DAY = 15;
export const FEED_XP_DAY = 10;
export const XP_DAY = { games: GAME_XP_DAY, feed: FEED_XP_DAY };
// How many paid run ids are remembered (far more than a day's games can pay).
export const RUNS_KEPT = 80;

// A run's id from the phone (random, made when the game ends): '' if it isn't one.
export const cleanRun = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(v) ? v : '');

// The difficulty a checked score (shared/petgames.js cleanScore) was played
// on. Pet Jam and the beat games keep it in the level (song × 10 + index).
export function scoreMode(score) {
  if (!score) return 'normal';
  if (score.mode === INFINITE) return INFINITE;
  if (['jam', 'run', 'pads', 'drums'].includes(score.game)) return DIFFS[(score.level || 0) % 10] || 'normal';
  return DIFFS.includes(score.mode) ? score.mode : 'normal';
}
// What a finished game is worth before the daily cap.
export const gameXp = (score, better = false) => GAME_XP.done + (GAME_XP.mode[scoreMode(score)] || 0) + (better ? GAME_XP.best : 0);
export const feedXp = (itemId) => FEED_XP[itemId] || 0;

const count = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
// Someone's petXp doc as of today: { day, games, feed, runs } (a new day starts at 0;
// the paid runs are kept across days, so a late retry still pays nothing).
export function ledgerNow(doc, now = Date.now()) {
  const day = teamDay(now);
  const same = doc?.day === day;
  return {
    day,
    games: same ? count(doc.games) : 0,
    feed: same ? count(doc.feed) : 0,
    runs: Array.isArray(doc?.runs) ? doc.runs.filter((r) => typeof r === 'string').slice(-RUNS_KEPT) : [],
  };
}
// How much more XP a source can pay today.
export const xpLeft = (doc, source, now = Date.now()) => Math.max(0, XP_DAY[source] - ledgerNow(doc, now)[source]);

// Paying `want` XP from a source ('games' or 'feed'): { xp, ledger, dup, capped }.
// xp: what is paid (0 when the day's cap is reached or the run was paid
// already); ledger: the petXp doc to save (null when nothing changes).
// run: the game's id (games need one; a run seen before pays nothing).
export function xpPay(doc, source, want, { now = Date.now(), run = '' } = {}) {
  const l = ledgerNow(doc, now);
  if (!XP_DAY[source]) return { xp: 0, ledger: null, dup: false, capped: false };
  if (source === 'games') {
    if (!run) return { xp: 0, ledger: null, dup: false, capped: false };
    if (l.runs.includes(run)) return { xp: 0, ledger: null, dup: true, capped: false };
  }
  const left = Math.max(0, XP_DAY[source] - l[source]);
  const xp = Math.min(left, count(want));
  const runs = source === 'games' ? [...l.runs, run].slice(-RUNS_KEPT) : l.runs;
  return { xp, ledger: { ...l, [source]: l[source] + xp, runs }, dup: false, capped: xp < count(want) };
}

// A pets doc with `xp` more earned XP on one pet (by its place in petsIn,
// the first by default), or the same doc when there's nothing to add.
// Which pet a finished game pays: the one played with (sent as born, its
// adoptedAt), else the first pet (an older app, or that pet is gone).
export function playingPet(list, born) {
  if (born === undefined || born === null || born === '') return 0;
  const i = (list || []).findIndex((p) => p.adoptedAt === Number(born));
  return i < 0 ? 0 : i;
}

export function withXp(doc, i = 0, xp = 0) {
  const list = petsIn(doc);
  if (!list[i] || !(xp > 0)) return doc;
  return withPet(doc, i, { xpEarned: Math.min(XP_MAX, earnedXp(list[i]) + Math.floor(xp)) });
}

// "+3 XP for Biscuit" and the like, for after a game or feeding.
export function xpLine(r, petName = 'Your pet') {
  if (!r) return '';
  if (r.xp > 0) return `+${r.xp} XP for ${petName}`;
  if (r.xpCapped) return `${petName} has all the XP it can get from this today.`;
  return '';
}
