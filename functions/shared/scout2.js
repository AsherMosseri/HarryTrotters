// Scout 2.0 (4.0): scouting a BIOBUZZ match phase by phase, pit scouting,
// auto paths, and the numbers worked out from them. The match fields use the
// same keys as the partner scouting site (docs/scout-api.md), so a match
// scouted here and one sent by the partner add up the same way. The site and
// the scoutFeed function read this same file.
//
// Points, from the BIOBUZZ manual's points table (Table 10-2): LEAVE 3 (auto
// only), PARK 5 in auto and 5 at the end, HIVE TIP 20 in auto and TeleOp.
// POLLEN and NECTAR counts have no fixed value per piece (Flowers and Gardens
// are scored after the match), so they're shown as counts and left out of
// the estimate rather than guessed.

import { AUTO } from './autoPath.js';

export const POINTS = { leave: 3, autoPark: 5, tip: 20, endPark: 5 };

// The counters: key, label, phase, the most a scout can count.
export const COUNTERS = [
  ['autoPollenHive', 'Pollen into the Hive', 'auto', 40],
  ['autoHiveTips', 'Hive tips', 'auto', 10],
  ['teleopPollen', 'Pollen scored', 'teleop', 99],
  ['teleopNectar', 'Nectar scored', 'teleop', 40],
  ['teleopHiveTips', 'Hive tips', 'teleop', 30],
];
// Yes/no answers.
export const YES_NO = [
  ['autoLeave', 'Left the wall', 'auto'],
  ['autoPark', 'Parked in auto', 'auto'],
  ['autoDidNothing', 'Did nothing in auto', 'auto'],
  ['doesNectar', 'Does Nectar', 'teleop'],
  ['endgamePark', 'Parked at end', 'endgame'],
  ['brokeDown', 'Broke down', 'endgame'],
  ['lotsOfFouls', 'Lots of fouls', 'endgame'],
];
// One-of answers, in the order they show.
export const CHOICES = [
  ['scoringRating', 'Scoring', 'teleop', ['Weak', 'OK', 'Strong']],
  ['defense', 'Defense', 'teleop', ['None', 'Some', 'Heavy']],
];
// "Want them as a partner?": our own plans for alliance selection. Kept with
// the match, shown on the team page and the pick list, and NEVER sent to a
// partner: that's why it isn't one of CHOICES, which the partner's docs and
// both ways of sharing are built from, and why scoutExport.js goes through
// shareable() below.
export const WANT = ['Yes', 'Maybe', 'No'];
export const PRIVATE_KEYS = ['wantPartner'];
export const MATCH_KEYS = [...COUNTERS, ...YES_NO, ...CHOICES].map(([k]) => k);
export const PHASES = [
  ['auto', 'Auto'],
  ['teleop', 'TeleOp'],
  ['endgame', 'Endgame'],
  ['done', 'Done'],
];
// Which of our 1-5 ratings goes with which phase on the form.
export const PHASE_RATINGS = { auto: ['auto'], teleop: ['teleop', 'drive'], endgame: ['endgame', 'reliability'] };

const counterCap = Object.fromEntries(COUNTERS.map(([k, , , max]) => [k, max]));
const choiceOptions = Object.fromEntries(CHOICES.map(([k, , , opts]) => [k, opts]));
const yesNoKeys = YES_NO.map(([k]) => k);

// What goes in a match's details from what the scout tapped (or the partner
// sent): only real values, counters whole and capped, choices exact.
// "Did nothing in auto" clears the other auto answers.
export function cleanMatch(raw = {}) {
  const out = {};
  for (const [k, max] of Object.entries(counterCap)) {
    const v = Number(raw[k]);
    if (raw[k] != null && raw[k] !== '' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(max, Math.round(v)));
  }
  for (const k of yesNoKeys) if (typeof raw[k] === 'boolean') out[k] = raw[k];
  for (const [k, opts] of Object.entries(choiceOptions)) if (opts.includes(raw[k])) out[k] = raw[k];
  if (WANT.includes(raw.wantPartner)) out.wantPartner = raw.wantPartner;
  if (out.autoDidNothing) {
    out.autoLeave = false;
    out.autoPark = false;
    out.autoPollenHive = 0;
    out.autoHiveTips = 0;
  }
  if (out.teleopNectar > 0 && out.doesNectar == null) out.doesNectar = true;
  return out;
}
// A match's details without what stays on our team.
export const shareable = (d = {}) => Object.fromEntries(Object.entries(d).filter(([k]) => !PRIVATE_KEYS.includes(k)));
export const matchHasContent = (d) => Object.keys(d || {}).length > 0;
// Has anything in this phase of the form been answered? The phase tabs get
// their check only then (they used to get one just for being passed, with
// nothing tapped). d: the taps, ratings: the 1 to 5 answers, path: the auto
// map, note: the Done step's note.
const phaseOfKey = Object.fromEntries([...COUNTERS, ...YES_NO, ...CHOICES].map(([k, , phase]) => [k, phase]));
export function phaseAnswered(phase, { d = {}, ratings = {}, path = null, note = '' } = {}) {
  if (phase === 'done') return !!String(note || '').trim();
  if (Object.keys(cleanMatch(d)).some((k) => phaseOfKey[k] === phase)) return true;
  if ((PHASE_RATINGS[phase] || []).some((id) => ratings?.[id] != null)) return true;
  return phase === 'auto' && !!path;
}

// The points a match's details add up to, per phase (what we know the value of).
export function estimate(d = {}) {
  const auto = (d.autoLeave ? POINTS.leave : 0) + (d.autoPark ? POINTS.autoPark : 0) + (Number(d.autoHiveTips) || 0) * POINTS.tip;
  const teleop = (Number(d.teleopHiveTips) || 0) * POINTS.tip;
  const endgame = d.endgamePark ? POINTS.endPark : 0;
  return { auto, teleop, endgame, total: auto + teleop + endgame };
}

// Tags for the old Scout screens (people without 4.0 see the entry there).
export function tagsFromMatch(d = {}) {
  const out = [];
  if (d.autoHiveTips > 0 || d.autoPollenHive > 0) out.push('autoScores');
  if (d.brokeDown) out.push('brokeDown');
  if (d.lotsOfFouls) out.push('penalties');
  return out;
}

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (xs) => (xs.length ? (100 * xs.filter(Boolean).length) / xs.length : null);
function mode(xs, order) {
  if (!xs.length) return null;
  const n = {};
  for (const x of xs) n[x] = (n[x] || 0) + 1;
  // Ties go to the later (stronger) option.
  return [...order].reverse().reduce((best, o) => ((n[o] || 0) > (n[best] || 0) ? o : best), order[order.length - 1]);
}

// A team's numbers from its scouted matches (each { d }): averages per phase
// and of each counter, how often it did each yes/no thing, the usual answer,
// and how many problems were seen. Only matches that answered a question
// count for that question.
// How many scouted matches count for a source ('ours', 'partner' or 'all'):
// a partner's entry that was turned down (approved: false) doesn't. The
// Teams list header, each row and the team page all use this number.
export function scoutedIn(looks = [], src = 'all') {
  return looks.filter((l) => (src === 'all' || l.src === src) && l.approved !== false).length;
}

export function matchStats(list = []) {
  const all = list.map((x) => x?.d || {});
  const ds = all
    // Wanting them says nothing about what the robot did: on its own it isn't
    // a counted match.
    .filter((d) => matchHasContent(shareable(d)))
    .map((d) => (d.doesNectar == null && d.teleopNectar > 0 ? { ...d, doesNectar: true } : d));
  const has = (k) => ds.filter((d) => d[k] != null).map((d) => d[k]);
  const ests = ds.map(estimate);
  const pollen = ds.filter((d) => d.autoPollenHive != null || d.teleopPollen != null).map((d) => (d.autoPollenHive || 0) + (d.teleopPollen || 0));
  const tips = ds.filter((d) => d.autoHiveTips != null || d.teleopHiveTips != null).map((d) => (d.autoHiveTips || 0) + (d.teleopHiveTips || 0));
  return {
    n: ds.length,
    est: {
      auto: avg(ests.map((e) => e.auto)),
      teleop: avg(ests.map((e) => e.teleop)),
      endgame: avg(ests.map((e) => e.endgame)),
      total: avg(ests.map((e) => e.total)),
    },
    avg: {
      autoPollenHive: avg(has('autoPollenHive')),
      autoHiveTips: avg(has('autoHiveTips')),
      teleopPollen: avg(has('teleopPollen')),
      teleopNectar: avg(has('teleopNectar')),
      teleopHiveTips: avg(has('teleopHiveTips')),
      pollen: avg(pollen),
      tips: avg(tips),
    },
    pct: {
      autoLeave: pct(has('autoLeave')),
      autoPark: pct(has('autoPark')),
      autoDidNothing: pct(has('autoDidNothing')),
      doesNectar: pct(has('doesNectar')),
      endgamePark: pct(has('endgamePark')),
    },
    usual: { scoringRating: mode(has('scoringRating'), choiceOptions.scoringRating), defense: mode(has('defense'), choiceOptions.defense) },
    problems: { brokeDown: has('brokeDown').filter(Boolean).length, lotsOfFouls: has('lotsOfFouls').filter(Boolean).length },
    // How many matches answered these, and how many said yes (the pick list's
    // reasons: "parked 3 of 4 times", "broke down in 1 of 3 matches").
    parked: { yes: has('endgamePark').filter(Boolean).length, of: has('endgamePark').length },
    broke: { yes: has('brokeDown').filter(Boolean).length, of: has('brokeDown').length },
    want: Object.fromEntries(WANT.map((w) => [w, all.filter((d) => d.wantPartner === w).length])),
  };
}

// "Auto: left, 3 shot · 11 Pollen · Parked: Yes": one line for a match.
export function matchLine(d = {}) {
  const parts = [];
  const auto = d.autoDidNothing
    ? 'nothing'
    : [d.autoLeave ? 'left' : '', d.autoPollenHive ? `${d.autoPollenHive} shot` : '', d.autoHiveTips ? `${d.autoHiveTips} tip${d.autoHiveTips === 1 ? '' : 's'}` : '', d.autoPark ? 'parked' : '']
        .filter(Boolean)
        .join(', ');
  if (auto) parts.push(`Auto: ${auto}`);
  if (d.teleopPollen != null) parts.push(`${d.teleopPollen} Pollen`);
  if (d.teleopNectar) parts.push(`${d.teleopNectar} Nectar`);
  if (d.teleopHiveTips) parts.push(`${d.teleopHiveTips} tip${d.teleopHiveTips === 1 ? '' : 's'}`);
  if (d.scoringRating) parts.push(`Scoring: ${d.scoringRating}`);
  if (d.defense) parts.push(`Defense: ${d.defense}`);
  if (d.endgamePark != null) parts.push(`Parked: ${d.endgamePark ? 'Yes' : 'No'}`);
  if (d.wantPartner) parts.push(`Want them: ${d.wantPartner}`);
  return parts.join(' · ');
}

// ---------- Counting a match ----------

// The big buttons count what was seen. A counter nobody touched is a real 0
// only when something else was counted in the same part of the match (they
// were watching that part, and saw none); otherwise it's left out (unknown).
// taps: { counter key: n }.
export function countsFrom(taps = {}) {
  const out = {};
  for (const phase of ['auto', 'teleop']) {
    const keys = COUNTERS.filter(([, , p]) => p === phase).map(([k]) => k);
    if (keys.some((k) => Number(taps[k]) > 0)) for (const k of keys) out[k] = Number(taps[k]) || 0;
  }
  return out;
}

// ---------- Who's watching which robot ----------
// Nobody is assigned a robot. Picking one leaves a small note for the others
// (scoutData/claim-{uid}, one a person: { kind: 'claim', team, event,
// d: { match, at } }), taken away on saving or leaving. It never blocks
// anyone, and a forgotten one stops counting after CLAIM_MS.
export const CLAIM_MS = 10 * 60000;
export const claimId = (uid) => `claim-${uid}`;
export const isClaim = (x) => x?.kind === 'claim';
// data: every scoutData doc → Map of team number → [names] for this match,
// without your own. now: on this device's clock; one from a clock that runs a
// little ahead still counts.
export function watching(data = [], { event = '', match = '', now = Date.now(), uid = '' } = {}) {
  const out = new Map();
  for (const c of data) {
    if (!isClaim(c) || (c.event || '') !== event || !match || c.d?.match !== match) continue;
    if (c.byUid === uid || !c.by) continue;
    const age = now - Number(c.d?.at);
    if (!(age < CLAIM_MS && age > -CLAIM_MS)) continue;
    const list = out.get(Number(c.team)) || [];
    if (!list.includes(c.by)) list.push(c.by);
    out.set(Number(c.team), list);
  }
  return out;
}

// ---------- Pit scouting ----------

export const DRIVES = ['Mecanum', 'Tank', 'Swerve', 'Other'];
export const SCORES_IN = ['Hive', 'Garden', 'Flower'];
// Several at once (a robot's auto can do more than one thing); None alone.
export const AUTO_CAPS = ['None', 'Leave / Park', 'Launches', 'Tips Hive'];
export const PIT_NOTES_MAX = 500;
export const PIT_PHOTOS_MAX = 4;

const pick = (list, opts) => [...new Set((Array.isArray(list) ? list : list == null ? [] : [list]).filter((x) => opts.includes(x)))].sort((a, b) => opts.indexOf(a) - opts.indexOf(b));

export function cleanPit(raw = {}) {
  const out = {};
  if (DRIVES.includes(raw.drivetrain)) out.drivetrain = raw.drivetrain;
  const scores = pick(raw.scoresIn, SCORES_IN);
  if (scores.length) out.scoresIn = scores;
  let caps = pick(raw.autoCapabilities, AUTO_CAPS);
  if (caps.length > 1) caps = caps.filter((c) => c !== 'None');
  if (caps.length) out.autoCapabilities = caps;
  if (typeof raw.parksAtEnd === 'boolean') out.parksAtEnd = raw.parksAtEnd;
  if (typeof raw.endgameFlowers === 'boolean') out.endgameFlowers = raw.endgameFlowers;
  const notes = String(raw.extraNotes || '').replace(/\s+/g, ' ').trim().slice(0, PIT_NOTES_MAX);
  if (notes) out.extraNotes = notes;
  const photos = (Array.isArray(raw.photos) ? raw.photos : []).filter((p) => p && typeof p.url === 'string').slice(0, PIT_PHOTOS_MAX);
  if (photos.length) out.photos = photos;
  return out;
}
// How many of the five questions are answered (Drive, Scores in, Auto, Parks, Flowers).
export const pitAnswered = (p = {}) => ['drivetrain', 'scoresIn', 'autoCapabilities', 'parksAtEnd', 'endgameFlowers'].filter((k) => p[k] != null).length;

// ---------- Auto paths ----------
// Paths are kept in inches on the BIOBUZZ field (autoPath.js), from the red
// side: a blue robot's path is turned around (the field is the same turned
// 180 degrees, so blue's corner is red's corner turned around). So every
// path of a team lines up, whichever alliance it was on.

export const PATH_MAX_POINTS = 80;
export const PATH_MAX_MARKS = 12;
export const MARK_KINDS = ['score', 'park'];
const F = AUTO.field;
const clampF = (v) => Math.max(0, Math.min(F, v));

export const mirrorPoint = ([x, y]) => [F - x, F - y];
export const mirrorPath = (pts) => pts.map(mirrorPoint);
export const startsFor = (alliance) => (alliance === 'blue' ? AUTO.starts.map((s) => ({ ...s, x: F - s.x, y: F - s.y })) : AUTO.starts);

// Chaikin's corner cutting: rounds off a shaky finger, keeps both ends.
export function smoothPath(pts, passes = 2) {
  let p = pts.map(([x, y]) => [x, y]);
  for (let k = 0; k < passes && p.length > 2; k++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i];
      const [bx, by] = p[i + 1];
      if (i > 0) out.push([0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by]);
      if (i < p.length - 2) out.push([0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

// Ramer-Douglas-Peucker: drops points that sit on a nearly straight line.
export function simplifyPath(pts, tol = 1.5) {
  if (pts.length < 3) return pts.slice();
  const dist = ([px, py], [ax, ay], [bx, by]) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (!len) return Math.hypot(px - ax, py - ay);
    return Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
  };
  let best = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = dist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > best) [best, at] = [d, i];
  }
  if (best <= tol) return [pts[0], pts[pts.length - 1]];
  return [...simplifyPath(pts.slice(0, at + 1), tol).slice(0, -1), ...simplifyPath(pts.slice(at), tol)];
}

// A finger's stroke → a few smooth points (whole inches, on the field).
export function tidyStroke(pts) {
  const clean = pts.filter((p) => Array.isArray(p) && p.every(Number.isFinite)).map(([x, y]) => [clampF(x), clampF(y)]);
  let tol = 1.2;
  let out = simplifyPath(smoothPath(clean, 2), tol);
  while (out.length > PATH_MAX_POINTS && tol < 20) out = simplifyPath(out, (tol *= 1.6));
  return out.map(([x, y]) => [Math.round(x), Math.round(y)]);
}

// Firestore can't keep a list of lists: points are kept flat [x, y, x, y...].
export const flatPts = (pts) => pts.flatMap(([x, y]) => [x, y]);
export function pairPts(flat) {
  const out = [];
  for (let i = 0; i + 1 < (flat || []).length; i += 2) out.push([flat[i], flat[i + 1]]);
  return out;
}

// The start spot nearest a point (on the red side), or null.
export function startNear([x, y], alliance = 'red', within = 14) {
  let best = null;
  for (const s of startsFor(alliance)) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= within && (!best || d < best.d)) best = { id: s.id, d };
  }
  return best?.id || null;
}

// A path to save: { alliance, start, pts: flat red-side inches, marks: [{x, y, k}] },
// or null when there's nothing sensible. `raw` is as drawn, on the alliance's side.
export function cleanScoutPath(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const alliance = raw.alliance === 'blue' ? 'blue' : 'red';
  const drawn = (Array.isArray(raw.points) ? raw.points : pairPts(raw.pts)).filter((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
  if (!drawn.length) return null;
  let pts = drawn.slice(0, PATH_MAX_POINTS).map(([x, y]) => [Math.round(clampF(x)), Math.round(clampF(y))]);
  if (alliance === 'blue' && !raw.redSide) pts = mirrorPath(pts);
  const marks = (Array.isArray(raw.marks) ? raw.marks : [])
    .filter((m) => m && MARK_KINDS.includes(m.k) && Number.isFinite(m.x) && Number.isFinite(m.y))
    .slice(0, PATH_MAX_MARKS)
    .map((m) => {
      const [x, y] = alliance === 'blue' && !raw.redSide ? mirrorPoint([m.x, m.y]) : [m.x, m.y];
      return { x: Math.round(clampF(x)), y: Math.round(clampF(y)), k: m.k };
    });
  const start = AUTO.starts.some((s) => s.id === raw.start) ? raw.start : startNear(pts[0], 'red');
  return { alliance, start: start || '', pts: flatPts(pts), marks };
}

// Which start spots a team used, most first: [{ id, label, n }].
export function startCounts(paths = []) {
  const n = {};
  for (const p of paths) if (p?.start) n[p.start] = (n[p.start] || 0) + 1;
  return AUTO.starts.filter((s) => n[s.id]).map((s) => ({ id: s.id, label: s.label, n: n[s.id] })).sort((a, b) => b.n - a.n);
}

// Where along a path a robot is after `f` (0 to 1) of its length, for the replay.
export function pointAlong(pts, f) {
  if (!pts.length) return null;
  if (pts.length === 1) return pts[0];
  const segs = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    segs.push(l);
    total += l;
  }
  let want = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < segs.length; i++) {
    if (want <= segs[i] || i === segs.length - 1) {
      const t = segs[i] ? Math.min(1, want / segs[i]) : 1;
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      return [ax + (bx - ax) * t, ay + (by - ay) * t];
    }
    want -= segs[i];
  }
  return pts[pts.length - 1];
}

// ---------- Who still needs scouting ----------

// Teams at this event with no pit scout or no robot photo yet, in number
// order: [{ number, pit: bool, photo: bool }]. pits: this event's pit
// entries ({ team, d }), from us or the partner.
export function stillNeeded(teamNumbers, pits = [], photos = []) {
  const pitFor = new Set(pits.map((p) => Number(p.team)));
  const photoFor = new Set([...pits.filter((p) => (p.d?.photos || []).length).map((p) => Number(p.team)), ...photos.map((p) => Number(p.team))]);
  return [...teamNumbers]
    .sort((a, b) => a - b)
    .map((n) => ({ number: n, pit: pitFor.has(n), photo: photoFor.has(n) }))
    .filter((t) => !t.pit || !t.photo);
}
