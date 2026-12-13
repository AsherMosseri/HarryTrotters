// How the question banks are kept in Firestore (server only; the rules let no
// app read or write quizBanks):
//   quizBanks/current            { hash, chunks, counts, bytes, v, seededAt }
//   quizBanks/<hash16>-<i>       { hash, i, json }: part i of the banks as JSON
// The banks are one JSON text ({ v, banks, arcade }) cut into parts small
// enough for a Firestore doc, named after the content hash, so the parts of
// one version never mix with another's. `hash` is the SHA-256 of the whole
// text: the seed compares it to decide whether anything changed, and the
// server checks it after putting the parts back together.
// Nothing here prints questions or answers; problems name question ids only
// (the app sees ids anyway).
import { createHash } from 'node:crypto';
import { FIXED_BANKS } from './index.js';

export const PACK_VERSION = 1;
export const COLLECTION = 'quizBanks';
export const META_ID = 'current';
// 250,000 UTF-16 units is at most 750 KB of UTF-8, under Firestore's 1 MiB doc limit.
const CHUNK_UNITS = 250000;

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
export const chunkId = (hash, i) => `${String(hash).slice(0, 16)}-${i}`;
export const shortHash = (hash) => String(hash || '').slice(0, 12);

// Cuts text into parts, never between the two halves of an emoji (a
// surrogate pair), so each part is valid text on its own.
function cut(text, size = CHUNK_UNITS) {
  const parts = [];
  for (let at = 0; at < text.length; ) {
    let end = Math.min(text.length, at + size);
    const code = text.charCodeAt(end - 1);
    if (end < text.length && code >= 0xd800 && code <= 0xdbff) end--;
    parts.push(text.slice(at, end));
    at = end;
  }
  return parts;
}

export function countsOf(payload) {
  const counts = {};
  for (const b of FIXED_BANKS) counts[b] = (payload.banks?.[b] || []).length;
  counts.trivia = (payload.arcade?.trivia || []).length;
  counts.words = (payload.arcade?.words || []).length;
  return counts;
}

// { banks, arcade } -> what the seed writes. Bank order is fixed, so the same
// questions always give the same hash.
export function packBanks(source, { size } = {}) {
  const payload = {
    v: PACK_VERSION,
    banks: Object.fromEntries(FIXED_BANKS.map((b) => [b, source?.banks?.[b] || []])),
    arcade: { trivia: source?.arcade?.trivia || [], words: source?.arcade?.words || [] },
  };
  const json = JSON.stringify(payload);
  const hash = sha256(json);
  const chunks = cut(json, size).map((text, i) => ({ id: chunkId(hash, i), i, json: text }));
  const counts = countsOf(payload);
  return { payload, json, hash, chunks, counts, meta: { v: PACK_VERSION, hash, chunks: chunks.length, counts, bytes: Buffer.byteLength(json, 'utf8') } };
}

// The parts' texts (in order) back into { v, banks, arcade }. Throws when
// they don't add up to the hash in `meta`.
export function unpackBanks(meta, texts) {
  if (!meta?.hash || !Number.isInteger(meta.chunks) || meta.chunks < 1) throw new Error('quiz banks: no usable copy');
  if (texts.length !== meta.chunks || texts.some((t) => typeof t !== 'string')) throw new Error('quiz banks: a part is missing');
  const json = texts.join('');
  if (sha256(json) !== meta.hash) throw new Error('quiz banks: the parts don’t match their hash');
  const payload = JSON.parse(json);
  const problems = checkPayload(payload);
  if (problems.length) throw new Error(`quiz banks: ${problems.length} problem(s), first: ${problems[0]}`);
  return payload;
}

// Quick shape checks, run before seeding and after loading. (validate.js
// checks much more, from the code.)
export function checkPayload(payload) {
  const problems = [];
  const ids = new Set();
  if (!payload || typeof payload !== 'object') return ['not an object'];
  for (const b of FIXED_BANKS) {
    const list = payload.banks?.[b];
    if (!Array.isArray(list) || !list.length) {
      problems.push(`${b}: no questions`);
      continue;
    }
    for (const q of list) {
      const id = typeof q?.id === 'string' && q.id ? q.id : null;
      if (!id) {
        problems.push(`${b}: a question has no id`);
        continue;
      }
      if (ids.has(id)) problems.push(`${id}: duplicate id`);
      ids.add(id);
      if (q.bank !== b) problems.push(`${id}: filed under ${b}`);
      if (typeof q.prompt !== 'string' || !q.prompt) problems.push(`${id}: no prompt`);
      if (q.kind === 'bug') {
        if (!Array.isArray(q.lines) || !Number.isInteger(q.bugLine) || q.bugLine < 0 || q.bugLine >= q.lines.length) problems.push(`${id}: bad bug line`);
      } else if (!Array.isArray(q.choices) || !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) problems.push(`${id}: answer out of range`);
    }
  }
  const trivia = payload.arcade?.trivia;
  const words = payload.arcade?.words;
  if (!Array.isArray(trivia) || !trivia.length || !trivia.every((t) => Array.isArray(t) && t.length === 5 && t.every((x) => typeof x === 'string' && x)))
    problems.push('arcade: trivia needs [question, right, wrong, wrong, wrong] rows');
  if (!Array.isArray(words) || !words.length || !words.every((w) => Array.isArray(w) && w.length === 2 && w.every((x) => typeof x === 'string' && x)))
    problems.push('arcade: words need [word, hint] rows');
  return problems;
}
