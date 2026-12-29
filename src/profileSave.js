import { DISPLAY_MAX } from '../functions/shared/displayNames.js';

// Edit profile has one Save (4.0). What it does with the display name typed
// there: nothing (null), set it, clear it, or { tooLong: how many over }. Each
// real change uses up one of the day's few, so saving anything else must never
// send the name along. typed: null while the box hasn't been touched.
export function nameChange(typed, had) {
  if (typed === null) return null;
  const display = typed.trim();
  if (display === (had || '')) return null;
  if (!display) return { action: 'clear' };
  const over = Array.from(display).length - DISPLAY_MAX;
  return over > 0 ? { tooLong: over } : { action: 'set', display };
}

// Profile colors as they're saved. A save that merges keeps any key left out
// (data/merge.js), so no middle color says so by name: left out, the old one
// came right back.
export const themeToSave = (theme) => (theme ? { ...theme, m: theme.m || '' } : null);
