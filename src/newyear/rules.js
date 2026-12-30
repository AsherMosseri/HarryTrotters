// New Year's: when it plays. On January 1 by the team's clock, for everyone,
// once for each person on each device: right at midnight where the app is open,
// otherwise the first time it's opened that day. No React here, so the test
// (scripts/test-new-year.mjs) runs it in node; useNewYear.jsx does the playing.
import { teamDay, teamMidnight } from '../../functions/shared/coins.js';

// The year that starts today, or 0 on any other day. (Not before 2027: that's
// a device that lost its clock.)
const FIRST = 2027;
export const newYearOn = (now) => {
  const day = teamDay(now);
  const year = Number(day.slice(0, 4));
  return day.endsWith('-01-01') && year >= FIRST ? year : 0;
};
// How long until it's New Year's Day, or until that day is over.
export function untilTurn(now) {
  const year = Number(teamDay(now).slice(0, 4));
  return (teamDay(now).endsWith('-01-01') ? teamMidnight(`${year}-01-02`) : teamMidnight(`${year + 1}-01-01`)) - now;
}
// Does it still have to play here? seen: the last year this person closed it in
// on this device. known: what they've seen of the app is in, so a brand new
// person gets the welcome first.
export const newYearDue = ({ year, seen = 0, known, preview = false }) => !!year && known && !preview && seen < year;
