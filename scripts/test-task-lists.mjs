// A task's checklist steps and links (functions/shared/taskLists.js): each
// tap is one change applied to the newest copy, so two people ticking steps
// at the same time keep both ticks (screens audit #13).
// Run: node scripts/test-task-lists.mjs
import { TASK_LISTS, applyListOp } from '../functions/shared/taskLists.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const step = (id, text, done = false) => ({ id, text, done });
const base = [step('a', 'Cut plate'), step('b', 'Drill holes'), step('c', 'Mount')];
const ticks = (list) => list.map((x) => (x.done ? 'x' : '-')).join('');

// ---------- the two-people race ----------
{
  // Both screens show the same list; Maya ticks a, Leonard ticks c.
  const maya = { id: 'a', done: true };
  const leonard = { id: 'c', done: true };
  // The old way: each saved their whole screen; the last save wins.
  const oldWay = base.map((x) => (x.id === 'c' ? { ...x, done: true } : x));
  eq(ticks(oldWay), '--x', 'the old way: Maya\'s tick is lost');
  // Now: each change lands on the newest copy, in whatever order.
  eq(ticks(applyListOp(applyListOp(base, maya), leonard)), 'x-x', 'Maya then Leonard: both ticks stay');
  eq(ticks(applyListOp(applyListOp(base, leonard), maya)), 'x-x', 'Leonard then Maya: both ticks stay');
  // One adds a step while the other ticks one.
  const added = applyListOp(applyListOp(base, { add: step('d', 'Paint') }), maya);
  eq([added.length, ticks(added), added.at(-1).text], [4, 'x---', 'Paint'], 'adding while someone ticks: both kept');
  // One removes a step while the other ticks a different one.
  const removed = applyListOp(applyListOp(base, { removeId: 'b' }), leonard);
  eq([removed.map((x) => x.id), ticks(removed)], [['a', 'c'], '-x'], 'removing while someone ticks: both kept');
  // Ticking a step someone just removed does nothing (it doesn't come back).
  eq(applyListOp(applyListOp(base, { removeId: 'a' }), maya).map((x) => x.id), ['b', 'c'], 'a tick on a removed step doesn\'t bring it back');
}

// ---------- each change ----------
{
  eq(ticks(applyListOp(base, { id: 'b', done: true })), '-x-', 'tick one step');
  const done = applyListOp(base, { id: 'b', done: true });
  eq(ticks(applyListOp(done, { id: 'b', done: false })), '---', 'untick it');
  eq(applyListOp(done, { id: 'b', done: true }), done, 'ticking a ticked step: nothing changes');
  eq(applyListOp(base, { id: 'zz', done: true }), base, 'a step that isn\'t there: nothing changes');
  eq(applyListOp(base, { add: step('a', 'Cut plate') }), base, 'the same step twice (a retried tap): added once');
  eq(applyListOp(base, { add: null }), base, 'nothing to add');
  eq(applyListOp(base, { removeId: 'zz' }), base, 'removing a step that isn\'t there');
  eq(applyListOp(base, {}), base, 'no change at all');
  eq(applyListOp(undefined, { add: step('a', 'First') }).length, 1, 'a task with no checklist yet');
  eq(applyListOp('junk', { id: 'a', done: true }), [], 'a broken list reads as empty');
  eq(base.map((x) => x.done), [false, false, false], 'the list passed in is never changed');
}

// ---------- links ----------
{
  const links = ['https://a.example', 'https://b.example', 'https://a.example'];
  eq(applyListOp(links, { add: 'https://c.example' }).length, 4, 'add a link');
  eq(applyListOp(links, { add: '' }), links, 'an empty link is not added');
  eq(applyListOp(links, { removeValue: 'https://a.example' }), ['https://b.example', 'https://a.example'], 'remove a link: only the first with that address');
  eq(applyListOp(links, { removeValue: 'https://zz.example' }), links, 'remove a link that\'s gone already');
  // Removing while someone else adds: both happen.
  eq(applyListOp(applyListOp(links, { add: 'https://d.example' }), { removeValue: 'https://b.example' }), ['https://a.example', 'https://a.example', 'https://d.example'], 'remove while someone adds: both kept');
}

eq(TASK_LISTS, ['checklist', 'links'], 'only the checklist and links');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
