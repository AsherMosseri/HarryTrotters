// Copies the question banks into Firestore (quizBanks; format in
// functions/banks/pack.js) when they're missing or changed. The functions
// deploy (.github/workflows/firebase.yml) runs it before deploying the
// functions; it is safe to run any number of times: when the content hash
// matches what's there, it writes nothing and says "unchanged".
// It prints only counts and the hash, never a question or an answer.
//
//   node scripts/seed-quiz-banks.mjs              the banks in the code (functions/banks/data.js)
//   BANKS_FILE=file.json node scripts/...         a private copy instead (after step 2)
//   node scripts/seed-quiz-banks.mjs --check      compare only, write nothing
//   node scripts/seed-quiz-banks.mjs --export ~/banks.json
//                                                 save the code's banks to a private file
//                                                 (outside this repo), uploads nothing
//
// Needs TOKEN (a Google access token, as the deploy has) and PROJECT
// (default ftc-32313-tasks), or FIRESTORE_EMULATOR_HOST to use the emulator.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLECTION, META_ID, checkPayload, chunkId, packBanks, shortHash } from '../functions/banks/pack.js';

const args = process.argv.slice(2);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const say = (msg) => console.log(msg);
const stop = (msg) => {
  console.error(msg);
  process.exit(1);
};
const describe = (counts) =>
  `${Object.entries(counts)
    .filter(([k]) => k !== 'trivia' && k !== 'words')
    .reduce((t, [, n]) => t + n, 0)} questions (${Object.entries(counts)
    .map(([k, n]) => `${k} ${n}`)
    .join(', ')})`;

// ---------- where the banks come from ----------
async function source() {
  if (process.env.BANKS_FILE) return { from: 'a private copy', banks: JSON.parse(readFileSync(process.env.BANKS_FILE, 'utf8')) };
  const { CODE_BANKS } = await import('../functions/banks/data.js');
  return { from: 'the code', banks: CODE_BANKS };
}

if (args[0] === '--export') {
  const out = args[1] ? resolve(args[1]) : '';
  if (!out) stop('Where to? node scripts/seed-quiz-banks.mjs --export ~/banks.json');
  if (out === root || out.startsWith(root + sep)) stop('Save it outside this repo, so the answers never get committed.');
  const { banks } = await source();
  if (!banks) stop('There are no banks in the code to export (step 2 is done).');
  const packed = packBanks(banks);
  writeFileSync(out, JSON.stringify({ banks: packed.payload.banks, arcade: packed.payload.arcade }, null, 1));
  say(`Saved ${describe(packed.counts)} to ${out} (hash ${shortHash(packed.hash)}). Keep it private.`);
  process.exit(0);
}

// ---------- Firestore over REST (no packages needed) ----------
const PROJECT = process.env.PROJECT || process.env.GCLOUD_PROJECT || 'ftc-32313-tasks';
const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
const BASE = EMULATOR ? `http://${EMULATOR}/v1` : 'https://firestore.googleapis.com/v1';
const DB = `projects/${PROJECT}/databases/(default)`;
const DOCS = `${DB}/documents`;
if (!EMULATOR && !process.env.TOKEN) stop('Needs TOKEN (a Google access token) or FIRESTORE_EMULATOR_HOST.');
// The emulator lets "owner" past the rules, like the admin SDK.
const AUTH = { Authorization: `Bearer ${EMULATOR ? 'owner' : process.env.TOKEN}`, 'Content-Type': 'application/json' };

async function api(method, path, body) {
  const res = await fetch(`${BASE}/${path}`, { method, headers: AUTH, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 404 && method === 'GET') return null;
  const text = await res.text();
  if (!res.ok) {
    // Only the status and the error's own message: never the request.
    let why = '';
    try {
      why = JSON.parse(text).error?.message || '';
    } catch {
      why = '';
    }
    throw new Error(`Firestore ${method} ${path.split('?')[0].replace(DB, '…')}: ${res.status} ${String(why).slice(0, 200)}`);
  }
  return text ? JSON.parse(text) : {};
}

const name = (id) => `${DOCS}/${COLLECTION}/${id}`;
const value = (v) =>
  typeof v === 'string'
    ? { stringValue: v }
    : Number.isInteger(v)
      ? { integerValue: String(v) }
      : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } };
const fields = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, value(v)]));
const str = (doc, f) => doc?.fields?.[f]?.stringValue ?? null;
const int = (doc, f) => (doc?.fields?.[f]?.integerValue != null ? Number(doc.fields[f].integerValue) : null);

// ---------- seed ----------
const { from, banks } = await source();
const meta = await api('GET', `${DOCS}/${COLLECTION}/${META_ID}`);
const haveHash = str(meta, 'hash');

if (!banks) {
  if (!haveHash) stop('No banks in the code and none in Firestore: Learn has no questions. Seed a private copy with BANKS_FILE.');
  say(`No banks in the code (step 2 is done): the Firestore copy was left as it is (hash ${shortHash(haveHash)}).`);
  process.exit(0);
}

const packed = packBanks(banks);
const problems = checkPayload(packed.payload);
if (problems.length) stop(`The banks from ${from} have ${problems.length} problem(s); nothing was written. First: ${problems.slice(0, 5).join('; ')}`);

// Unchanged: same hash, and every part is there with that hash.
if (haveHash === packed.hash && int(meta, 'chunks') === packed.chunks.length) {
  const got = await api('POST', `${DOCS}:batchGet`, { documents: packed.chunks.map((c) => name(c.id)), mask: { fieldPaths: ['hash'] } });
  const found = (Array.isArray(got) ? got : []).filter((r) => r.found && str(r.found, 'hash') === packed.hash).length;
  if (found === packed.chunks.length) {
    say(`Quiz banks unchanged (hash ${shortHash(packed.hash)}): ${describe(packed.counts)}.`);
    process.exit(0);
  }
}
if (args.includes('--check')) {
  say(`Quiz banks differ: Firestore has ${haveHash ? `hash ${shortHash(haveHash)}` : 'none'}, ${from} has hash ${shortHash(packed.hash)} (${describe(packed.counts)}). --check: nothing written.`);
  process.exit(0);
}

// Every other doc in quizBanks is an older version's part: removed in the same commit.
const stale = [];
let page = '';
do {
  const list = await api('GET', `${DOCS}/${COLLECTION}?pageSize=300&mask.fieldPaths=hash${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
  for (const d of list?.documents || []) {
    const id = d.name.split('/').pop();
    if (id !== META_ID && !packed.chunks.some((c) => c.id === id)) stale.push(d.name);
  }
  page = list?.nextPageToken || '';
} while (page);

// One commit: all of it lands at once, or none of it.
const writes = [
  ...packed.chunks.map((c) => ({ update: { name: name(c.id), fields: fields({ hash: packed.hash, i: c.i, json: c.json }) } })),
  {
    update: { name: name(META_ID), fields: fields({ ...packed.meta, from: from === 'the code' ? 'code' : 'file' }) },
    updateTransforms: [{ fieldPath: 'seededAt', setToServerValue: 'REQUEST_TIME' }],
  },
  ...stale.slice(0, 400).map((n) => ({ delete: n })),
];
await api('POST', `${DOCS}:commit`, { writes });
say(
  `Quiz banks seeded from ${from} (hash ${shortHash(packed.hash)}, was ${haveHash ? shortHash(haveHash) : 'none'}): ${describe(packed.counts)}, ` +
    `${packed.chunks.length} parts, ${Math.round(packed.meta.bytes / 1024)} KB` +
    (stale.length ? `, ${Math.min(stale.length, 400)} old part(s) removed.` : '.'),
);
