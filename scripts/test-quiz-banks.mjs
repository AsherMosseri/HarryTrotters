// The question banks out of the code, step 1 (functions/banks/pack.js,
// functions/bankStore.js, functions/banks/index.js makeBanks):
// - packing is stable, cuts safely and comes back exactly; a changed or
//   missing part is caught;
// - the engine built from the Firestore copy (a JSON round trip) behaves
//   exactly like the one built from the code;
// - the store reads Firestore, caches it, notices a new seed, falls back to
//   the code when there's no copy, keeps what it has when a read fails, and
//   says "try again" when there's nothing at all.
// Uses the code's banks, or made-up ones after step 2 (quiz-fixture.mjs).
// Never prints a question. Run: node scripts/test-quiz-banks.mjs
import { checks } from './assert.mjs';
import { FROM_CODE, SOURCE as CODE_BANKS } from './quiz-fixture.mjs';
import { makeBanks, publicView } from '../functions/banks/index.js';
import { COLLECTION, META_ID, checkPayload, packBanks, unpackBanks } from '../functions/banks/pack.js';
import { bankStore } from '../functions/bankStore.js';

const { eq, ok, done } = checks();

// ---------- packing ----------
const packed = packBanks(CODE_BANKS);
eq(packBanks(CODE_BANKS).hash, packed.hash, 'the same banks give the same hash');
eq(packed.hash.length, 64, 'the hash is SHA-256');
eq(checkPayload(packed.payload), [], 'the code’s banks pass the shape checks');
ok(!FROM_CODE || packed.chunks.length >= 2, 'the banks take more than one part', packed.chunks.length);
ok(
  packed.chunks.every((c) => Buffer.byteLength(c.json, 'utf8') < 1000000),
  'every part fits in a Firestore doc',
);
eq(unpackBanks(packed.meta, packed.chunks.map((c) => c.json)), JSON.parse(packed.json), 'the parts come back exactly');
ok(Object.values(packed.counts).every((n) => n > 0) && (!FROM_CODE || (packed.counts.rules > 100 && packed.counts.parts > 100)), 'counts cover every bank and the arcade');

// Small parts, and an emoji right on a cut: never split in half.
const emoji = packBanks({ ...CODE_BANKS, arcade: { ...CODE_BANKS.arcade, words: [...CODE_BANKS.arcade.words, ['ROBOT', '🤖🤖🤖']] } }, { size: 997 });
ok(emoji.chunks.length > 5, 'tiny parts: many of them');
ok(
  emoji.chunks.every((c) => !/[\ud800-\udbff]$/.test(c.json) && !/^[\udc00-\udfff]/.test(c.json)),
  'no part starts or ends inside an emoji',
);
eq(unpackBanks(emoji.meta, emoji.chunks.map((c) => c.json)).arcade.words.at(-1), ['ROBOT', '🤖🤖🤖'], 'tiny parts come back exactly');

const throws = (fn) => {
  try {
    fn();
    return '';
  } catch (e) {
    return e.message;
  }
};
const texts = packed.chunks.map((c) => c.json);
ok(/hash/.test(throws(() => unpackBanks(packed.meta, [texts[0].replace('"answer":1', '"answer":2'), ...texts.slice(1)]))), 'a changed answer is caught by the hash');
ok(/missing/.test(throws(() => unpackBanks(packed.meta, texts.slice(1)))), 'a missing part is caught');
ok(/no usable/.test(throws(() => unpackBanks({}, texts))), 'no hash: refused');

// Shape checks name ids, never the question.
const broken = JSON.parse(packed.json);
broken.banks.rules[0] = { ...broken.banks.rules[0], answer: 99 };
broken.banks.spot = [];
broken.arcade.trivia = [['only a question']];
const problems = checkPayload(broken);
eq(problems.length, 3, 'three problems found');
ok(problems[0].startsWith(broken.banks.rules[0].id) && !problems.join().includes(broken.banks.rules[0].prompt), 'a problem names the id, not the question');

// ---------- the engine: the Firestore copy behaves like the code ----------
const fromCode = makeBanks(CODE_BANKS.banks);
const fromCopy = makeBanks(JSON.parse(packed.json).banks);
const trace = (B) => {
  const out = [];
  for (let d = new Date('2026-09-01T12:00:00Z'); d < new Date('2027-09-01T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 3)) out.push(JSON.stringify(B.dailyQuestion(d.toISOString().slice(0, 10))));
  for (const bank of ['rules', 'parts', 'code', 'wiring', 'spot', 'strategy', 'gear']) {
    let st = {};
    for (let i = 0; i < 30; i++) {
      const r = B.nextQuestion(bank, st, 'someone');
      st = r.state;
      out.push(JSON.stringify(publicView(r.question)), JSON.stringify(B.checkAnswer(r.question.id, 1)), JSON.stringify(B.checkAnswer(r.question.id, 'usb')));
    }
  }
  return out;
};
eq(trace(fromCopy), trace(fromCode), 'the Firestore copy picks, shows and grades exactly like the code');
eq(fromCopy.ALL.length, fromCode.ALL.length, 'same number of questions');

// ---------- the store, over a pretend Firestore ----------
function fakeDb() {
  const docs = new Map();
  let reads = 0;
  let failing = false;
  const snap = (path) => ({
    exists: docs.has(path),
    data: () => docs.get(path),
    get: (f) => docs.get(path)?.[f],
  });
  const db = {
    doc: (path) => ({
      path,
      get: async () => {
        reads++;
        if (failing) throw new Error('offline');
        return snap(path);
      },
    }),
    getAll: async (...refs) => {
      reads += refs.length;
      if (failing) throw new Error('offline');
      return refs.map((r) => snap(r.path));
    },
  };
  const seed = (p) => {
    for (const k of [...docs.keys()]) docs.delete(k);
    for (const c of p.chunks) docs.set(`${COLLECTION}/${c.id}`, { hash: p.hash, i: c.i, json: c.json });
    docs.set(`${COLLECTION}/${META_ID}`, { ...p.meta });
  };
  return { db, docs, seed, reads: () => reads, fail: (v) => (failing = v) };
}

let clock = 1000000;
const now = () => clock;
const logs = [];
const log = (msg) => logs.push(msg);

// No copy yet: the code.
{
  const f = fakeDb();
  const banks = bankStore(f.db, { fallback: CODE_BANKS, now, log });
  const B = await banks();
  eq(B.source, 'code', 'no Firestore copy: the code’s banks');
  eq(B.ALL.length, fromCode.ALL.length, 'the whole code bank');
  const r0 = f.reads();
  await banks();
  eq(f.reads(), r0, 'cached: no read on the next call');
  // A seed lands; after 10 minutes the store notices.
  f.seed(packed);
  clock += 5 * 60000;
  eq((await banks()).source, 'code', 'within 10 minutes: still the cached banks');
  clock += 6 * 60000;
  eq((await banks()).source, 'firestore', 'after 10 minutes: the new Firestore copy');
}

// The Firestore copy is what grades: change an answer there and the server follows it.
{
  const f = fakeDb();
  const copy = JSON.parse(packed.json);
  const q = copy.banks.rules.find((x) => x.kind === 'choice' && x.choices.length >= 3);
  const codeAnswer = q.answer;
  q.answer = (codeAnswer + 1) % q.choices.length;
  const changed = packBanks(copy);
  f.seed(changed);
  const banks = bankStore(f.db, { fallback: CODE_BANKS, now, log });
  const B = await banks();
  eq([B.source, B.hash], ['firestore', changed.hash], 'reads the Firestore copy first');
  eq(B.checkAnswer(q.id, q.answer).correct, true, 'graded by the Firestore copy’s answer');
  eq(B.checkAnswer(q.id, codeAnswer).correct, false, 'not by the code’s');
  // Same hash on the next check: only the small meta doc is read again.
  clock += 11 * 60000;
  const r0 = f.reads();
  eq((await banks()).hash, changed.hash, 'unchanged after 10 minutes');
  eq(f.reads() - r0, 1, 'one read (the meta doc) when nothing changed');
  // Reads fail: keep what's in memory.
  f.fail(true);
  clock += 11 * 60000;
  eq((await banks()).hash, changed.hash, 'Firestore down: keeps the copy in memory');
  f.fail(false);
  // A new seed, then a part goes missing: keep the good copy in memory.
  f.seed(packed);
  f.docs.delete(`${COLLECTION}/${packed.chunks.at(-1).id}`);
  clock += 11 * 60000;
  eq((await banks()).hash, changed.hash, 'a part missing: keeps the good copy');
  f.seed(packed);
  clock += 2 * 60000;
  eq((await banks()).hash, packed.hash, 'after a failed read it tries again within a couple of minutes');
}

// Two calls at once on a cold instance: one load.
{
  const f = fakeDb();
  f.seed(packed);
  const banks = bankStore(f.db, { fallback: CODE_BANKS, now, log });
  const [a, b] = await Promise.all([banks(), banks()]);
  ok(a === b, 'two calls at once share one load');
  eq(f.reads(), 1 + packed.chunks.length, 'the meta doc and each part, read once');
}

// After step 2: no fallback.
{
  const f = fakeDb();
  const banks = bankStore(f.db, { fallback: null, now, log });
  let code = '';
  try {
    await banks();
  } catch (e) {
    code = e.code;
  }
  eq(code, 'unavailable', 'no copy and no code: "try again in a minute"');
  f.seed(packed);
  eq((await banks()).source, 'firestore', 'once seeded, it works without the code');
  f.fail(true);
  const cold = bankStore(f.db, { fallback: null, now, log });
  code = '';
  try {
    await cold();
  } catch (e) {
    code = e.code;
  }
  eq(code, 'unavailable', 'Firestore down on a cold instance with no code: "try again"');
}

// Logs carry no question text.
ok(logs.length > 0 && logs.every((l) => !l.includes('?') && l.startsWith('quiz banks:')), 'log lines are short status lines');

done();
