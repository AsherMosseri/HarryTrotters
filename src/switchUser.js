// Switch user: what's waiting to be saved goes first, then this device signs
// out. On slow Wi-Fi that takes several seconds, so this says how it's going.
// Signing out gives the device a fresh account, and a change the server hasn't
// taken yet can never be sent from it (not even once the same person is back
// in): so it doesn't sign out by itself while one is waiting, and nothing is
// undone until then, so they can still stay.
//   onState('busy')    from the first moment
//   onState('unsent')  changes are still waiting to send (at once when offline)
//   onState('slow')    after slowAfter ms with nothing left to lose
//   onState('going')   they said to go now
//   onState('failed')  it didn't sign out
//   onState(null)      they'd rather stay signed in
// saveNow isn't waited for past saveWait. pending(): how many changes are
// waiting; onPending(f): told when that changes. leave({ hurry }): hurry
// resolves when they'd rather not wait. offline(): no connection right now.
// Returns { done: Promise<signed out?>, hurry(), cancel() }.
export function switchUser({
  saveNow,
  leave,
  onState,
  pending = () => 0,
  onPending = () => () => {},
  offline = () => false,
  slowAfter = 3000,
  saveWait = 2000,
}) {
  let hurry;
  let cancel;
  const hurried = new Promise((r) => (hurry = r));
  const canceled = new Promise((r) => (cancel = r)).then(() => 'stay');
  let sending = true; // until there's nothing left to lose, or they said to go
  let late = false;
  let told = false; // they said to go
  let state = null;
  const say = (s) => {
    if (s === state) return;
    state = s;
    onState(s);
  };
  const tell = () => {
    if (told) return;
    if (sending && pending() > 0 && (late || offline())) say('unsent');
    else if (late) say('slow');
  };
  say('busy');
  const slow = setTimeout(() => {
    late = true;
    tell();
  }, slowAfter);
  let stop = () => {};
  const allSent = () =>
    new Promise((r) => {
      const look = () => (pending() > 0 ? tell() : r());
      stop = onPending(look);
      look();
    });
  const go = async () => {
    try {
      const saved = Promise.race([Promise.resolve(saveNow()).catch(() => {}), new Promise((r) => setTimeout(r, saveWait))]);
      if ((await Promise.race([saved.then(allSent), hurried, canceled])) === 'stay') {
        say(null);
        return false;
      }
      sending = false;
      stop();
      if (state === 'unsent') say(late ? 'slow' : 'busy');
      await leave({ hurry: hurried });
      return true;
    } catch {
      say('failed');
      return false;
    } finally {
      stop();
      clearTimeout(slow);
    }
  };
  return {
    done: go(),
    hurry() {
      told = true;
      say('going');
      hurry();
    },
    cancel: () => cancel(),
  };
}
