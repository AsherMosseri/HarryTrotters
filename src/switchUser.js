// Switch user: what's waiting to be saved goes first, then this device signs
// out. On slow Wi-Fi that takes several seconds (each part waits for the server a
// while), so this says how it's going and lets the person stop waiting.
//   onState('busy')    from the first moment
//   onState('slow')    after slowAfter ms with no answer
//   onState('failed')  it didn't sign out
// saveNow isn't waited for past saveWait (what it saves is still on this
// device). leave({ hurry }): hurry resolves when they'd rather not wait.
// Returns { done: Promise<signed out?>, hurry() }.
export function switchUser({ saveNow, leave, onState, slowAfter = 3000, saveWait = 2000 }) {
  let hurry;
  const hurried = new Promise((r) => (hurry = r));
  onState('busy');
  const slow = setTimeout(() => onState('slow'), slowAfter);
  const go = async () => {
    try {
      await Promise.race([Promise.resolve(saveNow()).catch(() => {}), hurried, new Promise((r) => setTimeout(r, saveWait))]);
      await leave({ hurry: hurried });
      return true;
    } catch {
      onState('failed');
      return false;
    } finally {
      clearTimeout(slow);
    }
  };
  return { done: go(), hurry: () => hurry() };
}
