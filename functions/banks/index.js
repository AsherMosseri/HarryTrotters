// The question engine for the educational games (plan section G): picks
// each person's next question, the daily question, and checks answers. It
// holds no questions itself: makeBanks() takes the fixed banks as data.
//
// Where the data comes from (functions/bankStore.js): the server reads it
// from Firestore (quizBanks, which no app can read). The banks are no longer
// in the code; scripts/seed-quiz-banks.mjs seeds a private copy (BANKS_FILE).
//
// Files here: index.js (this engine), pack.js (the Firestore format), util.js
// and gear.js (gear questions are worked out from public motor specs, so
// they stay in the code), validate.js (checks a set of banks) and data.js
// (empty: the answer files were removed from the code; see its header).
import { GEAR_SPACE, gearQuestion, gearSeedOf } from './gear.js';
import { hash, shuffle } from './util.js';

export { gearQuestion, GEAR_SPACE };

// The season the daily question runs over (no repeats inside it).
export const SEASON = { id: '2026-27', start: '2026-09-01', end: '2027-08-31' };

// The fixed banks, in order. Gear questions are generated (gearQuestion) instead.
export const FIXED_BANKS = ['rules', 'strategy', 'code', 'parts', 'spot', 'wiring'];
export const BANK_NAMES = {
  rules: 'Rules check',
  strategy: 'Strategy',
  code: 'Fix the bug',
  parts: 'Name that part',
  spot: 'Spot the problem',
  wiring: 'Wiring puzzle',
  gear: 'Gear ratio challenge',
};

// What a player may see before answering: no answer, explanation, fixed
// line, accepted ports, citation or part number (a part question's number
// would give its name away).
const SECRET = new Set(['answer', 'bugLine', 'fixed', 'explain', 'ports', 'source', 'fix', 'partId', 'partNumber', 'url']);
export function publicView(q) {
  if (!q) return null;
  return Object.fromEntries(Object.entries(q).filter(([k]) => !SECRET.has(k)));
}

// A bug question as multiple choice ("which line?"), for chat and the daily
// question: the broken line plus three other real lines, in order.
export function asChoice(q) {
  if (!q || q.kind !== 'bug') return q;
  const candidates = q.lines.map((l, i) => i).filter((i) => i !== q.bugLine && q.lines[i].trim().replace(/[{}();\s]/g, '').length > 2);
  const picks = [q.bugLine, ...shuffle(candidates, `${q.id}-lines`).slice(0, 3)].sort((a, b) => a - b);
  const choices = picks.map((i) => `Line ${i + 1}`);
  return { ...q, kind: 'choice', prompt: q.prompt, choices, answer: picks.indexOf(q.bugLine) };
}

// A question whose own size or number is in its right answer and in none of
// the others ("Long, narrow 5 x 17 hole plate." with one choice that says
// 5 x 17) can be answered without knowing the part, so parts questions like
// that aren't asked. Only numbers count: a plain word they share ("gear",
// "bracket") is often just what the part is.
const numbersIn = (s) => new Set(String(s ?? '').toLowerCase().match(/\d+(?:\.\d+)?/g) || []);
export function givesAway(q) {
  if (q?.bank !== 'parts' || q.kind !== 'choice' || !Array.isArray(q.choices)) return false;
  const right = numbersIn(q.choices[q.answer]);
  const others = q.choices.filter((_, i) => i !== q.answer).map(numbersIn);
  return [...numbersIn(q.prompt)].some((n) => right.has(n) && !others.some((o) => o.has(n)));
}

// Gear questions are walked with a stride that has no common factor with the
// size of the space, so every spot comes up once before any repeats.
function coprimeStride(n) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let s = Math.max(1, Math.floor(n * 0.618));
  while (gcd(s, n) !== 1) s++;
  return s;
}
const GEAR_STRIDE = coprimeStride(GEAR_SPACE);

// Days since the season started (UTC calendar days of 'YYYY-MM-DD').
export function dayIndex(day) {
  const ms = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${SEASON.start}T00:00:00Z`);
  return Math.round(ms / 86400000);
}

// Which bank each day draws from, repeating every 12 days: rules most often,
// then parts, strategy and code, with wiring, spot and gear once each.
const ROTATION = ['rules', 'parts', 'strategy', 'code', 'rules', 'wiring', 'spot', 'gear', 'rules', 'strategy', 'parts', 'code'];

// Builds the engine over a set of fixed banks: { rules: [...], strategy,
// code, parts, spot, wiring }, each a list of questions (see validate.js for
// their shape). Returns the same functions the server always used.
export function makeBanks(fixed) {
  const BANKS = Object.fromEntries(FIXED_BANKS.map((b) => [b, Array.isArray(fixed?.[b]) ? fixed[b] : []]));
  const ALL = Object.values(BANKS).flat();
  const BY_ID = new Map(ALL.map((q) => [q.id, q]));
  // The questions a game asks. The ones that give themselves away stay in
  // BY_ID, so one that's open on someone's screen still opens and grades.
  const ASKED = Object.fromEntries(
    Object.entries(BANKS).map(([b, list]) => {
      const fair = list.filter((q) => !givesAway(q));
      return [b, new Set((fair.length ? fair : list).map((q) => q.id))];
    }),
  );
  const sizeOf = (bank) => ASKED[bank]?.size ?? null;
  const seenIn = (bank, seen = []) => (ASKED[bank] ? seen.filter((id) => ASKED[bank].has(id)).length : seen.length);
  // What a part does and its photo, from the bank's other questions about the
  // same part: "What is it for?" has the one line, "Name this part" the photo.
  const ABOUT = new Map();
  for (const q of BANKS.parts) {
    if (!q.partId) continue;
    const about = ABOUT.get(q.partId) || {};
    if (/-for$/.test(q.id)) about.does = q.choices?.[q.answer];
    if (q.image) about.photo = q.image;
    ABOUT.set(q.partId, about);
  }

  function getQuestion(id) {
    if (BY_ID.has(id)) return BY_ID.get(id);
    const seed = gearSeedOf(id);
    return seed == null ? null : gearQuestion(seed);
  }

  // `given` is a choice index, a line index for a bug question, or a port id
  // for a wiring question answered by tapping the hub picture.
  function checkAnswer(id, given) {
    const q = getQuestion(id);
    if (!q) return null;
    let correct;
    if (q.kind === 'bug') correct = given === q.bugLine;
    else if (typeof given === 'string' && q.ports) correct = q.ports.includes(given);
    else correct = given === q.answer;
    const reveal = {};
    for (const k of ['answer', 'bugLine', 'fixed', 'explain', 'ports', 'source', 'fix', 'partNumber', 'url']) if (q[k] !== undefined) reveal[k] = q[k];
    // A parts answer teaches the part, not only its name again: what it does
    // (unless the question or the explanation just said it) and its photo.
    const about = q.bank === 'parts' ? ABOUT.get(q.partId) : null;
    if (about?.does && !`${q.prompt} ${q.explain || ''}`.includes(about.does)) reveal.explain = `${q.explain || ''} ${about.does}`.trim();
    if (about?.photo && !q.image) reveal.photo = about.photo;
    return { correct: !!correct, ...reveal };
  }

  // A person's next question from one bank, never repeating until they have
  // seen the whole bank. `state` is whatever this returned last time for that
  // person and bank (start with {}); keep it on the server. `who` is a stable
  // id for the person (their uid), so different people get different orders.
  function nextQuestion(bank, state = {}, who = '') {
    if (bank === 'gear') {
      let round = state.round || 1;
      let n = state.n || 0;
      if (n >= GEAR_SPACE) {
        round += 1;
        n = 0;
      }
      const offset = hash(`${who}|gear|${round}`) % GEAR_SPACE;
      const question = gearQuestion((offset + n * GEAR_STRIDE) % GEAR_SPACE);
      return { question, state: { round, n: n + 1 } };
    }
    const list = BANKS[bank];
    if (!list) throw new Error(`No bank "${bank}"`);
    let round = state.round || 1;
    let seen = new Set(state.seen || []);
    const ids = list.map((q) => q.id).filter((id) => ASKED[bank].has(id));
    // Questions removed from the bank no longer count as seen.
    seen = new Set([...seen].filter((id) => BY_ID.has(id)));
    if (ids.every((id) => seen.has(id))) {
      round += 1;
      seen = new Set();
    }
    const order = shuffle(ids, `${who}|${bank}|${round}`);
    let pick = order.find((id) => !seen.has(id));
    // At the start of a new round, don't open with the question just answered.
    if (seen.size === 0 && state.last === pick && order.length > 1) pick = order[1];
    seen.add(pick);
    return { question: BY_ID.get(pick), state: { round, seen: [...seen], last: pick } };
  }

  // The daily question for a team day ('YYYY-MM-DD', America/New_York per
  // teamDay). The same for everyone that day, and no question repeats within
  // the season. `history` (ids already used as daily questions, if the server
  // keeps them) guards against repeats even after the banks change.
  function dailyQuestion(day, history = []) {
    const used = new Set(history);
    const i = ((dayIndex(day) % 365) + 365) % 365;
    const slot = i % ROTATION.length;
    const bank = ROTATION[slot];
    const perCycle = ROTATION.filter((b) => b === bank).length;
    let k = Math.floor(i / ROTATION.length) * perCycle + ROTATION.slice(0, slot).filter((b) => b === bank).length;
    if (bank === 'gear') {
      const offset = hash(`${SEASON.id}|daily|gear`) % GEAR_SPACE;
      for (let tries = 0; tries < GEAR_SPACE; tries++, k++) {
        const q = gearQuestion((offset + k * GEAR_STRIDE) % GEAR_SPACE);
        if (!used.has(q.id)) return q;
      }
    }
    const order = shuffle(
      BANKS[bank].map((q) => q.id),
      `${SEASON.id}|daily|${bank}`,
    );
    for (let tries = 0; tries < order.length; tries++, k++) {
      const id = order[k % order.length];
      if (!used.has(id) && ASKED[bank].has(id)) return asChoice(BY_ID.get(id));
    }
    return asChoice(BY_ID.get(order[k % order.length]));
  }

  return { BANKS, ALL, sizeOf, seenIn, getQuestion, checkAnswer, nextQuestion, dailyQuestion, asChoice, publicView, dayIndex, SEASON };
}
