// Undo for one-tap changes. Anything in the app can call
//   undoable({ text: 'Muted #parts', undo: () => ... })
// and the toast at the bottom shows the text with an Undo button for 8 seconds.
// `gone` (optional) runs once the toast goes away without Undo being tapped:
// a toast that times out, is tapped away, or is replaced by the next one. If the
// app closes first, `gone` never runs, so it must only finish something that is
// safe to leave half-done (like deleting a file that nothing points to any more).
//
// It stays up when you go to another page (toast.js), unless stays is false.
//
// Never use this for anything that pays or takes coins: those keep a confirm.
// Workspace.jsx sets the sink (its toast); with no sink the change just stays.

let sink = null;

export function setUndoSink(fn) {
  sink = fn;
  return () => {
    if (sink === fn) sink = null;
  };
}

export function undoable({ text, undo, gone, label = 'Undo', stays = true }) {
  if (!sink) {
    gone?.();
    return;
  }
  sink({ text, action: { label, run: undo }, gone, stays });
}
