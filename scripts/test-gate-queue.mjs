// The pop-up queue (src/gateQueue.js): one pop-up at a time, in this order.
//   node scripts/test-gate-queue.mjs
import { GATES, firstGate } from '../src/gateQueue.js';

let pass = 0;
let fail = 0;
const eq = (got, want, what) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else {
    fail++;
    console.log(`FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

eq(GATES, ['reset', 'opened', 'welcome', 'hello', 'look', 'notify', 'locate', 'checkin', 'poll', 'lablog', 'location', 'season', 'whatsnew'], 'the order');
eq(firstGate({}), null, 'nothing wants to show');
const all = Object.fromEntries(GATES.map((id) => [id, true]));
eq(firstGate(all), 'reset', 'everything at once: the password reset first');
// Worst case on open: each one closes in turn, and the next one shows.
const seen = [];
const wants = { ...all, reset: false, opened: false };
for (let i = 0; i < 20; i++) {
  const g = firstGate(wants);
  if (!g) break;
  seen.push(g);
  wants[g] = false;
}
eq(seen, ['welcome', 'hello', 'look', 'notify', 'locate', 'checkin', 'poll', 'lablog', 'location', 'season', 'whatsnew'], 'one after another');
eq(firstGate({ notify: true, look: true }), 'look', 'Pick your look before the notifications card');
eq(firstGate({ locate: true, notify: true }), 'notify', 'notifications before the location card');
eq(firstGate({ locate: true, location: true }), 'locate', 'the first-open location card before the shift’s own');
eq(firstGate({ checkin: true, welcome: true }), 'welcome', 'Welcome before the check-in');
eq(firstGate({ look: true, welcome: true }), 'welcome', 'Welcome before Pick your look');
eq(firstGate({ look: true, checkin: true, whatsnew: true }), 'look', 'Pick your look before the check-in and What’s new');
eq(firstGate({ poll: true, checkin: true }), 'checkin', 'the check-in before a poll');
eq(firstGate({ lablog: true, poll: true }), 'poll', 'a poll before the lab log');
eq(firstGate({ location: true, lablog: true }), 'lablog', 'the lab log before the location card');
eq(firstGate({ season: true, location: true }), 'location', 'the location card before the season card');
eq(firstGate({ whatsnew: true, season: true }), 'season', 'the season card before What’s new');
eq(firstGate({ whatsnew: true, opened: true }), 'opened', 'something you opened stays on top');
eq(firstGate({ whatsnew: false, season: 0, poll: '' }), null, 'falsy wants are ignored');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
