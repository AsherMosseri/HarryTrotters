// A run's points, for the Match log (src/runLog.js) and the weekly recap (recap.js).

const num = (v) => Number(v) || 0;
export const runTotal = (r) => num(r?.auto) + num(r?.teleop) + num(r?.endgame);
// No points entered: Auto, TeleOp and Endgame all blank or 0. Blanks and typed
// 0s are both saved as 0, so the Match log and the pit screen say which
// (scored); a run from before that has no scored and stays blank, unless the
// score is an official one. Someone clearing an official score is still
// clearing it: a save merges, so source stays, and scored is what they did.
export function emptyRun(r) {
  if (runTotal(r) > 0) return false;
  if (typeof r?.scored === 'boolean') return !r.scored;
  return r?.source !== 'official';
}
