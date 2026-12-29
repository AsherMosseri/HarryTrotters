// Switch user on slow or no Wi-Fi (src/switchUser.js): it says it's working
// from the first moment, says so when it's slow, can be hurried past the
// waits, and says when it didn't work.
import { checks } from './assert.mjs';
import { switchUser } from '../src/switchUser.js';

const { eq, ok, done } = checks();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const never = () => new Promise(() => {});
const run = (opts) => {
  const seen = [];
  const s = switchUser({ slowAfter: 40, saveWait: 20, onState: (x) => seen.push(x), ...opts });
  return { ...s, seen };
};

{
  let left = 0;
  const r = run({ saveNow: async () => {}, leave: async () => void left++ });
  eq(r.seen, ['busy'], 'it says it’s working before anything has come back');
  eq(await r.done, true, 'signed out');
  eq(left, 1, 'signed out once');
  await sleep(60);
  eq(r.seen, ['busy'], 'a quick one never says it’s slow');
}
{
  // The save never comes back: it isn't waited for past saveWait.
  let left = 0;
  const r = run({ saveNow: never, leave: async () => void left++ });
  eq(await Promise.race([r.done, sleep(200)]), true, 'a save that hangs doesn’t hold it up');
  eq(left, 1, 'and it still signs out');
}
{
  // Offline: the server never answers. "Switch now" stops waiting for it.
  const r = run({ saveNow: async () => {}, leave: ({ hurry }) => Promise.race([never(), hurry]) });
  await sleep(90);
  eq(r.seen, ['busy', 'slow'], 'after a while it says it’s slow');
  eq(await Promise.race([r.done, sleep(20).then(() => 'waiting')]), 'waiting', 'it waits until told not to');
  r.hurry();
  eq(await Promise.race([r.done, sleep(100)]), true, 'Switch now signs out without the wait');
}
// Changes that haven't reached the server are lost once this device signs out
// (it gets a fresh account), so it waits for them, and says so.
const line = (n) => {
  const subs = new Set();
  return { pending: () => n, onPending: (f) => (subs.add(f), () => subs.delete(f)), set(x) { n = x; subs.forEach((f) => f()); }, subs };
};
{
  let left = 0;
  const q = line(2);
  const r = run({ saveNow: async () => {}, leave: async () => void left++, ...q });
  await sleep(100);
  eq(r.seen, ['busy', 'unsent'], 'with changes still sending, it says that instead of only slow');
  eq(left, 0, 'and it doesn’t sign out on its own');
  q.set(1);
  await sleep(10);
  eq(left, 0, 'nor with one still to go');
  q.set(0);
  eq(await Promise.race([r.done, sleep(50).then(() => 'waiting')]), true, 'once they’re all sent it signs out by itself');
  eq(left, 1, 'once');
  eq(r.seen, ['busy', 'unsent', 'slow'], 'and stops saying there are changes to lose');
  eq(q.subs.size, 0, 'and stops listening');
}
{
  let left = 0;
  const r = run({ saveNow: async () => {}, leave: async () => void left++, ...line(1) });
  await sleep(60);
  r.cancel();
  eq(await Promise.race([r.done, sleep(50).then(() => 'waiting')]), false, 'Stay signed in stops it');
  eq(left, 0, 'before anything was undone');
  eq(r.seen, ['busy', 'unsent', null], 'and the pop-up goes');
}
{
  let left = 0;
  const r = run({ saveNow: async () => {}, leave: async () => void left++, ...line(1) });
  await sleep(60);
  r.hurry();
  eq(await Promise.race([r.done, sleep(50).then(() => 'waiting')]), true, 'Switch anyway goes, when they say so');
  eq(left, 1, 'signed out');
  eq(r.seen, ['busy', 'unsent', 'going'], 'and never says those changes were saved');
}
{
  const r = run({ saveNow: async () => {}, leave: async () => {}, slowAfter: 500, offline: () => true, ...line(3) });
  await sleep(20);
  eq(r.seen, ['busy', 'unsent'], 'offline it says so at once');
  r.cancel();
  await r.done;
}
{
  // A quick one, with a change that goes through while it works.
  const q = line(1);
  const r = run({ saveNow: async () => {}, leave: async () => {}, ...q });
  setTimeout(() => q.set(0), 15);
  eq(await r.done, true, 'signed out');
  eq(r.seen, ['busy'], 'with nothing more to say');
}
{
  const r = run({ saveNow: async () => { throw new Error('no'); }, leave: async () => { throw new Error('no'); } });
  eq(await r.done, false, 'a sign out that fails doesn’t look like one that worked');
  eq(r.seen, ['busy', 'failed'], 'and it says so');
  await sleep(60);
  ok(!r.seen.includes('slow'), 'and nothing changes after that');
}
done();
