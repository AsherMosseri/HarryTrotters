// The owner's Controls (src/controlsPage/pages.js): every switch there is can
// be reached, from exactly one page, and found by its name; and the math of
// turning a group on and off, with an Undo that puts back what was there.
// Run: node scripts/test-controls.mjs
import { readFileSync } from 'node:fs';
import { FEATURES, FEATURE_GROUPS, makeControls } from '../src/controls.js';
import { FRONT, SUBPAGES, controlsPages, flip, isOff, offWords, searchList, stateOf, unflip, switchesIn } from '../src/controlsPage/pages.js';
import { searchTopics } from '../src/help/search.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// The app's own tabs, from Workspace.
const views = [...read('src/components/Workspace.jsx').match(/^const VIEWS = \[([\s\S]*?)^\];/m)[1].matchAll(/\['(\w+)', '([^']+)'\]/g)].map((m) => [m[1], m[2]]);
ok(views.length >= 20, `the tabs (${views.length})`);
const channels = ['general', 'announcements', 'arcade', 'parts', 'lab-log', 'secret-plans'].map((id) => ({ id, name: id }));
const pages = controlsPages({ views, channels });
const page = (id) => pages.find((p) => p.id === id);
const itemOf = (id) => pages.flatMap((p) => p.items).find((i) => i.id === id);

// ---------- everything is on exactly one page ----------
const all = switchesIn(pages);
const at = (key, id) => pages.filter((p) => switchesIn(p).some((s) => s.key === key && s.id === id)).map((p) => p.id);
const times = (key, id) => all.filter((s) => s.key === key && s.id === id).length;
for (const [id] of FEATURE_GROUPS.flatMap(([, , list]) => list)) eq([at('off', id).length, times('off', id)], [1, 1], `${id}: on one page, once`);
eq([at('off', 'dms'), times('off', 'dms')], [['chat'], 1], 'DMs: in Chat');
for (const [id] of views) eq([at('tabsOff', id), times('tabsOff', id)], [['tabs'], 1], `the ${id} tab: in Tabs`);
for (const c of channels) eq([at('channelsOff', c.id), times('channelsOff', c.id)], [['chat'], 1], `#${c.name}: in Chat`);
eq(all.length, FEATURES.length + 1 + views.length + channels.length, 'and nothing that isn’t a real switch');
eq(['labLog', 'checkinPopup', 'applyToMe', 'loansOn'].map((id) => pages.filter((p) => p.items.some((i) => i.id === id)).map((p) => p.id)), [['lab'], ['lab'], ['more'], ['coins']], 'the ones with their own kind of answer');
// Every page can be got to.
const front = FRONT.flatMap(([, ids]) => ids);
eq(front.length, new Set(front).size, 'no row twice on the front');
ok(FRONT.length <= 3, 'three groups at most');
ok(pages.every((p) => front.includes(p.id)), 'every page is on the front');
const linked = pages.flatMap((p) => p.links || []);
eq(Object.keys(SUBPAGES).filter((id) => !linked.includes(id) && !front.includes(id)), [], 'every page inside a page has a row');
for (const [id, s] of Object.entries(SUBPAGES)) if (s.in) ok(page(s.in).links.includes(id), `${id} says where it is`);
const icons = read('src/components/shell/icons.jsx');
const hasIcon = (n) => n === 'coin' || new RegExp(`^  '?${n}'?:`, 'm').test(icons);
for (const x of [...pages, ...Object.values(SUBPAGES), ...page('tabs').items]) ok(hasIcon(x.icon), `${x.label || x.title}: icon ${x.icon}`);

// ---------- search ----------
const list = searchList(pages);
eq(new Set(list.map((r) => r.id)).size, list.length, 'no two results share an id');
const finds = (q, id, top = 3) => {
  const got = searchTopics(list, q).map((r) => r.id);
  ok(got.slice(0, top).includes(id), `“${q}” finds ${id}: got ${got.slice(0, 5)}`);
};
for (const s of all) finds(s.title, `${s.key}-${s.id}`);
for (const p of pages) finds(p.label, `p-${p.id}`);
for (const [id, s] of Object.entries(SUBPAGES)) finds(s.label, `p-${id}`);
for (const p of pages) for (const i of p.items.filter((x) => x.kind !== 'switch')) finds(i.title, i.id);
finds('gifs', 'off-gifs', 1);
finds('gif', 'off-gifs', 1);
finds('loans', 'loansOn', 1);
for (const [q, id] of [
  ['dms', 'off-dms'],
  ['pfp', 'off-profilePictures'],
  ['feature requests', 'off-requests'],
  ['jackpot', 'off-jackpot'],
  ['reset password', 'p-accounts'],
  ['launch', 'p-launch'],
  ['film', 'p-launch'],
  ['view as', 'p-people'],
  ['stikers', 'off-stickers'],
  ['give coins', 'p-cointools'],
])
  finds(q, id);
eq(searchList(pages, { has: (id) => id !== 'loansOn' && id !== 'launch' }).some((r) => r.id === 'loansOn' || r.page === 'launch'), false, 'what isn’t there isn’t found');

// ---------- groups ----------
const looks = itemOf('g-looks');
const ids = looks.items.map((s) => s.id);
eq(stateOf({}, looks).state, 'on', 'nothing off: on');
eq(stateOf({ off: ['fonts', 'borders', 'polls'] }, looks).off.map((s) => s.id), ['fonts', 'borders'], 'a group counts its own only');
eq(stateOf({ off: ['fonts'] }, looks).state, 'mixed', 'some off: mixed');
eq(stateOf({ off: [...ids] }, looks).state, 'off', 'all off: off');
const before = { off: ['polls', 'fonts', 'borders'], tabsOff: ['scout'], channelsOff: ['parts'], labLog: 'optional', v4Live: false };
const off = flip(before, looks, false);
eq(Object.keys(off.patch), ['off'], 'only the list it’s in is saved');
eq([...off.patch.off].sort(), [...ids, 'polls'].sort(), 'mixed, all off: every one, none twice, the rest as they were');
eq({ ...before, ...unflip(before, { ...before, ...off.patch }, looks) }, before, '…Undo: exactly what was there');
const on = flip(before, looks, true);
eq(on.patch.off, ['polls'], 'mixed, all on: only its own come back');
eq({ ...before, ...unflip(before, { ...before, ...on.patch }, looks) }, before, '…Undo: exactly what was there');
// Something else switched on another device before Undo: it stays as they left it.
eq(unflip(before, { ...before, off: [...off.patch.off.filter((id) => id !== 'polls'), 'gifs'] }, looks).off, ['fonts', 'borders', 'gifs'], 'Undo only takes back its own');
eq(before.off, ['polls', 'fonts', 'borders'], 'what’s on hand isn’t changed');
// One switch leaves the others alone.
const fonts = looks.items.find((s) => s.id === 'fonts');
eq(flip(before, fonts, true).patch, { off: ['polls', 'borders'] }, 'one of a group on: just that one');
eq(flip({}, fonts, false).patch, { off: ['fonts'] }, 'from nothing saved');
// A page can hold two lists (Chat: features and channels).
const chat = flip(before, page('chat'), false);
eq(Object.keys(chat.patch).sort(), ['channelsOff', 'off'], 'all of Chat: its two lists, not the tabs');
eq({ ...before, ...unflip(before, { ...before, ...chat.patch }, page('chat')) }, before, '…Undo: both back');
eq(stateOf({ ...before, ...chat.patch }, page('chat')).state, 'off', '…and all of it is off');
ok(isOff({ ...before, ...chat.patch }, fonts), '…a look that was off still is');
// What it saves is what the app reads.
const seen = makeControls({ ...before, ...chat.patch }, false);
eq([seen.isOn('dms'), seen.isOn('replies'), seen.isOn('coins'), seen.channelOn('general'), seen.tabOn('today'), seen.tabOn('scout')], [false, false, true, false, true, false], 'the saved shape is the one the app has always read');
eq([offWords([]), offWords([{ title: 'Judging' }]), offWords([{ title: 'Make a task from a message' }]), offWords([{}, {}, {}])], ['', 'Judging off', '1 off', '3 off'], 'a row’s few words');

// ---------- the words ----------
const words = ['src/controlsPage/pages.js', 'src/controlsPage/Switches.jsx', 'src/controlsPage/Launch.jsx', 'src/controlsPage/Accounts.jsx', 'src/controlsPage/GifLookup.jsx', 'src/controlsPage/MoveToArcade.jsx', 'src/components/ControlsPage.jsx'];
for (const f of words) {
  const code = read(f).split('\n').filter((l) => !/^\s*(\/\/|\{?\/\*)/.test(l)).join('\n');
  eq(code.match(/[\p{Emoji_Presentation}\u{1f000}-\u{1faff}]| · |uppercase/gu), null, `${f}: no emoji, no dots between words`);
}
for (const i of [...pages.flatMap((p) => p.items), ...all]) ok((i.hint || '').length <= 52, `${i.title}: one short line (${(i.hint || '').length})`);
done();
