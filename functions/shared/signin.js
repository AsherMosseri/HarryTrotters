// Signing in on a new device (functions/signin.js signInNames): the team code
// first, then the team's names. The code is the one in the published
// Firestore rules (teamCode(), never on GitHub). Guessing it is slowed down
// on the server: a device gets DEVICE_TRIES wrong codes, then waits
// DEVICE_LOCK_MS; and since anyone can make new devices, the whole team gets
// TEAM_TRIES wrong codes an hour before new-device sign-in waits TEAM_LOCK_MS
// for everyone (devices already signed in, and passwords, aren't affected).
// Pure functions, shared by the server and the tests.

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
