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
// True when leaving waits for an answer (go runs later, or never).
export function heldBack(to, go) {
  if (!guard || to === guard.page) return false;
  guard.ask(go);
  return true;
}
