// The way back to Pet City from the page a door led to (src/cityNav.js): the
// Back button and the phone's own back (one step in the browser's history),
// and the pets' photos loading once per app run (src/petPics.js).
// Run: node scripts/test-city-trip.mjs
import { cityTrips, tripTo } from '../src/cityNav.js';
import { createPics } from '../src/petPics.js';

let passes = 0;
let failures = 0;
const eq = (got, want, msg) => {
  if (JSON.stringify(got) === JSON.stringify(want)) passes++;
  else {
    failures++;
    console.log('FAIL', msg, '\n  got ', JSON.stringify(got), '\n  want', JSON.stringify(want));
  }
};

// ---------- where a door leads ----------
eq(tripTo('arcade', { arcade: true }), 'arcade', 'the Arcade door: the Arcade page');
eq(tripTo('chat', { arcade: true }), 'arcade', 'the chat door with the Arcade on: the Arcade (its Lounge)');
eq(tripTo('chat', { arcade: false }), 'chat', 'the chat door without it: #arcade in Chat');
eq(tripTo('lab', {}), 'shifts', 'the lab: Shifts');
eq(tripTo('adopt', {}), 'market', 'adopting: the Market');

// ---------- there and back ----------
// The browser's history, as far as this needs it: back() lands a moment later.
function fakeHistory() {
  const list = [null];
  let at = 0;
  let onPop = () => {};
  const h = {
    get state() {
      return list[at];
    },
    pushState(s) {
      list.length = at + 1;
      list.push(s);
      at++;
    },
    back() {
      h.queued = (h.queued || 0) + 1;
    },
    settle() {
      while (h.queued) {
        h.queued--;
        if (at > 0) at--;
        onPop();
      }
    },
    size: () => list.length,
    at: () => at,
    listen: (fn) => (onPop = fn),
  };
  return h;
}
const TRIP = { view: 'market', full: true, top: 240, to: 'shifts' };
const setup = () => {
  const h = fakeHistory();
  const t = cityTrips(h);
  const came = [];
  h.listen(() => {
    const b = t.popped();
    if (b) came.push(b);
  });
  return { h, t, came };
};
{
  const { h, t, came } = setup();
  t.leave(TRIP);
  eq([h.at(), t.current()], [1, TRIP], 'leaving adds one step to go back over');
  eq(t.seen('shifts'), false, 'on the page the door led to: the way back stays');
  h.back();
  h.settle();
  eq([came, t.current(), h.at()], [[TRIP], null, 0], "the phone's back returns to the city");
  h.back();
  h.settle();
  eq(came.length, 1, 'and only once');
}
{
  const { h, t, came } = setup();
  t.leave(TRIP);
  eq(t.back(), TRIP, 'the Back button gives the way back');
  h.settle();
  eq([came, h.at(), t.current()], [[], 0, null], 'and takes its step out of the history, without coming back twice');
}
{
  const { h, t, came } = setup();
  t.leave(TRIP);
  eq(t.seen('today'), true, 'went somewhere else from there: the trip is over');
  h.settle();
  eq([came, h.at(), t.current()], [[], 0, null], "and the phone's back is as it was before");
  eq(t.seen('chat'), false, 'nothing left to end');
}
{
  const { h, t, came } = setup();
  for (let i = 0; i < 5; i++) {
    t.leave(TRIP);
    t.back();
    h.settle();
  }
  eq([h.at(), came.length], [0, 0], 'five trips leave nothing behind');
  // The app was loaded again on the page the door led to: its step is still there.
  t.leave(TRIP);
  const again = cityTrips(h);
  again.leave({ ...TRIP, top: 0 });
  eq(h.at(), 1, 'a step left from before is used again, not added to');
}
{
  // Back tapped and a door taken again before the browser had moved.
  const { h, t, came } = setup();
  t.leave(TRIP);
  t.back();
  t.leave({ ...TRIP, to: 'arcade' });
  h.settle();
  eq([came, t.current()?.to], [[], 'arcade'], "a late step back doesn't end the new trip");
}

// ---------- the pets' photos ----------
// A stand-in for Image: counts what's asked for; loads and fails on demand.
function fakeLoader() {
  const made = [];
  return {
    made,
    make: (url, done) => {
      const img = { url, done };
      made.push(img);
      return img;
    },
  };
}
{
  const l = fakeLoader();
  const pics = createPics(l.make);
  const told = [];
  const stop = pics.watch('a.png', () => told.push(pics.state('a.png')));
  eq([pics.state('a.png'), l.made.length], ['wait', 1], 'not here yet: the plain pet');
  pics.watch('a.png', () => {});
  eq(l.made.length, 1, 'two pets with the same photo ask once');
  l.made[0].done(true);
  eq([pics.state('a.png'), told], ['ready', ['ready']], 'here: the photo');
  stop();
  pics.watch('a.png', () => {});
  eq([l.made.length, pics.state('a.png')], [1, 'ready'], 'opened again: the same picture, at once');
}
{
  const l = fakeLoader();
  let online = true;
  let clock = 0;
  const pics = createPics(l.make, () => online, () => clock);
  pics.watch('b.png', () => {});
  l.made[0].done(false);
  pics.watch('b.png', () => {});
  pics.retry();
  eq([pics.state('b.png'), l.made.length], ['bad', 1], 'a picture that fails keeps the plain pet, and isn’t asked for over and over');
  // Asked for with no connection: that says nothing about the picture.
  online = false;
  const told = [];
  pics.watch('c.png', () => told.push(pics.state('c.png')));
  l.made[1].done(false);
  eq(pics.state('c.png'), 'bad', 'offline: the plain pet');
  online = true;
  pics.retry();
  eq([l.made.length, pics.state('b.png')], [3, 'bad'], 'back online: only that one is asked for again');
  l.made[2].done(true);
  eq([pics.state('c.png'), told.at(-1)], ['ready', 'ready'], 'and the photo comes in');
  // A pet with the failed one shows up again a while later: one more try.
  clock = 61000;
  pics.watch('b.png', () => {});
  eq([pics.state('b.png'), l.made.length], ['wait', 4], 'over a minute later, a pet with it opens again: one more try');
  pics.watch('b.png', () => {});
  l.made[3].done(true);
  eq([pics.state('b.png'), l.made.length], ['ready', 4], 'and it comes in, asked for once');
}
eq(createPics(() => ({})).state(''), 'bad', 'no picture at all: the plain pet');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
