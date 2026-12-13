// Copies the team's roster from the code into Firestore (functions/shared/roster.js
// has the layout and the rules: seedPlan). The server deploy
// (.github/workflows/deploy.yml) runs it before deploying the functions, so
// the server finds everyone there before it stops reading the code's list.
//   - roles/{personId} for each starting name that has no roles doc (grade
//     and org chart from the code); never for someone team management removed
//   - grade on an existing roles doc that has none
//   - settings/managers.names (team management besides the owner), if unset
//   - settings/names.renames entries that aren't there yet
// It never overwrites a field, writes everything in one commit (or nothing),
// and is safe to run any number of times: the second run writes nothing.
// Once the lists are gone from the code it says so and leaves Firestore as it is.
// It prints only counts, never a name (the deploy's logs are public).
//
// It also saves a hash of the team code (signInGate/code) for signInNames
// (functions/signin.js), from firestore.rules after keep-live-codes.mjs has
// put the live code in it (RULES_FILE to read another file). Never printed.
//
//   node scripts/seed-roster.mjs            seed
//   node scripts/seed-roster.mjs --check    say what it would write, write nothing
//
// Needs TOKEN (a Google access token, as the deploy has) and PROJECT
// (default ftc-32313-tasks), or FIRESTORE_EMULATOR_HOST to use the emulator.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as team from '../functions/shared/team.js';
import { seedPlan } from '../functions/shared/roster.js';
import { cleanCode, codeFromRules } from '../functions/shared/signin.js';

const args = process.argv.slice(2);
const say = (msg) => console.log(msg);
const stop = (msg) => {
  console.error(msg);
  process.exit(1);
};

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
    // Only the status and the error's own message: never the request (it has names).
    let why = '';
    try {
      why = JSON.parse(text).error?.status || '';
    } catch {
      why = '';
    }
    throw new Error(`Firestore ${method} ${path.split('?')[0].replace(DB, '…').replace(/\/roles\/.*/, '/roles/…')}: ${res.status} ${why}`);
  }
  return text ? JSON.parse(text) : {};
}

// Firestore's typed values, both ways (only the kinds the roster uses).
const decode = (v) => {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, decode(x)]));
  return null;
};
const encode = (v) =>
  typeof v === 'string'
    ? { stringValue: v }
    : typeof v === 'boolean'
      ? { booleanValue: v }
      : Number.isInteger(v)
        ? { integerValue: String(v) }
        : typeof v === 'number'
          ? { doubleValue: v }
          : Array.isArray(v)
            ? { arrayValue: { values: v.map(encode) } }
            : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
const fieldsOf = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, encode(v)]));
const dataOf = (doc) => (doc ? Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, decode(v)])) : null);
// A field path segment that isn't a plain identifier goes in backticks.
const segment = (k) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `\`${k.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}\``);

// ---------- the team code's hash (new-device sign-in) ----------
let rulesText = '';
try {
  rulesText = readFileSync(process.env.RULES_FILE || 'firestore.rules', 'utf8');
} catch {
  rulesText = '';
}
const teamCode = cleanCode(codeFromRules(rulesText));
if (!teamCode) say('Team code: not in the rules file, left as it is.');
else {
  const saved = await api('GET', `${DOCS}/signInGate/code`);
  const salt = saved?.fields?.salt?.stringValue || '';
  const hash = saved?.fields?.hash?.stringValue || '';
  const same = salt && hash && hash.length === 64 && timingSafeEqual(scryptSync(teamCode, salt, 32), Buffer.from(hash, 'hex'));
  if (same) say('Team code: unchanged.');
  else if (args.includes('--check')) say('Team code: would be saved. --check: nothing written.');
  else {
    const fresh = randomBytes(16).toString('hex');
    await api('PATCH', `${DOCS}/signInGate/code`, {
      fields: { salt: { stringValue: fresh }, hash: { stringValue: scryptSync(teamCode, fresh, 32).toString('hex') }, setAt: { integerValue: String(Date.now()) } },
    });
    say('Team code: saved for new-device sign-in.');
  }
}

// ---------- what the code has ----------
// Read through the module object: once step C deletes a list, it's just missing.
const code = {
  roster: team.ROSTER,
  managers: team.MANAGER_NAMES,
  renames: team.RENAMED,
  grades: team.GRADE_DEFAULTS,
  org: team.ORG_DEFAULTS,
};

// ---------- what Firestore has ----------
const roleDocs = [];
let page = '';
do {
  const list = await api('GET', `${DOCS}/roles?pageSize=300${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
  for (const d of list?.documents || []) roleDocs.push(d);
  page = list?.nextPageToken || '';
} while (page);
const roles = roleDocs.map((d) => ({ id: d.name.split('/').pop(), ...dataOf(d) }));
const namesDoc = await api('GET', `${DOCS}/settings/names`);
const managersDoc = await api('GET', `${DOCS}/settings/managers`);

const plan = seedPlan({ code, roles, names: dataOf(namesDoc), managersDoc: dataOf(managersDoc), personId: team.nameKey });
if (plan.empty) {
  say(`Roster: nothing in the code, left as it is (Firestore has ${roles.length} roles docs).`);
  process.exit(0);
}
const c = plan.counts;
const summary = (done) =>
  `${c.created} roles docs ${done ? 'created' : 'to create'}, ${c.gradesAdded} grades ${done ? 'added' : 'to add'}, ` +
  `${c.alreadyThere} already there, ${c.skippedRemoved} skipped (removed), ` +
  `${c.renamesAdded} renames ${done ? 'added' : 'to add'}, ${c.managersSaved} managers ${done ? 'saved' : 'to save'}`;
const writes = [];
for (const { id, data } of plan.create)
  writes.push({ update: { name: `${DOCS}/roles/${id}`, fields: fieldsOf(data) }, currentDocument: { exists: false } });
for (const { id, grade } of plan.grade) {
  const doc = roleDocs.find((d) => d.name.endsWith(`/roles/${id}`));
  writes.push({ update: { name: doc.name, fields: fieldsOf({ grade }) }, updateMask: { fieldPaths: ['grade'] }, currentDocument: { updateTime: doc.updateTime } });
}
if (plan.managers) {
  const name = `${DOCS}/settings/managers`;
  writes.push(
    managersDoc
      ? { update: { name, fields: fieldsOf({ names: plan.managers }) }, updateMask: { fieldPaths: ['names'] }, currentDocument: { updateTime: managersDoc.updateTime } }
      : { update: { name, fields: fieldsOf({ names: plan.managers }) }, currentDocument: { exists: false } },
  );
}
const added = Object.keys(plan.renames);
if (added.length) {
  const name = `${DOCS}/settings/names`;
  writes.push(
    namesDoc
      ? {
          update: { name, fields: fieldsOf({ renames: plan.renames }) },
          updateMask: { fieldPaths: added.map((k) => `renames.${segment(k)}`) },
          currentDocument: { updateTime: namesDoc.updateTime },
        }
      : { update: { name, fields: fieldsOf({ renames: plan.renames }) }, currentDocument: { exists: false } },
  );
}

if (!writes.length) {
  say(`Roster unchanged: ${c.alreadyThere} roles docs already there, ${c.skippedRemoved} skipped (removed).`);
  process.exit(0);
}
if (args.includes('--check')) {
  say(`Roster: ${summary(false)}. --check: nothing written.`);
  process.exit(0);
}
// One commit: all of it, or none of it (a doc that changed since it was read
// fails the whole commit, so nothing anyone saved is ever overwritten).
await api('POST', `${DOCS}:commit`, { writes });
say(`Roster seeded: ${summary(true)}.`);
