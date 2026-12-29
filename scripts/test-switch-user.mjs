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
{
  const r = run({ saveNow: async () => { throw new Error('no'); }, leave: async () => { throw new Error('no'); } });
  eq(await r.done, false, 'a sign out that fails doesn’t look like one that worked');
  eq(r.seen, ['busy', 'failed'], 'and it says so');
  await sleep(60);
  ok(!r.seen.includes('slow'), 'and nothing changes after that');
}
done();
