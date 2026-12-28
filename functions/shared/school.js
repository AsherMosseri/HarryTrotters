// School days, from American Heritage School's calendars: 2026-27 (as of
// 12-10-25) and 2027-28. The app and the server read this same file, so
// every rule that counts days or weeks against someone (streaks, overdue
// tasks, the weekly recap, lab log weeks, reminders, bingo, pets, the
// Monday plan, the "every school day" lab check-in) agrees on which days
// count. Days are the team's days (America/New_York), as 'YYYY-MM-DD'.
//
// Weekends, holidays, breaks and summer (the time between two school years)
// are days off. Days off for only some grades (PSAT/SAT days) count as days
// off here, so nobody is counted absent on a day they had no school.
// Early-dismissal and exam days are school days, but exam weeks don't count
// against anyone (EXAM_WEEKS below).
//
// Team management can change a day for the team (settings/team.teamDays,
// setTeamDays below): `meet` days are days off the team meets anyway, `off`
// days are school days the team doesn't. Rules that count against someone
// treat these so they can only help:
//   isTeamDay  the team meets: a school day not marked off (nor in an exam
//              week), or a meet day.
//              Overdue tasks, reminders, the recap, the Monday plan, lab log
//              weeks and bingo go by this.
//   canBreak   missing it can break a streak (or count as a day away): a
//              school day not marked off, nor in an exam week. A meet day off
//              school never can.
//   canAdd     being at the lab on it adds to the daily streak: a school
//              day (marked off, in an exam week or not, so nothing that counted before stops
//              counting) or a meet day. From Dec 28 2026 any day with a shift
//              adds too (shared/streaks.js dayAdds).

const range = (from, to) => {
  const out = [];
  for (let d = new Date(`${from}T12:00:00Z`); d <= new Date(`${to}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
};

// One entry per school year, oldest first. off: days with no school for
// anyone; someGrades: days off for some grades only (counted as off); early:
// early dismissals (still school days, kept here so the list reads like the
// school's calendar).
//
// Add each new school year here BEFORE THE LAST DAY OF THE YEAR BEFORE IT
// (2028-29 before Jun 2 2028). After the last year listed, plain weekdays
// count, so the summer after it counts as school until the next year is
// added; adding it later would turn summer days already past into days off,
// which moves where someone's streak started, and a streak milestone is paid
// once per start. npm test fails from 60 days before that deadline as a
// reminder. Before the first year listed plain weekdays decide too (see
// afterYears and weekCanBreak below). Never edit a year whose days have begun.
export const SCHOOL_YEARS = [
  {
    name: '2026-27',
    first: '2026-08-26',
    last: '2027-06-04',
    off: [
      '2026-09-07', // Labor Day
      '2026-09-21', // Yom Kippur
      '2026-10-23', // PD day
      '2026-10-30', // Conference day #1
      ...range('2026-11-25', '2026-11-27'), // Thanksgiving
      ...range('2026-12-21', '2027-01-01'), // Winter break
      '2027-01-15', // Conference day #2
      '2027-01-18', // MLK Day
      '2027-02-12', // PD day
      '2027-02-15', // Presidents' Day
      ...range('2027-03-22', '2027-03-29'), // Spring break
      '2027-05-31', // Memorial Day
    ],
    someGrades: [
      '2026-10-22', // PSAT (grades 9-11 test; no school for the rest)
      '2027-03-03', // PSAT/SAT
    ],
    early: [],
  },
  {
    name: '2027-28',
    first: '2027-08-25',
    last: '2028-06-02',
    off: [
      '2027-09-06', // Labor Day
      '2027-10-11',
      ...range('2027-11-01', '2027-11-02'),
      ...range('2027-11-24', '2027-11-26'), // Thanksgiving
      ...range('2027-12-20', '2027-12-31'), // Winter break (back Jan 3, 2028)
      '2028-01-14',
      '2028-01-17', // MLK Day
      '2028-02-18',
      '2028-02-21', // Presidents' Day
      ...range('2028-03-13', '2028-03-17'), // Spring break
      '2028-04-14',
      '2028-04-17',
      '2028-05-29', // Memorial Day
    ],
    someGrades: [
      '2027-10-27', // PSAT
      '2028-03-01', // PSAT 8/9 and SAT
    ],
    early: [...range('2027-12-15', '2027-12-17'), '2028-01-26', '2028-05-03', ...range('2028-05-30', '2028-06-02')],
  },
];

// Exam weeks, whole weeks from the same calendars (Asher: "make exam weeks work
// like breaks"): [first day, last day]. An exam day is still a school day
// (isSchoolDay: the daily question comes out, a pet gets its school-day XP), and
// a shift on it adds like on any other, but it works like a school day team
// management marked off: missing it breaks nothing and nothing turns overdue.
// A day team management marks as a meet day is still a meet day.
//
// Only from EXAMS_OFF_FROM on. Dec 14-18 2026 was over before this was written
// and had been counted as school: streaks broke in it, and streak milestones are
// paid once per run, keyed by the run's first day (streakRewards.js). Letting it
// stop breaking streaks now would join runs that had ended, give them earlier
// first days, and pay their milestones again. So every rule reads that week the
// way it always did. The first exam day that does count, Jun 1 2027, is months
// after this went live, so nothing about it was counted or paid the old way, and
// an app opened before the update agrees with the server on every day until then
// (scripts/test-exam-weeks.mjs tries thousands of histories). The one thing that
// skips the past week too is the team robot, which pays nothing (pets.js,
// wasExamDay).
//
// Add a school year's exam weeks together with the year, and like the years,
// never change one that has begun, or move EXAMS_OFF_FROM.
export const EXAM_WEEKS = [
  ['2026-12-14', '2026-12-18'],
  ['2027-06-01', '2027-06-04'],
  ['2027-12-13', '2027-12-17'],
  ['2028-05-30', '2028-06-02'],
];
export const EXAMS_OFF_FROM = '2027-01-01';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const addDay = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
const mondayOf = (day) => addDay(day, -((weekday(day) + 6) % 7));

// The calendar in use: SCHOOL_YEARS, or a made-up one in tests
// (useSchoolYears). Answers are cached per day; any change clears them.
let years = SCHOOL_YEARS;
let exams = EXAM_WEEKS;
let offSet = new Set();
let examSet = new Set();
let meetSet = new Set();
let markOff = new Set();
let cache = new Map();
const build = () => {
  offSet = new Set(years.flatMap((y) => [...(y.off || []), ...(y.someGrades || [])]));
  examSet = new Set(exams.flatMap(([from, to]) => range(from, to)));
  cache = new Map();
};
build();

// Every day off in a school year (both years), for anything that wants the list.
export const NO_SCHOOL = new Set(SCHOOL_YEARS.flatMap((y) => [...y.off, ...y.someGrades]));

// Tests: swap in a made-up calendar. Returns a function that puts back the one before.
export function useSchoolYears(list) {
  const before = years;
  years = list;
  build();
  return () => {
    years = before;
    build();
  };
}

// Tests: other exam weeks (none: the rules before there were any). Returns a
// function that puts back the ones before.
export function useExamWeeks(list) {
  const before = exams;
  exams = list;
  build();
  return () => {
    exams = before;
    build();
  };
}

// The school year a day falls in, or null (summer, or a year not known yet).
export const schoolYearOf = (day) => (DAY_RE.test(day || '') ? years.find((y) => day >= y.first && day <= y.last) || null : null);

// A weekday in a school year that isn't a day off.
export function isSchoolDay(day) {
  if (!day || !schoolYearOf(day) || offSet.has(day)) return false;
  const wd = weekday(day);
  return wd !== 0 && wd !== 6;
}

// A day of an exam week that doesn't count against anyone. A meet day team
// management set in one isn't: the team meets.
export const isExamDay = (day) => day >= EXAMS_OFF_FROM && wasExamDay(day);
// The same for any exam week, the one before EXAMS_OFF_FROM too. Only for things
// that keep, pay and charge nothing (the team robot).
export const wasExamDay = (day) => examSet.has(day) && !meetSet.has(day);

// After the last school year we have (until the next one is added): plain
// weekdays count for the team and weekends don't, as before the first year,
// so a streak can still break and a task can still turn overdue. Not school
// days (isSchoolDay stays the school's calendar: the daily question posts on
// those alone).
const afterYears = (day) => !!years.length && DAY_RE.test(day || '') && day > years[years.length - 1].last && weekday(day) !== 0 && weekday(day) !== 6;
const counts = (day) => isSchoolDay(day) || afterYears(day);

// ---------- team management's days ----------
// { meet: [days], off: [days] } as saved (settings/team.teamDays): days
// only, sorted, no repeats, and a day in one list at most (meet wins).
// Nothing stored is ever dropped here: a day that fell out would change
// past streaks (and re-key their milestones). The firestore rules bound the
// lists instead (TEAM_DAYS_MAX each, days at most TEAM_DAYS_AHEAD ahead).
export const TEAM_DAYS_MAX = 200;
export const TEAM_DAYS_AHEAD = 400;
export function cleanTeamDays(td) {
  const list = (x) => [...new Set((Array.isArray(x) ? x : []).filter((d) => typeof d === 'string' && DAY_RE.test(d)))].sort();
  const meet = list(td?.meet);
  const inMeet = new Set(meet);
  return { meet, off: list(td?.off).filter((d) => !inMeet.has(d)) };
}
// The app calls this when settings/team loads or changes; the server before
// it counts (functions/teamDays.js). null clears them.
export function setTeamDays(td) {
  const c = cleanTeamDays(td);
  if (c.meet.join() === [...meetSet].join() && c.off.join() === [...markOff].join()) return;
  meetSet = new Set(c.meet);
  markOff = new Set(c.off);
  cache = new Map();
}
export const teamDaysOf = () => ({ meet: [...meetSet], off: [...markOff] });

const cached = (kind, day, fn) => {
  const k = `${kind}${day}`;
  if (!cache.has(k)) cache.set(k, fn());
  return cache.get(k);
};
// A day the school calendar counts, unless team management marked it off or it's in an exam week.
const expected = (day) => counts(day) && !markOff.has(day) && !(day >= EXAMS_OFF_FROM && examSet.has(day));
export const isTeamDay = (day) => !!day && (meetSet.has(day) || expected(day));
export const canBreak = (day) => expected(day);
export const canAdd = (day) => !!day && (counts(day) || meetSet.has(day));

// ---------- looking around a day ----------
// How far to look for a team day: past a summer, not forever.
const REACH = 400;
// The newest team day on or before `day`, or null.
export const lastTeamDay = (day) =>
  cached('L', day, () => {
    for (let d = day, i = 0; i < REACH; d = addDay(d, -1), i++) if (isTeamDay(d)) return d;
    return null;
  });
// The first team day after `day`, or null.
export const nextTeamDay = (day) =>
  cached('N', day, () => {
    for (let d = addDay(day, 1), i = 0; i < REACH; d = addDay(d, 1), i++) if (isTeamDay(d)) return d;
    return null;
  });
// A week (any day in it; weeks start on Monday): can missing it break a
// weekly streak (does it have a school day not marked off)? Weeks before the
// first school year we have go by the plain calendar, as they always did:
// streaks from then keep the starts (and milestone keys) they had. Weeks
// after the last one have plain weekdays (afterYears), so they can too.
export const weekCanBreak = (day) =>
  cached('W', mondayOf(day), () => {
    const mon = mondayOf(day);
    if (years.length && addDay(mon, 6) < years[0].first) return true;
    for (let i = 0; i < 7; i++) if (canBreak(addDay(mon, i))) return true;
    return false;
  });
// A week (any day in it) with an exam day that doesn't count: for what a page says about it.
export const examWeek = (day) =>
  cached('E', mondayOf(day), () => {
    const mon = mondayOf(day);
    for (let i = 0; i < 7; i++) if (isExamDay(addDay(mon, i))) return true;
    return false;
  });
// How many team days a week has (0 to 7).
export const teamDaysInWeek = (day) =>
  cached('K', mondayOf(day), () => {
    const mon = mondayOf(day);
    let n = 0;
    for (let i = 0; i < 7; i++) if (isTeamDay(addDay(mon, i))) n++;
    return n;
  });

// Is a task due on `dueDate` overdue on `today`? Due dates never move: it's
// overdue once a team day has passed since it was due, so over a weekend, a
// day off or a break it stays "due", and on the first team day back it's
// overdue if it's still open. Before any team day we know of, the plain
// calendar decides.
export function isOverdue(dueDate, today) {
  if (!dueDate || !today || dueDate >= today) return false;
  const last = lastTeamDay(today);
  return (last ?? today) > dueDate;
}
