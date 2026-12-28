// The Lab log page (4.0, functions/shared/labPage.js): filters and paging,
// old links, blockers and photos, reactions and comments, who a comment
// tells, missing logs, the weekly summary and the logging streak. Demo mode's
// copy of the server calls (src/data/demoLabPage.js) too.
import * as L from '../functions/shared/labPage.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const at = (day, h, m = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();
const log = (person, day, extra = {}) => ({ id: `${day}_${person.toLowerCase().replace(/\s+/g, '-')}`, person, day, at: at(day, 18), areas: ['coding'], tasks: [], note: '', ...extra });
const shift = (person, day, h = 16, hours = 2, extra = {}) => ({ id: `${person[0]}-${day}-${h}`, person, start: at(day, h), end: at(day, h + hours), ...extra });

// ---------- old links and the page's own ----------
eq(L.labRoute('chat:lab-log'), { tab: 'days' }, 'chat:lab-log (old #lab-log links and notifications) opens the page');
eq(L.labRoute('view:lablog'), { tab: 'days' }, 'view:lablog opens the page');
eq(L.labRoute('lablog'), { tab: 'days' }, 'lablog opens the page');
eq(L.labRoute('labpage'), { tab: 'days' }, 'labpage opens the page');
eq(L.labRoute('labpage:blockers'), { tab: 'blockers' }, 'labpage:blockers');
eq(L.labRoute('labpage:photos'), { tab: 'photos' }, 'labpage:photos');
eq(L.labRoute('labpage:team'), { tab: 'team' }, 'labpage:team');
eq(L.labRoute('labpage:nope'), { tab: 'days' }, 'an unknown tab opens Days');
eq(L.labRoute('labpage:log/2026-12-15_asher-mosseri'), { tab: 'days', log: '2026-12-15_asher-mosseri' }, 'a log link opens that log');
eq(L.labRoute(L.logLink('2026-12-15_asher-mosseri')), { tab: 'days', log: '2026-12-15_asher-mosseri' }, 'logLink round trip');
eq(L.labRoute('labpage:log/../../x'), null, 'a bad log id goes nowhere');
eq(L.labRoute('labpage:log/2026-12-15_A'), { tab: 'days' }, 'a log id that is not one opens Days, no log');
eq(L.labRoute('lablog:shift-123'), null, 'lablog:<shift id> (the log form) is not the page');
eq(L.labRoute('chat:general'), null, 'other chats are not the page');
eq(L.labRoute('chat:lab-log', false), null, 'page off (no 4.0 or lab log off): chat:lab-log stays #lab-log');
eq(L.labRoute('labpage:log/2026-12-15_asher-mosseri', false), null, 'page off: its links go nowhere');
eq(L.labRoute(null), null, 'nothing');

// ---------- filters ----------
const logs = [
  log('Asher Mosseri', '2026-12-15', { areas: ['coding', 'general'], note: 'Tuned the auto path', tasks: [{ id: 't1', title: 'Tune autonomous path', outcome: 'progress' }] }),
  log('Grace Molina', '2026-12-15', { areas: ['cad'], note: 'Intake plate v2', tasks: [{ id: 't2', title: 'Design intake', outcome: 'done' }] }),
  log('Owen Parker', '2026-12-12', { areas: ['electrical'], tasks: [{ id: 't3', title: 'Mount the shooter', outcome: 'stuck', blocker: 'Waiting on connectors' }] }),
  log('Grace Molina', '2026-12-01', { areas: ['cad', 'assembly'], note: 'Printed the side plates' }),
];
eq(L.filterLogs(logs, {}).length, 4, 'no filter: every log');
eq(L.filterLogs(logs, { person: 'Grace Molina' }).map((l) => l.day), ['2026-12-15', '2026-12-01'], 'by person');
eq(L.filterLogs(logs, { area: 'cad' }).length, 2, 'by area');
eq(L.filterLogs(logs, { area: 'assembly' }).map((l) => l.person), ['Grace Molina'], 'by a second area on a log');
eq(L.filterLogs(logs, { from: '2026-12-12' }).length, 3, 'from a day (that day counts)');
eq(L.filterLogs(logs, { to: '2026-12-12' }).length, 2, 'to a day (that day counts)');
eq(L.filterLogs(logs, { from: '2026-12-02', to: '2026-12-14' }).map((l) => l.person), ['Owen Parker'], 'a date range');
eq(L.filterLogs(logs, { q: 'INTAKE' }).map((l) => l.person), ['Grace Molina'], 'search the note and task titles, any case');
eq(L.filterLogs(logs, { q: 'tune path' }).map((l) => l.person), ['Asher Mosseri'], 'every word has to match (title + note)');
eq(L.filterLogs(logs, { q: 'connectors' }).map((l) => l.person), ['Owen Parker'], 'search finds blockers too');
eq(L.filterLogs(logs, { q: 'nothing like this' }), [], 'no match');
eq(L.filterLogs(logs, { person: 'Grace Molina', area: 'assembly', q: 'plates' }).length, 1, 'filters together');
eq(L.filterLogs([null, { day: 'bad' }, ...logs], {}).length, 4, 'junk rows are skipped');
const legacyTasks = (l) => (l.legacy ? [{ title: l.legacy, outcome: 'progress' }] : l.tasks || []);
eq(L.filterLogs([log('Lucas Hart', '2026-12-10', { legacy: 'Old style task' })], { q: 'old style' }, { tasksOf: legacyTasks }).length, 1, 'tasksOf reads older logs');
eq(L.anyFilter({}), false, 'anyFilter: none');
eq(L.anyFilter({ q: '  ' }), false, 'anyFilter: blank search is none');
eq(L.anyFilter({ area: 'cad' }), true, 'anyFilter: an area');

// ---------- day cards ----------
const cards = L.dayCards(logs);
eq(cards.map((c) => c.day), ['2026-12-15', '2026-12-12', '2026-12-01'], 'one card per day, newest first');
eq(cards[0].logs.length, 2, 'both logs of a day on its card');

// ---------- paging ----------
eq(L.nextWindow('2026-12-01'), { from: '2026-11-17', to: '2026-12-01' }, 'the next page is two weeks before the oldest');
eq(L.nextWindow('2026-12-20', { back: '2026-11-05' }), { from: '2026-11-05', to: '2026-12-20' }, 'back to a day further away in one go');
eq(L.nextWindow('2026-12-20', { back: '2026-12-15' }), { from: '2026-12-06', to: '2026-12-20' }, 'a closer day still loads a whole page');
eq(L.nextWindow('2026-12-20', { back: '2026-01-01' }), { from: '2026-10-28', to: '2026-12-20' }, 'and never before the start');
eq(L.nextWindow('2026-11-08'), { from: '2026-10-28', to: '2026-11-08' }, 'never before the lab log started');
eq(L.nextWindow('2026-10-28'), null, 'nothing before the start');
eq(L.nextWindow('nope'), null, 'not a day');
eq(L.nextWindow('2026-12-01', { days: 7 }), { from: '2026-11-24', to: '2026-12-01' }, 'page size');
// Walking back from Dec 16 reaches the start in a few pages and stops.
let oldest = '2026-12-16';
let pages = 0;
for (let w = L.nextWindow(oldest); w; w = L.nextWindow(oldest)) {
  ok(w.from < w.to, `page ${pages + 1} goes back`);
  oldest = w.from;
  pages++;
}
eq([oldest, pages], ['2026-10-28', 4], 'paging from Dec 16 back to Oct 28 takes 4 pages, then stops');
const merged = L.mergeLogs([{ id: 'a', v: 1 }, { id: 'b', v: 1 }], [{ id: 'a', v: 2 }]);
eq(merged.find((l) => l.id === 'a').v, 2, 'mergeLogs: the later list wins (live over an older page)');
eq(merged.length, 2, 'mergeLogs: no duplicates');

// ---------- blockers ----------
const tasksNow = new Map([['t9', { id: 't9', status: 'done' }]]);
const blockLogs = [
  ...logs,
  log('Owen Parker', '2026-12-14', { tasks: [{ id: 't9', title: 'Fix wiring', outcome: 'stuck', blocker: 'Need a crimper' }] }),
  log('Lucas Hart', '2026-12-13', { tasks: [{ id: 't4', title: 'Drive practice', outcome: 'progress' }] }),
  log('Lucas Hart', '2026-12-11', { tasks: [{ id: 't4', title: 'Drive practice', outcome: 'stuck', blocker: 'No battery' }] }),
  log('Priya Mehta', '2026-12-10', { blockers: 'Waiting on the field tiles' }),
];
const open = L.openBlockers(blockLogs, { taskById: tasksNow });
eq(open.map((b) => b.title || b.blocker), ['Mount the shooter', 'Waiting on the field tiles'], 'open blockers, newest first: done tasks and unstuck ones drop out, old text blockers stay');
eq(open[0].taskId, 't3', 'a blocker links to its task');
eq(open[0].logId, '2026-12-12_owen-parker', 'and to its log');
eq(L.openBlockers([...blockLogs, log('Priya Mehta', '2026-12-14')]).some((b) => b.person === 'Priya Mehta'), false, 'an old text blocker closes with that person’s next log');

// ---------- photos ----------
const pics = L.photosOf([log('Grace Molina', '2026-12-10', { photos: [{ url: 'a' }, { thumbUrl: 'b' }, null] }), log('Owen Parker', '2026-12-12', { photos: [{ url: 'c' }] })]);
eq(pics.map((p) => p.url), ['c', 'a', 'b'], 'photos newest log first, each log in order, empties skipped');
eq(pics[0].logId, '2026-12-12_owen-parker', 'a photo knows its log');

// ---------- reactions and comments ----------
const id = '2026-12-15_asher-mosseri';
const entry = { id: L.entryMsgId(id), bot: true, labEntry: true, four: true, labLog: id, reactions: { '👏': { u1: 'Daniel Reyes', u2: 'Asher Mosseri' }, '🔥': { u3: 'Grace Molina' }, '🎉': { u4: 'Emma Novak' } } };
const c1 = { id: 'c1', text: 'Nice', by: 'Grace Molina', at: 2, four: true, labLog: id };
const c2 = { id: 'c2', text: 'First', by: 'Emma Novak', at: 1, four: true, labLog: id };
const gone = { id: 'c3', text: '', by: 'Emma Novak', at: 3, four: true, labLog: id, deleted: true };
const plain = { id: 'p', text: 'hi', by: 'Lucas Hart', at: 4 };
const fake = { id: 'f', bot: false, labEntry: true, four: true, labLog: id, reactions: { '👏': { x: 'Someone' } } };
const th = L.threadsOf([entry, c1, c2, gone, plain, fake, { id: 'x', four: true, labLog: 'bad id', text: 'x' }]);
eq(Object.keys(th), [id], 'threads only for real log ids');
eq(th[id].entry?.id, entry.id, 'the entry message is the Trotbot one');
eq(th[id].comments.map((c) => c.id), ['c2', 'c1'], 'comments oldest first, deleted ones and other messages left out');
eq(L.isEntry(fake), false, 'a person’s message dressed as an entry is not one');
eq(L.isComment({ ...c1, four: false }), false, 'a comment needs four: true (so people without 4.0 never see it)');
const rows = L.reactionsOf(entry, 'Asher Mosseri');
eq(rows.map((r) => r.emoji), ['👏', '💡', '🔥', '👀', '✅', '🎉'], 'the five always, then any other emoji used');
eq(rows[0], { emoji: '👏', names: ['Daniel Reyes', 'Asher Mosseri'], count: 2, mine: true }, 'count and who, and mine');
eq(rows[1].count, 0, 'unused ones at 0');
eq(L.reactionCount(entry), 4, 'reactionCount');
eq(L.reactionsOf(null).map((r) => r.count), [0, 0, 0, 0, 0], 'no entry yet: all five at 0');
const roster = ['Grace Molina', 'Grace', 'Emma Novak', 'Asher Mosseri'];
eq(L.mentionsIn('Thanks @Grace Molina and @Emma Novak!', roster), ['Grace Molina', 'Emma Novak'], 'mentions: whole names');
eq(L.mentionsIn('email me at a@Grace Molinas', ['Grace Molina']), [], 'not part of a longer word');
eq(L.mentionsIn('@Grace and @Grace Molina', roster), ['Grace Molina', 'Grace'], 'a short name still counts on its own');
const made = L.commentData({ logId: id, text: '  Great work @Grace Molina  ', roster });
eq(made.data, { text: 'Great work @Grace Molina', mentions: ['Grace Molina'], four: true, labLog: id, taskIds: [], replyTo: null, photo: null, reactions: {} }, 'a comment’s message: trimmed, mentions, four: true, keyed to the log');
eq(L.commentData({ logId: id, text: 'x @Grace Molina', roster, mentionsOn: false }).data.mentions, [], 'mentions switched off: none');
eq(L.commentData({ logId: id, text: '   ' }).error, 'Write something first.', 'an empty comment');
eq(!!L.commentData({ logId: id, text: 'x'.repeat(L.COMMENT_MAX + 1) }).error, true, 'too long');
eq(L.commentData({ logId: id, text: 'x'.repeat(L.COMMENT_MAX) }).data.text.length, L.COMMENT_MAX, 'right at the limit is fine');
eq(L.commentData({ logId: 'nope', text: 'hi' }).error, 'Which log?', 'a bad log id');
eq(L.canEditComment(c1, 'Grace Molina'), true, 'authors edit their own');
eq(L.canEditComment(c1, 'Emma Novak'), false, 'not someone else’s');
eq(L.canEditComment(gone, 'Emma Novak'), false, 'not a deleted one');
eq(L.canRemoveComment(c1, 'Emma Novak', true), true, 'managers remove any');
eq(L.canRemoveComment(c1, 'Emma Novak', false), false, 'others can’t remove it');
eq(L.canRemoveComment(c1, 'Grace Molina', false), true, 'authors delete their own');

// ---------- who a comment tells ----------
const levels = { 'Asher Mosseri': 'mentions', 'Grace Molina': 'mentions', 'Emma Novak': 'mentions', 'Lucas Hart': 'all', 'Owen Parker': 'none', 'Priya Mehta': 'all' };
const level = (n) => levels[n];
const people = Object.keys(levels);
const notes = L.commentNotes({ m: { text: 'Nice  work\n@Emma Novak', mentions: ['Emma Novak'] }, logId: id, author: 'Asher Mosseri', sender: 'Grace Molina', people, level });
eq(
  notes.map((n) => [n.to, n.type, n.title]),
  [
    ['Asher Mosseri', 'mention', 'Grace commented on your lab log'],
    ['Emma Novak', 'mention', 'Grace mentioned you on Asher’s lab log'],
    ['Lucas Hart', 'message', 'Grace commented on Asher’s lab log'],
    ['Priya Mehta', 'message', 'Grace commented on Asher’s lab log'],
  ],
  'the author hears, the mentioned hear, All messages hear the rest; Nothing and the sender don’t',
);
eq(notes[0].open, 'labpage:log/2026-12-15_asher-mosseri', 'the link opens that log');
eq(notes[0].body, 'Nice work @Emma Novak', 'the body on one line');
eq(L.commentNotes({ m: { text: 'x', mentions: [] }, logId: id, author: 'Asher Mosseri', sender: 'Asher Mosseri', people: ['Asher Mosseri'], level }).length, 0, 'commenting on your own log tells nobody (on Mentions)');
eq(L.commentNotes({ m: { text: 'x' }, logId: id, author: 'Owen Parker', sender: 'Grace Molina', people: [], level }).length, 0, 'an author on Nothing isn’t told');
eq(L.commentNotes({ m: { text: 'x' }, logId: 'bad', author: 'Asher Mosseri', sender: 'Grace Molina', level }).length, 0, 'a bad log id tells nobody');

// ---------- missing logs ----------
const now = at('2026-12-16', 13);
const shifts = [
  shift('Emma Novak', '2026-12-14'), // no log: missing
  shift('Emma Novak', '2026-12-14', 19, 1), // same day, another shift: one row
  shift('Asher Mosseri', '2026-12-15'), // has a log
  shift('Lucas Hart', '2026-12-11', 12, 0.2), // 12 minutes: too short
  shift('Owen Parker', '2026-12-03'), // 13 days ago: still in
  shift('Priya Mehta', '2026-12-02'), // 14 days ago: too old
  shift('Arjun Mehta', '2026-12-16', 12), // still going
  { id: 'old', person: 'Nicholas Fischer', start: Date.parse('2026-10-20T16:00:00Z'), end: Date.parse('2026-10-20T18:00:00Z') }, // before the lab log
  { ...shift('Daniel Reyes', '2026-12-10'), end: undefined }, // no end
];
shifts[6].end = undefined;
const missing = L.missingLogs({ shifts, logs, now, personId: (n) => n.toLowerCase().replace(/\s+/g, '-') });
eq(missing.map((r) => [r.person, r.day]), [['Emma Novak', '2026-12-14'], ['Owen Parker', '2026-12-03']], 'missing: ended shifts of 15 minutes or more, last 14 days, no log');
eq(missing[0].id, '2026-12-14_emma-novak', 'a row’s id is the log it’s missing');
eq(missing[0].shiftIds.length, 2, 'both shifts that day');
eq(missing[0].shiftId, missing[0].shiftIds[1], 'the nudge opens the day’s last shift');
eq(missing[0].ms, 3 * 3600000, 'hours that day, added up');
eq(L.missingLogs({ shifts, logs: [...logs, log('Emma Novak', '2026-12-14')], now }).some((r) => r.person === 'Emma Novak'), false, 'a log clears it');
eq(L.missingLogs({ shifts, logs, now, days: 1 }).length, 0, 'days: only today');
eq(L.missingLogs({ shifts: [shift('Emma Novak', '2026-12-16', 8, 1)], logs: [], now }).map((r) => r.day), ['2026-12-16'], 'today counts once the shift ended');
eq(L.nudgeLine('2026-12-15'), 'Log what you did on Tue, Dec 15', 'the nudge says the day');

// ---------- weekly summary ----------
const wkShifts = [
  shift('Asher Mosseri', '2026-12-14', 16, 2), // logged: coding + general
  shift('Grace Molina', '2026-12-15', 16, 3), // logged: cad
  shift('Emma Novak', '2026-12-16', 8, 1), // not logged
  shift('Owen Parker', '2026-12-07', 16, 2), // last week
];
const wkLogs = [
  log('Asher Mosseri', '2026-12-14', { areas: ['coding', 'general'], tasks: [{ id: 'a1', title: 'Tune auto', outcome: 'done' }], photos: [{ url: 'x' }, { url: 'y' }] }),
  log('Grace Molina', '2026-12-15', { areas: ['cad'], tasks: [{ id: 'a1', title: 'Tune auto', outcome: 'done' }, { id: 'a2', title: 'Intake', outcome: 'stuck', blocker: 'Need bolts' }] }),
  log('Owen Parker', '2026-12-07', { areas: ['electrical'], photos: [{ url: 'z' }] }),
];
eq(L.weekChoices(now, { count: 3 }), ['2026-12-14', '2026-12-07', '2026-11-30'], 'week picker: Mondays, this week first');
eq(L.weekChoices(at('2026-11-03', 12)).at(-1), '2026-10-26', 'never before the lab log’s first week');
// The arrows and the calendar in the week picker, and the week it opens on.
{
  const weeks = ['2027-01-04', '2026-12-14', '2026-12-07', '2026-11-30']; // two break weeks aren't listed
  eq(L.weekToOpen(weeks, wkLogs), '2026-12-14', 'no logs this week: opens on the latest week that has some');
  eq(L.weekToOpen(weeks, [...wkLogs, log('Emma Novak', '2027-01-05')]), '2027-01-04', 'logs this week: opens on this week');
  eq(L.weekToOpen(weeks, []), '2027-01-04', 'no logs at all: this week');
  eq(L.weekToOpen(weeks, [log('Emma Novak', '2026-11-04')]), '2027-01-04', 'logs only in weeks that aren’t listed: this week');
  eq(L.weekToOpen([], wkLogs), '', 'no weeks: nothing');
  eq(L.weekStep(weeks, '2027-01-04', -1), '2026-12-14', 'back one skips the break weeks');
  eq(L.weekStep(weeks, '2026-12-14', 1), '2027-01-04', 'forward one skips them too');
  eq(L.weekStep(weeks, '2027-01-04', 1), '', 'nothing after this week');
  eq(L.weekStep(weeks, '2026-11-30', -1), '', 'nothing before the first week');
  eq(L.weekStep(weeks, '2026-12-28', -1), '2026-12-14', 'from a week that isn’t listed, back');
  eq(L.weekStep(weeks, '2026-12-28', 1), '2027-01-04', 'and forward');
  eq(L.weekOfDay(weeks, '2026-12-09'), '2026-12-07', 'a day from the calendar: its week');
  eq(L.weekOfDay(weeks, '2026-12-20'), '2026-12-14', 'a Sunday belongs to the week before it');
  eq(L.weekOfDay(weeks, '2026-12-30'), '2026-12-14', 'a day in a break: the last week before it');
  eq(L.weekOfDay(weeks, '2027-03-01'), '2027-01-04', 'a day after today: this week');
  eq(L.weekOfDay(weeks, '2026-09-01'), '2026-11-30', 'a day before the lab log: its first week');
  eq(L.weekOfDay(weeks, 'nope'), '', 'not a day');
}
// Day cards are drawn a week at a time; every card is reached in the end.
{
  const cards = L.dayCards([log('A B', '2026-12-16'), log('A B', '2026-12-14'), log('A B', '2026-12-04'), log('A B', '2026-12-01'), log('A B', '2026-11-10')]);
  eq(L.cardsInWeeks(cards, 1), 2, 'the newest week with logs first');
  eq(L.cardsInWeeks(cards, 2), 4, 'then the next one that has logs (empty weeks don’t count)');
  eq(L.cardsInWeeks(cards, 3), 5, 'then the rest');
  eq(L.cardsInWeeks(cards, 9), 5, 'never more than there are');
  eq(L.cardsInWeeks([], 1), 0, 'none');
}
const wk = L.weekSummary({ logs: wkLogs, shifts: wkShifts, mon: '2026-12-14', now });
eq(wk.sun, '2026-12-20', 'Monday to Sunday');
eq(wk.hours, 6, 'total hours that week');
eq(wk.areas.map((a) => [a.id, a.hours]), [['cad', 3], ['general', 1], ['coding', 1], ['unlogged', 1]], 'hours by area (a log’s hours split across its areas), Not logged last');
eq(wk.done.map((t) => t.title), ['Tune auto'], 'tasks done, once each');
eq(wk.blockers.map((b) => b.title), ['Intake'], 'open blockers raised that week');
eq(wk.photos, 2, 'photos that week');
eq(wk.logs, 2, 'logs that week');
eq(wk.loggers.map((p) => p.name), ['Asher Mosseri', 'Grace Molina'], 'who logged');
eq(wk.unlogged, [{ name: 'Emma Novak', days: 1 }], 'who had a lab day with no log');
const last = L.weekSummary({ logs: wkLogs, shifts: wkShifts, mon: '2026-12-07', now });
eq([last.hours, last.photos, last.logs, last.done.length], [2, 1, 1, 0], 'last week on its own');
const text = L.weekText(wk);
ok(text.startsWith('Harry Trotters lab log, week of Dec 14 – Dec 20'), 'Copy as text: a title with the week');
ok(text.includes('6 hours at the lab (CAD 3 h, General 1 h, Coding 1 h, Not logged 1 h)'), 'Copy as text: hours and areas');
ok(text.includes('1 task done: Tune auto'), 'Copy as text: tasks done');
ok(text.includes('1 open blocker: Intake (Need bolts)'), 'Copy as text: blockers');
ok(text.includes('2 photos'), 'Copy as text: photos');
ok(text.includes('2 logs from 2 people: Asher (1), Grace (1)'), 'Copy as text: who logged');
ok(text.includes('No log: Emma (1 day)'), 'Copy as text: no log');
eq(L.weekText(null), '', 'no summary, no text');

// ---------- streak and last log ----------
const mine = [shift('Asher Mosseri', '2026-12-09'), shift('Asher Mosseri', '2026-12-11'), shift('Asher Mosseri', '2026-12-14'), shift('Asher Mosseri', '2026-12-16', 8, 1)];
const myLogs = [log('Asher Mosseri', '2026-12-09'), log('Asher Mosseri', '2026-12-11'), log('Asher Mosseri', '2026-12-14')];
eq(L.logStreak('Asher Mosseri', { shifts: mine, logs: myLogs, now }), 3, 'streak: lab days logged in a row; today not logged yet doesn’t break it');
eq(L.logStreak('Asher Mosseri', { shifts: [...mine, shift('Asher Mosseri', '2026-12-10')], logs: myLogs, now }), 2, 'a school lab day with no log breaks it');
eq(L.logStreak('Asher Mosseri', { shifts: [...mine, shift('Asher Mosseri', '2026-12-12')], logs: myLogs, now }), 3, 'a Saturday lab day with no log doesn’t');
eq(L.logStreak('Asher Mosseri', { shifts: [...mine, shift('Asher Mosseri', '2026-12-12')], logs: [...myLogs, log('Asher Mosseri', '2026-12-12')], now }), 4, 'a logged Saturday adds');
eq(L.logStreak('Asher Mosseri', { shifts: [], logs: [], now }), 0, 'no logs, no streak');
eq(L.lastLogOf('Asher Mosseri', myLogs).day, '2026-12-14', 'last log');
eq(L.lastLogOf('Nobody', myLogs), null, 'no last log');

// ---------- demo mode does what the server does ----------
const { demoLabPage, seedLabPage } = await import('../src/data/demoLabPage.js');
const state = { members: {}, labLogs: [log('Asher Mosseri', '2026-12-15'), log('Emma Novak', '2026-12-01')], shifts: [shift('Emma Novak', '2026-12-14')], chat: { 'lab-log': [] }, inbox: [] };
const store = {};
let changed = 0;
let v4 = true;
const demo = demoLabPage({ get: () => state, commit: () => changed++, uid: 'demo-uid', v4For: () => v4, listen: () => () => {} });
Object.assign(store, demo);
ok(typeof demo.labLogTools === 'function' && typeof demo.loadLabLogs === 'function' && typeof demo.subscribeLabThreads === 'function', 'demo has the page’s calls');
ok(typeof seedLabPage === 'function', 'demo seeds the page');
const actor = { name: 'Asher Mosseri', uid: 'demo-uid', admin: true };
const member = { name: 'Leonard Brandt', uid: 'demo-member', admin: false };
eq(!!(await demo.labLogTools({ action: 'nudge', person: 'Emma Novak', day: '2026-12-14' }, member))?.note, true, 'demo: only team management can nudge');
v4 = false;
eq(!!(await demo.labLogTools({ action: 'thread', id }, actor))?.note, true, 'demo: no 4.0, no reactions message');
v4 = true;
const t1 = await demo.labLogTools({ action: 'thread', id }, actor);
const t2 = await demo.labLogTools({ action: 'thread', id }, actor);
eq([!!t1?.ok, !!t2?.ok], [true, true], 'demo: the reactions message, twice is fine');
const entries = (state.chat['lab-log'] || []).filter((m) => m.id === L.entryMsgId(id));
eq(entries.length, 1, 'demo: one reactions message per log, however many taps');
eq(entries[0] && L.isEntry(entries[0]) && entries[0].four, true, 'demo: it is a 4.0-only Trotbot entry');

done();
