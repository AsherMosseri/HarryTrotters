// Chat (functions/shared/chatList.js): Trotbot's #lab-log day cards never
// count as unread (for everyone), the 4.0 conversation list's order and its
// folded rows (Older, Hidden) and your pins, the one-line
// preview, and how messages group into bubbles.
// Run: node scripts/test-chat-list.mjs
import { checks } from './assert.mjs';
import * as C from '../functions/shared/chatList.js';

const { eq, ok, done } = checks();
const NOW = Date.UTC(2026, 11, 13, 18, 0);
const MIN = 60000;
const DAY = 86400000;
const keys = (rows) => rows.map((r) => r.key);

// ---------- Unread: Trotbot's lab-log day cards (Q2) ----------
const dayCard = { id: 'labday-2026-12-12', bot: true, by: 'Trotbot', cmd: { name: 'labday', day: '2026-12-12' }, at: NOW };
eq(C.countsAsUnread(dayCard, 'lab-log'), false, 'a lab-log day card is never unread');
eq(C.countsAsUnread({ ...dayCard, cmd: null }, 'lab-log'), false, 'nor any other Trotbot post in #lab-log');
eq(C.countsAsUnread(dayCard, 'general'), false, 'a day card is never unread, wherever it is');
eq(C.countsAsUnread({ by: 'Leonard Brandt', text: 'I fixed the lift', at: NOW }, 'lab-log'), true, 'a person writing in #lab-log still counts');
eq(C.countsAsUnread({ bot: true, by: 'Trotbot', text: 'Done today', at: NOW }, 'general'), true, 'Trotbot elsewhere still counts (Done today in #general)');
eq(C.countsAsUnread({ bot: true, cmd: { name: 'slots' } }, 'arcade'), true, 'game cards in #arcade still count');
eq([C.countsAsUnread(null, 'lab-log'), C.countsAsUnread(undefined), C.countsAsUnread('x', 'general')], [false, false, false], 'nothing, or not a message: not unread');
// The badge the way the app counts it (Workspace.jsx): 17 day cards and one person.
const labPosts = [...Array.from({ length: 17 }, (_, i) => ({ ...dayCard, id: `d${i}` })), { by: 'Grace Molina', text: 'left the drill out', at: NOW }];
eq(labPosts.filter((m) => C.countsAsUnread(m, 'lab-log')).length, 1, '18 posts in #lab-log, 17 of them Trotbot day cards: 1 unread');

// ---------- Preferences ----------
eq(C.prefOf({ a: 'fold' }, 'a'), '', 'fold (from when a chat could be folded by hand) isn’t a choice anymore');
eq(['b', 'c', 'd', 'e', 'z'].map((k) => C.prefOf({ b: 'hide', c: 'keep', d: 'nope', e: 3 }, k)), ['hide', 'keep', '', '', ''], 'hide and keep are; anything else is no choice');
eq([C.prefOf(null, 'a'), C.prefOf('x', 'a'), C.prefOf(undefined, 'a')], ['', '', ''], 'no preferences at all');

// ---------- The list: order ----------
const ch = (key, order, extra = {}) => ({ key, kind: 'channel', order, ...extra });
const dm = (key, lastAt) => ({ key, kind: 'dm', lastAt });
const convs = [
  ch('announcements', 0),
  ch('general', 1),
  ch('parts', 2),
  ch('cad', 3),
  ch('programming', 4),
  ch('electrical', 5),
  ch('arcade', 6),
  ch('lab-log', 7),
  dm('dm:asher--leonard', NOW - 20 * MIN),
  dm('dm:asher--grace', NOW - 3 * DAY),
  dm('dm:asher--old', NOW - 40 * DAY),
];
const last = {
  announcements: { at: NOW - 2 * DAY },
  general: { at: NOW - 5 * MIN },
  parts: { at: NOW - 30 * DAY },
  cad: { at: NOW - 50 * MIN },
  programming: { at: NOW - 3 * DAY },
  electrical: null, // known: nothing in it
  arcade: { at: NOW - MIN },
  'lab-log': { at: NOW - 10 * MIN },
};
const unread = {
  general: { count: 3, pings: 1 },
  cad: { count: 2, pings: 0 },
  'dm:asher--leonard': { count: 1, pings: 0 },
  arcade: { count: 12, pings: 0 },
  'lab-log': { count: 0, pings: 0 },
};
const PAGES = ['arcade', 'lab-log']; // their own pages in 4.0
let L = C.chatList(convs, { unread, last, now: NOW, pages: PAGES });
eq(keys(L.main), ['general', 'dm:asher--leonard', 'cad', 'announcements', 'programming', 'dm:asher--grace'], 'mentions first, then unread (newest first), then the most recent');
eq(keys(L.older), ['parts', 'dm:asher--old', 'electrical'], 'nothing new for a month, or ever: Older, people as well as channels');
// Chat just opened: the newest messages come in one by one.
let first = C.chatList(convs, { unread: {}, last: {}, now: NOW, pages: PAGES });
eq(keys(first.older), ['dm:asher--old'], 'a channel’s newest message isn’t known yet: not under Older (a DM has its own time)');
first = C.chatList(convs, { unread: {}, last: { parts: last.parts }, now: NOW, pages: PAGES });
eq(keys(first.older), ['parts', 'dm:asher--old'], '…once it’s known and a month old, it is');
eq(L.hidden, [], 'nothing hidden');
eq(L.main[0].pings, 1, 'the row knows it has a mention (the @)');
ok(![...L.main, ...L.older].some((r) => PAGES.includes(r.key)), '#arcade and #lab-log have their own pages, so no rows here');
ok(keys(C.chatList(convs, { unread, last, now: NOW }).main).includes('arcade'), '…with those pages off, they are channels like any other');
eq(keys(C.chatList([ch('parts', 2)], { last: { parts: { at: NOW - 29 * DAY } }, now: NOW }).main), ['parts'], '29 days isn’t a month');
eq(keys(C.chatList([ch('build', 2, { updatedAt: NOW - DAY })], { now: NOW }).main), ['build'], 'a channel made yesterday with nothing in it yet stays in the list');
eq(keys(C.chatList([ch('parts', 2)], { unread: { parts: { count: 2 } }, last: { parts: { at: NOW - 40 * DAY } }, now: NOW }).main), ['parts'], 'something you haven’t read never goes under Older');

// ---------- Pins ----------
L = C.chatList([...convs, ch('news', 9, { announce: true })], { unread, last: { ...last, news: { at: NOW - DAY } }, prefs: { parts: 'pin', 'dm:asher--grace': 'pin' }, now: NOW, pages: PAGES });
eq(keys(L.main).slice(0, 4), ['news', 'dm:asher--grace', 'parts', 'general'], 'pinned ones stay on top (under announcements), above a mention, however old');
L = C.chatList(convs, { unread, last, prefs: { arcade: 'pin' }, now: NOW, pages: PAGES });
ok(!keys(L.main).includes('arcade'), 'a page can’t be pinned as a chat');

// Ties: the channel order decides.
L = C.chatList([ch('b', 2), ch('a', 1), ch('c', 3)], { last: { a: { at: NOW }, b: { at: NOW }, c: { at: NOW } }, now: NOW });
eq(keys(L.main), ['a', 'b', 'c'], 'the same time: channel order');
// A DM's own lastAt counts as its newest message.
L = C.chatList([ch('general', 0), dm('dm:x', NOW - MIN)], { last: { general: { at: NOW - 5 * MIN } }, now: NOW });
eq(keys(L.main), ['dm:x', 'general'], 'a DM’s last time comes from the DM itself');

// ---------- Muted ----------
L = C.chatList(convs, { unread: { ...unread, cad: { count: 2, pings: 0, muted: true } }, last, now: NOW, pages: PAGES });
eq(L.main.find((r) => r.key === 'cad') && keys(L.main), ['general', 'dm:asher--leonard', 'cad', 'announcements', 'programming', 'dm:asher--grace'], 'a muted channel’s unread doesn’t lift it: it’s placed by its time');
L = C.chatList(convs, { unread: { ...unread, cad: { count: 2, pings: 0, muted: true } }, last: { ...last, cad: { at: NOW - 4 * DAY } }, now: NOW, pages: PAGES });
eq(keys(L.main).slice(0, 4), ['general', 'dm:asher--leonard', 'announcements', 'programming'], '…below newer conversations, unread or not');
L = C.chatList(convs, { unread: { ...unread, programming: { count: 1, pings: 1, muted: true } }, last, now: NOW });
eq(keys(L.main).slice(0, 2), ['general', 'programming'], 'a mention in a muted channel still goes to the top');
L = C.chatList(convs, { unread: { ...unread, parts: { count: 4, pings: 0, muted: true } }, last: { ...last, parts: { at: NOW - 39 * DAY } }, now: NOW });
ok(keys(L.older).includes('parts'), 'a muted quiet channel stays folded');
eq(C.foldedNew(L.older), 0, '…and its messages aren’t counted as new');
// The numbers on Older and Hidden add up with the Chat badge (Workspace.jsx unreadTotal).
{
  const u = {
    general: { count: 3, mentions: 1, pings: 1 },
    cad: { count: 4, mentions: 0, pings: 0 },
    programming: { count: 5, mentions: 0, pings: 0, muted: true },
    'dm:asher--grace': { count: 2, mentions: 2, pings: 0, muted: true },
    'dm:asher--old': { count: 1, mentions: 1, pings: 0, muted: true },
  };
  L = C.chatList(convs, { unread: u, last, prefs: { cad: 'hide', programming: 'hide', 'dm:asher--grace': 'hide' }, now: NOW, pages: PAGES });
  eq(keys(L.hidden), ['cad', 'programming', 'dm:asher--grace'], 'three hidden chats with something new');
  eq(C.foldedNew(L.hidden), 6, 'Hidden counts what the badge counts: all of cad, only what’s for you in the muted ones');
  eq([keys(L.older).includes('dm:asher--old'), C.foldedNew(L.older)], [true, 1], 'a muted person under Older counts too, like on the badge');
  const badge = Object.values(u).reduce((n, x) => n + (x.muted ? x.mentions : x.count), 0);
  eq(C.foldedNew(L.hidden) + C.foldedNew(L.older) + C.foldedNew(L.main), badge, '…so the list adds up to the badge');
}

// ---------- Your choices: hide, keep (and fold, from before) ----------
L = C.chatList(convs, { unread, last, prefs: { cad: 'fold', programming: 'hide', parts: 'keep' }, now: NOW });
ok(keys(L.main).includes('cad') && !keys(L.older).includes('cad'), 'a channel you folded once is back when there’s something new in it');
eq(keys(C.chatList(convs, { last, prefs: { cad: 'fold', programming: 'fold' }, now: NOW }).main).filter((k) => ['cad', 'programming'].includes(k)), ['cad', 'programming'], '…or anything from the last month, read or not');
ok(keys(C.chatList(convs, { last: { ...last, cad: { at: NOW - 31 * DAY } }, prefs: { cad: 'fold' }, now: NOW }).older).includes('cad'), '…and under Older only once it’s been quiet for a month');
eq(keys(L.hidden), ['programming'], 'a hidden channel goes under Hidden');
ok(keys(L.main).includes('parts') && !keys(L.older).includes('parts'), 'a kept channel stays in the list even when it’s quiet');
L = C.chatList(convs, { unread, last, prefs: { general: 'hide', 'dm:asher--grace': 'fold' }, now: NOW });
eq(L.main[0].key, 'general', 'a mention brings a hidden channel back to the top');
ok(keys(L.main).includes('dm:asher--grace'), 'the same for a person you folded');
L = C.chatList([dm('arcade', NOW)], { now: NOW, pages: PAGES });
eq(keys(L.main), ['arcade'], 'only the channel is #arcade');

// ---------- Bad input ----------
eq(C.chatList(), { main: [], older: [], hidden: [] }, 'nothing: an empty list');
L = C.chatList([null, { kind: 'channel' }, ch('general', 0), ch('general', 1), { key: 5 }], { unread: { general: { count: -3, pings: 'x' } }, last: { general: { at: 'soon' } }, now: NOW });
eq([keys(L.older), L.older[0]?.count, L.older[0]?.pings], [['general'], 0, 0], 'holes, repeats, keyless rows and junk counts are cleaned up');
L = C.chatList([ch('general', 0)], { unread: { general: { count: 2.9 } }, last: { general: { at: NOW } }, now: NOW });
eq(L.main[0].count, 2, 'a fractional count rounds down');

// ---------- Preview line ----------
eq(C.previewOf({ text: '**Bring** the _battery_ charger 🔋' }), 'Bring the battery charger 🔋', 'formatting marks are left out');
eq(C.previewOf({ text: 'it works ||spoiler: yes||' }), 'it works (spoiler)', 'spoilers stay hidden');
eq(C.previewOf({ poll: { question: 'What should we practice?' }, text: 'x' }), 'Poll: What should we practice?', 'a poll says Poll:');
eq(C.previewOf({ deleted: true, text: 'secret' }), 'Message deleted', 'a deleted message doesn’t show its old text');
eq([C.previewOf({ photo: {} }), C.previewOf({ gif: {} }), C.previewOf({ sticker: {} }), C.previewOf({ files: [{ name: 'a.pdf' }] })], ['Photo', 'GIF', 'Sticker', 'File: a.pdf'], 'what it is, when there’s no text');
eq(C.previewOf({ cmd: { name: 'slots', line: 'Leonard spun 🍒🍒🍋' } }), 'Leonard spun 🍒🍒🍋', 'a card’s line');
eq(C.previewOf({ text: 'x'.repeat(200) }, 20).length, 20, 'long text is cut');
eq([C.previewOf(null), C.previewOf({}), C.previewOf('hi')], ['', '', ''], 'nothing to show');
eq([C.senderOf({ by: 'Leonard Brandt' }), C.senderOf({ by: 'Leonard Brandt' }, true), C.senderOf({ bot: true, by: 'Trotbot' }), C.senderOf(null)], ['Leonard', 'You', 'Trotbot', ''], 'who sent it');

// ---------- Bubbles ----------
const m = (by, minsAgo, extra = {}) => ({ by, at: NOW - minsAgo * MIN, text: 'hi', ...extra });
const runs = (list, opts) => C.bubbleRuns(list, opts).map((r) => `${r.first ? 'F' : '-'}${r.last ? 'L' : '-'}`);
eq(runs([m('Sam', 10), m('Sam', 9), m('Sam', 8)]), ['F-', '--', '-L'], 'one person, close together: one group');
eq(runs([m('Sam', 10), m('Priya', 9), m('Priya', 8), m('Sam', 7)]), ['FL', 'F-', '-L', 'FL'], 'a new sender starts a group');
eq(runs([m('Sam', 30), m('Sam', 20)]), ['FL', 'FL'], 'more than 5 minutes apart: two groups');
eq(runs([m('Sam', 30), m('Sam', 20)], { gapMinutes: 15 }), ['F-', '-L'], 'the gap can be set');
eq(runs([m('Trotbot', 3), m('Trotbot', 2, { bot: true })]), ['FL', 'FL'], 'Trotbot is never grouped with a person of the same name');
eq(runs([m('Sam', 4), m('Sam', 3, { poll: { question: 'q' } }), m('Sam', 2)]), ['FL', 'FL', 'FL'], 'a poll stands on its own');
eq(runs([m('Sam', 4), m('Sam', 3, { cmd: { name: 'slots' } }), m('Sam', 2)]), ['FL', 'FL', 'FL'], 'so does a card');
eq(runs([m('Sam', 4), m('Sam', 3, { cmd: { name: 'me' } })]), ['F-', '-L'], 'a /me line groups like text');
eq(runs([m('Sam', 4), m('Sam', 3), m('Sam', 2)], { breaks: [2] }), ['F-', '-L', 'FL'], 'the New line starts a group');
const late = new Date(2026, 11, 12, 23, 58).getTime();
eq(runs([{ by: 'Sam', at: late }, { by: 'Sam', at: late + 4 * MIN }]), ['FL', 'FL'], 'midnight starts a new group');
eq(runs([]), [], 'no messages');
eq(runs([m('Sam', 1)]), ['FL'], 'one message is a whole group');
eq(C.bubbleRuns(null), [], 'not a list');

// Announcement channels always lead the list: above mentions and unread, never older, folded or hidden.
{
  const ann = ch('announcements', 0, { announce: true });
  const convs2 = [ch('general', 1), ann, dm('dm:x', NOW - MIN)];
  const old = { announcements: { at: NOW - 30 * DAY }, general: { at: NOW } };
  let A = C.chatList(convs2, { last: old, unread: { general: { count: 5, pings: 2 }, 'dm:x': { count: 1, pings: 0 } }, now: NOW });
  eq(keys(A.main), ['announcements', 'general', 'dm:x'], 'announcements first, above a mention and unread');
  eq(A.older, [], 'an old announcements channel is never under Older');
  A = C.chatList(convs2, { last: old, prefs: { announcements: 'hide' }, now: NOW });
  eq(keys(A.main)[0], 'announcements', 'hiding it (an old choice) still keeps it on top');
  A = C.chatList(convs2, { last: old, prefs: { announcements: 'fold' }, now: NOW });
  eq(keys(A.main)[0], 'announcements', 'folding it still keeps it on top');
  A = C.chatList([dm('dm:y', NOW), { key: 'dm:z', kind: 'dm', announce: true, lastAt: NOW - DAY }], { now: NOW });
  eq(keys(A.main), ['dm:y', 'dm:z'], 'only channels are pinned');
}

// ---------- Pinned chats as circles at the top ----------
{
  const all = [
    ch('announcements', 0, { announce: true }),
    ch('general', 1),
    ch('parts', 2),
    dm('dm:asher--grace', NOW - 40 * DAY),
    dm('dm:asher--bo', NOW - MIN),
    { key: 'dm:g', kind: 'dm', lastAt: NOW - 2 * DAY, short: 'Bo, Grace' },
  ];
  all[3].short = 'Grace M.';
  all[4].short = 'Bo L.';
  const pins = (prefs, extra = {}, list = all) => {
    const l = C.chatList(list, { now: NOW, last: { general: { at: NOW }, parts: { at: NOW - 60 * DAY } }, prefs, ...extra });
    const p = C.splitPins(l.main);
    return { pins: keys(p.pins), rest: keys(p.rest), older: keys(l.older), hidden: keys(l.hidden) };
  };
  eq(pins({}).pins, [], 'nothing pinned: no circles');
  const three = pins({ parts: 'pin', 'dm:asher--grace': 'pin', 'dm:asher--bo': 'pin' });
  eq(three.pins, ['parts', 'dm:asher--bo', 'dm:asher--grace'], 'channels in their order, then people by name');
  eq(three.rest, ['announcements', 'general', 'dm:g'], 'and they leave the list below');
  eq(three.older, [], 'one with nothing new in a month is a circle, not under Older');
  const loud = { unread: { 'dm:asher--grace': { count: 4, mentions: 4, pings: 1 } } };
  eq(pins({ parts: 'pin', 'dm:asher--grace': 'pin', 'dm:asher--bo': 'pin' }, loud).pins, three.pins, 'a new message doesn’t move the circles around');
  eq(pins({ parts: 'pin' }, { unread: { parts: { count: 2, muted: true } } }).pins, ['parts'], 'a muted pin stays a circle');
  eq(pins({ announcements: 'pin' }).pins, [], 'announcements lead the list as always, never a circle');
  const hid = pins({ parts: 'hide' }, { unread: { parts: { count: 1, pings: 1 } } });
  eq([hid.pins, hid.rest.includes('parts')], [[], true], 'a hidden one with a mention comes back to the list, not to the circles');
  eq(pins({ 'dm:gone': 'pin', secret: 'pin' }).pins, [], 'a pin on a chat you can’t see anymore shows nothing');
  eq(pins({ arcade: 'pin' }, { pages: ['arcade'] }, [...all, ch('arcade', 9)]).pins, [], 'nor one with a page of its own');
  const nine = Array.from({ length: 9 }, (_, i) => ch(`c${i}`, i));
  eq(pins(Object.fromEntries(nine.map((c) => [c.key, 'pin'])), {}, nine), { pins: nine.map((c) => c.key), rest: [], older: [], hidden: [] }, 'nine pins, and nothing else');
  eq(C.splitPins(undefined), { pins: [], rest: [] }, 'no rows yet');
}

done();
