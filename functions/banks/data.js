// The question banks are no longer in the code: they live in Firestore
// (quizBanks, readable only by the server), seeded from the code before it
// was removed. functions/bankStore.js reads them from there.
//
// To change questions: edit a private copy of the banks (the last in-code
// version is in git history, before the commit that removed them, or use
// scripts/seed-quiz-banks.mjs --export) and seed it with BANKS_FILE=that-file.
export const CODE_BANKS = null;
