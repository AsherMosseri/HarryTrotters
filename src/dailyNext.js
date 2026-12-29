// When Trotbot's next daily question comes: 7:07 AM on the next school day
// (functions/learn.js postDailyQuestion, the same school calendar), so Learn
// can say so during a break instead of showing a card with nothing behind it.
import { teamDay, teamMidnight } from '../functions/shared/coins.js';
import { isSchoolDay } from '../functions/shared/school.js';
import { addDay } from '../functions/shared/streaks.js';

const POSTS_AT = (7 * 60 + 7) * 60000;
const LOOK_DAYS = 120; // past the longest summer

// { day: 'YYYY-MM-DD', away }: away when it's more than a weekend off. null
// when no school day is known yet (next year's calendar isn't in).
export function nextDaily(now = Date.now()) {
  const today = teamDay(now);
  for (let i = 0; i < LOOK_DAYS; i++) {
    const day = addDay(today, i);
    if (!isSchoolDay(day) || (i === 0 && now >= teamMidnight(day) + POSTS_AT)) continue;
    return { day, away: i > 3 };
  }
  return null;
}
