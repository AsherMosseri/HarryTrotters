// 4.0's one-glance Today (functions/shared/today.js): the "Needs you now"
// order and its 3-card cap, the task and mention picked for their cards, the
// countdown band and the one fact each folded row says.
// Run: node scripts/test-today.mjs
import { checks } from './assert.mjs';
import * as T from '../functions/shared/today.js';

const { eq, ok, done } = checks();
const SUN = '2026-12-13';
const ME = 'Leonard Brandt';
const kinds = (r) => r.map((c) => c.kind);

// ---------- Needs you now: order and cap ----------
const all = [{ kind: 'plan' }, { kind: 'mention' }, { kind: 'approve' }, { kind: 'task' }, { kind: 'lablog' }, { kind: 'checkin' }];
let r = T.needsNow(all);
eq(kinds(r.cards), ['checkin', 'lablog', 'task'], 'check-in, lab log, task first, whatever order they came in');
eq(kinds(r.rest), ['mention', 'approve', 'plan'], 'the rest keep the order (they become rows)');
eq(T.MAX_NEEDS, 3, 'at most 3 cards');
r = T.needsNow([{ kind: 'approve' }, { kind: 'mention' }]);
eq([kinds(r.cards), r.rest.length], [['mention', 'approve'], 0], 'two things: both are cards');
r = T.needsNow([{ kind: 'plan' }, { kind: 'approve' }, { kind: 'mention' }, { kind: 'task' }]);
eq([kinds(r.cards), kinds(r.rest)], [['task', 'mention', 'approve'], ['plan']], 'the Monday plan is a team management card, after approvals');
r = T.needsNow([{ kind: 'checkin', a: 1 }, { kind: 'checkin', a: 2 }, { kind: 'nope' }, null, undefined]);
eq([r.cards.length, r.cards[0].a, r.rest.length], [1, 1, 0], 'repeats, unknown kinds and holes are dropped');
eq(T.needsNow([]).cards, [], 'nothing needs you: no cards');
eq(T.needsNow(all, 0).cards.length, 0, 'a cap of 0 shows none');
eq(T.needsNow(all, -2).rest.length, 6, 'a bad cap shows none and keeps everything as rows');
eq(T.needsNow(all, 2.7).cards.length, 2, 'a fractional cap rounds down');
eq(T.needsNow(all, 'x').cards.length, 0, 'a cap that isn’t a number shows none');
eq(T.needsNow(undefined).cards, [], 'no list at all');

// ---------- the task for its card ----------
const tasks = [
  { id: 'a', title: 'Later', assignees: [ME], status: 'todo', dueDate: '2026-12-20' },
  { id: 'b', title: 'Due today', assignees: [ME], status: 'todo', dueDate: SUN },
  { id: 'c', title: 'Overdue 2 days', assignees: [ME], status: 'in_progress', dueDate: '2026-12-11' },
  { id: 'd', title: 'Overdue yesterday', assignees: [ME], status: 'todo', dueDate: '2026-12-12' },
  { id: 'e', title: 'Someone else’s', assignees: ['Asher Mosseri'], status: 'todo', dueDate: '2026-12-01' },
  { id: 'f', title: 'Done', assignees: [ME], status: 'done', dueDate: '2026-12-01' },
  { id: 'g', title: 'Deleted', assignees: [ME], status: 'todo', dueDate: '2026-12-01', deletedAt: 5 },
  { id: 'h', title: 'No date', assignees: [ME], status: 'todo' },
];
let t = T.needsTask(tasks, ME, SUN);
// SUN is a Sunday: Friday's and Saturday's tasks don't turn overdue until
// Monday (nothing does over a weekend, shared/school.js isOverdue).
eq([t.task.id, t.overdue, t.dueToday], ['c', 0, 1], 'the oldest due first; on a Sunday nothing is overdue yet');
t = T.needsTask(tasks, ME, '2026-12-14');
eq([t.task.id, t.overdue, t.dueToday], ['c', 3, 0], 'Monday: the most overdue first; counts overdue and due today');
eq(T.needsTask(tasks.filter((x) => x.id !== 'c' && x.id !== 'd'), ME, SUN).task.id, 'b', 'nothing overdue: the one due today');
eq(T.needsTask(tasks.filter((x) => ['a', 'h', 'e'].includes(x.id)), ME, SUN), null, 'nothing overdue or due today: no card');
eq(T.needsTask(tasks, 'Nobody', SUN), null, 'none of yours: no card');
// Just finished with the circle (the row keeps its place with Undo).
const finished = tasks.map((x) => (x.id === 'f' ? { ...x, dueDate: '2026-12-10' } : x));
eq(T.needsTask(finished, ME, SUN, new Set(['f'])).task.id, 'f', 'a task just finished stays on the card for Undo');
eq(T.needsTask(finished, ME, SUN).task.id, 'c', '…and is gone once Undo runs out');
eq(T.needsTask(undefined, ME, SUN), null, 'no tasks yet');

// ---------- the mention for its card ----------
const convs = [
  { key: 'general', kind: 'channel', name: 'general' },
  { key: 'announcements', kind: 'channel', name: 'announcements', announce: true },
  { key: 'dm:a', kind: 'dm', short: 'Owen Parker' },
  { key: 'cad', kind: 'channel', name: 'cad' },
];
const unread = {
  general: { count: 3, mentions: 1, mention: { id: 'm1', by: 'Leonard', text: 'hi', at: 100 } },
  announcements: { count: 1, mentions: 1, mention: { id: 'm2', at: 900 } },
  'dm:a': { count: 1, mentions: 1, mention: { id: 'm3', at: 300 } },
  cad: { count: 2, mentions: 0, mention: null },
};
let m = T.newestMention(convs, unread);
eq([m.conv.key, m.msg.id], ['dm:a', 'm3'], 'the newest mention or DM, announcements left out');
eq(T.newestMention(convs, { ...unread, 'dm:a': { count: 1, mentions: 1, mention: { id: 'm3', at: 300, deleted: true } } }).msg.id, 'm1', 'a deleted message doesn’t count');
eq(T.newestMention(convs, { general: { count: 2, mentions: 0, mention: { id: 'x', at: 5 } } }), null, 'read already (no mentions left): none');
eq(T.newestMention(convs, {}), null, 'nothing unread');
eq(T.newestMention(undefined, undefined), null, 'no chats yet');

// ---------- the band ----------
eq(T.countdown({ left: 12, name: 'League Meet 2', dates: 'Fri, Dec 25', tasksLeft: 4 }), { num: 12, label: 'days to League Meet 2', sub: 'Fri, Dec 25 · 4 tasks left before it' }, 'the countdown with tasks left');
eq(T.countdown({ left: 1, name: 'Scrimmage', dates: 'Mon, Dec 14', tasksLeft: 1 }).sub, 'Mon, Dec 14 · 1 task left before it', 'one day, one task');
eq(T.countdown({ left: 1, name: 'Scrimmage', dates: 'Mon, Dec 14' }).label, 'day to Scrimmage', '1 day');
eq(T.countdown({ left: 5, name: 'X', dates: 'Fri', tasksLeft: 0 }).sub, 'Fri', 'nothing left: just the dates');
eq(T.countdown({ left: 0, name: 'League Meet 2', dates: 'Dec 25–26', on: true, tasksLeft: 3 }), { num: 0, label: 'League Meet 2 is on', sub: 'Dec 25–26' }, 'on the day: no tasks line');
eq(T.countdown({ left: 0, name: 'League Meet 2', dates: 'Fri' }).label, 'League Meet 2 is today', 'the first day');
eq(T.countdown({ left: -1, name: 'X' }), null, 'nothing coming up: no countdown');
eq(T.countdown({}), null, 'no competition');

// ---------- the rows' facts ----------
eq(T.whenWords(SUN, SUN), 'today', 'today');
eq(T.whenWords('2026-12-14', SUN), 'tomorrow', 'tomorrow');
eq(T.whenWords('2026-12-17', SUN), 'Thu', 'this week: the weekday');
eq(T.whenWords('2026-12-19', SUN), 'Sat', 'six days out: still the weekday');
eq(T.whenWords('2026-12-20', SUN), 'Dec 20', 'a week out: the date');
eq(T.whenWords('2027-01-02', '2026-12-30'), 'Sat', 'over the new year');
eq(T.whenWords('2026-12-12', SUN), 'yesterday', 'yesterday');
eq(T.whenWords('2026-12-10', SUN), '3 days ago', 'days ago');

eq(T.tasksFact(tasks, ME, '2026-12-14'), '5, 3 overdue', 'your tasks: count and overdue');
eq(T.tasksFact(tasks, ME, SUN), '5, next due Dec 11', 'on a Sunday: still due, not overdue');
eq(T.tasksFact(tasks.filter((x) => !['c', 'd'].includes(x.id)), ME, SUN), '3, one due today', 'one due today');
eq(T.tasksFact(tasks.filter((x) => ['a', 'h'].includes(x.id)), ME, SUN), '2, next due Dec 20', 'next due');
eq(T.tasksFact([{ id: 'z', assignees: [ME], status: 'todo', dueDate: '2026-12-14' }], ME, SUN), '1, next due tomorrow', 'next due tomorrow');
eq(T.tasksFact(tasks.filter((x) => x.id === 'h'), ME, SUN), '1, no due dates', 'no due dates');
eq(T.tasksFact(tasks, 'Nobody', SUN), null, 'none: no fact (the row says so itself)');

eq(T.goalsFact({ done: 0, total: 3 }), '0 of 3 done today', 'goals');
eq(T.goalsFact({ done: 3, total: 3 }), 'All 3 done today', 'all goals done');
eq(T.goalsFact({ done: 0, total: 0 }), null, 'no goals');

eq(T.labFact([], false), 'Nobody right now', 'nobody at the lab');
eq(T.labFact([], true), 'Just you', 'just you');
eq(T.labFact(['Leonard'], false), 'Leonard', 'one person');
eq(T.labFact(['Leonard', 'Owen'], false), 'Leonard and Owen', 'two people');
eq(T.labFact(['Leonard', 'Owen', 'Priya', 'Sam'], false), 'Leonard, Owen and 2 more', 'many people');
eq(T.labFact(['Leonard'], true), 'You and Leonard', 'you and one');
eq(T.labFact(['Leonard', 'Owen'], true), 'You, Leonard and Owen', 'you and two');
eq(T.labFact(['Leonard', 'Owen', 'Priya'], true), 'You and 3 others', 'you and many');

const nb = (t) => t.replace(/\u00a0/g, ' ');
eq(nb(T.weekFact({ hours: 38.94, last: 9.72 })), '38.9 h · same time last week 9.7 h', 'team this week, against the same time last week');
eq(nb(T.weekFact({ hours: 5, last: 0 })), '5.0 h', 'nothing last week');
eq(nb(T.weekFact({ hours: 0, last: 9.5 })), 'No hours yet · same time last week 9.5 h', 'none yet');
eq(T.weekFact({}), 'No hours yet', 'nothing at all');
eq(nb(T.weekFact({ hours: 3, last: 4 })), '3.0 h · same time last week 4.0 h', 'whole hours keep their one decimal');
ok(!/\d h/.test(T.weekFact({ hours: 38.94, last: 9.72 })) && /9\.7\u00a0h$/.test(T.weekFact({ hours: 38.94, last: 9.72 })), 'a number and its h never split across lines');

eq(T.unreadFact([{ kind: 'channel', name: 'cad', count: 2 }, { kind: 'dm', short: 'Leonard Brandt', count: 1 }]), '2 in #cad, 1 from Leonard', 'unread in two chats');
eq(T.unreadFact([{ kind: 'channel', name: 'cad', count: 2 }, { kind: 'channel', name: 'general', count: 1 }, { kind: 'dm', short: 'Priya', count: 4 }]), '7 in 3 chats', 'three chats: a total');
eq(T.unreadFact([{ kind: 'channel', name: 'cad', count: 0 }]), null, 'nothing unread');

const tier = (label, done, hours) => ({ label, done, hours });
eq(T.petCityFact({ status: 'live', tiers: [tier('Warm-up', true, 10), tier('Halfway', false, 25)], next: tier('Halfway', false, 25), toNext: 5, hours: 20 }), '5 h to Halfway', 'Pet City during an event: hours to the next tier');
eq(T.petCityFact({ status: 'live', tiers: [tier('Warm-up', false, 10)], next: tier('Warm-up', false, 10), toNext: 7.5, hours: 2.5 }), '7.5 h to Warm-up', 'no tier yet');
eq(T.petCityFact({ status: 'live', done: true, tiers: [] }), 'Every tier reached', 'every tier');
eq(T.petCityFact({ status: 'live', tiers: [], next: null, hours: 3.25 }), '3.3 h so far', 'an event with no tiers');
eq(T.petCityFact({ status: 'upcoming' }), 'A team event is coming up', 'an event coming up');
eq(T.petCityFact(null, 9), '9 pets in town', 'no event: the pets');
eq(T.petCityFact(null, 1), '1 pet in town', 'one pet');
eq(T.petCityFact({ status: 'over' }, 0), 'Walk around town', 'nothing on');

eq(T.robotFact({ mood: 'happy', energy: 82.4 }), 'Fully charged, 82%', 'robot happy');
eq(T.robotFact({ mood: 'ok', energy: 55 }), 'Running fine, 55%', 'robot ok');
eq(T.robotFact({ mood: 'sad', energy: 12 }), 'Low battery, 12%', 'robot low');

eq(T.bingoFact(null), null, 'bingo loading');
eq(T.bingoFact({ filled: 5, lines: [] }), '5 of 25 squares', 'bingo squares');
eq(T.bingoFact({ filled: 9, lines: [{ done: true }, { done: false }] }), '9 of 25 squares, 1 line', 'bingo with a line');
eq(T.bingoFact({ filled: 25, full: true, lines: [] }), 'Full card!', 'full card');

const rd = { due: { n: 8, overdue: 2 }, blocked: [{}], parts: { n: 2 }, listsLeft: [{}, {}], practice: { met: false }, interview: { practiced: true } };
const ON = ['tasks', 'parts', 'checklists', 'runs'];
eq(T.readyLeft(rd, ON), 6, 'before the event: every open line');
eq(T.readyLeft(rd, ['tasks']), 2, 'only what this person can see');
eq(T.readyLeft({ ...rd, interview: { practiced: false } }, []), 1, 'the interview counts when the page is there');
eq(T.readyLeft({ due: { n: 0 }, blocked: [], parts: { n: 0 }, listsLeft: [], practice: { met: true }, interview: null }, ON), 0, 'nothing left');
eq(T.readyLeft(null, ON), 0, 'no readiness');
eq([T.readyFact(4), T.readyFact(0)], ['4 left', 'Ready'], 'before the event fact (a plain count)');
eq(T.readyFact(rd, ON), '8 tasks, 1 blocked, 2 parts and 2 more left', 'before the event names its units: the same 8 tasks as the countdown');
eq(T.readyFact(rd, ['tasks']), '8 tasks, 1 blocked left', 'only what this person can see');
eq(T.readyFact({ due: { n: 1 }, blocked: [], parts: { n: 1 }, listsLeft: [{}], practice: null, interview: null }, ON), '1 task, 1 part, 1 checklist left', 'one of each');
eq(T.readyFact({ due: { n: 0 }, blocked: [], parts: { n: 0 }, listsLeft: [], practice: { met: false }, interview: { practiced: false } }, ON), 'the practice score, interview practice left', 'no counts: just what is left');
eq(T.readyFact({ due: { n: 0 }, blocked: [], parts: { n: 0 }, listsLeft: [], practice: { met: true }, interview: null }, ON), 'Ready', 'nothing left: ready');
{
  const c = T.countdown({ left: 12, name: 'League Meet 2', dates: 'Fri, Dec 25', tasksLeft: rd.due.n });
  ok(c.sub.includes('8 tasks left') && T.readyFact(rd, ON).startsWith('8 tasks'), 'the countdown and Before the event count tasks the same way');
}

eq(T.approveCount([{ n: 1 }, { n: 2 }, {}, null, { n: 0 }]), 4, 'approvals: each line counts what it holds (a line with no number is 1)');
eq(T.approveCount([{ n: 2.6 }, { n: -3 }, { n: 'x' }]), 2, 'approvals: odd numbers are made sane');
eq(T.approveCount(), 0, 'no approvals');
eq([T.doneFact(4), T.doneFact(0)], ['4 finished', null], 'done this week');
ok(T.NEED_ORDER.length === 6, 'six kinds of card');

// Tiles at a glance: order, hiding, columns and the no-holes spans.
eq(T.todayTiles({ goals: 1, pet: 1, hours: 1, battery: 1, bingo: 1, city: 1 }), T.TILE_ORDER, 'all six tiles, in order');
eq(T.todayTiles({ city: true, goals: true }), ['goals', 'city'], 'a hidden tile leaves no gap in the order');
eq(T.todayTiles(), [], 'no tiles when everything is off');
eq([T.tileCols(343), T.tileCols(390), T.tileCols(560), T.tileCols(820)], [2, 2, 3, 4], 'phone 2 across, iPad 3 or 4');
eq(T.tileSpans(5, 2).spans, [1, 1, 1, 1, 2], 'odd count on a phone: the last tile spans 2');
eq(T.tileSpans(6, 2).spans, [1, 1, 1, 1, 1, 1], 'even count: no spans');
eq(T.tileSpans(4, 3).spans, [1, 1, 1, 3], '4 tiles 3 across: the last fills its row');
eq(T.tileSpans(5, 3).spans, [1, 1, 1, 1, 2], '5 tiles 3 across');
eq(T.tileSpans(5, 4).spans, [1, 1, 1, 1, 4], '5 tiles 4 across');
eq(T.tileSpans(2, 4).spans, [1, 3], '2 tiles 4 across fill the row');
eq(T.tileSpans(0, 2).spans, [], 'no tiles, no spans');
for (const cols of [2, 3, 4]) for (let n = 1; n <= 6; n++) {
  const { spans } = T.tileSpans(n, cols);
  ok(spans.reduce((a, b) => a + b, 0) % cols === 0, `${n} tiles ${cols} across fill every row`);
}
// The rows on top: 3, then "+N more".
eq(T.topRows([1, 2, 3, 4, 5]), { shown: [1, 2, 3], hidden: [4, 5] }, 'three rows, two behind +2 more');
eq(T.topRows([1, null, 2]), { shown: [1, 2], hidden: [] }, 'empty rows drop out');
eq(T.topRows([]), { shown: [], hidden: [] }, 'nothing on top');
// Team hours bars and the battery gauge.
eq(T.hoursBars({ hours: 28.5, last: 31 }), { now: 28.5 / 31, last: 1 }, 'bars against the bigger week');
eq(T.hoursBars({ hours: 0, last: 0 }), { now: 0, last: 0 }, 'no hours: empty bars');
eq(T.batteryGauge([{ status: 'charged' }, { status: 'robot' }, { status: 'needs' }, { status: 'retired' }]), { charged: 1, robot: 1, total: 3, level: 1 / 3 }, 'retired batteries don’t count');
eq(T.batteryGauge([{ status: 'retired' }]), null, 'no live batteries: the tile hides');

// Competition mode's button: big close to the event, small weeks away.
eq([24, 3, 2, 0, -1, null].map(T.compModeFar), [true, true, false, false, true, true], 'Competition mode is small until two days before the event');

// Whole words on Today's cards: a long message is shortened between words.
eq(T.wholeWords('Can you bring the spare bearings tomorrow?', 90), 'Can you bring the spare bearings tomorrow?', 'short: as it is');
eq(T.wholeWords('Inspection practice Thursday at four, bring safety glasses', 48), 'Inspection practice Thursday at four, bring…', 'cut between words');
eq(T.wholeWords('Before the event, everyone', 18), 'Before the event…', 'no comma before the dots');
eq(T.wholeWords('https://example.com/a-very-long-link-with-no-spaces', 20), 'https://example.com…', 'one long word can only be cut');
eq([T.wholeWords(''), T.wholeWords(undefined)], ['', ''], 'nothing');

done();
