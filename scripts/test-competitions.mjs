// The season's competitions (functions/shared/competitions.js, 3.2.11):
// sorting, the next one, multi-day events, the event being today, all past,
// empty, the old single competitionDate, the team's (New York) day against
// UTC, FTC Events imports, and competition mode following the list.
// Run: node scripts/test-competitions.mjs
import {
  DEFAULT_COMPETITION_DATE,
  cleanCompetition,
  compStatus,
  competitionList,
  countdownDay,
  dayDiff,
  daysUntil,
  isDay,
  kindFromName,
  lastDay,
  mergeFtcEvents,
  nextCompetition,
  recapCompetition,
  sortCompetitions,
  splitCompetitions,
  todaysCompetition,
  withCompetition,
} from '../functions/shared/competitions.js';
import { competitionOn, competitionOnFor, queueAlertsDue, withDelay, delayOf, delayWords, nextMatch, alreadyAlerted, scheduledTime, behindBy, onFieldOf, leaveEstimate, leaveMins, eventMatchOf, searchEventMatches, eventZone, zoneDay, zoneHhmm, typedMatch, TEAM_TZ } from '../functions/shared/matches.js';
import { teamDay } from '../functions/shared/coins.js';
import { packOn, PACKS } from '../src/adPacks.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ids = (list) => list.map((c) => c.id);

const scrim = { id: 's', name: 'Brooklyn Scrimmage', start: '2026-11-01', kind: 'scrimmage' };
const meet = { id: 'm', name: 'League Meet 2', start: '2026-12-05', code: 'usnyl2' };
const qual = { id: 'q', name: 'NYC Qualifier', start: '2027-01-16', end: '2027-01-17', place: 'Queens, NY' };
const champ = { id: 'c', name: 'State Championship', start: '2027-03-06', end: '2027-03-07' };
const all = [champ, qual, scrim, meet];

// ---------- days ----------
eq(isDay('2026-11-14'), true, 'a real day');
eq(isDay('2026-02-30'), false, 'Feb 30 is not a day');
eq(isDay('2026-1-4'), false, 'needs two-digit months and days');
eq(isDay(undefined), false, 'nothing is not a day');
eq(dayDiff('2026-11-14', '2026-11-15'), 1, 'one day');
eq(dayDiff('2026-03-07', '2026-03-09'), 2, 'across the spring DST change: still 2');
eq(dayDiff('2026-12-31', '2027-01-01'), 1, 'across the new year');

// ---------- cleaning ----------
eq(cleanCompetition({ name: '  ', start: '2026-12-01' }), null, 'no name: dropped');
eq(cleanCompetition({ name: 'X', start: 'soon' }), null, 'no real start: dropped');
eq(cleanCompetition({ id: 'a', name: 'X', start: '2026-12-02', end: '2026-12-01' }), { id: 'a', name: 'X', start: '2026-12-02' }, 'an end before the start is dropped');
eq(cleanCompetition({ id: 'a', name: 'X', start: '2026-12-02', end: '2026-12-02' }), { id: 'a', name: 'X', start: '2026-12-02' }, 'an end on the start day is dropped');
eq(cleanCompetition({ id: 'a', name: 'X', start: '2026-12-02', kind: 'party', code: 'us-ny q1!' }), { id: 'a', name: 'X', start: '2026-12-02', code: 'USNYQ1' }, 'unknown kind dropped, code tidied');
eq(cleanCompetition({ id: 'a', name: 'X'.repeat(300), start: '2026-12-02' }).name.length, 120, 'name capped at 120');
eq(!!cleanCompetition({ name: 'No id', start: '2026-12-02' }).id, true, 'gets an id when it has none');

// ---------- sorting ----------
eq(ids(sortCompetitions(all)), ['s', 'm', 'q', 'c'], 'sorted by start');
eq(
  ids(sortCompetitions([{ id: 'b', name: 'B', start: '2026-12-01', end: '2026-12-03' }, { id: 'a', name: 'A', start: '2026-12-01' }, { id: 'c', name: 'A2', start: '2026-12-01' }])),
  ['a', 'c', 'b'],
  'same start: the shorter first, then by name',
);
eq(all.map((c) => c.id), ['c', 'q', 's', 'm'], 'sorting leaves the original alone');

// ---------- the next one ----------
eq(nextCompetition(all, '2026-10-20')?.id, 's', 'before everything: the first');
eq(nextCompetition(all, '2026-11-01')?.id, 's', 'on a one-day event: that event');
eq(nextCompetition(all, '2026-11-02')?.id, 'm', 'the day after: the next one');
eq(nextCompetition(all, '2027-01-16')?.id, 'q', 'first day of a two-day event: that event');
eq(nextCompetition(all, '2027-01-17')?.id, 'q', 'second day of a two-day event: still that event');
eq(nextCompetition(all, '2027-01-18')?.id, 'c', 'the day after it ends: the next one');
eq(nextCompetition(all, '2027-03-08'), null, 'all past: none');
eq(nextCompetition([], '2026-11-15'), null, 'empty: none');

eq(compStatus(qual, '2027-01-15'), 'upcoming', 'the day before: upcoming');
eq(compStatus(qual, '2027-01-16'), 'today', 'first day: today');
eq(compStatus(qual, '2027-01-17'), 'today', 'last day: today');
eq(compStatus(qual, '2027-01-18'), 'past', 'after: past');
eq(lastDay(qual), '2027-01-17', 'last day of a two-day event');
eq(lastDay(meet), '2026-12-05', 'last day of a one-day event');
eq(todaysCompetition(all, '2027-01-17')?.id, 'q', 'today’s competition during a two-day event');
eq(todaysCompetition(all, '2027-01-15'), null, 'no competition today the day before');

eq(daysUntil(meet, '2026-11-15'), 20, '20 days to go');
eq(daysUntil(meet, '2026-12-05'), 0, '0 on the day');
eq(daysUntil(qual, '2027-01-17'), 0, '0 on the second day, never negative');
eq(daysUntil(null, '2026-11-15'), null, 'no competition: null, never NaN');
eq(countdownDay(qual, '2027-01-17'), '2027-01-17', 'the countdown day during an event is today');
eq(countdownDay(meet, '2026-11-15'), '2026-12-05', 'the countdown day before is the start');
eq(countdownDay(null, '2026-11-15'), '', 'no countdown day without one');

const split = splitCompetitions(all, '2026-12-06');
eq([ids(split.upcoming), ids(split.past)], [['q', 'c'], ['m', 's']], 'upcoming soonest first, past latest first');
eq(ids(splitCompetitions(all, '2027-01-17').upcoming)[0], 'q', 'an event on now is with the upcoming ones');

// ---------- old data ----------
eq(competitionList({ competitionDate: '2026-11-14' }), [{ id: 'first', name: 'Competition', start: '2026-11-14' }], 'only competitionDate: one competition');
eq(
  competitionList({ competitionDate: '2026-12-12', compEvent: { code: 'usnyq1', name: 'NYC Qualifier' } }),
  [{ id: 'first', name: 'NYC Qualifier', start: '2026-12-12', code: 'USNYQ1' }],
  'the old date takes the pit screen’s event name and code',
);
eq(competitionList({}), [{ id: 'first', name: 'Competition', start: DEFAULT_COMPETITION_DATE }], 'nothing saved: the first season’s date');
eq(competitionList({ competitions: [], competitionDate: '2026-12-12' }), [], 'a saved, emptied list stays empty (the old date doesn’t come back)');
eq(ids(competitionList({ competitions: [champ, { name: '', start: 'x' }, scrim], competitionDate: '2026-12-12' })), ['s', 'c'], 'a saved list wins, cleaned and sorted');
eq(nextCompetition(competitionList({ competitionDate: '2026-11-14' }), '2026-11-15'), null, 'the old date, now past: nothing upcoming');

// ---------- New York's day, not UTC ----------
// 11:30 PM in New York on Dec 4 is already Dec 5 in UTC.
const lateNY = Date.parse('2026-12-05T04:30:00Z');
eq(new Date(lateNY).toISOString().slice(0, 10), '2026-12-05', 'UTC already says Dec 5');
eq(teamDay(lateNY), '2026-12-04', 'the team’s day is still Dec 4');
eq(daysUntil(nextCompetition(all, teamDay(lateNY)), teamDay(lateNY)), 1, 'so the meet is 1 day away, not today');
eq(competitionOn('auto', teamDay(lateNY), nextCompetition(all, teamDay(lateNY))), false, 'and competition mode isn’t on yet');
const justAfterMidnightNY = Date.parse('2026-12-05T05:01:00Z');
eq(competitionOn('auto', teamDay(justAfterMidnightNY), nextCompetition(all, teamDay(justAfterMidnightNY))), true, 'just after midnight in New York: it’s on');
// The second day of the qualifier, late evening in New York (UTC is the 18th).
const lastNight = Date.parse('2027-01-18T03:00:00Z');
eq(nextCompetition(all, teamDay(lastNight))?.id, 'q', 'late on the last day (UTC says the next day): still the qualifier');

// ---------- competition mode ----------
eq(competitionOn('auto', '2027-01-17', qual), true, 'on during the second day');
eq(competitionOn('auto', '2027-01-18', qual), false, 'off after');
eq(competitionOn('auto', '2026-11-14', '2026-11-14'), true, 'a plain day still works');
eq(competitionOn('auto', '2026-11-14', null), false, 'nothing coming up: off');
eq(competitionOn('off', '2027-01-16', qual), false, 'off by hand');
eq(competitionOn('on', '2026-11-20', null, 1000, 2000), true, 'on by hand, even with nothing coming up');
eq(competitionOnFor({ competitions: all }, '2027-01-17'), true, 'from settings: on during the qualifier');
eq(competitionOnFor({ competitions: all }, '2027-01-18'), false, 'from settings: off the day after');
eq(competitionOnFor({ competitionDate: '2026-11-14' }, '2026-11-14'), true, 'old settings: on on the old date');
eq(competitionOnFor({ competitions: [] }, '2026-11-14'), false, 'an empty list: off (not the old default)');
{
  const now = Date.parse('2027-01-17T15:00:00Z');
  const matches = [{ id: 'x-q3', event: 'X', label: 'Q3', level: 'qual', number: 3, time: now + 10 * 60000 }];
  eq(queueAlertsDue({ matches, settings: { competitions: all }, now, today: teamDay(now) }).length, 1, 'queue alerts on the second day of the event');
  eq(queueAlertsDue({ matches, settings: { competitions: [scrim] }, now, today: teamDay(now) }).length, 0, 'no queue alerts with no event today');
}

// ---------- running behind ----------
{
  const now = Date.parse('2027-01-17T15:00:00Z');
  const today = teamDay(now);
  const played = { id: 'x-q1', label: 'Q1', number: 1, time: now - 60 * 60000, ours: { total: 80 }, result: 'win' };
  const q3 = { id: 'x-q3', label: 'Q3', level: 'qual', number: 3, time: now + 10 * 60000 };
  const q7 = { id: 'x-q7', label: 'Q7', level: 'qual', number: 7, time: now + 70 * 60000 };
  const list = [played, q3, q7];
  const s = (mins, day = today) => ({ competitions: all, compDelay: { mins, day } });
  eq(delayOf(s(75), today), 75, 'delay: 1 hr 15 min');
  eq(delayOf(s(75, '2027-01-16'), today), 0, 'delay: a day-old delay is ignored');
  eq(delayOf({ compDelay: null }, today), 0, 'delay: cleared');
  eq(delayOf(s(5000), today), 12 * 60, 'delay: capped at 12 hours');
  const d = withDelay(list, s(30), today);
  eq(d[0].time, played.time, 'delay: a played match keeps its time');
  eq([d[1].time - q3.time, d[1].was], [30 * 60000, q3.time], 'delay: an unplayed match moves later and keeps the schedule time');
  eq(d[2].time - q7.time, 30 * 60000, 'delay: every unplayed match moves');
  eq(withDelay(list, {}, today), list, 'delay: none, the same list');
  eq(withDelay(d, s(30), today), d, 'delay: moving twice changes nothing');
  eq(nextMatch(withDelay([{ ...q3, time: now - 5 * 60000 }], s(45), today), now)?.label, 'Q3', 'delay: a match that should have started is still next');
  eq(queueAlertsDue({ matches: list, settings: { competitions: all }, now, today }).length, 1, 'delay: Q3 due on time');
  eq(queueAlertsDue({ matches: list, settings: s(30), now, today }).length, 0, 'delay: 30 behind, Q3 not due yet');
  const later = now + 30 * 60000;
  const due = queueAlertsDue({ matches: list, settings: s(30), now: later, today });
  eq(due.map((x) => [x.match.label, x.minutes]), [['Q3', 10]], 'delay: Q3 due 30 min later, 10 min out');
  eq(alreadyAlerted({ time: q3.time }, due[0].match.time), false, 'delay: the moved match gets a new alert');
  eq([delayWords(45), delayWords(60), delayWords(75)], ['45 min', '1 hr', '1 hr 15 min'], 'delay: words');
}

// ---------- the match on the field ----------
{
  const now = Date.parse('2027-01-17T18:21:00Z');
  const today = teamDay(now);
  const min = 60000;
  const q = (number, time, extra = {}) => ({ id: `x-q${number}`, event: 'X', label: `Q${number}`, level: 'qual', number, time, ...extra });
  const base = Date.parse('2027-01-17T16:00:00Z');
  const ours = [q(8, base), q(12, base + 28 * min), q(17, base + 63 * min), q(26, base + 126 * min)];
  const settings = { competitions: all, compEvent: { code: 'X' } };
  // Estimated from ours: between neighbors, and past the ends at the average pace.
  eq(scheduledTime(12, ours, settings), { time: base + 28 * min, how: 'ours' }, 'field: one of ours is exact');
  eq(scheduledTime(14, ours, settings), { time: base + 42 * min, how: 'estimate' }, 'field: between Q12 and Q17, a straight line');
  eq(scheduledTime(30, ours, settings), { time: base + 154 * min, how: 'estimate' }, 'field: past the last, the average pace (7 min)');
  eq(scheduledTime(4, ours, settings), { time: base - 28 * min, how: 'estimate' }, 'field: before the first, the average pace');
  eq(scheduledTime(5, [q(8, base)], settings), { time: base - 18 * min, how: 'estimate' }, 'field: one match, 6 minutes a match');
  eq(scheduledTime(5, [], settings), null, 'field: nothing to go by');
  eq(scheduledTime(0, ours, settings), null, 'field: no match number');
  // FTC Events' full schedule wins, for its own event only.
  const full = { ...settings, compSchedule: { event: 'X', times: { 14: base + 40 * min } } };
  eq(scheduledTime(14, ours, full), { time: base + 40 * min, how: 'schedule' }, 'field: from the FTC Events schedule');
  eq(scheduledTime(14, ours, { ...full, compEvent: { code: 'Y' } })?.how, undefined, 'field: another event\'s schedule is not used');
  eq(scheduledTime(15, ours, full)?.how, 'estimate', 'field: a match missing from it is estimated');
  // Q14 on the field at now (18:21Z), scheduled 16:40Z: 101 min behind.
  eq(behindBy(base + 40 * min, now), 101, 'field: minutes behind');
  eq(behindBy(now + 5 * min, now), 0, 'field: ahead counts as on time');
  const s = { ...full, compDelay: { mins: 101, day: today, onField: 14 } };
  eq(onFieldOf(s, today), 14, 'field: on Q14');
  eq(onFieldOf({ compDelay: { onField: 14, day: '2027-01-16' } }, today), 0, 'field: yesterday\'s is ignored');
  const d = withDelay(ours, s, today);
  eq(d.map((m) => !!m.done), [true, true, false, false], 'field: our matches before Q14 are done');
  eq(d[2].time - ours[2].time, 101 * min, 'field: later ones move');
  eq(nextMatch(d, base + 30 * min)?.label, 'Q17', 'field: a done match is never next, even inside its window');
  eq(withDelay(d, s, today), d, 'field: doing it twice changes nothing');
  const onTime = withDelay(ours, { compDelay: { mins: 0, day: today, onField: 14 } }, today);
  eq([onTime.map((m) => !!m.done), onTime[2].time], [[true, true, false, false], ours[2].time], 'field: on time, still marks done, nothing moves');
}

// ---------- the recap's countdown ----------
eq(recapCompetition({ competitions: all }, '2026-11-15'), { name: 'League Meet 2', date: '2026-12-05' }, 'the recap counts to the next one');
eq(recapCompetition({ competitions: all }, '2027-01-17'), null, 'no recap countdown while one is on');
eq(recapCompetition({ competitions: [scrim] }, '2026-11-15'), null, 'none coming up: no countdown');

// ---------- the competition ad pack ----------
const pack = PACKS.find((p) => p.id === 'competition');
eq(packOn(pack, 'auto', '2026-11-25', countdownDay(nextCompetition(all, '2026-11-25'), '2026-11-25')), true, '10 days before the meet: the pack runs');
eq(packOn(pack, 'auto', '2026-11-15', countdownDay(nextCompetition(all, '2026-11-15'), '2026-11-15')), false, '20 days before: not yet');
eq(packOn(pack, 'auto', '2027-01-17', countdownDay(nextCompetition(all, '2027-01-17'), '2027-01-17')), true, 'second day of an event: still on');
eq(packOn(pack, 'auto', '2027-03-20', countdownDay(nextCompetition(all, '2027-03-20'), '2027-03-20')), false, 'all past: off');

// ---------- editing ----------
{
  const added = withCompetition([scrim], 'n', { name: 'New', start: '2026-10-01' });
  eq(ids(added), ['n', 's'], 'adding keeps the list sorted');
  eq(ids(withCompetition(added, 'n', { name: 'New', start: '2027-05-01' })), ['s', 'n'], 'moving a date re-sorts');
  eq(ids(withCompetition(added, 'n', null)), ['s'], 'removing one');
  eq(ids(withCompetition(added, 'n', { name: '', start: '2027-05-01' })), ['s'], 'a change that empties the name removes nothing else');
}

// ---------- FTC Events ----------
eq(kindFromName('NYC Qualifier'), 'qualifier', 'a qualifier');
eq(kindFromName('NY Excelsior League Meet 2'), 'league', 'a league meet');
eq(kindFromName('New York State Championship'), 'championship', 'a championship');
eq(kindFromName('Fall Scrimmage'), 'scrimmage', 'a scrimmage');
eq(kindFromName('Robot Expo'), '', 'unknown: no kind');
{
  const events = [
    { code: 'USNYL2', name: 'League Meet 2', start: '2026-12-05', city: 'Queens, NY' },
    { code: 'USNYQ9', name: 'NYC Qualifier', start: '2027-02-13', end: '2027-02-14', city: 'New York, NY' },
    { code: 'USNYQ9', name: 'NYC Qualifier (again)', start: '2027-02-13', city: '' },
    { code: 'USNYBAD', name: 'No date', start: '' },
  ];
  const r = mergeFtcEvents([scrim, meet], events);
  eq(r.skipped, 2, 'skips the one already on the list (same code) and a repeat');
  eq(r.added, [{ id: 'ftc-USNYQ9', name: 'NYC Qualifier', start: '2027-02-13', end: '2027-02-14', kind: 'qualifier', place: 'New York, NY', code: 'USNYQ9' }], 'fills name, dates, kind, place and code');
  eq(ids(r.list), ['s', 'm', 'ftc-USNYQ9'], 'the new list, sorted');
  eq(mergeFtcEvents([scrim], []).added.length, 0, 'no events: nothing added');
}

// ---------- when we leave ----------
{
  const min = 60000;
  const base = Date.parse('2027-01-17T16:00:00Z');
  const today = teamDay(base);
  const q = (number, time, extra = {}) => ({ id: `x-q${number}`, event: 'X', label: `Q${number}`, level: 'qual', number, time, ...extra });
  const ours = [q(8, base), q(26, base + 126 * min)];
  const settings = { compEvent: { code: 'X' } };
  eq(leaveEstimate({ matches: [], settings, today }), null, 'leave: nothing to go by');
  const a = leaveEstimate({ matches: ours, settings, today });
  eq([a.how, a.qualsEnd, a.playoffs], ['ours', base + 126 * min, 'maybe'], 'leave: from our last match, playoffs unknown');
  eq(a.steps.map((x) => x.id), ['lastMatch', 'selection', 'playoffs', 'awards', 'packUp'], 'leave: every step');
  eq([(a.leave - a.qualsEnd) / min, (a.leaveWithout - a.qualsEnd) / min], [178, 88], 'leave: 8+20+90+30+30, or without playoffs');
  const full = { ...settings, compSchedule: { event: 'X', times: { 1: base - 60 * min, 40: base + 200 * min } } };
  eq(leaveEstimate({ matches: ours, settings: full, today }).qualsEnd, base + 200 * min, 'leave: the event\'s last match from FTC Events');
  const late = { ...full, compDelay: { mins: 45, day: today } };
  eq(leaveEstimate({ matches: withDelay(ours, late, today), settings: late, today }).qualsEnd, base + 245 * min, 'leave: the delay moves it (moved matches too)');
  const no = leaveEstimate({ matches: ours, settings: { ...full, compLeave: { inPlayoffs: 'no', playoffs: 90, awards: 15, packUp: '0' } }, today });
  eq([no.playoffs, no.steps.map((x) => x.id).includes('playoffs'), (no.leave - no.qualsEnd) / min, no.leaveWithout], ['no', false, 43, undefined], 'leave: not in playoffs, changed minutes');
  const po = leaveEstimate({ matches: [...ours, { id: 'x-p1', event: 'X', label: 'P1', level: 'playoff', number: 11, time: base + 300 * min }], settings: full, today });
  eq(po.playoffs, 'yes', 'leave: a playoff match on our schedule means playoffs');
  const typed = leaveEstimate({ matches: ours, settings: { ...full, compLeave: { qualsEnd: { day: today, time: '15:30' } } }, today });
  eq([typed.how, new Date(typed.qualsEnd).toISOString()], ['typed', '2027-01-17T20:30:00.000Z'], 'leave: quals end typed in (team time)');
  eq(leaveEstimate({ matches: ours, settings: { ...full, compLeave: { qualsEnd: { day: '2027-01-16', time: '15:30' } } }, today }).how, 'schedule', 'leave: yesterday\'s typed end is ignored');
  eq([leaveMins({}, 'awards'), leaveMins({ compLeave: { awards: -3 } }, 'awards'), leaveMins({ compLeave: { awards: 9999 } }, 'awards')], [30, 30, 600], 'leave: minutes default and bounds');
}

// ---------- the whole event ----------
{
  const entry = (n, red, blue, level = 'Qualification', series = 0) => ({
    tournamentLevel: level, matchNumber: n, series, startTime: '2027-01-17T10:30:00', field: '1',
    teams: [...red.map((t, i) => ({ teamNumber: t, station: `Red${i + 1}` })), ...blue.map((t, i) => ({ teamNumber: t, station: `Blue${i + 1}` }))],
  });
  const m = eventMatchOf(entry(14, [7244, 32313], [3491, 14270]), 'America/New_York', { red: 80, blue: 70 });
  eq([m.label, m.level, m.number, m.red, m.blue, m.score, new Date(m.time).toISOString()], ['Q14', 'qual', 14, [7244, 32313], [3491, 14270], { red: 80, blue: 70 }, '2027-01-17T15:30:00.000Z'], 'event: a schedule line, any teams');
  const p = eventMatchOf(entry(2, [1, 2], [3, 4], 'Playoff', 6), 'America/New_York');
  eq([p.label, p.number, p.score], ['P6-2', 62, null], 'event: a playoff line');
  const list = [m, eventMatchOf(entry(15, [5961, 9794], [16236, 20409]), 'America/New_York'), eventMatchOf(entry(16, [3233, 1], [2, 3]), 'America/New_York')];
  const names = new Map([[16236, 'Gear Goblins'], [7244, 'Byte Force']]);
  eq(searchEventMatches(list, '').length, 3, 'search: nothing typed, every match');
  eq(searchEventMatches(list, '7244', names).map((x) => x.label), ['Q14'], 'search: a team number');
  eq(searchEventMatches(list, '#323', names).map((x) => x.label), ['Q14', 'Q16'], 'search: numbers match from the start');
  eq(searchEventMatches(list, 'goblin', names).map((x) => x.label), ['Q15'], 'search: part of a team name');
  eq(searchEventMatches(list, 'q1', names).length, 3, 'search: a match label');
  eq(searchEventMatches(list, 'Q15', names).map((x) => x.label), ['Q15'], 'search: one match');
  eq(searchEventMatches(list, 'zzz', names).length, 0, 'search: nothing found');
}

// ---------- typed times in the event's zone ----------
{
  // Houston is on Central time: 10:30 typed from the printed schedule is 10:30 there.
  const houston = { compEvent: { code: 'USTXHOQ', tz: 'America/Chicago' } };
  eq(eventZone(houston), 'America/Chicago', 'zone: the event\'s zone from FTC Events');
  eq(eventZone({ compEvent: { tz: 'Central Standard Time' } }), 'America/Chicago', 'zone: a Windows zone name');
  eq(eventZone({ compEvent: { code: 'X' } }), TEAM_TZ, 'zone: no zone yet, the team\'s');
  eq(eventZone({ compEvent: { tz: 'Not/AZone' } }, 'America/Denver'), 'America/Denver', 'zone: a bad name falls back');
  eq(eventZone(null, 'Europe/London'), 'Europe/London', 'zone: no settings, the fallback');
  const tz = eventZone(houston);
  const m = typedMatch({ event: 'USTXHOQ', number: '14', date: '2027-02-06', time: '10:30', tz });
  eq(new Date(m.time).toISOString(), '2027-02-06T16:30:00.000Z', 'typed: 10:30 Central is 16:30 UTC');
  eq(zoneHhmm(m.time, tz), '10:30', 'typed: the form shows what was typed');
  eq(zoneHhmm(m.time, TEAM_TZ), '11:30', 'typed: the same moment on New York\'s clock');
  eq(zoneDay(m.time, tz), '2027-02-06', 'typed: the day in the event\'s zone');
  const ny = typedMatch({ event: 'X', number: 3, date: '2027-02-06', time: '10:30' });
  eq(new Date(ny.time).toISOString(), '2027-02-06T15:30:00.000Z', 'typed: no zone given, the team\'s (as before)');
  // Late evening in Los Angeles is already the next day in New York.
  const late = Date.parse('2027-02-07T05:30:00Z');
  eq([zoneDay(late, 'America/Los_Angeles'), zoneDay(late, TEAM_TZ)], ['2027-02-06', '2027-02-07'], 'typed: the date follows the zone');
  eq(zoneHhmm(0, tz), '', 'typed: no time, empty form');
  // A typed end of matches keeps the zone it was typed in.
  const base = Date.parse('2027-02-06T16:00:00Z');
  const today = teamDay(base);
  const ours = [{ id: 'x-q8', event: 'USTXHOQ', label: 'Q8', level: 'qual', number: 8, time: base }];
  const withEnd = (qualsEnd) => ({ ...houston, compLeave: { qualsEnd } });
  const a = leaveEstimate({ matches: ours, settings: withEnd({ day: today, time: '15:30', tz: 'America/Chicago' }), today });
  eq(new Date(a.qualsEnd).toISOString(), '2027-02-06T21:30:00.000Z', 'leave: typed end in its own zone');
  const b = leaveEstimate({ matches: ours, settings: withEnd({ day: today, time: '15:30' }), today });
  eq(new Date(b.qualsEnd).toISOString(), '2027-02-06T21:30:00.000Z', 'leave: an older typed end uses the event\'s zone');
  const c = leaveEstimate({ matches: ours, settings: { compEvent: { code: 'USTXHOQ' }, compLeave: { qualsEnd: { day: today, time: '15:30' } } }, today, tz: 'America/Chicago' });
  eq(new Date(c.qualsEnd).toISOString(), '2027-02-06T21:30:00.000Z', 'leave: the zone the screen passes in');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
