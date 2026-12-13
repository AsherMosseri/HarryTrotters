// The question banks the quiz-bank tests use: the code's (functions/banks/
// data.js) while they're there, and after step 2 (data.js empty) the demo's
// made-up questions (src/learnDemo.js) with a few made-up arcade rows, so the
// tests keep working without any real answers in the repo.
import { CODE_BANKS } from '../functions/banks/data.js';
import { DEMO_BANKS } from '../src/learnDemo.js';

const { gear, ...demo } = DEMO_BANKS;
void gear; // generated on the server, not a stored bank

export const FROM_CODE = !!CODE_BANKS;
export const SOURCE = CODE_BANKS || {
  banks: demo,
  arcade: {
    trivia: [
      ['How many robots are on an alliance?', 'Two', 'One', 'Three', 'Four'],
      ['What does CAD stand for?', 'Computer-aided design', 'Custom assembly drawing', 'Calibrated axis drive', 'Coded arm design'],
    ],
    words: [
      ['ROBOT', 'Machine'],
      ['GEAR', 'Part'],
    ],
  },
};
