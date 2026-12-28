// Older pages of a chat (src/chatPages.js) and which of them the Lounge keeps
// live (shared/arcadeHome.js loungeLiveAt): a page that didn't load is never
// the end of the chat, and the Lounge reads as little as it can.
// Run: node scripts/test-chat-pages.mjs
import { checks } from './assert.mjs';
import { olderPage } from '../src/chatPages.js';
import { LOUNGE_PAGES, loungeLiveAt, loungeState } from '../functions/shared/arcadeHome.js';

const { eq, ok, done } = checks();
const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, at: i }));
const cut = (n) => Object.assign(rows(n), { partial: true });
const flags = (r) => [r.msgs.length, r.done, r.failed];

eq(flags(olderPage(rows(60), 60)), [60, false, false], 'a full page: there may be more');
eq(flags(olderPage(rows(12), 60)), [12, true, false], 'a short page: that was the last one');
eq(flags(olderPage(rows(0), 60)), [0, true, false], 'nothing older: the end');
eq(flags(olderPage(null, 60)), [0, false, true], 'it didn’t load: not the end, the button stays');
eq(flags(olderPage(cut(0), 60)), [0, false, true], 'offline, and none on this phone: not the end either');
eq(flags(olderPage(cut(5), 60)), [5, false, true], 'offline, five on this phone: they show, and the button stays');

const failed = olderPage(null, 60);
eq(loungeState({ loaded: true, shown: 0, more: !failed.done, pages: 1, failed: failed.failed }), 'failed', 'the Lounge says it didn’t load, not “No messages yet”');

// What the Lounge keeps live among its older pages.
const talk = (id, at) => ({ id, at, text: 'hi' });
const game = (id, at) => ({ id, at, cmd: { name: 'slots', status: 'done' } });
const pages = [game('a', 1), talk('b', 2), game('c', 3), talk('d', 4), game('e', 5)];
eq(loungeLiveAt(pages, 'fetch'), null, 'still going back: nothing is subscribed yet');
eq(loungeLiveAt(pages, 'shown'), 2, 'settled: from the oldest message it shows');
eq(loungeLiveAt([game('a', 1), game('c', 3)], 'quiet'), null, 'only games: nothing to keep live');
eq(loungeLiveAt([], 'shown'), null, 'no older pages: nothing');
ok(LOUNGE_PAGES <= 3, 'and it goes back three pages at most by itself');

done();
