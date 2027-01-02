// A page with something on it that isn't saved (parts moved around on the
// Robot page) can ask before you leave it for another page. It says so while
// that's true; Workspace.jsx setView looks here on the way out.
let guard = null; // { page, ask }

// page: the page's id. ask(go): ask, and call go() if leaving is fine.
export function guardPage(page, ask) {
  const mine = { page, ask };
  guard = mine;
  return () => {
    if (guard === mine) guard = null;
  };
}
// The same for closing or reloading the app: the browser asks, and
// UpdateGate.jsx waits with its own reload.
let holds = 0;
const warn = (e) => e.preventDefault();
export function holdReload() {
  let on = true;
  if (!holds++) window.addEventListener('beforeunload', warn);
  return () => {
    if (!on) return;
    on = false;
    if (!--holds) window.removeEventListener('beforeunload', warn);
  };
}
// What would be lost if this person signed out. words(): one sentence, or ''
// for nothing. forget(): they're out, so the next person never sees it.
const ties = new Set();
export const tieToPerson = (x) => (ties.add(x), () => ties.delete(x));
export const lostOnLeave = () => [...ties].map((x) => x.words()).filter(Boolean).join(' ');
export const signedOut = () => ties.forEach((x) => x.forget());
export const guarded = () => !!guard || holds > 0;
// True when leaving waits for an answer (go runs later, or never).
export function heldBack(to, go) {
  if (!guard || to === guard.page) return false;
  guard.ask(go);
  return true;
}
