// Play your own song (3.8): what this device keeps about your songs, in
// IndexedDB, by the file's fingerprint (a SHA-256 of its bytes): its
// name, the analysis (never the music itself), your beat fixes (tempo and
// offset) and your bests. Nothing here leaves the device. Where IndexedDB
// isn't there (a private window), it's kept until the page closes.

const DB = 'pet-own-songs';
const STORE = 'songs';
const memory = new Map();
let opening = null;

function open() {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'hash' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}
function run(mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(fn(null));
        try {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          tx.oncomplete = () => resolve(req?.result);
          tx.onerror = () => resolve(undefined);
          tx.onabort = () => resolve(undefined);
        } catch {
          resolve(fn(null));
        }
      }),
  );
}

export const getSong = (hash) => run('readonly', (s) => (s ? s.get(hash) : { result: memory.get(hash) })).then((r) => r ?? memory.get(hash) ?? null);
export function putSong(rec) {
  memory.set(rec.hash, rec);
  return run('readwrite', (s) => s && s.put(rec));
}
export function deleteSong(hash) {
  memory.delete(hash);
  return run('readwrite', (s) => s && s.delete(hash));
}
// Every song kept here, newest first, without the analysis (it's big).
export async function listSongs() {
  const all = await run('readonly', (s) => (s ? s.getAll() : { result: [...memory.values()] }));
  const list = (all || [...memory.values()]).map(({ feats, ...rest }) => rest); // eslint-disable-line no-unused-vars
  return list.sort((a, b) => (b.at || 0) - (a.at || 0));
}
// A new best for a game and difficulty (kept only when it's higher).
export async function saveBest(hash, game, diff, score) {
  const rec = await getSong(hash);
  if (!rec) return null;
  const bests = { ...(rec.bests || {}) };
  const g = { ...(bests[game] || {}) };
  if (!(score > (g[diff] || 0))) return rec;
  g[diff] = score;
  bests[game] = g;
  const next = { ...rec, bests };
  await putSong(next);
  return next;
}
