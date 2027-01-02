// A suggestion's drawing goes up after its words do. It's kept in unsent.js
// until it's on the suggestion, so it goes on, and can be tried again, after
// you've left the page and come back.
import { isOnline } from '../../connection.js';
import { tieToPerson } from '../../leaveGuard.js';
import { undoable } from '../../undo.js';
import { dropUnsent, keepUnsent, unsentOne } from './unsent.js';

// Drawings that are up but not on their suggestion yet, and the suggestions
// that went away before theirs was: 'undo' (Undo can still bring it back) or
// 'gone'. No file is left that nothing points to.
const up = new Map();
const left = new Map();
const keyOf = (pin) => `drawing ${pin}`;
let person = 0; // one more each time somebody signs out
tieToPerson({
  words: () => '',
  forget() {
    person++;
    up.clear();
    left.clear();
  },
});

const drop = (pin) => {
  const it = unsentOne(keyOf(pin));
  if (!it) return;
  dropUnsent(it.id);
  URL.revokeObjectURL(it.url);
};
// The suggestion is gone for good: its drawing goes too.
export function letDrawingGo(api, pin) {
  left.set(pin, 'gone');
  const photo = up.get(pin);
  up.delete(pin);
  drop(pin);
  if (photo) api.deleteScoutPhoto(photo);
}
// The suggestions there are now: one that was deleted by somebody else, maybe
// while this page was closed, takes its drawing with it.
export function checkDrawings(api, drawings, pins) {
  for (const d of drawings) {
    if (pins.some((p) => p.id === d.pin)) {
      if (!d.seen) keepUnsent({ ...unsentOne(d.id), seen: true });
    } else if ((d.seen || Date.now() - d.at > 10000) && !left.has(d.pin)) letDrawingGo(api, d.pin);
  }
}
// Deleted, but Undo can still bring it back; and back again (with its drawing,
// if that got up meanwhile).
export const pauseDrawing = (pin) => left.set(pin, 'undo');
export function resumeDrawing(pin) {
  left.delete(pin);
  const photo = up.get(pin);
  if (photo) {
    up.delete(pin);
    drop(pin);
  }
  return photo;
}

export async function sendDrawing(api, uid, pin, blob) {
  const was = unsentOne(keyOf(pin));
  if (was?.state === 'up' || left.get(pin) === 'gone') return;
  const mine = person;
  const it = was || { id: keyOf(pin), pin, uid, kind: 'drawing', at: Date.now(), blob, url: URL.createObjectURL(blob) };
  const put = (state) => keepUnsent({ ...(unsentOne(it.id) || it), state });
  put('up');
  try {
    if (!isOnline()) throw new Error('offline');
    if (!up.has(pin)) {
      const photo = await api.uploadRobotDrawing(blob);
      if (mine !== person) return;
      up.set(pin, photo);
    }
    if (left.get(pin) === 'gone') return letDrawingGo(api, pin);
    if (left.has(pin)) return; // (Undo takes it from here)
    await api.putRobotDrawing(pin, up.get(pin));
    if (mine !== person || left.has(pin)) return;
    up.delete(pin);
    drop(pin);
  } catch (e) {
    if (mine !== person || left.get(pin) === 'gone') return;
    // Somebody else deleted the suggestion meanwhile.
    if (e?.code === 'not-found' && !left.has(pin)) return letDrawingGo(api, pin);
    console.warn('drawing', e);
    put('failed');
    if (!left.has(pin)) undoable({ text: 'The drawing didn’t send. Your words did.', label: 'Try again', undo: () => sendDrawing(api, uid, pin, blob) });
  }
}
