// Signing in on a new device (functions/signin.js signInNames): the team code
// first, then the team's names. The code is the one in the published
// Firestore rules (teamCode(), never on GitHub). Guessing it is slowed down
// on the server: a device gets DEVICE_TRIES wrong codes, then waits
// DEVICE_LOCK_MS; and since anyone can make new devices, the whole team gets
// TEAM_TRIES wrong codes an hour before new-device sign-in waits TEAM_LOCK_MS
// for everyone (devices already signed in, and passwords, aren't affected).
// Pure functions, shared by the server and the tests.
import { nameKey, sameName } from './team.js';

export const DEVICE_TRIES = 6;
export const DEVICE_LOCK_MS = 15 * 60000;
export const TEAM_TRIES = 50;
export const TEAM_WINDOW_MS = 60 * 60000;
export const TEAM_LOCK_MS = 30 * 60000;

// The team code as the app sends it (and as the rules compare it): trimmed, lowercase.
export const cleanCode = (code) =>
  String(code ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 200);

// teamCode() from a rules file's text; '' when it's missing or the placeholder.
const TEAM_CODE = /function teamCode\(\)\s*\{\s*return\s*'([^']*)';\s*\}/;
export function codeFromRules(text) {
  const code = String(text || '').match(TEAM_CODE)?.[1] || '';
  return code && code !== 'CHANGE-ME' ? code : '';
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// How long until this device may try again (ms; 0 = now). device:
// codeTries/{uid} { fails, lockedUntil }; team: signInGate/tries
// { fails, since, lockedUntil }.
export function waitLeft({ device = null, team = null } = {}, now = Date.now()) {
  return Math.max(0, num(device?.lockedUntil) - now, num(team?.lockedUntil) - now);
}

// After a wrong code: the next { device, team } docs.
export function afterWrong({ device = null, team = null } = {}, now = Date.now()) {
  const fails = num(device?.fails) + 1;
  const deviceNext = fails >= DEVICE_TRIES ? { fails: 0, lockedUntil: now + DEVICE_LOCK_MS, at: now } : { fails, lockedUntil: 0, at: now };
  // The team's count starts over each hour.
  const fresh = !team || now - num(team.since) >= TEAM_WINDOW_MS;
  const teamFails = (fresh ? 0 : num(team.fails)) + 1;
  const since = fresh ? now : num(team.since);
  const teamNext =
    teamFails >= TEAM_TRIES ? { fails: 0, since: now, lockedUntil: now + TEAM_LOCK_MS } : { fails: teamFails, since, lockedUntil: num(team?.lockedUntil) };
  return { device: deviceNext, team: teamNext };
}

// "Too many tries. Try again in 12 min."
export const waitText = (ms) => `Too many tries. Try again in ${Math.max(1, Math.ceil(ms / 60000))} min.`;

// ---------- Signing in with name and password, no team code ----------
// account({ action: 'signInName', name, password }) (functions/index.js), for
// a device that hasn't entered the team code (most people already have a
// password, and a new site address means every phone signs in again). An
// outsider learns nothing from it: every failure (a name that isn't on the
// team, no password yet, a wrong password, someone removed) gets the same
// NAME_FAIL, the password is always hashed (against a stand-in when there's
// no account), and every failure counts the same against the limits:
//   - this device: PW_TRIES wrong, then PW_LOCK_MS (signInTries/{uid}, the
//     same count and lock as signing in after the team code)
//   - everyone: NAME_TEAM_TRIES wrong in NAME_TEAM_WINDOW_MS pauses this way
//     in for everyone for NAME_TEAM_LOCK_MS (signInGate/nameTries), since
//     new anonymous devices are free to make. The team code keeps working.
// The name's own count (accounts fails) goes up too, but never locks the name.

export const PW_TRIES = 6;
export const PW_LOCK_MS = 10 * 60000;
export const NAME_TEAM_TRIES = 20;
export const NAME_TEAM_WINDOW_MS = 60 * 60000;
export const NAME_TEAM_LOCK_MS = 60 * 60000;
export const NAME_FAIL = 'That name and password don’t match. Check both, or use the team code.';
export const NAME_PAUSED = 'Signing in with your name is paused for a while. Use the team code instead.';

// The roster person a typed name is: the one name on the team (names: current
// names, from roster.js signInList) whose name or old name (aliasesOf, the
// renamer's) matches it in any capitals, spaces and punctuation. Full names
// only: no first names, no display names, no close matches. '' when none
// match, or (never on a real roster) more than one.
export function rosterMatch(typed, names = [], aliasesOf = (n) => [n]) {
  const t = String(typed ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 60);
  if (!nameKey(t)) return '';
  const hits = [];
  for (const n of names) {
    if (typeof n !== 'string' || !nameKey(n) || hits.some((h) => sameName(h, n))) continue;
    if ([n, ...(aliasesOf(n) || [])].some((s) => sameName(s, t))) hits.push(n);
  }
  return hits.length === 1 ? hits[0] : '';
}

// One try, decided: device: signInTries/{uid}; gate: signInGate/nameTries;
// right: the name is on the team, has a password, and this is it.
// Gives { ok: true } (then the caller clears the device's count), or
// { wait, paused, error } (refused before anything is checked or counted),
// or { error, device, gate } (wrong: save the next docs).
export function nameTry({ device = null, gate = null, right = false } = {}, now = Date.now()) {
  const teamWait = num(gate?.lockedUntil) - now;
  if (teamWait > 0) return { wait: teamWait, paused: true, error: NAME_PAUSED };
  const deviceWait = num(device?.lockedUntil) - now;
  if (deviceWait > 0) return { wait: deviceWait, error: waitText(deviceWait) };
  if (right) return { ok: true };
  const fails = num(device?.fails) + 1;
  const lock = fails >= PW_TRIES;
  const deviceNext = { fails: lock ? 0 : fails, lockedUntil: lock ? now + PW_LOCK_MS : 0, at: now, via: 'name' };
  const fresh = !gate || now - num(gate.since) >= NAME_TEAM_WINDOW_MS;
  const teamFails = (fresh ? 0 : num(gate.fails)) + 1;
  const pause = teamFails >= NAME_TEAM_TRIES;
  const gateNext = pause
    ? { fails: 0, since: now, lockedUntil: now + NAME_TEAM_LOCK_MS, pausedAt: now }
    : { fails: teamFails, since: fresh ? now : num(gate.since), lockedUntil: 0 };
  return { error: pause ? NAME_PAUSED : lock ? waitText(PW_LOCK_MS) : NAME_FAIL, device: deviceNext, gate: gateNext, paused: pause };
}
