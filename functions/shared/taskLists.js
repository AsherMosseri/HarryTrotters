// A task's checklist steps and links are lists saved whole on the task. Two
// people ticking steps at the lab at once used to overwrite each other (one
// tick silently came back), because each saved the list as their screen had
// it. Now each tap is one change, applied to the newest copy of the list
// (inside a transaction when online), so the other person's taps stay.
//   { add: item }              add a step ({ id, text, done }) or a link (a string)
//   { id, done }               tick or untick one step
//   { removeId: id }           remove one step
//   { removeValue: value }     remove a link (the first one with that address)
export const TASK_LISTS = ['checklist', 'links'];

export function applyListOp(list, op = {}) {
  const cur = Array.isArray(list) ? list : [];
  if ('add' in op) {
    const x = op.add;
    if (x == null || x === '') return cur;
    // The same step twice (a retried tap) is added once.
    if (typeof x === 'object' && x.id && cur.some((y) => y && y.id === x.id)) return cur;
    return [...cur, x];
  }
  if ('removeId' in op) return cur.some((y) => y && y.id === op.removeId) ? cur.filter((y) => !(y && y.id === op.removeId)) : cur;
  if ('removeValue' in op) {
    const i = cur.indexOf(op.removeValue);
    return i < 0 ? cur : [...cur.slice(0, i), ...cur.slice(i + 1)];
  }
  if ('id' in op) {
    const done = !!op.done;
    return cur.some((y) => y && y.id === op.id && !!y.done !== done) ? cur.map((y) => (y && y.id === op.id ? { ...y, done } : y)) : cur;
  }
  return cur;
}
