// iPads and iPhones fill an empty date or time box in the moment its picker
// opens: today, now, or the nearest day the box allows. Nobody chose that, so
// it must not count (a tap on "Season started" once set it to today, and every
// number turned 0). DayInput asks here; tests: scripts/test-auto-date.mjs.

// The picker fills the box in as it slides open; a person needs longer.
export const AUTO_MS = 900;

// Did the device fill the box in by itself? had: what was in it before;
// since: ms since the box was tapped or got the focus; auto: what it already
// filled in since this opening (it does that once, so another one is
// somebody's);
// today, min, max: the only days it ever fills in.
export function filledIn({ ios, had, value, since, auto = '', today = '', min = '', max = '' }) {
  if (!ios || had || !value || since > AUTO_MS) return false;
  if (auto) return value === auto;
  const day = /^\d{4}-\d\d-\d\d$/.test(value);
  return !day || !today || [today, min, max].includes(value);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const clock = (t) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
// The button that takes that day after all: "Use today", "Use Dec 3", "Use 7:04 PM".
export function autoWords(value, today) {
  if (!value.includes('-')) return `Use ${clock(value)}`;
  const [day, time] = value.split('T');
  if (time) return `Use ${day === today ? '' : `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}, `}${clock(time)}`;
  return day === today ? 'Use today' : `Use ${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
}
