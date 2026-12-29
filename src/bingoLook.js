// How 4.0 draws lab bingo. The squares, what fills them and what they pay are
// in functions/shared/bingo.js and don't change here.
import { teamDaysInWeek } from '../functions/shared/school.js';

// One icon for each square (shell/icons.jsx).
export const BINGO_ICONS = {
  shift: 'clock',
  log: 'lablog',
  forward: 'right',
  with: 'team',
  photo: 'camera',
  guess: 'target',
  days3: 'shifts',
  hours5: 'timer',
  long: 'history',
  logs3: 'text',
  finished: 'tasks',
  fixed: 'wrench',
  helped: 'hand',
  tested: 'robot',
  cleanup: 'sparkle',
  voice: 'mic',
  newpal: 'person',
  run: 'play',
  planned: 'flag',
  hours10: 'flame',
  days4: 'grid',
  finished2: 'trophy',
  outreach: 'outreach',
  daily: 'bulb',
};

// Is the bingo tile on Today this week? A week with no team days (a break) has
// no card, since most squares can't be done from home, unless this person
// came in anyway and filled one. (The server still counts and pays the same.)
export const bingoShows = (card, week) => teamDaysInWeek(week) > 0 || (card?.week === week && card.filled > 0);
