// Competition matches (Today's pit screen): the same ids and labels on the
// site and in the ftcEvents function, so a match typed in at the event and the
// same match pulled from FTC Events end up as one doc.
import { DEFAULT_COMPETITION_DATE, competitionList, lastDay, nextCompetition } from './competitions.js';

export const TEAM_NUMBER = 32313;
export const TEAM_TZ = 'America/New_York';
// A match counts as "next" until this long after its start (2:38 of play plus
// setup and reset), so the pit screen doesn't skip ahead while it's running.
export const MATCH_WINDOW = 10 * 60000;
// Queue this many minutes before the match unless team management changes it.
export const QUEUE_LEAD = 15;

// Q12 for qualification 12; P3 for playoff match 3 (P6-2 for game 2 of a series).
export function matchLabel(level, number, series = 0) {
  if (level === 'qual') return `Q${number}`;
  return series ? `P${series}${number > 1 ? `-${number}` : ''}` : `P${number}`;
}

// matches/{id}: the event code and the label, e.g. "usnynyq1-q12".
export function matchId(event, label) {
  const slug = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  return `${slug(event) || 'event'}-${slug(label)}`;
}

// FTC seasons are named by the year they start: Nov 2026 is the 2026 season.
export function seasonOf(ms) {
  const d = new Date(ms);
  return d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
}

// Some systems name US time zones the Windows way.
const WINDOWS_TZ = {
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'US Mountain Standard Time': 'America/Phoenix',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu',
};

// FTC Events gives times in the event's own time zone without an offset
// ("2026-11-14T09:30:00"); this turns one into ms. Typed times use it too.
export function zonedMs(local, tz = TEAM_TZ) {
  if (!local) return null;
  if (/[zZ]|[+-]\d\d:?\d\d$/.test(local)) return Date.parse(local) || null;
  const m = String(local).match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/);
  if (!m) return null;
  const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: WINDOWS_TZ[tz] || tz || TEAM_TZ,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch {
    return tz === TEAM_TZ ? null : zonedMs(local, TEAM_TZ);
  }
  // Guess, see what wall-clock time that is there, and correct (twice covers DST edges).
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, x.value]));
    t -= Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - want;
  }
  return t;
}

// Can this runtime use the zone name? (A typo or an old name would throw.)
function zoneOk(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// The zone an event's times are in: the one FTC Events gave for it (saved on
// settings.compEvent.tz by a pull), else the fallback. Times typed at the
// event (from the printed schedule) are read in it, and the pit screen shows
// times in it, so the form and the list always agree.
export function eventZone(settings, fallback = TEAM_TZ) {
  const raw = String(settings?.compEvent?.tz || '').trim();
  const tz = WINDOWS_TZ[raw] || raw;
  return tz && zoneOk(tz) ? tz : fallback;
}

// The date ("2026-11-14") and the 24-hour clock ("09:30") of a moment in a zone.
export function zoneDay(ms, tz = TEAM_TZ) {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: zoneOk(tz) ? tz : TEAM_TZ });
}
export function zoneHhmm(ms, tz = TEAM_TZ) {
  if (!ms) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: zoneOk(tz) ? tz : TEAM_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
}

const levelOf = (s) => (/^qual/i.test(s || '') ? 'qual' : 'playoff');
const allianceOf = (station) => (/^red/i.test(station || '') ? 'red' : /^blue/i.test(station || '') ? 'blue' : '');

// One FTC Events schedule entry → our match doc (null if we're not in it).
export function fromSchedule(entry, event, tz, team = TEAM_NUMBER) {
  const teams = entry.teams || [];
  const us = teams.find((t) => Number(t.teamNumber) === team);
  if (!us) return null;
  const level = levelOf(entry.tournamentLevel);
  const number = Number(entry.matchNumber) || 0;
  const series = Number(entry.series) || 0;
  const alliance = allianceOf(us.station);
  const label = matchLabel(level, number, level === 'playoff' ? series : 0);
  const nums = (side) =>
    teams.filter((t) => allianceOf(t.station) === side && Number(t.teamNumber) !== team).map((t) => Number(t.teamNumber));
  return {
    id: matchId(event, label),
    event,
    label,
    level,
    number: level === 'playoff' ? series * 10 + number : number,
    time: zonedMs(entry.startTime, tz),
    alliance,
    partners: nums(alliance).slice(0, 3),
    opponents: nums(alliance === 'red' ? 'blue' : 'red').slice(0, 4),
    field: String(entry.field || '').slice(0, 8),
    source: 'api',
  };
}

// Any FTC Events schedule entry (ours or not) → one line of the event's
// full schedule (eventMatches/{event}.matches): both alliances' team
// numbers, the time, and the final score once it's played.
export function eventMatchOf(entry, tz, score = null) {
  const level = levelOf(entry.tournamentLevel);
  const number = Number(entry.matchNumber) || 0;
  const series = Number(entry.series) || 0;
  const side = (c) => (entry.teams || []).filter((t) => allianceOf(t.station) === c).map((t) => Number(t.teamNumber)).filter((n) => n > 0).slice(0, 4);
  return {
    label: matchLabel(level, number, level === 'playoff' ? series : 0),
    level,
    number: level === 'playoff' ? series * 10 + number : number,
    time: zonedMs(entry.startTime, tz),
    field: String(entry.field || '').slice(0, 8),
    red: side('red'),
    blue: side('blue'),
    score: score || null,
  };
}

// The event's matches a search finds: a team number ("32313", "#323"
// matches from the start), part of a team's name, or a match ("Q14", "p3").
export function searchEventMatches(list, query, names = new Map()) {
  const text = String(query || '').trim().toLowerCase().replace(/^#/, '');
  if (!text) return list || [];
  const isLabel = /^[qp]\d/.test(text);
  return (list || []).filter((m) => {
    if (isLabel) return String(m.label || '').toLowerCase().startsWith(text);
    return [...(m.red || []), ...(m.blue || [])].some(
      (n) => String(n).startsWith(text) || (!/^\d+$/.test(text) && String(names.get(n) || '').toLowerCase().includes(text)),
    );
  });
}

// A played match from FTC Events: the label it belongs to and the final
// scores, with each side's parts when FTC Events gives them (auto, teleop,
// and foul: the penalty points the other side gave it). Teleop here is
// what's left of the final score, so it includes endgame until endgameOf
// splits that out.
export function scoreOf(m) {
  const level = levelOf(m.tournamentLevel);
  const number = Number(m.matchNumber) || 0;
  const label = matchLabel(level, number, level === 'playoff' ? Number(m.series) || 0 : 0);
  if (m.scoreRedFinal == null && m.scoreBlueFinal == null) return null;
  const score = { red: Number(m.scoreRedFinal) || 0, blue: Number(m.scoreBlueFinal) || 0 };
  const part = (C) => {
    const auto = m[`score${C}Auto`];
    const foul = m[`score${C}Foul`];
    if (auto == null || foul == null || !Number.isFinite(Number(auto)) || !Number.isFinite(Number(foul))) return null;
    const teleop = score[C.toLowerCase()] - Number(auto) - Number(foul);
    return teleop >= 0 ? { auto: Number(auto), teleop, foul: Number(foul) } : null;
  };
  const red = part('Red');
  const blue = part('Blue');
  return { label, score: red && blue ? { ...score, parts: { red, blue } } : score };
}

// FTC Events' detailed scores (/scores/{event}/{level}) name their parts
// differently every season; the endgame total is the biggest number whose
// name says endgame and points. { label, red, blue } (null when not found).
export function endgameOf(entry) {
  if (!entry) return null;
  const level = levelOf(entry.matchLevel || entry.tournamentLevel);
  const number = Number(entry.matchNumber) || 0;
  const label = matchLabel(level, number, level === 'playoff' ? Number(entry.matchSeries ?? entry.series) || 0 : 0);
  const side = (c) => {
    const a = (entry.alliances || []).find((x) => String(x.alliance || '').toLowerCase() === c);
    if (!a) return null;
    const v = Object.entries(a)
      .filter(([k, x]) => /end_?game/i.test(k) && /points$/i.test(k) && Number.isFinite(x))
      .map(([, x]) => x);
    return v.length ? Math.max(...v) : null;
  };
  return { label, red: side('red'), blue: side('blue') };
}

// The endgame split out of teleop, when it fits (never more than teleop).
export function withEndgame(score, eg) {
  if (!score?.parts || !eg) return score;
  const parts = { ...score.parts };
  for (const c of ['red', 'blue']) {
    const e = eg[c];
    if (parts[c] && e != null && e >= 0 && e <= parts[c].teleop) parts[c] = { ...parts[c], teleop: parts[c].teleop - e, endgame: e };
  }
  return { ...score, parts };
}

// Our side of an official score, for the match log: { auto, teleop,
// endgame, foul, total (without the fouls), result }. Endgame stays in
// teleop (joined) when FTC Events didn't split it out.
export function officialOurs(score, alliance) {
  if (!score?.parts || (alliance !== 'red' && alliance !== 'blue')) return null;
  const p = score.parts[alliance];
  const other = alliance === 'red' ? 'blue' : 'red';
  if (!p) return null;
  const endgame = p.endgame ?? 0;
  const result = score[alliance] > score[other] ? 'win' : score[alliance] < score[other] ? 'loss' : 'tie';
  return { auto: p.auto, teleop: p.teleop, endgame, foul: p.foul, total: p.auto + p.teleop + endgame, joined: p.endgame == null, result };
}

// Our line in the event's rankings.
export function rankOf(rankings, team = TEAM_NUMBER) {
  const r = (rankings || []).find((x) => Number(x.teamNumber) === team);
  if (!r) return null;
  return {
    rank: Number(r.rank) || 0,
    wins: Number(r.wins) || 0,
    losses: Number(r.losses) || 0,
    ties: Number(r.ties) || 0,
    played: Number(r.matchesPlayed) || 0,
    of: (rankings || []).length,
  };
}

// "12345, 6789" or "12345 6789" → [12345, 6789] (team numbers only).
export function teamNumbers(text, max = 3) {
  return [
    ...new Set(
      String(text || '')
        .split(/[^0-9]+/)
        .map(Number)
        .filter((n) => n > 0 && n < 100000 && n !== TEAM_NUMBER),
    ),
  ].slice(0, max);
}

// The fast form at the event → a match doc (same id an FTC Events pull gives it).
// date and time are read in tz (the event's zone, see eventZone).
export function typedMatch({ event, level = 'qual', number, date, time, alliance, partners, opponents, tz = TEAM_TZ }) {
  const n = Math.max(1, Math.min(999, parseInt(number, 10) || 0));
  const label = matchLabel(level, n);
  return {
    id: matchId(event, label),
    event: String(event || '').trim().toUpperCase(),
    label,
    level,
    number: level === 'playoff' ? n * 10 + 1 : n,
    time: date && time ? zonedMs(`${date}T${time}`, tz) : null,
    alliance: alliance === 'red' || alliance === 'blue' ? alliance : '',
    partners: teamNumbers(partners, 3),
    opponents: teamNumbers(opponents, 4),
    source: 'typed',
  };
}

const byTime = (a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || (a.number || 0) - (b.number || 0);
export const sortMatches = (list) => [...list].sort(byTime);

// The match the pit is getting ready for: the first one that hasn't started
// yet (or started less than MATCH_WINDOW ago and has no score).
// A match that's done (the field has moved past it, see withDelay) is skipped.
export function nextMatch(matches, now) {
  return sortMatches(matches).find((m) => m.time && !m.done && (m.time > now || (!m.ours && m.time + MATCH_WINDOW > now))) || null;
}

// The match a score is most likely for: the latest one that has started and
// has no score yet.
export function matchToScore(matches, now) {
  return (
    sortMatches(matches)
      .filter((m) => m.time && m.time <= now && !m.ours)
      .at(-1) || null
  );
}

// When to leave for queueing: a time set by hand for this round, or the
// match time minus the lead.
export function queueTime(match, lead = QUEUE_LEAD, hand = null) {
  const key = roundKey(match, hand);
  if (hand?.at && hand.round === key) return hand.at;
  return match?.time ? match.time - (Number(lead) || QUEUE_LEAD) * 60000 : null;
}

// The "before queueing" checklist resets each round: ticks count only for the
// round they were made in. A round is a match, or a countdown started by hand
// when there's no match to go by.
export function roundKey(match, hand = null) {
  if (match) return match.id;
  return hand?.round?.startsWith('hand-') ? hand.round : 'free';
}

// Competition mode: on during a competition's days (team time), off by hand,
// or "On now" by hand, which lasts a day (onAt is when it was switched on) so
// a test can't be left on by accident. An "On now" that ran out, or was saved
// without a time, goes back to following the competition days. `comp` is the
// next competition ({ start, end? }, shared/competitions.js) or a plain day.
export const COMP_ON_FOR = 24 * 3600000;
export function competitionOn(mode, today, comp, onAt = 0, now = Date.now()) {
  if (mode === 'off') return false;
  if (mode === 'on' && onAt && now - onAt < COMP_ON_FOR) return true;
  if (!comp) return false;
  if (typeof comp === 'string') return today === comp;
  return !!comp.start && today >= comp.start && today <= lastDay(comp);
}
// The same from settings/team: its competitions (or the old single date).
export const competitionOnFor = (settings = {}, today, now = Date.now()) =>
  competitionOn(settings.compMode, today, nextCompetition(competitionList(settings), today), settings.compModeAt, now);
// The mode as it stands now: "on" only while its day lasts, else "auto".
export const compModeNow = (settings = {}, now = Date.now()) =>
  settings.compMode === 'on' && !(settings.compModeAt && now - settings.compModeAt < COMP_ON_FOR) ? 'auto' : settings.compMode || 'auto';

// The matches for one event (all of them while no event code is set); a match
// typed in without an event counts for any.
export function eventMatches(matches, code) {
  const want = String(code || '').toUpperCase();
  return want ? (matches || []).filter((m) => !m.event || m.event.toUpperCase() === want) : matches || [];
}

// ---------- running behind ----------

// Team management says how the field is doing (settings/team.compDelay:
// { mins, day, onField? }): which qualification match is on the field right
// now (the app works out how far behind that is), or a delay typed by hand.
// Every match that hasn't been played yet moves later by `mins`, everywhere:
// the pit screen, the countdowns, the queue alerts. Our qualification matches
// before the one on the field are done (`done`), score or not. It lasts only
// the team day it was set on, so a forgotten one can't move the next
// competition. The time as scheduled stays on the match as `was` (a match
// that has `was` or `done` is already handled, so doing a list twice changes
// nothing).
export const MAX_DELAY = 12 * 60;
const todays = (settings, today) => {
  const d = settings?.compDelay;
  return d?.day && d.day === today ? d : null;
};
export function delayOf(settings, today) {
  const mins = Math.round(Number(todays(settings, today)?.mins) || 0);
  return mins > 0 ? Math.min(MAX_DELAY, mins) : 0;
}
// The qualification match on the field (0 if nobody said).
export const onFieldOf = (settings, today) => Math.max(0, parseInt(todays(settings, today)?.onField, 10) || 0);
export function withDelay(matches, settings, today) {
  const mins = delayOf(settings, today);
  const field = onFieldOf(settings, today);
  if (!mins && !field) return matches || [];
  return (matches || []).map((m) => {
    if (!m.time || m.was || m.done || m.ours || m.result || m.score) return m;
    if (field && m.level === 'qual' && m.number < field) return { ...m, done: true };
    return mins ? { ...m, time: m.time + mins * 60000, was: m.time } : m;
  });
}

// When qualification match n was scheduled to start: FTC Events' full
// schedule (settings/team.compSchedule, saved by Pull from FTC Events) when
// it's there, else a straight line through our own qualification matches'
// scheduled times (between the two around it, or the average pace past the
// ends; 6 minutes a match with only one). { time, how: 'schedule' | 'ours' |
// 'estimate' } or null with nothing to go by.
export const DEFAULT_CYCLE = 6 * 60000;
export function scheduledTime(n, matches, settings) {
  n = parseInt(n, 10);
  if (!(n > 0)) return null;
  const sch = settings?.compSchedule;
  const code = settings?.compEvent?.code;
  if (sch?.times && (!code || !sch.event || sch.event === code)) {
    const t = Number(sch.times[n]);
    if (t > 0) return { time: t, how: 'schedule' };
  }
  const ours = [
    ...new Map(
      eventMatches(matches, code)
        .filter((m) => m.level === 'qual' && m.number > 0 && (m.was || m.time))
        .map((m) => [m.number, m.was || m.time]),
    ),
  ].sort((a, b) => a[0] - b[0]);
  if (!ours.length) return null;
  const exact = ours.find(([k]) => k === n);
  if (exact) return { time: exact[1], how: 'ours' };
  const [first, last] = [ours[0], ours.at(-1)];
  const pace = ours.length > 1 && last[1] > first[1] ? (last[1] - first[1]) / (last[0] - first[0]) : DEFAULT_CYCLE;
  const after = ours.findIndex(([k]) => k > n);
  let t;
  if (after > 0) {
    const [[n0, t0], [n1, t1]] = [ours[after - 1], ours[after]];
    t = t0 + ((t1 - t0) * (n - n0)) / (n1 - n0);
  } else if (after === 0) t = first[1] - pace * (first[0] - n);
  else t = last[1] + pace * (n - last[0]);
  return { time: Math.round(t / 60000) * 60000, how: 'estimate' };
}
// Minutes behind if match n is on the field at `now` (0 when on time or ahead).
export const behindBy = (scheduled, now) => Math.max(0, Math.min(MAX_DELAY, Math.round((now - scheduled) / 60000)));

// ---------- when we leave ----------

// An estimate of when the team heads home (settings/team.compLeave holds the
// pieces team management can change): the last qualification match (FTC
// Events' full schedule, else our own last one; plus the delay), then the
// time to finish it, alliance selection, playoffs if we're in them, awards,
// and packing up (`inPlayoffs`: 'yes', 'no' or 'auto'). Before alliance selection we can't know about playoffs, so
// "maybe" gives both times. `qualsEnd` typed by hand ({ day, time: 'HH:MM' },
// today only) replaces the schedule's.
export const LEAVE_STEPS = [
  ['lastMatch', 'Last match played and scored', 8],
  ['selection', 'Alliance selection', 20],
  ['playoffs', 'Playoffs', 90],
  ['awards', 'Awards', 30],
  ['packUp', 'Pack up and load out', 30],
];
export const leaveMins = (settings, id) => {
  const v = parseInt(settings?.compLeave?.[id], 10);
  const def = LEAVE_STEPS.find((x) => x[0] === id)?.[2] || 0;
  return Number.isFinite(v) && v >= 0 ? Math.min(600, v) : def;
};
export function leaveEstimate({ matches, settings = {}, today, tz }) {
  const code = settings.compEvent?.code;
  const leave = settings.compLeave || {};
  const delay = delayOf(settings, today) * 60000;
  const mine = eventMatches(matches, code);
  // Where the qualification matches end.
  let start = null;
  let how = '';
  // A typed end time is read in the zone it was typed in (saved with it), else the event's.
  const endTz = leave.qualsEnd?.tz || tz || eventZone(settings);
  const typed = leave.qualsEnd?.day === today && /^\d\d:\d\d$/.test(leave.qualsEnd?.time || '') ? zonedMs(`${today}T${leave.qualsEnd.time}`, endTz) : null;
  const sch = settings.compSchedule;
  const fromSchedule = sch?.times && (!code || !sch.event || sch.event === code) ? Math.max(0, ...Object.values(sch.times).map(Number).filter((t) => t > 0)) : 0;
  const ours = mine.filter((m) => m.level === 'qual' && (m.was || m.time)).map((m) => m.was || m.time);
  if (typed) [start, how] = [typed, 'typed'];
  else if (fromSchedule) [start, how] = [fromSchedule + delay, 'schedule'];
  else if (ours.length) [start, how] = [Math.max(...ours) + delay, 'ours'];
  if (!start) return null;
  // Playoffs: yes or no by hand; on its own, yes once we have a playoff match.
  const set = leave.inPlayoffs === 'yes' || leave.inPlayoffs === 'no' ? leave.inPlayoffs : 'auto';
  const playoffs = set !== 'auto' ? set : mine.some((m) => m.level === 'playoff') ? 'yes' : 'maybe';
  const steps = [];
  let at = start;
  for (const [id, label] of LEAVE_STEPS) {
    const mins = leaveMins(settings, id);
    if (id === 'playoffs' && playoffs === 'no') continue;
    const step = { id, label, mins, from: at, at: at + mins * 60000 };
    steps.push(step);
    at = step.at;
  }
  const playoffMins = steps.find((x) => x.id === 'playoffs')?.mins || 0;
  return {
    qualsEnd: start,
    how,
    playoffs,
    steps,
    leave: at,
    // Not in the playoffs after all: the same minus them.
    ...(playoffs === 'maybe' ? { leaveWithout: at - playoffMins * 60000 } : {}),
  };
}

// "45 min", "1 hr", "1 hr 15 min"
export function delayWords(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return [h && `${h} hr`, m && `${m} min`].filter(Boolean).join(' ') || '0 min';
}

// ---------- queue alert (D4) ----------

// The queue alert is sent once per match per person. If the match then moves
// by this much (a delay at the field), the new time gets its own alert.
export const ALERT_MOVED = 5 * 60000;
// The old single date's fallback (shared/competitions.js).
export { DEFAULT_COMPETITION_DATE };

// Minutes before the match to queue, as team management set it (1-60).
export const queueLeadOf = (settings) => Math.max(1, Math.min(60, Number(settings?.queueLead) || QUEUE_LEAD));

// The matches whose queue time has come: their queue time (match time minus
// the lead) is now or past, and the match hasn't started, has no score and
// isn't from another event. Nothing at all unless competition mode is on
// (the same rule that turns Today into the pit screen), and nothing without
// a match time. `today` is the team's day for `now`. A delay (running
// behind) moves the match and its queue time; the moved time is a new alert.
export function queueAlertsDue({ matches, settings = {}, now, today }) {
  if (!competitionOnFor(settings, today, now)) return [];
  const lead = queueLeadOf(settings);
  return sortMatches(eventMatches(withDelay(matches, settings, today), settings.compEvent?.code))
    .filter((m) => m.time && !m.done && !m.ours && !m.result && !m.score && m.time > now && queueTime(m, lead) <= now)
    .map((m) => ({ match: m, queueAt: queueTime(m, lead), minutes: Math.max(1, Math.round((m.time - now) / 60000)) }));
}

// Has this person already been told about the match at this time?
export const alreadyAlerted = (prev, matchTime) => !!prev && Math.abs((Number(prev.time) || 0) - matchTime) < ALERT_MOVED;

// "Match 12" for qual 12, "Playoff match 3" for P3.
export function matchWords(m) {
  if (m.level === 'qual' || /^q/i.test(m.label || '')) return `Match ${m.number || String(m.label).replace(/\D/g, '')}`;
  return `Playoff match ${String(m.label || '').replace(/^p/i, '')}`;
}

// The notification text: "Match 12 in 20 min" / "Time to queue — start the checklist".
export function queueAlertText(m, minutes) {
  return { title: `${matchWords(m)} in ${minutes} min`, body: 'Time to queue — start the checklist' };
}
