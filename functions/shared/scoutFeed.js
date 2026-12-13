// The partner API (4.0): another scouting site sends us the entries its
// owner chooses to share, with a key Asher made for it. We only ever receive:
// nothing here calls, signs in to or reads the partner's site.
//
// POST {functions URL}/scoutFeed, Authorization: Bearer htk_..., JSON
// { entries: [...] } (functions/scoutFeed.js). This file checks a call's body
// (every field, its type and size), works out our doc for each entry, maps
// their star ratings onto ours, keeps the per-key limits, and writes the
// docs for the other site's owner (the app's "Copy the docs" and
// docs/scout-api.md are this same text). The site reads it too.

import { MATCH_KEYS, cleanMatch, cleanPit, cleanScoutPath, DRIVES, SCORES_IN, AUTO_CAPS, COUNTERS, CHOICES, YES_NO } from './scout2.js';
import { matchLabelOf } from './scout.js';
import { READ_LIMITS, TAG_LINES, exampleAnswer } from './scoutExport.js';

export const KEY_PREFIX = 'htk_';
export const FEED_LIMITS = { entries: 100, callsPerMinute: 60, entriesPerDay: 5000, bodyBytes: 1000000, extraFields: 40 };
export const KINDS = ['match', 'pit', 'note', 'rating', 'photo', 'auto', 'video'];
export const PARTNER_NAME_MAX = 40;

// A key looks like htk_ and 43 or more URL-safe characters (32 random bytes).
export const keyLooksRight = (k) => typeof k === 'string' && /^htk_[A-Za-z0-9_-]{43,100}$/.test(k);
// The key from an Authorization header, or ''.
export function bearerKey(header) {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(String(header || ''));
  return m && keyLooksRight(m[1]) ? m[1] : '';
}

// The partner's id, from its name: "Stallyn Scout" → stallyn-scout. A new key
// for the same name keeps the same id, so entries sent again with a new key
// update the same docs.
export function partnerIdOf(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
}
export const cleanPartnerName = (name) => String(name || '').replace(/\s+/g, ' ').trim().slice(0, PARTNER_NAME_MAX);

// Our doc id for one of their entries: the partner's id and a hash of their
// entry's id (digestHex: SHA-256 of the id, worked out by the caller), so
// sending it again updates the same doc and never makes a second one.
export const importDocId = (partnerId, digestHex) => `${partnerId}__${String(digestHex).slice(0, 32)}`;

// Their league's meet names → FTC event codes (the FUN League's), else an
// event code as sent (letters and digits), else ''.
const MEETS = { 1: 'USFLFNM1', 2: 'USFLFNM2', 3: 'USFLFNM3' };
export function eventCodeOf(text) {
  const t = String(text || '').trim();
  const meet = /meet\s*(\d)/i.exec(t);
  if (meet && MEETS[meet[1]]) return MEETS[meet[1]];
  if (/tournament/i.test(t)) return 'USFLFNLT';
  return /^[A-Za-z0-9]{3,20}$/.test(t) ? t.toUpperCase() : '';
}

// A 1-5 star rating, or 1-10 (scale 10, or any value above 5) halved, to one decimal.
export function ratingTo5(v, scale = 5) {
  const n = Number(v);
  if (typeof v !== 'number' || !Number.isFinite(n) || n < 1) return null;
  if (scale === 10 || n > 5) return n <= 10 ? Math.round((n / 2) * 10) / 10 : null;
  return Math.round(n * 10) / 10;
}
// Their ratings onto ours: ratings.{auto, teleop, endgame, reliability, drive},
// and their star rows (ratingAuto, ratingTeleop, ratingReliable) onto our
// Auto, TeleOp and Reliability. Nothing is made up for rows they don't have.
export function partnerRatings(e) {
  const out = {};
  const scale = e.ratingScale === 10 ? 10 : 5;
  for (const k of ['auto', 'teleop', 'endgame', 'reliability', 'drive']) {
    const v = ratingTo5(e.ratings?.[k], scale);
    if (v != null) out[k] = v;
  }
  for (const [theirs, ours] of [
    ['ratingAuto', 'auto'],
    ['ratingTeleop', 'teleop'],
    ['ratingReliable', 'reliability'],
  ]) {
    const v = ratingTo5(e[theirs], scale);
    if (v != null) out[ours] = v;
  }
  return out;
}

// ---------- checking a call ----------

class Bad extends Error {}
const bad = (where, what) => {
  throw new Bad(`${where}: ${what}`);
};
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

function str(v, where, max, { req = false } = {}) {
  if (v == null || v === '') {
    if (req) bad(where, 'is required');
    return undefined;
  }
  if (typeof v === 'number' && Number.isFinite(v)) v = String(v);
  if (typeof v !== 'string') bad(where, `must be text (at most ${max} characters)`);
  const t = v.replace(/\s+/g, ' ').trim();
  if (req && !t) bad(where, 'is required');
  return t.slice(0, max) || undefined;
}
function int(v, where, min, max, { digits = false } = {}) {
  if (v == null || v === '') return undefined;
  if (digits && typeof v === 'string' && /^\s*\d{1,6}\s*$/.test(v)) v = Number(v);
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) bad(where, `must be a whole number from ${min} to ${max}`);
  return v;
}
function num(v, where, min, max) {
  if (v == null || v === '') return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) bad(where, `must be a number from ${min} to ${max}`);
  return Math.round(v * 10) / 10;
}
function yes(v, where) {
  if (v == null || v === '') return undefined;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string' && /^(yes|true)$/i.test(v.trim())) return true;
  if (typeof v === 'string' && /^(no|false)$/i.test(v.trim())) return false;
  bad(where, 'must be true or false (or "Yes" / "No")');
}
function oneOf(v, where, opts) {
  if (v == null || v === '') return undefined;
  const hit = typeof v === 'string' ? opts.find((o) => o.toLowerCase() === v.trim().toLowerCase()) : null;
  if (!hit) bad(where, `must be one of ${opts.map((o) => `"${o}"`).join(', ')}`);
  return hit;
}
function someOf(v, where, opts) {
  if (v == null || v === '') return undefined;
  const list = Array.isArray(v) ? v : [v];
  if (list.length > opts.length * 2) bad(where, 'has too many items');
  return list.map((x, i) => oneOf(x, `${where}[${i}]`, opts));
}
function url(v, where) {
  const t = str(v, where, 600);
  if (t == null) return undefined;
  let u;
  try {
    u = new URL(t);
  } catch {
    bad(where, 'must be a full https:// link');
  }
  if (u.protocol !== 'https:') bad(where, 'must be a full https:// link');
  return u.toString();
}
function when(v, where, now) {
  if (v == null || v === '') return undefined;
  let ms;
  if (typeof v === 'number' && Number.isFinite(v)) ms = v < 1e11 ? v * 1000 : v;
  else if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v.trim())) ms = Date.parse(v.trim());
  else bad(where, 'must be a time: milliseconds since 1970, or an ISO date like "2027-01-16T10:30:00Z"');
  if (!Number.isFinite(ms) || ms < Date.UTC(2020, 0, 1) || ms > now + 86400000) bad(where, 'is not a sensible time');
  return Math.round(ms);
}
function alliance(v, where) {
  if (v == null || v === '') return undefined;
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (/^red( alliance)?$/.test(t)) return 'red';
  if (/^blue( alliance)?$/.test(t)) return 'blue';
  if (/^both( sides)?$/.test(t)) return 'both';
  bad(where, 'must be "Red", "Blue" or "Both Sides"');
}
// Field points: [x, y] or { x, y }. From 0 to 1 (a share of the field), or
// inches from 0 to 144. x runs from the red alliance wall (left) to the blue
// one, y from the rear wall to the audience.
function points(v, where) {
  if (v == null) return undefined;
  if (!Array.isArray(v) || v.length > 400) bad(where, 'must be a list of at most 400 points');
  const pts = v.map((p, i) => {
    const xy = Array.isArray(p) ? p : isObj(p) ? [p.x, p.y] : null;
    if (!xy || xy.length !== 2 || !xy.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 144)) bad(`${where}[${i}]`, 'must be [x, y] or { "x": .., "y": .. } with numbers from 0 to 1 (or inches, 0 to 144)');
    return xy;
  });
  const share = pts.every(([x, y]) => x <= 1 && y <= 1);
  return share ? pts.map(([x, y]) => [x * 144, y * 144]) : pts;
}

const PROBLEMS = ['Broke Down', 'Lots Of Fouls'];
const PARTS = ['Auto', 'TeleOp', 'Endgame', 'Other'];

// One entry: { ...clean } or throws Bad. Unknown fields are left out.
function cleanEntry(e, i, now) {
  const at = `entries[${i}]`;
  if (!isObj(e)) bad(at, 'must be an object');
  const id = str(e.id, `${at}.id`, 100, { req: true });
  const deleted = yes(e.deleted, `${at}.deleted`) === true;
  const team = int(e.team ?? e.teamNumber, `${at}.team`, 1, 99999, { digits: true });
  if (deleted) return { id, deleted: true, ...(team ? { team } : {}) };
  if (!team) bad(`${at}.team`, 'is required (the team number, 1 to 99999)');
  const kind = e.kind == null || e.kind === '' ? 'match' : oneOf(e.kind, `${at}.kind`, KINDS);
  const out = { id, kind, team };
  const eventName = str(e.event ?? e.eventCode ?? e.meet, `${at}.event`, 60);
  if (eventName) Object.assign(out, { eventName, event: eventCodeOf(eventName) });
  const m = e.match ?? e.matchNumber;
  if (m != null && m !== '') {
    if (typeof m === 'number') out.match = `Q${int(m, `${at}.match`, 1, 999)}`;
    else out.match = matchLabelOf(str(m, `${at}.match`, 12)) || bad(`${at}.match`, 'must be a match number like 12 or "Q12"');
  }
  const side = alliance(e.alliance, `${at}.alliance`);
  if (side) out.alliance = side;
  const scouter = str(e.scouter ?? e.scouterName, `${at}.scouter`, 60);
  if (scouter) out.scouter = scouter;
  const scouterTeam = int(e.scouterTeam, `${at}.scouterTeam`, 1, 99999, { digits: true });
  if (scouterTeam) out.scouterTeam = scouterTeam;
  let approved = yes(e.approved, `${at}.approved`);
  if (approved == null && e.reviewStatus != null) {
    const r = oneOf(e.reviewStatus, `${at}.reviewStatus`, ['Approved', 'Not used', 'Pending']);
    approved = r === 'Approved' ? true : r === 'Not used' ? false : undefined;
  }
  if (approved != null) out.approved = approved;
  const t = when(e.at ?? e.updatedAt ?? e.createdAt, `${at}.at`, now);
  if (t) out.at = t;
  const note = str(e.note ?? e.notes ?? e.text, `${at}.note`, 1000);
  if (note) out.note = note;
  if (e.tags != null) {
    if (!Array.isArray(e.tags) || e.tags.length > 12) bad(`${at}.tags`, 'must be a list of at most 12 short texts');
    const tags = e.tags.map((x, k) => str(x, `${at}.tags[${k}]`, 30)).filter(Boolean);
    if (tags.length) out.tags = tags;
  }
  // Their numbers, shown as sent (and on the team page).
  const nums = {};
  for (const k of ['auto', 'teleop', 'endgame', 'total']) {
    const v = num(e[k], `${at}.${k}`, 0, 1000);
    if (v != null) nums[k] = v;
  }
  if (Object.keys(nums).length) out.nums = nums;
  // Star ratings, on our 1-5.
  if (e.ratings != null && !isObj(e.ratings)) bad(`${at}.ratings`, 'must be an object like { "auto": 4 }');
  if (e.ratingScale != null && e.ratingScale !== 5 && e.ratingScale !== 10) bad(`${at}.ratingScale`, 'must be 5 or 10');
  for (const k of ['auto', 'teleop', 'endgame', 'reliability', 'drive']) num(e.ratings?.[k], `${at}.ratings.${k}`, 1, 10);
  for (const k of ['ratingAuto', 'ratingTeleop', 'ratingReliable']) num(e[k], `${at}.${k}`, 1, 10);
  const ratings = partnerRatings(e);
  if (Object.keys(ratings).length) out.ratings = ratings;
  // The match form.
  const d = {};
  for (const [k, , , max] of COUNTERS) {
    const v = int(e[k], `${at}.${k}`, 0, max);
    if (v != null) d[k] = v;
  }
  for (const [k] of YES_NO) {
    const v = yes(e[k], `${at}.${k}`);
    if (v != null) d[k] = v;
  }
  for (const [k, , , opts] of CHOICES) {
    const v = oneOf(e[k], `${at}.${k}`, opts);
    if (v) d[k] = v;
  }
  const problems = someOf(e.problems, `${at}.problems`, PROBLEMS);
  if (problems) {
    d.brokeDown = d.brokeDown || problems.includes('Broke Down');
    d.lotsOfFouls = d.lotsOfFouls || problems.includes('Lots Of Fouls');
  }
  const match = cleanMatch(d);
  if (Object.keys(match).length) out.d = match;
  // The pit form.
  const pit = cleanPit({
    drivetrain: oneOf(e.drivetrain, `${at}.drivetrain`, DRIVES),
    scoresIn: someOf(e.scoresIn, `${at}.scoresIn`, SCORES_IN),
    autoCapabilities: someOf(e.autoCapabilities, `${at}.autoCapabilities`, AUTO_CAPS),
    parksAtEnd: yes(e.parksAtEnd, `${at}.parksAtEnd`),
    endgameFlowers: yes(e.endgameFlowers, `${at}.endgameFlowers`),
    extraNotes: str(e.extraNotes, `${at}.extraNotes`, 500),
  });
  if (Object.keys(pit).length) out.pit = pit;
  // Photos and video: links only.
  const photos = [];
  if (e.photoUrl != null) photos.push(url(e.photoUrl, `${at}.photoUrl`));
  if (e.photos != null) {
    if (!Array.isArray(e.photos) || e.photos.length > 4) bad(`${at}.photos`, 'must be a list of at most 4 https:// links');
    e.photos.forEach((p, k) => photos.push(url(p, `${at}.photos[${k}]`)));
  }
  if (photos.filter(Boolean).length) out.photos = photos.filter(Boolean);
  const video = url(e.videoUrl, `${at}.videoUrl`);
  if (video) out.videoUrl = video;
  const part = oneOf(e.part, `${at}.part`, PARTS);
  if (part) out.part = part;
  const caption = str(e.caption, `${at}.caption`, 200);
  if (caption) out.caption = caption;
  // An auto path.
  const name = str(e.name, `${at}.name`, 80);
  if (name) out.name = name;
  const mode = oneOf(e.pathMode, `${at}.pathMode`, ['Tap Key Poses', 'Draw Path']);
  const drawn = points(e.path, `${at}.path`) || points(e.poses, `${at}.poses`);
  if (drawn?.length) {
    const p = cleanScoutPath({ alliance: side === 'blue' ? 'blue' : 'red', points: drawn.length > 80 ? thin(drawn, 80) : drawn, marks: [] });
    if (p) out.path = { ...p, ...(side === 'both' ? { both: true } : {}), ...(mode ? { mode } : {}) };
  }
  // Anything else, flat: up to 40 short texts or numbers.
  if (e.extra != null) {
    if (!isObj(e.extra)) bad(`${at}.extra`, 'must be an object of short texts or numbers');
    const keys = Object.keys(e.extra);
    if (keys.length > FEED_LIMITS.extraFields) bad(`${at}.extra`, `has more than ${FEED_LIMITS.extraFields} fields`);
    const extra = {};
    for (const k of keys) {
      if (!/^[A-Za-z0-9_ -]{1,40}$/.test(k)) bad(`${at}.extra`, `field name "${String(k).slice(0, 40)}" must be up to 40 letters, digits, spaces, _ or -`);
      const v = e.extra[k];
      if (typeof v === 'number' && Number.isFinite(v)) extra[k] = v;
      else if (typeof v === 'string') extra[k] = v.replace(/\s+/g, ' ').trim().slice(0, 200);
      else if (typeof v === 'boolean') extra[k] = v;
      else if (v != null) bad(`${at}.extra.${k}`, 'must be a short text, a number or true/false');
    }
    if (Object.keys(extra).length) out.extra = extra;
  }
  return out;
}
// Every nth point of a long list, ends kept.
function thin(pts, max) {
  const step = (pts.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => pts[Math.round(i * step)]);
}

// A call's body → { entries } or { error, status }. One bad entry turns the
// whole call away (nothing is saved), with where and what in the error.
export function validateFeed(body, now = Date.now()) {
  if (!isObj(body)) return { status: 400, error: 'Send JSON like { "entries": [ ... ] }.' };
  if (!Array.isArray(body.entries)) return { status: 400, error: 'entries: must be a list of entries.' };
  if (!body.entries.length) return { status: 400, error: 'entries: the list is empty.' };
  if (body.entries.length > FEED_LIMITS.entries) return { status: 413, error: `Too many entries: at most ${FEED_LIMITS.entries} in one call. Send the rest in another call.` };
  try {
    const entries = body.entries.map((e, i) => cleanEntry(e, i, now));
    const ids = new Set();
    entries.forEach((e, i) => {
      if (ids.has(e.id)) bad(`entries[${i}].id`, `"${e.id}" is in this call twice`);
      ids.add(e.id);
    });
    return { entries };
  } catch (e) {
    if (e instanceof Bad) return { status: 400, error: e.message };
    throw e;
  }
}

// ---------- limits per key ----------

// use: the key's counters { minute, calls, day, entries }. A call of n
// entries at `now`: { ok: true, use: next counters } or
// { ok: false, error, retryAfter (seconds) }. A minute and a day are UTC.
export function rateCheck(use = {}, now = Date.now(), n = 0, limits = FEED_LIMITS) {
  const minute = Math.floor(now / 60000);
  const day = new Date(now).toISOString().slice(0, 10);
  const calls = use?.minute === minute ? Number(use.calls) || 0 : 0;
  const entries = use?.day === day ? Number(use.entries) || 0 : 0;
  if (calls >= limits.callsPerMinute)
    return { ok: false, error: `Too many calls: at most ${limits.callsPerMinute} a minute. Wait a minute and send again.`, retryAfter: 60 - Math.floor((now % 60000) / 1000) };
  if (entries + n > limits.entriesPerDay) {
    const midnight = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);
    return {
      ok: false,
      error: `Too many entries today: at most ${limits.entriesPerDay} a day (UTC), ${Math.max(0, limits.entriesPerDay - entries)} left. Send the rest tomorrow.`,
      retryAfter: Math.ceil((midnight - now) / 1000),
    };
  }
  return { ok: true, use: { minute, calls: calls + 1, day, entries: entries + n } };
}

// The doc we keep for one of their entries (written only by the server).
export function importDoc(entry, { partner, partnerId, now }) {
  const { id, ...rest } = entry;
  return { ...rest, srcId: id, partner, partnerId, receivedAt: now, at: entry.at || now };
}

// ---------- the docs for the other site's owner ----------

export const feedUrl = (projectId, region = 'us-central1') => `https://${region}-${projectId}.cloudfunctions.net/scoutFeed`;

const counterLines = COUNTERS.map(([k, label, phase, max]) => `| \`${k}\` | whole number 0 to ${max} | ${label} (${phase === 'auto' ? 'auto' : 'TeleOp'}) |`);
const yesNoLines = YES_NO.filter(([k]) => !['brokeDown', 'lotsOfFouls'].includes(k)).map(([k, label]) => `| \`${k}\` | true / false (or "Yes" / "No") | ${label} |`);
const choiceLines = CHOICES.map(([k, label, , opts]) => `| \`${k}\` | one of ${opts.map((o) => `"${o}"`).join(', ')} | ${label} |`);

export function feedDocs({ url = feedUrl('YOUR_PROJECT'), readUrl = url.replace(/\/scoutFeed$/, '/scoutExport'), key = 'YOUR_KEY' } = {}) {
  const sample = {
    entries: [
      {
        id: 'match-1842',
        kind: 'match',
        team: 16759,
        event: 'League Meet 3',
        matchNumber: 14,
        alliance: 'Red',
        scouterName: 'Scout A',
        scouterTeam: 32313,
        approved: true,
        at: '2027-01-16T10:42:00Z',
        autoLeave: true,
        autoPark: false,
        autoPollenHive: 3,
        autoHiveTips: 0,
        autoDidNothing: false,
        teleopPollen: 11,
        teleopNectar: 2,
        teleopHiveTips: 1,
        scoringRating: 'OK',
        doesNectar: true,
        defense: 'Heavy',
        endgamePark: true,
        problems: ['Lots Of Fouls'],
        note: 'Fast cycles from the near side.',
      },
    ],
  };
  const pit = {
    entries: [
      {
        id: 'pit-77',
        kind: 'pit',
        team: 16759,
        event: 'League Meet 3',
        scouterName: 'Scout A',
        drivetrain: 'Mecanum',
        scoresIn: ['Hive', 'Flower'],
        autoCapabilities: 'Launches',
        parksAtEnd: true,
        endgameFlowers: false,
        extraNotes: 'New intake since Meet 2.',
      },
    ],
  };
  const json = (o) => JSON.stringify(o, null, 2);
  return `# Sending scouting entries to the Harry Trotters app

Thanks for sharing your scouting with us. Your site sends each entry to one
web address, and our app shows it next to our own scouting, marked with your
site's name. We only receive what you send: we never sign in to, call or read
your site. If we turn on reading for your key, your site can also read the
scouting our own team enters: see "Reading our scouting" at the end.

## How to send

- Address: \`${url}\`
- Method: \`POST\`, with the header \`Content-Type: application/json\`
- Your key goes in the header \`Authorization: Bearer ${key}\`. Keep the key on
  your server if you can (it works from a browser too). Anyone with it can
  send entries as your site, so don't post it anywhere public. If it leaks,
  tell us and we'll make you a new one.
- Body: \`{ "entries": [ ... ] }\`, 1 to 100 entries a call.
- Limits: 60 calls a minute and 5,000 entries a day (UTC) per key.

\`\`\`js
async function sendToHarryTrotters(entries) {
  const res = await fetch('${url}', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ${key}' },
    body: JSON.stringify({ entries }),
  });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error); // says which entry and field
  return out; // { ok: true, saved, updated, removed }
}
\`\`\`

## Sending again, edits and deletes

- Every entry needs your own \`id\` for it (text, up to 100 characters). Send
  the same \`id\` again and we update our copy: nothing is ever doubled. So
  after an edit, just send the whole entry again.
- To remove one, send \`{ "id": "match-1842", "deleted": true }\`.
- If you mark entries Approved / Not used, send \`approved\` (true / false) or
  \`reviewStatus\` ("Approved", "Not used", "Pending"). Not used entries are
  folded away and left out of our averages.

## Answers

- \`200\` \`{ "ok": true, "saved": 3, "updated": 1, "removed": 0 }\`
- \`400\` the body or an entry isn't right; nothing in the call was saved.
  The error says where, like \`entries[2].teleopPollen: must be a whole number from 0 to 99\`.
- \`401\` the key is missing, wrong, or turned off.
- \`413\` more than 100 entries (or a body over 1 MB).
- \`429\` over a limit; wait \`Retry-After\` seconds.

## Fields

Every field is optional except \`id\` and \`team\`. Unknown fields are ignored.

### On every entry

| Key | Type | What it is |
|---|---|---|
| \`id\` | text, up to 100 | your entry's id (required) |
| \`kind\` | one of "match", "pit", "note", "rating", "photo", "auto", "video" | what it is (default "match") |
| \`team\` (or \`teamNumber\`) | whole number 1 to 99999 | the team scouted (required) |
| \`event\` (or \`eventCode\`) | text, up to 60 | "League Meet 3" or an FTC event code like "USFLFNM3" |
| \`matchNumber\` (or \`match\`) | whole number 1 to 999, or text like "Q12" | the match |
| \`alliance\` | "Red", "Blue" or "Both Sides" | their alliance |
| \`scouterName\` (or \`scouter\`) | text, up to 60 | who scouted it, as shown on your site |
| \`scouterTeam\` | whole number | which team the scout is on |
| \`approved\` | true / false | your admins' Approved (true) / Not used (false) |
| \`reviewStatus\` | "Approved", "Not used" or "Pending" | the same, as text |
| \`at\` (or \`updatedAt\`, \`createdAt\`) | milliseconds since 1970, or an ISO date | when it was scouted or last changed |
| \`note\` (or \`notes\`, \`text\`) | text, up to 1000 | the note |
| \`deleted\` | true | remove our copy |
| \`auto\`, \`teleop\`, \`endgame\`, \`total\` | number 0 to 1000 | points, if your site works them out |
| \`tags\` | list of up to 12 texts | short labels |
| \`extra\` | object, up to 40 fields of short text, number or true/false | anything else worth showing |

### Match (kind "match"): your BIOBUZZ match form

| Key | Type | Label on your form |
|---|---|---|
${[...yesNoLines, ...counterLines, ...choiceLines].join('\n')}
| \`problems\` | list of "Broke Down", "Lots Of Fouls" | Problems |
| \`brokeDown\`, \`lotsOfFouls\` | true / false | the same, as two answers |

### Pit (kind "pit")

| Key | Type | Label on your form |
|---|---|---|
| \`drivetrain\` | one of ${DRIVES.map((o) => `"${o}"`).join(', ')} | Drive |
| \`scoresIn\` | list of ${SCORES_IN.map((o) => `"${o}"`).join(', ')} (or one as text) | Scores in |
| \`autoCapabilities\` | ${AUTO_CAPS.map((o) => `"${o}"`).join(', ')}: one as text, or a list | Auto |
| \`parksAtEnd\` | true / false | Parks at end |
| \`endgameFlowers\` | true / false | Endgame Flowers |
| \`extraNotes\` | text, up to 500 | Extra notes |

### Team rating (kind "rating")

| Key | Type | Label |
|---|---|---|
| \`ratingAuto\`, \`ratingTeleop\`, \`ratingReliable\` | number 1 to 5 | the Auto, Teleop and Reliable stars |
| \`ratingScale\` | 5 or 10 | send 10 if your stars go to 10 |
| \`ratings\` | object with \`auto\`, \`teleop\`, \`endgame\`, \`reliability\`, \`drive\`, 1 to 5 | the same rows by our names |

### Robot photo (kind "photo"), video (kind "video")

| Key | Type | What it is |
|---|---|---|
| \`photoUrl\` or \`photos\` | an https:// link, or a list of up to 4 | the photo |
| \`videoUrl\` | an https:// link | the video |
| \`part\` | "Auto", "TeleOp", "Endgame" or "Other" | What part of the match? |
| \`caption\` | text, up to 200 | What's in it? |

Links are opened by our teammates' phones, so they need to work without
signing in to your site.

### Auto path (kind "auto")

| Key | Type | What it is |
|---|---|---|
| \`alliance\` | "Red", "Blue" or "Both Sides" | as on your form |
| \`pathMode\` | "Tap Key Poses" or "Draw Path" | how it was drawn |
| \`poses\` or \`path\` | list of up to 400 points, each [x, y] or { "x": .., "y": .. } | Start first, then each stop (or the drawn line) |
| \`name\` | text, up to 80 | Name |
| \`notes\` | text, up to 1000 | Notes |

Points are from 0 to 1 across the field (or inches, 0 to 144): x from the
red alliance wall (left, 0) to the blue one (1), y from the rear wall (0) to
the audience (1), as the field looks from above with red on the left.

### Note (kind "note")

\`text\` (or \`note\`): the note, up to 1000 characters.

## A full match entry

\`\`\`json
${json(sample)}
\`\`\`

## A full pit entry

\`\`\`json
${json(pit)}
\`\`\`

## Reading our scouting

If we turned on reading for your key, your site can also read the scouting
our own team enters, with the same key. You get only what we chose to share
for your key: our match scouting and ratings, our pit scouting (photos only if
we turned them on) and the auto paths we drew. You never get entries from
other partner sites, our notes, or anything else that stays on our team. Each
entry has the name of the teammate who scouted it, as our app shows it.

- Address: \`${readUrl}\`
- Method: \`GET\`, with the header \`Authorization: Bearer ${key}\` (the key
  you send with). The same care applies: keep it on your server if you can.
- Limits: ${READ_LIMITS.callsPerMinute} calls a minute and ${READ_LIMITS.callsPerDay.toLocaleString('en-US')} calls a day (UTC) per key, up to
  ${READ_LIMITS.pageMax} entries a page.

### Filters and paging

| Query | What it does |
|---|---|
| \`event\` | the FTC event code, like \`USFLFNM3\` (required) |
| \`updatedSince\` | only entries added or changed since then: milliseconds since 1970 or an ISO date. Send the \`asOf\` of your last read |
| \`limit\` | entries a page, 1 to ${READ_LIMITS.pageMax} (default ${READ_LIMITS.pageDefault}; more than ${READ_LIMITS.pageMax} is read as ${READ_LIMITS.pageMax}) |
| \`cursor\` | the \`next\` of the page before. It keeps that read's \`event\` and \`updatedSince\`, so send only the cursor (and \`limit\`) |

Keep asking with \`next\` until it is \`null\`. Every page of one read has
the same \`asOf\` (when the read started): send it as \`updatedSince\` next
time, and you won't miss anything that changed while you were paging.
\`updatedSince\` goes by when our server got the change, so an entry a
teammate saved offline still shows up once it reaches us.

### Deletions

The last page (\`next\` is \`null\`) also has \`ids\`: the id of every entry
your key can read for that event right now, whatever \`updatedSince\` was.
Remove any of our entries you keep for that event whose id isn't in \`ids\`:
we deleted it, or we stopped sharing that kind of entry with you. That's the
only thing you need to do for deletions.

### Answers

- \`200\` \`{ "ok": true, "event", "asOf", "shared", "entries", "next", "ids" }\`
  (\`ids\` on the last page only; \`shared\` says what we share with your key:
  \`matches\`, \`pit\`, \`photos\`, \`autos\`, each true or false)
- \`400\` a filter or the cursor isn't right; the error says which.
- \`401\` the key is missing, wrong, or turned off.
- \`403\` the key can send but not read. Ask us to turn on reading.
- \`405\` not a \`GET\`.
- \`429\` over a limit; wait \`Retry-After\` seconds.

\`\`\`js
async function readHarryTrotters(event, updatedSince) {
  const entries = [];
  let cursor = '';
  let page;
  do {
    const query = cursor
      ? \`cursor=\${encodeURIComponent(cursor)}\`
      : \`event=\${event}\${updatedSince ? \`&updatedSince=\${encodeURIComponent(updatedSince)}\` : ''}\`;
    const res = await fetch(\`${readUrl}?\${query}\`, {
      headers: { Authorization: 'Bearer ${key}' },
    });
    page = await res.json();
    if (!page.ok) throw new Error(page.error);
    entries.push(...page.entries);
    cursor = page.next;
  } while (cursor);
  // Save or update each entry by its id, then remove any of ours for this
  // event whose id isn't in page.ids. Keep page.asOf for next time.
  return { entries, ids: page.ids, asOf: page.asOf };
}
\`\`\`

### Fields we send

The same names and formats as the fields you send us (above), so the same
code can read both. Every entry has:

| Key | Type | What it is |
|---|---|---|
| \`id\` | text | our id for it, like \`match-a8Kq2LmN0pXr\` (it never changes) |
| \`kind\` | "match", "pit" or "auto" | what it is |
| \`team\` | whole number | the team scouted |
| \`event\` | text | the FTC event code |
| \`matchNumber\` | text like "Q14" or "P3" | the match (match and auto entries) |
| \`alliance\` | "Red" or "Blue" | their alliance, if the scout marked it |
| \`scouterName\` | text | the teammate who scouted it, by the name our app shows now |
| \`scouterTeam\` | 32313 | our team |
| \`at\` | ISO date | when it was scouted |
| \`updatedAt\` | ISO date | when our server last got a change to it |

Match entries (\`kind\` "match", if we share matches) add the match form's
answers that the scout filled in, by the same keys as your match form above
(\`autoLeave\`, \`autoPark\`, \`autoPollenHive\`, \`autoHiveTips\`,
\`autoDidNothing\`, \`teleopPollen\`, \`teleopNectar\`, \`teleopHiveTips\`,
\`scoringRating\`, \`doesNectar\`, \`defense\`, \`endgamePark\`, \`brokeDown\`,
\`lotsOfFouls\`), and:

| Key | Type | What it is |
|---|---|---|
| \`ratings\` | object with \`auto\`, \`teleop\`, \`endgame\`, \`reliability\`, \`drive\`, whole numbers 1 to 5 | our star ratings (only the rows the scout tapped) |
| \`ratingScale\` | 5 | our stars go to 5 |
| \`tags\` | list of ${TAG_LINES} | quick labels the scout tapped |

Pit entries (\`kind\` "pit", if we share pit scouting):

| Key | Type | What it is |
|---|---|---|
| \`drivetrain\` | one of ${DRIVES.map((o) => `"${o}"`).join(', ')} | Drive |
| \`scoresIn\` | list of ${SCORES_IN.map((o) => `"${o}"`).join(', ')} | Scores in |
| \`autoCapabilities\` | list of ${AUTO_CAPS.map((o) => `"${o}"`).join(', ')} | What its auto does |
| \`parksAtEnd\` | true / false | Parks at end |
| \`endgameFlowers\` | true / false | Endgame Flowers |
| \`photos\` | list of up to 4 https:// links | robot photos, only if we share photos |
| \`photosExpireAt\` | ISO date | when those links stop working (${READ_LIMITS.photoMinutes} minutes after your call) |

Photo links stop working after an hour. Show them, or save a copy of the
photo if you want to keep it; ask again for fresh links. A pit entry with
only notes (or only photos, when we don't share photos) isn't sent.

Auto paths (\`kind\` "auto", if we share auto paths): one per scouted match
where the scout drew the robot's auto.

| Key | Type | What it is |
|---|---|---|
| \`pathMode\` | "Draw Path" | how it was drawn |
| \`poses\` | list of [x, y], numbers 0 to 1 | the start first, then the path |
| \`start\` | text | the start spot's name on our field map, like "rear" |
| \`marks\` | list of { "x", "y", "kind" }, kind "score" or "park" | where it scored or parked |

Points are on the robot's own side, the same way you send them: x from the
red alliance wall (0) to the blue one (1), y from the rear wall (0) to the
audience (1), as the field looks from above with red on the left.

### A full answer

\`\`\`json
${json(exampleAnswer())}
\`\`\`
`;
}
