// 4.0's New feedback fills in the area from the page it was opened over, so
// most people never open the list of 28. Pages that aren't about one thing
// (Today, Roster, Checklists) leave it empty.
export const VIEW_AREAS = {
  board: 'Tasks',
  table: 'Tasks',
  milestones: 'Milestones',
  shifts: 'Shifts and lab log',
  lablog: 'Shifts and lab log',
  chat: 'Chat',
  robot: 'Robot',
  parts: 'Parts',
  wishlist: 'Parts',
  resources: 'Resources',
  learn: 'Learn',
  scout: 'Scout',
  runs: 'Match log',
  judging: 'Judging',
  outreach: 'Outreach',
  arcade: 'Games',
  market: 'Market',
};
export const guessArea = (view) => (Object.hasOwn(VIEW_AREAS, view) ? [VIEW_AREAS[view]] : []);
