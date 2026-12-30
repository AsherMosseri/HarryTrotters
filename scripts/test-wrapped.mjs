// Season Wrapped (4.0, functions/shared/wrapped.js): the season window, the
// stat math (hours, streaks, busiest day, top area, best month, worked with
// most, emoji), renames, empty and late-joiner people, privacy (private
// channels, deleted messages, no DMs), the titles, the story's slides (no
// ranks anywhere), the share card, and demo mode's copy of the calls
// (src/data/demoWrapped.js).
import * as W from '../functions/shared/wrapped.js';
import { teamDay, teamMidnight } from '../functions/shared/coins.js';
import { resultOf } from '../functions/shared/arcadeHome.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const H = 3600000;
// A time on a team day (New York).
const at = (day, h, m = 0) => teamMidnight(day) + h * H + m * 60000;
const shift = (person, day, h, hours, extra = {}) => ({ person, start: at(day, h), end: at(day, h + hours), ...extra });

// ---------- the season window ----------
const dec16 = at('2026-12-16', 12);
eq(W.seasonFloor(dec16), '2026-08-01', 'the season floor is August 1 of the FTC season (shared/matches.js seasonOf)');
eq(W.seasonFloor(at('2027-04-20', 12)), '2026-08-01', 'in April it is still last August');
eq(W.defaultStart(dec16), '2026-08-01', 'no shifts yet: August 1');
eq(W.defaultStart(dec16, at('2026-09-08', 16)), '2026-09-08', 'the first shift of the season sets the start');
eq(W.defaultStart(dec16, at('2026-07-20', 16)), '2026-08-01', 'a shift before August does not');
const win = W.seasonWindow('2026-09-08', dec16);
eq([win.from, win.to, win.sid, win.days], ['2026-09-08', '2026-12-16', '2026', 100], 'the window: start to today, the season id, 100 days');
eq(win.fromMs, teamMidnight('2026-09-08'), 'it starts at the team’s midnight');
ok(win.toMs <= dec16, 'it ends now (nothing from the future)');
eq(W.seasonWindow('2026-12-17', dec16).error, 'The start can’t be in the future.', 'a start in the future is refused');
eq(!!W.seasonWindow('2025-01-01', dec16).error, true, 'a start more than a season ago is refused');
eq(!!W.seasonWindow('2026-02-30', dec16).error, true, 'a day that is not a day is refused');
eq(!!W.seasonWindow('nope', dec16).error, true, 'not a day');
eq(W.rangeText('2026-09-08', '2027-04-20'), 'Sep 8, 2026 – Apr 20, 2027', 'the dates on the first slide');
eq(W.seasonIdOf('2027-01-03'), '2026', 'January is still the 2026 season');

// ---------- emoji ----------
eq(W.emojisIn('hi 👍🏽 ok 🎉🎉 ❤️ ❤ #1 1️⃣ text'), ['👍', '🎉', '🎉', '❤️', '❤️'], 'emoji in a text: skin tones folded, ❤ and ❤️ the same, no keycaps or digits');
eq(W.emojisIn(''), [], 'no text, no emoji');
eq(W.emojisIn('👨‍👩‍👧 family'), ['👨‍👩‍👧'], 'a family is one emoji');

// ---------- the math ----------
const ASH = 'Asher Mosseri';
const MIA = 'Mia Chen';
const LEO = 'Leonard Brandt';
const NEW = 'Nova Quinn';
const NONE = 'Zed Idle';
const people = [ASH, MIA, LEO, NEW, NONE];
// Asher: Mon–Fri Sep 14–18 (a school week), Tue Sep 22 (Mon the 21st is a day
// off: it doesn't break the streak), then Nov 2 (a long gap).
const shifts = [
  shift(ASH, '2026-09-14', 16, 2, { subteam: 'Programming' }),
  shift(ASH, '2026-09-15', 16, 2, { subteam: 'Programming' }),
  shift(ASH, '2026-09-16', 16, 3, { subteam: 'Programming' }),
  shift(ASH, '2026-09-16', 17, 1, { subteam: 'Programming' }), // overlaps: counts once
  shift(ASH, '2026-09-17', 16, 2, { subteam: 'Programming' }),
  shift(ASH, '2026-09-18', 16, 2, { subteam: 'Programming' }),
  shift(ASH, '2026-09-22', 16, 2),
  shift(ASH, '2026-11-02', 15, 5),
  // Mia: with Asher on the 14th and 16th, and at night in October.
  shift(MIA, '2026-09-14', 16, 2),
  shift(MIA, '2026-09-16', 17, 2),
  shift(MIA, '2026-10-05', 19, 4),
  shift(MIA, '2026-10-06', 20, 3),
  shift(MIA, '2026-10-07', 20, 3),
  shift(MIA, '2026-10-08', 20, 3),
  // Leonard: one shift before the season (doesn't count) and one in it.
  shift(LEO, '2026-08-20', 16, 4),
  shift(LEO, '2026-09-16', 16, 1),
  // Nova joined in November.
  shift(NEW, '2026-11-20', 16, 2),
  // Someone not on the roster: never counted.
  shift('Stranger', '2026-09-14', 16, 8),
];
const tasks = [
  { status: 'done', completedAt: at('2026-09-15', 18), assignees: [ASH, MIA] },
  { status: 'done', completedAt: at('2026-09-17', 18), assignees: [ASH, ASH] },
  { status: 'done', completedAt: at('2026-09-17', 18), assignees: [ASH], deletedAt: 1 },
  { status: 'todo', completedAt: at('2026-09-17', 18), assignees: [ASH] },
  { status: 'done', completedAt: { toMillis: () => at('2026-08-10', 18) }, assignees: [ASH] },
];
const logs = [
  { person: ASH, day: '2026-09-22', areas: ['cad'], photos: [{}, {}], workedWith: [LEO] },
  { person: ASH, day: '2026-11-02', areas: ['cad', 'electrical'], photos: [], workedWith: [] },
  { person: MIA, day: '2026-07-01', areas: ['coding'], photos: [{}] },
];
const msg = (conv, by, day, text, extra = {}) => ({ conv, by, at: at(day, 18), text, ...extra });
const messages = [
  msg('general', ASH, '2026-09-14', 'go team 🎉🎉'),
  msg('general', ASH, '2026-09-15', 'nice 🎉 👍'),
  msg('general', ASH, '2026-09-16', 'deleted 😈😈😈😈', { deleted: true }),
  msg('general', ASH, '2026-09-16', '/slots 20', { cmd: { name: 'slots' } }),
  msg('general', 'Trotbot', '2026-09-16', '🤖🤖🤖', { bot: true }),
  msg('secret', ASH, '2026-09-17', 'private 🍕🍕', { priv: true }),
  msg('secret', MIA, '2026-09-17', 'private hi 🍕', { priv: true }),
  msg('general', MIA, '2026-09-18', 'hello', { reactions: { '🔥': { u1: ASH, u2: MIA }, ':party:': { u1: ASH } }, photo: true }),
  msg('general', MIA, '2026-09-18', 'gone', { deleted: true, reactions: { '😂': { u1: ASH } } }),
  msg('general', ASH, '2026-07-01', 'before the season 🎃🎃🎃🎃🎃'),
];
const arcade = [
  { id: 'a1', at: at('2026-10-01', 18), by: ASH, cmd: { name: 'slots', net: 50, game: {} } },
  { id: 'a2', at: at('2026-10-02', 18), by: ASH, cmd: { name: 'slots', net: 20, game: {} } },
  { id: 'a3', at: at('2026-10-02', 19), by: ASH, cmd: { name: 'dice', net: -10, game: {} } },
  { id: 'a4', at: at('2026-10-03', 18), by: MIA, cmd: { name: 'rps', status: 'done', game: { a: MIA, b: ASH, winner: MIA, bet: 5 } } },
  { id: 'a5', at: at('2026-10-03', 19), by: MIA, cmd: { name: 'rps', status: 'done', game: { a: MIA, b: ASH, winner: MIA, bet: 5 } }, deleted: true },
];
const scout = [
  { createdBy: MIA, createdAt: { toMillis: () => at('2026-11-14', 10) }, team: 1234 },
  { createdBy: MIA, createdAt: { toMillis: () => at('2026-11-14', 11) }, team: 1234 },
  { createdBy: MIA, createdAt: { toMillis: () => at('2026-11-14', 12) }, team: 5678 },
  { createdBy: LEO, createdAt: { toMillis: () => at('2026-11-14', 12) }, team: 999 },
];
const runs = [
  { createdBy: LEO, date: '2026-11-14', type: 'match', drivers: [ASH], auto: 20, teleop: 60, endgame: 15, matchNumber: 'Q4' },
  { createdBy: LEO, date: '2026-11-14', type: 'match', drivers: [ASH], auto: 30, teleop: 70, endgame: 20, matchNumber: 'Q9' },
  { createdBy: ASH, date: '2026-10-10', type: 'practice', drivers: [ASH], auto: 50, teleop: 90, endgame: 30 },
];
const competitions = [
  { name: 'Qualifier One', start: '2026-11-14' },
  { name: 'Later Event', start: '2027-01-30' },
];
const input = {
  window: win,
  people,
  shifts,
  tasks,
  logs,
  messages,
  arcade,
  resultOf,
  scout,
  runs,
  competitions,
  pets: { [ASH]: { name: 'Bolt', species: 'cat', level: 7, stage: 'grown' } },
  petGames: { [MIA]: { game: 'hop', name: 'Pet Hop', value: 42, text: '42' } },
  coins: { [ASH]: 340 },
};
const r = W.computeWrapped(input);
const a = r.people[ASH];
const m = r.people[MIA];

// Hours.
eq(a.lab.ms, (2 + 2 + 3 + 2 + 2 + 2 + 5) * H, 'Asher: overlapping shifts count once (18 h)');
eq(a.lab.days, 7, 'Asher: 7 days at the lab');
eq(r.people[LEO].lab.ms, H, 'a shift before the season start does not count');
eq(Object.keys(r.people).includes('Stranger'), false, 'someone not on the roster gets no Wrapped');
// Streaks.
eq(a.lab.streakDays, 6, 'Asher: 6 school days in a row (the weekend doesn’t break it)');
eq(a.lab.streakWeeks, 2, 'Asher: 2 weeks in a row');
// Busiest day, area, months.
eq(a.lab.busiest, { day: '2026-11-02', ms: 5 * H }, 'Asher’s busiest day');
eq(a.lab.topArea.id, 'coding', 'top area: Programming shifts are Coding');
eq(a.lab.areas.map((x) => [x.id, x.ms / H]), [['coding', 11], ['cad', 4.5], ['electrical', 2.5]], 'a log’s areas share that day’s time; a shift’s subteam otherwise');
eq(a.lab.months.map((x) => [x.month, x.ms / H]), [['2026-09', 13], ['2026-11', 5]], 'hours per month');
eq(a.lab.bestMonth.month, '2026-09', 'best month');
eq(m.lab.nightShare, 76, 'Mia’s night share: 13 of 17 hours after 7 PM');
eq(m.title.id, 'owl', 'Mia: mostly nights → The Night Owl');
// Worked with.
eq(a.work.withMost.map((x) => x.name), [MIA, LEO], 'Asher worked most with Mia (lab time together), then Leonard (time and a log)');
eq(a.work.withMost[0].ms, 4 * H, 'Asher and Mia were at the lab together 4 hours');
eq(a.work.withMost[1].ms, H + H / 2, 'Asher and Leonard: 1 h together plus a log that names him');
// Tasks, logs, photos.
eq(a.work.tasks, 2, 'Asher finished 2 tasks (deleted, not done and before the season don’t count; one task once)');
eq(m.work.tasks, 1, 'Mia shared one');
eq(a.work.logs, 2, 'Asher wrote 2 logs in the season');
eq(m.work.logs, 0, 'a log before the season doesn’t count');
eq(a.work.photos, 2, 'log photos');
eq(m.work.photos, 1, 'a chat photo counts');
// Chat.
eq(a.fun.messages, 3, 'Asher: his own messages, private channel included; not deleted, not commands, not before the season');
eq(m.fun.messages, 2, 'Mia: her two (a deleted one never counts)');
eq(a.fun.topEmoji, { e: '🎉', n: 3 }, 'Asher’s most-used emoji (deleted messages and before the season left out)');
eq(a.fun.reactions, 1, 'reactions given: real emoji, on messages that are still there');
eq(a.fun.emoji.map((x) => x.e), ['🎉', '🍕', '👍', '🔥'], 'his emoji in order (the private channel’s are his own)');
eq(r.team.messages, 3, 'team messages count only channels everyone can see');
// Arcade, coins, pets.
eq(a.fun.arcadeWins, 2, 'Asher: two slots wins');
eq(a.fun.arcadeBest.game, 'slots', 'his best Arcade game');
eq(m.fun.arcadeWins, 1, 'Mia: one rps win (the deleted card doesn’t count)');
eq(a.fun.coins, 340, 'coins earned come from the server’s read');
eq(a.fun.pet.name, 'Bolt', 'his pet');
eq(m.fun.petGame.text, '42', 'her favorite pet game');
// Competition.
eq([m.comp.scouted, m.comp.teams], [3, 2], 'Mia scouted 3 matches of 2 teams');
eq(r.team.teamsScouted, 3, 'the team scouted 3 teams');
eq(r.people[LEO].comp.matchLogs, 2, 'Leonard logged 2 matches');
eq(a.comp.best.total, 120, 'Asher drove the team’s best match (120)');
eq(m.comp.best?.total, 120, 'Mia was at the event (scouting): the best match she was part of');
eq(a.comp.events.map((e) => e.name), ['Qualifier One'], 'Asher drove at Qualifier One');
eq(m.comp.events.map((e) => e.name), ['Qualifier One'], 'Mia scouted there');
eq(r.people[NEW].comp.events, [], 'Nova wasn’t there');
eq(r.team.events.map((e) => e.name), ['Qualifier One'], 'the team’s events (only ones that happened)');
eq([r.team.matches, r.team.practice, r.team.best.total], [2, 1, 120], 'team matches, practice runs, best score');
eq(r.team.tasks, 2, 'team tasks');
eq(r.team.busiest.day, '2026-09-16', 'busiest team day: the most people');
eq(r.team.busiest.people, 3, 'three people that day');

// Empty and late.
eq(r.people[NONE].empty, true, 'nobody with nothing is empty');
eq(r.people[NEW].late, true, 'Nova joined in November: late');
eq(a.late, false, 'Asher was there from the start');
eq(r.team.people, 4, 'the team: 4 people who did something');

// ---------- renames ----------
// The server renames everything before it gets here; computeWrapped counts
// what it's given. An old name never shows up as its own person.
{
  const rename = (n) => (n === 'Mia Chenn' ? MIA : n);
  const fixed = W.computeWrapped({ ...input, shifts: shifts.map((s) => ({ ...s, person: rename(s.person === MIA ? 'Mia Chenn' : s.person) })) });
  eq(fixed.people[MIA].lab.ms, m.lab.ms, 'renamed shifts count under the current name');
}

// ---------- titles ----------
eq(a.title.id in W.TITLES, true, 'a known title');
const avg = W.averages(Object.values(r.people).filter((p) => !p.empty));
eq(W.titleFor(r.people[NONE], avg).id, 'spark', 'nothing much: The Spark (kind)');
eq(r.people[LEO].title.id, 'spark', 'one hour: The Spark');
for (const t of Object.values(W.TITLES)) ok(!/rank|last|worst|least|#\d|top \d|lowest|behind/i.test(`${t.name} ${t.line}`), `title “${t.name}” never ranks`);

// ---------- the story ----------
const slides = W.slidesFor(a, r.team, win);
const ids = slides.map((s) => s.id);
eq(ids[0], 'intro', 'it starts with the intro');
eq(slides[0].from, '2026-09-08', 'the intro has the season’s dates');
eq(ids.slice(-2), ['title', 'summary'], 'it ends with your title and your summary card');
eq(ids.indexOf('lab-guess') < ids.indexOf('lab-hours'), true, 'guess first, then the reveal');
const order = ['intro', 'lab', 'work', 'comp', 'fun', 'team', 'end'];
eq(slides.map((s) => order.indexOf(s.group)).every((g, i, l) => i === 0 || g >= l[i - 1]), true, 'Lab time, Work, Competition, Fun, then the team, then you');
eq(new Set(slides.map((s) => s.kind)).size >= 12, true, `lots of different slide kinds (${new Set(slides.map((s) => s.kind)).size})`);
const g = slides.find((s) => s.id === 'lab-guess');
eq(slides.find((x) => x.id === 'lab-hours').days, 7, 'the hours slide keeps the number of days');
eq(g.choices.includes(g.answer) && g.choices.length === 3 && new Set(g.choices).size === 3, true, 'three different guesses, one right');
eq(W.guessChoices(18 * H, ASH), W.guessChoices(18 * H, ASH), 'the same guesses every time');
const leoIds = W.slidesFor(r.people[LEO], r.team, win).map((s) => s.id);
eq(['lab-streak', 'lab-month', 'work-tasks', 'fun-pet', 'fun-arcade'].some((id) => leoIds.includes(id)), false, 'Leonard: empty slides are left out');
const noneIds = W.slidesFor(r.people[NONE], r.team, win).map((s) => s.id);
eq(noneIds.includes('warm'), true, 'nothing at all: a warm slide instead of zeros');
eq(noneIds.some((id) => /^(lab|work|comp|fun)-/.test(id)), false, 'and no slides of zeros');
eq(W.slidesFor(r.people[NEW], r.team, win)[0].late, true, 'a late joiner’s intro says so');
eq(W.slidesFor(null, r.team, win).map((s) => s.id).includes('warm'), true, 'someone with no Wrapped doc still gets a warm story and the team’s');
// No ranks: nothing anywhere compares people.
const words = JSON.stringify([slides, W.slidesFor(m, r.team, win), W.teamNumbers(r.team)]);
ok(!/\brank|#\d|you were \d|top \d+%|out of \d+ people|\blast place|\bworst\b|\bleast\b/i.test(words), 'no ranks or comparisons with others in any slide');
ok(!/withMost":\[\{"name":"Asher/.test(JSON.stringify(W.slidesFor(m, r.team, win).filter((s) => s.group === 'team'))), 'team slides name nobody');
eq(W.teamNumbers(r.team).every(([, v]) => v !== '0'), true, 'the season in numbers leaves out zeros');

// ---------- the team part ----------
// The team's emoji: only channels everyone can see (the private 🍕 never counts).
eq(r.team.topEmoji, { e: '🎉', n: 3 }, 'the team’s emoji: 🎉 from the public channel');
eq(r.team.emoji.some((x) => x.e === '🍕'), false, 'a private channel’s emoji never count toward the team');
eq(r.team.emoji.some((x) => x.e === '😂' || x.e === '😈' || x.e === '🤖'), false, 'deleted messages and bots never count toward the team’s emoji');
// Drive the season: from the first lab day to the day Wrapped opened.
eq(r.team.firstDay, '2026-09-14', 'the team’s first lab day in the season');
eq(r.team.tasksByDay, { '2026-09-15': 1, '2026-09-17': 1 }, 'tasks finished each day (deleted and not-done ones left out)');
eq(r.team.matchesByDay, { '2026-11-14': 2 }, 'matches played each day');
eq(r.team.bestTaskDay?.n, 1, 'the most tasks finished in one day');
eq(r.team.topMonth?.month, '2026-09', 'the month with the most hours');
const drive = W.driveFor(r.team, win);
eq([drive.from, drive.to], ['2026-09-14', win.to], 'the road runs from the first lab day to the day Wrapped opened');
eq(drive.moments[0].id, 'first', 'it starts at the first lab day');
eq(drive.moments.at(-1).id, 'end', 'and ends on the day Wrapped opened');
eq(drive.moments.map((x) => x.day).every((d, i, l) => i === 0 || d >= l[i - 1]), true, 'moments sit along the road by date');
eq(drive.moments.some((x) => x.id === 'tasks'), false, 'no “most tasks in a day” for a single task');
ok(drive.moments.some((x) => x.id.startsWith('event-')), 'each competition is on the road');
eq([drive.totals.tasks, drive.totals.matches], [2, 2], 'the dashboard ends on the team’s totals');
// Competition results come from Competitions’ results (pastResults).
{
  const withRes = W.computeWrapped({ ...input, competitions: [{ name: 'Qualifier One', start: '2026-11-14', code: 'QONE' }], results: { QONE: { rank: { rank: 4, of: 20, wins: 4, losses: 1, ties: 0 } } } });
  eq(withRes.team.events[0].result, { rank: 4, of: 20, wins: 4, losses: 1, ties: 0 }, 'the team’s result at an event');
  const mo = W.driveFor(withRes.team, win).moments.find((x) => x.id.startsWith('event-'));
  ok(/4th of 20/.test(mo.line) && /4-1/.test(mo.line), `the road says how we did (${mo.line})`);
  eq(W.computeWrapped({ ...input, results: { QONE: { rank: { rank: 4 } } } }).team.events[0].result, undefined, 'no result without the event’s code');
}
// Build the robot: seven parts, each a team number.
const parts = W.robotParts(r.team);
eq(parts.map((x) => x.id), ['chassis', 'wheels', 'battery', 'arm', 'claw', 'camera', 'sign'], 'seven robot parts');
eq(parts.find((x) => x.id === 'battery').value, W.hoursNum(r.team.ms), 'the battery is the team’s hours');
eq(parts.find((x) => x.id === 'wheels').value, '2', 'the wheels are matches played');
eq(W.robotParts({ ...r.team, teamsScouted: 0 }).find((x) => x.id === 'claw').line, 'Ready to grab some notes.', 'a zero gets a kind line');
eq(W.robotParts({ ...r.team, ms: 1234.4 * H }).find((x) => x.id === 'battery').value, '1,234', 'big hours with a comma');
// Team trivia: three questions, believable wrong answers, never the right one twice.
const quiz = W.triviaFor(r.team, ASH);
eq(quiz.length, 3, 'three questions');
for (const q of quiz) {
  eq(q.choices.length, 3, `“${q.q}” has three choices`);
  eq(new Set(q.choices).size, 3, `“${q.q}”: all different`);
  eq(q.choices.filter((c) => c === q.answer).length, 1, `“${q.q}”: the right answer once`);
}
eq(JSON.stringify(W.triviaFor(r.team, ASH)), JSON.stringify(quiz), 'the same questions every time');
for (const right of [1, 2, 3, 7, 19, 20, 21, 100, 120, 999]) {
  const q = W.triviaFor({ ...r.team, busiest: null, topEmoji: null, best: { total: right }, months: [] }, 'k').find((x) => x.id === 'best');
  eq(new Set(q.choices).size === 3 && q.choices.includes(String(right)), true, `best score ${right}: three different choices`);
}
eq(W.triviaFor({ ...r.team, busiest: null, topEmoji: null, best: null, months: [], ms: 0, tasks: 0 }, 'k'), [], 'no data, no trivia');
// Tap your teammates: name, title and emoji only, never sorted, no numbers.
eq(r.team.crew.length, 4, 'everyone with a Wrapped is in the crew');
eq(r.team.crew.some((c) => c.name === NONE), false, 'someone with an empty Wrapped isn’t');
eq(r.team.crew.every((c) => Object.keys(c).sort().join() === 'emoji,name,title'), true, 'the crew has only name, title and emoji');
eq(r.team.crew.find((c) => c.name === ASH).title, a.title.name, 'with their title');
{
  const many = Array.from({ length: 12 }, (_, i) => `P${String(i).padStart(2, '0')}`);
  const sh = W.shuffled(many, 'crew-x');
  eq([...sh].sort(), many, 'a shuffle keeps everyone');
  ok(sh.join() !== many.join() && sh.join() !== [...many].reverse().join(), 'and isn’t sorted');
}
// The mosaic: lab log photos, newest first, only links that work.
{
  const ph = (u) => ({ url: u });
  const plogs = [
    { person: ASH, day: '2026-09-20', at: 1, photos: [ph('https://x.test/a.jpg'), ph('javascript:alert(1)')] },
    { person: MIA, day: '2026-10-02', at: 5, photos: [{ thumbUrl: 'https://x.test/b-small.jpg', url: 'https://x.test/b.jpg' }, ph('https://x.test/a.jpg')] },
    { person: MIA, day: '2026-10-02', at: 9, photos: [ph('data:image/png;base64,iVBORw0KGgo=')] },
    { person: ASH, day: '2026-07-01', photos: [ph('https://x.test/old.jpg')] },
    { person: 'Stranger', day: '2026-10-03', photos: [ph('https://x.test/stranger.jpg')] },
    { person: ASH, day: '2026-10-04', photos: [ph('http://x.test/plain.jpg'), ph('data:text/html,hi'), null, {}] },
  ];
  const pr = W.computeWrapped({ ...input, logs: plogs });
  eq(pr.team.photoUrls, ['data:image/png;base64,iVBORw0KGgo=', 'https://x.test/b-small.jpg', 'https://x.test/a.jpg'], 'newest first, small pictures first, no repeats, only https or images, only in the season');
  const lots = [{ person: ASH, day: '2026-09-20', photos: Array.from({ length: 80 }, (_, i) => ph(`https://x.test/${i}.jpg`)) }];
  eq(W.photoList(lots).length, W.MOSAIC_MAX, `up to ${W.MOSAIC_MAX} photos`);
  const mo = W.slidesFor(pr.people[ASH], pr.team, win).find((x) => x.kind === 'mosaic');
  eq(mo.photos, pr.team.photoUrls, 'the mosaic slide shows them');
}
const teamKinds = slides.filter((x) => x.group === 'team').map((x) => x.kind);
eq(teamKinds, ['drive', 'build', 'trivia', 'crew', 'mosaic'], 'the team part: drive, build, trivia, teammates, then the photo mosaic');
ok(!/"(ms|hours|tasks|days|messages|logs)":/.test(JSON.stringify(slides.find((x) => x.kind === 'crew'))), 'the teammates slide has no one’s numbers');
// Words.
eq(W.hoursLines(112 * H, 'x').inDays, 'That’s 4.7 whole days.', '112 hours is 4.7 days');
eq(W.hoursLines(112 * H, 'x').compare, 'Or 56 movies back to back.', 'and 56 movies');
eq(W.hoursLines(112 * H, 'x').tease.length > 0, true, 'and a tease');
eq(W.hoursNum(112.04 * H), '112', 'big hours without a decimal');
eq(W.hoursNum(12.36 * H), '12.4', 'small hours with one');
eq(W.tasksLines(30).compare, 'Stacked like pizza boxes, that’s 5 feet of done.', 'tasks as pizza boxes');
eq(W.messagesLines(560).startsWith('About 20 pages'), true, 'messages as pages');

// ---------- the share card ----------
const card = W.shareCard(a, { sid: '2026', from: win.from, to: win.to });
eq([card.kind, card.title, card.open, card.button], ['wrapped', 'Season Wrapped 2026', 'wrapped', 'Watch yours'], 'the card names the season and opens Wrapped');
eq(card.line, `Asher’s season: ${a.title.name}`, 'the card’s line: first name and title');
eq(card.stats.length > 0 && card.stats.length <= 4, true, 'up to four top stats');
eq(card.stats[0], { icon: '⏱️', value: '18', label: 'hours at the lab' }, 'from the stored numbers');
eq(W.shareMsgId('2026', 'asher-mosseri'), 'wrapped-2026-asher-mosseri', 'one share per person per place (the id)');
eq(W.newsCard({ sid: '2026', from: 'a', to: 'b' }).news, true, 'Trotbot’s post');
eq(W.openNote({ sid: '2026' }).open, 'wrapped', 'the notification opens Wrapped');

// ---------- privacy: what the server reads ----------
{
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../functions/wrapped.js', import.meta.url), 'utf8');
  ok(!/collection\(['`]dms|dms\/\$\{[^}]+\}\/messages|collectionGroup/.test(src.replace(/place\.col/g, '')), 'the server never reads DM messages (or every messages collection at once)');
  ok(/if \(m\.deleted\) continue;/.test(src), 'deleted messages are skipped when read');
  ok(/if \(!who\.admin\) return note\('Only team management can do that\.'\);\s*const now = clock\(\);\s*const s = await openState/.test(src), 'preview is team management only');
  ok(/async function open\(body, who\) \{\s*if \(!who\.admin\)/.test(src), 'open is team management only');
  ok(/async function close\(who\) \{\s*if \(!who\.admin\)/.test(src), 'close is team management only');
  ok(/if \(!\(await v4For\(who\.me\)\)\) return note\(SOON\)/.test(src), 'Coming soon without 4.0');
}

// ---------- demo mode ----------
{
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const { demoWrapped, seasonData } = await import('../src/data/demoWrapped.js');
  const now = at('2027-04-20', 12);
  const roster = [ASH, 'Daniel Reyes', 'Owen Parker', 'Leonard Brandt', 'Emma Novak', 'Priya Mehta'];
  const d1 = seasonData(roster, W.seasonWindow('2026-09-08', now));
  const d2 = seasonData(roster, W.seasonWindow('2026-09-08', now));
  eq(JSON.stringify(d1.shifts.slice(0, 5)), JSON.stringify(d2.shifts.slice(0, 5)), 'the made-up season is the same every time');
  const full = W.computeWrapped({ ...d1, resultOf });
  ok(full.people[ASH].lab.ms > 60 * H, 'the demo season has real numbers');
  eq(full.people['Priya Mehta'].late, true, 'one demo teammate joined late');
  let state = { controls: { v4Live: true } };
  const api = demoWrapped({ get: () => state, commit: () => {}, uid: () => 'x', v4For: (n) => state.controls.v4Live || n === ASH, roster: () => roster, now: () => now });
  const mgr = { name: ASH, admin: true };
  const mem = { name: 'Leonard Brandt', admin: false };
  eq((await api.wrapped({ action: 'mine' }, mem)).note.title, 'Not yet.', 'demo: nothing before it opens');
  eq((await api.wrapped({ action: 'preview' }, mem)).note.title, 'Only team management can do that.', 'demo: preview is team management only');
  const p = await api.wrapped({ action: 'preview' }, mgr);
  eq(p.ok && p.start, '2026-09-12', 'demo: the preview’s default start is the first shift (the made-up kickoff)');
  eq(Object.keys(p.people).length, roster.length, 'demo: everyone in the preview');
  eq((await api.wrapped({ action: 'open', start: '2026-09-08' }, mem)).note.title, 'Only team management can do that.', 'demo: open is team management only');
  const o = await api.wrapped({ action: 'open', start: '2026-09-08' }, mgr);
  eq(o.ok && o.win.sid, '2026', 'demo: opened');
  eq((await api.wrapped({ action: 'open', start: '2026-09-08' }, mgr)).already, true, 'demo: a second tap finds it open');
  eq((state.chat?.general || []).filter((x) => x.id === 'wrapped-2026').length, 1, 'demo: one Trotbot post in #general');
  eq((state.inbox || []).filter((x) => x.open === 'wrapped').length > 0, true, 'demo: everyone is told');
  const mine = await api.wrapped({ action: 'mine' }, mem);
  eq([mine.ok, mine.me.name, mine.watched], [true, 'Leonard Brandt', false], 'demo: your own Wrapped');
  await api.wrapped({ action: 'watched' }, mem);
  eq((await api.wrapped({ action: 'mine' }, mem)).watched, true, 'demo: watched once');
  const s1 = await api.wrapped({ action: 'share', conv: 'general' }, mem);
  const s2 = await api.wrapped({ action: 'share', conv: 'general' }, mem);
  eq([s1.ok, s2.already], [true, true], 'demo: one share per place');
  eq((await api.wrapped({ action: 'share', conv: 'parts' }, mem)).note?.title, 'Not here.', 'demo: only #general or a DM');
  eq((await api.wrapped({ action: 'close' }, mgr)).ok, true, 'demo: closed');
  eq((await api.wrapped({ action: 'mine' }, mem)).note.title, 'Not yet.', 'demo: closed, nothing to watch');
  state.controls.v4Live = false;
  eq((await api.wrapped({ action: 'mine' }, mem)).note.title, 'Coming soon.', 'demo: Coming soon without 4.0');
}

// ---------- what can't be opened: a season that starts today, or holds nothing ----------
{
  const nothing = W.computeWrapped({ window: win, people, resultOf }).team;
  const some = W.computeWrapped({ window: win, people, shifts, resultOf }).team;
  eq([W.emptySeason(nothing), W.emptySeason(some), W.emptySeason(null)], [true, false, true], 'a season with nothing in it, and one with lab hours');
  eq(W.emptySeason(W.computeWrapped({ window: win, people, resultOf, messages: [{ conv: 'general', by: MIA, at: at('2026-09-20', 12), text: 'hi' }] }).team), false, 'one message is something');
  ok(/today/.test(W.openProblem(W.seasonWindow('2026-12-16', dec16), some)), 'a season that starts today can’t open');
  ok(/Nothing happened/.test(W.openProblem(win, nothing)), 'nor one with nothing in it');
  eq(W.openProblem(win, some), '', 'a real one can');
  eq(W.openProblem(win), '', 'before the numbers are worked out, only the day counts');
  const { demoWrapped } = await import('../src/data/demoWrapped.js');
  const now = at('2027-04-20', 12);
  const state = {};
  const api = demoWrapped({ get: () => state, commit: () => {}, uid: () => 'x', v4For: () => true, roster: () => [ASH, MIA], now: () => now });
  const r = await api.wrapped({ action: 'open', start: '2027-04-20' }, { name: ASH, admin: true });
  ok(/today/.test(r.note?.title), 'demo: opening a season that starts today is refused');
  eq([state.wrapped, state.chat, state.inbox], [undefined, undefined, undefined], 'and nothing opened, was posted or told');
}

// ---------- when team management's card is on the Roster ----------
eq(W.wrappedSeason(Date.parse('2026-12-28T12:00:00-05:00')), false, 'mid season: only in the account menu');
eq(W.wrappedSeason(Date.parse('2027-03-31T23:30:00-04:00')), false, 'March 31, late at night here: not yet');
eq(W.wrappedSeason(Date.parse('2027-04-01T00:30:00-04:00')), true, 'from April 1: on the Roster too');
eq(W.wrappedSeason(Date.parse('2027-07-31T23:30:00-04:00')), true, 'to the end of July');
eq(W.wrappedSeason(Date.parse('2027-08-01T00:30:00-04:00')), false, 'August 1: a new season');

done();
