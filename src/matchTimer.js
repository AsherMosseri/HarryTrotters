// The practice match clock (MatchTimer.jsx): an FTC match's periods and the
// sounds between them, with no React, so scripts/test-match-timer.mjs can
// check them in node. The names match the Match log's (RunsView.jsx): Auto,
// TeleOp, Endgame.
//
// A match: 30 seconds of Auto, an 8-second transition (drivers pick up the
// controllers), then 2 minutes of TeleOp; its last 30 seconds are Endgame.
import { rolesFromTeam, rolesOf } from './driveRoles.js';

export const AUTO_S = 30;
export const TRANSITION_S = 8;
export const TELEOP_S = 120;
export const ENDGAME_S = 30;
export const MATCH_S = AUTO_S + TRANSITION_S + TELEOP_S;

export const PHASES = [
  { key: 'auto', label: 'Auto', from: 0, len: AUTO_S },
  { key: 'transition', label: 'Pick up the controllers', from: AUTO_S, len: TRANSITION_S },
  { key: 'teleop', label: 'TeleOp', from: AUTO_S + TRANSITION_S, len: TELEOP_S },
];

// Where the match is after `ms` of running time:
//   { key: 'ready' | 'auto' | 'transition' | 'teleop' | 'endgame' | 'done',
//     label, left (whole seconds left in this period, rounded up), period (its length) }
// Endgame is TeleOp's last 30 seconds: the clock keeps counting TeleOp down.
export function phaseAt(ms) {
  const s = Math.max(0, Number(ms) || 0) / 1000;
  if (!(ms > 0)) return { key: 'ready', label: 'Ready', left: AUTO_S, period: AUTO_S };
  if (s >= MATCH_S) return { key: 'done', label: 'Time’s up', left: 0, period: TELEOP_S };
  const p = PHASES.find((x) => s < x.from + x.len);
  const left = Math.max(0, Math.ceil(p.from + p.len - s - 1e-9));
  if (p.key === 'teleop' && p.from + p.len - s <= ENDGAME_S) return { key: 'endgame', label: 'Endgame', left, period: p.len };
  return { key: p.key, label: p.label, left, period: p.len };
}

// 0:30, 2:00, 0:08
export const clockText = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// The moments a sound plays, in seconds from the start.
export const CUES = [
  { at: 0, cue: 'start' },
  { at: AUTO_S, cue: 'autoEnd' },
  { at: AUTO_S + TRANSITION_S, cue: 'teleop' },
  { at: MATCH_S - ENDGAME_S, cue: 'endgame' },
  { at: MATCH_S, cue: 'end' },
];
// The sounds due when the clock moves from `before` to `after` ms (start
// plays on the first tick from 0; nothing plays going backward or standing
// still, so a pause and resume never repeats one).
export function cuesBetween(before, after) {
  const a = Math.max(0, Number(before) || 0);
  const b = Math.max(0, Number(after) || 0);
  if (!(b > a)) return [];
  return CUES.filter(({ at }) => (at === 0 ? a === 0 : at * 1000 > a && at * 1000 <= b)).map((c) => c.cue);
}

// The running clock without timers: { base: ms counted before the last
// start, since: when it last started (or null while paused) }.
export const STOPPED = { base: 0, since: null };
export const elapsed = (clock, now) => Math.min(MATCH_S * 1000, clock.base + (clock.since == null ? 0 : Math.max(0, now - clock.since)));
export const start = (clock, now) => (clock.since != null || elapsed(clock, now) >= MATCH_S * 1000 ? clock : { base: clock.base, since: now });
export const pause = (clock, now) => (clock.since == null ? clock : { base: elapsed(clock, now), since: null });

// "Log this run": a new practice run, today, with the drive team from the
// last run in the Match log (newest by date, then by when it was logged),
// or the pit screen's drive team when there's none.
export function runFromTimer(runs, driveTeam, today) {
  const last = [...(runs || [])]
    .filter((r) => rolesOf(r))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.createdAt || 0) - (a.createdAt || 0))[0];
  return { type: 'practice', date: today, roles: last ? rolesOf(last) : rolesFromTeam(driveTeam) };
}
