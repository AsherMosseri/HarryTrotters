// The partner API (4.0, docs/scout-api.md): another team's scouting site
// sends us the entries its owner chooses to share. We only receive; nothing
// here calls, signs in to or reads the partner's site.
//
//   scoutFeed      HTTPS, POST JSON { entries: [...] } with
//                  Authorization: Bearer <key>. Each entry is saved to
//                  scoutImports/{partner id}__{hash of their id}, so sending
//                  it again updates it; deleted: true removes it. Works before
//                  the 4.0 launch, so Asher can test with the other owner.
//   scoutPartners  callable, owner only: list, make, revoke keys, and
//                  share (turn reading on or off for a key, and pick what it
//                  reads). 'sharing' is for everyone on the team: which
//                  partners read our match and pit scouting, for the line
//                  on those screens (names only).
//   scoutExport    HTTPS, GET: a key with reading on reads our own scouting
//                  (functions/scoutExport.js). Revoking a key stops both.
//
// Keys: htk_ + 32 random bytes, shown to the owner once. Only the SHA-256
// hash is kept, as the id of scoutKeys/{hash} (the rules let nobody read or
// write that collection), with the partner's name, when it was last used,
// how many entries it sent and the per-key counters for the limits (60 calls
// a minute, 5,000 entries a day; shared/scoutFeed.js rateCheck). A key is
// never logged, and never sent back after it's made.

import { createHash, randomBytes } from 'node:crypto';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { isOwner, memberOk } from './shared/team.js';
import { FEED_LIMITS, KEY_PREFIX, bearerKey, cleanPartnerName, importDoc, importDocId, partnerIdOf, rateCheck, validateFeed } from './shared/scoutFeed.js';
import { readSettings, shareChange, sharingSummary } from './shared/scoutExport.js';
import { exportHandler } from './scoutExport.js';

const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');
export const MAX_KEYS = 10;
// The short id the owner's list uses for a key (never the key itself).
const handleOf = (hash) => hash.slice(0, 16);

function cors(res) {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.set('Access-Control-Max-Age', '3600');
  res.set('Cache-Control', 'no-store');
}
const send = (res, status, body) => res.status(status).json(body);
const fail = (res, status, error) => send(res, status, { ok: false, error });

// The request handler, on its own so the emulator test can call it too.
export function feedHandler({ db, clock = { now: () => Date.now() } }) {
  return async (req, res) => {
    cors(res);
    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return fail(res, 405, 'Use POST.');
    const key = bearerKey(req.get?.('authorization') ?? req.headers?.authorization);
    if (!key) return fail(res, 401, 'Missing or badly formed key: send the header Authorization: Bearer <your key>.');
    const keyRef = db.doc(`scoutKeys/${sha256(key)}`);
    const keyDoc = await keyRef.get();
    if (!keyDoc.exists || keyDoc.get('revoked') === true) return fail(res, 401, 'That key isn’t right, or it was turned off. Ask the Harry Trotters for a new one.');
    const size = req.rawBody?.length ?? Buffer.byteLength(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? ''));
    if (size > FEED_LIMITS.bodyBytes) return fail(res, 413, 'The body is over 1 MB. Send fewer entries a call.');
    let body = req.body;
    if (Buffer.isBuffer(body) || typeof body === 'string') {
      try {
        body = JSON.parse(String(body));
      } catch {
        return fail(res, 400, 'The body isn’t JSON. Send { "entries": [ ... ] } with Content-Type: application/json.');
      }
    }
    const now = clock.now();
    const checked = validateFeed(body, now);
    if (checked.error) return fail(res, checked.status, checked.error);
    const { entries } = checked;
    const partnerId = keyDoc.get('partnerId');
    const partner = keyDoc.get('name');
    const refs = entries.map((e) => db.doc(`scoutImports/${importDocId(partnerId, sha256(e.id))}`));
    const out = await db.runTransaction(async (tx) => {
      const k = await tx.get(keyRef);
      if (!k.exists || k.get('revoked') === true) return { status: 401, error: 'That key was just turned off.' };
      const rate = rateCheck(k.get('use') || {}, now, entries.length);
      if (!rate.ok) return { status: 429, error: rate.error, retryAfter: rate.retryAfter };
      const docs = await tx.getAll(...refs);
      const counts = { saved: 0, updated: 0, removed: 0 };
      entries.forEach((e, i) => {
        if (e.deleted) {
          if (docs[i].exists) {
            tx.delete(refs[i]);
            counts.removed++;
          }
          return;
        }
        tx.set(refs[i], importDoc(e, { partner, partnerId, now }));
        counts[docs[i].exists ? 'updated' : 'saved']++;
      });
      tx.update(keyRef, { use: rate.use, lastUsedAt: now, received: (Number(k.get('received')) || 0) + entries.length });
      return counts;
    });
    if (out.status === 429) {
      res.set('Retry-After', String(out.retryAfter));
      return fail(res, 429, out.error);
    }
    if (out.status) return fail(res, out.status, out.error);
    return send(res, 200, { ok: true, ...out });
  };
}

// scoutPartners({ action, ... }), the owner only:
//   list                 → { keys: [{ id, name, hint, createdAt, lastUsedAt, received, revoked,
//                            canRead, share, lastReadAt, reads, sent }] }
//   make { name }        → { key, id }: the key, this once (send only)
//   revoke { id }        → { ok }
//   share { id, canRead?, share? } → { ok, key: its row }
// and for anyone on the team:
//   sharing              → { match: [partner names], pit: [partner names] }
export function scoutPartnerActions({ db, clock = { now: () => Date.now() } }) {
  const col = db.collection('scoutKeys');
  const row = (d) => ({
    id: handleOf(d.id),
    name: d.get('name') || '',
    partnerId: d.get('partnerId') || '',
    hint: d.get('hint') || '',
    createdAt: Number(d.get('createdAt')) || 0,
    createdBy: d.get('createdBy') || '',
    lastUsedAt: Number(d.get('lastUsedAt')) || 0,
    received: Number(d.get('received')) || 0,
    revoked: d.get('revoked') === true,
    revokedAt: Number(d.get('revokedAt')) || 0,
    ...readSettings(d.data()),
    lastReadAt: Number(d.get('lastReadAt')) || 0,
    reads: Number(d.get('reads')) || 0,
    sent: Number(d.get('sent')) || 0,
  });
  return async function run(action, data = {}, me = '') {
    const now = clock.now();
    if (action === 'list') {
      const snap = await col.get();
      return { keys: snap.docs.map(row).sort((a, b) => b.createdAt - a.createdAt) };
    }
    if (action === 'make') {
      const name = cleanPartnerName(data.name);
      const partnerId = partnerIdOf(name);
      if (!name || !partnerId) return { error: 'Name the partner app first.' };
      const live = (await col.where('revoked', '==', false).get()).size;
      if (live >= MAX_KEYS) return { error: `There are already ${MAX_KEYS} keys. Revoke one first.` };
      const key = `${KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
      const hash = sha256(key);
      await col.doc(hash).create({ name, partnerId, hint: key.slice(0, 8), createdAt: now, createdBy: me, revoked: false, received: 0, lastUsedAt: 0, use: {} });
      return { key, id: handleOf(hash) };
    }
    if (action === 'revoke') {
      const id = String(data.id || '');
      const snap = await col.get();
      const d = snap.docs.find((x) => handleOf(x.id) === id);
      if (!d) return { error: 'That key isn’t there any more.' };
      if (d.get('revoked') !== true) await d.ref.update({ revoked: true, revokedAt: now, revokedBy: me });
      return { ok: true };
    }
    if (action === 'share') {
      const id = String(data.id || '');
      const snap = await col.get();
      const d = snap.docs.find((x) => handleOf(x.id) === id);
      if (!d || d.get('revoked') === true) return { error: 'That key isn’t there any more.' };
      const next = shareChange(d.data(), { canRead: data.canRead, share: data.share });
      if (next.error) return next;
      await d.ref.update({ canRead: next.canRead, share: next.share, shareAt: now, shareBy: me });
      return { ok: true, key: row(await d.ref.get()) };
    }
    if (action === 'sharing') {
      const snap = await col.where('canRead', '==', true).get();
      return sharingSummary(snap.docs.map((d) => d.data()));
    }
    return { error: 'Unknown action.' };
  };
}

export function scoutFeedFunctions({ db, renamer, clock }) {
  const scoutFeed = onRequest({ invoker: 'public', maxInstances: 3, concurrency: 20, memory: '256MiB', timeoutSeconds: 30 }, feedHandler({ db, clock }));
  const actions = scoutPartnerActions({ db, clock });
  const scoutPartners = onCall({ maxInstances: 2, invoker: 'public' }, async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const body = req.data && typeof req.data === 'object' ? req.data : {};
    const action = String(body.action || '');
    // Everyone on the team may see who reads our scouting (names only).
    if (action === 'sharing') return actions('sharing');
    const rename = await renamer();
    if (!isOwner(member.data(), rename)) throw new HttpsError('permission-denied', 'Only the owner can make partner keys.');
    const out = await actions(action, body, rename(member.get('name') || ''));
    if (out.error) throw new HttpsError('invalid-argument', out.error);
    return out;
  });
  const scoutExport = onRequest({ invoker: 'public', maxInstances: 3, concurrency: 20, memory: '256MiB', timeoutSeconds: 60 }, exportHandler({ db, renamer, clock }));
  return { scoutFeed, scoutPartners, scoutExport };
}
