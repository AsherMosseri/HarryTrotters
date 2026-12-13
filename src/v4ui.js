// 4.0's screen rules that are plain decisions (no React), so the gate tests
// (scripts/test-v4-gate.mjs) can check that people without 4.0 see no change.

// The header (4.0): title, shift timer, bell and avatar on every page; the
// coin pill only on Today and Market (and in the You sheet). Before 4.0 the
// coin pill is on every page, as it was.
export const COIN_PAGES = ['today', 'market'];
export const coinPillOn = ({ four = false, view = '' } = {}) => !four || COIN_PAGES.includes(view);

// The Tasks tab row (4.0): words only, Milestones when its tab is on.
export const tasksTabs = ({ milestones = true } = {}) => [
  ['mine', 'Mine'],
  ['team', 'Team'],
  ['board', 'Board'],
  ...(milestones ? [['milestones', 'Milestones']] : []),
];
