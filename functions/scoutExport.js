// The partner API, part 2 (4.0, docs/scout-api.md "Reading our scouting"):
// a partner's scouting site reads the scouting OUR team enters, with the key
// it sends with, once the owner turned on "Can read our scouting" for that
// key (scoutPartners 'share'). Nothing here calls, signs in to or reads the
// partner's site.
//
//   scoutExport  HTTPS, GET ?event=USFLFNM3[&updatedSince=..][&limit=..][&cursor=..]
//                with Authorization: Bearer <key>. Reads scoutEntries and
//                scoutData for that event (never scoutImports: nothing a
//                partner sent us goes back out) and answers with what the
//                key's settings share (shared/scoutExport.js). Works before
//                the 4.0 launch, so Asher can test with the other owner.
//
// 401: no key, a wrong one, or revoked (revoking stops sending and reading
// at once). 403: a send-only key. 429: over 60 calls a minute or 5,000 a day
// (scoutKeys/{hash}.readUse). The key's last read, calls and entries sent
// are kept on its doc for Partner apps. A key is never logged.
//
// Pit photos (only if the owner ticked them): links signed for an hour, made
// here, so a link passed around stops working and turning photos (or the
// key) off ends access soon after. The files themselves stay private. If a
// link can't be made (the server isn't allowed to sign), that photo is left
// out and a warning is logged without the key.

import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';
import { FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { bearerKey } from './shared/scoutFeed.js';
import { READ_LIMITS, answerOf, exportItems, pageOf, readQuery, readRateCheck, readSettings } from './shared/scoutExport.js';

const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : Number(v) || 0);
const writeMs = (snap) => (snap?.updateTime ? snap.updateTime.toMillis() : 0);

function cors(res) {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Authorization');
  res.set('Access-Control-Max-Age', '3600');
  res.set('Cache-Control', 'no-store');
}
const send = (res, status, body) => res.status(status).json(body);
const fail = (res, status, error) => send(res, status, { ok: false, error });

// A link to a pit photo's file that works until `until` (ms).
export const storageSigner =
  (bucket = () => getStorage().bucket()) =>
  async (path, until) => {
    const [url] = await bucket().file(`${path}.jpg`).getSignedUrl({ version: 'v4', action: 'read', expires: until });
    return url;
  };

// Runs fn over list, `n` at a time.
async function eachLimit(list, n, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, list.length) }, async () => {
      while (i < list.length) {
        const k = i++;
        await fn(list[k], k);
      }
    }),
  );
}

// The request handler, on its own so the emulator test can call it too.
export function exportHandler({ db, renamer, clock = { now: () => Date.now() }, signPhoto = storageSigner(), log = (msg, info) => logger.warn(msg, info) }) {
  return async (req, res) => {
    cors(res);
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'GET') return fail(res, 405, 'Use GET.');
    const key = bearerKey(req.get?.('authorization') ?? req.headers?.authorization);
    if (!key) return fail(res, 401, 'Missing or badly formed key: send the header Authorization: Bearer <your key>.');
    const keyRef = db.doc(`scoutKeys/${sha256(key)}`);
    const now = clock.now();
    const gate = await db.runTransaction(async (tx) => {
      const k = await tx.get(keyRef);
      if (!k.exists || k.get('revoked') === true) return { status: 401, error: 'That key isn’t right, or it was turned off. Ask the Harry Trotters for a new one.' };
      const { canRead, share } = readSettings(k.data());
      if (!canRead) return { status: 403, error: 'This key can send entries but not read ours. Ask the Harry Trotters’ owner to turn on reading for it.' };
      const rate = readRateCheck(k.get('readUse') || {}, now);
      if (!rate.ok) return { status: 429, error: rate.error, retryAfter: rate.retryAfter };
      tx.update(keyRef, { readUse: rate.use, lastReadAt: now, reads: FieldValue.increment(1) });
      return { share };
    });
    if (gate.status === 429) res.set('Retry-After', String(gate.retryAfter));
    if (gate.status) return fail(res, gate.status, gate.error);
    const { share } = gate;
    const q = readQuery(req.query || {}, now);
    if (q.error) return fail(res, q.status, q.error);

    // This event's scouting: ours only (scoutEntries and scoutData).
    const codes = [...new Set([q.event, q.event.toLowerCase()])];
    const wantMatches = share.matches || share.autos;
    const [entrySnap, dataSnap, rename] = await Promise.all([
      wantMatches ? db.collection('scoutEntries').where('event', 'in', codes).get() : null,
      db.collection('scoutData').where('event', 'in', codes).get(),
      renamer(),
    ]);
    const details = new Map(dataSnap.docs.filter((d) => d.get('kind') === 'match').map((d) => [d.id, d]));
    const missing = (entrySnap?.docs || []).filter((d) => !details.has(d.id)).map((d) => db.doc(`scoutData/${d.id}`));
    if (missing.length) for (const d of await db.getAll(...missing)) if (d.exists && d.get('kind') === 'match') details.set(d.id, d);
    const matches = (entrySnap?.docs || []).map((d) => {
      const det = details.get(d.id);
      return { id: d.id, event: q.event, entry: d.data(), detail: det ? det.data() : null, at: toMs(d.get('createdAt')) || toMs(det?.get('at')), updatedAt: Math.max(writeMs(d), writeMs(det)) };
    });
    const pits = share.pit ? dataSnap.docs.filter((d) => d.get('kind') === 'pit').map((d) => ({ id: d.id, event: q.event, data: d.data(), updatedAt: writeMs(d) })) : [];
    const items = exportItems({ matches, pits, share, rename });
    const { page, next, ids } = pageOf(items, q);

    // Short-lived links for this page's pit photos.
    const until = now + READ_LIMITS.photoMinutes * 60000;
    const jobs = page.flatMap((x) => (x.photoPaths || []).map((path, i) => ({ id: x.id, path, i })));
    const photos = {};
    let failed = 0;
    let why = '';
    await eachLimit(jobs, 8, async (j) => {
      try {
        const url = await signPhoto(j.path, until);
        if (typeof url === 'string' && url.startsWith('https://')) (photos[j.id] ||= [])[j.i] = url;
        else failed++;
      } catch (e) {
        failed++;
        why ||= String(e?.message || e).slice(0, 200);
      }
    });
    for (const id of Object.keys(photos)) photos[id] = photos[id].filter(Boolean);
    if (failed) log('scoutExport: photo links left out', { failed, why });

    const body = answerOf({ event: q.event, asOf: q.asOf, since: q.since, share, page, next, ids, photos, photoUntil: until });
    if (page.length) await keyRef.update({ sent: FieldValue.increment(page.length) }).catch(() => {});
    return send(res, 200, body);
  };
}
