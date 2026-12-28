// 4.0's first-open flow (src/firstOpen.js): who is in it, which steps apply,
// "Step N of M" counting only the real steps, each step once, "Not now"
// counting as done, skipped steps never turning up later, and nothing
// without 4.0. With the queue (gateQueue.js): one card at a time, in order,
// and a check-in, poll or lab log still where it always was.
// Run: node scripts/test-first-open.mjs
import { readFileSync } from 'node:fs';
import * as F from '../src/firstOpen.js';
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

eq(F.FLOW, ['hello', 'look', 'notify', 'locate', 'tour'], 'the order');

// ---- who is in it ----
eq(F.inFlow({ four: true, rec: null, newHere: true, upgrading: false }), true, 'new on this device, with 4.0');
eq(F.inFlow({ four: true, rec: {}, newHere: false, upgrading: true }), true, 'upgrading to 4.0');
eq(F.inFlow({ four: true, rec: {}, newHere: false, upgrading: false }), false, 'someone already on 4.0: no flow');
eq(F.inFlow({ four: true, rec: { hello: 1 }, newHere: false, upgrading: false }), true, 'partway in (closed the app mid-flow): it goes on');
eq(F.inFlow({ four: true, rec: { hello: 1, done: 2 }, newHere: true, upgrading: true }), false, 'finished: never again on this device');
eq(F.inFlow({ four: false, rec: null, newHere: true, upgrading: true }), false, 'without 4.0: no flow at all');
eq(F.inFlow({ four: true, preview: true, rec: null, newHere: true, upgrading: true }), false, 'Asher previewing someone: no flow');
eq(F.inFlow({ four: true, rec: 'junk', newHere: false, upgrading: true }), true, 'a broken record is treated as empty');

// ---- which steps apply ----
const base = { flow: true, rec: {}, newHere: false, upgrading: true, lookDue: true, push: 'off', locOn: true, locPerm: 'prompt', offer: true };
eq(F.flowDue(base), { hello: true, look: true, notify: true, locate: true, tour: true }, 'everything applies');
eq(F.flowDue({ ...base, flow: false }), { hello: false, look: false, notify: false, locate: false, tour: false }, 'not in the flow: nothing');
eq(F.flowDue({ ...base, push: 'on' }).notify, false, 'notifications already on: no notifications step');
eq(F.flowDue({ ...base, push: 'blocked' }).notify, false, 'notifications blocked: no step (it can’t ask)');
eq(F.flowDue({ ...base, push: 'unsupported' }).notify, false, 'a device that can’t do them: no step');
eq(F.flowDue({ ...base, push: 'demo' }).notify, true, 'the demo shows the card (and asks nothing)');
eq(F.flowDue({ ...base, locOn: false }).locate, false, 'location check off: no location step');
eq(F.flowDue({ ...base, locPerm: 'granted' }).locate, false, 'location already allowed: no step');
eq(F.flowDue({ ...base, locPerm: 'denied' }).locate, false, 'location blocked: no step');
eq(F.flowDue({ ...base, locPerm: undefined }).locate, false, 'not known yet: not counted');
eq(F.flowDue({ ...base, offer: false }).tour, false, 'no tour stops: no tour step');
eq(F.flowDue({ ...base, lookDue: false }).look, false, 'out of season (or already picked): no look step');
eq(F.flowDue({ ...base, upgrading: false, newHere: true }).hello, true, 'new: Welcome is step 1');
eq(F.flowDue({ ...base, rec: { hello: 1 } }).hello, false, 'upgrading, 4.0 is here already shown: not again');
eq(F.flowDue({ ...base, rec: { hello: 1, notify: 2, locate: 3, tour: 4 } }), { hello: false, look: true, notify: false, locate: false, tour: false }, 'answered steps don’t come back');

// ---- waiting before step 1 ----
eq(F.flowReady({ flow: true, settingsIn: false, locOn: false }), false, 'waits for settings');
eq(F.flowReady({ flow: true, settingsIn: true, locOn: true, locPerm: undefined }), false, 'waits to know about location');
eq(F.flowReady({ flow: true, settingsIn: true, locOn: true, locPerm: 'prompt' }), true, 'then goes');
eq(F.flowReady({ flow: true, settingsIn: true, locOn: false }), true, 'no location check: goes');
eq(F.flowReady({ flow: false }), true, 'not in the flow: never holds anything up');

// ---- the count ----
const all = F.flowDue(base);
eq(F.stepOf(F.flowPlan(all), 'hello'), { n: 1, of: 5, text: 'Step 1 of 5' }, 'Step 1 of 5');
eq(F.stepOf(F.flowPlan(F.flowDue({ ...base, push: 'on', locOn: false })), 'look'), { n: 2, of: 3, text: 'Step 2 of 3' }, 'skipped steps aren’t counted');
eq(F.stepOf(F.flowPlan(F.flowDue({ ...base, push: 'on', locOn: false })), 'tour'), { n: 3, of: 3, text: 'Step 3 of 3' }, 'the tour is the last step');
eq(F.stepOf(F.flowPlan(F.flowDue({ ...base, lookDue: false, push: 'on', locOn: false, offer: false })), 'hello'), { n: 1, of: 1, text: 'Step 1 of 1' }, 'only one step');
eq(F.stepOf(['hello'], 'look'), null, 'a step not in the plan has no label');
// Going through it: a step answered stays counted (shown), so the numbers hold.
{
  let rec = {};
  let lookDue = true;
  const shown = new Set();
  const seen = [];
  for (let i = 0; i < 10; i++) {
    const due = F.flowDue({ ...base, rec, lookDue, upgrading: true });
    const id = F.FLOW.find((x) => due[x]);
    if (!id) break;
    shown.add(id);
    seen.push(F.stepOf(F.flowPlan(due, shown), id).text);
    if (id === 'look') lookDue = false;
    else rec = F.markDone(rec, id, 100 + i);
  }
  eq(seen, ['Step 1 of 5', 'Step 2 of 5', 'Step 3 of 5', 'Step 4 of 5', 'Step 5 of 5'], 'the count holds all the way through');
  eq(!!rec.done, true, 'the tour ends it');
  eq(F.inFlow({ four: true, rec, newHere: false, upgrading: true }), false, 'and then it’s over');
}

// ---- once each ----
const after = F.markDone({}, 'locate', 7);
eq([after.hello, after.look, after.notify, after.locate, after.tour, after.done], [7, 7, 7, 7, undefined, undefined], 'answering a step marks the ones before it too');
eq(F.markDone({ hello: 1 }, 'notify', 9).hello, 1, 'an earlier time stays');
eq(F.flowDue({ ...base, rec: F.markDone({}, 'hello', 1), push: 'off' }).notify, true, 'a later step still shows');
// A skipped step (notifications were on) never turns up on its own later.
{
  let rec = F.markDone({}, 'hello', 1);
  rec = F.markDone(rec, 'locate', 2); // notify was skipped (push on); locate answered
  eq(F.flowDue({ ...base, rec, push: 'off' }).notify, false, 'turned off later: no surprise notifications card');
}
eq(F.flowOver({ flow: true, rec: { hello: 1 }, due: { hello: false, look: false, notify: false, locate: false, tour: false } }), true, 'nothing left: over');
eq(F.flowOver({ flow: true, rec: {}, due: { hello: false } }), false, 'not started: not over');
eq(F.flowOver({ flow: true, rec: { hello: 1 }, due: { tour: true } }), false, 'a step left: not over');

// ---- with the queue ----
eq(GATES.indexOf('welcome') < GATES.indexOf('hello') && GATES.indexOf('hello') < GATES.indexOf('look'), true, 'Welcome / 4.0 is here first, then Pick your look');
eq(GATES.indexOf('look') < GATES.indexOf('notify') && GATES.indexOf('notify') < GATES.indexOf('locate'), true, 'then notifications, then location');
eq(GATES.indexOf('locate') < GATES.indexOf('checkin'), true, 'the flow’s cards come before the check-in…');
eq(['checkin', 'poll', 'lablog', 'location', 'season'].every((g) => GATES.indexOf(g) < GATES.indexOf('whatsnew')), true, '…and the tour offer is still last');
eq(firstGate({ checkin: true, notify: true }), 'notify', 'one at a time: the flow’s card, then the check-in');
eq(firstGate({ checkin: true, whatsnew: true }), 'checkin', 'a check-in before the tour, where it always was');
eq(firstGate({ hello: true, welcome: true }), 'welcome', 'never both Welcome and 4.0 is here');

// "Not now" to the location question: not again for that shift, or for the
// next one when none was on.
eq(F.locQuiet(null, 's1').quiet, false, 'never said Not now: asked');
eq(F.locQuiet(F.locLater('s1'), 's1'), { quiet: true, saved: 's1' }, 'said it during this shift: not again, after opening the app again too');
eq(F.locQuiet(F.locLater('s1'), 's2').quiet, false, 'the next shift: asked');
eq(F.locQuiet(F.locLater(''), 's1'), { quiet: true, saved: 's1' }, 'said it in the first open, with no shift on: the first shift after isn’t asked');
eq(F.locQuiet(F.locQuiet(F.locLater(''), 's1').saved, 's2').quiet, false, '…and the one after that is');
eq(F.locQuiet(F.locLater(''), ''), { quiet: false, saved: 'next' }, 'no shift: nothing is used up');

// Pick your look waits until the flow is ready too: it used to flash up before
// step 1, while the location question was still being worked out.
const ws = readFileSync(new URL('../src/components/Workspace.jsx', import.meta.url), 'utf8');
eq(/^\s*look: lookDue && ready,$/m.test(ws), true, 'the look step never comes before step 1');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
