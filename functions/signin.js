// Signing in on a new device: signInNames({ code }) checks the team code and
// gives back the team's names to pick from (names only, nothing else). The
// names aren't anywhere public: not in the app's code, and not readable
// before joining. The account function still decides everything about the
// sign-in itself (passwords, who's team management, who waits to be let in).
//
// The team code is the one in the published rules (teamCode()): read from
// there (cached for 5 minutes), or, when the server can't read the rules,
// checked against the hash the deploy saved (scripts/seed-roster.mjs,
// signInGate/code). Wrong codes are counted on the server and lock the device,
// and then everyone's new-device sign-in, for a while (shared/signin.js).
//
// A right code also leaves codeOk/{uid}: the rules accept this device's setup
// ticket (setupTickets) only with it, so the rules can't be used to guess the
// code without these limits.
//
// Server-only docs (no rule, so phones can't read or write them):
//   codeTries/{uid}     { fails, lockedUntil, at }       this device's wrong codes
//   signInGate/tries    { fails, since, lockedUntil }    everyone's, per hour
//   signInGate/code     { salt, hash, setAt }            the deploy's hash of the code
//   codeOk/{uid}        { at }                           this device entered the right code
import { createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { signInList } from './shared/roster.js';
import { afterWrong, cleanCode, codeFromRules, waitLeft, waitText } from './shared/signin.js';

const sha = (s) => createHash('sha256').update(String(s)).digest();
const sameBytes = (a, b) => a.length === b.length && timingSafeEqual(a, b);

// The published rules' team code. null: couldn't read them (the hash is used).
async function publishedCode() {
  const ruleset = await getSecurityRules().getFirestoreRuleset();
  return codeFromRules((ruleset.source || []).map((f) => f.content).join('\n')) || null;
}

// db: Firestore (admin); renamer: () => rename; managers: async () => team
// management now; roster: the code's starting list (only until the seed has
// run). readRules: the published code (tests pass their own).
export function signInFunctions({ db, renamer, managers, roster = [], readRules = publishedCode }) {
  const gateRef = (id) => db.doc(`signInGate/${id}`);
  let live = { at: 0, code: null };

  async function liveCode() {
    // The emulator has no published rules to read.
    if (process.env.FUNCTIONS_EMULATOR === 'true' && readRules === publishedCode) return null;
    if (Date.now() - live.at < (live.code ? 5 : 1) * 60000) return live.code;
    let code = null;
    try {
      code = await readRules();
    } catch (e) {
      logger.warn('signInNames: could not read the published rules, using the saved hash', e?.code || e?.message || String(e));
    }
    live = { at: Date.now(), code };
    return code;
  }

  // true / false, or null when there's nothing to check it against.
  async function codeIsRight(given) {
    const code = await liveCode();
    if (code) return sameBytes(sha(given), sha(cleanCode(code)));
    const saved = (await gateRef('code').get()).data();
    if (!saved?.salt || !saved?.hash) return null;
    return sameBytes(scryptSync(given, saved.salt, 32), Buffer.from(String(saved.hash), 'hex'));
  }

  const signInNames = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const given = cleanCode(req.data?.code);
    if (!given) return { error: 'Enter the team code.' };
    const now = Date.now();
    const deviceRef = db.doc(`codeTries/${uid}`);
    const teamRef = gateRef('tries');
    const right = await codeIsRight(given);
    if (right === null) return { error: 'Signing in on a new device isn’t ready yet. Try again in a few minutes, or ask team management.' };
    // The limits, the count and the result in one transaction, so many tries
    // sent at once can't get past the limits (each one sees the ones before).
    const out = await db.runTransaction(async (tx) => {
      const [d, t] = await tx.getAll(deviceRef, teamRef);
      const wait = waitLeft({ device: d.data(), team: t.data() }, now);
      if (wait > 0) return { wait };
      if (!right) {
        const after = afterWrong({ device: d.data(), team: t.data() }, now);
        tx.set(deviceRef, after.device);
        tx.set(teamRef, after.team);
        return { wait: waitLeft(after, now), wrong: true };
      }
      if (d.exists) tx.delete(deviceRef);
      tx.set(db.doc(`codeOk/${uid}`), { at: now });
      return { ok: true };
    });
    if (out.wait > 0) return { error: waitText(out.wait) };
    if (!out.ok) return { error: 'That team code isn’t right. Check with a teammate.' };
    const [rename, bosses, people, roles] = await Promise.all([renamer(), managers(), db.collection('people').get(), db.collection('roles').get()]);
    const names = signInList({
      people: people.docs.map((d) => ({ name: d.get('name') })),
      roles: roles.docs.map((d) => ({ name: d.get('name'), removed: d.get('removed') === true })),
      rename,
      managers: bosses,
      roster,
    });
    return { names };
  });

  return { signInNames };
}
