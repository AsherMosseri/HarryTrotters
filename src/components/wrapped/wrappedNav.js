// Opening Season Wrapped from anywhere (the card shared in chat, Trotbot's
// post): wrappedGo() and Workspace opens your story, if it's open.
const listeners = new Set();
export const wrappedGo = () => listeners.forEach((fn) => fn());
export function onWrappedGo(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
