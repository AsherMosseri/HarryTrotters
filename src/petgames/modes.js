// The difficulty or mode picked for each pet game (3.5), remembered on this
// device: { hop: 'hard', rally: 'normal', jam: … }. The choices themselves
// are in functions/shared/petModes.js; the picker is ModePicker.jsx.
import { DEFAULT_MODE, modeOr } from '../../functions/shared/petModes.js';

const KEY = 'pet-games-mode-v1';
function readAll() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
// The mode last picked for a game (Normal at first). allowed: the modes
// this game has (all of them when left out).
export function readMode(game, allowed) {
  const m = modeOr(readAll()[game], DEFAULT_MODE);
  return !allowed || allowed.includes(m) ? m : DEFAULT_MODE;
}
export function saveMode(game, mode) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [game]: mode }));
  } catch {
    /* storage unavailable */
  }
  return mode;
}
