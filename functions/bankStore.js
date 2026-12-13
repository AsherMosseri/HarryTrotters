// Where the server gets the question banks (Learn's games, the daily
// question, the #arcade's /trivia and /hangman): Firestore's quizBanks
// (functions/banks/pack.js has the format; scripts/seed-quiz-banks.mjs writes
// it on each functions deploy), kept in memory per instance and checked
// again every 10 minutes (one small read when nothing changed).
//
// Until step 2 (functions/banks/data.js) the banks in the code are the
// fallback: used when Firestore has no copy yet, or its copy can't be read
// and this instance has none in memory. After step 2 there is no fallback,
// and a call that finds no banks gets "try again in a minute".
import { HttpsError } from 'firebase-functions/v2/https';
import { makeBanks } from './banks/index.js';
import { COLLECTION, META_ID, chunkId, shortHash, unpackBanks } from './banks/pack.js';

export const BANKS_TTL_MS = 10 * 60 * 1000;
// After a failed read, try Firestore again this soon.
const RETRY_MS = 60 * 1000;

// db: Firestore (admin). fallback: { banks, arcade } or null. Returns
// banks(), which resolves to the engine (makeBanks) plus { arcade, hash, source }.
export function bankStore(db, { fallback = null, ttlMs = BANKS_TTL_MS, log = () => {}, now = () => Date.now() } = {}) {
  let cache = null;
  let loading = null;
  let fromCode = null;

  const codeSet = () => {
    if (!fallback) return null;
    if (!fromCode) fromCode = { ...makeBanks(fallback.banks), arcade: fallback.arcade, hash: null, source: 'code' };
    return fromCode;
  };

  // The Firestore copy, or null when there is none. Throws when it can't be read.
  async function read() {
    const meta = await db.doc(`${COLLECTION}/${META_ID}`).get();
    if (!meta.exists) return null;
    const m = meta.data();
    if (cache?.source === 'firestore' && cache.hash === m.hash) return cache;
    const n = Number.isInteger(m.chunks) && m.chunks > 0 && m.chunks < 100 ? m.chunks : 0;
    if (!n) throw new Error('quiz banks: the copy has no parts');
    const snaps = await db.getAll(...Array.from({ length: n }, (_, i) => db.doc(`${COLLECTION}/${chunkId(m.hash, i)}`)));
    if (snaps.some((s) => !s.exists)) throw new Error('quiz banks: a part is missing');
    const payload = unpackBanks(m, snaps.map((s) => s.get('json')));
    return { ...makeBanks(payload.banks), arcade: payload.arcade, hash: m.hash, source: 'firestore' };
  }

  async function load() {
    let got;
    try {
      try {
        got = await read();
      } catch {
        // A seed may have swapped the parts between the two reads: once more.
        got = await read();
      }
    } catch (e) {
      log('quiz banks: read failed', { error: String(e?.message || e).slice(0, 200), kept: cache?.source || (fallback ? 'code' : 'none') });
      const keep = cache || codeSet();
      if (!keep) throw new HttpsError('unavailable', 'Learn can’t load its questions right now. Try again in a minute.');
      cache = Object.assign(keep, { at: now() - ttlMs + RETRY_MS });
      return cache;
    }
    const next = got || codeSet();
    if (!next) throw new HttpsError('unavailable', 'Learn can’t load its questions right now. Try again in a minute.');
    if (next !== cache) log('quiz banks: loaded', { source: next.source, hash: shortHash(next.hash), questions: next.ALL.length });
    cache = Object.assign(next, { at: now() });
    return cache;
  }

  return async function banks() {
    if (cache && now() - cache.at < ttlMs) return cache;
    if (!loading) loading = load().finally(() => (loading = null));
    return loading;
  };
}
