// FTC tools that came with 4.0: judge interview practice and the outreach
// log. The rules for both, with no imports but the random numbers (rng.js), so the server (functions/ftc.js),
// demo mode (src/data/demoStore.js) and the tests (scripts/test-ftc.mjs) all
// use the same code. No coins anywhere in here.
//
// Data (only the server writes it; everyone on the team reads it):
//   judging/settings        { seeded, minutes, presentMin }
//   judging/{questionId}    { text, topic, who: [names], order, by, at }
//   judgeRuns/{id}          a saved practice run (cleanRun below)
//   outreach/{id}           an outreach event (cleanOutreach below)
// Until team management changes the question bank for the first time, it's
// DEFAULT_QUESTIONS (same ids); that first change writes them all (seeded).

// ---------- the question bank ----------

import { secureRandom } from './rng.js';
import { normalizeUrl } from './wishlist.js';

export const TOPICS = [
  ['robot', 'Robot design'],
  ['process', 'Engineering process'],
  ['code', 'Programming and driving'],
  ['outreach', 'Outreach'],
  ['team', 'Team and organization'],
  ['learn', 'What we learned'],
  ['future', 'Sustainability and the future'],
];
export const TOPIC_IDS = TOPICS.map(([id]) => id);
export const topicLabel = (id) => (TOPICS.find(([t]) => t === id) || [, 'Other'])[1];

// Common judging interview questions, in our own words.
const Q = (n, topic, text) => ({ id: `q${String(n).padStart(2, '0')}`, topic, text, who: [], order: n });
export const DEFAULT_QUESTIONS = [
  Q(1, 'robot', 'Walk us through your robot. What does each part of it do?'),
  Q(2, 'robot', 'Which part of the robot are you proudest of, and why?'),
  Q(3, 'robot', 'Tell us about a design that didn’t work. What did you change?'),
  Q(4, 'robot', 'How did you choose your drivetrain?'),
  Q(5, 'process', 'How do you decide which design ideas get built?'),
  Q(6, 'process', 'Tell us about a time testing changed your design.'),
  Q(7, 'process', 'How do you use your engineering notebook or portfolio?'),
  Q(8, 'process', 'How do you keep track of what needs to get done each week?'),
  Q(9, 'code', 'How does your autonomous work, and how do you make it reliable?'),
  Q(10, 'code', 'Which sensors do you use, and what do they help the robot do?'),
  Q(11, 'code', 'How do your drivers practice, and how do you choose the drive team?'),
  Q(12, 'outreach', 'Which outreach event this season are you proudest of?'),
  Q(13, 'outreach', 'How have you helped other FTC or FLL teams?'),
  Q(14, 'outreach', 'How do you share STEM with people who don’t know about robotics?'),
  Q(15, 'outreach', 'How did you find your sponsors and mentors, and how do you keep them?'),
  Q(16, 'team', 'How is your team organized, and who does what?'),
  Q(17, 'team', 'How do you make decisions when people disagree?'),
  Q(18, 'team', 'How do new members learn and get involved?'),
  Q(19, 'team', 'Tell us about a time your team showed Gracious Professionalism.'),
  Q(20, 'team', 'How did your team handle a setback close to an event?'),
  Q(21, 'learn', 'What’s one thing you learned this season that you didn’t know before?'),
  Q(22, 'learn', 'If you could start the season over, what would you do differently?'),
  Q(23, 'future', 'What are your team’s goals for this season and the next?'),
  Q(24, 'future', 'How will the team keep going after seniors graduate?'),
  Q(25, 'future', 'How do you raise money and plan your budget?'),
];

export const QUESTION_MAX = 300;
export const ANSWER_MAX = 1000; // a question's answer notes
export const QUESTIONS_MAX = 200;
export const WHO_MAX = 12;
export const NAME_MAX = 60;
export const JUDGE_DEFAULTS = { minutes: 10, presentMin: 5 };

const str = (x) => (typeof x === 'string' ? x : '');
const oneLine = (s) => str(s).replace(/\s+/g, ' ').trim();
const isInt = (n) => typeof n === 'number' && Number.isInteger(n);

// A list of team names: trimmed, no doubles (any case), at most `max`.
export function cleanNames(list, max = WHO_MAX) {
  if (!Array.isArray(list)) return null;
  const out = [];
  const seen = new Set();
  for (const x of list) {
    const n = oneLine(x);
    if (!n || n.length > NAME_MAX) return null;
    if (seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n);
  }
  return out.length > max ? null : out;
}

// The bank as the app shows it: the saved one once seeded, else the defaults.
export function bankOf(settings, docs) {
  const list = settings?.seeded ? docs || [] : DEFAULT_QUESTIONS;
  return [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.id).localeCompare(String(b.id)));
}
// The bank in the order someone is putting it in (ids), while it can still
// change under them: a question removed meanwhile is gone, and one added goes
// last, so the new order always names every question there is.
export function followOrder(ids, bank) {
  const at = new Map(ids.map((id, i) => [id, i]));
  const place = (q) => at.get(q.id) ?? ids.length;
  return [...bank].sort((a, b) => place(a) - place(b));
}
// The interview's length, with the defaults filled in.
export function judgeSettings(settings) {
  const minutes = isInt(settings?.minutes) ? settings.minutes : JUDGE_DEFAULTS.minutes;
  const presentMin = isInt(settings?.presentMin) ? settings.presentMin : JUDGE_DEFAULTS.presentMin;
  return { minutes, presentMin: Math.min(presentMin, minutes) };
}

export function cleanQuestion(input) {
  const text = oneLine(input?.text);
  if (!text) return { error: 'Write the question first.' };
  if (text.length > QUESTION_MAX) return { error: `Questions can be up to ${QUESTION_MAX} characters.` };
  const topic = TOPIC_IDS.includes(input?.topic) ? input.topic : 'other';
  const who = cleanNames(input?.who ?? []);
  if (!who) return { error: `Pick up to ${WHO_MAX} people to answer it.` };
  // Answer notes (optional). Not sent at all: an app from before they existed.
  if (input?.notes === undefined) return { value: { text, topic, who } };
  if (typeof input.notes !== 'string') return { error: 'The answer notes didn’t come through. Try again.' };
  const notes = input.notes.trim();
  if (notes.length > ANSWER_MAX) return { error: `Answer notes can be up to ${ANSWER_MAX} characters.` };
  return { value: { text, topic, who, notes } };
}

export function cleanSettings(input) {
  const minutes = input?.minutes;
  const presentMin = input?.presentMin;
  if (!isInt(minutes) || minutes < 1 || minutes > 30) return { error: 'The interview can be 1 to 30 minutes.' };
  if (!isInt(presentMin) || presentMin < 0 || presentMin >= minutes) return { error: 'The presentation has to be shorter than the whole interview.' };
  return { value: { minutes, presentMin } };
}

// ---------- practice runs ----------

export const NOTE_MAX = 500;
export const ASKED_MAX = 60;
export const PEOPLE_MAX = 30;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const validDay = (d) => typeof d === 'string' && DAY_RE.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));

// A run to save: { date, people, minutes, presentMin, presented, asked: [{ id, text, rating, note }] }.
export function cleanRun(input) {
  if (!validDay(input?.date)) return { error: 'That date doesn’t look right.' };
  const people = cleanNames(input?.people ?? [], PEOPLE_MAX);
  if (!people || !people.length) return { error: 'Pick who was there.' };
  const s = cleanSettings({ minutes: input?.minutes, presentMin: input?.presentMin });
  if (s.error) return s;
  if (!Array.isArray(input?.asked) || !input.asked.length) return { error: 'Answer at least one question first.' };
  if (input.asked.length > ASKED_MAX) return { error: `A run can have up to ${ASKED_MAX} questions.` };
  const asked = [];
  for (const a of input.asked) {
    const id = str(a?.id);
    const text = oneLine(a?.text);
    if (!/^[\w-]{1,40}$/.test(id) || !text || text.length > QUESTION_MAX) return { error: 'One of the questions is broken.' };
    const rating = a?.rating;
    if (!isInt(rating) || rating < 1 || rating > 5) return { error: 'Rate each answer from 1 to 5.' };
    const note = str(a?.note).trim();
    if (note.length > NOTE_MAX) return { error: `Notes can be up to ${NOTE_MAX} characters.` };
    asked.push({ id, text, rating, note });
  }
  const presented = input?.presented === true;
  return { value: { date: input.date, people, ...s.value, presented, asked } };
}

// Each question's practice so far: { asked, avg (1 decimal), last (date), ratings }.
export function questionStats(runs) {
  const by = new Map();
  const sorted = [...(runs || [])].sort((a, b) => str(a.date).localeCompare(str(b.date)) || (a.at || 0) - (b.at || 0));
  for (const r of sorted)
    for (const a of r.asked || []) {
      if (!a?.id || !isInt(a.rating)) continue;
      const s = by.get(a.id) || { asked: 0, ratings: [], last: '' };
      s.asked += 1;
      s.ratings.push(a.rating);
      s.last = r.date || s.last;
      by.set(a.id, s);
    }
  for (const s of by.values()) s.avg = Math.round((s.ratings.reduce((t, x) => t + x, 0) / s.ratings.length) * 10) / 10;
  return by;
}
export const neverPracticed = (bank, stats) => bank.filter((q) => !stats.get(q.id));
// The weakest practiced questions: lowest average first (the latest rating
// breaks ties), at most n, only averages under 4.
export function weakest(bank, stats, n = 5) {
  return bank
    .filter((q) => stats.get(q.id) && stats.get(q.id).avg < 4)
    .sort((a, b) => stats.get(a.id).avg - stats.get(b.id).avg || stats.get(a.id).ratings.at(-1) - stats.get(b.id).ratings.at(-1))
    .slice(0, n);
}
// The questions someone answers.
export const questionsFor = (bank, name) => bank.filter((q) => (q.who || []).includes(name));

// The next question in a practice run: random, but never one already asked
// this run, favoring questions someone here answers (or nobody's assigned
// to), then never-practiced ones (3x) and weak ones (2x). rand: () => [0, 1).
export function pickQuestion(bank, stats, { present = [], asked = [], rand = secureRandom } = {}) {
  const done = new Set(asked);
  const left = bank.filter((q) => !done.has(q.id));
  if (!left.length) return null;
  const here = new Set(present);
  const forHere = left.filter((q) => !(q.who || []).length || q.who.some((n) => here.has(n)));
  const pool = forHere.length ? forHere : left;
  const weight = (q) => {
    const s = stats.get(q.id);
    if (!s) return 3;
    return s.avg < 3 ? 2 : 1;
  };
  const total = pool.reduce((t, q) => t + weight(q), 0);
  let x = Math.min(0.999999, Math.max(0, Number(rand()) || 0)) * total;
  for (const q of pool) {
    x -= weight(q);
    if (x < 0) return q;
  }
  return pool.at(-1);
}

// ---------- the outreach log ----------

export const OUTREACH_KINDS = [
  ['demo', 'Robot demo'],
  ['mentoring', 'Mentoring another team'],
  ['community', 'Community event'],
  ['school', 'School visit'],
  ['workshop', 'STEM workshop'],
  ['sponsor', 'Sponsor visit'],
  ['other', 'Other'],
];
export const KIND_IDS = OUTREACH_KINDS.map(([id]) => id);
export const kindLabel = (id) => (OUTREACH_KINDS.find(([k]) => k === id) || OUTREACH_KINDS.at(-1))[1];
export const TITLE_MAX = 120;
export const PLACE_MAX = 120;
export const OUTREACH_NOTE_MAX = 2000;
export const LINK_MAX = 500;
export const PHOTOS_MAX = 6;
export const HOURS_MAX = 24;
export const REACHED_MAX = 1000000;
export const GOERS_MAX = 40;

// Hours in quarter hours: 1.3 → 1.25. Anything else is null.
export function cleanHours(h) {
  const n = typeof h === 'string' && h.trim() !== '' ? Number(h) : h;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || n > HOURS_MAX) return null;
  const q = Math.round(n * 4) / 4;
  return q > 0 ? q : null;
}
// A photo the app uploaded (firebaseStore uploadPhoto): { id, path, url, thumbUrl, width, height }.
// Demo mode's photos are data: URLs.
function cleanPhoto(p, allowData) {
  const okUrl = (u) => typeof u === 'string' && u.length <= 2048 && (/^https:\/\//.test(u) || (allowData && /^data:image\//.test(u)));
  if (!p || typeof p !== 'object') return null;
  const path = str(p.path);
  if (!/^outreach\/[\w-]{1,40}(\/[\w-]{1,40})?$/.test(path) && !(allowData && path === 'outreach/demo')) return null;
  if (!okUrl(p.url) || !okUrl(p.thumbUrl || p.url)) return null;
  const dim = (n) => (isInt(n) && n > 0 && n < 20000 ? n : 0);
  const by = oneLine(p.by).slice(0, NAME_MAX);
  const at = isInt(p.at) && p.at > 0 ? p.at : 0;
  return { id: str(p.id).slice(0, 40), path, url: p.url, thumbUrl: p.thumbUrl || p.url, width: dim(p.width), height: dim(p.height), by, at };
}

// A link as it's saved: "library.org" gets its https://, like the Wishlist's.
// '' for none, null when it isn't a web address.
export function cleanLink(raw) {
  const typed = oneLine(raw);
  if (!typed) return '';
  // An @ before the first slash is an email address (or a sign-in name), and
  // with https:// put in front it would pass for a web address.
  if (EMAIL.test(typed)) return null;
  const link = normalizeUrl(typed);
  return link && link.length <= LINK_MAX ? link : null;
}
const EMAIL = /^(https?:\/\/)?[^/?#]*@/i;
const badLink = (raw) => (EMAIL.test(oneLine(raw)) ? 'That looks like an email address. A link looks like library.org/robots.' : 'That link doesn’t look like a web address.');

// Why Log an event can't be saved yet, or '' when it can. form: { title, date,
// reached, link }; goers: [[name, hours as typed]].
export function outreachMissing(form, goers = []) {
  const need = [];
  if (!oneLine(form?.title)) need.push('what it was');
  if (!validDay(form?.date)) need.push('the date');
  if (!goers.length) need.push('who went');
  if (goers.some(([, h]) => Number(h) > HOURS_MAX)) return `Hours can be up to ${HOURS_MAX} for each person.`;
  const blank = goers.filter(([, h]) => cleanHours(h) == null).map(([n]) => n.split(' ')[0]);
  if (blank.length) need.push(`hours for ${blank.length > 2 ? `${blank.length} people` : blank.join(' and ')}`);
  if (need.length) return `Still needed: ${need.join(', ')}.`;
  const reached = String(form?.reached ?? '').trim();
  if (reached && !(/^\d+$/.test(reached) && Number(reached) <= REACHED_MAX)) return 'People reached has to be a whole number.';
  if (cleanLink(form?.link) == null) return badLink(form.link);
  return '';
}

// An outreach event to save. hours: { name: hours } for each person who went.
export function cleanOutreach(input, { allowData = false } = {}) {
  const title = oneLine(input?.title);
  if (!title) return { error: 'Give the event a name.' };
  if (title.length > TITLE_MAX) return { error: `Names can be up to ${TITLE_MAX} characters.` };
  if (!validDay(input?.date)) return { error: 'That date doesn’t look right.' };
  const place = oneLine(input?.place);
  if (place.length > PLACE_MAX) return { error: `The place can be up to ${PLACE_MAX} characters.` };
  const kind = KIND_IDS.includes(input?.kind) ? input.kind : null;
  if (!kind) return { error: 'Pick what kind of event it was.' };
  const raw = input?.hours && typeof input.hours === 'object' && !Array.isArray(input.hours) ? input.hours : null;
  if (!raw) return { error: 'Add who went.' };
  const hours = {};
  const names = cleanNames(Object.keys(raw), GOERS_MAX);
  if (!names || Object.keys(raw).length > GOERS_MAX) return { error: `Up to ${GOERS_MAX} people can be on one event.` };
  for (const k of Object.keys(raw)) {
    const n = oneLine(k);
    const h = cleanHours(raw[k]);
    if (h == null) return { error: `Hours for ${n || 'someone'} have to be more than 0 and at most ${HOURS_MAX}.` };
    hours[n] = (hours[n] || 0) + h > HOURS_MAX ? HOURS_MAX : (hours[n] || 0) + h;
  }
  if (!Object.keys(hours).length) return { error: 'Add who went.' };
  const r = input?.reached ?? 0;
  const reached = typeof r === 'string' && /^\d+$/.test(r.trim()) ? Number(r) : r;
  if (!isInt(reached) || reached < 0 || reached > REACHED_MAX) return { error: 'People reached has to be a whole number.' };
  const note = str(input?.note).trim();
  if (note.length > OUTREACH_NOTE_MAX) return { error: `Notes can be up to ${OUTREACH_NOTE_MAX} characters.` };
  const link = cleanLink(input?.link);
  if (link == null) return { error: badLink(input?.link) };
  const list = Array.isArray(input?.photos) ? input.photos : [];
  if (list.length > PHOTOS_MAX) return { error: `Up to ${PHOTOS_MAX} photos.` };
  const photos = [];
  for (const p of list) {
    const c = cleanPhoto(p, allowData);
    if (!c) return { error: 'One of the photos didn’t upload right. Remove it and add it again.' };
    photos.push(c);
  }
  return { value: { title, date: input.date, place, kind, hours, reached, note, link, photos } };
}
export const canEditOutreach = (event, me, admin) => !!admin || (!!me && event?.by === me);
// Total hours on one event.
export const eventHours = (e) => Object.values(e?.hours || {}).reduce((t, h) => t + (Number(h) || 0), 0);
const rounded = (n) => Math.round(n * 100) / 100;

// The season's (or any range's) totals. from/to: 'YYYY-MM-DD' (either may be '').
export function outreachTotals(events, { from = '', to = '' } = {}) {
  const shown = (events || []).filter((e) => validDay(e.date) && (!from || e.date >= from) && (!to || e.date <= to));
  const people = new Map();
  const kinds = new Map();
  let hours = 0;
  let reached = 0;
  for (const e of shown) {
    const h = eventHours(e);
    hours += h;
    reached += isInt(e.reached) ? e.reached : 0;
    for (const [n, x] of Object.entries(e.hours || {})) {
      const p = people.get(n) || { name: n, hours: 0, events: 0 };
      p.hours += Number(x) || 0;
      p.events += 1;
      people.set(n, p);
    }
    const k = kinds.get(e.kind) || { kind: e.kind, label: kindLabel(e.kind), events: 0, hours: 0, reached: 0 };
    k.events += 1;
    k.hours += h;
    k.reached += isInt(e.reached) ? e.reached : 0;
    kinds.set(e.kind, k);
  }
  return {
    events: shown.length,
    hours: rounded(hours),
    reached,
    people: [...people.values()].map((p) => ({ ...p, hours: rounded(p.hours) })).sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name)),
    kinds: [...kinds.values()].map((k) => ({ ...k, hours: rounded(k.hours) })).sort((a, b) => b.events - a.events || KIND_IDS.indexOf(a.kind) - KIND_IDS.indexOf(b.kind)),
    list: shown,
  };
}

// 2.5 → "2.5", 2 → "2", 1.25 → "1.25".
export const hoursText = (h) => String(rounded(Number(h) || 0));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (day) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
const dayText = (day) => `${MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3)} ${Number(day.slice(8, 10))}`;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// For the portfolio: plain text, totals first, then each month's events
// (oldest first), like the notebook export. team: the team's name.
export function outreachText(events, { from = '', to = '', team = '' } = {}) {
  const t = outreachTotals(events, { from, to });
  const lines = [];
  lines.push(`# ${team ? `${team} ` : ''}outreach${from || to ? `, ${from ? dayText(from) + ' ' + from.slice(0, 4) : 'start'} to ${to ? dayText(to) + ' ' + to.slice(0, 4) : 'today'}` : ''}`);
  lines.push('');
  lines.push(`${plural(t.events, 'event')} · ${hoursText(t.hours)} team hours · ${plural(t.reached, 'person', 'people')} reached`);
  if (t.kinds.length) lines.push(`By kind: ${t.kinds.map((k) => `${k.label} ${k.events}`).join(', ')}`);
  if (t.people.length) lines.push(`Hours by person: ${t.people.map((p) => `${p.name} ${hoursText(p.hours)}`).join(', ')}`);
  const sorted = [...t.list].sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0));
  let month = '';
  for (const e of sorted) {
    const m = monthOf(e.date);
    if (m !== month) {
      month = m;
      lines.push('', `## ${m}`, '');
    }
    const who = Object.entries(e.hours || {}).map(([n, h]) => `${n} (${hoursText(h)} h)`);
    lines.push(`- ${dayText(e.date)}: ${e.title} (${kindLabel(e.kind)}${e.place ? `, ${e.place}` : ''})`);
    lines.push(`  ${hoursText(eventHours(e))} team hours${e.reached ? ` · ${plural(e.reached, 'person', 'people')} reached` : ''}${who.length ? ` · ${who.join(', ')}` : ''}`);
    if (e.note) lines.push(`  ${oneLine(e.note)}`);
    if (e.link) lines.push(`  ${e.link}`);
    if (e.photos?.length) lines.push(`  ${plural(e.photos.length, 'photo')} in the app`);
  }
  return lines.join('\n') + '\n';
}

// ---------- every change, for the server and demo mode ----------
//
// planFtc() decides one change. It reads nothing and writes nothing: the
// caller passes what it read and applies the writes it gets back, in one
// transaction (the server) or to the demo's state.
//   action: 'question' { id?, text, topic, who, notes? }   team management: add or edit
//           'removeQuestion' { id }                 team management
//           'order' { ids }                         team management: the bank's new order
//           'settings' { minutes, presentMin }      team management: the interview's length
//           'run' { date, people, … }               anyone: save a practice run
//           'removeRun' { id }                      team management, or whoever saved it
//           'outreach' { id?, title, … }            anyone logs one as themselves;
//                                                   edit your own, team management any
//           'removeOutreach' { id }                 same as editing
// ctx: { me, admin, now, newId, allowData,
//        settings (judging/settings data or null), questions (judging question docs, [{ id, ... }]),
//        target (the run or outreach doc the id names, or null) }
// Returns { error } or { writes: [{ path, data } | { path, remove: true }], result }.
export const FTC_ACTIONS = ['question', 'removeQuestion', 'order', 'settings', 'run', 'removeRun', 'outreach', 'removeOutreach'];
export const QUESTION_ACTIONS = ['question', 'removeQuestion', 'order', 'settings'];
const MANAGER_ONLY = ['question', 'removeQuestion', 'order', 'settings'];
const ID_RE = /^[\w-]{1,40}$/;

// The doc an action changes, for the caller to read and pass as ctx.target
// (a run or an outreach event); null when there's none to read.
export function targetPath(action, data) {
  const id = data?.id;
  if (id == null || !ID_RE.test(str(id))) return null;
  if (action === 'removeRun') return `judgeRuns/${id}`;
  if (action === 'outreach' || action === 'removeOutreach') return `outreach/${id}`;
  return null;
}

export function planFtc(action, data, ctx) {
  const { me, admin = false, now, newId, allowData = false } = ctx;
  if (!FTC_ACTIONS.includes(action)) return { error: 'That isn’t something this can do.' };
  if (!me) return { error: 'Sign in first.' };
  if (MANAGER_ONLY.includes(action) && !admin) return { error: 'Only team management can change the questions.' };
  if (data?.id != null && !ID_RE.test(str(data.id))) return { error: 'That isn’t one of ours.' };
  const writes = [];
  const settings = ctx.settings || {};
  if (QUESTION_ACTIONS.includes(action)) {
    // The first change to the bank writes the defaults, then changes them.
    let bank = bankOf(settings, ctx.questions);
    const next = { ...judgeSettings(settings), seeded: true };
    if (!settings.seeded) {
      for (const q of DEFAULT_QUESTIONS) writes.push({ path: `judging/${q.id}`, data: { text: q.text, topic: q.topic, who: [], order: q.order, by: me, at: now } });
      writes.push({ path: 'judging/settings', data: next });
    }
    const put = (path, value) => {
      const i = writes.findIndex((w) => w.path === path);
      if (i >= 0) writes[i] = { path, ...value };
      else writes.push({ path, ...value });
    };
    if (action === 'settings') {
      const s = cleanSettings(data);
      if (s.error) return s;
      put('judging/settings', { data: { ...next, ...s.value, by: me, at: now } });
      return { writes, result: s.value };
    }
    if (action === 'question') {
      const c = cleanQuestion(data);
      if (c.error) return c;
      const id = data?.id;
      const old = id != null ? bank.find((q) => q.id === id) : null;
      // The whole question is written again, so notes this save didn't
      // mention are carried over, and emptied ones aren't kept as ''.
      const { notes = old?.notes || '', ...rest } = c.value;
      const value = notes ? { ...rest, notes } : rest;
      if (id != null) {
        if (!old) return { error: 'That question was removed.' };
        put(`judging/${id}`, { data: { ...value, order: old.order ?? 0, by: me, at: now } });
        return { writes, result: { id } };
      }
      if (bank.length >= QUESTIONS_MAX) return { error: `The bank can hold up to ${QUESTIONS_MAX} questions.` };
      if (!ID_RE.test(str(newId))) return { error: 'Try again.' };
      const order = bank.reduce((m, q) => Math.max(m, q.order ?? 0), 0) + 1;
      put(`judging/${newId}`, { data: { ...value, order, by: me, at: now } });
      return { writes, result: { id: newId } };
    }
    if (action === 'removeQuestion') {
      const id = data?.id;
      if (!bank.some((q) => q.id === id)) return { error: 'That question was already removed.' };
      put(`judging/${id}`, { remove: true });
      return { writes, result: { id } };
    }
    // order: every question's id, in the new order.
    const ids = Array.isArray(data?.ids) ? data.ids : null;
    const have = new Set(bank.map((q) => q.id));
    if (!ids || ids.length !== have.size || new Set(ids).size !== ids.length || !ids.every((id) => have.has(id)))
      return { error: 'The questions changed while you were moving them. Try again.' };
    bank = ids.map((id) => bank.find((q) => q.id === id));
    bank.forEach((q, i) => {
      const path = `judging/${q.id}`;
      const w = writes.find((x) => x.path === path);
      if (w) w.data = { ...w.data, order: i + 1 };
      else if (q.order !== i + 1) {
        const { id: _id, ...rest } = q;
        put(path, { data: { ...rest, order: i + 1 } });
      }
    });
    return { writes, result: { n: ids.length } };
  }
  if (action === 'run') {
    const c = cleanRun(data);
    if (c.error) return c;
    if (!ID_RE.test(str(newId))) return { error: 'Try again.' };
    writes.push({ path: `judgeRuns/${newId}`, data: { ...c.value, by: me, at: now } });
    return { writes, result: { id: newId } };
  }
  if (action === 'removeRun') {
    const t = ctx.target;
    if (!t) return { error: 'That run was already removed.' };
    if (!admin && t.by !== me) return { error: 'Only team management or whoever saved it can remove a run.' };
    writes.push({ path: `judgeRuns/${data.id}`, remove: true });
    return { writes, result: { id: data.id } };
  }
  if (action === 'outreach') {
    const c = cleanOutreach(data, { allowData });
    if (c.error) return c;
    if (data?.id != null) {
      const t = ctx.target;
      if (!t) return { error: 'That event was removed.' };
      if (!canEditOutreach(t, me, admin)) return { error: 'Only team management or whoever logged it can change it.' };
      writes.push({ path: `outreach/${data.id}`, data: { ...c.value, by: t.by, at: t.at || now, editedBy: me, editedAt: now } });
      return { writes, result: { id: data.id } };
    }
    if (!ID_RE.test(str(newId))) return { error: 'Try again.' };
    writes.push({ path: `outreach/${newId}`, data: { ...c.value, by: me, at: now } });
    return { writes, result: { id: newId } };
  }
  // removeOutreach
  const t = ctx.target;
  if (!t) return { error: 'That event was already removed.' };
  if (!canEditOutreach(t, me, admin)) return { error: 'Only team management or whoever logged it can remove it.' };
  writes.push({ path: `outreach/${data.id}`, remove: true });
  return { writes, result: { id: data.id, photos: t.photos || [] } };
}
