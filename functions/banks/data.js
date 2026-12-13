// The question banks as they are in the code: the only file that imports the
// files holding the answers. Two things read it:
//   - scripts/seed-quiz-banks.mjs, run by each functions deploy, copies it to
//     Firestore (quizBanks) when it changed;
//   - functions/bankStore.js falls back to it while Firestore has no copy.
//
// STEP 2 (once a live deploy log shows "Quiz banks seeded" or "unchanged"):
//   1. replace everything below with:   export const CODE_BANKS = null;
//   2. delete the answer files: arcade.js, code.js, code-java.js,
//      code-blocks.js, parts.js, parts-list.js, part-photos.js, rules.js,
//      rules-event.js, rules-game.js, rules-robot.js, rules-tournament.js,
//      spot.js, strategy.js, wiring.js (all in functions/banks).
// Nothing else needs changing: the server then reads only Firestore, the seed
// leaves Firestore alone (it says so in the deploy log), validate.js has
// nothing to check, and the quiz-bank tests switch to made-up questions
// (scripts/quiz-fixture.mjs). To change questions after that, edit a
// private copy (seed-quiz-banks.mjs --export writes one) and seed it with
// BANKS_FILE=that-file.
import { TRIVIA, WORDS } from './arcade.js';
import { CODE } from './code.js';
import { PART_QUESTIONS } from './parts.js';
import { RULES } from './rules.js';
import { SPOT } from './spot.js';
import { STRATEGY } from './strategy.js';
import { WIRING } from './wiring.js';

export const CODE_BANKS = {
  banks: { rules: RULES, strategy: STRATEGY, code: CODE, parts: PART_QUESTIONS, spot: SPOT, wiring: WIRING },
  // The #arcade's /trivia questions and /hangman words.
  arcade: { trivia: TRIVIA, words: WORDS },
};
