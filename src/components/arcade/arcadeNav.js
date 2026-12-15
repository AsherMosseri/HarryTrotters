// Opening a place in the Arcade from anywhere (a share card's button, the
// Market, Pet City): arcadeGo('arcade:play/slots') and Workspace opens it
// (functions/shared/arcadeHome.js arcadeRoute has the places).
const listeners = new Set();
export const arcadeGo = (target) => listeners.forEach((fn) => fn(target));
export function onArcadeGo(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
