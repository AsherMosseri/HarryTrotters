// The partner API, part 2 (4.0): a partner's scouting site READS the
// scouting our own team enters, with the same kind of key it sends with
// (functions/scoutExport.js), once the owner turned on "Can read our
// scouting" for that key. Nothing here calls, signs in to or reads the
// partner's site.
//
// GET {functions URL}/scoutExport?event=USFLFNM3, Authorization: Bearer htk_...
// This file decides what a key may see (its share settings), turns our docs
// into the send format's field names (docs/scout-api.md), pages the answer
// and keeps the per-key read limits. Plain JavaScript (no Node-only parts):
// the app's Partner apps and the demo read it too.
//
// What can leave the team, and only what the owner ticked for the key:
//   matches  our match scouting (the form's answers, the 1-5 ratings, tags)
//   autos    the auto paths drawn on a scouted match
//   pit      our pit scouting's five answers
//   photos   pit photos, as links that stop working after an hour
// Never: notes (a match's note, the pit's Notes), whether we want a team as a
// partner (wantPartner: our own plans), who's watching which robot, anything a partner sent us
// (scoutImports is never read), uids, emails or who uploaded a photo. Each
// entry has the scout's current name (after renames), as the app shows it.

import { cleanMatch, cleanPit, mirrorPoint, pairPts, shareable } from './scout2.js';
import { RATING_IDS, TAG_IDS, TAGS } from './scout.js';
import { TEAM_NUMBER } from './matches.js';
import { AUTO } from './autoPath.js';

export const READ_LIMITS = { callsPerMinute: 60, callsPerDay: 5000, pageMax: 100, pageDefault: 50, photoMinutes: 60 };
export const SHARE_KEYS = ['matches', 'pit', 'photos', 'autos'];

export const exportUrl = (projectId, region = 'us-central1') => `https://${region}-${projectId}.cloudfunctions.net/scoutExport`;

// ---------- a key's settings ----------

// What a key may read, from its scoutKeys doc. Reading is off unless the
// owner turned it on; a revoked key reads nothing. Matches are on by default
// once reading is on; photos need pit scouting.
export function readSettings(k = {}) {
  const s = k && typeof k.share === 'object' && k.share ? k.share : {};
  const pit = s.pit === true;
  return {
    canRead: k?.canRead === true && k?.revoked !== true,
    share: { matches: s.matches !== false, pit, photos: pit && s.photos === true, autos: s.autos === true },
  };
}

// The owner's change to a key: { canRead?, share?: { matches?, pit?, photos?, autos? } }
// on top of what it has → { canRead, share } to save, or { error }.
export function shareChange(current = {}, data = {}) {
  const cur = readSettings({ ...current, revoked: false });
  if (data.canRead != null && typeof data.canRead !== 'boolean') return { error: 'Reading must be on or off.' };
  const share = { ...cur.share };
  if (data.share != null) {
    if (typeof data.share !== 'object' || Array.isArray(data.share)) return { error: 'Pick what to share.' };
    for (const [k, v] of Object.entries(data.share)) {
      if (!SHARE_KEYS.includes(k)) return { error: 'Unknown thing to share.' };
      if (typeof v !== 'boolean') return { error: 'Each thing to share is on or off.' };
      share[k] = v;
    }
  }
  if (!share.pit) share.photos = false;
  return { canRead: data.canRead ?? cur.canRead, share };
}

// For everyone on the team (the match and pit screens' "Shared with ..."
// line): the partners that can read, per screen. keys: scoutKeys docs' data.
export function sharingSummary(keys = []) {
  const match = new Set();
  const pit = new Set();
  for (const k of keys) {
    const { canRead, share } = readSettings(k);
    if (!canRead || !k.name) continue;
    if (share.matches || share.autos) match.add(k.name);
    if (share.pit) pit.add(k.name);
  }
  const sorted = (s) => [...s].sort((a, b) => a.localeCompare(b));
  return { match: sorted(match), pit: sorted(pit) };
}

// "Shared with Stallyn Scout with your name" ('' when nobody reads).
export function shareLine(names = []) {
  const list = [...new Set(names.filter(Boolean))];
  if (!list.length) return '';
  const who = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return `Shared with ${who} with your name`;
}

// ---------- limits per key ----------

// readUse: the key's read counters { minute, calls, day, dayCalls }. One call
// at `now` → { ok: true, use } or { ok: false, error, retryAfter (seconds) }.
// A minute and a day are UTC.
export function readRateCheck(use = {}, now = Date.now(), limits = READ_LIMITS) {
  const minute = Math.floor(now / 60000);
  const day = new Date(now).toISOString().slice(0, 10);
  const calls = use?.minute === minute ? Number(use.calls) || 0 : 0;
  const dayCalls = use?.day === day ? Number(use.dayCalls) || 0 : 0;
  if (calls >= limits.callsPerMinute) return { ok: false, error: `Too many calls: at most ${limits.callsPerMinute} a minute. Wait a minute and ask again.`, retryAfter: 60 - Math.floor((now % 60000) / 1000) };
  if (dayCalls >= limits.callsPerDay) {
    const d = new Date(now);
    const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
    return { ok: false, error: `Too many calls today: at most ${limits.callsPerDay} a day (UTC). Ask again tomorrow.`, retryAfter: Math.ceil((midnight - now) / 1000) };
  }
  return { ok: true, use: { minute, calls: calls + 1, day, dayCalls: dayCalls + 1 } };
}

// ---------- the query ----------

// The cursor is the place in the list plus the filters it was made with, as
// URL-safe base64 of a little JSON. Nothing in it is secret.
export function encodeCursor({ event, since = 0, after, asOf }) {
  return btoa(JSON.stringify({ v: 1, e: event, s: since, a: after, t: asOf })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeCursor(text) {
  try {
    const s = String(text).replace(/-/g, '+').replace(/_/g, '/');
    const o = JSON.parse(atob(s + '='.repeat((4 - (s.length % 4)) % 4)));
    if (o?.v !== 1 || !EVENT.test(o.e) || typeof o.a !== 'string' || !o.a || o.a.length > 200 || !Number.isFinite(o.s) || !Number.isFinite(o.t)) return null;
    return { event: o.e, since: o.s, after: o.a, asOf: o.t };
  } catch {
    return null;
  }
}

const EVENT = /^[A-Z0-9]{3,20}$/;
// updatedSince: milliseconds (or seconds) since 1970, or an ISO date.
function sinceOf(v, now) {
  const t = String(v).trim();
  let ms = NaN;
  if (/^\d{1,16}$/.test(t)) ms = Number(t) < 1e11 ? Number(t) * 1000 : Number(t);
  else if (/^\d{4}-\d{2}-\d{2}/.test(t)) ms = Date.parse(t);
  if (!Number.isFinite(ms) || ms < 0 || ms > now + 86400000) return null;
  return Math.round(ms);
}

// A request's query → { event, since, after, asOf, limit } or { status: 400, error }.
// With a cursor, the event and updatedSince come from it (sending different
// ones is a mistake, so it's turned away). A limit over the cap is the cap.
export function readQuery(query = {}, now = Date.now(), limits = READ_LIMITS) {
  const get = (k) => {
    const v = Array.isArray(query?.[k]) ? query[k][0] : query?.[k];
    return v == null || v === '' ? undefined : String(v);
  };
  const bad = (error) => ({ status: 400, error });
  let limit = limits.pageDefault;
  if (get('limit') != null) {
    if (!/^\d{1,6}$/.test(get('limit')) || Number(get('limit')) < 1) return bad(`limit: must be a whole number from 1 to ${limits.pageMax}.`);
    limit = Math.min(limits.pageMax, Number(get('limit')));
  }
  const event = get('event') != null ? get('event').trim().toUpperCase() : undefined;
  if (event != null && !EVENT.test(event)) return bad('event: must be an FTC event code, like USFLFNM3 (letters and digits).');
  let since;
  if (get('updatedSince') != null) {
    since = sinceOf(get('updatedSince'), now);
    if (since == null) return bad('updatedSince: must be a time: milliseconds since 1970, or an ISO date like "2027-01-16T10:30:00Z".');
  }
  if (get('cursor') != null) {
    const c = decodeCursor(get('cursor'));
    if (!c) return bad('cursor: isn’t one we gave. Start again without it.');
    if ((event != null && event !== c.event) || (since != null && since !== c.since)) return bad('cursor: it keeps the event and updatedSince of its first page. Send only the cursor (and limit).');
    return { event: c.event, since: c.since, after: c.after, asOf: c.asOf, limit };
  }
  if (!event) return bad('event: add ?event= with an FTC event code, like USFLFNM3.');
  return { event, since: since || 0, after: '', asOf: now, limit };
}

// ---------- our docs in the send format ----------

const ALLIANCE = { red: 'Red', blue: 'Blue' };
const iso = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString() : undefined);
const share4 = (inches) => Math.round((inches / AUTO.field) * 10000) / 10000;
// A doc id we put after "match-", "pit-" or "auto-" (Firestore's own ids).
const ID = /^[A-Za-z0-9_-]{1,100}$/;
// Only our own pit photos' files (a folder per photo under scout/), so a
// scout doc can't point the server at any other file to share.
export const PHOTO_PATH = /^scout\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}$/;

// The scout's name as the app shows it now (after renames); never an email.
export function scouterName(by, rename = (n) => n) {
  const n = String(rename(String(by || '')) || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return n && !n.includes('@') ? n : '';
}

function head(kind, id, { team, event, match, alliance, by, at, updatedAt }, rename) {
  const out = { id: `${kind}-${id}`, kind, team: Number(team), event };
  if (match) out.matchNumber = match;
  if (ALLIANCE[alliance]) out.alliance = ALLIANCE[alliance];
  const name = scouterName(by, rename);
  if (name) out.scouterName = name;
  out.scouterTeam = TEAM_NUMBER;
  const when = iso(at);
  if (when) out.at = when;
  out.updatedAt = iso(updatedAt);
  return out;
}
const teamOk = (n) => Number.isInteger(Number(n)) && Number(n) > 0 && Number(n) < 100000;

// One scouted match → its items: [{ id, updatedAt, entry }], the match (if
// matches are shared and it has something besides a note) and its auto path
// (if autos are shared and one was drawn).
//   m: { id, event, entry: scoutEntries data, detail: scoutData data or null,
//        at, updatedAt } (times in ms; updatedAt is the server's last write)
export function matchItems(m, share, rename) {
  const out = [];
  const e = m.entry || {};
  if (!ID.test(m.id || '') || !teamOk(e.team)) return out;
  const { path, alliance: side, ...raw } = m.detail?.d || {};
  const alliance = side || path?.alliance || '';
  const base = { team: e.team, event: m.event, match: typeof e.match === 'string' ? e.match.slice(0, 12) : '', alliance, by: e.createdBy, at: m.at, updatedAt: m.updatedAt };
  if (share.matches) {
    const d = shareable(cleanMatch(raw));
    const ratings = {};
    for (const k of RATING_IDS) {
      const v = e.ratings?.[k];
      if (Number.isInteger(v) && v >= 1 && v <= 5) ratings[k] = v;
    }
    const tags = [...new Set(Array.isArray(e.tags) ? e.tags : [])].filter((t) => TAG_IDS.includes(t));
    if (Object.keys(d).length || Object.keys(ratings).length || tags.length) {
      const entry = { ...head('match', m.id, base, rename), ...d };
      if (Object.keys(ratings).length) Object.assign(entry, { ratings, ratingScale: 5 });
      if (tags.length) entry.tags = tags;
      out.push({ id: entry.id, updatedAt: m.updatedAt, entry });
    }
  }
  const pts = share.autos && path ? pairPts(path.pts).filter((p) => p.every(Number.isFinite)) : [];
  if (pts.length) {
    // Kept on the red side; sent back on the robot's own side, as shares of
    // the field, the way the send format takes them.
    const own = path.alliance === 'blue' ? mirrorPoint : (p) => p;
    const entry = { ...head('auto', m.id, base, rename), pathMode: 'Draw Path', poses: pts.map((p) => own(p).map(share4)) };
    if (path.start) entry.start = path.start;
    const marks = (Array.isArray(path.marks) ? path.marks : []).filter((k) => k && Number.isFinite(k.x) && Number.isFinite(k.y) && ['score', 'park'].includes(k.k));
    if (marks.length) entry.marks = marks.map((k) => {
      const [x, y] = own([k.x, k.y]);
      return { x: share4(x), y: share4(y), kind: k.k };
    });
    out.push({ id: entry.id, updatedAt: m.updatedAt, entry });
  }
  return out;
}

// One pit scout → { id, updatedAt, entry, photoPaths } or null (pit not
// shared, or nothing in it that may leave: only notes, or only photos while
// photos aren't shared). photoPaths: the files to make short-lived links for.
//   p: { id, event, data: scoutData data, updatedAt }
export function pitItem(p, share, rename) {
  const data = p.data || {};
  if (!share.pit || !ID.test(p.id || '') || !teamOk(data.team)) return null;
  const { photos = [], ...answers } = cleanPit(data.d || {});
  delete answers.extraNotes;
  const photoPaths = share.photos ? photos.map((x) => x.path).filter((x) => typeof x === 'string' && PHOTO_PATH.test(x)) : [];
  if (!Object.keys(answers).length && !photoPaths.length) return null;
  const entry = { ...head('pit', p.id, { team: data.team, event: p.event, by: data.by, at: data.at, updatedAt: p.updatedAt }, rename), ...answers };
  return { id: entry.id, updatedAt: p.updatedAt, entry, photoPaths };
}

// Everything a key may read for one event, in id order.
export function exportItems({ matches = [], pits = [], share, rename }) {
  const items = [...matches.flatMap((m) => matchItems(m, share, rename)), ...pits.map((p) => pitItem(p, share, rename)).filter(Boolean)];
  return items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// One page: the items changed since `since` after the id `after`, at most
// `limit`. next: the last id when there's more. ids (the last page only):
// every id the key may read for the event now, whatever `since` was, so the
// partner can drop what we deleted or stopped sharing.
export function pageOf(items, { since = 0, after = '', limit = READ_LIMITS.pageDefault }) {
  const rest = items.filter((x) => (x.updatedAt || 0) >= since && x.id > after);
  const page = rest.slice(0, limit);
  const more = rest.length > page.length;
  return { page, next: more ? page[page.length - 1].id : null, ids: more ? null : items.map((x) => x.id) };
}

// The answer for a page. photos: per pit item id, the short-lived links made
// for it (a photo whose link couldn't be made is left out).
export function answerOf({ event, asOf, since, share, page, next, ids, photos = {}, photoUntil = 0 }) {
  const entries = page.map((x) => {
    const links = photos[x.id] || [];
    return links.length ? { ...x.entry, photos: links, photosExpireAt: iso(photoUntil) } : x.entry;
  });
  return {
    ok: true,
    event,
    asOf: iso(asOf),
    shared: { ...share },
    entries,
    next: next ? encodeCursor({ event, since, after: next, asOf }) : null,
    ...(ids ? { ids } : {}),
  };
}

// ---------- for the docs ----------

export const TAG_LINES = TAGS.map(([id, label]) => `"${id}" (${label})`).join(', ');

// A made-up answer, worked out by the code above, for the docs.
export function exampleAnswer() {
  const t = (s) => Date.parse(s);
  const share = { matches: true, pit: true, photos: true, autos: true };
  const items = exportItems({
    share,
    rename: (n) => n,
    matches: [
      {
        id: 'a8Kq2LmN0pXr',
        event: 'USFLFNM3',
        at: t('2027-01-16T10:42:00Z'),
        updatedAt: t('2027-01-16T10:43:10Z'),
        entry: { team: 16759, match: 'Q14', ratings: { auto: 4, teleop: 5, endgame: 3, reliability: 4, drive: 4 }, tags: ['fastCycles'], note: 'never sent', createdBy: 'Scout A' },
        detail: { d: { alliance: 'red', autoLeave: true, autoPark: false, autoPollenHive: 3, autoHiveTips: 0, autoDidNothing: false, teleopPollen: 11, teleopNectar: 2, teleopHiveTips: 1, scoringRating: 'OK', doesNectar: true, defense: 'Heavy', endgamePark: true, brokeDown: false, lotsOfFouls: true, path: { alliance: 'red', start: 'rear', pts: [24, 9, 40, 30, 36, 60], marks: [{ x: 36, y: 60, k: 'score' }] } } },
      },
    ],
    pits: [
      {
        id: 'c3Vb7YtQ1zWe',
        event: 'USFLFNM3',
        updatedAt: t('2027-01-16T09:15:30Z'),
        data: { team: 16759, by: 'Scout B', at: t('2027-01-16T09:15:00Z'), d: { drivetrain: 'Mecanum', scoresIn: ['Hive', 'Flower'], autoCapabilities: ['Leave / Park', 'Launches'], parksAtEnd: true, endgameFlowers: false, extraNotes: 'never sent', photos: [{ path: 'scout/k2j4h6/p9x8w7', url: 'never sent' }] } },
      },
    ],
  });
  const asOf = t('2027-01-16T11:00:00Z');
  const { page, next, ids } = pageOf(items, { limit: 50 });
  const link = 'https://storage.googleapis.com/YOUR_BUCKET/scout/k2j4h6/p9x8w7.jpg?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Expires=3600&X-Goog-Signature=...';
  return answerOf({ event: 'USFLFNM3', asOf, since: 0, share, page, next, ids, photos: { 'pit-c3Vb7YtQ1zWe': [link] }, photoUntil: asOf + READ_LIMITS.photoMinutes * 60000 });
}
